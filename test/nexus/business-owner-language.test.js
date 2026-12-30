"use strict";

// A business owner who works in another language, and a customer who reads another language on the booking page (28 December 2026). Every person, business and number here is invented.

const test = require("node:test");
const assert = require("node:assert/strict");
const { ownerRequestInEnglish, ownerHandout } = require("../../nexus/business/owner-language.js");
const { WORDS } = require("../../nexus/pages/booking-words.js");
const chatWords = require("../../nexus/pages/chat-words.js");
const campaigns = require("../../nexus/business/campaigns-voice.js");
const { renderPage } = require("../../nexus/pages/public-pages.js");

const says = (...answers) => { const calls = []; return { calls, respond: async input => { calls.push(input); return answers[Math.min(calls.length, answers.length) - 1]; } }; };

test("an owner's request in another language becomes one English command the business rules read", async () => {
  const model = says("who owes me money");
  assert.deepEqual(await ownerRequestInEnglish({ model, text: "quién me debe dinero", tenantId: "t" }), { english: "who owes me money" });
  assert.deepEqual(await ownerRequestInEnglish({ model: says("NO"), text: "cuéntame un chiste", tenantId: "t" }), {});
  assert.deepEqual(await ownerRequestInEnglish({ model: {}, text: "quién me debe dinero", tenantId: "t" }), {});
});

test("a translation that brings in a name or number the owner never said is not used", async () => {
  const model = says("Lee asked for a quote for a fence");
  assert.deepEqual(await ownerRequestInEnglish({ model, text: "Sam pidió una cotización", tenantId: "t" }), {});
  assert.equal(model.calls.length, 2, "asked a second time first");
  assert.deepEqual(await ownerRequestInEnglish({ model: says("create an invoice for Sam for 900 dollars for a fence"), text: "factura para Sam por 90 dólares", tenantId: "t" }), {});
  // in Arabic letters a name is rightly respelled, and the numbers are still checked
  assert.ok((await ownerRequestInEnglish({ model: says("create an invoice for Sam for 120 dollars for makeup"), text: "أنشئ فاتورة لسام بمبلغ ١٢٠ دولارًا", tenantId: "t" })).english);
});

test("a campaign is only sent under the name the owner wrote", async () => {
  assert.deepEqual(await ownerRequestInEnglish({ model: says("send the حملة ضفائر الصيف campaign"), text: "أرسل حملة ضفائر الصيف", tenantId: "t" }), { english: "send the ضفائر الصيف campaign" });
  // a translated or lost name is replaced by what they wrote after their word for campaign
  assert.deepEqual(await ownerRequestInEnglish({ model: says("send the Summer Braids campaign"), text: "أرسل حملة ضفائر الصيف", tenantId: "t" }), { english: "send the ضفائر الصيف campaign" });
  assert.deepEqual(await ownerRequestInEnglish({ model: says("send the mkpọsa campaign"), text: "zipu mkpọsa Isi Ọhụrụ", tenantId: "t" }), { english: "send the Isi Ọhụrụ campaign" });
  // no name to be found: nothing is sent
  assert.deepEqual(await ownerRequestInEnglish({ model: says("send the Summer Braids campaign"), text: "أرسل العرض الآن", tenantId: "t" }), {});
});

test("a campaign's message keeps its full stop, and closes with the stop line in the owner's language", async () => {
  const made = await ownerRequestInEnglish({ model: says("create an email campaign called Verano saying Llámenos para reservar."), text: "crea una campaña llamada Verano que diga: Llámenos para reservar.", tenantId: "t" });
  assert.deepEqual(made, { english: "create an email campaign called Verano saying Llámenos para reservar." });
  const ctx = { editable: { leads: [{ name: "Sam", contact: "sam@example.com", messageConsent: "yes" }], campaigns: [], campaignLog: [] }, workspace: "Example Salon", today: "2027-01-04", canSend: true };
  const saved = campaigns.planCampaignWrite("createCampaign", { ...ctx, command: made.english, language: "es" }).apply(ctx.editable);
  assert.equal(saved.campaigns[0].lang, "es");
  const send = campaigns.planCampaignWrite("sendCampaign", { ...ctx, editable: saved, command: "send the Verano campaign" });
  assert.match(send.sendMany[0].message, /^Llámenos para reservar\. Para dejar de recibir estos mensajes/);
  const english = campaigns.planCampaignWrite("createCampaign", { ...ctx, command: "create an email campaign called Spring saying Come and see us." }).apply(ctx.editable);
  assert.equal(english.campaigns[0].lang, undefined);
});

test("a flyer is written in the owner's language, with a headline of its own", async () => {
  assert.ok((await ownerRequestInEnglish({ model: says("make a flyer for my braids special"), text: "haz un volante de mis trenzas", tenantId: "t" })).handout);
  const model = says("## Trenzas de verano\nTrenzas por 60 dólares\nDe martes a sábado");
  assert.deepEqual(await ownerHandout({ model, text: "haz un volante", locale: "es", tenantId: "t" }), { title: "Trenzas de verano", content: "Trenzas por 60 dólares\nDe martes a sábado" });
  assert.match(model.calls[0].instructions, /Spanish/);
  assert.equal(await ownerHandout({ model, text: "make a flyer", locale: "en", tenantId: "t" }), null);
  assert.equal(await ownerHandout({ model: says("Lo siento"), text: "haz un volante", locale: "es", tenantId: "t" }), null);
});

test("the booking page is written in all ten languages, and in English exactly as before", () => {
  const codes = Object.keys(chatWords.WORDS);
  assert.deepEqual(Object.keys(WORDS).sort(), [...codes].sort());
  for (const code of codes) assert.deepEqual(Object.keys(WORDS[code]).sort(), Object.keys(WORDS.en).sort(), code);
  const page = { kind: "booking", slug: "book-a-visit-x", title: "Book a Visit", headline: "Book a Visit", body: "Pick a time that suits you. We are on Example Street.", button: "Book this time", lang: "en" };
  const ctx = { token: "x", editable: { hours: [], appointments: [] }, now: new Date("2027-01-04T10:00:00Z"), day: "2027-01-05" }; // the times are on the second screen, after a day is picked
  const english = renderPage(page, ctx);
  assert.match(english, /Pick a time that suits you\./);
  assert.match(english, />Your name</);
  const spanish = renderPage(page, { ...ctx, lang: "es" });
  assert.match(spanish, /<html lang="es"/);
  assert.match(spanish, />Su nombre<|>Tu nombre</);
  assert.match(spanish, />Reservar esta hora</);
  assert.match(spanish, /We are on Example Street\./, "what the owner wrote is not changed");
  // the browser's own language is used when nothing else was chosen
  assert.match(renderPage({ ...page, lang: "" }, { ...ctx, accept: "am-ET,am;q=0.9" }), /<html lang="am"/);
});
