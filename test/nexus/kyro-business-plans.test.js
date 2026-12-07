"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const plans = require("../../nexus/business/front-desk-plans.js");
const planVoice = require("../../nexus/business/plan-voice.js");
const voiceDispatch = require("../../nexus/business/voice-dispatch.js");
const { BusinessService } = require("../../nexus/business/service");
const { createBusinessProviders } = require("../../nexus/business/providers");
const { createPhoneFrontDesk } = require("../../nexus/business/phone-front-desk.js");

// 6 December 2026, Kyro for Business monthly plans (prices approved by the owner): Web Chat $29, Starter $99 (100 phone minutes), Business $249 (500), Pro $499 (1,500), extra minutes $0.35.
// Every business, id and amount below is made up.

const ON = { NEXUS_REAL_PROVIDER_EXECUTION_ENABLED: "true", NEXUS_BUSINESS_BILLING_ENABLED: "true", STRIPE_SECRET_KEY: "test-only" };
const active = (plan, extra = {}) => ({ plan, state: "active", paid: true, ...extra });

test("the four plans, and what a business may use with billing off, on and unpaid", () => {
  assert.deepEqual(plans.PLAN_IDS, ["chat", "starter", "business", "pro"]);
  assert.deepEqual(plans.PLAN_IDS.map(id => [plans.PLANS[id].cents, plans.PLANS[id].minutes]), [[2900, 0], [9900, 100], [24900, 500], [49900, 1500]]);
  assert.equal(plans.EXTRA_MINUTE_CENTS, 35);
  // billing off: everyone may try it
  assert.deepEqual([plans.access(null, {}).chat, plans.access(null, {}).phone, plans.access(null, {}).free], [true, true, true]);
  // the billing switch alone, with no way to pay, gates nothing
  assert.equal(plans.access(null, { NEXUS_BUSINESS_BILLING_ENABLED: "true" }).free, true);
  // billing on: nothing without a paid plan; the web chat plan has no phone
  assert.deepEqual([plans.access(null, ON).chat, plans.access(null, ON).phone], [false, false]);
  assert.deepEqual([plans.access({ plan: "pro", state: "past_due", paid: false }, ON).chat, plans.access({ plan: "pro", state: "checkout_created", paid: false }, ON).phone], [false, false]);
  assert.deepEqual([plans.access(active("chat"), ON).chat, plans.access(active("chat"), ON).phone], [true, false]);
  assert.deepEqual([plans.access(active("starter"), ON).chat, plans.access(active("starter"), ON).phone], [true, true]);
  // an older plan name with no front desk minutes is not taken for one
  assert.equal(plans.access(active("growth"), ON).chat, false);
});

test("phone minutes are counted, extra minutes are worked out, and a new month starts the count again with the old month kept", () => {
  let sub = active("starter", { periodStart: "2099-03-01T00:00:00.000Z" });
  sub = plans.addSeconds(sub, 61);
  sub = plans.addSeconds(sub, 3600);
  sub = plans.addSeconds(sub, 2399);
  sub = plans.addSeconds(sub, -50);
  assert.equal(sub.usage.seconds, 6060);
  assert.equal(plans.access(sub, ON).minutesUsed, 101);
  assert.equal(plans.access(sub, ON).extraMinutes, 1);
  assert.equal(plans.addSeconds(sub, 99999).usage.seconds - sub.usage.seconds, 3600, "one turn never adds more than an hour");
  const next = plans.newPeriod(sub, { periodStart: "2099-04-01T00:00:00.000Z", periodEnd: "2099-05-01T00:00:00.000Z" });
  assert.deepEqual(next.usage, { periodStart: "2099-04-01T00:00:00.000Z", seconds: 0 });
  assert.deepEqual(next.usageHistory, [{ periodStart: "2099-03-01T00:00:00.000Z", minutesUsed: 101, extraMinutes: 1 }]);
  assert.match(plans.describe(sub, ON, "Sunrise Repairs"), /Sunrise Repairs is on the Starter, \$99 a month[\s\S]*used 101 of 100 minutes\. That is 1 extra minutes, \$0\.35 so far\./);
  assert.match(plans.describe(next, ON, "Sunrise Repairs"), /used 0 of 100 minutes\. 100 minutes are left this month\. It renews on 2099-05-01\./);
  assert.match(plans.describe(null, ON, "Sunrise Repairs"), /not on a Kyro for Business plan yet\. The plans are: Web Chat, \$29 a month[\s\S]*Pro, \$499 a month[\s\S]*1,500 phone minutes/);
  assert.match(plans.describe(null, {}, "Sunrise Repairs"), /paid plans are not switched on yet, so the front desk works for you free/);
  assert.match(plans.describe({ plan: "business", state: "past_due", paid: false }, ON, "Sunrise Repairs"), /did not go through, so the front desk is paused/);
});

test("Stripe checkout: a plan's own monthly price with no dashboard step, the workspace ids on the subscription, and an approved price id still wins", async () => {
  const env = { NEXUS_REAL_PROVIDER_EXECUTION_ENABLED: "true", NEXUS_BUSINESS_BILLING_ENABLED: "true", STRIPE_SECRET_KEY: "test-only", NEXUS_BUSINESS_RETURN_ORIGIN: "https://example.test" };
  const requests = [];
  const fetchFn = async (url, init) => { requests.push({ url, body: new URLSearchParams(init.body) }); return { ok: true, json: async () => ({ id: "cs_test_plan", url: "https://checkout.stripe.com/c/pay/cs_test_plan" }) }; };
  const providers = createBusinessProviders({ env, fetchFn });
  const made = await providers.checkout({ tenantId: "t1", ownerId: "o1", recordId: "rec_1", version: 3, plan: "business" });
  assert.deepEqual([made.state, made.plan, made.paid], ["checkout_created", "business", false]);
  const body = requests[0].body;
  assert.equal(body.get("mode"), "subscription");
  assert.equal(body.get("line_items[0][price_data][unit_amount]"), "24900");
  assert.equal(body.get("line_items[0][price_data][currency]"), "usd");
  assert.equal(body.get("line_items[0][price_data][recurring][interval]"), "month");
  assert.equal(body.get("line_items[0][price_data][product_data][name]"), "Kyro for Business: Business");
  assert.deepEqual(["nexusTenantId", "nexusOwnerId", "nexusRecordId", "nexusPlan"].map(key => body.get(`subscription_data[metadata][${key}]`)), ["t1", "o1", "rec_1", "business"]);
  assert.equal(body.get("line_items[0][price]"), null);
  // an approved price id set for a plan is used instead
  const withId = createBusinessProviders({ env: { ...env, NEXUS_BUSINESS_PRO_PRICE_ID: "price_approved" }, fetchFn });
  await withId.checkout({ tenantId: "t1", ownerId: "o1", recordId: "rec_1", version: 4, plan: "pro" });
  assert.equal(requests[1].body.get("line_items[0][price]"), "price_approved");
  assert.equal(requests[1].body.get("line_items[0][price_data][unit_amount]"), null);
  // an unknown plan, or the older plan with no price id, is refused before any call
  await assert.rejects(() => providers.checkout({ tenantId: "t1", ownerId: "o1", recordId: "rec_1", version: 5, plan: "gold" }), error => error.code === "business_provider_unavailable");
  await assert.rejects(() => providers.checkout({ tenantId: "t1", ownerId: "o1", recordId: "rec_1", version: 5, plan: "growth" }), error => error.code === "business_provider_unavailable");
  assert.equal(requests.length, 2);
  assert.deepEqual(providers.status().plans.filter(plan => plan.configured).map(plan => plan.id), ["chat", "starter", "business", "pro"]);
});

// ---- the signed Stripe events, through the real service, with a stand-in for the signature check ----
function fixture(subscription) {
  const row = { record_id: "rec_1", tenant_id: "t1", owner_id: "o1", version: 1, data: { info: { businessName: "Sunrise Repairs" }, editable: {}, subscription } };
  const repository = {
    async getOwned(item) { if (item.recordId !== row.record_id || item.tenantId !== row.tenant_id || item.ownerId !== row.owner_id) throw Object.assign(new Error("Not found"), { status: 404 }); return structuredClone(row); },
    async update(item) { if (item.expectedVersion !== row.version) throw new Error("Version conflict"); row.data = structuredClone(item.data); row.version += 1; return structuredClone(row); }
  };
  const service = new BusinessService({ repository, consents: {}, access: {}, providers: { verifyWebhook: raw => JSON.parse(String(raw)) } });
  return { row, send: event => service.webhook(Buffer.from(JSON.stringify(event)), "signed") };
}
const META = { nexusTenantId: "t1", nexusOwnerId: "o1", nexusRecordId: "rec_1", nexusPlan: "starter" };

test("the payment starts the plan, each monthly invoice starts a new month, a failed payment pauses it and a cancellation ends it", async () => {
  const f = fixture({ state: "checkout_created", provider: "stripe", sessionId: "cs_test_1", plan: "starter", paid: false, usage: { periodStart: "x", seconds: 999 } });
  await f.send({ id: "evt_1", type: "checkout.session.completed", created: 4070908800, data: { object: { id: "cs_test_1", client_reference_id: "t1:o1:rec_1", status: "complete", payment_status: "paid", subscription: "sub_test_1", customer: "cus_test_1", metadata: META } } });
  let sub = f.row.data.subscription;
  assert.deepEqual([sub.state, sub.paid, sub.plan, sub.subscriptionId, sub.customerId, sub.usage.seconds], ["active", true, "starter", "sub_test_1", "cus_test_1", 0]);
  assert.equal(plans.access(sub, ON).phone, true);
  // the first invoice of the same month leaves the count alone; a call is counted
  sub = f.row.data.subscription = plans.addSeconds(sub, 600);
  await f.send({ id: "evt_2", type: "invoice.paid", created: 4070908801, data: { object: { subscription: "sub_test_1", subscription_details: { metadata: META }, lines: { data: [{ period: { start: 4070908800, end: 4073587200 } }] } } } });
  sub = f.row.data.subscription;
  assert.equal(sub.periodEnd, "2099-02-01T00:00:00.000Z");
  // next month's invoice: the count starts again and last month is kept
  await f.send({ id: "evt_3", type: "invoice.paid", created: 4073587300, data: { object: { parent: { subscription_details: { subscription: "sub_test_1", metadata: META } }, lines: { data: [{ period: { start: 4073587200, end: 4076006400 } }] } } } });
  sub = f.row.data.subscription;
  assert.deepEqual([sub.usage.seconds, sub.periodStart, sub.usageHistory.at(-1).minutesUsed], [0, "2099-02-01T00:00:00.000Z", 10]);
  // the same event again, or an older one, changes nothing
  const version = f.row.version;
  assert.deepEqual(await f.send({ id: "evt_3", type: "invoice.paid", created: 4073587300, data: { object: { subscription: "sub_test_1", subscription_details: { metadata: META } } } }), { received: true, duplicateOrStale: true });
  assert.equal(f.row.version, version);
  await f.send({ id: "evt_4", type: "invoice.payment_failed", created: 4076006500, data: { object: { subscription: "sub_test_1", subscription_details: { metadata: META } } } });
  assert.deepEqual([f.row.data.subscription.state, f.row.data.subscription.paid, plans.access(f.row.data.subscription, ON).phone], ["past_due", false, false]);
  await f.send({ id: "evt_5", type: "customer.subscription.deleted", created: 4076006600, data: { object: { id: "sub_test_1", status: "canceled", metadata: META } } });
  assert.equal(f.row.data.subscription.state, "canceled");
  // another subscription's event is refused, and an event with no workspace ids is ignored
  await assert.rejects(() => f.send({ id: "evt_6", type: "invoice.paid", created: 4076006700, data: { object: { subscription: "sub_other", subscription_details: { metadata: META } } } }), error => error.code === "business_checkout_identity_mismatch");
  assert.deepEqual(await f.send({ id: "evt_7", type: "invoice.paid", created: 4076006800, data: { object: { subscription: "sub_test_1" } } }), { received: true, ignored: true });
});

test("the phone front desk is only for a business on a plan with minutes once billing is on, and counts the call time", async () => {
  let record = { tenant_id: "t1", owner_id: "o1", record_id: "rec_1", version: 1, state: "active", data: { info: { businessName: "Sunrise Repairs" }, editable: {}, subscription: null } };
  const repository = {
    async list() { return [structuredClone(record)]; },
    async update({ expectedVersion, data }) { if (expectedVersion !== record.version) throw new Error("Version conflict"); record = { ...record, version: record.version + 1, data: structuredClone(data) }; return structuredClone(record); }
  };
  const desk = env => createPhoneFrontDesk({ runtime: async () => ({ businessRecords: repository }), env, now: () => new Date("2099-03-04T07:00:00Z"), logger: { error() {} } });
  assert.equal(await desk(ON).turn({ tenantId: "t1", step: "start" }), null, "no plan: the old decline");
  record.data.subscription = active("chat");
  assert.equal(await desk(ON).turn({ tenantId: "t1", step: "start" }), null, "the web chat plan has no phone");
  record.data.subscription = active("starter", { usage: { periodStart: "2099-03-01T00:00:00.000Z", seconds: 30 } });
  assert.match((await desk(ON).turn({ tenantId: "t1", step: "start" })).say, /automatic helper/);
  await desk(ON).turn({ tenantId: "t1", step: "ask", speech: "no thanks", seconds: 45 });
  assert.equal(record.data.subscription.usage.seconds, 75);
  // with billing off it works for everyone, and still counts
  record.data.subscription = null;
  await desk({}).turn({ tenantId: "t1", step: "ask", speech: "no thanks", seconds: 20 });
  assert.equal(record.data.subscription.usage.seconds, 20);
});

test("the owner asks about the plan and subscribes by voice, with a yes first and the payment page's link after", async () => {
  for (const said of ["subscribe to the Business plan", "sign my business up for Starter", "I want to upgrade to the Pro plan", "subscribe to the web chat plan", "subscribe me to kyro for business", "switch to the pro plan"]) assert.equal(voiceDispatch.classify(said), "subscribePlan", said);
  for (const said of ["what plan am I on", "how many phone minutes have I used", "my kyro for business plan", "my business subscription"]) assert.equal(voiceDispatch.classify(said), "planStatus", said);
  for (const said of ["buy this course", "start a business plan", "draft a business plan", "write my business plan", "create a chat page called Ask Us", "subscribe to the newsletter"]) assert.ok(!["subscribePlan", "planStatus"].includes(voiceDispatch.classify(said)), said);

  const client = { record_id: "rec_1", version: 7, data: { info: { businessName: "Sunrise Repairs" }, editable: {}, subscription: { state: "not_configured" } } };
  const calls = [];
  const businessRequest = async request => {
    calls.push(request);
    if (request.method === "GET") return { status: 200, body: { clients: [client] } };
    return { status: 200, body: { ...client, data: { ...client.data, subscription: { state: "checkout_created", plan: request.body.plan, checkoutUrl: "https://checkout.stripe.com/c/pay/cs_test_voice" } } } };
  };
  const previous = Object.fromEntries(Object.keys(ON).map(key => [key, process.env[key]]));
  Object.assign(process.env, ON);
  try {
    const asked = await voiceDispatch.run({ command: "subscribe to the Business plan", confirmed: false, businessRequest });
    assert.equal(asked.status, "needs-confirmation");
    assert.match(asked.response, /Business, \$249 a month[\s\S]*500 phone minutes for Sunrise Repairs\. It renews every month until you cancel, and extra phone minutes are \$0\.35 each\.[\s\S]*Should I go ahead\?/);
    assert.equal(calls.filter(call => call.method === "POST").length, 0, "nothing is made before the yes");
    const done = await voiceDispatch.run({ command: "subscribe to the Business plan", confirmed: true, businessRequest });
    assert.equal(done.status, "completed");
    assert.match(done.response, /secure payment page for the Business plan, \$249 a month: https:\/\/checkout\.stripe\.com\/c\/pay\/cs_test_voice/);
    const post = calls.find(call => call.method === "POST");
    assert.equal(post.pathname, "/api/nexus/runtime/business/clients/rec_1/checkout");
    assert.deepEqual(post.body, { confirmed: true, consent: true, expectedVersion: 7, plan: "business" });
    const which = await voiceDispatch.run({ command: "subscribe me to kyro for business", confirmed: true, businessRequest });
    assert.match(which.response, /Which plan\?/);
    // a failure is said, and nothing is claimed
    const failed = await voiceDispatch.run({ command: "subscribe to the Pro plan", confirmed: true, businessRequest: async request => { if (request.method === "GET") return { body: { clients: [client] } }; throw new Error("Business billing is disabled or unconfigured; no checkout was created."); } });
    assert.match(failed.response, /^I could not make the payment page, so nothing was charged\. Business billing is disabled/);
    // already on a plan
    const onPlan = { ...client, data: { ...client.data, subscription: active("starter") } };
    const already = await voiceDispatch.run({ command: "upgrade to the Pro plan", confirmed: true, businessRequest: async () => ({ body: { clients: [onPlan] } }) });
    assert.match(already.response, /already on the Starter plan/);
    const status = await voiceDispatch.run({ command: "what plan am I on", businessRequest: async () => ({ body: { clients: [onPlan] } }) });
    assert.match(status.response, /Sunrise Repairs is on the Starter, \$99 a month/);
  } finally {
    for (const [key, value] of Object.entries(previous)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
  }
  // billing off: nothing is sold
  const free = planVoice.planSubscribe({ command: "subscribe to the Business plan", client, workspace: "Sunrise Repairs", env: {} });
  assert.match(free.response, /not switched on yet[\s\S]*Nothing was charged/);
});
