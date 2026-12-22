#!/usr/bin/env node
"use strict";

// Gives the owner an Admin sign-in with a password only they know, when no Admin can get in.
//
//   node scripts/set-admin-login.js --email you@example.com [--name "Your Name"]
//
// Run it once, by hand, in the hosting service's Shell tab (it needs the live DATABASE_URL and PASSWORD_PEPPER that the app itself uses).
// The password is typed at a hidden prompt, twice. It is never taken from the command line, an environment variable or a file, and it is never printed.
// If the email already has an account it becomes an Admin with the new password; otherwise a new Admin account is made. Nothing else is changed.

const fs = require("fs");
const path = require("path");
const pgUsers = require("../server/pg-users.js");
const adminLogin = require("../server/owner-admin-login.js");

const root = path.resolve(__dirname, "..");

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--email") out.email = argv[++i];
    else if (arg === "--name") out.name = argv[++i];
    else if (arg === "--yes") out.yes = true;
    else if (arg === "--help" || arg === "-h") out.help = true;
    else throw new Error(`Unknown option ${arg}. Use --email and optionally --name.`);
  }
  return out;
}

// Typed text is not shown. Only works at a real terminal, so a password can never arrive through a pipe, a log or a command line.
function readHidden(prompt) {
  return new Promise((resolve, reject) => {
    if (!process.stdin.isTTY) return reject(new Error("This must be run at a terminal, so the password can be typed privately."));
    process.stdout.write(prompt);
    const stdin = process.stdin;
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    let text = "";
    const finish = (error, value) => {
      stdin.setRawMode(false);
      stdin.pause();
      stdin.removeListener("data", onData);
      process.stdout.write("\n");
      if (error) reject(error); else resolve(value);
    };
    const onData = chunk => {
      for (const char of chunk) {
        if (char === "\r" || char === "\n") return finish(null, text);
        if (char === "\u0003") return finish(new Error("Cancelled. Nothing was changed."));
        if (char === "\u007f" || char === "\b") text = text.slice(0, -1);
        else if (char >= " ") text += char;
      }
    };
    stdin.on("data", onData);
  });
}

function readLine(prompt) {
  return new Promise(resolve => {
    const rl = require("readline").createInterface({ input: process.stdin, output: process.stdout });
    rl.question(prompt, answer => { rl.close(); resolve(answer); });
  });
}

function stateStore(env) {
  return env.AGRINEXUS_STATE_STORE || (env.DATABASE_URL ? "postgres" : "json");
}

function authInPostgres(env) {
  return String(env.AUTH_STORE || "blob").trim().toLowerCase() === "postgres" && Boolean(env.DATABASE_URL);
}

function makePool(env) {
  const { Pool } = require("pg");
  return new Pool({ connectionString: env.DATABASE_URL, ssl: env.DATABASE_SSL === "true" ? { rejectUnauthorized: false } : false });
}

// Saves the changed state only if nobody else saved in between (the live app is running while this happens); reads again and retries a few times if they did.
async function changePostgresState(pool, change) {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const found = await pool.query("select state::text as state from agrinexus_app_state where id = $1", ["default"]);
    if (!found.rows[0]) throw new Error("The app's saved state was not found in this database. Check that this is the live DATABASE_URL.");
    const before = found.rows[0].state;
    const state = JSON.parse(before);
    const result = change(state);
    const saved = await pool.query("update agrinexus_app_state set state = $2::jsonb, updated_at = now() where id = $1 and state = $3::jsonb", ["default", JSON.stringify(state), before]);
    if (saved.rowCount) return result;
  }
  throw new Error("The app kept saving at the same moment. Nothing was changed. Run this again.");
}

function changeJsonState(env, change) {
  const file = env.AGRINEXUS_DB_PATH ? path.resolve(env.AGRINEXUS_DB_PATH) : path.join(root, "db.json");
  const state = JSON.parse(fs.readFileSync(file, "utf8"));
  const result = change(state);
  const temp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(temp, JSON.stringify(state, null, 2));
  fs.renameSync(temp, file);
  return result;
}

async function main({ argv = process.argv.slice(2), env = process.env, ask = readLine, askHidden = readHidden, log = console.log } = {}) {
  const args = parseArgs(argv);
  if (args.help || !args.email) {
    log("Usage: node scripts/set-admin-login.js --email you@example.com [--name \"Your Name\"]");
    return args.help ? 0 : 1;
  }
  const email = adminLogin.normalizeEmail(args.email);
  if (!adminLogin.looksLikeEmail(email)) throw new Error("That does not look like an email address.");
  if (email.endsWith("@agrinexus.org")) throw new Error("Use your own private email, not a built-in @agrinexus.org account (their passwords are public).");
  const postgresState = stateStore(env) === "postgres";
  const postgresAuth = authInPostgres(env);
  if ((postgresState || postgresAuth) && !env.DATABASE_URL) throw new Error("DATABASE_URL is not set here. Run this in the live service's Shell tab.");

  log(`This will make ${email} an Admin of the live app and give it the password you type next.`);
  log(`State is kept in ${postgresState ? "Postgres" : "a local file"}; sign-in accounts are kept in ${postgresAuth ? "Postgres" : "the saved state"}.`);
  if (!env.PASSWORD_PEPPER) log("Note: PASSWORD_PEPPER is not set here. It must be set the same way the app has it, or the new password will not work.");
  const password = await askHidden(`New password for ${email} (at least ${adminLogin.MIN_LENGTH} characters, not shown): `);
  const problem = adminLogin.passwordProblem(password, email);
  if (problem) throw new Error(problem);
  if (password !== await askHidden("Type it again: ")) throw new Error("The two passwords did not match. Nothing was changed.");
  if (!args.yes) {
    const answer = String(await ask(`Type yes to make ${email} an Admin: `)).trim().toLowerCase();
    if (answer !== "yes") throw new Error("Cancelled. Nothing was changed.");
  }

  const passwordHash = pgUsers.hashPassword(password);
  const change = state => adminLogin.applyAdminLogin(state, { email, name: args.name, passwordHash });
  let pool = null;
  try {
    if (postgresState || postgresAuth) pool = makePool(env);
    const result = postgresState ? await changePostgresState(pool, change) : changeJsonState(env, change);
    if (postgresAuth) {
      const row = await pgUsers.createUser(pool, { email, displayName: result.user.name, passwordHash });
      await pool.query("update users set status = 'active', password_reset_token_hash = null, password_reset_expires_at = null, updated_at = now() where id = $1 and status <> 'deleted'", [row.id]);
    }
    log(`${result.created ? "Made" : "Updated"} the Admin account ${email}. You can sign in now with the password you just typed.`);
    log("Next: sign in, then stop using admin@agrinexus.org (its password is public).");
    return 0;
  } finally {
    if (pool) await pool.end().catch(() => {});
  }
}

if (require.main === module) {
  main().then(code => process.exit(code), error => { console.error(`\n${error.message}`); process.exit(1); });
}

module.exports = { main, parseArgs, stateStore, authInPostgres };
