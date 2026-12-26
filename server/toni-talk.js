"use strict";
// TONI TALKS LIKE KYRO (owner, 25 December 2026: the teacher should react like Kyro). The lesson itself stays filmed; when the learner wants to talk, the phone holds a live
// voice conversation with Toni, using Kyro's own speech settings. The key stays here: the phone sends its connection offer and gets the answer back.
// A live conversation costs by the minute, so every one is ended here after a few minutes, there are only so many a day for a learner, and the whole site has a month's
// worth of minutes as a safety stop. (Each learner's minutes for a course are counted by the lesson itself: nexus/knowledge/toni-lesson.js.)
//   OPENAI_API_KEY, TONI_TALK_SECONDS, TONI_TALK_PER_DAY, TONI_TALK_MINUTES_PER_MONTH, TONI_TALK_MODEL
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");

const CALLS = "https://api.openai.com/v1/realtime/calls";
// (the smaller voice model got these four wrong in live tests, so they keep the full one; the others use the small one, at about a third of the price)
const FULL_MODEL_LANGUAGES = new Set(["ha", "yo", "ig", "am"]);

function createToniTalk({ env = process.env, fetchImpl = (...args) => fetch(...args), session: kyroSession, directory = "", now = Date.now, log = () => {}, setTimer = setTimeout } = {}) {
  const seconds = Number(env.TONI_TALK_SECONDS || 240);
  const perDay = Number(env.TONI_TALK_PER_DAY || 100); // (every question in a lesson can open one: this only stops a runaway page)
  const monthSeconds = Number(env.TONI_TALK_MINUTES_PER_MONTH || 3000) * 60;
  const folder = directory || path.join(fs.existsSync("/var/data") ? "/var/data" : os.tmpdir(), "toni-talk");
  const countFile = path.join(folder, "count.json");
  const open = new Map(); // id -> { userId, language, until, said }
  const days = new Map(); // userId -> [when]
  let month = null;

  async function monthly() {
    const name = new Date(now()).toISOString().slice(0, 7);
    if (!month) month = await fs.promises.readFile(countFile, "utf8").then(JSON.parse).catch(() => ({ month: name, seconds: 0 }));
    if (month.month !== name) month = { month: name, seconds: 0 };
    month.seconds = Number(month.seconds) || 0;
    return month;
  }
  const keep = book => fs.promises.mkdir(folder, { recursive: true }).then(() => fs.promises.writeFile(countFile, JSON.stringify(book))).catch(() => {});

  async function start({ userId, language, sdp, instructions, tools, seconds: allowed = seconds }) {
    const key = String(env.OPENAI_API_KEY || "").trim();
    if (!key) return { error: "off" };
    if (typeof sdp !== "string" || !sdp.startsWith("v=0") || sdp.length > 40000) return { error: "bad" };
    const today = (days.get(userId) || []).filter(at => now() - at < 24 * 3600000);
    if (today.length >= perDay) return { error: "day" };
    const book = await monthly();
    const length = Math.max(1, Math.min(seconds, Math.floor(allowed)));
    if (book.seconds + length > monthSeconds) return { error: "month" };
    const base = await kyroSession(language, userId);
    const session = { ...base, ...(FULL_MODEL_LANGUAGES.has(language) ? {} : { model: env.TONI_TALK_MODEL || "gpt-realtime-2.1-mini" }), instructions, tools, tool_choice: "auto" };
    const form = new FormData();
    form.set("sdp", sdp);
    form.set("session", JSON.stringify(session));
    const response = await fetchImpl(CALLS, { method: "POST", signal: AbortSignal.timeout(20000),
      headers: { Authorization: `Bearer ${key}`, "OpenAI-Safety-Identifier": crypto.createHash("sha256").update(String(userId)).digest("hex") }, body: form });
    const answer = await response.text();
    if (!response.ok) { log({ event: "toni_talk.refused", status: response.status, why: answer.slice(0, 200) }); return { error: "busy" }; }
    days.set(userId, [...today, now()]);
    if (days.size > 5000) days.delete(days.keys().next().value);
    book.seconds += length; // (counted in full now; what is not used is given back when the learner's page says it ended)
    await keep(book);
    const id = crypto.randomBytes(9).toString("hex");
    const talk = { userId, language, started: now(), until: now() + length * 1000, length, said: 0 };
    open.set(id, talk);
    // (ended from here as well, so a page left open cannot go on being paid for)
    const call = String(response.headers?.get?.("location") || "").split("/").pop();
    talk.hangup = () => { if (call) void fetchImpl(`${CALLS}/${encodeURIComponent(call)}/hangup`, { method: "POST", headers: { Authorization: `Bearer ${key}` } }).catch(() => {}); };
    talk.timer = setTimer(() => { open.delete(id); talk.hangup(); }, length * 1000);
    talk.timer?.unref?.();
    return { sdp: answer, id, seconds: length, written: (session.output_modalities || []).includes("text") };
  }

  // The learner's page says a conversation is over: it is hung up at once, and only the time it was open is counted. -> { used, length } | null
  async function end(userId, id) {
    const talk = open.get(String(id));
    if (!talk || talk.userId !== userId) return null;
    open.delete(String(id));
    clearTimeout(talk.timer);
    talk.hangup();
    const used = Math.min(talk.length, Math.max(0, Math.ceil((now() - talk.started) / 1000)));
    const book = await monthly();
    book.seconds = Math.max(0, book.seconds - (talk.length - used));
    await keep(book);
    return { used, length: talk.length };
  }

  // A language whose live voice is not good enough writes her words instead, and they are said in her recorded voice: only for a conversation that is really open.
  function mayWrite(userId, id) {
    const talk = open.get(String(id));
    if (!talk || talk.userId !== userId || now() > talk.until || talk.said >= 40) return null;
    talk.said += 1;
    return talk.language;
  }

  return Object.freeze({ start, end, mayWrite });
}

module.exports = { createToniTalk };
