// The built-in accounts (admin@, user@, investor@agrinexus.org) have their passwords printed in this public repository.
// NEXUS_LOCK_DEMO_ACCOUNTS=true turns them off on a live site: no sign-in, and a sign-in they already hold stops working.
// Off by default, so local copies and every other test keep using them.
const test = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const root = path.join(__dirname, "..", "..");
const { freePortSync } = require("../helpers/free-port.js");
const port = freePortSync();
const base = `http://127.0.0.1:${port}`;
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

async function startServer(dbPath, lock) {
  const env = { ...process.env, PORT: String(port), AGRINEXUS_DB_PATH: dbPath, SESSION_SECRET: "invented-test-secret-for-the-lock-test-0123456789" };
  delete env.AUTH_STORE;
  delete env.DATABASE_URL;
  if (lock) env.NEXUS_LOCK_DEMO_ACCOUNTS = lock; else delete env.NEXUS_LOCK_DEMO_ACCOUNTS;
  const child = spawn(process.execPath, ["server.js"], { cwd: root, env, stdio: "ignore", windowsHide: true });
  for (let index = 0; index < 120; index += 1) {
    try { if ((await fetch(`${base}/api/healthz`)).ok) return child; } catch { /* not up yet */ }
    await wait(150);
  }
  child.kill();
  throw new Error("server did not start");
}
async function stopServer(child) {
  child.kill();
  for (let index = 0; index < 40; index += 1) {
    try { await fetch(`${base}/api/healthz`); } catch { return; }
    await wait(100);
  }
}
async function login(email, password) {
  const response = await fetch(`${base}/api/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password }) });
  const cookies = typeof response.headers.getSetCookie === "function" ? response.headers.getSetCookie() : [response.headers.get("set-cookie") || ""];
  return { status: response.status, json: await response.json().catch(() => ({})), cookie: cookies.map(item => item.split(";")[0]).join("; ") };
}
const state = cookie => fetch(`${base}/api/state`, { headers: { cookie } }).then(response => response.status);

test("NEXUS_LOCK_DEMO_ACCOUNTS turns the built-in accounts off: no sign-in, and a held sign-in stops working", { timeout: 120000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "demo-lock-"));
  const dbPath = path.join(dir, "db.json");
  fs.copyFileSync(path.join(root, "db.json"), dbPath);
  let server;
  try {
    // Lock off (the default): the built-in accounts sign in, and the durable sign-in survives a restart.
    server = await startServer(dbPath, "");
    const admin = await login("admin@agrinexus.org", "Admin2026!");
    assert.equal(admin.status, 200, "lock off: the built-in admin signs in");
    assert.match(admin.cookie, /agrinexus_auth=/, "a durable sign-in is issued");
    assert.equal((await login("user@agrinexus.org", "User2026!")).status, 200);
    await stopServer(server);

    server = await startServer(dbPath, "");
    assert.equal(await state(admin.cookie), 200, "control: the held sign-in still works after a restart with the lock off");
    await stopServer(server);

    // Lock on: every built-in account is refused with the ordinary answer, and the held sign-in no longer works.
    server = await startServer(dbPath, "true");
    for (const [email, password] of [["admin@agrinexus.org", "Admin2026!"], ["user@agrinexus.org", "User2026!"], ["investor@agrinexus.org", "Investor2026!"], ["ADMIN@agrinexus.org ", "Admin2026!"]]) {
      const refused = await login(email, password);
      assert.equal(refused.status, 401, `lock on: ${email.trim()} is refused`);
      assert.equal(refused.json.error, "Invalid email or password.");
    }
    assert.equal(await state(admin.cookie), 401, "lock on: a sign-in the admin already held stops working");
  } finally {
    if (server) await stopServer(server);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
