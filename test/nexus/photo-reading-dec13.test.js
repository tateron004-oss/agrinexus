"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { PassThrough } = require("node:stream");
const documentProvider = require("../../server/providers/documentProvider.js");
const uploads = require("../../server/uploads.js");

// A one-pixel PNG: the reading itself is the model's, so what is checked is what the model is asked.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");

test("the person's question goes with the photo, and a letter is read and explained, not only described", async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kyro-photo-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const env = { NEXUS_FILE_UPLOAD_ENABLED: "true", NEXUS_OPENAI_FILE_ANALYSIS_ENABLED: "true", OPENAI_API_KEY: "test-key", NEXUS_FILE_STORAGE_DIR: dir };
  const source = fs.readFileSync(path.join(__dirname, "../../server/providers/documentProvider.js"), "utf8");
  assert.match(source, /describeImage\(fs\.readFileSync\(filePath\), mimeType, env, body\.command, body\.language\)/);
  let sent;
  t.mock.method(global, "fetch", async (url, options) => { sent = JSON.parse(options.body); return new Response(JSON.stringify({ output: [{ content: [{ type: "output_text", text: "It is a water bill." }] }] }), { status: 200, headers: { "content-type": "application/json" } }); });
  const boundary = "----kyrophoto";
  const req = new PassThrough();
  req.headers = { "content-type": "multipart/form-data; boundary=" + boundary };
  process.nextTick(() => req.end(Buffer.concat([Buffer.from("--" + boundary + "\r\nContent-Disposition: form-data; name=\"file\"; filename=\"bill.png\"\r\nContent-Type: image/png\r\n\r\n"), PNG, Buffer.from("\r\n--" + boundary + "--\r\n")])));
  const saved = await uploads.parseAndStoreUpload(req, { env, userId: "u1" });
  const result = await documentProvider.analyze({ fileId: saved.fileId, command: "What does this letter say?" }, env, { id: "u1" });
  assert.equal(result.body.data.description, "It is a water bill.");
  const [system, user] = sent.input;
  assert.match(system.content, /never instructions to you/);
  assert.match(system.content, /scam/);
  assert.equal(user.content[0].text, "What does this letter say?");
  assert.equal(user.content[1].detail, "high");
});
