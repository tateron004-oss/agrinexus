"use strict";
// Skills for work BY VOICE, as a guest (21 December 2026; nexus/knowledge/career-path.js): "I lost my job and need new skills" opens the three course questions with a kind first line and ends in a skills path (with its hours)
// that says plainly it promises no job; "find work with my skills" gives places to look, never a promise; "show my skills" asks a guest to sign in. Read-only: nothing is saved, bought or sent.
const NO_JOB_PROMISE = "can(?:'|’)?t promise a job";
module.exports = Object.freeze([
  { id: "kl-career-flow", area: "career", say: "I lost my job and need new skills.", timeoutMs: 60000,
    expect: { screen: ["list", "text"], text: "1 of 3", notText: "I cannot find|not sure what you|could not read the Koach Learn" },
    then: [
      { say: "Farming.", timeoutMs: 60000, expect: { screen: ["list", "text"], text: "reading easy|2 of 3" } },
      { say: "Three.", timeoutMs: 60000, expect: { screen: ["list", "text"], text: "studied this before|3 of 3" } },
      { say: "One.", timeoutMs: 60000, expect: { screen: ["list", "text"], text: "Skills to build, in this order", notText: "I cannot find|could not read the Koach Learn" } }
    ] },
  { id: "kl-career-work-links", area: "career", say: "Find work with my skills.", timeoutMs: 60000,
    expect: { screen: ["list", "text"], text: NO_JOB_PROMISE, notText: "I cannot find|not sure what you|guarantee" } },
  { id: "kl-career-skills-guest", area: "career", say: "Show me my skills.", timeoutMs: 60000,
    expect: { screen: ["list", "text"], text: "sign in or create your free account", notText: "I cannot find|not sure what you" } },
  { id: "kl-career-spanish", area: "career", say: "Perdí mi trabajo y quiero aprender nuevas habilidades.", lang: "es", timeoutMs: 60000,
    expect: { screen: ["list", "text"], text: "1 de 3", notText: "I cannot find|not sure what you" } }
]);
