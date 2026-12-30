"use strict";

// KYRO FOR BUSINESS, SIGN UP FROM THE WEBSITE (owner, 28 December 2026: "why is kyro showing up and the login is being asked? you said we dont want that so build that first").
// A business owner fills one plain form, pays on Stripe's page, and is emailed their chat page. No Kyro, no password.
//   * GET  /business/start    the form, in ten languages (?lang=es). Plain HTML, no script.
//   * POST /business/start    checks it, keeps it, and sends the owner to Stripe Checkout.
//   * GET  /business/done     after payment: the business is set up (once), and the owner is shown their chat page.
//   * GET/POST /business/cancel   the signed cancel link from the welcome email: the plan stops at the end of the paid period.
//   * GET/POST /business/answers  the signed "change your answers" link from the welcome email: the same questions, filled in. No Kyro, no password.
// Nothing is made until Stripe says the checkout finished (a card is taken even for the free first month), so the form alone cannot create accounts. The payment webhook
// calls complete() too, for an owner who closes the tab after paying.

const crypto = require("crypto");
const { WORDS } = require("./signup-words.js");
const { WORDS: MORNING_WORDS } = require("./morning-words.js");
const morning = require("./morning-email.js");
const autoBooking = require("./auto-booking.js");
const forms = require("../../public/kyro-intake-forms.js");
const frontDeskPlans = require("./front-desk-plans.js");
const { SETUP_KEYS } = require("./front-desk-setup.js");

// "add more" on the sign-up form (first drafts in the other languages, like the rest)
const MORE_WORDS = Object.freeze({"en":"Add more about your business","es":"Añadir más sobre su negocio","fr":"Ajouter des détails sur votre activité","pt":"Acrescentar mais sobre o seu negócio","sw":"Ongeza zaidi kuhusu biashara yako","ha":"Ƙara bayani game da kasuwancinka","ar":"أضف المزيد عن نشاطك","am":"ስለ ንግድዎ ተጨማሪ ያክሉ","yo":"Fi kún un nípa iṣẹ́ rẹ","ig":"Tinyekwuo ihe banyere azụmahịa gị"});

const BODY_MAX = 24 * 1024;
const ANSWER_MAX = 500;
const KEEP_UNPAID_MS = 48 * 60 * 60 * 1000;
const KEEP_MAX = 500;
// web chat only until the phone front desk has passed a real test (owner, 28 December 2026); KYRO_SIGNUP_PHONE_PLANS=1 offers the phone plans too
const CHAT_ONLY = Object.freeze(["chat"]);
const ORIGIN = "https://learn.koachlearn.com";
const PATHS = Object.freeze(["/business/start", "/business/done", "/business/cancel", "/business/answers"]);

const esc = value => String(value ?? "").replace(/[&<>"'`]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;", "`": "&#96;" }[ch]));
const tidy = (value, max) => String(value ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
const emailOk = value => /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[a-z]{2,}$/i.test(value) && value.length <= 200;
const languageOf = value => (Object.prototype.hasOwnProperty.call(WORDS, String(value || "")) ? String(value) : "en");

// the eight questions as written words: the spoken "Or say 'skip'." is taken off the end
function questions(lang) {
  return SETUP_KEYS.map(key => {
    const field = forms.frontDeskSetup.fields.find(item => item.key === key);
    const own = lang === "en" ? field : field[lang] || field;
    // (English examples end inside quotes, so the English "Or say 'skip'." is matched by its own words; the others are one sentence with the word in quotes)
    let asked = String(own.question).replace(/\s*Or say ['"‘“]skip['"’”]\.?\s*$/i, "");
    if (lang !== "en") {
      const sentences = asked.split(/(?<=[.?!؟።])\s+/);
      if (sentences.length > 1 && /['"‘’“”«»]/.test(sentences[sentences.length - 1])) sentences.pop();
      asked = sentences.join(" ");
    }
    return { key, label: own.label, question: asked, required: key === "what" };
  });
}

const CSS = "body{margin:0;font:17px/1.55 system-ui,-apple-system,Segoe UI,Roboto,Arial,sans-serif;background:#f6f7f5;color:#1d2a24}main{max-width:38rem;margin:0 auto;padding:1rem 1rem 3rem}h1{font-size:1.7rem;line-height:1.25}h2{font-size:1.2rem;margin-top:2rem}label{display:block;font-weight:600;margin-top:1.1rem}small{display:block;font-weight:400;color:#4d5c55}input[type=text],input[type=email],textarea{box-sizing:border-box;width:100%;font:inherit;padding:.6rem;border:1px solid #9aaba2;border-radius:8px;background:#fff}textarea{min-height:4.2rem}.pick{font-weight:400;display:flex;gap:.6rem;align-items:flex-start;margin-top:.6rem}.pick input{margin-top:.35rem}button{font:inherit;font-weight:700;margin-top:1.4rem;width:100%;padding:.85rem;border:0;border-radius:10px;background:#14532d;color:#fff;cursor:pointer}nav{font-size:.92rem}nav a{display:inline-block;white-space:nowrap;margin-inline-end:.7rem;color:#14532d}.bad{background:#fdecea;border-radius:8px;padding:.7rem}.ok{background:#e7f4ec;border-radius:8px;padding:.7rem}.mark{border:2px solid #b3261e!important}a{overflow-wrap:anywhere}details{margin-top:1.4rem}summary{cursor:pointer;font-weight:700;padding:.8rem 1rem;border:2px solid #14532d;border-radius:10px;background:#fff;color:#14532d;list-style:none}summary::-webkit-details-marker{display:none}summary small{display:inline}"
  // the chamber's name is asked only once the free month is ticked (a browser without :has simply shows the box)
  + "form:has(input[name=trial]:not(:checked)) .chamber{display:none}";

function shell(lang, title, inner) {
  return `<!doctype html><html lang="${lang}"${lang === "ar" ? ' dir="rtl"' : ""}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>${CSS}</style></head><body><main><p><strong>Koach Learn</strong> · Kyro for Business</p>${inner}</main></body></html>`;
}

function renderForm(lang, { values = {}, message = "", wrong = [], offered = CHAT_ONLY } = {}) {
  const w = WORDS[lang];
  const mark = key => (wrong.includes(key) ? ' class="mark"' : "");
  const box = (key, label, extra = "") => `<label for="${key}">${esc(label)}</label><input type="${key === "email" ? "email" : "text"}" id="${key}" name="${key}" value="${esc(values[key] || "")}" maxlength="200" required${mark(key)}${extra}>`;
  // only the one question that is needed shows; the other seven are one tap away (and open again if they were filled)
  const ask = item => `<label for="q_${item.key}">${esc(item.label)}<small>${esc(item.question)}</small></label><textarea id="q_${item.key}" name="q_${item.key}" maxlength="${ANSWER_MAX}"${item.required ? " required" : ""}${mark(`q_${item.key}`)}>${esc(values[`q_${item.key}`] || "")}</textarea>`;
  const extra = questions(lang).filter(item => !item.required);
  const fold = (title, inside, open) => `<details${open ? " open" : ""}><summary>+ ${esc(title)} <small>${esc(w.optional)}</small></summary>${inside}</details>`;
  const asked = questions(lang).filter(item => item.required).map(ask).join("")
    + fold(MORE_WORDS[lang], extra.map(ask).join(""), extra.some(item => values[`q_${item.key}`]));
  const booking = fold(autoBooking.WORDS[lang].section, autoBooking.fields(lang, values.booking, { heading: false }), Boolean(values.booking) || wrong.includes("close"));
  const chosen = offered.includes(values.plan) ? values.plan : "chat";
  const plans = offered.map(id => `<label class="pick"><input type="radio" name="plan" value="${id}"${id === chosen ? " checked" : ""}><span>${esc(w[id])}</span></label>`).join("");
  const nav = Object.keys(WORDS).map(code => (code === lang ? `<strong>${esc(WORDS[code].language)}</strong> ` : `<a href="/business/start?lang=${code}">${esc(WORDS[code].language)}</a>`)).join("");
  // where the business is, so the morning email arrives in the morning (morning-email.js)
  const zone = `<label for="zone">${esc(MORNING_WORDS[lang].zone)}</label><select id="zone" name="zone" required style="box-sizing:border-box;width:100%;font:inherit;padding:.6rem;border-radius:8px"><option value=""></option>${morning.ZONES.map(item => `<option value="${item}"${values.zone === item ? " selected" : ""}>${esc(morning.cityOf(item))}</option>`).join("")}</select>`;
  return shell(lang, w.title, `<nav>${nav}</nav><h1>${esc(w.title)}</h1><p>${esc(w.intro)}</p>${message ? `<p class="bad">${esc(message)}</p>` : ""}<form method="post" action="/business/start"><input type="hidden" name="lang" value="${lang}">`
    + `<p style="position:absolute;left:-9999px" aria-hidden="true"><input type="text" name="website" tabindex="-1" autocomplete="off"></p>`
    + `${box("business", w.businessName)}${box("name", w.yourName, ' autocomplete="name"')}${box("email", w.email, ' autocomplete="email"')}${zone}<h2>${esc(w.about)}</h2>${asked}${booking}`
    + `<h2>${esc(w.plan)}</h2>${plans}${offered.length > 1 ? `<p><small>${esc(w.extra)}</small></p>` : ""}<label class="pick"><input type="checkbox" name="trial" value="yes"${values.trial === "yes" ? " checked" : ""}><span>${esc(w.free)}</span></label>`
    + `<div class="chamber"><label for="chamber">${esc(w.chamber)}</label><input type="text" id="chamber" name="chamber" value="${esc(values.chamber || "")}" maxlength="120"${mark("chamber")}></div>`
    + `<label class="pick"><input type="checkbox" name="agree" value="yes" required><span>${esc(w.agree)}</span></label><button type="submit">${esc(w.pay)}</button><p><small>${esc(w.secure)}</small></p></form>`);
}

const note = (lang, title, text, tone = "ok") => shell(lang, title, `<h1>${esc(title)}</h1><p class="${tone}">${esc(text)}</p>`);

// the owner's own answers again, from the private link: the same questions, filled in
function renderAnswers(lang, { id, token, values = {}, message = "", tone = "bad", wrong = [], booking = null, bookingLink = "" }) {
  const w = WORDS[lang];
  const nav = Object.keys(WORDS).map(code => (code === lang ? `<strong>${esc(WORDS[code].language)}</strong> ` : `<a href="/business/answers?s=${esc(id)}&amp;t=${esc(token)}&amp;lang=${code}">${esc(WORDS[code].language)}</a>`)).join("");
  const asked = questions(lang).map(item => `<label for="q_${item.key}">${esc(item.label)}<small>${esc(item.question)}${item.required ? "" : ` ${esc(w.optional)}`}</small></label><textarea id="q_${item.key}" name="q_${item.key}" maxlength="${ANSWER_MAX}"${item.required ? " required" : ""}${wrong.includes(`q_${item.key}`) ? ' class="mark"' : ""}>${esc(values[item.key] || "")}</textarea>`).join("");
  return shell(lang, w.answersTitle, `<nav>${nav}</nav><h1>${esc(w.answersTitle)}</h1>${message ? `<p class="${tone}">${esc(message)}</p>` : ""}${bookingLink ? `<p>${esc(autoBooking.WORDS[lang].link)}<br><a href="${esc(bookingLink)}">${esc(bookingLink)}</a></p>` : ""}<p>${esc(w.answersIntro)}</p><form method="post" action="/business/answers"><input type="hidden" name="s" value="${esc(id)}"><input type="hidden" name="t" value="${esc(token)}"><input type="hidden" name="lang" value="${lang}">${asked}${autoBooking.fields(lang, booking)}<button type="submit">${esc(w.answersSave)}</button></form>`);
}

// form -> { pending } or { wrong: [field names] }
function readSignup(form, offered = CHAT_ONLY) {
  const lang = languageOf(form.get("lang"));
  const values = { lang, business: tidy(form.get("business"), 80), name: tidy(form.get("name"), 80), email: tidy(form.get("email"), 200).toLowerCase(), plan: String(form.get("plan") || ""), trial: form.get("trial") === "yes" ? "yes" : "no", chamber: tidy(form.get("chamber"), 120), zone: morning.zoneOf(form.get("zone")) };
  const answers = {};
  for (const key of SETUP_KEYS) { const text = tidy(form.get(`q_${key}`), ANSWER_MAX); values[`q_${key}`] = text; if (text) answers[key] = text; }
  const wrong = [];
  if (values.business.length < 2) wrong.push("business");
  if (!values.name) wrong.push("name");
  if (!emailOk(values.email)) wrong.push("email");
  if (!answers.what) wrong.push("q_what");
  if (!offered.includes(values.plan)) wrong.push("plan");
  // the free month is for chamber of commerce members only (owner, 28 December 2026): they say which chamber, and the owner of Kyro can check it
  if (values.trial === "yes" && values.chamber.length < 3) wrong.push("chamber");
  if (form.get("agree") !== "yes") wrong.push("agree");
  const { booking, bad } = autoBooking.readBooking(form);
  values.booking = booking;
  if (bad) wrong.push("close");
  return { values, answers, wrong };
}

// a business id for this sign-up: the name in plain letters, and four more so two bakeries never meet
function spaceIdFor(business) {
  const plain = String(business).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30).replace(/-+$/, "");
  return `${plain || "business"}-${crypto.randomBytes(3).toString("hex").slice(0, 4)}`;
}

//   store: { find(id), update(fn(list) -> list) }     emailInUse(email)     setUp(pending, paid) -> { chatLink }     change(done, answers)     send({ to, subject, text }) -> boolean
function createBusinessSignup({ env = process.env, now = () => new Date(), store, emailInUse, setUp, change = null, send, operatorEmail = "", logger = null, fetchImpl = fetch, limited = () => false }) {
  const offered = env.KYRO_SIGNUP_PHONE_PLANS === "1" ? frontDeskPlans.PLAN_IDS : CHAT_ONLY;
  const origin = () => {
    try { const url = new URL(env.KYRO_BUSINESS_ORIGIN || ORIGIN); return url.protocol === "https:" && url.pathname === "/" && !url.search && !url.username ? url.origin : ""; } catch { return ""; }
  };
  const open = () => frontDeskPlans.billingOn(env) && Boolean(origin()) && Boolean(env.SESSION_SECRET);
  const stripe = async (path, body) => {
    const response = await fetchImpl(`https://api.stripe.com/v1/${path}`, { method: body ? "POST" : "GET", signal: AbortSignal.timeout(15000),
      headers: { authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, ...(body ? { "content-type": "application/x-www-form-urlencoded" } : {}) }, ...(body ? { body: new URLSearchParams(body).toString() } : {}) });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(`stripe ${response.status}: ${String(payload?.error?.message || "").slice(0, 160)}`);
    return payload;
  };
  const cancelToken = id => crypto.createHmac("sha256", env.SESSION_SECRET).update(`business-cancel|${id}`).digest("base64url").slice(0, 32);
  const cancelLink = (id, lang) => `${origin()}/business/cancel?s=${encodeURIComponent(id)}&t=${cancelToken(id)}&lang=${lang}`;
  const answersToken = id => crypto.createHmac("sha256", env.SESSION_SECRET).update(`business-answers|${id}`).digest("base64url").slice(0, 32);
  const answersLink = (id, lang) => `${origin()}/business/answers?s=${id}&t=${answersToken(id)}&lang=${lang}`;
  const same = (given, right) => { const a = Buffer.from(String(given || "")), b = Buffer.from(right); return a.length === b.length && crypto.timingSafeEqual(a, b); };
  const tokenMatches = (id, token) => same(token, cancelToken(id));

  async function start(values, answers) {
    const id = crypto.randomBytes(16).toString("hex");
    const pending = { id, at: now().toISOString(), lang: values.lang, business: values.business, name: values.name, email: values.email, plan: values.plan, trial: values.trial === "yes", chamber: values.trial === "yes" ? values.chamber : "", answers, zone: values.zone, booking: values.booking, space: spaceIdFor(values.business), done: false };
    const listed = frontDeskPlans.PLANS[pending.plan];
    const priceId = String(env[`NEXUS_BUSINESS_${pending.plan.toUpperCase()}_PRICE_ID`] || "").trim();
    const price = priceId ? { "line_items[0][price]": priceId } : { "line_items[0][price_data][currency]": "usd", "line_items[0][price_data][unit_amount]": String(listed.cents),
      "line_items[0][price_data][recurring][interval]": "month", "line_items[0][price_data][product_data][name]": `Kyro for Business: ${listed.name}` };
    const session = await stripe("checkout/sessions", { mode: "subscription", ...price, "line_items[0][quantity]": "1", customer_email: pending.email, client_reference_id: id,
      "metadata[kyroSignup]": id, "metadata[nexusPlan]": pending.plan,
      ...(pending.trial ? { "subscription_data[trial_period_days]": String(frontDeskPlans.TRIAL_DAYS), payment_method_collection: "always" } : {}),
      success_url: `${origin()}/business/done?lang=${pending.lang}&session_id={CHECKOUT_SESSION_ID}`, cancel_url: `${origin()}/business/start?lang=${pending.lang}` });
    const url = new URL(session.url);
    if (url.protocol !== "https:" || url.hostname !== "checkout.stripe.com") throw new Error("stripe gave no checkout address");
    await store.update(list => [...list.filter(item => item.done), ...list.filter(item => !item.done && now() - Date.parse(item.at) < KEEP_UNPAID_MS).slice(-KEEP_MAX), pending]);
    return url.href;
  }

  // one set-up at a time for each sign-up: the return page and the payment notice often arrive together
  const busy = new Map();
  function complete(sessionId) {
    if (!/^cs_[A-Za-z0-9_]+$/.test(String(sessionId || ""))) return Promise.resolve(null);
    const running = busy.get(sessionId) || finish(sessionId).finally(() => busy.delete(sessionId));
    busy.set(sessionId, running);
    return running;
  }
  async function finish(sessionId) {
    const session = await stripe(`checkout/sessions/${encodeURIComponent(sessionId)}`);
    const id = session?.metadata?.kyroSignup;
    if (!id || session.client_reference_id !== id) return null;
    const pending = await store.find(id);
    if (!pending) return null;
    if (pending.done) return { ...pending, ready: true };
    if (session.status !== "complete" || !["paid", "no_payment_required"].includes(session.payment_status)) return { ...pending, ready: false };
    const subscriptionId = /^sub_[A-Za-z0-9_]+$/.test(String(session.subscription || "")) ? session.subscription : "";
    const customerId = /^cus_[A-Za-z0-9_]+$/.test(String(session.customer || "")) ? session.customer : "";
    const made = await setUp(pending, { sessionId, subscriptionId, customerId, trial: pending.trial });
    const finished = { ...pending, done: true, ready: true, chatLink: made.chatLink, bookingLink: made.bookingLink || "" };
    await store.update(list => list.map(item => (item.id === id ? finished : item)));
    // the ids on the subscription itself, so its monthly invoices and its cancellation find this business
    if (subscriptionId && made.ids) {
      await stripe(`subscriptions/${encodeURIComponent(subscriptionId)}`, { "metadata[nexusTenantId]": made.ids.tenantId, "metadata[nexusOwnerId]": made.ids.ownerId, "metadata[nexusRecordId]": made.ids.recordId, "metadata[nexusPlan]": pending.plan })
        .catch(error => logger?.error?.("business_signup.subscription_tag_failed", { error: { message: error.message } }));
    }
    await welcome(finished, subscriptionId);
    return finished;
  }

  async function welcome(done, subscriptionId) {
    const w = WORDS[done.lang];
    const phone = frontDeskPlans.PLANS[done.plan].minutes > 0;
    const text = [w.doneLink, done.chatLink, ...(done.bookingLink ? ["", autoBooking.WORDS[done.lang].link, done.bookingLink] : []), "", w.inbox, "", w.tools, w.toolsHow, `${origin()}/`, ...(phone ? ["", w.donePhone] : []), "", w.change, answersLink(done.id, done.lang), ...(subscriptionId ? ["", w.cancelLine, cancelLink(subscriptionId, done.lang)] : [])].join("\n");
    const told = await Promise.resolve(send({ to: done.email, subject: w.welcome(done.business), text })).catch(error => { logger?.error?.("business_signup.welcome_failed", { error: { message: error.message } }); return false; });
    if (!operatorEmail) return told;
    await Promise.resolve(send({ to: operatorEmail, subject: `New business signed up: ${done.business}`, text: [
      `Business: ${done.business}`, ...(done.chamber ? [`Says they are a member of: ${done.chamber} (their first month is free; if that is not right, cancel it in Stripe)`] : []), `Owner: ${done.name} <${done.email}>`, `Plan: ${frontDeskPlans.PLANS[done.plan].name}${done.trial ? " (first 30 days free)" : ""}`, `Business id: ${done.space}`, `Chat page: ${done.chatLink}`, ...(done.bookingLink ? [`Booking page: ${done.bookingLink}`] : []),
      ...(phone ? ["", "TO DO: get this business a phone number and link it on the Platform page within 2 business days, then email the number to the owner."] : []),
      ...(told ? [] : ["", "TO DO: the welcome email to the owner did NOT send. Send them the chat page link and this private link for changing answers yourself:", answersLink(done.id, done.lang)])
    ].join("\n") })).catch(() => {});
    return told;
  }

  const reply = (res, status, html, extra = {}) => { res.writeHead(status, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer", "x-robots-tag": "noindex", ...extra }); res.end(html); return true; };
  const readBody = req => new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on("data", chunk => { size += chunk.length; if (size > BODY_MAX) { reject(new Error("too large")); req.destroy(); return; } chunks.push(chunk); });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });

  async function handle(req, res, url) {
    if (!PATHS.includes(url.pathname)) return false;
    let lang = languageOf(url.searchParams.get("lang"));
    const failed = () => reply(res, 503, note(lang, WORDS[lang].title, WORDS[lang].again, "bad"));
    try {
      if (url.pathname === "/business/cancel") {
        const params = req.method === "POST" ? new URLSearchParams(await readBody(req)) : url.searchParams;
        lang = languageOf(params.get("lang"));
        const id = String(params.get("s") || ""), token = String(params.get("t") || ""), w = WORDS[lang];
        if (!env.SESSION_SECRET || !/^sub_[A-Za-z0-9_]+$/.test(id) || !tokenMatches(id, token)) return reply(res, 404, note(lang, w.cancelTitle, w.again, "bad"));
        if (req.method !== "POST") return reply(res, 200, shell(lang, w.cancelTitle, `<h1>${esc(w.cancelTitle)}</h1><p>${esc(w.cancelAsk)}</p><form method="post" action="/business/cancel"><input type="hidden" name="s" value="${esc(id)}"><input type="hidden" name="t" value="${esc(token)}"><input type="hidden" name="lang" value="${lang}"><button type="submit">${esc(w.cancelButton)}</button></form>`));
        await stripe(`subscriptions/${encodeURIComponent(id)}`, { cancel_at_period_end: "true" });
        return reply(res, 200, note(lang, w.cancelTitle, w.cancelled));
      }
      if (url.pathname === "/business/answers") {
        const form = req.method === "POST" ? new URLSearchParams(await readBody(req)) : null;
        const params = form || url.searchParams;
        lang = languageOf(params.get("lang"));
        const id = String(params.get("s") || ""), token = String(params.get("t") || ""), w = WORDS[lang];
        if (!env.SESSION_SECRET || !/^[0-9a-f]{32}$/.test(id) || !same(token, answersToken(id))) return reply(res, 404, note(lang, w.answersTitle, w.again, "bad"));
        const done = await store.find(id);
        if (!done?.done || !change) return reply(res, 404, note(lang, w.answersTitle, w.again, "bad"));
        if (!form) return reply(res, 200, renderAnswers(lang, { id, token, values: done.answers, booking: done.booking, bookingLink: done.bookingLink }));
        const answers = {};
        for (const key of SETUP_KEYS) { const text = tidy(form.get(`q_${key}`), ANSWER_MAX); if (text) answers[key] = text; }
        const { booking, bad } = autoBooking.readBooking(form);
        if (!answers.what) return reply(res, 422, renderAnswers(lang, { id, token, values: answers, message: w.missing, wrong: ["q_what"], booking }));
        if (bad) return reply(res, 422, renderAnswers(lang, { id, token, values: answers, message: autoBooking.WORDS[lang].checkTimes, booking }));
        const changed = await change(done, answers, booking);
        const bookingLink = booking ? changed?.bookingLink || done.bookingLink || "" : "";
        await store.update(list => list.map(item => (item.id === id ? { ...item, answers, booking, bookingLink } : item)));
        return reply(res, 200, renderAnswers(lang, { id, token, values: answers, message: w.answersSaved, tone: "ok", booking, bookingLink }));
      }
      if (url.pathname === "/business/done") {
        const w = WORDS[lang];
        if (!open()) return reply(res, 503, note(lang, w.title, w.closed, "bad"));
        const done = await complete(url.searchParams.get("session_id"));
        if (!done) return reply(res, 404, note(lang, w.title, w.again, "bad"));
        if (!done.ready) return reply(res, 200, note(lang, w.title, w.waiting));
        const phone = frontDeskPlans.PLANS[done.plan].minutes > 0;
        return reply(res, 200, shell(lang, w.doneTitle, `<h1>${esc(w.doneTitle)}</h1><p>${esc(w.doneLink)}<br><a href="${esc(done.chatLink)}">${esc(done.chatLink)}</a></p>${done.bookingLink ? `<p>${esc(autoBooking.WORDS[lang].link)}<br><a href="${esc(done.bookingLink)}">${esc(done.bookingLink)}</a></p>` : ""}<p class="ok">${esc(w.doneEmail)} (${esc(done.email)})</p>${phone ? `<p>${esc(w.donePhone)}</p>` : ""}`));
      }
      if (req.method === "GET" || req.method === "HEAD") return open() ? reply(res, 200, renderForm(lang, { offered })) : reply(res, 503, note(lang, WORDS[lang].title, WORDS[lang].closed, "bad"));
      if (req.method !== "POST") return reply(res, 405, note(lang, WORDS[lang].title, WORDS[lang].again, "bad"), { allow: "GET, HEAD, POST" });
      const form = new URLSearchParams(await readBody(req));
      lang = languageOf(form.get("lang"));
      const w = WORDS[lang];
      if (!open()) return reply(res, 503, note(lang, w.title, w.closed, "bad"));
      if (form.get("website")) return reply(res, 400, note(lang, w.title, w.again, "bad"));
      const { values, answers, wrong } = readSignup(form, offered);
      if (wrong.length) return reply(res, 422, renderForm(lang, { values, wrong, offered, message: wrong.length === 1 && wrong[0] === "close" ? autoBooking.WORDS[lang].checkTimes : w.missing }));
      if (limited(req)) return reply(res, 429, renderForm(lang, { values, offered, message: w.slow }));
      if (await emailInUse(values.email)) return reply(res, 409, renderForm(lang, { values, offered, wrong: ["email"], message: w.used }));
      const checkout = await start(values, answers);
      res.writeHead(303, { location: checkout, "cache-control": "no-store" }); res.end();
      return true;
    } catch (error) {
      logger?.error?.("business_signup.failed", { error: { code: error.code, message: String(error.message || "").slice(0, 200) } });
      return failed();
    }
  }

  return Object.freeze({ handle, complete, open });
}

module.exports = Object.freeze({ createBusinessSignup, renderForm, renderAnswers, readSignup, questions, spaceIdFor, PATHS, ORIGIN });
