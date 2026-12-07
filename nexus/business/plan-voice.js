"use strict";

// KYRO FOR BUSINESS BY VOICE (6 Dec 2026): the owner asks what plan their business is on and how many phone minutes are used, and subscribes by voice. Subscribing asks for a yes
// first (price, what is included, that it renews monthly), then makes a secure Stripe payment page (providers.js checkout) and says its link; the plan starts when Stripe says it was paid.
// Kept narrow, so a course purchase ("buy this course") and the owner's own phone words are never taken for it.

const frontDeskPlans = require("./front-desk-plans.js");

const PLAN_READ_INTENTS = Object.freeze(["planStatus"]);
const PLAN_WRITE_INTENTS = Object.freeze(["subscribePlan"]);
// the chamber of commerce offer: the first month free (front-desk-plans.js TRIAL_DAYS)
const OFFER_WORDS = /\b(?:chamber (?:member )?offer|member offer|free (?:first )?month|first month free|free trial|trial)\b/i;
const PLAN_WORDS = /\b(?:kyro for business|front[- ]desk plan|(?:web\s*chat|chat only|starter|business|pro|professional)\s+plan|plan\s+(?:called\s+)?(?:web\s*chat|starter|business|pro))\b/i;

function classifyPlan(command = "") {
  const text = String(command || "").replace(/\s+/g, " ").trim();
  if (!text || text.length > 400) return null;
  const subscribe = /\b(?:subscribe|sign (?:me |us |my business |our business |the business )?up|upgrade|switch)\b/i.test(text);
  if (OFFER_WORDS.test(text) && frontDeskPlans.planNamed(text) && /\b(?:start|get|use|claim|take|want|subscribe|sign|join|with)\b/i.test(text) && !/\?$/.test(text)) return "subscribePlan";
  if (subscribe && (PLAN_WORDS.test(text) || (/\b(?:subscribe|sign (?:\w+ )*up|upgrade)\b/i.test(text) && frontDeskPlans.planNamed(text) && /\b(?:to|for|on)\s+(?:the\s+)?(?:web\s*chat|starter|business|pro)\b/i.test(text)))) return "subscribePlan";
  if (/\b(?:what|which)\s+(?:kyro for business\s+)?plan\s+(?:am i|are we|is (?:my|our) business|do (?:i|we) have)\b|\bmy (?:kyro for business|front[- ]desk) plan\b|\bphone minutes\b.*\b(?:used|left|remaining|have)\b|\bhow many (?:front[- ]desk |phone )?minutes\b|\bkyro for business\b.*\b(?:status|plan|subscription)\b|\bmy business subscription\b/i.test(text)) return "planStatus";
  return null;
}

function readPlan(intent, { client, workspace, env = process.env }) {
  return frontDeskPlans.describe(client?.data?.subscription, env, workspace);
}

// subscribing: which plan, the yes-first prompt, and what to say with the link
function planSubscribe({ command, client, workspace, env = process.env }) {
  const current = client?.data?.subscription || {};
  const id = frontDeskPlans.planNamed(command);
  if (!id) return { response: `Which plan? ${frontDeskPlans.ALL_PLANS_LINE}. Say, for example, "subscribe to the Business plan".`, missingInformation: ["plan"] };
  const plan = frontDeskPlans.PLANS[id];
  if (frontDeskPlans.isActive(current)) return { response: `${workspace} is already on the ${frontDeskPlans.planOf(current).name} plan. Changing plans by voice is not built yet, so ask the Kyro team to change it for you.`, info: true };
  if (["checkout_created", "pending_payment"].includes(current.state)) return { response: `${workspace} already has a payment page waiting${current.checkoutUrl ? `: ${current.checkoutUrl}` : ""}. Once it is paid, the plan starts.`, info: true };
  if (!frontDeskPlans.billingOn(env)) return { response: `Paid plans are not switched on yet, so the front desk works for ${workspace} free for now. Nothing was charged.`, info: true };
  // the free first month, once per business
  const offer = OFFER_WORDS.test(String(command || ""));
  if (offer && current.trialUsed) return { response: `${workspace} has already had its free first month. Say "subscribe to the ${plan.name} plan" to subscribe at the normal price, ${frontDeskPlans.dollars(plan.cents)} a month.`, info: true };
  if (offer) return {
    plan: id,
    trial: true,
    prompt: `The chamber offer: Kyro for Business ${planLine(plan)} for ${workspace}, with the first ${frontDeskPlans.TRIAL_DAYS} days free. Stripe will ask for a card now but charges nothing until day ${frontDeskPlans.TRIAL_DAYS}; then it is ${frontDeskPlans.dollars(plan.cents)} a month until you cancel${plan.minutes ? `, and extra phone minutes are ${frontDeskPlans.dollars(frontDeskPlans.EXTRA_MINUTE_CENTS)} each` : ""}. Cancel before day ${frontDeskPlans.TRIAL_DAYS} and you pay nothing. Should I go ahead?`,
    done: url => `Here is your secure Stripe page for the ${plan.name} plan, first ${frontDeskPlans.TRIAL_DAYS} days free: ${url} Nothing is charged today. The plan starts as soon as you finish on that page. Ask me "what plan am I on" to check.`
  };
  return {
    plan: id,
    prompt: `Kyro for Business ${planLine(plan)} for ${workspace}. It renews every month until you cancel${plan.minutes ? `, and extra phone minutes are ${frontDeskPlans.dollars(frontDeskPlans.EXTRA_MINUTE_CENTS)} each` : ""}. I'll make a secure Stripe payment page for it. Should I go ahead?`,
    done: url => `Here is your secure payment page for the ${plan.name} plan, ${frontDeskPlans.dollars(plan.cents)} a month: ${url} The plan starts as soon as Stripe says it is paid. Ask me "what plan am I on" to check.`
  };
}
const planLine = plan => frontDeskPlans.planLine(plan);

module.exports = Object.freeze({ PLAN_READ_INTENTS, PLAN_WRITE_INTENTS, classifyPlan, readPlan, planSubscribe });
