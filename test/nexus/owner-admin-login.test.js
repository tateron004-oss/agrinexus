"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");

// The owner's way back in when no Admin can sign in: scripts/set-admin-login.js, run once in the hosting shell. The password is typed at a hidden prompt and never printed.

const root = path.resolve(__dirname, "..", "..");
const adminLogin = require("../../server/owner-admin-login.js");
const pgUsers = require("../../server/pg-users.js");
const { main } = require("../../scripts/set-admin-login.js");
const { freePortSync } = require("../helpers/free-port.js");

const OWNER = "owner.person@example.org";
const GOOD = "correct horse battery 42";

function tempDb(name) {
  const file = path.join(root, `tmp-${name}-${process.pid}.json`);
  fs.copyFileSync(path.join(root, "db.json"), file);
  return file;
}
function scripted(values) {
  const queue = [...values];
  return async () => queue.shift();
}

test("passwords written in public code, short ones and ones built from the email are refused", () => {
  assert.match(adminLogin.passwordProblem("Admin2026!", OWNER), /public code|too common|at least/);
  assert.match(adminLogin.passwordProblem("short1!", OWNER), /at least 12/);
  assert.match(adminLogin.passwordProblem("owner.person-2026-x", OWNER), /first part of the email/);
  assert.match(adminLogin.passwordProblem("aaaaaaaaaaaaaaaa", OWNER), /repetitive/);
  assert.match(adminLogin.passwordProblem(" leading space here", OWNER), /space/);
  assert.equal(adminLogin.passwordProblem(GOOD, OWNER), "");
});

test("a new email becomes an Admin with a real hash; an existing one keeps its profile, is switched on and has its sign-ins ended", () => {
  const hash = pgUsers.hashPassword(GOOD);
  const state = { users: [{ id: "u_x", name: "Old Name", email: "Someone@Example.org", password: "scrypt:aa:bb", role: "Standard User", status: "disabled", resetTokenHash: "h", resetTokenExpiresAt: "t" }] };
  const made = adminLogin.applyAdminLogin(state, { email: OWNER, name: "Ron", passwordHash: hash, now: 1000 });
  assert.equal(made.created, true);
  assert.equal(made.user.role, "Admin");
  assert.equal(made.user.password, hash);
  assert.ok(pgUsers.verifyPasswordHash(GOOD, made.user.password));
  assert.equal(state.users.length, 2);
  const again = adminLogin.applyAdminLogin(state, { email: "someone@example.org", name: "Ignored", passwordHash: hash, now: 2000 });
  assert.equal(again.created, false);
  assert.equal(state.users.length, 2);
  const user = state.users.find(item => item.id === "u_x");
  assert.equal(user.role, "Admin");
  assert.equal(user.name, "Old Name");
  assert.equal(user.status, undefined);
  assert.equal(user.resetTokenHash, undefined);
  assert.equal(user.authTokensRevokedAt, 2000);
  assert.throws(() => adminLogin.applyAdminLogin({ users: [{ email: OWNER, status: "deleted" }] }, { email: OWNER, passwordHash: hash }), /erased/);
  assert.throws(() => adminLogin.applyAdminLogin(state, { email: OWNER, passwordHash: GOOD }), /hashed/);
});

test("the script refuses built-in accounts, bad passwords, mismatches and a 'no', and changes nothing", async () => {
  const file = tempDb("owner-admin-refuse");
  try {
    const before = fs.readFileSync(file, "utf8");
    const env = { AGRINEXUS_DB_PATH: file, AGRINEXUS_STATE_STORE: "json", PASSWORD_PEPPER: "test-pepper" };
    const run = (extra, hidden, ask = async () => "yes") => main({ argv: ["--email", ...extra], env, askHidden: scripted(hidden), ask, log: () => {} });
    await assert.rejects(run(["admin@agrinexus.org"], [GOOD, GOOD]), /private email/);
    await assert.rejects(run([OWNER], ["Admin2026!"]), /public code|at least|common/);
    await assert.rejects(run([OWNER], [GOOD, GOOD + "x"]), /did not match/);
    await assert.rejects(run([OWNER], [GOOD, GOOD], async () => "no"), /Cancelled/);
    await assert.rejects(main({ argv: ["--email", "nope"], env, askHidden: scripted([]), ask: async () => "yes", log: () => {} }), /email address/);
    assert.equal(fs.readFileSync(file, "utf8"), before);
  } finally { fs.rmSync(file, { force: true }); }
});

test.describe("real server", () => {
  const port = freePortSync();
  const base = `http://localhost:${port}`;
  let file;
  let server;
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const login = (email, password) => fetch(`${base}/api/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password }) });

  test.before(async () => {
    file = tempDb("owner-admin-real");
    const logged = [];
    const env = { AGRINEXUS_DB_PATH: file, AGRINEXUS_STATE_STORE: "json", PASSWORD_PEPPER: "" };
    const code = await main({ argv: ["--email", OWNER, "--name", "Owner Person"], env, askHidden: scripted([GOOD, GOOD]), ask: async () => "yes", log: line => logged.push(line) });
    assert.equal(code, 0);
    assert.equal(logged.join("\n").includes(GOOD), false, "the password is never printed");
    server = spawn(process.execPath, ["server.js"], { cwd: root, env: { ...process.env, PORT: String(port), AGRINEXUS_DB_PATH: file, AGRINEXUS_STATE_STORE: "json", OPENAI_API_KEY: "", NEXUS_OPENAI_NATIVE_ENABLED: "false", NEXUS_OPENAI_REALTIME_ENABLED: "false" }, stdio: "ignore" });
    for (let i = 0; i < 80; i += 1) { try { if ((await fetch(`${base}/api/healthz`)).ok) break; } catch { /* not up yet */ } await wait(150); }
  });
  test.after(() => { if (server) server.kill(); if (file) fs.rmSync(file, { force: true }); });

  test("the new Admin can sign in with the typed password, and nothing else gets in as them", async () => {
    const ok = await login(OWNER, GOOD);
    assert.equal(ok.status, 200);
    const cookie = ok.headers.get("set-cookie").split(";")[0];
    const me = await (await fetch(`${base}/api/session`, { headers: { cookie } })).json().catch(() => ({}));
    if (me && me.user) assert.equal(me.user.role, "Admin");
    assert.equal((await login(OWNER, "Admin2026!")).status, 401);
    assert.equal((await login(OWNER, GOOD + " ")).status, 401);
  });
});
