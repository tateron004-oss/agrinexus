"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { Readable } = require("node:stream");
const { createBusinessSignup, renderForm, questions, spaceIdFor } = require("../../nexus/business/signup.js");
const { WORDS } = require("../../nexus/business/signup-words.js");
const { BusinessService } = require("../../nexus/business/service.js");

// 28 December 2026, Kyro for Business: an owner signs up and pays from a plain form, with no Kyro and no password. Every business, name, number and address here is made up.

const ENV = { NEXUS_REAL_PROVIDER_EXECUTION_ENABLED: "true", NEXUS_BUSINESS_BILLING_ENABLED: "true", STRIPE_SECRET_KEY: "sk_test_x", SESSION_SECRET: "test-secret", KYRO_BUSINESS_ORIGIN: "https://shop.example.com", KYRO_SIGNUP_PHONE_PLANS: "1" };
const FORM = { lang: "en", business: "Sunrise Repairs", name: "Amara Okafor", email: "Owner@Example.com", plan: "starter", trial: "yes", agree: "yes", q_what: "We fix phones", q_pay: "Cash and cards" };

function harness({ env = ENV, paid = true, inUse = false, limited = false } = {}) {
  let list = [], made = null, sessions = 0;
  const calls = [], mails = [], setUps = [];
  const fetchImpl = async (url, options = {}) => {
    const form = Object.fromEntries(new URLSearchParams(String(options.body || "")));
    calls.push({ url, method: options.method, form });
    const reply = body => ({ ok: true, json: async () => body });
    if (url.endsWith("/checkout/sessions")) { made = form; sessions += 1; return reply({ id: "cs_test_1", url: "https://checkout.stripe.com/c/pay/cs_test_1" }); }
    if (url.includes("/checkout/sessions/")) return reply({ id: "cs_test_1", status: paid ? "complete" : "open", payment_status: paid ? "no_payment_required" : "unpaid", client_reference_id: made.client_reference_id, metadata: { kyroSignup: made["metadata[kyroSignup]"] }, subscription: "sub_1", customer: "cus_1" });
    return reply({ id: "sub_1" });
  };
  const signup = createBusinessSignup({ env, fetchImpl, operatorEmail: "operator@example.com", limited: () => limited, logger: { error() {} },
    store: { find: async id => list.find(item => item.id === id) || null, update: async change => { list = change(list); } },
    emailInUse: async () => inUse,
    setUp: async (pending, payment) => { await new Promise(done => setTimeout(done, 5)); setUps.push({ pending, payment }); return { chatLink: "https://shop.example.com/p/ask-us-abc", ids: { tenantId: "t1", ownerId: "o1", recordId: "r1" } }; },
    send: async mail => { mails.push(mail); return true; } });
  const call = async (method, path, form) => {
    const req = Readable.from(form ? [Buffer.from(new URLSearchParams(form).toString())] : []);
    req.method = method;
    const out = { status: 0, headers: {}, body: "" };
    const res = { writeHead(status, headers) { out.status = status; out.headers = headers; }, end(chunk) { out.body += chunk || ""; } };
    out.handled = await signup.handle(req, res, new URL(path, "https://shop.example.com"));
    return out;
  };
  return { signup, call, calls, mails, setUps, list: () => list, sessions: () => sessions };
}

test("the form is there in all ten languages, with the eight questions and no spoken 'say skip'", async () => {
  assert.deepEqual(Object.keys(WORDS).sort(), ["am", "ar", "en", "es", "fr", "ha", "ig", "pt", "sw", "yo"]);
  for (const [lang, words] of Object.entries(WORDS)) {
    assert.deepEqual(Object.keys(words).sort(), Object.keys(WORDS.en).sort(), lang);
    const html = renderForm(lang).replace(/&#39;/g, "'").replace(/&quot;/g, "\"");
    assert.ok(html.includes(words.title) && html.includes(words.agree) && html.includes(words.free), lang);
    assert.equal(questions(lang).length, 8, lang);
    for (const item of questions(lang)) assert.doesNotMatch(item.question, /skip|saltar|passer|pular|ruka/i, `${lang} ${item.key}`);
    assert.doesNotMatch(html, /<script/i);
  }
  assert.match(renderForm("ar"), /dir="rtl"/);
  const h = harness();
  assert.equal((await h.call("GET", "/business/start?lang=fr")).status, 200);
  assert.equal((await h.call("GET", "/business/other")).handled, false);
  assert.match(spaceIdFor("Panadería Doña Rosa & Sons!"), /^panaderia-dona-rosa-sons-[0-9a-f]{4}$/);
  assert.match(spaceIdFor("ሱቅ"), /^business-[0-9a-f]{4}$/);
});

test("only web chat is offered until the phone front desk has passed a real test", async () => {
  const h = harness({ env: { ...ENV, KYRO_SIGNUP_PHONE_PLANS: undefined } });
  const page = await h.call("GET", "/business/start");
  assert.match(page.body, /value="chat"/);
  assert.doesNotMatch(page.body, /value="starter"|value="business"|value="pro"|phone minutes/i);
  assert.equal((await h.call("POST", "/business/start", FORM)).status, 422, "a phone plan posted anyway is refused");
  assert.equal(h.sessions(), 0);
  assert.equal((await h.call("POST", "/business/start", { ...FORM, plan: "chat" })).status, 303);
  assert.equal(h.calls[0].form["line_items[0][price_data][unit_amount]"], "2900");
});

test("until plans can really be paid for, nothing can be signed up", async () => {
  const h = harness({ env: { ...ENV, NEXUS_BUSINESS_BILLING_ENABLED: "false" } });
  assert.equal((await h.call("GET", "/business/start")).status, 503);
  assert.equal((await h.call("POST", "/business/start", FORM)).status, 503);
  assert.equal(h.sessions(), 0);
});

test("a good form goes to Stripe's payment page; nothing is made until payment", async () => {
  const h = harness();
  const sent = await h.call("POST", "/business/start", FORM);
  assert.equal(sent.status, 303);
  assert.equal(sent.headers.location, "https://checkout.stripe.com/c/pay/cs_test_1");
  const form = h.calls[0].form;
  assert.equal(form["line_items[0][price_data][unit_amount]"], "9900");
  assert.equal(form["subscription_data[trial_period_days]"], "30");
  assert.equal(form.payment_method_collection, "always", "a card is taken even for the free month");
  assert.equal(form.customer_email, "owner@example.com");
  assert.equal(h.setUps.length, 0);
  assert.equal(h.list().length, 1);
});

test("after payment the business is made once, however many times it is asked, and both emails go", async () => {
  const h = harness();
  await h.call("POST", "/business/start", FORM);
  const [first, second] = await Promise.all([h.signup.complete("cs_test_1"), h.signup.complete("cs_test_1")]);
  assert.equal(first.chatLink, second.chatLink);
  const page = await h.call("GET", "/business/done?session_id=cs_test_1");
  assert.equal(page.status, 200);
  assert.match(page.body, /https:\/\/shop\.example\.com\/p\/ask-us-abc/);
  assert.equal(h.setUps.length, 1);
  assert.deepEqual(h.setUps[0].pending.answers, { what: "We fix phones", pay: "Cash and cards" });
  assert.deepEqual(h.list()[0].answers, {}, "the answers are not kept a second time once the business holds them");
  assert.deepEqual(h.mails.map(mail => mail.to), ["owner@example.com", "operator@example.com"]);
  assert.match(h.mails[0].text, /\/business\/cancel\?s=sub_1&t=/);
  assert.match(h.mails[1].text, /TO DO: get this business a phone number/);
  const tagged = h.calls.find(call => call.url.endsWith("/subscriptions/sub_1"));
  assert.equal(tagged.form["metadata[nexusRecordId]"], "r1", "monthly invoices and cancellation find the business");
});

test("an unfinished payment makes nothing", async () => {
  const h = harness({ paid: false });
  await h.call("POST", "/business/start", FORM);
  const page = await h.call("GET", "/business/done?session_id=cs_test_1");
  assert.match(page.body, /still being checked/);
  assert.equal(h.setUps.length, 0);
  assert.equal((await h.call("GET", "/business/done?session_id=nonsense")).status, 404);
});

test("a missing answer, a bot, a taken email and too many tries are all turned away before payment", async () => {
  const h = harness();
  const bad = await h.call("POST", "/business/start", { ...FORM, q_what: "", agree: "" });
  assert.equal(bad.status, 422);
  assert.match(bad.body, /value="Sunrise Repairs"/, "what they typed is kept");
  assert.equal((await h.call("POST", "/business/start", { ...FORM, website: "spam" })).status, 400);
  assert.equal(h.sessions(), 0);
  const taken = harness({ inUse: true });
  assert.equal((await taken.call("POST", "/business/start", FORM)).status, 409);
  const slow = harness({ limited: true });
  assert.equal((await slow.call("POST", "/business/start", FORM)).status, 429);
  assert.equal(taken.sessions() + slow.sessions(), 0);
  const evil = await h.call("POST", "/business/start", { ...FORM, business: "<script>x</script>", q_what: "" });
  assert.doesNotMatch(evil.body, /<script>x/);
});

test("the cancel link stops the plan at the end of the paid period, and only with its own key", async () => {
  const h = harness();
  await h.call("POST", "/business/start", FORM);
  await h.signup.complete("cs_test_1");
  const link = new URL(/https:\/\/shop\.example\.com\S+cancel\S+/.exec(h.mails[0].text)[0]);
  const before = h.calls.length;
  assert.equal((await h.call("GET", link.pathname + link.search)).status, 200);
  assert.equal(h.calls.length, before, "opening the link cancels nothing");
  assert.equal((await h.call("POST", "/business/cancel", { s: "sub_1", t: "x".repeat(32) })).status, 404);
  assert.equal(h.calls.length, before);
  assert.equal((await h.call("POST", "/business/cancel", Object.fromEntries(link.searchParams))).status, 200);
  assert.deepEqual(h.calls.at(-1).form, { cancel_at_period_end: "true" });
});

test("Stripe's payment notice finishes a website sign-up, and is not mistaken for a plan bought inside Kyro", async () => {
  const told = [];
  const event = type => ({ type, data: { object: { id: "cs_test_9", metadata: { kyroSignup: "abc" } } } });
  const service = extra => new BusinessService({ providers: { verifyWebhook: raw => JSON.parse(raw) }, ...extra });
  const done = service({ onSignupPaid: async id => { told.push(id); } });
  assert.deepEqual(await done.webhook(JSON.stringify(event("checkout.session.completed")), "sig"), { received: true });
  assert.deepEqual(await done.webhook(JSON.stringify(event("checkout.session.expired")), "sig"), { received: true, ignored: true });
  assert.deepEqual(await service({}).webhook(JSON.stringify(event("checkout.session.completed")), "sig"), { received: true, ignored: true });
  assert.deepEqual(told, ["cs_test_9"]);
});
