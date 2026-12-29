"use strict";

// KYRO FOR BUSINESS, THE MONTHLY PLANS (prices approved by the owner, 6 Dec 2026: "yes to the prices"). One place for what each plan costs and includes, what a business may use
// right now, and how many phone minutes it has used this month.
//   * Web Chat $29: the AI front desk on the business's web chat page, and the office tools: flyers, posts, booking page, customers, quotes, invoices (owner, 28 Dec 2026).
//   * Starter $99 (100 phone minutes), Business $249 (500), Pro $499 (1,500): the web chat, plus the phone front desk on the business's own number.
//   * Extra phone minutes are $0.35 each. They are counted, never cut off mid-month, and shown to the owner and in the record so they can be invoiced.
// Until business billing is switched on (NEXUS_BUSINESS_BILLING_ENABLED=true), nothing is gated: the front desk works for every business, so it can be tried before anyone pays.
// The record keeps it all on data.subscription: { plan, state, paid, subscriptionId, customerId, periodStart, periodEnd, usage: { periodStart, seconds }, usageHistory: [...] }.

const PLANS = Object.freeze({
  chat: Object.freeze({ id: "chat", name: "Web Chat", cents: 2900, minutes: 0, numbers: 0 }),
  starter: Object.freeze({ id: "starter", name: "Starter", cents: 9900, minutes: 100, numbers: 1 }),
  business: Object.freeze({ id: "business", name: "Business", cents: 24900, minutes: 500, numbers: 1 }),
  pro: Object.freeze({ id: "pro", name: "Pro", cents: 49900, minutes: 1500, numbers: 2 })
});
const PLAN_IDS = Object.freeze(Object.keys(PLANS));
const EXTRA_MINUTE_CENTS = 35;
// the chamber of commerce offer (owner, 6 Dec 2026: "Yes, add an offer"): the first month free, once per business. Stripe takes the card at sign-up and charges nothing until the trial ends.
const TRIAL_DAYS = 30;
const HISTORY = 12;

const dollars = cents => `$${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`;
// the same switches that let a business actually pay (providers.js checkout): the front desk is never gated while nobody could buy a plan
const billingOn = (env = process.env) => env.NEXUS_REAL_PROVIDER_EXECUTION_ENABLED === "true" && env.NEXUS_BUSINESS_BILLING_ENABLED === "true" && Boolean(env.STRIPE_SECRET_KEY);
const planOf = subscription => PLANS[subscription?.plan] || null;
const isActive = subscription => Boolean(subscription && subscription.paid === true && subscription.state === "active" && planOf(subscription));
const minutesOf = seconds => Math.ceil(Math.max(0, Number(seconds) || 0) / 60);

// what a business may use right now
function access(subscription, env = process.env) {
  const plan = planOf(subscription);
  const used = minutesOf(subscription?.usage?.seconds);
  if (!billingOn(env)) return { chat: true, phone: true, free: true, plan, minutesIncluded: plan ? plan.minutes : 0, minutesUsed: used, extraMinutes: 0 };
  const active = isActive(subscription);
  const included = active ? plan.minutes : 0;
  return { chat: active, phone: active && plan.minutes > 0, free: false, plan: active ? plan : null, minutesIncluded: included, minutesUsed: used, extraMinutes: Math.max(0, used - included) };
}

// phone time spoken with the front desk, added to this month's count
function addSeconds(subscription, seconds, now = new Date()) {
  const add = Math.max(0, Math.min(3600, Math.round(Number(seconds) || 0)));
  const current = subscription || {};
  const usage = current.usage || { periodStart: current.periodStart || now.toISOString(), seconds: 0 };
  return { ...current, usage: { ...usage, seconds: (Number(usage.seconds) || 0) + add } };
}

// a new month has been paid for: the month just ended goes into the history (with its extra minutes, to invoice), and the count starts again
function newPeriod(subscription, { periodStart, periodEnd }) {
  const current = subscription || {};
  const plan = planOf(current);
  const used = minutesOf(current.usage?.seconds);
  const ended = current.usage ? [{ periodStart: current.usage.periodStart || current.periodStart || "", minutesUsed: used, extraMinutes: Math.max(0, used - (plan ? plan.minutes : 0)) }] : [];
  return { ...current, periodStart, periodEnd, usage: { periodStart, seconds: 0 }, usageHistory: [...(current.usageHistory || []), ...ended].slice(-HISTORY) };
}

// a plan named in what the owner said ("subscribe to the Business plan", "sign up for web chat only", "upgrade to pro")
function planNamed(text = "") {
  const said = String(text || "").toLowerCase().replace(/\bkyro\s+for\s+business\b/g, " ");
  if (/\bweb\s*chat\b|\bchat(?:\s+only)?\s+plan\b|\bchat only\b/.test(said)) return "chat";
  if (/\bstarter\b/.test(said)) return "starter";
  if (/\bpro(?:fessional)?\b/.test(said)) return "pro";
  if (/\bbusiness\s+plan\b|\bplan\s+business\b|\bbusiness\s+tier\b/.test(said) || /\b(?:to|for|on)\s+business\b/.test(said)) return "business";
  return null;
}

function planLine(plan) {
  return plan.minutes ? `${plan.name}, ${dollars(plan.cents)} a month: the web chat front desk and the phone front desk with ${plan.minutes.toLocaleString("en-US")} phone minutes`
    : `${plan.name}, ${dollars(plan.cents)} a month: the AI front desk on your web chat page, and the office tools`;
}
const ALL_PLANS_LINE = PLAN_IDS.map(id => planLine(PLANS[id])).join("; ");

// what Kyro says when the owner asks about their plan
function describe(subscription, env = process.env, workspace = "your business") {
  const now = access(subscription, env);
  const state = subscription?.state;
  if (now.free && !isActive(subscription)) return `${workspace} is not on a Kyro for Business plan, and paid plans are not switched on yet, so the front desk works for you free for now. The plans are: ${ALL_PLANS_LINE}. Extra phone minutes are ${dollars(EXTRA_MINUTE_CENTS)} each.`;
  if (!isActive(subscription)) {
    if (["checkout_created", "pending_payment"].includes(state)) return `${workspace} has a payment page waiting for the ${planOf(subscription)?.name || "chosen"} plan${subscription.checkoutUrl ? `: ${subscription.checkoutUrl}` : ""}. Once it is paid, the plan starts.`;
    if (state === "past_due") return `The last payment for ${workspace}'s ${planOf(subscription)?.name || ""} plan did not go through, so the front desk is paused. Please update the card in Stripe, and it starts again when the payment goes through.`.replace("  ", " ");
    if (state === "canceled") return `${workspace}'s Kyro for Business plan was cancelled. Say "subscribe to the Business plan", or another plan, to start again.`;
    return `${workspace} is not on a Kyro for Business plan yet. The plans are: ${ALL_PLANS_LINE}. Extra phone minutes are ${dollars(EXTRA_MINUTE_CENTS)} each. Say, for example, "subscribe to the Business plan".`;
  }
  const plan = planOf(subscription);
  const until = subscription.periodEnd ? ` It renews on ${String(subscription.periodEnd).slice(0, 10)}.` : "";
  if (!plan.minutes) return `${workspace} is on the ${planLine(plan)}.${until} It has no phone minutes; Starter and above add the phone front desk.`;
  const extra = now.extraMinutes ? ` That is ${now.extraMinutes} extra minutes, ${dollars(now.extraMinutes * EXTRA_MINUTE_CENTS)} so far.` : ` ${Math.max(0, plan.minutes - now.minutesUsed).toLocaleString("en-US")} minutes are left this month.`;
  return `${workspace} is on the ${planLine(plan)}. This month the phone front desk has used ${now.minutesUsed.toLocaleString("en-US")} of ${plan.minutes.toLocaleString("en-US")} minutes.${extra}${until}`;
}

module.exports = Object.freeze({ PLANS, PLAN_IDS, EXTRA_MINUTE_CENTS, TRIAL_DAYS, billingOn, planOf, isActive, access, addSeconds, newPeriod, minutesOf, planNamed, planLine, describe, dollars, ALL_PLANS_LINE });
