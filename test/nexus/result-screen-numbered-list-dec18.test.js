"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const Screen = require("../../public/kyro-result-screen.js");
const { koachLearnAnswer } = require("../../nexus/knowledge/koachlearn-courses.js");

// Seen on a phone (18 December 2026): "Find me a course about farming" drew a heading ending in "1." and paragraphs each ending in the next number, because the one-line answer was cut into sentences at every "1.".
// All course names below are invented.
const NAMES = {
  en: ["Soil Basics", "Saving Water", "Selling at Market"], es: ["Árboles frutales", "Ñame y yuca", "Venta en el mercado"], fr: ["Élevage de poules", "Économie d'eau", "Vente au marché"],
  ar: ["أساسيات التربة", "توفير الماء", "البيع في السوق"], sw: ["Udongo bora", "Kuokoa maji", "Kuuza sokoni"], ha: ["Ƙasar noma", "Ajiye ruwa", "Sayarwa a kasuwa"],
  am: ["የአፈር መሠረቶች", "ውሃ መቆጠብ", "በገበያ መሸጥ"], yo: ["Ìmọ̀ ilẹ̀", "Ọ̀nà fífi omi pamọ́", "Títà lọ́jà"], ig: ["Ọmụma ala", "Ịchekwa mmiri", "Ire ahịa n'ahịa"], pt: ["Árvores de fruto", "Água na horta", "Venda no mercado"]
};
const answer = (lang, count) => koachLearnAnswer({ kind: "found", replyLang: lang, courseLang: lang, terms: ["farming"], total: 9, courses: NAMES[lang].slice(0, count).map((n, i) => ({ i: i + 1, n, s: "first thing, second thing, third thing", o: {} })) }).text;
const model = response => Screen.buildModel({ ok: true, status: "completed", response }, { command: "find me a course about farming", lang: "en" });

test("in all ten languages each course is its own line and starts with its own number", () => {
  for (const lang of Object.keys(NAMES)) {
    for (const count of [1, 2, 3]) {
      const built = model(answer(lang, count));
      assert.equal(built.kind, "list", `${lang} ${count}`);
      assert.equal(built.items.length, count, `${lang} ${count}`);
      built.items.forEach((item, i) => {
        assert.ok(item.name.startsWith(`${i + 1}. ${NAMES[lang][i]}`), `${lang}: ${item.name}`);
        assert.doesNotMatch(item.name, /\s\d{1,2}\.$/, `${lang}: no number left at the end`);
      });
      assert.doesNotMatch(built.title, /\d\.$/, `${lang}: the heading does not end with "1."`);
      assert.match(built.title, /[:：፦]$/, lang);
      // the last course keeps only its own line; "I found 9 in all" and how to start are under the list
      assert.equal(built.items[count - 1].name, `${count}. ${NAMES[lang][count - 1]}: first thing${lang === "ar" ? "، " : lang === "am" ? "፣ " : ", "}second thing.`, lang);
      assert.ok(built.notes.join(" ").includes("9"), `${lang}: ${built.notes.join(" | ")}`);
    }
  }
});

test("other one-line numbered answers keep their numbers too", () => {
  const steps = model("The steps. 1. Gather your papers. 2. Fill in the form. 3. Send it.");
  assert.deepEqual(steps.items.map(item => item.name), ["1. Gather your papers.", "2. Fill in the form.", "3. Send it."]);
  assert.equal(steps.title, "The steps.");
  const left = model("You finished 2 of 5. Still to do: 2. Check the soil. 4. Water the beds. 5. Write it down.");
  assert.deepEqual(left.items.map(item => item.name), ["2. Check the soil.", "4. Water the beds.", "5. Write it down."]);
  const notes = model("Here is what I have saved about you: 1. Grows maize 2. Has two goats. I do not list health details here.");
  assert.deepEqual(notes.items.map(item => item.name), ["1. Grows maize", "2. Has two goats."]);
  assert.deepEqual(notes.notes, ["I do not list health details here."]);
  const oneLeft = model("Still to do: 4. Water the beds.");
  assert.equal(oneLeft.headline, "Still to do: 4. Water the beds.");
});

test("a sentence that only ends in a number is not a list", () => {
  for (const response of ["You are on lesson 2. The next one is about seeds.", "The answer is 12. Well done, here is the next question.", "You finished 2 of 5. That leaves 3. Keep going."]) {
    const built = model(response);
    assert.equal(built.kind, "text", response);
    assert.equal(built.items.length, 0, response);
  }
});
