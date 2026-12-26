"use strict";
// Toni's lesson lines, FILMED (owner, 24 December 2026: "i dont want still pictures at all", and the pilot has 25 learners while the live face serves 10 at once).
// Each of her recorded lines is made once into a video of her saying it (the same talking-photo service as her live face, Simli) and kept; then any number of learners watch that file.
// A video takes 8 to 40 seconds to make, so nobody waits for one: until it is ready the answer is "not yet" and the lesson screen uses her live face or her voice.
// Only the lesson's own lines are filmed, never a learner's question or an answer to one. The service's key stays here.
//   SIMLI_API_KEY (or KOACHLEARN_TEACHER_FACE_KEY), KOACHLEARN_TEACHER_FACE_ID, KOACHLEARN_FILM_MONTHLY_USD, TONI_FILM_DIR, TONI_FILM_MAX_MB
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");

const ENDPOINT = "https://api.simli.ai/static/audio";
const FACE_ID = "d32e2000-cc19-47f2-a78b-83d126e39c82"; // Toni
const USD_PER_FILM = 0.0096; // anything up to a minute (the service's billing records, 24 December 2026)
const AT_ONCE = 3; // the service refuses when many are asked for together
const RETRY_AFTER_MS = 2 * 60000; // a line that failed is not asked for again for this long

// a whole video with a sound track (a video with no sound would leave the learner with moving lips and silence)
// Her videos get up to half the disk they are kept on (never more than 2.5 GB), so a small disk is not filled and a bigger one is used without a setting.
// (one course filmed in all ten languages is about 1.6 GB; a video dropped for room has to be paid for again: owner, 25 December 2026)
function roomFor(folder, statfs = fs.statfsSync) {
  let at = folder;
  while (!fs.existsSync(at) && path.dirname(at) !== at) at = path.dirname(at);
  try { const disk = statfs(at); return Math.min(2500, Math.max(100, Math.floor((disk.blocks * disk.bsize) / 1048576 * 0.5))); } catch { return 300; }
}

const isFilm = bytes => bytes.length > 2000 && bytes.subarray(4, 8).toString("latin1") === "ftyp" && bytes.includes("soun");

function createToniFilm({ env = process.env, fetchImpl = (...args) => fetch(...args), directory = "", now = Date.now, log = () => {}, pollMs = 1500, giveUpMs = 120000 } = {}) {
  const folder = directory || env.TONI_FILM_DIR || path.join(fs.existsSync("/var/data") ? "/var/data" : os.tmpdir(), "toni-film");
  const maxBytes = Number(env.TONI_FILM_MAX_MB || roomFor(folder)) * 1024 * 1024;
  const monthlyUsd = Number(env.KOACHLEARN_FILM_MONTHLY_USD ?? 25); // (raised from 10 to film the pilot course in all ten languages, owner, 25 December 2026)
  const key = () => String(env.KOACHLEARN_TEACHER_FACE_KEY || env.SIMLI_API_KEY || "").trim();
  const faceId = () => String(env.KOACHLEARN_TEACHER_FACE_ID || FACE_ID);
  const wanted = new Map(); // id -> the sound, waiting its turn
  const busy = new Set();
  const failed = new Map();
  const spendFile = path.join(folder, "spent.json");
  let spent = null;
  let running = 0;
  let idle = [];

  const thisMonth = () => new Date(now()).toISOString().slice(0, 7);
  async function spending() {
    if (!spent) spent = await fs.promises.readFile(spendFile, "utf8").then(JSON.parse).catch(() => ({ month: thisMonth(), usd: 0 }));
    if (spent.month !== thisMonth()) spent = { month: thisMonth(), usd: 0 };
    return spent;
  }

  const idOf = audio => crypto.createHash("sha256").update(`1\n${faceId()}\n`).update(audio).digest("hex").slice(0, 32);
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

  // The videos watched longest ago are dropped when the folder is full.
  async function makeRoom() {
    const files = [];
    for (const name of (await fs.promises.readdir(folder)).filter(file => file.endsWith(".mp4"))) {
      const stat = await fs.promises.stat(path.join(folder, name)).catch(() => null);
      if (stat) files.push({ name, size: stat.size, at: stat.mtimeMs });
    }
    let total = files.reduce((sum, file) => sum + file.size, 0);
    for (const file of files.sort((a, b) => a.at - b.at)) {
      if (total <= maxBytes) break;
      await fs.promises.rm(path.join(folder, file.name), { force: true });
      total -= file.size;
    }
  }

  async function ask(audio) {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const response = await fetchImpl(ENDPOINT, {
        method: "POST", signal: AbortSignal.timeout(60000),
        headers: { "content-type": "application/json", "x-simli-api-key": key() },
        body: JSON.stringify({ faceId: faceId(), audioBase64: audio.toString("base64"), audioFormat: "mp3" }) // (no size is asked for: a smaller one cuts her face in half)
      });
      // (too busy, or a passing fault of theirs: asked again in a moment)
      if (response.status === 429 || response.status >= 500) { await wait(pollMs * (attempt + 1)); continue; }
      const made = await response.json().catch(() => ({}));
      if (!response.ok || !made.mp4_url) throw new Error(`the video service answered ${response.status}`);
      return made.mp4_url;
    }
    throw new Error("the video service is busy or failing");
  }

  async function film(id, audio) {
    const address = await ask(audio);
    const book = await spending();
    book.usd += USD_PER_FILM;
    await fs.promises.mkdir(folder, { recursive: true });
    await fs.promises.writeFile(spendFile, JSON.stringify(book)).catch(() => {});
    const until = now() + giveUpMs;
    while (now() < until) {
      const response = await fetchImpl(address, { signal: AbortSignal.timeout(30000) }).catch(() => null);
      if (response?.ok) {
        const bytes = Buffer.from(await response.arrayBuffer());
        if (!isFilm(bytes)) throw new Error("the video that came back has no picture or no sound");
        const file = path.join(folder, `${id}.mp4`);
        await fs.promises.writeFile(`${file}.part`, bytes);
        await fs.promises.rename(`${file}.part`, file);
        await makeRoom().catch(() => {});
        return;
      }
      await wait(pollMs);
    }
    throw new Error("the video was not ready in time");
  }

  function next() {
    while (running < AT_ONCE && wanted.size) {
      const [id, audio] = wanted.entries().next().value;
      wanted.delete(id);
      busy.add(id);
      running += 1;
      void (async () => {
        try {
          if ((await spending()).usd >= monthlyUsd) return;
          await film(id, audio);
        } catch (error) {
          failed.set(id, now());
          log({ event: "toni_film.failed", why: error.message });
        } finally {
          busy.delete(id);
          running -= 1;
          next();
          if (!running && !wanted.size) { const list = idle; idle = []; list.forEach(done => done()); }
        }
      })();
    }
  }

  // The video of one recorded line, or null when there is none yet (it is then ordered).
  async function of(audio) {
    const id = idOf(audio);
    const file = path.join(folder, `${id}.mp4`);
    const kept = await fs.promises.readFile(file).catch(() => null);
    if (kept) {
      const at = new Date(now());
      void fs.promises.utimes(file, at, at).catch(() => {});
      return kept;
    }
    // No new filming (owner, 25 December 2026: "I dont want to film anything anymore"): her live face says every line, in any course. Videos already made are still played.
    if (env.TONI_FILM_NEW !== "1" || env.TONI_FILM_OFF === "1" || !key() || busy.has(id) || wanted.has(id) || wanted.size >= 500) return null;
    if (now() - (failed.get(id) || -Infinity) < RETRY_AFTER_MS) return null;
    wanted.set(id, audio);
    next();
    return null;
  }

  const settled = () => (running || wanted.size ? new Promise(resolve => idle.push(resolve)) : Promise.resolve());

  return Object.freeze({ of, settled, folder });
}

module.exports = { createToniFilm, roomFor, isFilm, USD_PER_FILM };
