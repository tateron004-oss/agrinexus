"use strict";
// Kyro's classroom (3 Dec 2026, PR #1302): "how do I take a course?", a lesson with its own video, and the final test opened and answered, all SAID.
// Since 4 Dec 2026 the study packs carry slide times, so the lesson opens on its first slide (a picture) with Next and "Watch the video".
// The questions and their right answers come from the live course, so the checks are for the fixed lines and the shape of each turn, never for a right or wrong verdict.
// Writes: the guest's place in the course (record store). No certificate is issued (one answer is given, then the test is paused).
module.exports = Object.freeze([
  { id: "classroom-how-to-lesson-video-final-test", area: "study", writes: true, say: "How do I take a course?", timeoutMs: 60000,
    expect: { screen: "list", text: "help me study number 1[\\s\\S]*start the final test[\\s\\S]*certificate", notText: "could not read the Koach Learn" },
    then: [
      { say: "Find me a course on farming.", timeoutMs: 60000, expect: { screen: ["text", "list"], text: "help me study number 1", notText: "I cannot find|could not read the Koach Learn" } },
      { say: "Help me study number 1.", timeoutMs: 120000, expect: { screen: "text", text: "\\w{4,}", images: 1, buttons: ["Watch the video", "Next"], notText: "could not open that course|LESSON:|CHECK:" } },
      { say: "Start the final test.", timeoutMs: 120000, expect: { screen: "text", text: "The final test for[\\s\\S]*Question 1 of", notText: "could not open that course|LESSON:" } },
      { say: "Number 1.", timeoutMs: 120000, expect: { screen: "text", text: "Question 2 of|you passed|Not yet", notText: "did not hear|could not open that course" } },
      { say: "Stop tutoring.", timeoutMs: 60000, expect: { text: "The final test is paused" } }
    ] }
]);
