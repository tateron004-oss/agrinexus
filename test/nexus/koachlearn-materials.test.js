"use strict";
// Kyro's classroom: a Koach Learn course's own lesson videos, slides and final quiz, read from the course's admin page (nexus/knowledge/koachlearn-materials.js).
// Every id, video and question here is MADE UP (this repository is public); the page's shape is the one the live admin page has (checked 3 Dec 2026).
const test = require("node:test");
const assert = require("node:assert/strict");
const { materialsFrom, createCourseMaterials, lessonMedia } = require("../../nexus/knowledge/koachlearn-materials.js");
const { createKoachLearnSync } = require("../../nexus/knowledge/koachlearn-sync.js");

const VIDEO = n => String(n).repeat(32).slice(0, 32).replace(/[^a-f0-9]/g, "a");
// The page carries its data as self.__next_f.push([1,"<lines>"]): each line "<ref>:<json>", pointing at others with "$<ref>".
function pageWith(lines) {
  return `<html><body><script>self.__next_f.push([1,${JSON.stringify(lines.join("\n") + "\n")}])</script></body></html>`;
}
const chapter = (id, name, at) => ({ id, uniqueId: `u-${id}`, name, description: null, sequence: null, createdAt: `$D2026-11-12T01:03:${String(at).padStart(2, "0")}.000Z`, courseId: 9001 });
const videoModule = (id, chapterId, name, video) => ({ module: { id, uniqueId: `m-${id}`, type: "VIDEO", name, description: null, sequence: null, createdAt: "$D2026-11-12T01:04:00.000Z", chapterId,
  Chapter: chapter(chapterId, name, 0), Video: { id: id + 1, uniqueId: `v-${id}`, url: video, createdAt: "$D2026-11-12T01:04:00.000Z", moduleId: id, Quiz: [] } }, version: "ADMIN", enrolled: false });
const PAGE = pageWith([
  // the course, with its chapters (made in the course's order) and its final quiz written out in full
  `1:${JSON.stringify({ course: { id: 9001, name: "Farm records", Chapter: [chapter(11, "Start Here: Pre-Test", 1), chapter(12, "Lesson 1: Keeping a notebook", 2), chapter(13, "Lesson 2: Counting your harvest", 3),
    chapter(14, "Chapter 1 Review: Records", 4), chapter(15, "Answers Explained: Before the Final Quiz", 9)],
    Quiz: [{ id: 501, uniqueId: "q-501", sequence: null, name: "Final quiz: Farm records", description: null, type: "COURSE", createdAt: "$D2026-11-12T01:05:00.000Z", videoId: null, chapterId: null, courseId: 9001,
      Question: [{ id: 1, question: "A record is:", answer: ["Something written down"], options: ["A song", "Something written down", "A tool"] },
        { id: 2, question: "Count the harvest:", answer: "$a1", options: "$a2" }] }] } })}`,
  "a1:[\"Every week\"]",
  "a2:[\"Never\",\"Every week\",\"Once\"]",
  // the lesson videos, drawn out of order (as the live page draws them)
  `2:["$","div",null,{"children":[${JSON.stringify(videoModule(31, 13, "Lesson 2: Counting your harvest", VIDEO("b")))},${JSON.stringify(videoModule(21, 12, "Lesson 1: Keeping a notebook", VIDEO("c")))},${JSON.stringify(videoModule(41, 15, "Answers explained 🔊", VIDEO("d")))}]}]`,
  // a chapter knowledge check, its question through pointers
  "3:{\"id\":601,\"uniqueId\":\"q-601\",\"name\":\"Knowledge check 1\",\"type\":\"CHAPTER\",\"chapterId\":14,\"courseId\":9001,\"Question\":[\"$a3\"]}",
  "a3:{\"id\":7,\"question\":\"Why write it down?\",\"answer\":[\"To remember\"],\"options\":[\"To remember\",\"To forget\"]}"
]);

test("a course page gives its lessons in order, each with its video; the answers review apart; the final quiz with the right answers", () => {
  const m = materialsFrom(PAGE);
  assert.deepEqual(m.lessons.map(lesson => [lesson.name, lesson.video]), [["Lesson 1: Keeping a notebook", VIDEO("c")], ["Lesson 2: Counting your harvest", VIDEO("b")]]);
  assert.equal(m.review.video, VIDEO("d"));
  assert.equal(m.finalQuiz.name, "Final quiz: Farm records");
  assert.deepEqual(m.finalQuiz.questions, [{ q: "A record is:", options: ["A song", "Something written down", "A tool"], answer: 1 }, { q: "Count the harvest:", options: ["Never", "Every week", "Once"], answer: 1 }]);
  assert.equal(m.checks.length, 1);
  assert.deepEqual(m.checks[0].questions, [{ q: "Why write it down?", options: ["To remember", "To forget"], answer: 0 }]);
});

test("a page with no course data gives nothing to show, and nothing breaks", () => {
  const m = materialsFrom("<html>Sign in</html>");
  assert.deepEqual(m.lessons, []);
  assert.equal(m.finalQuiz, null);
  assert.equal(lessonMedia({ materials: m, index: 0 }), null);
});

test("a lesson's media: its video, and a picture of each slide a second after the slide starts (the lesson found by its title, else its place)", () => {
  const m = materialsFrom(PAGE);
  const media = lessonMedia({ materials: m, index: 0, title: "Lesson 2: Counting your harvest", slides: [0, 19, 39.5] });
  assert.equal(media.video.embedUrl, `https://iframe.videodelivery.net/${VIDEO("b")}`);
  assert.deepEqual(media.slides.map(slide => slide.url), [0, 19, 39.5].map(at => `https://videodelivery.net/${VIDEO("b")}/thumbnails/thumbnail.jpg?time=${at + 1}s&height=540`));
  assert.equal(lessonMedia({ materials: m, index: 1, title: "Not on the page" }).video.embedUrl, `https://iframe.videodelivery.net/${VIDEO("b")}`);
  // (no slide times yet: the video alone)
  assert.deepEqual(lessonMedia({ materials: m, index: 0 }).slides, []);
});

test("the materials are read with Kyro's Koach Learn sign-in, once per course while fresh; without the sign-in there are none", async () => {
  let reads = 0;
  const sync = { configured: true, page: async path => { reads += 1; assert.equal(path, "/dashboard/admin/categories/46/9001"); return PAGE; } };
  const materials = createCourseMaterials({ sync });
  const first = await materials.forCourse({ categoryId: 46, courseId: 9001 });
  const again = await materials.forCourse({ categoryId: "46", courseId: "9001" });
  assert.equal(first.lessons.length, 2);
  assert.equal(again, first);
  assert.equal(reads, 1);
  assert.equal(await createCourseMaterials({ sync: { configured: false } }).forCourse({ categoryId: 46, courseId: 9001 }), null);
  assert.equal(await materials.forCourse({ categoryId: "x", courseId: 9001 }), null);
});

test("the sign-in reads only a course's admin page, never another page", async () => {
  const sync = createKoachLearnSync({ email: "kyro@example.org", password: "made-up", fetchImpl: async () => { throw new Error("no network here"); } });
  await assert.rejects(sync.page("/dashboard/admin/students"), /koachlearn_page_not_allowed/);
  await assert.rejects(sync.page("/dashboard/admin/categories/46/9001/../../students"), /koachlearn_page_not_allowed/);
  const off = createKoachLearnSync({});
  await assert.rejects(off.page("/dashboard/admin/categories/46/9001"), /koachlearn_page_not_allowed/);
});

test("the study packs carry each lesson's slide start times (measured once from the course videos), and Kyro reads them with the lesson", () => {
  const fs = require("fs"); const os = require("os"); const path = require("path"); const { execFileSync } = require("child_process");
  const kls = require("../../nexus/knowledge/koachlearn-study.js");
  const root = path.join(__dirname, "..", "..");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kl-archive-"));
  const folder = path.join(dir, "agriculture-africa", "agri-made-up");
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, "course.json"), JSON.stringify({ id: "agri-made-up", lang: "en", category: "Agriculture", name: "Made-up course",
    chapters: [{ name: "Chapter 1", lessons: [{ title: "Lesson 1", video: "chapter-1/01.mp4", descriptionHtml: "<p>One.</p>" }, { title: "Lesson 2", video: "chapter-1/02.mp4", descriptionHtml: "<p>Two.</p>" }] }] }));
  const times = path.join(dir, "slide-times.json");
  fs.writeFileSync(times, JSON.stringify({ "agri-made-up/chapter-1/01.mp4": { t: [0, 19, 39], dur: 50 } }));
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "kl-catalog-"));
  fs.mkdirSync(path.join(out, "build"));
  fs.copyFileSync(path.join(root, "koachlearn-catalog", "build", "make-study-packs.js"), path.join(out, "build", "make-study-packs.js"));
  execFileSync(process.execPath, [path.join(out, "build", "make-study-packs.js"), dir, times], { encoding: "utf8" });
  const pack = JSON.parse(fs.readFileSync(path.join(out, "site", "packs", "en", "agri-made-up.json"), "utf8"));
  const lessons = kls.lessonsOf(pack);
  assert.deepEqual(lessons.map(lesson => lesson.slides), [[0, 19, 39], null], "a lesson whose video was not measured has none (its video still plays)");
});
