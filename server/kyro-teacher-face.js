"use strict";
// Toni's face in the Koach Learn classroom: a talking-photo service (Simli) moves her lips to the lesson voice (owner, 24 December 2026: "interactive and animated is how we
// win the day"; her picture and likeness are used with her approval). The service's key stays here; the learner's page gets a short-lived session token and nothing else.
// The service charges by the minute, so every session is counted: so many minutes a learner a day, so many a month for everyone (owner: "this cost cannot be expensive").
// A session is charged in full when it starts, and what was not used is given back when the page says it has ended (the time is measured here, not taken from the page).
// With no key set, or at a limit, the answer is "no face" and the classroom shows her still picture, with the same voice.
//   KOACHLEARN_TEACHER_FACE_KEY (or SIMLI_API_KEY), KOACHLEARN_TEACHER_FACE_ID, KOACHLEARN_TEACHER_MONTHLY_MINUTES, KOACHLEARN_TEACHER_DAILY_MINUTES
const crypto = require("crypto");

const ENDPOINT = "https://api.simli.ai/compose/token";
const FACE_ID = "d32e2000-cc19-47f2-a78b-83d126e39c82"; // Toni
const MAX_SECONDS = 600; // one session; the page starts another if the lesson goes on
const MIN_SECONDS = 60; // less than this left is not worth starting
const QUIET_SECONDS = 60;
const MONTHLY_MINUTES = 5000; // (the plan has 5,500)
const DAILY_MINUTES = 90; // one learner, one day: what a course is priced for

const minutes = (value, fallback) => (Number.isFinite(Number(value)) && String(value ?? "").trim() !== "" ? Math.max(0, Number(value)) : fallback);

function createTeacherFace({ env = process.env, fetchImpl = (...args) => fetch(...args), now = () => Date.now(), timeoutMs = 8000 } = {}) {
  const key = () => String(env.KOACHLEARN_TEACHER_FACE_KEY || env.SIMLI_API_KEY || "").trim();

  // The counts live in the saved state (db.teacherFace), so a restart does not forget them.
  function counts(db) {
    const at = new Date(now()).toISOString();
    const month = at.slice(0, 7), day = at.slice(0, 10);
    const book = db.teacherFace && typeof db.teacherFace === "object" ? db.teacherFace : (db.teacherFace = {});
    if (book.month !== month) { book.month = month; book.monthSeconds = 0; }
    if (book.day !== day) { book.day = day; book.users = {}; }
    book.users = book.users || {};
    book.open = book.open || {};
    for (const [id, session] of Object.entries(book.open)) if (now() - session.startedAt > MAX_SECONDS * 1000) delete book.open[id]; // (never ended: it stays charged in full)
    return book;
  }
  function charge(book, userId, seconds, day = book.day, month = book.month) {
    if (month === book.month) book.monthSeconds = Math.max(0, (book.monthSeconds || 0) + seconds);
    if (day === book.day) book.users[userId] = Math.max(0, (book.users[userId] || 0) + seconds);
  }

  async function start(db, userId) {
    if (!key()) return { ok: false, reason: "off" };
    const book = counts(db);
    const monthLeft = minutes(env.KOACHLEARN_TEACHER_MONTHLY_MINUTES, MONTHLY_MINUTES) * 60 - (book.monthSeconds || 0);
    const dayLeft = minutes(env.KOACHLEARN_TEACHER_DAILY_MINUTES, DAILY_MINUTES) * 60 - (book.users[userId] || 0);
    if (monthLeft < MIN_SECONDS) return { ok: false, reason: "month" };
    if (dayLeft < MIN_SECONDS) return { ok: false, reason: "day" };
    const seconds = Math.floor(Math.min(MAX_SECONDS, monthLeft, dayLeft));
    const id = crypto.randomUUID();
    charge(book, userId, seconds); // (before the call, so two starts at once cannot both use the last minutes)
    book.open[id] = { userId, seconds, startedAt: now(), day: book.day, month: book.month };
    const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl(ENDPOINT, {
        method: "POST", signal: controller.signal,
        headers: { "content-type": "application/json", "x-simli-api-key": key() },
        body: JSON.stringify({ faceId: String(env.KOACHLEARN_TEACHER_FACE_ID || FACE_ID), handleSilence: true, maxSessionLength: seconds, maxIdleTime: QUIET_SECONDS })
      });
      const made = await response.json().catch(() => ({}));
      if (!response.ok || !made.session_token) throw new Error(`the face service answered ${response.status}`);
      return { ok: true, id, token: made.session_token, seconds };
    } catch (error) {
      charge(book, userId, -seconds);
      delete book.open[id];
      return { ok: false, reason: "busy", detail: String(error && error.message || error).slice(0, 120) };
    } finally { clearTimeout(timer); }
  }

  function end(db, userId, id) {
    const book = counts(db);
    const session = book.open[String(id || "")];
    if (!session || session.userId !== userId) return { ok: false };
    delete book.open[String(id)];
    const used = Math.min(session.seconds, Math.ceil((now() - session.startedAt) / 1000));
    charge(book, userId, used - session.seconds, session.day, session.month);
    return { ok: true, seconds: used };
  }

  return Object.freeze({ start, end, on: () => Boolean(key()) });
}

module.exports = Object.freeze({ createTeacherFace, MAX_SECONDS, MONTHLY_MINUTES, DAILY_MINUTES, FACE_ID });
