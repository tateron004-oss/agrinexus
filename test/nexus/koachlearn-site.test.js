"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { startServer } = require("../helpers/free-port.js");
const site = require("../../server/koachlearn-site.js");
const { handleSite, BASE } = require("../../nexus/knowledge/koachlearn-site.js");
const plans = require("../../nexus/billing/course-plans.js");

// Koach Learn's own sign-in and buy screens (owner, 22 December 2026): the learner never sees Kyro's sign-in or buying, and only koachlearn.com may ask.

const root = path.resolve(__dirname, "..", "..");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "koachlearn-site-"));
const SITE = "https://koachlearn.com";
let server;
const secret = () => crypto.randomBytes(9).toString("base64url");
const learner = () => ({ name: "Amina Bello", email: `amina-${crypto.randomUUID().slice(0, 8)}@example.com`, password: secret(), country: "Nigeria", language: "ha" });

async function call(method, route, body, { cookie = "", origin = SITE } = {}) {
  const res = await fetch(`${server.base}${route}`, { method, headers: { "content-type": "application/json", ...(origin ? { origin } : {}), ...(cookie ? { cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text(); let json = null; try { json = JSON.parse(text); } catch { /* no body */ }
  return { status: res.status, json, headers: res.headers, cookie: (res.headers.getSetCookie?.() || []).map(item => item.split(";")[0]).join("; ") };
}

test.before(async () => {
  const seed = JSON.parse(fs.readFileSync(path.join(root, "db.json"), "utf8"));
  // (a health record with no owner's name on it, as older records are; invented)
  seed.profile.healthIntakes = [{ id: "intake-unowned-example", patientName: "Quillon Exampleton", need: "example chronic condition", createdAt: "2026-01-01T00:00:00.000Z" }];
  fs.writeFileSync(path.join(tmp, "db.json"), JSON.stringify(seed));
  server = await startServer({ env: { AGRINEXUS_DB_PATH: path.join(tmp, "db.json"), AGRINEXUS_SPACES_PATH: path.join(tmp, "spaces.json"), OPENAI_API_KEY: "", DATABASE_URL: "", AGRINEXUS_STATE_STORE: "blob",
    AUTH_STORE: "blob", AGRINEXUS_RATE_LIMIT_PER_WINDOW: "100000" } });
});
test.after(async () => { await server?.stop?.(); });

test("only Koach Learn's own pages may ask; other websites, and other names under koachlearn.com, are refused", async () => {
  const ask = await call("OPTIONS", "/api/koachlearn/signin");
  assert.equal(ask.status, 204);
  assert.equal(ask.headers.get("access-control-allow-origin"), SITE);
  assert.equal(ask.headers.get("access-control-allow-credentials"), "true");
  for (const origin of ["https://dashboard.koachlearn.com", "https://example.com", "null", ""]) {
    const refused = await call("POST", "/api/koachlearn/signup", learner(), { origin });
    assert.equal(refused.status, 403, `origin ${origin || "(none)"}`);
    assert.equal(refused.headers.get("access-control-allow-origin"), null);
    assert.equal(refused.cookie, "");
  }
  // the app's own sign-in is not opened to other websites by this
  const own = await call("OPTIONS", "/api/login");
  assert.equal(own.headers.get("access-control-allow-origin"), null);
});

test("a learner makes an account, signs out and signs in again; the account can study and buy but not send or write anything else", async () => {
  const person = learner();
  const made = await call("POST", "/api/koachlearn/signup", person);
  assert.equal(made.status, 201);
  assert.deepEqual(made.json, { ok: true, name: person.name });
  assert.match(made.cookie, /agrinexus_sid=/);
  const db = JSON.parse(fs.readFileSync(path.join(tmp, "db.json"), "utf8"));
  const account = db.users.find(user => user.email === person.email);
  assert.equal(account.role, "Standard User");
  assert.equal(account.country, "Nigeria");
  assert.equal(account.language, "ha");
  assert.deepEqual(account.restrictions, [...site.LEARNER_RESTRICTIONS]);
  assert.ok(account.password.startsWith("scrypt:"));

  assert.equal((await call("POST", "/api/koachlearn/signup", person)).status, 409);
  assert.equal((await call("POST", "/api/koachlearn/signup", { ...learner(), email: "admin@agrinexus.org" })).status, 409);
  assert.equal((await call("POST", "/api/koachlearn/signup", { ...learner(), password: "short" })).json.code, "password");
  assert.equal((await call("POST", "/api/koachlearn/signup", { ...learner(), name: "" })).json.code, "name");
  assert.equal((await call("POST", "/api/koachlearn/signup", { ...learner(), email: "not-an-email" })).json.code, "email");
  assert.equal((await call("POST", "/api/koachlearn/signup", { ...learner(), role: "Admin" })).status, 201);
  assert.ok(JSON.parse(fs.readFileSync(path.join(tmp, "db.json"), "utf8")).users.filter(user => user.signedUpAt === "koachlearn").every(user => user.role === "Standard User"));

  assert.equal((await call("POST", "/api/koachlearn/signout", {}, { cookie: made.cookie })).status, 200);
  assert.equal((await call("POST", "/api/koachlearn/signin", { email: person.email, password: "wrong-one-here" })).status, 401);
  const back = await call("POST", "/api/koachlearn/signin", { email: person.email, password: person.password });
  assert.equal(back.status, 200);
  assert.deepEqual(back.json, { ok: true, name: person.name });
  assert.match(back.cookie, /agrinexus_sid=/);
});

test("Kyro's front door makes the same kind of limited account, signs it in at once, and it sees no one else's health records", async () => {
  const person = learner();
  const made = await call("POST", "/api/auth/signup", person, { origin: "" });
  assert.equal(made.status, 201);
  assert.equal(made.json.user.email, person.email);
  assert.equal(made.json.user.role, "Standard User");
  assert.match(made.cookie, /agrinexus_sid=/);
  const account = JSON.parse(fs.readFileSync(path.join(tmp, "db.json"), "utf8")).users.find(user => user.email === person.email);
  assert.equal(account.signedUpAt, "kyro");
  assert.deepEqual(account.restrictions, [...site.LEARNER_RESTRICTIONS]);
  const state = await call("GET", "/api/state", null, { cookie: made.cookie, origin: "" });
  const seen = JSON.stringify(state.json) + JSON.stringify(made.json);
  assert.ok(!seen.includes("Quillon Exampleton") && !seen.includes("example chronic condition"));
  assert.equal(made.json.admin, null);
  const again = await call("POST", "/api/auth/signup", person, { origin: "" });
  assert.deepEqual([again.status, again.json.code], [409, "exists"]);
  assert.equal((await call("POST", "/api/auth/signup", { ...learner(), password: "short" }, { origin: "" })).json.code, "password");
  assert.equal((await call("POST", "/api/login", { email: person.email, password: person.password }, { origin: "" })).status, 200);
});

test("a stranger who makes an account is shown no health records that are not theirs", async () => {
  const made = await call("POST", "/api/koachlearn/signup", learner());
  assert.equal(made.status, 201);
  const state = await call("GET", "/api/state", null, { cookie: made.cookie, origin: "" });
  assert.equal(state.status, 200);
  assert.equal(state.json.user.role, "Standard User");
  assert.equal(state.json.admin, null);
  const seen = JSON.stringify(state.json);
  assert.ok(!seen.includes("Quillon Exampleton"), "the patient's name");
  assert.ok(!seen.includes("example chronic condition"), "what the record says");
});

test("forgot password answers the same whether or not the account exists, and a new password needs 8 characters", async () => {
  assert.equal((await call("POST", "/api/koachlearn/forgot", { email: "nobody@example.com", language: "fr" })).status, 200);
  const short = await call("POST", "/api/koachlearn/reset", { email: "nobody@example.com", token: "abc", newPassword: "abc" });
  assert.equal(short.json.code, "password");
  assert.equal((await call("POST", "/api/koachlearn/reset", { email: "nobody@example.com", token: "abc", newPassword: "long-enough-1" })).status, 400);
});

test("the reset email is a link to Koach Learn in the learner's language, not a code to copy", () => {
  for (const lang of ["en", "es", "fr", "ar", "sw", "ha", "am", "yo", "ig", "pt"]) {
    const mail = site.resetEmail({ email: "a+b@example.com", token: "0123abcd", lang });
    assert.match(mail.subject, /Koach Learn/);
    assert.ok(mail.text.includes(`https://koachlearn.com/courses/account.html#lang=${lang}&reset=0123abcd&email=a%2Bb%40example.com`), lang);
  }
  assert.match(site.resetEmail({ email: "a@example.com", token: "t", lang: "__proto__" }).text, /#lang=en&/);
});

function fakeBilling(over = {}) {
  const calls = [];
  return { calls, enforced: true, ready: () => true, prices: ({ country, lang }) => plans.priceList({ country, lang, localCurrency: false }),
    summary: async () => ({ chosen: [], coursesLeft: 0, allCoursesUntil: null }), confirmPending: async () => null,
    start: async (scope, order) => { calls.push({ scope, order }); return { url: "https://checkout.stripe.com/c/pay/example", provider: "stripe" }; },
    confirm: async (scope, order) => { calls.push({ scope, order }); return { paid: true }; }, ...over };
}
const context = { tenantId: "t", userId: "u", name: "Amina", roles: ["standard-user"], permissions: ["tasks:create"] };
const ask = (method, route, extra = {}) => handleSite({ method, pathname: `${BASE}${route}`, billing: fakeBilling(), records: null, ...extra });

test("prices are for where the person lives, and are shown to a visitor", async () => {
  const nigeria = await ask("GET", "prices", { country: "Nigeria", query: { lang: "en" } });
  assert.equal(nigeria.json.plans.find(plan => plan.id === "course1").price, "$10");
  const us = await ask("GET", "prices", { country: "United States", query: { lang: "en" } });
  assert.equal(us.json.plans.find(plan => plan.id === "course1").price, "$20");
  assert.equal(us.json.plans.find(plan => plan.id === "year").courses, "all");
});

test("who am I: a visitor or guest is not signed in; a learner may study only with a course, a purchase or a paying group", async () => {
  assert.deepEqual((await ask("GET", "me")).json, { signedIn: false });
  assert.deepEqual((await ask("GET", "me", { context: { ...context, permissions: ["guest:restricted"] } })).json, { signedIn: false });
  assert.equal((await ask("GET", "me", { context, query: { course: "internet-basics" } })).json.canStudy, false);
  const owns = fakeBilling({ summary: async () => ({ chosen: ["internet-basics"], coursesLeft: 0, allCoursesUntil: null }) });
  assert.equal((await ask("GET", "me", { context, query: { course: "internet-basics" }, billing: owns })).json.canStudy, true);
  assert.equal((await ask("GET", "me", { context, query: { course: "other-course" }, billing: owns })).json.canStudy, false);
  assert.equal((await ask("GET", "me", { context: { ...context, roles: ["admin"] } })).json.canStudy, true);
  assert.equal((await ask("GET", "me", { context, billing: fakeBilling({ enforced: false }) })).json.canStudy, true);
});

test("buying needs a sign-in; the price is worked out here and the payment page is the company's own", async () => {
  assert.equal((await ask("POST", "buy", { body: { plan: "course1" } })).status, 401);
  assert.equal((await ask("POST", "buy", { context: { ...context, permissions: ["guest:restricted"] }, body: { plan: "course1" } })).status, 401);
  const billing = fakeBilling();
  const bought = await ask("POST", "buy", { context, billing, country: "Nigeria", email: "a@example.com", body: { plan: "course1", lang: "en", amount: 1 } });
  assert.equal(bought.json.url, "https://checkout.stripe.com/c/pay/example");
  assert.equal(bought.json.price, "$10");
  assert.deepEqual(billing.calls[0].order, { email: "a@example.com", country: "Nigeria", lang: "en", planId: "course1" });
  assert.equal((await ask("POST", "buy", { context, body: { plan: "free" } })).status, 400);
  assert.equal((await ask("POST", "confirm", { context, body: { provider: "stripe", reference: "cs_test_example000000" } })).json.paid, true);
  assert.equal((await ask("POST", "confirm", { context, body: { provider: "other", reference: "cs_test_example000000" } })).status, 400);
  assert.equal((await ask("POST", "confirm", { body: { provider: "stripe", reference: "cs_test_example000000" } })).status, 401);
});

// The server's own wiring: a visitor gets prices and "not signed in"; a learner is known by their sign-in, never by what the page sends.
test("through the runtime: the signed-in person, their country and email come from the sign-in", async () => {
  const { Readable } = require("node:stream");
  const { createServerRuntimeAdapter } = require("../../nexus/compat/server-runtime-adapter.js");
  const billing = fakeBilling();
  let signedIn = null;
  const adapter = createServerRuntimeAdapter({ env: {}, resolveUser: async () => signedIn, readJson: async req => req.body, logger: { error() {} },
    createRuntimeFn: async () => ({ ready: Promise.resolve(), courseBilling: billing, records: null }), isRestrictedFrom: () => true });
  const run = async (method, route, body) => {
    const req = Object.assign(Readable.from([]), { method, headers: { host: "learn.koachlearn.com" }, body });
    let answer = null;
    const handled = await adapter.handle(req, {}, new URL(`https://learn.koachlearn.com/api/nexus/runtime/koachlearn/site/${route}`), (res, status, json) => { answer = { status, json }; });
    assert.equal(handled, true);
    return answer;
  };
  assert.deepEqual((await run("GET", "me")).json, { signedIn: false });
  assert.equal((await run("GET", "prices?lang=en&country=Kenya")).json.plans[0].price, "$10");
  assert.equal((await run("POST", "buy", { plan: "course1" })).status, 401);
  signedIn = { id: "u1", tenantId: "t1", name: "Amina", role: "Standard User", roles: ["standard-user"], permissions: ["tasks:create"], country: "Nigeria", email: "amina@example.com" };
  const bought = await run("POST", "buy", { plan: "course1", lang: "en", country: "United States", email: "other@example.com" });
  assert.equal(bought.status, 200);
  assert.deepEqual(billing.calls[0].order, { email: "amina@example.com", country: "Nigeria", lang: "en", planId: "course1" });
  assert.deepEqual(billing.calls[0].scope, { tenantId: "t1", userId: "u1" });
});
