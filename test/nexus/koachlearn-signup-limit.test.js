"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { startServer } = require("../helpers/free-port.js");

// A pilot class signs up together from one internet connection (owner, 25 December 2026: "raise it to 100").

const root = path.resolve(__dirname, "..", "..");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "koachlearn-signup-limit-"));
let server;

test.before(async () => {
  fs.copyFileSync(path.join(root, "db.json"), path.join(tmp, "db.json"));
  server = await startServer({ env: { AGRINEXUS_DB_PATH: path.join(tmp, "db.json"), AGRINEXUS_SPACES_PATH: path.join(tmp, "spaces.json"), OPENAI_API_KEY: "", DATABASE_URL: "", AGRINEXUS_STATE_STORE: "blob",
    AUTH_STORE: "blob", AGRINEXUS_RATE_LIMIT_PER_WINDOW: "100000" } });
});
test.after(async () => { await server?.stop?.(); });

// (an unfinished form still counts as a try, so no accounts need to be made to reach the limit)
const attempt = () => fetch(`${server.base}/api/koachlearn/signup`, { method: "POST", headers: { "content-type": "application/json", origin: "https://koachlearn.com" }, body: "{}" }).then(res => res.status);

test("100 tries an hour from one address are let through, and the next is asked to wait", async () => {
  for (let i = 1; i <= 100; i += 1) assert.equal(await attempt(), 400, `try ${i}`);
  assert.equal(await attempt(), 429);
});
