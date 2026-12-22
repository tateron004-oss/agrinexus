"use strict";
// What Koach Learn's own screens ask about money and courses (koachlearn.com; see server/koachlearn-site.js for who may ask). Kyro's screen is not involved: the
// learner sees the prices, pays on the payment company's page and comes back to Koach Learn.
//   GET  .../site/prices?lang=            the plans and what they cost where this person lives (no sign-in needed)
//   GET  .../site/me?course=<slug>        who is signed in, and may they study this course with the tutor?
//   POST .../site/buy     { plan, lang }  -> { url }: the payment company's page
//   POST .../site/confirm { provider, reference } -> { paid }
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

// -> { status, json } | null (not one of ours)
async function handleSite({ method, pathname, query = {}, body = {}, context = null, country = "", email = "", billing, records }) {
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
    return { status: 200, json: { signedIn: true, name: context.name || "", canStudy, coursesLeft: summary.coursesLeft, allCoursesUntil: summary.allCoursesUntil } };
  }
  if (route !== "POST buy" && route !== "POST confirm") return { status: 404, json: { error: "Not found." } };
  if (!signedIn) return { status: 401, json: { error: "Sign in first." } };
  const scope = { tenantId: context.tenantId, userId: context.userId };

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

module.exports = Object.freeze({ handleSite, BASE });
