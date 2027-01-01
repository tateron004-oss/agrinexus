"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { farmWorkTurn } = require("../../nexus/farmwork/index.js");
const { FarmRecordRepository } = require("../../nexus/farmwork/store.js");
const { farmWorkLine } = require("../../nexus/farmwork/brief.js");
const { OpenEndedPlanner } = require("../../nexus/brain/planner.js");
const { fakeFarmStore, fakeMemory } = require("./farmwork-fake.js");
const { nextDueOf, confirms: livestockConfirms } = require("../../nexus/farmwork/livestock.js");
const { addStock } = require("../../nexus/farmwork/inventory.js");
const journal = require("../../nexus/farmwork/journal.js");
const swahiliLand = require("../../nexus/farmwork/swahili-land.js");

const NOW = new Date("2026-09-20T05:00:00Z"); // Sunday 20 September 2026 in Nairobi

// One farmer talking to Kyro. `say` returns the reply text (or null when the words were not for the toolkit, or the report object).
function farmer({ userId = "u1", store = fakeFarmStore(), memory = fakeMemory(), notifications = null, names = {}, now = NOW } = {}) {
  const sent = [];
  const push = notifications || { enqueue: async item => { sent.push(item); }, existsByKey: async key => sent.some(item => item.idempotencyKey === key.idempotencyKey) };
  const say = async text => farmWorkTurn({ text, store, tenantId: "t1", userId, now, timeZone: "Africa/Nairobi", memory, notifications: push, nameOf: async args => names[args.userId] || "A farmer" });
  return { say, store, memory, sent, userId };
}
const run = async (who, lines) => { const out = []; for (const line of lines) out.push(await who.say(line)); return out; };

// ---------- the store's SQL ----------
function recordingDb() {
  const calls = []; const rows = [];
  const db = { calls, rows, async query(sql, params) { calls.push({ sql, params }); if (/coalesce\(max/.test(sql)) return { rows: [{ n: rows.filter(row => /farm_records/.test(row.sql)).length }] }; if (/returning memory_id/.test(sql)) return { rows: [{ memory_id: params[params.length > 3 ? 2 : 2] }] }; if (/insert into/.test(sql)) rows.push({ sql, params }); return { rows: [] }; }, async transaction(work) { return work(db); } };
  return db;
}

test("the store scopes every private read and write to the person and keeps the market board the only shared collection", async () => {
  const db = recordingDb(); const store = new FarmRecordRepository(db);
  const record = await store.add({ tenantId: "t1", userId: "u1", collection: "field", data: { name: "North Plot" } });
  assert.equal(record.number, 1); assert.equal(record.data.name, "North Plot");
  assert.ok(db.calls.some(call => /pg_advisory_xact_lock/.test(call.sql)), "concurrent record numbering must be serialized per tenant+collection+owner with an advisory lock");
  await store.list({ tenantId: "t1", userId: "u1", collection: "field" });
  await store.listAll({ tenantId: "t1", userId: "u1" });
  await store.update({ tenantId: "t1", userId: "u1", record });
  await store.remove({ tenantId: "t1", userId: "u1", memoryId: record.memoryId });
  await store.getSession({ tenantId: "t1", userId: "u1" });
  for (const call of db.calls.filter(item => !/coalesce\(max/.test(item.sql) && !/insert into/.test(item.sql) && !/pg_advisory_xact_lock/.test(item.sql))) assert.match(call.sql, /principal_id=\$2/, call.sql);
  const before = db.calls.length;
  assert.deepEqual(await store.listPublic({ tenantId: "t1", collection: "field" }), []); // a private collection is never listed publicly
  assert.equal(db.calls.length, before, "no query is even issued for a private collection");
  await store.listPublic({ tenantId: "t1", collection: "listing" });
  assert.doesNotMatch(db.calls.at(-1).sql, /principal_id=/);
  for (const call of db.calls) assert.doesNotMatch(call.sql, /\$\d::text is null/);
});

// A fake db whose advisory lock genuinely serializes concurrent transactions (a held lock only releases when its
// OWN transaction's work finishes, matching real Postgres blocking behavior), and whose nexus_memory_items table
// is a real in-memory array evaluated against nextNumber()'s actual WHERE clause -- not just a canned response
// queue -- so this proves the real repository method, not a mock of it, closes the numbering race.
function lockingFarmDb() {
  const rows = []; const locks = new Map();
  const db = { rows,
    async transaction(fn) {
      let release = null; const trx = Object.create(db);
      trx.query = async (sql, params) => {
        if (/pg_advisory_xact_lock/.test(sql)) {
          const key = params[0]; const ahead = locks.get(key) || Promise.resolve();
          let myRelease; const held = new Promise(resolve => { myRelease = resolve; });
          locks.set(key, ahead.then(() => held)); await ahead; release = myRelease; return { rows: [] };
        }
        return db.query(sql, params);
      };
      try { return await fn(trx); } finally { if (release) release(); }
    },
    async query(sql, params) {
      if (/coalesce\(max/.test(sql)) {
        const [tenantId, userId, collection] = params;
        const n = Math.max(0, ...rows.filter(row => row.tenant_id === tenantId && row.principal_id === userId && row.content.collection === collection).map(row => row.content.number));
        return { rows: [{ n }] };
      }
      if (/select count\(\*\)::int as n from nexus_memory_items/.test(sql)) {
        const [tenantId, userId, collection] = params;
        const n = rows.filter(row => row.tenant_id === tenantId && row.principal_id === userId && row.content.collection === collection && row.content.data?.status === "active").length;
        return { rows: [{ n }] };
      }
      if (/insert into nexus_memory_items/.test(sql)) { rows.push({ tenant_id: params[1], principal_id: params[2], content: params[3] }); return { rows: [] }; }
      throw new Error("unexpected SQL: " + sql.slice(0, 80));
    } };
  return db;
}

test("two concurrent add() calls for the same person's same collection are numbered sequentially, never both #1", async () => {
  const db = lockingFarmDb(); const store = new FarmRecordRepository(db);
  const add = () => store.add({ tenantId: "t1", userId: "u1", collection: "task", data: { title: "Weed the north plot" } });
  const [first, second] = await Promise.all([add(), add()]);
  assert.deepEqual([first.number, second.number].sort(), [1, 2], "each concurrent add must get its own number, not a duplicate");
  assert.equal(db.rows.length, 2, "both records must actually exist");
});

// Found live (farmwork follow-up audit): the board's MAX_ACTIVE_PER_PERSON cap was enforced by a plain
// check-then-act read (listPublic, then add() if under the cap), with no lock -- two concurrent "post
// listing" requests from the same person at the cap boundary could both pass the stale check and both
// insert. addUnlessPersonCapped() re-checks and inserts under the same advisory lock add() already uses
// for numbering.
test("two concurrent listing posts from the same person at the cap boundary cannot together exceed the per-person limit", async () => {
  const db = lockingFarmDb(); const store = new FarmRecordRepository(db);
  for (let i = 0; i < 2; i += 1) {
    await store.addUnlessPersonCapped({ tenantId: "t1", userId: "u1", collection: "listing", maxPerPerson: 3, data: { item: `item${i}`, status: "active" } });
  }
  const post = () => store.addUnlessPersonCapped({ tenantId: "t1", userId: "u1", collection: "listing", maxPerPerson: 3, data: { item: "race", status: "active" } });
  const [first, second] = await Promise.all([post(), post()]);
  const succeeded = [first, second].filter(result => !result.capped).length;
  assert.equal(succeeded, 1, "only one of the two concurrent posts may land once the cap is one listing away");
});

// ---------- guided conversations ----------
test("adding a field asks plain questions, saves the answers and remembers the farm's crops", async () => {
  const who = farmer();
  const [first, , , done] = await run(who, ["Add a field called North Plot, 2 acres of maize", "skip", "skip", "skip"]);
  assert.match(first, /growing there now|planted|harvest/i);
  assert.match(done ?? "", /Added North Plot/);
  assert.equal((await who.store.list({ tenantId: "t1", userId: "u1", collection: "field" })).length, 1);
  assert.match(await who.say("Show my fields"), /North Plot/);
});

// Found live: the loose field-name-match fallback did a raw substring test
// after normalization strips "plot"/"field" down to just the number, and
// "1" is a substring of "10" -- a yield expectation (or planting/scheduling/
// removal) aimed at a non-existent "Plot 1" could silently land on the
// real, different "Plot 10" instead of saying no such field exists.
test("naming a field that does not exist by a similar number never silently attaches to a real, different field", async () => {
  const who = farmer();
  await run(who, ["Add a field called Plot 10, 2 acres of maize", "skip", "skip", "skip"]);
  const reply = await who.say("expect 500 kg from Plot 1");
  assert.doesNotMatch(reply ?? "", /plot 10/i, "a request for the non-existent 'Plot 1' must never resolve to the real 'Plot 10'");
  assert.match(await who.say("How are my yields doing"), /no expected yield set/i, "Plot 10's own yield expectation must be untouched by the request for a different, non-existent field");
});

test("a guided question never traps someone: asking something else, or a whole new request, drops it and is handled normally", async () => {
  const who = farmer();
  await who.say("Add a worker called Juma"); // asks for a phone number
  assert.equal(await who.say("How do I plant maize?"), null, "a question is left to normal planning");
  assert.equal(who.store.sessions.size, 0);
  await who.say("Add a worker called Juma");
  assert.match(await who.say("Assign Juma to spray maize tomorrow"), /spray maize — Juma, due tomorrow/, "a new request is done, not answered with 'I need a number'");
  await who.say("Add a worker called Peter");
  assert.match(await who.say("banana"), /country code/); // one gentle retry
  assert.equal(await who.say("apple"), null); // a second miss lets go
  await who.say("Add a worker called Peter");
  assert.match(await who.say("cancel"), /stopped/);
  assert.equal(who.store.sessions.size, 0);
});

// ---------- workers and tasks ----------
test("jobs get people and days, appear in the list, and finish", async () => {
  const who = farmer();
  await run(who, ["Add a worker called Juma", "skip", "skip"]);
  assert.match(await who.say("Assign Juma to weed North Plot by Friday"), /Task 1: weed North Plot — Juma, due Friday/);
  assert.match(await who.say("Show Juma's tasks"), /Juma has 1 job/);
  assert.match(await who.say("Show my tasks"), /1 open job/);
  assert.match(await who.say("Mark task 1 done"), /Done: weed North Plot/);
  assert.match(await who.say("Show my tasks"), /no open jobs/i);
});

// Found live (farmwork follow-up audit, same shape as coop.js's equipment-booking clash and
// board.js's listing cap): the 300-open-job cap was a plain check-then-act -- list(), filter,
// then a SEPARATE add() -- with no lock spanning both. Two near-simultaneous "assign ... to ..."
// requests from the same person, both already at the cap, could each read the same under-cap
// count before either had written, and both insert, silently exceeding the 300-open-job limit.
test("two concurrent job assignments at the open-job cap only let one through, not both", async () => {
  const who = farmer();
  for (let i = 0; i < 299; i += 1) {
    await who.store.add({ tenantId: "t1", userId: "u1", collection: "task", data: { title: `Job ${i}`, assignee: "", status: "open", due: null, createdOn: "2026-09-20" } });
  }

  const [first, second] = await Promise.all([
    who.say("Assign Juma to weed the north plot"),
    who.say("Assign Juma to spray the maize")
  ]);
  const outcomes = [first, second];
  assert.equal(outcomes.filter(text => /^Task \d+: /.test(text)).length, 1, "exactly one request must have won the race and been recorded as a job");
  assert.equal(outcomes.filter(text => /lot of open jobs/.test(text)).length, 1, "exactly one request must have lost the race and been refused by the cap");

  const tasks = await who.store.list({ tenantId: "t1", userId: "u1", collection: "task" });
  assert.equal(tasks.filter(task => task.data.status !== "done").length, 300, "the open-job cap of 300 must never be exceeded, even under a race");
});

// ---------- stock ----------
test("stock goes in and out in ordinary words and warns when it runs low", async () => {
  const who = farmer();
  assert.match(await who.say("Add 10 bags of fertilizer to stock"), /You now have 10 bags/);
  assert.match(await who.say("Use 2 bags of fertilizer"), /8 bags left/);
  assert.match(await who.say("I used 1 bag of fertilizer on North Plot"), /7 bags left/);
  assert.match(await who.say("Take 1 bag of fertilizer out of stock"), /6 bags left/);
  assert.match(await who.say("How much fertilizer do I have"), /6 bags/);
});

// Found live: the loose name-match fallback did a raw substring test
// ("lot 1".includes/"lot 12".includes each other after normalization
// strips filler words down to just "lot 1"/"lot 12", and "1" is a
// substring of "12"), so a typo'd or non-existent stock name could
// silently resolve to a real, different item and deduct from it.
test("using stock by a lot number that does not exist never silently deducts from a similarly-numbered real lot", async () => {
  const who = farmer();
  assert.match(await who.say("Add 200 kg of maize seed lot 12 to stock"), /You now have 200 kg/);
  const reply = await who.say("I used 5 kg of maize seed lot 1");
  assert.doesNotMatch(reply ?? "", /lot 12/i, "a request for the non-existent 'lot 1' must never resolve to the real 'lot 12'");
  const stillFull = await who.say("How much maize seed lot 12 do I have");
  assert.match(stillFull, /200 kg/, "the real lot's quantity must be untouched by the request for a different, non-existent lot");
});

// Found live (drone/field-visit audit): this read the stock item's qty, checked it wasn't
// more than what's on hand, then wrote a new qty with no guard the read was still current.
// Two concurrent "used X of Y" requests against the same balance could each read the same
// starting qty, each pass the same "not more than we have" check, and each write their own
// deduction -- silently losing one instead of the safety check (stock can never go negative)
// it was supposed to trip.
test("two concurrent 'used X of Y' requests against the same stock only deduct once, not both", async () => {
  const who = farmer();
  await who.say("Add 40 kg of urea to stock");

  const [first, second] = await Promise.all([who.say("Used 30 kg of urea"), who.say("Used 30 kg of urea")]);
  const outcomes = [first, second];
  assert.equal(outcomes.filter(text => /^Used 30 kg of urea/.test(text)).length, 1, "exactly one request must have won the race and deducted stock");
  assert.equal(outcomes.filter(text => /just changed/.test(text)).length, 1, "exactly one request must have lost the race and been told to try again, not silently succeed");

  const stillHave = await who.say("How much urea do I have");
  assert.match(stillHave, /10 kg/, "stock must reflect exactly one 30 kg deduction from 40 kg, never both (which would go negative) and never neither");
});

// Found live (business/personal sibling sweep): nextDueOf() used to reimplement addMonths locally with
// a naive Date.setUTCMonth() call, unlike the shared nexus/personal/dates.js version this file already
// imports describeDay/addDays from -- setUTCMonth rolls an out-of-range day into the NEXT month instead
// of clamping to the target month's real last day. A real "vaccinated X, next due in N months/years"
// voice command could silently land a health-relevant livestock due-date on the wrong day.
test("nextDueOf clamps 'in N months/years' to the target month's real last day, instead of rolling into the next month", () => {
  assert.equal(nextDueOf("in 1 month", "2026-01-31"), "2026-02-28", "Jan 31 + 1 month must clamp to Feb 28, not roll to Mar 3");
  assert.equal(nextDueOf("in 3 months", "2026-11-30"), "2027-02-28", "a year-crossing jump must still clamp correctly");
  assert.equal(nextDueOf("in 1 year", "2028-02-29"), "2029-02-28", "a leap-day start must clamp into a non-leap target year");
  assert.equal(nextDueOf("in 2 weeks", "2026-01-31"), "2026-02-14", "week/day offsets are unaffected, unchanged behavior");
});

// ---------- animals ----------
test("animals keep a history, and a treatment is only recorded for an animal the person actually has", async () => {
  const who = farmer();
  await run(who, ["Register a cow called Daisy", "skip", "female", "skip", "skip"]);
  assert.match(await who.say("Daisy was vaccinated for foot and mouth"), /daisy vaccinated \(foot and mouth\)/i);
  assert.match(await who.say("Daisy gave 12 liters of milk"), /daisy gave 12 L/i);
  assert.equal(await who.say("I was treated for malaria"), null);
  assert.match(await who.say("What is due for my animals"), /Nothing is due|due/i);
});

// ---------- money ----------
test("money is recorded in plain words, totalled, and never guessed", async () => {
  const who = farmer();
  await run(who, ["Add a field called North Plot", "skip", "skip", "skip", "skip"]);
  assert.match(await who.say("Spent 5000 on fertilizer for North Plot"), /spent 5,000 on fertilizer/i);
  assert.match(await who.say("Sold 200 kg of maize to Otieno at 45 per kg"), /sold 200 kg of maize to Otieno for 9,000/);
  assert.match(await who.say("How much did I spend this month"), /5,000/);
  assert.match(await who.say("What is my profit this year"), /4,000/);
});

// Found live (money-math audit): a quantity given in one unit (bags,
// crates) with a price stated "per" a different unit (usually kg) was
// multiplied anyway -- "sold 5 crates of tomatoes at 200 per kg" recorded
// 1,000 (5 x 200), treating crates as if they were kg. A bag/crate isn't a
// fixed weight, so Kyro can't convert it -- selling now refuses rather than
// guessing, the same way the sibling break-even/budget/order-delivery
// money math was fixed.
test("a quantity in one unit and a price per a different unit is refused, not silently multiplied together", async () => {
  const who = farmer();
  assert.equal(await who.say("Sold 5 crates of tomatoes at 200 per kg"), null, "must not record a fabricated total from mismatched units");
  assert.equal(who.store.rows.filter(row => row.collection === "money").length, 0, "no money record must be created at all");

  assert.match(await who.say("Sold 5 crates of tomatoes for 1000, at 200 per kg"), /sold 5 crates of tomatoes for 1,000/i, "a genuinely separate, explicitly stated total is still used correctly even when the per-unit price is a different unit");
});

test("break-even and budget planning refuse to invent a revenue figure from a mismatched unit price", async () => {
  const who = farmer();
  const beResult = await who.say("break even: costs 60000, expected 800 kg, at 5000 per bag");
  assert.match(beResult, /tell me the selling price per kg/i);
  assert.doesNotMatch(beResult, /take in|a profit of|a loss of/i, "must not compute a fabricated revenue/profit/loss figure from mismatched units");

  const budgetResult = await who.say("plan a budget: seed 5000, fertilizer 8000, labour 12000, expect 800 kg at 5000 per bag");
  assert.doesNotMatch(budgetResult, /profit|loss/i, "the revenue/profit line must be omitted, not fabricated, when the price's unit doesn't match the expected yield's unit");
});

// Found live (money-arithmetic audit): unlike the sibling loan-affordability check 20 lines above it in
// budget.js (which correctly refuses to compare when currencies.size > 1), the break-even cost lookup
// summed a field's expense records across every currency regardless of match -- a farmer who recorded
// spending on the same field in more than one currency got a break-even cost off by roughly the exchange
// rate, not just a rounding error.
test("break-even refuses to add up a field's spending when it was recorded in more than one currency", async () => {
  const who = farmer();
  await run(who, ["Add a field called North Plot, 2 acres", "skip", "skip", "skip", "skip"]);
  await who.say("Spent 5000 shillings on seed for North Plot");
  await who.say("Spent 200 dollars on fertilizer for North Plot");
  const result = await who.say("break even for North Plot: expected 800 kg");
  assert.match(result, /more than one currency/i);
  assert.doesNotMatch(result, /to cover|you need to sell/i, "must not fabricate a break-even price from a currency-mixed total");
});

test("delivering an order with a mismatched-unit price honestly reports no money was recorded, instead of a fabricated total", async () => {
  const who = farmer();
  assert.match(await who.say("order from John: 3 bags of maize at 40 per kg"), /Order 1: 3 bags of maize for John at 40 per kg/);
  assert.match(await who.say("deliver order 1"), /no price was given, so I did not record any money/i);
  assert.equal(who.store.rows.filter(row => row.collection === "money").length, 0);
});

// Found live (export/invoice/farm-toolkit follow-up audit): "bought" used a
// literal-word regex ("does the sentence contain the word 'for' followed by
// a digit?") to decide whether a genuine separate total was stated -- but
// "for" is also parsePricePer's own connector word for introducing a
// per-unit price, so completely ordinary phrasing ("bought 5 bags ... for
// 3000 per bag") tripped the guard and recorded only 3,000 (the per-unit
// price) instead of the real 15,000 total. The "sold" branch a few lines up
// already handles the identical ambiguity correctly via an echo check
// (money.amount === per.amount); "bought" now matches it.
test("'bought N units for X per unit' records the real total (quantity times price), not just the per-unit price", async () => {
  const who = farmer();
  const reply = await who.say("Bought 5 bags of fertilizer for 3000 per bag");
  assert.match(reply, /bought 5 bags of fertilizer for 15,000/i, reply);
  assert.match(await who.say("How much did I spend this month"), /15,000/);
});

// This used to say that a person with no farm records got nothing for "Sold my old car for 500000" or "Bought 2 kg of sugar for 300". A shopkeeper has no farm records and still keeps books, so
// (books.js) ordinary buying and selling IS recorded for a fresh account, and the first such entry says how to take it back out. Questions and requests to pay are still never taken.
test("someone with no farm records can keep a shop's books: ordinary buying and selling is recorded, with a way back", async () => {
  const who = farmer();
  const car = await who.say("Sold my old car for 500000");
  assert.match(car, /^Recorded: sold old car for 500,000\./);
  assert.match(car, /say "undo"/, "a one-off sale that is not a trade word says how to take it out");
  assert.match(await who.say("Bought 2 kg of sugar for 300"), /^Recorded: bought 2 kg of sugar for 300/);
  assert.equal(who.store.rows.filter(row => row.collection === "money").length, 2);
  assert.match(await who.say("Sold 200 kg of maize for 9000"), /Recorded/, "a farm word is enough");
  const quiet = farmer({ userId: "u9" });
  for (const text of ["Should I buy a car?", "Pay 5000 to John", "I bought a new phone, it is great", "How much does sugar cost"]) assert.equal(await quiet.say(text), null, text);
  assert.equal(quiet.store.rows.length, 0);
});

// ---------- buyers and suppliers ----------
// Found live (capability-testing the orb): the name-extraction digit-guard
// checked the WHOLE rest of the sentence for any digit, not just the name
// itself, so a perfectly valid name silently vanished whenever a phone
// number followed it in the SAME utterance ("...called Jane Doe, contact
// +254712345678", an entirely natural way to phrase this) -- the guided flow
// asked for the name again even though it was right there.
test("a name given together with a phone number in the same sentence is still recognized, not asked for again", async () => {
  const who = farmer();
  const replies = await run(who, ["Add a buyer called Jane Doe, contact +254712345678", "skip", "skip", "skip"]);
  assert.doesNotMatch(replies[0], /What is their name/i, "the name must not be asked for again when it was already given");
  assert.match(replies[replies.length - 1], /Added Jane Doe/);
});
test("buyers keep notes, follow-ups and orders, and a delivered order records the sale", async () => {
  const who = farmer();
  await run(who, ["Add a buyer called Amina Traders", "skip", "skip", "skip"]);
  assert.match(await who.say("Add note for Amina Traders: wants 500 kg maize"), /Noted about Amina Traders/);
  assert.match(await who.say("Follow up with Amina Traders on Friday"), /Follow-up 1: Amina Traders/);
  assert.match(await who.say("Add an order from Amina Traders for 200 kg maize at 45 per kg"), /Order 1: 200 kg of maize for Amina Traders at 45 per kg \(9,000 in all\)/);
  assert.match(await who.say("Deliver order 1"), /income of 9,000 recorded/);
  assert.match(await who.say("What is my profit this year"), /9,000/);
});

// Found live (systemic ambiguous-match sweep): "done following up with X"
// bypassed findParty()'s own proper ambiguity handling with a raw first-match
// .find() -- open follow-ups for "John Otieno" and "John Kamau" both match
// the shared word "john", and the OLD code silently marked whichever
// follow-up appeared first in the array as done, with no error at all.
test("marking a follow-up done by a name shared across two different parties asks which one, instead of silently closing the wrong one", async () => {
  const who = farmer();
  await run(who, ["Add a buyer called John Otieno", "skip", "skip", "skip"]);
  await run(who, ["Add a buyer called John Kamau", "skip", "skip", "skip"]);
  await who.say("Follow up with John Otieno on Friday");
  await who.say("Follow up with John Kamau on Friday");

  const ambiguous = await who.say("Done following up with John");
  assert.match(ambiguous, /Which one: (John Otieno or John Kamau|John Kamau or John Otieno)\?/);
  const open = (await who.store.list({ tenantId: "t1", userId: who.userId, collection: "followup" })).filter(item => item.data.status === "open");
  assert.equal(open.length, 2, "neither follow-up must be closed while the name is ambiguous");

  // An unambiguous single-word match (matching just this codebase's existing
  // word-based lookup, unchanged by this fix) still works exactly as before.
  const exact = await who.say("Done following up with Otieno");
  assert.match(exact, /Done: follow-up with John Otieno/);
});

// Found live (trade/marketplace audit): FarmRecordRepository.update() was an
// unconditional overwrite with no compare-and-swap on the record's prior
// status. Two near-simultaneous "deliver order N" requests for the same
// order (a double-click, a client retry) could both read status "open"
// before either wrote back "done", so both would record the income AND
// deduct the stock -- one physical delivery double-counted as revenue and
// double-depleted stock. Fixed by claiming the order atomically (a
// compare-and-swap update requiring status still be "open") before any
// money/stock side effect runs, so only the request that wins the swap
// proceeds; the loser sees the order already done.
test("two concurrent 'deliver order' requests for the same order only record the sale once, not twice", async () => {
  const who = farmer();
  await run(who, ["Add a buyer called Amina Traders", "skip", "skip", "skip"]);
  await who.say("Add an order from Amina Traders for 200 kg maize at 45 per kg");

  const [first, second] = await Promise.all([who.say("Deliver order 1"), who.say("Deliver order 1")]);
  const outcomes = [first, second];
  assert.equal(outcomes.filter(text => /income of 9,000 recorded/.test(text)).length, 1, "exactly one request must have recorded the sale");
  assert.equal(outcomes.filter(text => /already done/.test(text)).length, 1, "exactly one request must have lost the race and seen the order already done");

  const money = await who.store.list({ tenantId: "t1", userId: "u1", collection: "money" });
  assert.equal(money.filter(record => record.data.note === "order 1").length, 1, "the income must only be recorded once, not once per racing request");
});

// Found live (follow-up audit sweep): inventory.js's addStock() had the SAME shape of race as the
// deliver-order bug above, but on the stock-quantity write itself -- a plain read-modify-write with no
// compare-and-swap. Two near-simultaneous stock-increasing purchases of the same item ("bought" records
// via money.js) could both read the same starting qty and each write their own new total, so one whole
// addition was silently lost instead of both landing. Fixed by retrying the addition against the latest
// qty whenever the compare-and-swap loses the race, rather than an unconditional overwrite.
test("two concurrent stock-increasing purchases of the same item are not silently lost to a race", async () => {
  const who = farmer();
  await who.say("Bought 10 kg of fertilizer for 1000");
  const before = await who.store.list({ tenantId: "t1", userId: "u1", collection: "stock" });
  assert.equal(before.length, 1, "the first purchase must create exactly one stock item");
  assert.equal(before[0].data.qty, 10);

  const [first, second] = await Promise.all([who.say("Bought 5 kg of fertilizer for 500"), who.say("Bought 3 kg of fertilizer for 300")]);
  assert.match(first, /added it to your stock/i);
  assert.match(second, /added it to your stock/i);

  const after = await who.store.list({ tenantId: "t1", userId: "u1", collection: "stock" });
  assert.equal(after.length, 1, "both purchases must update the SAME stock item, not create a second one");
  assert.equal(after[0].data.qty, 18, `expected both concurrent additions (5kg + 3kg) on top of the starting 10kg to be reflected, but got ${after[0].data.qty}`);
});

// Found live (business/marketplace audit): addStock() returned the same null for two different cases --
// a genuine 400-item cap, or all 5 CAS retries failing under real concurrent write contention on the same
// item -- so a caller always got told they had 400 kinds of stock, even on a near-empty inventory, when
// the real reason was a transient write conflict worth just retrying.
test("addStock reports a real CAS-retry exhaustion distinctly from the 400-item cap, so the caller isn't wrongly told their inventory is full", async () => {
  const store = fakeFarmStore();
  await store.add({ tenantId: "t1", userId: "u1", collection: "stock", data: { name: "fertilizer", category: "input", qty: 10, unit: "kg" } });
  const realUpdate = store.update.bind(store);
  let updateCalls = 0;
  store.update = async (...args) => { updateCalls += 1; return false; };
  const result = await addStock({ tenantId: "t1", userId: "u1", store }, "fertilizer", { value: 5, unit: "kg" });
  assert.equal(result, false, "exhausting every CAS retry must report false, distinct from null (the real 400-item cap)");
  assert.equal(updateCalls, 5, "must actually retry all 5 attempts before giving up");
  store.update = realUpdate;

  const who = farmer({ store: fakeFarmStore() });
  for (let i = 0; i < 400; i += 1) await who.store.add({ tenantId: "t1", userId: "u1", collection: "stock", data: { name: `item ${i}`, category: "input", qty: 1, unit: "kg" } });
  assert.match(await who.say("Add 1 kg of one more thing to my inventory"), /four hundred/i, "the real 400-item cap must still produce its own distinct message, unaffected by the fix");
});

// Found live (a further follow-up sweep): "sold <animal>" recorded income BEFORE writing the animal's
// "gone" status, with no compare-and-swap on either. Two concurrent/retried "sold cow 12 for X"
// messages for the same animal could both match the still-active animal and each call recordMoney(),
// producing two real income records for one physical sale.
test("two concurrent 'sold <animal>' requests for the same animal only record income once, not twice", async () => {
  const who = farmer();
  await who.store.add({ tenantId: "t1", userId: "u1", collection: "animal", data: { tag: "cow 12", species: "cattle", status: "active" } });

  const [first, second] = await Promise.all([who.say("Sold cow 12 for 40000"), who.say("Sold cow 12 for 40000")]);
  const outcomes = [first, second];
  assert.equal(outcomes.filter(text => /^Recorded: sold cow 12 for/.test(text)).length, 1, "exactly one request must have recorded the sale");
  assert.equal(outcomes.filter(text => /already recorded as sold/.test(text)).length, 1, "exactly one request must have lost the race");

  const money = await who.store.list({ tenantId: "t1", userId: "u1", collection: "money" });
  assert.equal(money.filter(record => record.data.note === "sold cow 12").length, 1, "the income must only be recorded once, not once per racing request");
  const animals = await who.store.list({ tenantId: "t1", userId: "u1", collection: "animal" });
  assert.equal(animals[0].data.status, "gone");
});

// Found live (same sweep): money.js's "sold" stock deduction had no CAS guard, unlike inventory.js's
// own "used X of Y" deduction. Two concurrent sales of the same stocked item could each read the same
// starting qty and each write their own deduction, silently losing one.
test("two concurrent 'sold' requests deducting the same stock item are not silently lost to a race", async () => {
  const who = farmer();
  await who.say("Bought 20 kg of fertilizer for 2000");
  const [first, second] = await Promise.all([who.say("Sold 5 kg of fertilizer for 500"), who.say("Sold 3 kg of fertilizer for 300")]);
  assert.match(first, /took .* out of your stock/);
  assert.match(second, /took .* out of your stock/);
  const stock = await who.store.list({ tenantId: "t1", userId: "u1", collection: "stock" });
  assert.equal(stock.length, 1);
  assert.equal(stock[0].data.qty, 12, `expected both concurrent deductions (5kg + 3kg) off the starting 20kg to be reflected, got ${stock[0].data.qty}`);
});

// Found live (marketplace/stock-race sibling sweep): unlike the deliver-order CLAIM above (a
// compare-and-swap on the order's own status, closing the same-order race), the stock-quantity write
// that follows a delivery had no casField guard at all. Two DIFFERENT open orders for the SAME stock
// item, delivered close together, could each read the same starting qty and each write their own
// deduction, silently losing one -- a real inventory-count corruption distinct from the already-fixed
// same-order double-delivery race.
test("two concurrent 'deliver order' requests for DIFFERENT orders sharing the same stock item are not silently lost to a race", async () => {
  const who = farmer();
  await who.say("Add 100 kg of maize to my inventory");
  await run(who, ["Add a buyer called Amina Traders", "skip", "skip", "skip"]);
  await who.say("Add an order from Amina Traders for 5 kg maize at 45 per kg");
  await run(who, ["Add a buyer called Otieno Farm", "skip", "skip", "skip"]);
  await who.say("Add an order from Otieno Farm for 3 kg maize at 45 per kg");

  const [first, second] = await Promise.all([who.say("Deliver order 1"), who.say("Deliver order 2")]);
  assert.match(first, /income of 225 recorded/);
  assert.match(second, /income of 135 recorded/);

  const stock = await who.store.list({ tenantId: "t1", userId: "u1", collection: "stock" });
  assert.equal(stock.length, 1);
  assert.equal(stock[0].data.qty, 92, `expected both concurrent deductions (5kg + 3kg) off the starting 100kg to be reflected, got ${stock[0].data.qty}`);
});

// Found live (same follow-up sweep): cancel order had no compare-and-swap at all, unlike the
// deliver-order claim above it. A "deliver order N" and "cancel order N" arriving close together could
// both pass their own status-is-still-"open" checks before either write landed: if deliver's write wins
// first (recording real income and moving real stock), cancel's later UNCONDITIONAL write -- built from
// its own stale pre-delivery snapshot -- would silently overwrite the order back to "cancelled" (and
// drop the doneOn timestamp deliver had just set), leaving a real recorded payment with an order record
// that claims it never happened.
test("cancelling an order that was just delivered by a concurrent request does not erase the real delivery", async () => {
  const who = farmer();
  await run(who, ["Add a buyer called Amina Traders", "skip", "skip", "skip"]);
  await who.say("Add an order from Amina Traders for 200 kg maize at 45 per kg");

  const [deliverResult, cancelResult] = await Promise.all([who.say("Deliver order 1"), who.say("cancel order 1")]);
  const outcomes = [deliverResult, cancelResult];
  assert.equal(outcomes.filter(text => /income of 9,000 recorded/.test(text)).length, 1, "the delivery must have gone through and recorded real income");

  const [order] = await who.store.list({ tenantId: "t1", userId: "u1", collection: "order" });
  assert.equal(order.data.status, "done", `a real recorded delivery must never be silently overwritten back to "cancelled": ${JSON.stringify(order.data)}`);

  const money = await who.store.list({ tenantId: "t1", userId: "u1", collection: "money" });
  assert.equal(money.filter(record => record.data.note === "order 1").length, 1, "the real income record must still exist, matching the order's real done status");
});

test("a note to a calendar or list is not taken for a buyer note", async () => {
  const who = farmer();
  await run(who, ["Add a buyer called Amina Traders", "skip", "skip", "skip"]);
  assert.equal(await who.say("Add a note to my calendar: dentist"), null);
});

// Found live (capability-testing the orb): once a farmer has saved even one
// buyer/supplier, "note about X: Y" used to claim EVERY such phrase, even
// when X was not actually a known party -- rejecting it outright ("I don't
// have X on your list") instead of falling through to a plain personal
// note. A genuinely unrelated note was silently discarded, never saved
// anywhere.
test("a note about a topic that is not a known party falls through instead of being wrongly rejected", async () => {
  const who = farmer();
  await run(who, ["Add a buyer called Amina Traders", "skip", "skip", "skip"]);
  assert.equal(await who.say("Note about water tank: it's leaking"), null, "must fall through, not be rejected, when the subject is not a known party");
  // A note about the real, known party is still correctly claimed and saved.
  assert.match(await who.say("Note about Amina Traders: wants 500 kg maize"), /Noted about Amina Traders/);
});

// ---------- loans and budgets ----------
test("a loan is worked out exactly and labelled as arithmetic, not a lender's terms", async () => {
  const text = await farmer().say("Calculate a loan of 100000 at 12 percent for 12 months");
  assert.match(text, /8,885 a month/); assert.match(text, /106,619 paid back/); assert.match(text, /arithmetic/);
  assert.match(await farmer().say("Calculate a loan of 100000 at 900 percent for 12 months"), /rate|percent/i);
});

// ---------- the market board ----------
test("the board lets people post and reply; only the poster's name is passed on, and only the poster can remove a listing", async () => {
  const names = { u1: "Amina", u2: "Otieno" }; const store = fakeFarmStore(); const memory = fakeMemory(); const sent = [];
  const notifications = { enqueue: async item => { sent.push(item); }, existsByKey: async ({ idempotencyKey }) => sent.some(item => item.idempotencyKey === idempotencyKey) };
  const seller = farmer({ userId: "u1", store, memory, notifications, names }); const buyer = farmer({ userId: "u2", store, memory, notifications, names });
  assert.match(await seller.say("Post for sale: 500 kg maize at 40 per kg"), /Listing 1: for sale — 500 kg of maize at 40 per kg — Amina/);
  assert.match(await buyer.say("What is for sale: maize"), /Listing 1/);
  assert.match(await buyer.say("I'm interested in listing 1"), /only gave your name/);
  assert.equal(sent.length, 1); assert.equal(sent[0].userId, "u1"); assert.match(sent[0].content.body, /Otieno is interested in your listing 1/); assert.doesNotMatch(sent[0].content.body, /\+\d{6}/);
  assert.match(await buyer.say("I'm interested in listing 1"), /already told them/);
  assert.equal(sent.length, 1, "the same interest is not sent twice in a day");
  assert.match(await buyer.say("Remove listing 1"), /isn't yours/);
  assert.match(await seller.say("Mark listing 1 sold"), /sold/);
  assert.match(await buyer.say("What is for sale: maize"), /Nothing|nothing/);
  assert.equal(await farmer().say("Post office hours"), null);
});

test("private records are never visible to another person", async () => {
  const store = fakeFarmStore(); const a = farmer({ userId: "u1", store }); const b = farmer({ userId: "u2", store });
  await run(a, ["Add a worker called Juma", "skip", "skip"]);
  await a.say("Assign Juma to weed North Plot by Friday");
  assert.match(await b.say("Show my tasks"), /no open jobs/i);
  assert.match(await b.say("Show my fields"), /no fields/i);
});

// ---------- safety guides ----------
test("emergencies get first steps at once; a guide is never handed out for an ordinary farm question", async () => {
  const swallowed = await farmer().say("What should I do if I swallowed pesticide");
  assert.match(swallowed, /emergency number|health facility/i);
  assert.match(await farmer().say("Guide on compost"), /compost/i);
  assert.equal(await farmer().say("What should I do if my maize is late"), null);
  assert.match(await farmer().say("list guides"), /guides/i);
});

test("pests are recorded but never diagnosed", async () => {
  const text = await farmer().say("I saw aphids on my tomatoes");
  assert.match(text, /I only keep a record/); assert.match(text, /agro-vet|extension/i);
  assert.equal(await farmer().say("I saw a rat in the kitchen"), null);
});

// Found live (farmwork audit): journal.js's "update problem N: ..." read the actions array once, appended
// one note, and wrote the whole array back with no guard it was still current -- exactly the array-append
// race store.js's own casArrayField exists to close (same shape already fixed for healthwork's allergy list).
// This simulates a second writer's update landing in the gap between this handler's own read and its write.
test("updating the same pest-journal entry from two concurrent messages does not silently drop one action note", async () => {
  const store = fakeFarmStore();
  const entry = await store.add({ tenantId: "t1", userId: "u1", collection: "pest", data: { kind: "pest", text: "armyworm", field: "", crop: "", day: "2026-09-20", status: "open", actions: [] } });
  const originalList = store.list.bind(store);
  store.list = async (...args) => {
    const result = await originalList(...args);
    if (args[0].collection === "pest") {
      store.list = originalList;
      await store.update({ tenantId: "t1", userId: "u1", record: { ...entry, data: { ...entry.data, actions: [{ day: "2026-09-20", text: "concurrent note" }] } }, casArrayField: "actions", casArrayLength: 0 });
    }
    return result;
  };
  const ctx = { text: "update problem 1: sprayed pesticide", store, tenantId: "t1", userId: "u1", today: "2026-09-20" };
  assert.match(await journal.handle(ctx), /record just changed/i);
  const after = (await store.list({ tenantId: "t1", userId: "u1", collection: "pest" }))[0];
  assert.equal(after.data.actions.length, 1, "the concurrent note must survive, not be silently overwritten");
  assert.equal(after.data.actions[0].text, "concurrent note");
});

// Same race, same fix, Swahili sibling handler.
test("sasisha tatizo (Swahili): a concurrent update does not silently drop one action note either", async () => {
  const store = fakeFarmStore();
  const entry = await store.add({ tenantId: "t1", userId: "u1", collection: "pest", data: { kind: "pest", text: "viwavi jeshi", field: "", crop: "", day: "2026-09-20", status: "open", actions: [] } });
  const originalList = store.list.bind(store);
  store.list = async (...args) => {
    const result = await originalList(...args);
    if (args[0].collection === "pest") {
      store.list = originalList;
      await store.update({ tenantId: "t1", userId: "u1", record: { ...entry, data: { ...entry.data, actions: [{ day: "2026-09-20", text: "concurrent note" }] } }, casArrayField: "actions", casArrayLength: 0 });
    }
    return result;
  };
  const ctx = { text: "sasisha tatizo 1: nilinyunyizia dawa", store, tenantId: "t1", userId: "u1", today: "2026-09-20" };
  assert.match(await swahiliLand.handle(ctx), /imebadilika/i);
  const after = (await store.list({ tenantId: "t1", userId: "u1", collection: "pest" }))[0];
  assert.equal(after.data.actions.length, 1, "the concurrent note must survive, not be silently overwritten");
});

// Found live (farmwork audit, asymmetric with money.js's "sold" path): the "animal-gone" confirm had no
// expectedStatus guard, unlike the sale confirmation which was already hardened for the same status field
// on the same record type. This simulates a concurrent "sold X for Y" write landing in the gap between the
// confirm handler's own read and its write.
test("confirming an animal is gone after a concurrent sale does not silently overwrite the sale detail", async () => {
  const store = fakeFarmStore();
  const animal = await store.add({ tenantId: "t1", userId: "u1", collection: "animal", data: { tag: "bella", species: "cattle", status: "active" } });
  const originalList = store.list.bind(store);
  store.list = async (...args) => {
    const result = await originalList(...args);
    if (args[0].collection === "animal") {
      store.list = originalList;
      await store.update({ tenantId: "t1", userId: "u1", record: { ...animal, data: { ...animal.data, status: "gone", goneOn: "2026-09-20", soldFor: 40000 } }, expectedStatus: "active" });
    }
    return result;
  };
  const ctx = { tenantId: "t1", userId: "u1", today: "2026-09-20", store };
  const reply = await livestockConfirms["animal-gone"](ctx, { type: "animal-gone", memoryId: animal.memoryId, tag: "bella" });
  assert.match(reply, /record just changed/i);
  const after = (await store.list({ tenantId: "t1", userId: "u1", collection: "animal" }))[0];
  assert.equal(after.data.soldFor, 40000, "the sale detail must survive, not be silently overwritten by the stale 'gone' confirm");
  assert.equal(after.data.status, "gone");
});

// Same race, same fix, Swahili sibling confirm.
test("animal-gone-sw: a concurrent sale is not silently overwritten either", async () => {
  const store = fakeFarmStore();
  const animal = await store.add({ tenantId: "t1", userId: "u1", collection: "animal", data: { tag: "bella", species: "cattle", status: "active" } });
  const originalList = store.list.bind(store);
  store.list = async (...args) => {
    const result = await originalList(...args);
    if (args[0].collection === "animal") {
      store.list = originalList;
      await store.update({ tenantId: "t1", userId: "u1", record: { ...animal, data: { ...animal.data, status: "gone", goneOn: "2026-09-20", soldFor: 40000 } }, expectedStatus: "active" });
    }
    return result;
  };
  const ctx = { tenantId: "t1", userId: "u1", today: "2026-09-20", store };
  const reply = await swahiliLand.confirms["animal-gone-sw"](ctx, { type: "animal-gone-sw", memoryId: animal.memoryId, tag: "bella" });
  assert.match(reply, /imebadilika/i);
  const after = (await store.list({ tenantId: "t1", userId: "u1", collection: "animal" }))[0];
  assert.equal(after.data.soldFor, 40000);
});

// ---------- printable reports ----------
test("reports are built only from what was recorded, in the format asked for", async () => {
  const memory = fakeMemory({ farmEntries: [{ kind: "reading", metric: "harvest", value: 650, unit: "kg", crop: "maize", place: "north plot", day: "2026-09-10" }] });
  const who = farmer({ memory, names: { u1: "Amina Wanjiru" } });
  await run(who, ["Add a field called North Plot, 2 acres", "skip", "skip", "skip", "skip"]);
  await who.say("Spent 5000 on fertilizer for North Plot"); await who.say("Sold 200 kg of maize to Otieno at 45 per kg");
  const summary = await who.say("Print my farm summary");
  assert.equal(summary.report.format, "txt"); assert.match(summary.report.content, /Prepared for: Amina Wanjiru/); assert.match(summary.report.content, /North Plot — 2 acres/); assert.match(summary.report.content, /Net:\s+4,000/);
  const harvest = await who.say("Print my harvest record as a PDF");
  assert.equal(harvest.report.format, "pdf"); assert.match(harvest.report.content, /maize\s+650 kg/);
  assert.match((await who.say("Print my expense report")).report.content, /fertilizer for North Plot/);
  assert.match((await who.say("Print a receipt for Otieno")).report.content, /200 kg of maize\s+9,000/);
  assert.match(await who.say("Print my inventory list"), /nothing recorded/i, "an empty report says so and invents nothing");
});

// Found live (business-ledger audit): a receipt() line was only kept when
// record.data.qty was truthy -- a sale recorded with no parseable quantity
// ("sold milk to Otieno for 500") has qty:null, so it was silently dropped
// from both the line items and the printed total, or the receipt was
// refused outright as "no recorded sales" if it was the buyer's only sale.
test("a receipt includes a recorded sale even when it has no parseable quantity, instead of silently dropping it", async () => {
  const who = farmer();
  await who.say("Sold milk to Otieno for 500");
  const receipt = await who.say("Print a receipt for Otieno");
  assert.notEqual(receipt, null, "a real recorded sale must never be reported as \"no recorded sales\"");
  assert.match(receipt.report.content, /milk\s+500/);
  assert.match(receipt.report.content, /TOTAL:\s+500/);

  const both = farmer();
  await both.say("Sold 200 kg of maize to Otieno at 45 per kg"); // qty'd sale: 9,000
  await both.say("Sold milk to Otieno for 500"); // no-qty sale
  const combined = await both.say("Print a receipt for Otieno");
  assert.match(combined.report.content, /200 kg of maize\s+9,000/);
  assert.match(combined.report.content, /milk\s+500/);
  assert.match(combined.report.content, /TOTAL:\s+9,500/, "the no-qty sale must be included in the printed total, not silently excluded");
});

// Found live (business-ledger audit): "Business so far" summed raw amounts
// across every currency a party was ever paid in or paid, then labeled the
// fabricated total with whichever record happened to be first in store
// order -- the same currency-combining bug already fixed in money.js's own
// report/receipt totals, just never applied to party history.
test("a party's history keeps different currencies separate instead of adding them together under one label", async () => {
  const who = farmer();
  await run(who, ["Add a buyer called Otieno", "skip", "skip", "skip"]);
  await who.say("Sold 10 kg of maize to Otieno for 500 dollars");
  await who.say("Sold 20 kg of beans to Otieno for 3000 shillings");
  const history = await who.say("Show history for Otieno");
  assert.match(history, /you earned/i);
  assert.match(history, /\$500(?:\.00)?/, "the USD total must appear on its own, not folded into a single combined number");
  assert.match(history, /3,000/, "the KES total must appear on its own, separate from the USD total");
});

test("report words are left alone when they are not about the farm", async () => {
  const empty = farmer();
  for (const text of ["Make a summary of this article", "Give me a summary of the news", "Print my resume", "Create a report about my sleep", "Print my task list"]) assert.equal(await empty.say(text), null, text);
  const keeper = farmer(); await run(keeper, ["Add a field called North Plot", "skip", "skip", "skip", "skip"]);
  assert.equal(await keeper.say("Make a summary of this article"), null);
  assert.equal(await keeper.say("Make a list of tasks for my wedding"), null);
});

// ---------- ordinary talk is not taken ----------
test("ordinary requests fall straight through to normal planning", async () => {
  const who = farmer(); await run(who, ["Add a field called North Plot", "skip", "skip", "skip", "skip"]);
  for (const text of ["Take 2 tablets of paracetamol", "Use 2 cups of sugar in the tea", "I used 3 hours on the road", "Use 10 minutes for the call", "What time is it", "Tell me a joke",
    "Remind me to call mum tomorrow", "Hello", "How do I plant maize?", "What is the weather", "Order pizza from Mario for 2", "Paid the school fees 20000", "Show me Amina's photos", "Print a copy of my passport"]) assert.equal(await who.say(text), null, text);
});

test("a failing store never breaks a conversation", async () => {
  const broken = new Proxy(fakeFarmStore(), { get(target, prop) { if (["list", "listAll", "add"].includes(prop)) return async () => { throw new Error("db down"); }; return target[prop]; } });
  assert.equal(await farmer({ store: broken }).say("Add 10 bags of fertilizer to stock"), null);
});

// ---------- the morning brief ----------
test("the brief line mentions only what is really due, and is empty when nothing is", () => {
  assert.equal(farmWorkLine([], "2026-09-20"), ""); assert.equal(farmWorkLine(undefined, "2026-09-20"), "");
  const line = farmWorkLine([
    { collection: "task", data: { title: "Spray maize", due: "2026-09-19", status: "open" } }, { collection: "task", data: { title: "Weed beans", due: "2026-09-20", status: "open" } },
    { collection: "stock", data: { name: "fertiliser", qty: 2, low: 5 } }, { collection: "followup", data: { party: "Amina", due: "2026-09-20", status: "open" } }], "2026-09-20");
  assert.match(line, /1 farm job is overdue \(Spray maize\)/); assert.match(line, /due today on the farm: Weed beans/); assert.match(line, /stock running low: fertiliser/); assert.match(line, /follow up with Amina/);
  assert.equal(farmWorkLine([{ collection: "task", data: { title: "Later", due: "2026-10-30", status: "open" } }], "2026-09-20"), "");
});

// ---------- the planner ----------
function planner({ farmWork, companion = null, documents = true }) {
  const model = { plan: async () => { throw new Error("the AI model must not be asked for a farm request"); } };
  const tools = { list: async () => (documents ? [{ tool_id: "documents.create", domain: "documents", description: "", risk_tier: "low", availability: "available" }] : []) };
  const applications = { list: () => (documents ? [{ applicationId: "documents", capabilities: [], riskTiers: ["low"] }] : []) };
  return new OpenEndedPlanner({ model, tools, applications, memory: fakeMemory(), farmWork, companion });
}
const command = text => ({ text, tenantId: "t1", actorId: "u1" });

test("the planner answers farm words itself and turns a report into a real document step", async () => {
  const store = fakeFarmStore(); const farmWork = { store, notifications: null, nameOf: async () => "Amina" };
  // (recorded today: the planner reports on this year by the real clock)
  const who = farmer({ store, now: new Date() });
  await run(who, ["Add a field called North Plot, 2 acres", "skip", "skip", "skip", "skip"]);
  await who.say("Sold 200 kg of maize for 9000");
  const answer = await planner({ farmWork }).plan({ command: command("Show my fields"), context: { timeZone: "Africa/Nairobi" } });
  assert.equal(answer.application, "conversation"); assert.deepEqual(answer.steps, []); assert.match(answer.response, /North Plot/);
  const report = await planner({ farmWork }).plan({ command: command("Print my profit statement as a PDF"), context: { timeZone: "Africa/Nairobi" } });
  assert.equal(report.application, "documents"); assert.equal(report.steps[0].toolId, "documents.create");
  assert.equal(report.steps[0].input.format, "pdf"); assert.match(report.steps[0].input.content, /PROFIT STATEMENT/);
  const noDocs = await planner({ farmWork, documents: false }).plan({ command: command("Print my profit statement"), context: { timeZone: "Africa/Nairobi" } });
  assert.equal(noDocs.application, "conversation"); assert.match(noDocs.response, /PROFIT STATEMENT/, "without a document tool the report is read out instead");
});

test("an emergency or crisis is answered by the companion before the farm toolkit is even consulted", async () => {
  let consulted = false;
  const store = new Proxy(fakeFarmStore(), { get(target, prop) { if (prop === "getSession") consulted = true; return target[prop]; } });
  const companion = { turn: async ({ command: given }) => (/help now/i.test(given.text) ? "EMERGENCY FIRST" : null) };
  const answer = await planner({ farmWork: { store }, companion }).plan({ command: command("I need help now"), context: {} });
  assert.equal(answer.response, "EMERGENCY FIRST"); assert.equal(consulted, false);
});

// The production acceptance probes (scripts/nexus-run-browser-capability-probes.js) must reach their own tools. A bare "Find ..." was once taken
// by the board and answered "Nothing for sale", which failed the deploy's evidence step for four capabilities.
test("every production acceptance probe phrase passes straight through the farm toolkit", async () => {
  const who = farmer(); await run(who, ["Add a field called North Plot", "skip", "skip", "skip", "skip"]);
  const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "..", "scripts", "nexus-run-browser-capability-probes.js"), "utf8");
  const block = /const SCENARIOS = Object\.freeze\(\{([\s\S]*?)\n\}\);/.exec(src)?.[1] || "";
  const phrases = [...block.matchAll(/:\s*"((?:[^"\\]|\\.)*)"/g)].map(match => match[1]);
  assert.ok(phrases.length >= 15, "the probe list was found");
  for (const text of [...phrases, "Find mobile clinic locations near Nairobi", "Find agriculture jobs in Nairobi", "Find pharmacy support for metformin", "Find maize marketplace listings", "Search for buyers of my house"]) assert.equal(await who.say(text), null, text);
});

// Found by the live check: "Remove the field X" and "Remove Daisy" (a name with no species word) did nothing.
test("a field or an animal can be removed in the words people use, after a yes", async () => {
  const who = farmer();
  await run(who, ["Add a field called North Plot, 2 acres", "skip", "skip", "skip", "Register a cow called Daisy", "skip", "female", "skip", "skip"]);
  assert.match(await who.say("Remove the field North Plot"), /Remove the field North Plot\?.*Say yes/);
  assert.match(await who.say("yes"), /removed North Plot/);
  assert.match(await who.say("Remove Daisy"), /Remove daisy and stop keeping its records\?/);
  assert.match(await who.say("no"), /left it as it is/);
  assert.match(await who.say("Show my animals"), /daisy/);
  assert.match(await who.say("Remove Daisy"), /Say yes/); assert.match(await who.say("yes"), /removed daisy/);
  assert.match(await who.say("Show my animals"), /no animals/i);
  assert.equal(await who.say("Remove the batteries"), null, "a name that is not one of the person's animals is not taken");
});

test("board searches still work in the words a farmer would use", async () => {
  const names = { u1: "Amina", u2: "Otieno" }; const store = fakeFarmStore();
  const seller = farmer({ userId: "u1", store, names }); const buyer = farmer({ userId: "u2", store, names });
  await seller.say("Post for sale: 500 kg maize at 40 per kg"); await buyer.say("Post wanted: 100 kg beans at 90 per kg");
  assert.match(await buyer.say("What is for sale: maize"), /Listing 1/);
  assert.match(await buyer.say("Find buyers for beans"), /Listing 2/);
  assert.match(await seller.say("Who is buying beans"), /Listing 2/);
});

// The owner's test of 4 November 2026: "Give me directions to the clinic" made "Task 1: the clinic — Me Directions" and "I don't have me in your workers yet; say add worker me". A job goes to a person by name; a sentence that begins with a pronoun is a request to Kyro.
test("'give me directions to the clinic' and the like are never a job for a worker called Me, and a real assignment still is", async () => {
  const who = farmer();
  for (const text of ["Give me directions to the clinic", "Give me directions to the nearest pharmacy", "Tell me how to get to the clinic", "Ask me something to do", "Give them directions to the market", "Assign me to weed North Plot"]) {
    const reply = await who.say(text);
    assert.ok(reply === null || !/Task \d|in your workers yet|Me Directions|add worker/i.test(JSON.stringify(reply)), `${text} -> ${JSON.stringify(reply)}`);
  }
  assert.equal((await who.store.list({ tenantId: "t1", userId: "u1", collection: "task" })).length, 0, "no job was made from any of them");
  assert.match(await who.say("Assign Juma to weed North Plot by Friday"), /Task 1: weed North Plot — Juma, due Friday/, "a person's name still gets the job");
});
