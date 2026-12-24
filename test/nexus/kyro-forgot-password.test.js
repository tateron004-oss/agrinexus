"use strict";
// "Forgot password?" on Kyro's front door: the letter is really handed to the email service (Resend, which the live service is set to), its link leads back to Kyro, and the new password works.
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { startServer } = require("../helpers/free-port.js");

const root = path.resolve(__dirname, "..", "..");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "kyro-forgot-"));
const outbox = path.join(tmp, "outbox.jsonl");
// stands in for the email company inside the server process: nothing leaves this computer
const stub = path.join(tmp, "stub.js");
fs.writeFileSync(stub, `const fs = require("fs"); const real = globalThis.fetch;
globalThis.fetch = async (url, options) => String(url) === "https://api.resend.com/emails"
  ? (fs.appendFileSync(${JSON.stringify(outbox)}, options.body + "\\n"), new Response('{"id":"test-message"}', { status: 200, headers: { "content-type": "application/json" } }))
  : real(url, options);`);
let server;

const call = async (route, body) => {
  const res = await fetch(`${server.base}${route}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return { status: res.status, json: await res.json().catch(() => ({})) };
};
const letters = () => (fs.existsSync(outbox) ? fs.readFileSync(outbox, "utf8").trim().split("\n").map(line => JSON.parse(line)) : []);

test.before(async () => {
  fs.copyFileSync(path.join(root, "db.json"), path.join(tmp, "db.json"));
  server = await startServer({ env: { NODE_OPTIONS: `--require ${stub.replace(/\\/g, "/")}`, AGRINEXUS_DB_PATH: path.join(tmp, "db.json"), AGRINEXUS_SPACES_PATH: path.join(tmp, "spaces.json"), OPENAI_API_KEY: "", DATABASE_URL: "",
    AGRINEXUS_STATE_STORE: "blob", AUTH_STORE: "blob", NEXUS_EMAIL_PROVIDER: "resend", RESEND_API_KEY: "test-only-not-a-key", NEXUS_EMAIL_FROM: "kyro@example.com", PUBLIC_BASE_URL: "https://kyro.example", AGRINEXUS_RATE_LIMIT_PER_WINDOW: "100000" } });
});
test.after(async () => { await server?.stop?.(); });

test("the letter goes to the person in their language with a link back to Kyro, and the new password signs them in", async () => {
  const person = { name: "Amina", email: `amina-${crypto.randomUUID().slice(0, 8)}@example.com`, password: crypto.randomBytes(9).toString("base64url") };
  assert.equal((await call("/api/auth/signup", person)).status, 201);
  const asked = await call("/api/auth/password-reset", { email: person.email, language: "sw", link: true });
  assert.deepEqual(asked.json, { ok: true, status: "sent" });
  const [letter] = letters();
  assert.deepEqual([letter.from, letter.to], ["kyro@example.com", [person.email]]);
  assert.equal(letter.subject, "Nenosiri lako la Kyro");
  const link = letter.text.split("\n").find(line => line.startsWith("http"));
  assert.ok(link.startsWith("https://kyro.example/#lang=sw&reset="), link.slice(0, 40)); // (our own address, never one the request claimed)
  const token = new URLSearchParams(link.split("#")[1]).get("reset");
  assert.equal((await call("/api/auth/password-reset/confirm", { email: person.email, token, newPassword: "short", link: true })).json.code, "password");
  const newPassword = crypto.randomBytes(9).toString("base64url");
  assert.equal((await call("/api/auth/password-reset/confirm", { email: person.email, token, newPassword, link: true })).status, 200);
  assert.equal((await call("/api/login", { email: person.email, password: newPassword })).status, 200);
  assert.equal((await call("/api/login", { email: person.email, password: person.password })).status, 401);
  assert.equal((await call("/api/auth/password-reset/confirm", { email: person.email, token, newPassword, link: true })).status, 400); // (a link works once)
});

test("an email with no account gets the same answer and no letter", async () => {
  const before = letters().length;
  assert.deepEqual((await call("/api/auth/password-reset", { email: "nobody-here@example.com", link: true })).json, { ok: true, status: "sent" });
  assert.equal(letters().length, before);
});
