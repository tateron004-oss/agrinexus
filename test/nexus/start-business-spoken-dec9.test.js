"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

// 8 December 2026 (live voice check): "Start a business called Mama Grace Studio." was sometimes looked up on the web and answered with someone's guide, or reached the page without its name.
const page = fs.readFileSync(path.join(__dirname, "../../public/app.js"), "utf8");
const body = /const KYRO_CHAT_ANSWER = [^\n]*\n(?:\/\/[^\n]*\n)*const KYRO_CREATE_PAGE = [^\n]*\n(?:\/\/[^\n]*\n)*const KYRO_PAGES_QUERY = [^\n]*\nconst KYRO_START_BUSINESS = [^\n]*\nfunction kyroHearStartBusiness\(text, heardAgain\) \{[\s\S]*?\n\}\n/.exec(page)[0];

function hear(text, again = false, since = 1e9) {
  const sent = [];
  new Function("sent", "since", `
    let kyroStartBusinessSentAt = Date.now() - since, kyroStartBusinessSaid = "", kyroPageSpeaksUntil = 0;
    const kyroWithoutPoliteTail = t => String(t); const kyroTakeOverTurn = () => {};
    const handleNexusUnifiedBrainRuntimeCommand = (t, o) => { sent.push([t, o.source, o.kyroDirect]); };
    ${body}
    this.r = kyroHearStartBusiness(${JSON.stringify(text)}, ${again});
  `).call({}, sent, since);
  return sent;
}

test("'start a business called X' said aloud is sent to the page the way it is typed", () => {
  for (const text of ["Start a business called Mama Grace Studio.", "Please create a new business named Sunrise Bakery", "Set up my business called Tate Farms", "Register a nonprofit called Kind Hands", "When someone asks about parking, tell them there is free parking behind the shop.", "Create a contact form called Reach Us with the fields name, phone and message.", "Create a chat page called Ask Us.", "Show my pages.", "What are my chat answers?", "Remove the chat answer about parking.", "Turn off the Spring Sale page.", "Put a meeting with the cooperative on Monday at 10 a.m., and add vet visit to my calendar tomorrow at 10 a.m.", "Add a dentist visit to my calendar on Friday at 3 p.m.", "Switch the Feedback survey on.", "Delete the Spring Sale page.", "What did the Reach Us form get?", "What is the link to the Reach Us form?", "Create a landing page called Spring Sale with the headline Half price this week.", "Create a survey called Feedback with the questions what did you like; what could we improve."]) {
    assert.deepEqual(hear(text), [[text, "typed", true]], text);
  }
});

test("other sentences, a repeat of the same words, and a second send within seconds are left alone", () => {
  for (const text of ["Start a business.", "I want to build my business", "Tell me about starting a business called something", "Open my business pages", "What business is called Tate Farms", "Create an intake form.", "Create a flyer called Bake Sale", "Show my reminders", "Turn off the music", "What is on my calendar tomorrow?", "Show my calendar", "Add milk to my shopping list", "Delete my note about the pump", "What are my reminders?", "What did the doctor say?", "Show me pages of maize"]) assert.deepEqual(hear(text), [], text);
  assert.deepEqual(hear("Start a business called Mama Grace Studio.", true), []);
  assert.deepEqual(hear("Start a business called Mama Grace Studio.", false, 2000), []);
});

test("it is claimed after Build My Business and before the interviews, and the model's own tool call for the same words is not a second turn", () => {
  const router = page.slice(page.indexOf("function routeKyroVoiceIntakeTranscript("));
  assert.ok(router.indexOf("kyroHearBuildBusiness(trimmed, heardAgain)") < router.indexOf("kyroHearStartBusiness(trimmed, heardAgain)"));
  assert.ok(router.indexOf("kyroHearStartBusiness(trimmed, heardAgain)") < router.indexOf("isBusinessPlanRequest?.(trimmed)"));
  assert.match(page, /function kyroToolCallWithNames\(toolName, args\) \{\s*try \{\s*if \(Date\.now\(\) - kyroStartBusinessSentAt < 8000/);
});

test("'teach me letters' and its kind go to the learning tool as said, not as the model reworded them", () => {
  const words = new Function(`${/const KYRO_PRACTICE_WORDS = [^\n]*\n/.exec(page)[0]}\nreturn KYRO_PRACTICE_WORDS;`)();
  for (const text of ["Teach me letters.", "Please teach me maths", "Help me practise reading", "Give me a practice interview."]) assert.ok(words.test(text), text);
  for (const text of ["Teach me how to apply for a passport", "Teach me fractions", "Create an alphabet lesson plan"]) assert.ok(!words.test(text), text);
  assert.match(page, /if \(toolName === "nexus_workforce_learning" && typeof kyroHeard !== "undefined"/);
});
