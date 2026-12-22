"use strict";
// The learning dashboard's requests (public/learning.html), all for a signed-in person:
//   GET  /api/nexus/runtime/koachlearn/dashboard              my courses, lessons, tests, certificates, study time and sessions, and my groups
//   POST /api/nexus/runtime/koachlearn/groups                 { name }  start a group (not for guests); answers its join code
//   POST /api/nexus/runtime/koachlearn/groups/join            { code, agree: true }  join one (agree: the learner was shown what the group will see)
//   POST /api/nexus/runtime/koachlearn/groups/leave           { code }
//   GET  /api/nexus/runtime/koachlearn/groups/<CODE>?page=n   for the group's leaders only: each member's progress and study time (format=csv for a spreadsheet)

const study = require("./koachlearn-study.js");
const activity = require("./koachlearn-activity.js");
const groups = require("./koachlearn-groups.js");

const PREFIX = "/api/nexus/runtime/koachlearn/";
const isGuest = context => (context.permissions || []).includes("guest:restricted") && !(context.roles || []).some(role => /admin/i.test(String(role)));

async function personView(records, scope, now) {
  const [progress, log] = [await study.readProgress(records, scope), activity.activityLogFor(records)];
  const kept = log ? await log.read(scope) : null;
  return activity.dashboardView(progress, kept, { now: () => now });
}

// One member's line for the group's leaders: a summary, not the session list.
function memberLine(member, view) {
  return { name: member.name, email: member.email, joinedAt: member.joinedAt, lastActive: view.lastActive, coursesStarted: view.coursesStarted, lessonsFinished: view.lessonsFinished,
    certificates: view.certificates, minutes: view.minutes,
    courses: view.courses.map(course => ({ name: course.name, lesson: course.lesson, total: course.total, lessonsDone: course.lessonsDone, test: course.test, certificate: course.certificate })) };
}

const csvCell = value => { const text = String(value == null ? "" : value); return /^[=+\-@\t\r]/.test(text) ? `"'${text.replace(/"/g, '""')}"` : /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text; };
function toCsv(lines) {
  const head = ["Name", "Email", "Joined", "Last active", "Courses started", "Courses with all lessons done", "Certificates", "Minutes (all)", "Minutes (last 7 days)", "Minutes (last 30 days)"];
  const rows = lines.map(line => [line.name, line.email, line.joinedAt, line.lastActive || "", line.coursesStarted, line.lessonsFinished, line.certificates, line.minutes.total, line.minutes.last7, line.minutes.last30]);
  return [head, ...rows].map(row => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

// Answers { status, json } or { status, csv }, or null when the path is not the dashboard's.
async function handleDashboard({ records, method, pathname, query = {}, body = {}, context, name = "", now = () => new Date() }) {
  if (!pathname.startsWith(PREFIX)) return null;
  const rest = pathname.slice(PREFIX.length);
  if (!records) return { status: 503, json: { error: "The learning dashboard is unavailable.", code: "learning_dashboard_unavailable" } };
  const scope = { tenantId: context.tenantId, userId: context.userId };
  if (rest === "dashboard" && method === "GET") {
    const view = await personView(records, scope, now());
    return { status: 200, json: { guest: isGuest(context), me: view, groups: await groups.groupsOf(records, context.userId) } };
  }
  if (rest === "groups" && method === "POST") {
    if (isGuest(context)) return { status: 403, json: { error: "Please sign in or create your free account first.", code: "sign_in_first" } };
    const made = await groups.createGroup(records, { userId: context.userId, name }, { name: body.name });
    return made.ok ? { status: 201, json: made } : { status: 400, json: { error: made.why === "too-many" ? "You lead the most groups one person can." : "Give the group a name.", code: `group_${made.why}` } };
  }
  if (rest === "groups/join" && method === "POST") {
    if (isGuest(context)) return { status: 403, json: { error: "Please sign in or create your free account first.", code: "sign_in_first" } };
    if (body.agree !== true) return { status: 400, json: { error: "Joining shares your progress with the group's leaders; agree to that first.", code: "group_agree_first" } };
    const joined = await groups.joinGroup(records, { userId: context.userId, tenantId: context.tenantId, name, email: context.email }, body.code, { now });
    if (joined.ok) return { status: 200, json: joined };
    const error = joined.why === "full" ? "That group is full." : joined.why === "ended" ? "That group's free pilot has ended." : "No group has that code.";
    return { status: joined.why === "full" || joined.why === "ended" ? 409 : 404, json: { error, code: `group_${joined.why}` } };
  }
  if (rest === "groups/leave" && method === "POST") {
    const left = await groups.leaveGroup(records, { userId: context.userId }, body.code);
    return left.ok ? { status: 200, json: left } : { status: 404, json: { error: "You are not in that group.", code: "group_not_member" } };
  }
  const one = /^groups\/([A-Za-z0-9]{8})$/.exec(rest);
  if (one && method === "GET") {
    const page = await groups.groupPage(records, one[1], context.userId, query.page);
    if (!page.ok) return { status: page.status, json: { error: page.status === 403 ? "Only the group's leaders can see its members." : "No group has that code.", code: `group_${page.why}` } };
    const at = now();
    const lines = [];
    for (const member of page.members) lines.push(memberLine(member, await personView(records, { tenantId: member.tenantId, userId: member.userId }, at)));
    if (query.format === "csv") return { status: 200, csv: toCsv(lines), filename: `${page.group.code}-page-${page.page + 1}.csv` };
    return { status: 200, json: { group: page.group, page: page.page, pages: page.pages, members: lines } };
  }
  return null;
}

module.exports = Object.freeze({ handleDashboard, toCsv, memberLine, personView });
