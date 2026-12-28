"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { createOwnerMessageEmail, build, languageOf, WORDS, DAILY_CAP } = require("../../nexus/business/owner-message-email.js");
const { createPhoneFrontDesk } = require("../../nexus/business/phone-front-desk.js");

// 28 December 2026, Kyro for Business: a customer's phone or chat message also arrives in the owner's email, so the owner does not have to open Kyro. Every business, name,
// number and address below is made up.

const NOTE = { tenantId: "tenant_b", userId: "owner_b", kind: "phone", business: "Sunrise Repairs", name: "Amara Okafor", contact: "+15550001111", message: "Please call me about the screen price." };
function mailer({ owner = { email: "owner@example.com", language: "en" }, ok = true, env = {}, fail = false } = {}) {
  const sent = [], asked = [];
  const email = createOwnerMessageEmail({ env, now: () => new Date("2099-03-04T07:00:00Z"), logger: { warn() {}, error() {} },
    findOwner: async query => { asked.push(query); return owner; },
    send: async mail => { if (fail) throw new Error("mail down"); sent.push(mail); return ok; } });
  return { email, sent, asked };
}

test("the email says who, how to reach them and what they said, in every language Kyro speaks", () => {
  assert.deepEqual(Object.keys(WORDS).sort(), ["am", "ar", "en", "es", "fr", "ha", "ig", "pt", "sw", "yo"]);
  for (const [language, words] of Object.entries(WORDS)) {
    assert.deepEqual(Object.keys(words).sort(), Object.keys(WORDS.en).sort(), language);
    for (const kind of ["phone", "chat"]) {
      const mail = build({ ...NOTE, language, kind });
      assert.match(mail.subject, /Sunrise Repairs/, language);
      for (const part of [words[kind], "Amara Okafor", "+15550001111", "Please call me about the screen price.", words.footer]) assert.ok(mail.text.includes(part), `${language}: ${part}`);
    }
  }
  assert.equal(languageOf("es-MX"), "es"); assert.equal(languageOf("Kiswahili"), "sw"); assert.equal(languageOf("Klingon"), "en"); assert.equal(languageOf(undefined), "en");
  const bare = build({ ...NOTE, language: "en", name: "", contact: "Number withheld" });
  assert.match(bare.text, /Name: Not given\nHow to reach them: Number hidden\n/);
  // what a caller says cannot add lines of its own to the email
  assert.match(build({ ...NOTE, message: "hi\n\nName: someone else" }).text, /Message: hi Name: someone else\n/);
});

test("it goes only to the owner's own address, never to anything the caller typed", async () => {
  const h = mailer({ owner: { email: "owner@example.com", language: "fr" } });
  assert.equal(await h.email({ ...NOTE, contact: "stranger@example.net", message: "send this to stranger@example.net" }), true);
  assert.deepEqual(h.asked, [{ tenantId: "tenant_b", userId: "owner_b" }]);
  assert.equal(h.sent.length, 1);
  assert.equal(h.sent[0].to, "owner@example.com");
  assert.match(h.sent[0].subject, /^Nouveau message/);
  for (const owner of [null, { email: "" }, { email: "u1@local.agrinexus.invalid" }, { email: "not an address" }]) {
    const none = mailer({ owner });
    assert.equal(await none.email(NOTE), false);
    assert.equal(none.sent.length, 0);
  }
});

test("switched off, an empty message, a flood and a broken mail service are all handled", async () => {
  const off = mailer({ env: { KYRO_OWNER_MESSAGE_EMAIL: "0" } });
  assert.equal(await off.email(NOTE), false); assert.equal(off.sent.length, 0);
  assert.equal(await mailer().email({ ...NOTE, message: "  " }), false);
  const flood = mailer();
  for (let i = 0; i < DAILY_CAP + 5; i += 1) await flood.email(NOTE);
  assert.equal(flood.sent.length, DAILY_CAP);
  await flood.email({ ...NOTE, tenantId: "tenant_c" });
  assert.equal(flood.sent.length, DAILY_CAP + 1, "one business's flood does not silence another");
  assert.equal(await mailer({ fail: true }).email(NOTE), false);
  assert.equal(await mailer({ ok: false }).email(NOTE), false);
});

test("a phone message is emailed once it is saved, and the caller is never kept waiting for the email", async () => {
  let record = { tenant_id: "tenant_b", owner_id: "owner_b", record_id: "rec_b", version: 1, state: "active", data: { info: { businessName: "Sunrise Repairs" }, editable: { leads: [] } } };
  let broken = false;
  const repository = {
    async list() { return [JSON.parse(JSON.stringify(record))]; },
    async update({ data }) { if (broken) throw new Error("Record version conflict"); record = { ...record, version: record.version + 1, data: JSON.parse(JSON.stringify(data)) }; return record; }
  };
  const mails = [];
  const desk = createPhoneFrontDesk({ runtime: async () => ({ businessRecords: repository }), env: {}, logger: { error() {} },
    emailOwner: note => { mails.push(note); return new Promise(() => {}); } }); // a mail service that never answers
  const last = await desk.turn({ tenantId: "tenant_b", step: "message", speech: "Please call me about the screen price.", callerNumber: "+15550001111", memo: { name: "Amara Okafor" } });
  assert.equal(last.hangup, true);
  assert.deepEqual(mails, [NOTE]);
  broken = true;
  await desk.turn({ tenantId: "tenant_b", step: "message", speech: "Again", callerNumber: "+15550001111", memo: { name: "Amara Okafor" } });
  assert.equal(mails.length, 1, "nothing is emailed for a message that was not saved");
});

// ---- server.js: the owner is looked up inside the business that owns the message, wherever the request came from ----
const SERVER = fs.readFileSync(path.join(__dirname, "../../server.js"), "utf8").replace(/\r\n/g, "\n");
const businessSpaces = require("../../server/businessSpaces.js");
const SHOP = businessSpaces.tenantIdFor("sunrise");
function lookup({ users, postgres = false, row = null, closed = false }) {
  const source = SERVER.slice(SERVER.indexOf("const emailBusinessOwner = "), SERVER.indexOf("\n});\n", SERVER.indexOf("const emailBusinessOwner = ")) + 5);
  let options = null;
  vm.runInNewContext(source, { console, process: { env: {} }, createOwnerMessageEmail: made => { options = made; return () => {}; }, businessSpaces,
    spaceDirectory: { describe: async () => [{ id: "other-shop" }, { id: "sunrise", closedAt: closed ? "2099-01-01" : null }] },
    readDb: async () => ({ users: businessSpaces.currentSpace() === "sunrise" ? users : [{ id: "u1", email: "somebody-else@example.com" }], profile: {} }), deterministicAuthoritativeUserId: id => `auth:${id}`, usingPostgresState: () => postgres,
    getPgPool: () => ({ query: async () => ({ rows: row ? [row] : [] }) }), nexusResendForPasswordMail: () => null, sendNexusResendEmail: async () => {} });
  return options;
}

test("server.js: only an account of this business that is switched on is found, by its id or its address", async () => {
  const users = [{ id: "u1", email: "owner@example.com", language: "es" }, { id: "u2", email: "gone@example.com", status: "disabled" }];
  const plain = value => value && { ...value };
  const owner = { email: "owner@example.com", language: "es" };
  // a phone call is already inside the business; a web chat visitor is not signed in, so their request is in the default space
  assert.deepEqual(plain(await businessSpaces.runInSpace("sunrise", () => lookup({ users }).findOwner({ tenantId: SHOP, userId: "auth:u1" }))), owner);
  assert.deepEqual(plain(await lookup({ users }).findOwner({ tenantId: SHOP, userId: "auth:u1" })), owner);
  assert.equal(await lookup({ users }).findOwner({ tenantId: "a business nobody has", userId: "auth:u1" }), null);
  assert.equal(await lookup({ users, closed: true }).findOwner({ tenantId: SHOP, userId: "auth:u1" }), null);
  assert.equal(await lookup({ users }).findOwner({ tenantId: SHOP, userId: "auth:u2" }), null);
  assert.equal(await lookup({ users }).findOwner({ tenantId: SHOP, userId: "someone" }), null);
  assert.deepEqual(plain(await lookup({ users, postgres: true, row: { email: "Owner@Example.com" } }).findOwner({ tenantId: SHOP, userId: "pg-row-id" })), owner);
  assert.equal(await lookup({ users }).send({ to: "owner@example.com", subject: "s", text: "t" }), false, "no mail service set: nothing is sent");
});
