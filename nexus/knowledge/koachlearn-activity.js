"use strict";
// When each learner studies with Kyro, and for how long (owner, 4 Dec 2026: "a completion dashboard where we could track progress and see when students logged on and how long they were
// on the site learning ... for orgs ... or even their own"). Every lesson or final-test turn is noted; turns less than 15 minutes apart are one study session, and a session's time runs
// from its first turn to its last, plus 2 minutes for reading the last answer. Only study time with Kyro is counted, never time the page is merely left open.
//
// One record per learner (workspace koachlearn-activity:<userId>), owned by the learner: the last 200 sessions, minutes per day for about a year, and the total.
// Writes are kept to at most one a minute per learner (each write keeps a version row), so up to a minute of the newest session can be lost on a restart.
//
//   createActivityLog(records, { now }) -> { note(scope, { course, slug, kind }), read(scope) }
//   dashboardView(progress, activity, { days }) -> what the dashboard page shows

const GAP_MS = 15 * 60 * 1000;
const READING_MS = 2 * 60 * 1000;
const WRITE_EVERY_MS = 60 * 1000;
const MAX_SESSIONS = 200;
const MAX_DAYS = 400;
const RECORD = Object.freeze({ recordType: "koachlearn-study-activity", workspace: userId => `koachlearn-activity:${userId}` });

const minutesOf = session => Math.max(1, Math.round((Date.parse(session.end) - Date.parse(session.start) + READING_MS) / 60000));
const dayOf = iso => String(iso).slice(0, 10);

// (pure: one more turn added to what is kept)
function addTurn(data, { at, course = "", kind = "lesson" }) {
  const sessions = Array.isArray(data && data.sessions) ? data.sessions.map(item => ({ ...item, courses: [...(item.courses || [])] })) : [];
  const days = { ...((data && data.days) || {}) };
  const last = sessions[sessions.length - 1];
  const name = String(course || "").slice(0, 120);
  let session = last && Date.parse(at) - Date.parse(last.end) <= GAP_MS && Date.parse(at) >= Date.parse(last.start) ? last : null;
  let fresh = false;
  if (!session) { session = { start: at, end: at, turns: 0, tests: 0, courses: [] }; sessions.push(session); fresh = true; }
  const before = fresh ? 0 : minutesOf(session);
  session.end = at; session.turns += 1; if (kind === "test") session.tests += 1;
  if (name && !session.courses.includes(name) && session.courses.length < 5) session.courses.push(name);
  const added = minutesOf(session) - before;
  // (minutes are added to the day the session started)
  days[dayOf(session.start)] = (Number(days[dayOf(session.start)]) || 0) + added;
  const keptDays = Object.keys(days).sort().slice(-MAX_DAYS);
  return { sessions: sessions.slice(-MAX_SESSIONS), days: Object.fromEntries(keptDays.map(day => [day, days[day]])), totalMinutes: (Number(data && data.totalMinutes) || 0) + added, lastAt: at, fresh };
}

function createActivityLog(records, { now = () => new Date() } = {}) {
  const kept = new Map(); // `${tenantId}:${userId}` -> { data, wroteAt }
  async function read({ tenantId, userId }) {
    if (!records?.list || !tenantId || !userId) return null;
    const cached = kept.get(`${tenantId}:${userId}`);
    if (cached) return cached.data;
    const rows = await records.list({ tenantId, ownerId: userId, workspaceId: RECORD.workspace(userId), recordType: RECORD.recordType, limit: 1 }).catch(() => []);
    const data = rows && rows[0] && rows[0].data;
    return data && typeof data === "object" ? data : null;
  }
  async function note({ tenantId, userId }, { course, kind } = {}) {
    if (!records?.upsertSingleton || !tenantId || !userId) return null;
    const key = `${tenantId}:${userId}`;
    const current = kept.has(key) ? kept.get(key).data : await read({ tenantId, userId });
    const at = now().toISOString();
    const { fresh, ...data } = addTurn(current, { at, course, kind });
    const wroteAt = kept.has(key) ? kept.get(key).wroteAt : 0;
    const write = fresh || Date.parse(at) - wroteAt >= WRITE_EVERY_MS;
    kept.set(key, { data, wroteAt: write ? Date.parse(at) : wroteAt });
    if (kept.size > 5000) kept.delete(kept.keys().next().value);
    if (write) await records.upsertSingleton({ tenantId, ownerId: userId, workspaceId: RECORD.workspace(userId), recordType: RECORD.recordType, classification: "standard",
      data, provenance: { source: "kyro-course-tutor" }, actorId: userId }).catch(() => null);
    return data;
  }
  return Object.freeze({ note, read });
}

// What the dashboard shows for one learner: each course (lesson reached, final test, certificate), study time (all, last 7 and 30 days, per day for the last 30), and the recent sessions.
function dashboardView(progress, activity, { now = () => new Date(), days = 30, sessions = 20 } = {}) {
  const courses = Object.entries((progress && progress.courses) || {}).map(([slug, item]) => {
    const final = item.final || null;
    return { slug, name: item.name || slug, lang: item.lang || "en", lesson: Math.min((Number(item.lesson) || 0) + 1, Number(item.total) || 0), total: Number(item.total) || 0, lessonsDone: Boolean(item.done),
      test: final ? { attempts: Number(final.attempts) || 0, best: Number(final.best) || 0, total: Number(final.total) || 0, passed: Boolean(final.passed) } : null,
      certificate: final && final.certificate ? final.certificate : null, lastAt: item.at || null };
  }).sort((a, b) => String(b.lastAt).localeCompare(String(a.lastAt)));
  const perDay = (activity && activity.days) || {};
  const today = now();
  const series = [];
  for (let back = days - 1; back >= 0; back -= 1) {
    const day = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - back)).toISOString().slice(0, 10);
    series.push({ day, minutes: Number(perDay[day]) || 0 });
  }
  const sum = list => list.reduce((total, item) => total + item.minutes, 0);
  const recent = ((activity && activity.sessions) || []).slice(-sessions).reverse().map(item => ({ start: item.start, end: item.end, minutes: minutesOf(item), courses: item.courses || [], tests: item.tests || 0 }));
  return {
    courses,
    coursesStarted: courses.length,
    lessonsFinished: courses.filter(item => item.lessonsDone).length,
    certificates: courses.filter(item => item.certificate).length,
    minutes: { total: Number(activity && activity.totalMinutes) || 0, last7: sum(series.slice(-7)), last30: sum(series) },
    perDay: series,
    sessions: recent,
    lastActive: (activity && activity.lastAt) || (courses[0] && courses[0].lastAt) || null
  };
}

module.exports = Object.freeze({ createActivityLog, addTurn, dashboardView, minutesOf, RECORD, GAP_MS });

// (one log per record store, shared by Kyro's tutor and the dashboard, so the dashboard sees the newest minute too)
const logs = new WeakMap();
function activityLogFor(records) {
  if (!records || typeof records !== "object") return null;
  if (!logs.has(records)) logs.set(records, createActivityLog(records));
  return logs.get(records);
}
module.exports = Object.freeze({ ...module.exports, activityLogFor });
