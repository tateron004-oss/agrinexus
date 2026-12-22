"use strict";
// A guest (nobody signed in) asking Kyro about Koach Learn BY VOICE (20 December 2026): the three questions that find the right course ("help me choose a course", then the work, whether reading is easy, whether they have
// studied this before), and the course prices said in plain words. Read-only: nothing is saved, bought or sent. The rig speaks English and Spanish.
module.exports = Object.freeze([
  { id: "kl-choose-flow", area: "courses", say: "Help me choose a course.", timeoutMs: 60000,
    expect: { screen: ["list", "text"], text: "1 of 3", notText: "I cannot find|not sure what you|could not read the Koach Learn" },
    then: [
      { say: "Farming.", timeoutMs: 60000, expect: { screen: ["list", "text"], text: "reading easy|2 of 3" } },
      { say: "Three.", timeoutMs: 60000, expect: { screen: ["list", "text"], text: "studied this before|3 of 3" } },
      { say: "One.", timeoutMs: 60000, expect: { screen: ["list", "text"], text: "Where I would start", notText: "I cannot find|could not read the Koach Learn" } },
      { say: "Stop tutoring.", timeoutMs: 40000, expect: {} }
    ] },
  { id: "kl-prices-plain", area: "courses", say: "What are the prices?", timeoutMs: 60000,
    expect: { screen: ["list", "text"], text: "Courses with Kyro", notText: "sign in|I cannot find|not sure what you" } },
  { id: "kl-choose-spanish", area: "courses", say: "Ayúdame a elegir un curso.", lang: "es", timeoutMs: 60000,
    expect: { screen: ["list", "text"], text: "1 de 3", notText: "I cannot find|not sure what you" } },
  { id: "kl-prices-spanish", area: "courses", say: "¿Cuáles son los precios?", lang: "es", timeoutMs: 60000,
    expect: { screen: ["list", "text"], text: "Cursos con Kyro", notText: "inicia sesión|I cannot find" } }
]);
