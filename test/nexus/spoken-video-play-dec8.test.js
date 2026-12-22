"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

// 8 December 2026 (live voice check): "Play a video about drip irrigation." opened a gallery of six videos to choose from. The voice model's own tool call words it "show me videos about drip irrigation" (a gallery on purpose),
// so the "play" was gone by the time the page saw it. The page now takes the words as heard, starts the player, and the model's gallery request for the same video is not opened over it.
const page = fs.readFileSync(path.join(__dirname, "../../public/app.js"), "utf8");
const commands = require("../../public/kyro-media-commands.js");

test("a spoken 'play a video about ...' starts the player; a request to show or find videos stays a gallery to choose from", () => {
  const source = /function kyroSpokenVideoPlay\(said\) \{[\s\S]*?\n\}/.exec(page)[0];
  const play = new Function("window", `${source}\nreturn kyroSpokenVideoPlay;`)({ KyroMediaCommands: commands });
  for (const said of ["Play a video about drip irrigation.", "play a video on how to prune tomatoes", "Please play a video about composting", "Watch a video about maize", "Can you play a video about solar pumps"]) assert.ok(play(said), said);
  for (const said of ["Show me videos about drip irrigation", "Find me videos of composting", "Open videos about maize", "Play some music", "Play a game", "Pause the video", "Play", "Show me a video about irrigation"]) assert.ok(!play(said), said);
});

test("the page takes it on the spoken route and the model's gallery request for the same video is answered as done", () => {
  assert.match(page, /if \(!options\.typed && typeof kyroSpokenVideoPlay === "function" && kyroSpokenVideoPlay\(said\)\) \{ kyroTakeOverTurn\(\); kyroVideoPlayedAt = Date\.now\(\); void kyroMediaCommand\(said\); return true; \}/);
  assert.match(page, /if \(!options\.typed && Date\.now\(\) - kyroVideoPlayedAt < 6000 && typeof kyroVisualRequestKind === "function" && kyroVisualRequestKind\(said\) === "videos"\) return true;/);
  // (inside the function both the transcript and the model's tool call go through, so the model's own words are caught whichever comes first)
  assert.ok(page.indexOf("kyroVideoPlayedAt < 6000") > page.indexOf("function kyroHandleSpokenOpenOnce(") && page.indexOf("kyroVideoPlayedAt < 6000") > page.indexOf("function kyroHandleSpokenOpenOnce("));
});

// 8 December 2026 (live voice check): "Where can I find sign language materials for my classroom in Nigeria?" was taken as "change the language to English" (the word "language", and Nigeria counted as English).
test("a sentence that has 'sign language' or only names a country is not a request to change the language; asking to change or speak one still is", () => {
  const grab = name => { const i = page.indexOf(`function ${name}(`); let depth = 0; for (let k = page.indexOf("{", i); k < page.length; k += 1) { if (page[k] === "{") depth += 1; else if (page[k] === "}") { depth -= 1; if (!depth) return page.slice(i, k + 1); } } return ""; };
  const pick = new Function(`${grab("languageFromVoiceCommand")}\n${grab("isUniversalLanguageCommand")}\nreturn isUniversalLanguageCommand;`)();
  for (const said of ["Where can I find sign language materials for my classroom in Nigeria?", "Teach me sign language", "How do I get back to Kenya from Nairobi", "Use a map of Egypt", "Tell me about body language in Brazil"]) assert.equal(pick(said), false, said);
  for (const said of ["Switch to English.", "Change the language to Kiswahili", "Speak Hausa", "Switch to Nigerian English", "Respond in Egyptian Arabic", "Use Portuguese", "Cambiar a espanol"]) assert.equal(pick(said), true, said);
});
