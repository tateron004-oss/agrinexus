"use strict";
// A Koach Learn course's own materials, for Kyro's classroom (owner, 3 Dec 2026: "we need videos and slides and any other supporting tool to support the learners, especially
// the really weak ones"). Kyro teaches a course lesson by lesson; with this, the lesson's own VIDEO plays in Kyro, and its SLIDES are shown one at a time while Kyro explains them.
//
// Where they come from: the course's admin page on Koach Learn (dashboard.koachlearn.com/dashboard/admin/categories/<category>/<course>), read with Kyro's admin sign-in
// (knowledge/koachlearn-sync.js, KOACHLEARN_SYNC_EMAIL / KOACHLEARN_SYNC_PASSWORD). The page's React Server Components data holds every chapter, every video (its Cloudflare
// Stream id, which plays from https://iframe.videodelivery.net/<id> without a sign-in) and every quiz with its questions, options and right answer.
//
// The FINAL quiz (the one that leads to the certificate) is read here too, and stays on the server: the page is only ever sent one question and its options at a time,
// never the answers (see knowledge/koachlearn-final-test.js).
//
// A slide is a picture of the lesson video at the second that slide is on screen: https://videodelivery.net/<id>/thumbnails/thumbnail.jpg?time=<s>s&height=<h>. About 25-40 KB
// each, so a learner on a weak connection can follow slide by slide without playing the video at all. The second each slide starts is in the course's study pack (lesson.slides),
// measured once from the course videos.
//
//   materialsFrom(html) -> { lessons: [{ chapterId, name, video }], review: { name, video } | null, finalQuiz: { name, questions: [{ q, options, answer }] } | null, checks: [...] }
//   createCourseMaterials({ sync, ttlMs, max }) -> { forCourse({ categoryId, courseId }) }   (null when Kyro is not signed in to Koach Learn, or the page cannot be read)
//   lessonMedia({ materials, index, title, slides, lowData }) -> { video, slides } | null   (what the page draws for one lesson)

const { rscPayload } = require("./koachlearn-sync.js");

const STREAM_ID = /^[a-f0-9]{32}$/;
const REVIEW_NAME = /^(?:answers explained|respuestas explicadas|réponses expliquées|شرح الإجابات|majibu yameelezwa|bayanin amsoshi|የመልሶች ማብራሪያ|àlàyé ìdáhùn|nkọwa azịza|respostas explicadas)/i;
const norm = value => String(value || "").normalize("NFC").replace(/\s+/g, " ").replace(/\s*🔊\s*$/u, "").trim().toLowerCase();

// The page's data is a list of lines "<ref>:<json>", whose values point at each other with "$<ref>" strings; the course tree is walked with those pointers followed.
function materialsFrom(html) {
  const text = rscPayload(html);
  const refs = new Map(); const roots = [];
  for (const line of text.split("\n")) {
    const hit = /^([0-9a-f]+):([[{].*)$/.exec(line);
    if (!hit) continue;
    try { const value = JSON.parse(hit[2]); refs.set(hit[1], value); roots.push(value); } catch { /* a line that is not data */ }
  }
  const follow = (value, depth = 0) => {
    if (typeof value !== "string" || depth > 30) return value;
    const ref = /^\$([0-9a-f]+)$/.exec(value);
    return ref && refs.has(ref[1]) ? follow(refs.get(ref[1]), depth + 1) : value;
  };
  const strings = value => (Array.isArray(follow(value)) ? follow(value).map(item => String(follow(item) ?? "")) : []);
  const chapters = new Map(); const videos = new Map(); const quizzes = new Map();
  const seen = new Set();
  const walk = (raw, depth = 0) => {
    const node = follow(raw);
    if (!node || typeof node !== "object" || seen.has(node) || depth > 80) return;
    seen.add(node);
    if (!Array.isArray(node)) {
      const video = node.Video && follow(node.Video);
      if (node.type === "VIDEO" && video && STREAM_ID.test(String(video.url || ""))) videos.set(node.id, { id: node.id, chapterId: node.chapterId, name: String(follow(node.name) || ""), video: String(video.url) });
      const questions = follow(node.Question);
      if (Array.isArray(questions) && (node.type === "COURSE" || node.type === "CHAPTER")) {
        quizzes.set(node.id, { id: node.id, type: node.type, chapterId: node.chapterId || null, name: String(follow(node.name) || ""),
          questions: questions.map(follow).filter(q => q && typeof q === "object").map(q => {
            const options = strings(q.options); const right = strings(q.answer);
            return { q: String(follow(q.question) || ""), options, answer: options.findIndex(option => right.includes(option)) };
          }).filter(q => q.q && q.options.length >= 2 && q.answer >= 0) });
      }
      if (Number.isInteger(node.courseId) && typeof node.uniqueId === "string" && "name" in node && !("type" in node) && !node.Video && !node.chapterId) {
        chapters.set(node.id, { id: node.id, name: String(follow(node.name) || ""), at: String(follow(node.createdAt) || "") });
      }
    }
    for (const key of Object.keys(node)) walk(node[key], depth + 1);
  };
  for (const root of roots) walk(root);
  // chapters in the order they were made (the course's own order; the "sequence" field is empty), each lesson chapter with its video
  const ordered = [...chapters.values()].sort((a, b) => a.at.localeCompare(b.at) || a.id - b.id);
  const videoOf = chapterId => [...videos.values()].find(video => video.chapterId === chapterId) || null;
  const lessons = []; let review = null;
  for (const chapter of ordered) {
    const video = videoOf(chapter.id);
    if (!video) continue;
    if (REVIEW_NAME.test(norm(chapter.name)) || REVIEW_NAME.test(norm(video.name))) { review = { name: chapter.name, video: video.video }; continue; }
    lessons.push({ chapterId: chapter.id, name: chapter.name, video: video.video });
  }
  const all = [...quizzes.values()];
  const final = all.find(quiz => quiz.type === "COURSE" && quiz.questions.length) || null;
  return Object.freeze({ lessons, review, finalQuiz: final ? { name: final.name, questions: final.questions } : null,
    checks: all.filter(quiz => quiz.type === "CHAPTER").map(quiz => ({ chapterId: quiz.chapterId, name: quiz.name, questions: quiz.questions })) });
}

function createCourseMaterials({ sync, ttlMs = 6 * 60 * 60 * 1000, max = 200, now = () => Date.now() } = {}) {
  const cache = new Map(); const pending = new Map();
  async function forCourse({ categoryId, courseId }) {
    if (!sync || !sync.configured || typeof sync.page !== "function") return null;
    if (!Number.isInteger(Number(categoryId)) || !Number.isInteger(Number(courseId))) return null;
    const key = `${Number(categoryId)}/${Number(courseId)}`;
    const hit = cache.get(key);
    if (hit && now() - hit.at < ttlMs) { cache.delete(key); cache.set(key, hit); return hit.value; }
    if (!pending.has(key)) {
      pending.set(key, sync.page(`/dashboard/admin/categories/${Number(categoryId)}/${Number(courseId)}`)
        .then(html => { const value = materialsFrom(html); if (value.lessons.length || value.finalQuiz) { cache.set(key, { at: now(), value }); if (cache.size > max) cache.delete(cache.keys().next().value); } return value; })
        .catch(() => (hit ? hit.value : null))
        .finally(() => pending.delete(key)));
    }
    return pending.get(key);
  }
  return Object.freeze({ forCourse });
}

// The lesson's video, and its slides as pictures, for the page. The lesson is found by its title (the chapter on Koach Learn is named after the lesson), else by its place.
const slideUrl = (video, second, height = 540) => `https://videodelivery.net/${video}/thumbnails/thumbnail.jpg?time=${Math.max(0, Math.round(second * 10) / 10)}s&height=${height}`;
function lessonMedia({ materials, index, title = "", slides = null }) {
  if (!materials || !Array.isArray(materials.lessons) || !materials.lessons.length) return null;
  const wanted = norm(title);
  const lesson = (wanted && materials.lessons.find(item => norm(item.name) === wanted)) || materials.lessons[index] || null;
  if (!lesson || !STREAM_ID.test(lesson.video)) return null;
  // (a slide's picture is taken a second after it starts, so it is the slide itself and not the fade into it)
  const starts = Array.isArray(slides) ? slides.map(Number).filter(second => Number.isFinite(second) && second >= 0).slice(0, 40) : [];
  return Object.freeze({
    video: Object.freeze({ id: lesson.video, embedUrl: `https://iframe.videodelivery.net/${lesson.video}`, poster: slideUrl(lesson.video, (starts[0] || 0) + 1) }),
    slides: Object.freeze(starts.map((second, n) => Object.freeze({ n: n + 1, at: second, url: slideUrl(lesson.video, second + 1) })))
  });
}

module.exports = Object.freeze({ materialsFrom, createCourseMaterials, lessonMedia, slideUrl });
