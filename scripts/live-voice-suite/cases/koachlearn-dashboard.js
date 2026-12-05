"use strict";
// The learning dashboard by voice (4 Dec 2026, PR #1306): "show my learning dashboard", a learning group started by voice, "what are my learning groups?" and the spoken group report for its leader.
// A guest is asked to sign in first. The signed-in case needs a test account (KYRO_TEST_EMAIL) and writes: it starts one learning group named "Voice Check Class" in the test account.
module.exports = Object.freeze([
  { id: "dashboard-guest-signs-in-first", area: "study", needs: "guest", say: "Show my learning dashboard.", timeoutMs: 60000,
    expect: { screen: "text", text: "sign in or create your free account", notText: "In the last 7 days|join code is" } },
  { id: "dashboard-and-group-report", area: "study", writes: true, needs: "account", say: "Show my learning dashboard.", timeoutMs: 60000,
    expect: { screen: "text", text: "In the last 7 days you studied|You have no study time with Kyro yet", notText: "sign in or create" },
    then: [
      { say: "Create a learning group called Voice Check Class.", timeoutMs: 60000, expect: { text: "Voice Check Class is ready\\. Its join code is [A-Z0-9]{8}" } },
      { say: "What are my learning groups?", timeoutMs: 60000, expect: { text: "Voice Check Class \\([A-Z0-9]{8}, you lead it\\)" } },
      { say: "How is my group doing?", timeoutMs: 60000, expect: { text: "No one has joined Voice Check Class yet|Voice Check Class has \\d+ learners" } },
      { say: "Join group Z Z 2 3 Z Z 4 5.", timeoutMs: 60000, expect: { text: "No group has that code" } }
    ] }
]);
