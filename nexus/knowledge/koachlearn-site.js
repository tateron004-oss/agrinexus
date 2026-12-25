"use strict";
// What Koach Learn's own screens ask about money and courses (koachlearn.com; see server/koachlearn-site.js for who may ask). Kyro's screen is not involved: the
// learner sees the prices, pays on the payment company's page and comes back to Koach Learn.
//   GET  .../site/prices?lang=            the plans and what they cost where this person lives (no sign-in needed)
//   GET  .../site/me?course=<slug>        who is signed in, and may they study this course with the tutor?
//   POST .../site/buy     { plan, lang }  -> { url }: the payment company's page
//   POST .../site/confirm { provider, reference } -> { paid }
//   POST .../site/team    { code }               -> { name, already }: whose code it is, before anything is shared
//   POST .../site/team    { code, agree: true }  -> { team }: joins (the learner has been shown what the team's leader will see)
//   POST .../site/leave   { code }               -> { left }
const { formatPrice } = require("../billing/course-plans.js");
const groups = require("./koachlearn-groups.js");

const BASE = "/api/nexus/runtime/koachlearn/site/";
const isGuest = context => Array.isArray(context?.permissions) && context.permissions.includes("guest:restricted");
const isAdmin = context => Array.isArray(context?.roles) && context.roles.some(role => /admin/i.test(String(role)));
const shownPlans = list => list.plans.map(plan => ({ id: plan.id, amount: plan.amount, price: formatPrice(plan.amount, list.currency),
  courses: plan.courses === Infinity ? "all" : plan.courses, voiceMinutes: plan.voiceMinutes }));

// In a group that pays for courses or runs a pilot: the tutor itself decides, course by course, when they study.
async function inFundedGroup(records, userId, now = Date.now()) {
  if (!records) return false;
  const mine = await groups.groupsOf(records, userId).catch(() => []);
  return mine.some(group => group.role === "member" && (group.pilot || group.seats));
}

// The learner's team, as their own screen shows it: its name, and for a free pilot the courses they may take (the one they started, once they have), by the names they know them by.
async function teamOf(records, userId, courseName = async () => "") {
  if (!records) return null;
  const mine = (await groups.groupsOf(records, userId).catch(() => [])).filter(group => group.role === "member");
  const running = kind => mine.find(group => group[kind] && group[kind].state === "running");
  const group = running("pilot") || running("seats") || mine.find(item => item.pilot || item.seats) || mine[0];
  if (!group) return null;
  const pilot = group.pilot;
  const courses = [];
  let chosen = "";
  if (pilot) {
    const whole = await groups.readGroup(records, group.code);
    chosen = whole?.pilot?.choices?.[userId] || "";
    for (const course of chosen ? pilot.courses.filter(item => item.slug === chosen) : pilot.courses) courses.push({ slug: course.slug, name: (await courseName(course.slug).catch(() => "")) || course.name });
  }
  return { code: group.code, name: group.name, kind: pilot ? "pilot" : group.seats ? "seats" : "group", state: pilot?.state || group.seats?.state || "",
    startsAt: pilot?.startsAt || "", chosen: Boolean(chosen), courses };
}

// Codes are long, but nobody gets to try them one after another.
const wrong = new Map();
function guessing(userId, now = Date.now()) {
  const recent = (wrong.get(userId) || []).filter(at => now - at < 10 * 60000);
  wrong.set(userId, recent);
  if (wrong.size > 5000) wrong.delete(wrong.keys().next().value);
  return recent;
}

// -> { status, json } | null (not one of ours)
async function handleSite({ method, pathname, query = {}, body = {}, context = null, country = "", email = "", billing, records, courseName }) {
  if (!pathname.startsWith(BASE)) return null;
  const route = `${method} ${pathname.slice(BASE.length)}`;
  if (!billing) return { status: 503, json: { error: "Payments are unavailable right now." } };
  const lang = String(query.lang || body.lang || "en").slice(0, 2);

  if (route === "GET prices") {
    const list = billing.prices({ country, lang });
    return { status: 200, json: { currency: list.currency, ready: billing.ready(list.currency), paid: billing.enforced, plans: shownPlans(list) } };
  }
  const signedIn = Boolean(context && !isGuest(context));
  if (route === "GET me") {
    if (!signedIn) return { status: 200, json: { signedIn: false } };
    const scope = { tenantId: context.tenantId, userId: context.userId };
    await billing.confirmPending(scope).catch(() => null);
    const summary = await billing.summary(scope);
    const slug = String(query.course || "").toLowerCase();
    const canStudy = !billing.enforced || isAdmin(context) || Boolean(summary.allCoursesUntil) || summary.coursesLeft > 0
      || (Boolean(slug) && summary.chosen.includes(slug)) || await inFundedGroup(records, context.userId);
    const team = await teamOf(records, context.userId, courseName && (course => courseName(lang, course)));
    return { status: 200, json: { signedIn: true, name: context.name || "", canStudy, coursesLeft: summary.coursesLeft, allCoursesUntil: summary.allCoursesUntil,
      // (a course they have as their own, whatever their team covers)
      ...(team ? { team, own: Boolean(summary.allCoursesUntil) || summary.coursesLeft > 0 || (Boolean(slug) && summary.chosen.includes(slug)) } : {}) } };
  }
  if (!["POST buy", "POST confirm", "POST team", "POST leave"].includes(route)) return { status: 404, json: { error: "Not found." } };
  if (!signedIn) return { status: 401, json: { error: "Sign in first." } };
  const scope = { tenantId: context.tenantId, userId: context.userId };

  if (route === "POST team" || route === "POST leave") {
    if (!records) return { status: 503, json: { error: "Teams are unavailable right now." } };
    const code = groups.normalCode(body.code);
    if (route === "POST leave") {
      const left = await groups.leaveGroup(records, scope, code);
      return { status: left.ok ? 200 : 404, json: { left: left.ok } };
    }
    const tries = guessing(context.userId);
    if (tries.length >= 8) return { status: 429, json: { error: "Too many tries. Wait a little.", code: "busy" } };
    const group = /^[A-Z0-9]{8}$/.test(code) ? await groups.readGroup(records, code) : null;
    if (!group) { tries.push(Date.now()); return { status: 404, json: { error: "No team has that code.", code: "code" } }; }
    if (body.agree !== true) {
      const mine = await groups.groupsOf(records, context.userId);
      return { status: 200, json: { name: group.name, already: mine.some(item => item.code === code && item.role === "member") } };
    }
    const joined = await groups.joinGroup(records, { ...scope, name: context.name || "", email }, code);
    if (!joined.ok) return { status: joined.why === "code" ? 404 : 409, json: { error: "That team cannot be joined.", code: joined.why } };
    return { status: 200, json: { team: await teamOf(records, context.userId, courseName && (course => courseName(lang, course))) } };
  }

  if (route === "POST buy") {
    const list = billing.prices({ country, lang });
    const plan = list.plans.find(item => item.id === body.plan);
    if (!plan) return { status: 400, json: { error: "That plan does not exist." } };
    if (!billing.ready(list.currency)) return { status: 503, json: { error: "Payments are unavailable right now." } };
    try {
      const started = await billing.start(scope, { email, country, lang, planId: plan.id });
      return { status: 200, json: { url: started.url, provider: started.provider, price: formatPrice(plan.amount, list.currency) } };
    } catch { return { status: 502, json: { error: "The payment page could not be opened. Try again." } }; }
  }
  const provider = body.provider === "paystack" ? "paystack" : body.provider === "stripe" ? "stripe" : "";
  const reference = String(body.reference || "");
  if (!provider || !/^[A-Za-z0-9_]{6,120}$/.test(reference)) return { status: 400, json: { error: "That payment could not be checked." } };
  const confirmed = await billing.confirm(scope, { provider, reference }).catch(() => ({ paid: false }));
  return { status: 200, json: { paid: confirmed.paid === true } };
}

module.exports = Object.freeze({ handleSite, teamOf, BASE });
