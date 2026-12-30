"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { spawn } = require("child_process");

// The private links in the morning and booking emails must reach their own pages on the real server, with no sign-in (not the app's front page).
const root = path.resolve(__dirname, "../..");
const port = 20000 + crypto.randomInt(20000);
const base = `http://127.0.0.1:${port}`;
const tempDbPath = path.join(os.tmpdir(), `kyro-morning-routes-${process.pid}.json`);
let server;

test.before(async () => {
  fs.copyFileSync(path.join(root, "db.json"), tempDbPath);
  server = spawn(process.execPath, ["server.js"], { cwd: root, env: { ...process.env, PORT: String(port), AGRINEXUS_DB_PATH: tempDbPath, SESSION_SECRET: "test-only-secret", OPENAI_API_KEY: "", NEXUS_DISABLE_LOCAL_ENV_FILES: "true" }, stdio: "ignore", windowsHide: true });
  for (let i = 0; i < 100; i += 1) { try { if ((await fetch(`${base}/api/healthz`)).ok) break; } catch { await new Promise(done => setTimeout(done, 150)); } }
});
test.after(() => { server.kill(); if (fs.existsSync(tempDbPath)) fs.unlinkSync(tempDbPath); });

test("each private link is answered by its own page, and a wrong one opens nothing", async () => {
  for (const link of ["/business/follow-up?s=abcd1234&k=eA&t=wrong", "/business/morning?s=abcd1234&t=wrong", "/business/booking?s=abcd1234&k=eA&t=wrong&lang=es"]) {
    for (const method of ["GET", "POST"]) {
      const got = await fetch(`${base}${link}`, { method });
      assert.equal(got.status, 404, `${method} ${link}`);
      assert.match(await got.text(), /Koach Learn<\/strong> · Kyro for Business/, link);
    }
  }
});
