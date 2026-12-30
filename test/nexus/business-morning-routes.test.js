"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { startServer } = require("../helpers/free-port.js");

// The private links in the morning and booking emails must reach their own pages on the real server, with no sign-in (not the app's front page).
const root = path.resolve(__dirname, "../..");
const tempDbPath = path.join(os.tmpdir(), `kyro-morning-routes-${process.pid}.json`);
let server;
let base;

test.before(async () => {
  fs.copyFileSync(path.join(root, "db.json"), tempDbPath);
  server = await startServer({ host: "127.0.0.1", env: { AGRINEXUS_DB_PATH: tempDbPath, SESSION_SECRET: "test-only-secret", OPENAI_API_KEY: "", NEXUS_DISABLE_LOCAL_ENV_FILES: "true" } });
  base = server.base;
});
test.after(() => { server?.stop(); if (fs.existsSync(tempDbPath)) fs.unlinkSync(tempDbPath); });

test("each private link is answered by its own page, and a wrong one opens nothing", async () => {
  for (const link of ["/business/follow-up?s=abcd1234&k=eA&t=wrong", "/business/morning?s=abcd1234&t=wrong", "/business/booking?s=abcd1234&k=eA&t=wrong&lang=es"]) {
    for (const method of ["GET", "POST"]) {
      const got = await fetch(`${base}${link}`, { method });
      assert.equal(got.status, 404, `${method} ${link}`);
      assert.match(await got.text(), /Koach Learn<\/strong> · Kyro for Business/, link);
    }
  }
});
