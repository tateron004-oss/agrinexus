"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const plans = require("../../nexus/business/front-desk-plans.js");
const voiceDispatch = require("../../nexus/business/voice-dispatch.js");
const { BusinessService } = require("../../nexus/business/service");
const { createBusinessProviders } = require("../../nexus/business/providers");

// 6 December 2026, the chamber of commerce offer (owner: "Yes, add an offer"): the first month free, once per business. Stripe takes the card at sign-up and charges nothing
// until day 30. Every business, id and amount below is made up.

const ON = { NEXUS_REAL_PROVIDER_EXECUTION_ENABLED: "true", NEXUS_BUSINESS_BILLING_ENABLED: "true", STRIPE_SECRET_KEY: "test-only" };

test("Stripe checkout with the free month: a 30-day trial that still takes the card, and its own idempotency key", async () => {
  assert.equal(plans.TRIAL_DAYS, 30);
  const requests = [];
  const providers = createBusinessProviders({ env: { ...ON, NEXUS_BUSINESS_RETURN_ORIGIN: "https://example.test" },
    fetchFn: async (url, init) => { requests.push({ body: new URLSearchParams(init.body), key: init.headers["idempotency-key"] }); return { ok: true, json: async () => ({ id: "cs_test_trial", url: "https://checkout.stripe.com/c/pay/cs_test_trial" }) }; } });
  const input = { tenantId: "t1", ownerId: "o1", recordId: "rec_1", version: 2, plan: "business" };
  const withTrial = await providers.checkout({ ...input, trial: true });
  assert.equal(withTrial.trial, true);
  assert.equal(requests[0].body.get("subscription_data[trial_period_days]"), "30");
  assert.equal(requests[0].body.get("payment_method_collection"), "always");
  const without = await providers.checkout(input);
  assert.equal(without.trial, undefined);
  assert.equal(requests[1].body.get("subscription_data[trial_period_days]"), null);
  assert.notEqual(requests[0].key, requests[1].key, "a trial and a normal checkout are never mixed up by Stripe's idempotency");
});

function fixture(subscription, checkout) {
  const row = { record_id: "rec_1", tenant_id: "t1", owner_id: "o1", version: 1, data: { info: { businessName: "Sunrise Repairs" }, editable: {}, subscription } };
  const repository = {
    async getOwned(item) { if (item.recordId !== row.record_id) throw Object.assign(new Error("Not found"), { status: 404 }); return structuredClone(row); },
    async update(item) { if (item.expectedVersion !== row.version) throw new Error("Version conflict"); row.data = structuredClone(item.data); row.version += 1; return structuredClone(row); }
  };
  const consents = { async active() { return { consent_id: "c" }; }, async grant(item) { return { ...item, consent_id: "c" }; } };
  const service = new BusinessService({ repository, consents, access: { async authorize() {} }, providers: { checkout, verifyWebhook: raw => JSON.parse(String(raw)) } });
  return { row, service, send: event => service.webhook(Buffer.from(JSON.stringify(event)), "signed") };
}
const META = { nexusTenantId: "t1", nexusOwnerId: "o1", nexusRecordId: "rec_1", nexusPlan: "business" };
const context = { tenantId: "t1", userId: "o1", requestId: "r" };

test("the free month starts the plan with nothing paid, is marked used, and cannot be had twice", async () => {
  const calls = [];
  const f = fixture({ state: "not_configured" }, async input => { calls.push(input); return { state: "checkout_created", provider: "stripe", sessionId: `cs_test_${calls.length}`, checkoutUrl: "https://checkout.stripe.com/c/pay/x", plan: input.plan, paid: false, ...(input.trial ? { trial: true } : {}) }; });
  await f.service.checkout(context, "rec_1", { confirmed: true, consent: true, expectedVersion: 1, plan: "business", trial: true });
  assert.equal(calls[0].trial, true);
  await f.send({ id: "evt_1", type: "checkout.session.completed", created: 4070908800, data: { object: { id: "cs_test_1", client_reference_id: "t1:o1:rec_1", status: "complete", payment_status: "no_payment_required", subscription: "sub_test_1", metadata: META } } });
  const sub = f.row.data.subscription;
  assert.deepEqual([sub.state, sub.paid, sub.trialUsed, sub.plan], ["active", true, true, "business"]);
  assert.equal(plans.access(sub, ON).phone, true, "the front desk works during the free month");
  // the first real charge after the free month starts the next month; a failed one pauses it
  await f.send({ id: "evt_2", type: "invoice.payment_failed", created: 4073587300, data: { object: { subscription: "sub_test_1", subscription_details: { metadata: META } } } });
  assert.deepEqual([f.row.data.subscription.state, f.row.data.subscription.trialUsed], ["past_due", true]);
  // cancelled, then back: the normal price is fine, a second free month is refused before Stripe is called
  await f.send({ id: "evt_3", type: "customer.subscription.deleted", created: 4073587400, data: { object: { id: "sub_test_1", status: "canceled", metadata: META } } });
  await assert.rejects(() => f.service.checkout(context, "rec_1", { confirmed: true, consent: true, expectedVersion: f.row.version, plan: "business", trial: true }), error => error.code === "business_trial_used");
  assert.equal(calls.length, 1);
  const again = await f.service.checkout(context, "rec_1", { confirmed: true, consent: true, expectedVersion: f.row.version, plan: "business" });
  assert.equal(again.data.subscription.trialUsed, true, "the free month stays used after a new checkout");
  // a normal checkout that comes back with nothing paid does not start a plan
  const g = fixture({ state: "checkout_created", sessionId: "cs_test_9", plan: "starter", paid: false });
  await g.send({ id: "evt_9", type: "checkout.session.completed", created: 4070908800, data: { object: { id: "cs_test_9", client_reference_id: "t1:o1:rec_1", status: "complete", payment_status: "no_payment_required", metadata: META } } });
  assert.equal(g.row.data.subscription.paid, false);
});

test("the owner claims the chamber offer by voice, with the free month and the card spelled out first", async () => {
  for (const said of ["subscribe to the Business plan with the chamber offer", "start my free month on the Starter plan", "I want the free trial of the Pro plan", "claim the chamber offer for the web chat plan"]) assert.equal(voiceDispatch.classify(said), "subscribePlan", said);
  for (const said of ["start a business plan", "free month", "what plan am I on"]) assert.notEqual(voiceDispatch.classify(said), "subscribePlan", said);
  const client = { record_id: "rec_1", version: 3, data: { info: { businessName: "Sunrise Repairs" }, editable: {}, subscription: { state: "not_configured" } } };
  const posts = [];
  const businessRequest = async request => {
    if (request.method === "GET") return { body: { clients: [client] } };
    posts.push(request);
    return { body: { ...client, data: { ...client.data, subscription: { state: "checkout_created", trial: true, checkoutUrl: "https://checkout.stripe.com/c/pay/cs_test_offer" } } } };
  };
  const previous = Object.fromEntries(Object.keys(ON).map(key => [key, process.env[key]]));
  Object.assign(process.env, ON);
  try {
    const asked = await voiceDispatch.run({ command: "subscribe to the Business plan with the chamber offer", confirmed: false, businessRequest });
    assert.match(asked.response, /^The chamber offer: Kyro for Business Business, \$249 a month[\s\S]*first 30 days free\. Stripe will ask for a card now but charges nothing until day 30; then it is \$249 a month until you cancel[\s\S]*Cancel before day 30 and you pay nothing\. Should I go ahead\?$/);
    assert.equal(posts.length, 0);
    const done = await voiceDispatch.run({ command: "subscribe to the Business plan with the chamber offer", confirmed: true, businessRequest });
    assert.match(done.response, /first 30 days free: https:\/\/checkout\.stripe\.com\/c\/pay\/cs_test_offer Nothing is charged today\./);
    assert.deepEqual(posts[0].body, { confirmed: true, consent: true, expectedVersion: 3, plan: "business", trial: true });
    // already used: told plainly, and nothing is made
    const used = { ...client, data: { ...client.data, subscription: { state: "canceled", trialUsed: true } } };
    const told = await voiceDispatch.run({ command: "start my free month on the Business plan", confirmed: true, businessRequest: async request => { if (request.method === "GET") return { body: { clients: [used] } }; throw new Error("must not be called"); } });
    assert.match(told.response, /already had its free first month\. Say "subscribe to the Business plan" to subscribe at the normal price, \$249 a month\./);
  } finally {
    for (const [key, value] of Object.entries(previous)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
  }
});
