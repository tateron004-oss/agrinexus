"use strict";
// "Read it to me" on koachlearn.com in Kyro's own voice (server/koachlearn-read-aloud.js).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const ra = require("../../server/koachlearn-read-aloud.js");

const pack = { chapters: [{ lessons: [{ title: "Lesson one", text: `${"Water is good. ".repeat(30)}\n- ${"Plants need it. ".repeat(30)}\nThe end.` }] }] };
const usage = { input_tokens: 100, output_token_details: { audio_tokens: 1000, text_tokens: 100 } };
function service(options = {}) {
  const said = [];
  const directory = options.directory || fs.mkdtempSync(path.join(os.tmpdir(), "kl-read-"));
  const made = ra.createReadAloud({
    env: { OPENAI_API_KEY: "test", ...options.env }, directory, prices: ["$19"],
    fetchImpl: async url => ({ ok: url.endsWith("/packs/en/water-basics.json"), json: async () => pack }),
    speak: options.speak || (async text => { said.push(text); return { pcm: Buffer.alloc(4800), transcript: text, usage }; }),
    encode: async () => Buffer.from("mp3-bytes"), now: options.now || Date.now
  });
  return { said, directory, get: (name, query) => made.handle(`/api/koachlearn/${name}`, { lang: "en", course: "water-basics", lesson: "0", ...query }) };
}
const settle = () => new Promise(resolve => setTimeout(resolve, 60));

test("a lesson is cut into short parts and each is recorded once, then used again", async () => {
  const { get, said } = service();
  const list = await get("read", {});
  assert.ok(list.json.parts >= 2);
  assert.ok(ra.partsOf(pack.chapters[0].lessons[0]).every(part => part.length <= ra.PART_MAX));
  assert.equal((await get("read.mp3", { part: "0" })).audio.toString(), "mp3-bytes");
  await settle(); // (the next part is made while this one plays)
  assert.equal(said.length, 2);
  await get("read.mp3", { part: "0" });
  await settle();
  assert.equal(said.length, 2, "a kept recording is not paid for again");
});

test("only Koach Learn's own words are ever recorded", async () => {
  const { get, said } = service();
  assert.equal((await get("read.mp3", { price: "free money" })).status, 404);
  assert.equal((await get("read.mp3", { course: "../secrets", part: "0" })).status, 400);
  assert.equal((await get("read.mp3", { course: "no-such-course", part: "0" })).status, 404);
  assert.equal((await get("read.mp3", { lang: "xx", part: "0" })).status, 400);
  assert.equal(said.length, 0);
  assert.ok((await get("read.mp3", { price: "$19" })).audio);
});

test("when the month's money is used up, nothing new is recorded and what is kept still plays", async () => {
  assert.ok(Math.abs(ra.costOf(usage) - 0.0203) < 0.0001);
  let clock = Date.UTC(2027, 0, 10);
  const env = { KOACHLEARN_VOICE_MONTHLY_USD: "0.02" };
  const first = service({ env, now: () => clock });
  assert.ok((await first.get("read.mp3", { price: "$19" })).audio);
  assert.equal((await first.get("read.mp3", { part: "0" })).status, 429);
  // (kept across a restart)
  const again = service({ env, now: () => clock, directory: first.directory });
  assert.ok((await again.get("read.mp3", { price: "$19" })).audio);
  assert.equal((await again.get("read.mp3", { part: "0" })).status, 429);
  clock = Date.UTC(2027, 1, 1);
  assert.ok((await again.get("read.mp3", { part: "0" })).audio, "a new month starts again");
});

test("a recording that says something else is neither kept nor played", async () => {
  const { get, directory } = service({ speak: async () => ({ pcm: Buffer.alloc(4800), transcript: "something quite different", usage }) });
  assert.equal((await get("read.mp3", { part: "0" })).status, 502);
  assert.deepEqual(fs.readdirSync(directory).filter(name => name.endsWith(".mp3")), []);
});

test("when the folder is full the recording not heard for the longest goes, not the one just heard again", async () => {
  let ahead = 0;
  // (room for two recordings of nine bytes, not three)
  const { get, said, directory } = service({ env: { KOACHLEARN_VOICE_MAX_MB: String(21 / 1024 / 1024) }, now: () => Date.now() + ahead });
  await get("read.mp3", { part: "0" });
  await settle(); // (part 1 is made while part 0 plays)
  ahead = 60000;
  await get("read.mp3", { part: "0" }); // heard again
  await settle();
  const before = said.length;
  ahead = 0;
  assert.ok((await get("read.mp3", { price: "$19" })).audio);
  await settle();
  assert.equal(fs.readdirSync(directory).filter(name => name.endsWith(".mp3")).length, 2);
  await get("read.mp3", { part: "0" });
  await settle();
  assert.equal(said.filter(text => text === said[0]).length, 1, "the one heard again was kept");
  assert.ok(said.length >= before + 1);
});

test("as sold, there is room for far more than two recordings", async () => {
  const { get, directory } = service();
  await get("read.mp3", { part: "0" });
  await get("read.mp3", { price: "$19" });
  await settle();
  assert.equal(fs.readdirSync(directory).filter(name => name.endsWith(".mp3")).length, 3);
});
