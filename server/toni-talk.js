"use strict";
// TONI TALKS LIKE KYRO (owner, 25 December 2026: the teacher should react like Kyro). The lesson itself stays filmed; when the learner wants to talk, the phone holds a live
// voice conversation with Toni, using Kyro's own speech settings. The key stays here: the phone sends its connection offer and gets the answer back.
// A live conversation costs by the minute, so every one is ended here after a few minutes, and there are only so many a day for a learner and a month for the site.
//   OPENAI_API_KEY, TONI_TALK_SECONDS, TONI_TALK_PER_DAY, TONI_TALK_PER_MONTH
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");

const CALLS = "https://api.openai.com/v1/realtime/calls";

function createToniTalk({ env = process.env, fetchImpl = (...args) => fetch(...args), session: kyroSession, directory = "", now = Date.now, log = () => {}, setTimer = setTimeout } = {}) {
  const seconds = Number(env.TONI_TALK_SECONDS || 240);
  const perDay = Number(env.TONI_TALK_PER_DAY || 20);
  const perMonth = Number(env.TONI_TALK_PER_MONTH || 300);
  const folder = directory || path.join(fs.existsSync("/var/data") ? "/var/data" : os.tmpdir(), "toni-talk");
  const countFile = path.join(folder, "count.json");
  const open = new Map(); // id -> { userId, language, until, said }
  const days = new Map(); // userId -> [when]
  let month = null;

  async function monthly() {
    const name = new Date(now()).toISOString().slice(0, 7);
    if (!month) month = await fs.promises.readFile(countFile, "utf8").then(JSON.parse).catch(() => ({ month: name, started: 0 }));
    if (month.month !== name) month = { month: name, started: 0 };
    return month;
  }

  async function start({ userId, language, sdp, instructions, tools }) {
    const key = String(env.OPENAI_API_KEY || "").trim();
    if (!key) return { error: "off" };
    if (typeof sdp !== "string" || !sdp.startsWith("v=0") || sdp.length > 40000) return { error: "bad" };
    const today = (days.get(userId) || []).filter(at => now() - at < 24 * 3600000);
    if (today.length >= perDay) return { error: "day" };
    const book = await monthly();
    if (book.started >= perMonth) return { error: "month" };
    const base = await kyroSession(language, userId);
    const session = { ...base, instructions, tools, tool_choice: "auto" };
    const form = new FormData();
    form.set("sdp", sdp);
    form.set("session", JSON.stringify(session));
    const response = await fetchImpl(CALLS, { method: "POST", signal: AbortSignal.timeout(20000),
      headers: { Authorization: `Bearer ${key}`, "OpenAI-Safety-Identifier": crypto.createHash("sha256").update(String(userId)).digest("hex") }, body: form });
    const answer = await response.text();
    if (!response.ok) { log({ event: "toni_talk.refused", status: response.status, why: answer.slice(0, 200) }); return { error: "busy" }; }
    days.set(userId, [...today, now()]);
    if (days.size > 5000) days.delete(days.keys().next().value);
    book.started += 1;
    await fs.promises.mkdir(folder, { recursive: true }).then(() => fs.promises.writeFile(countFile, JSON.stringify(book))).catch(() => {});
    const id = crypto.randomBytes(9).toString("hex");
    open.set(id, { userId, language, until: now() + seconds * 1000, said: 0 });
    // (ended from here as well, so a page left open cannot go on being paid for)
    const call = String(response.headers?.get?.("location") || "").split("/").pop();
    const timer = setTimer(() => {
      open.delete(id);
      if (call) void fetchImpl(`${CALLS}/${encodeURIComponent(call)}/hangup`, { method: "POST", headers: { Authorization: `Bearer ${key}` } }).catch(() => {});
    }, seconds * 1000);
    timer?.unref?.();
    return { sdp: answer, id, seconds, written: (session.output_modalities || []).includes("text") };
  }

  // A language whose live voice is not good enough writes her words instead, and they are said in her recorded voice: only for a conversation that is really open.
  function mayWrite(userId, id) {
    const talk = open.get(String(id));
    if (!talk || talk.userId !== userId || now() > talk.until || talk.said >= 40) return null;
    talk.said += 1;
    return talk.language;
  }

  return Object.freeze({ start, mayWrite });
}

module.exports = { createToniTalk };
