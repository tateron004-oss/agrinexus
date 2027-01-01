"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
const calls = require("../../nexus/business/reminder-calls.js");
const { OpenEndedPlanner } = require("../../nexus/brain/planner.js");

// 31 December 2026, Kyro for Business: reminder calls, first stage (a practice call to the owner's own phone). Every business, name and number below is made up.

const LANGS = ["en", "es", "fr", "pt", "ar", "sw", "ha", "am", "yo", "ig"];
const BOOKING = { day: "2099-03-04", time: "14:30", business: "Sunrise Repairs" };
const said = result => result.say.join(" ");
// how each language names the keys 1, 2, 3 and 9: words where the voice said the digits wrongly
const KEYS = { sw: ["moja", "mbili", "tatu", "tisa"], ha: ["ɗaya", "biyu", "uku", "tara"], am: ["አንድ", "ሁለት", "ሦስት", "ዘጠኝ"], yo: ["ọ̀kan", "èjì", "ẹ̀ta", "ẹ̀sán"], ig: ["otu", "abụọ", "atọ", "itoolu"] };

test("all ten languages say who is calling, the booking and the keys, with nothing left unfilled", () => {
  assert.deepEqual(Object.keys(calls.WORDS).sort(), [...LANGS].sort());
  for (const lang of LANGS) {
    const first = calls.turn({ lang, ...BOOKING });
    assert.match(said(first), /Kyro|كايرو|ካይሮ/, `${lang} names Kyro`);
    assert.match(said(first), /Sunrise Repairs/, lang);
    for (const key of KEYS[lang] || ["1", "2", "3", "9"]) assert.ok(first.say.at(-1).includes(key), `${lang} offers key ${key}`);
    assert.equal(first.next, "key");
    for (const word of Object.values(calls.WORDS[lang])) assert.ok(String(word).trim(), `${lang} has every line`);
    for (const result of [first, calls.turn({ lang, step: "key", digits: "1" }), calls.turn({ lang, step: "message", heard: "I will be late." })]) assert.doesNotMatch(said(result), /\{\w+\}/, lang);
  }
});

test("the day and time are said; Kiswahili counts the hours from six", () => {
  assert.match(said(calls.turn({ lang: "en", ...BOOKING })), /on Wednesday, March 4 at 2:30 PM\./);
  assert.match(said(calls.turn({ lang: "sw", ...BOOKING })), /saa 8:30 mchana\./);
});

test("one key confirms, cancels, leaves a message or stops the calls; a practice call says nothing changed", () => {
  const key = digits => calls.turn({ lang: "en", step: "key", digits });
  assert.equal(key("1").outcome, "confirmed");
  assert.equal(key("2").outcome, "cancelled");
  assert.equal(key("9").outcome, "stop");
  assert.equal(key("3").next, "message");
  for (const digits of ["1", "2", "9"]) {
    assert.equal(key(digits).next, null);
    assert.match(said(key(digits)), /practice call, so nothing was changed\. Goodbye\./);
  }
  assert.match(said(calls.turn({ lang: "en", step: "message", heard: "I will be ten minutes late." })), /^I heard: I will be ten minutes late\. Thank you\./);
  assert.match(said(calls.turn({ lang: "en", step: "message", heard: "" })), /did not hear a message/);
});

test("no key, or a wrong key, is asked once more and then the call ends", () => {
  const again = calls.turn({ lang: "en", step: "key", digits: "" });
  assert.equal(again.next, "key");
  assert.equal(again.attempt, 2);
  assert.equal(calls.turn({ lang: "en", step: "key", digits: "7", attempt: 1 }).next, "key");
  const over = calls.turn({ lang: "en", step: "key", digits: "", attempt: 2 });
  assert.equal(over.next, null);
  assert.match(said(over), /Goodbye\./);
});

test("the phone instructions take one key, record a message, and escape the address", async () => {
  const speak = async (text, locale) => `<Say language="${locale}">${text}</Say>`;
  const build = (query, extra = {}) => calls.twiml({ query, business: "Sunrise Repairs", base: "https://example.test", speak, ...extra });
  const start = await build({ lang: "fr", day: "2099-03-04", time: "14:30" });
  assert.match(start.xml, /<Gather input="dtmf" numDigits="1"[^>]*actionOnEmptyResult="true" action="https:\/\/example\.test\/api\/voice\/phone\/reminder\?lang=fr&amp;day=2099-03-04&amp;time=14%3A30&amp;try=1&amp;step=key"/);
  assert.match(start.xml, /<Say language="fr-FR">Bonjour\./);
  const record = await build({ lang: "en", step: "key", try: "1" }, { digits: "3" });
  assert.match(record.xml, /<Record action="[^"]+step=message"[^>]*maxLength="20"/);
  const done = await build({ lang: "en", step: "key", try: "1" }, { digits: "1" });
  assert.equal(done.outcome, "confirmed");
  assert.match(done.xml, /<Hangup\/>/);
  assert.doesNotMatch(done.xml, /<Gather|<Record/);
  // a made-up language, step or day is not passed on
  const odd = await build({ lang: "zz", step: "nonsense", day: "<x>", time: "<y>" });
  assert.match(odd.xml, /<Say language="en-US">/);
  assert.doesNotMatch(odd.xml, /<x>|<y>|zz/);
});

test("only a request for a practice reminder call is heard as one", () => {
  assert.deepEqual(calls.sampleReminderRequest("Call my phone with a sample reminder."), { lang: "en" });
  assert.deepEqual(calls.sampleReminderRequest("ring me with a practice reminder in Spanish"), { lang: "es" });
  assert.deepEqual(calls.sampleReminderRequest("Make a test reminder call in Swahili"), { lang: "sw" });
  for (const other of ["Remind me to call my phone company", "call Jane", "call me at five", "set a reminder to call the clinic", "what is a sample reminder", "", "send a test reminder email"]) {
    assert.equal(calls.sampleReminderRequest(other), null, other);
  }
});

test("asked of Kyro, the practice call is placed; for anyone who is not the owner the words go on as before", async () => {
  const asked = [];
  const planner = reminderSample => new OpenEndedPlanner({ model: { plan: async () => { throw new Error("no planning model"); }, respond: async () => "An ordinary answer." }, tools: { list: async () => [] }, applications: { list: () => [] }, memory: { search: async () => [] }, reminderSample });
  const owner = planner(async request => { asked.push(request); return "I am calling your phone now."; });
  const plan = await owner.plan({ command: { text: "Kyro, call my phone with a sample reminder in French", tenantId: "t", actorId: "u1", locale: "en" }, context: { timeZone: "UTC" } });
  assert.deepEqual(asked, [{ tenantId: "t", userId: "u1", lang: "fr" }]);
  assert.match(JSON.stringify(plan), /I am calling your phone now\./);
  const other = planner(async () => null);
  const after = await other.plan({ command: { text: "call my phone with a sample reminder", tenantId: "t", actorId: "u2", locale: "en" }, context: { timeZone: "UTC" } }).catch(error => ({ error: error.message }));
  assert.doesNotMatch(JSON.stringify(after), /calling your phone/);
});

// ---- on the real server: the phone service must sign what it sends --------------------------------------------------------------------------------------------------------------
const root = path.join(__dirname, "..", "..");
const freePort = () => new Promise(resolve => { const probe = net.createServer(); probe.listen(0, () => { const { port } = probe.address(); probe.close(() => resolve(port)); }); });

test("on a real server, a signed call is answered key by key and an unsigned one is refused", async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "reminder-calls-"));
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const env = { TWILIO_AUTH_TOKEN: "made-up-token", SESSION_SECRET: "made-up-secret", PUBLIC_BASE_URL: base };
  const db = path.join(dir, "db.json");
  fs.copyFileSync(path.join(root, "db.json"), db);
  const server = spawn(process.execPath, ["server.js"], { cwd: root, env: { ...process.env, ...env, PORT: String(port), AGRINEXUS_DB_PATH: db, AGRINEXUS_SPACES_PATH: path.join(dir, "spaces.json"), OPENAI_API_KEY: "", DATABASE_URL: "", NEXUS_DISABLE_LOCAL_ENV_FILES: "true" }, stdio: "ignore", windowsHide: true });
  t.after(() => { server.kill(); fs.rmSync(dir, { recursive: true, force: true }); });
  let up = false;
  for (let i = 0; i < 100 && !up; i += 1) {
    up = await fetch(`${base}/api/healthz`).then(res => res.ok).catch(() => false);
    if (!up) await new Promise(resolve => setTimeout(resolve, 300));
  }
  assert.ok(up, "the server started");
  const post = async (pathname, form, signed = true) => {
    const params = Object.keys(form).sort().map(key => `${key}${form[key]}`).join("");
    const signature = crypto.createHmac("sha1", env.TWILIO_AUTH_TOKEN).update(`${base}${pathname}${params}`).digest("base64");
    const res = await fetch(`${base}${pathname}`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", "x-twilio-signature": signed ? signature : "wrong" }, body: new URLSearchParams(form).toString() });
    return { status: res.status, text: await res.text() };
  };
  const first = "/api/voice/phone/reminder?lang=es&day=2099-03-04&time=10%3A00";
  assert.equal((await post(first, { CallSid: "CA00000000" }, false)).status, 403);
  const hello = await post(first, { CallSid: "CA00000000" });
  assert.equal(hello.status, 200);
  assert.match(hello.text, /<Gather input="dtmf"/);
  assert.match(hello.text, /Soy Kyro/);
  const next = /action="([^"]+)"/.exec(hello.text)[1].replace(/&amp;/g, "&").slice(base.length);
  const confirmed = await post(next, { CallSid: "CA00000000", Digits: "1" });
  assert.match(confirmed.text, /Su cita est/);
  assert.match(confirmed.text, /<Hangup\/>/);
});
