"use strict";
// "Read it to me" on koachlearn.com in Kyro's own voice (owner, 23 December 2026: "we need to use kyro's voice"; never the device's computer voice).
// A lesson is recorded the first time someone asks for it, in short parts so the first one starts quickly, and the recording is kept and used again.
//   GET /api/koachlearn/read?lang=&course=&lesson=              -> { parts }
//   GET /api/koachlearn/read.mp3?lang=&course=&lesson=&part=    -> the recording of one part
//   GET /api/koachlearn/read.mp3?lang=&price=                   -> one of Koach Learn's own prices, said aloud
// Anyone can ask (the lessons are free to read), so only Koach Learn's own words are ever recorded (the published lesson, or a price from the price list),
// each one once, with a ceiling on new recordings per day and a ceiling on money per month (owner, 23 December 2026: "this cost cannot be expensive").
// When the month's money is used up, what is already recorded still plays; nothing new is recorded until the next month.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const LANGUAGES = { en: "English", es: "Spanish", fr: "French", pt: "Portuguese", ar: "Arabic", sw: "Swahili", ha: "Hausa", am: "Amharic", yo: "Yoruba", ig: "Igbo" };
const SITE = "https://koachlearn.com/courses";
const VOICE = "marin"; // the voice Kyro speaks with
const MODEL = "gpt-realtime-2.1-mini";
// Amharic is said by the larger model of the same voice. The smaller one said sentences twice, ran on for minutes or stopped part way (measured 23 December 2026).
const FULL_MODEL = "gpt-realtime-2.1";
const modelFor = text => (/[\u1200-\u139f]/.test(String(text)) ? FULL_MODEL : MODEL);
// US dollars per million: sound made, words written, words read (OpenAI's price list, 23 December 2026).
const PRICES = { [MODEL]: [20, 2.4, 0.6], [FULL_MODEL]: [64, 24, 4] };
const PART_MAX = 600; // characters: a part is ready in a few seconds
const PART_MAX_FULL = 200; // the larger model is slower, so its parts are shorter (600 characters took half a minute)
const RATE = 24000;

// ---- the words -------------------------------------------------------------------------------------------------------------------------
const lessonsOf = pack => (Array.isArray(pack?.chapters) ? pack.chapters.flatMap(chapter => chapter.lessons || []) : []);

// The lesson's title and text, cut at line ends (and at sentence ends where a line is very long) into parts of at most PART_MAX characters.
function partsOf(lesson, max = PART_MAX) {
  const lines = [lesson?.title, ...String(lesson?.text || "").split("\n")].map(line => String(line || "").replace(/^[-•]\s*/, "").trim()).filter(Boolean);
  const pieces = lines.flatMap(line => (line.length <= max ? [line] : line.split(/(?<=[.!?؟።])\s+/)));
  const parts = [];
  for (const piece of pieces) {
    const last = parts[parts.length - 1];
    if (last !== undefined && last.length + piece.length + 1 <= max) parts[parts.length - 1] = `${last}\n${piece}`;
    else parts.push(piece);
  }
  return parts;
}

// How much of the text was said, going by the voice's own transcript (0 to 1).
function fidelity(text, transcript) {
  const words = value => String(value || "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
  const said = new Map();
  for (const word of words(transcript)) said.set(word, (said.get(word) || 0) + 1);
  const wanted = words(text);
  if (!wanted.length) return 1;
  let found = 0;
  for (const word of wanted) if (said.get(word) > 0) { found += 1; said.set(word, said.get(word) - 1); }
  return found / wanted.length;
}

// What one recording cost, in US dollars, from what the voice reports using.
function costOf(usage, model = MODEL) {
  const [sound, written, read] = PRICES[model] || PRICES[FULL_MODEL];
  return ((usage?.output_token_details?.audio_tokens || 0) * sound + (usage?.output_token_details?.text_tokens || 0) * written + (usage?.input_tokens || 0) * read) / 1e6;
}

// Whether a recording's length fits its words. The voice's own transcript does not show a sentence said twice, so the clock is what tells:
// "ok", "long" (tried again), or "runaway" (never played). A figure takes longer to say than to write.
function paceOf(text, seconds) {
  const size = String(text).length + 4 * (String(text).match(/\p{N}/gu) || []).length;
  return seconds > 4 + 0.3 * size ? "runaway" : seconds > 3 + 0.2 * size ? "long" : "ok";
}

// ---- the voice -------------------------------------------------------------------------------------------------------------------------
function speakWithKyro(text, instructions, { apiKey, voice = VOICE, model = MODEL, WebSocketImpl = require("ws"), timeoutMs = 90000 } = {}) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocketImpl(`wss://api.openai.com/v1/realtime?model=${model}`, { headers: { Authorization: `Bearer ${apiKey}` } });
    const audio = [];
    let transcript = "";
    let done = false;
    const finish = (error, result) => { if (done) return; done = true; clearTimeout(timer); try { socket.close(); } catch { /* already closed */ } if (error) reject(error); else resolve(result); };
    const timer = setTimeout(() => finish(new Error("The voice did not answer in time.")), timeoutMs);
    socket.on("error", error => finish(Object.assign(new Error("The voice could not be reached."), { status: Number(/server response: (\d{3})/.exec(error?.message || "")?.[1]) || undefined })));
    socket.on("close", () => finish(new Error("The voice stopped early.")));
    socket.on("message", raw => {
      let event;
      try { event = JSON.parse(raw); } catch { return; }
      if (event.type === "session.created") {
        socket.send(JSON.stringify({ type: "session.update", session: { type: "realtime", output_modalities: ["audio"], audio: { output: { voice, format: { type: "audio/pcm", rate: RATE } } } } }));
        socket.send(JSON.stringify({ type: "response.create", response: { conversation: "none", output_modalities: ["audio"], tool_choice: "none", instructions, input: [{ type: "message", role: "user", content: [{ type: "input_text", text }] }] } }));
      }
      if (/response\.(output_)?audio\.delta$/.test(event.type)) audio.push(Buffer.from(event.delta, "base64"));
      if (/response\.(output_)?audio_transcript\.done$/.test(event.type)) transcript += `${event.transcript || ""} `;
      if (event.type === "error") finish(new Error("The voice refused the request."));
      if (event.type === "response.done") {
        if (event.response?.status !== "completed" || !audio.length) return finish(new Error("The voice did not finish."));
        return finish(null, { pcm: Buffer.concat(audio), transcript, usage: event.response.usage || {} });
      }
      return undefined;
    });
  });
}

const readInstructions = language => `You are Kyro's speaking voice, a warm and patient teacher. The next message is the exact ${language} text on the learner's screen. Read it aloud word for word in ${language}, clearly and naturally. Do not translate it. Add nothing, explain nothing.`;

const FRAME = 576;
// Changed when what is stored changes, so recordings kept from before are made again ("2": the earlier ones were silent).
const RECORDING_VERSION = "2";
async function encodeMp3(pcm) {
  const { Mp3Encoder } = await import("@breezystack/lamejs");
  const encoder = new Mp3Encoder(1, RATE, 32);
  const samples = new Int16Array(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.length - (pcm.length % 2)));
  const out = [];
  // One MP3 frame at 24 kHz holds 576 samples. Given 1152 at a time this packer wrote near silence: every recording played but could not be heard (23 Dec 2026).
  for (let at = 0; at < samples.length; at += FRAME) out.push(Buffer.from(encoder.encodeBuffer(samples.subarray(at, at + FRAME))));
  out.push(Buffer.from(encoder.flush()));
  return Buffer.concat(out);
}

// ---- recordings, kept and used again -------------------------------------------------------------------------------------------------
function createReadAloud({ env = process.env, fetchImpl = fetch, speak = speakWithKyro, encode = encodeMp3, directory, prices = [], now = Date.now, log = () => {} } = {}) {
  const folder = directory || env.KOACHLEARN_VOICE_DIR || (env.NEXUS_EXPORT_DIR ? path.join(path.dirname(env.NEXUS_EXPORT_DIR), "koachlearn-voice") : path.join(fs.existsSync("/var/data") ? "/var/data" : require("os").tmpdir(), "koachlearn-voice"));
  const dailyNew = Number(env.KOACHLEARN_VOICE_DAILY_NEW || 400);
  const maxBytes = Number(env.KOACHLEARN_VOICE_MAX_MB || 500) * 1024 * 1024;
  const monthlyUsd = Number(env.KOACHLEARN_VOICE_MONTHLY_USD ?? 10);
  // The month's spending is kept beside the recordings, so a restart does not start it again.
  const spendFile = path.join(folder, "spent.json");
  let spent = null;
  const thisMonth = () => new Date(now()).toISOString().slice(0, 7);
  async function spending() {
    if (!spent) spent = await fs.promises.readFile(spendFile, "utf8").then(JSON.parse).catch(() => ({ month: thisMonth(), usd: 0 }));
    if (spent.month !== thisMonth()) spent = { month: thisMonth(), usd: 0 };
    return spent;
  }
  async function spend(usd) {
    (await spending()).usd += usd;
    await fs.promises.mkdir(folder, { recursive: true });
    await fs.promises.writeFile(spendFile, JSON.stringify(spent)).catch(() => {});
  }
  const packs = new Map();
  const making = new Map();
  let day = "";
  let made = 0;

  async function pack(lang, course) {
    const id = `${lang}/${course}`;
    const kept = packs.get(id);
    if (kept && now() - kept.at < 10 * 60000) return kept.pack;
    const response = await fetchImpl(`${SITE}/packs/${id}.json`, { signal: AbortSignal.timeout(15000) });
    if (!response.ok) return null;
    const value = await response.json();
    packs.delete(id);
    packs.set(id, { at: now(), pack: value });
    if (packs.size > 30) packs.delete(packs.keys().next().value);
    return value;
  }

  // The oldest recordings are dropped when the folder is full.
  async function makeRoom() {
    const files = [];
    for (const name of (await fs.promises.readdir(folder)).filter(file => file.endsWith(".mp3"))) {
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

  async function recording(text, instructions, { check, model = MODEL }) {
    const file = path.join(folder, `${crypto.createHash("sha256").update([RECORDING_VERSION, VOICE, model, instructions, text].join("\n")).digest("hex").slice(0, 32)}.mp3`);
    const kept = await fs.promises.readFile(file).catch(() => null);
    if (kept) return { audio: kept };
    if (making.has(file)) return making.get(file);
    const today = new Date(now()).toISOString().slice(0, 10);
    if (today !== day) { day = today; made = 0; }
    if (env.KOACHLEARN_VOICE_OFF === "1" || !env.OPENAI_API_KEY) return { status: 503 };
    if ((await spending()).usd >= monthlyUsd) return { status: 429 };
    if (making.has(file)) return making.get(file);
    if (made >= dailyNew || making.size >= 4) return { status: 429 };
    made += 1;
    const work = (async () => {
      let best = null;
      // A second try when words went missing or it ran long (a third only while it still runs long); a recording that says something else is not kept or played.
      for (let attempt = 0; attempt < 3; attempt += 1) {
        if (best && best.pace === "ok" && (best.score >= 0.9 || attempt === 2)) break;
        const spoken = await speak(text, instructions, { apiKey: env.OPENAI_API_KEY, model });
        await spend(costOf(spoken.usage, model));
        const score = check ? fidelity(text, spoken.transcript) : 1;
        const seconds = spoken.pcm.length / (RATE * 2);
        const pace = check ? paceOf(text, seconds) : "ok";
        log({ score, pace, model, usage: spoken.usage, seconds, characters: text.length });
        const better = !best || (best.pace !== pace ? pace === "ok" || best.pace === "runaway" : score > best.score);
        if (better) best = { ...spoken, score, pace };
      }
      if (best.score < 0.75 || best.pace === "runaway") return { status: 502 };
      const audio = await encode(best.pcm);
      await fs.promises.mkdir(folder, { recursive: true });
      await fs.promises.writeFile(`${file}.part`, audio);
      await fs.promises.rename(`${file}.part`, file);
      await makeRoom().catch(() => {});
      return { audio };
    })().catch(() => ({ status: 502 })).finally(() => making.delete(file));
    making.set(file, work);
    return work;
  }

  // -> { status, json } | { status, audio }
  async function handle(pathname, query = {}) {
    const lang = String(query.lang || "");
    if (!Object.hasOwn(LANGUAGES, lang)) return { status: 400, json: { error: "Unknown language." } };
    const audioWanted = pathname.endsWith(".mp3");

    if (audioWanted && query.price !== undefined) {
      const price = String(query.price);
      if (!prices.includes(price)) return { status: 404, json: { error: "Unknown price." } };
      return recording(price, `${readInstructions(LANGUAGES[lang])} The text is a price: say the amount and the money's name, in ${LANGUAGES[lang]}.`, { check: false, model: lang === "am" ? FULL_MODEL : MODEL });
    }

    const course = String(query.course || "");
    const at = Number(query.lesson);
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(course) || course.length > 80 || !Number.isInteger(at) || at < 0) return { status: 400, json: { error: "Unknown lesson." } };
    const found = await pack(lang, course).catch(() => null);
    const lesson = lessonsOf(found)[at];
    if (!lesson) return { status: 404, json: { error: "Unknown lesson." } };
    const parts = partsOf(lesson, lang === "am" ? PART_MAX_FULL : PART_MAX);
    if (!audioWanted) return { status: 200, json: { parts: parts.length } };
    const part = Number(query.part);
    if (!Number.isInteger(part) || part < 0 || part >= parts.length) return { status: 404, json: { error: "Unknown part." } };
    const how = { check: true, model: lang === "am" ? FULL_MODEL : MODEL };
    const answer = await recording(parts[part], readInstructions(LANGUAGES[lang]), how);
    // The next part is made while this one plays, so there is no silence between them.
    if (answer.audio && part + 1 < parts.length) void Promise.resolve(recording(parts[part + 1], readInstructions(LANGUAGES[lang]), how)).catch(() => {});
    return answer;
  }

  return { handle, folder };
}

// Sends an answer of handle() to the browser. The pages are on koachlearn.com and the server on learn.koachlearn.com; phones ask for sound in byte ranges.
function sendReadAloud(req, res, result) {
  const headers = { "x-content-type-options": "nosniff", "access-control-allow-origin": "*", "cross-origin-resource-policy": "cross-origin" };
  if (!result.audio) {
    res.writeHead(result.status, { ...headers, "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
    return res.end(JSON.stringify(result.json || { error: "Reading aloud is not available right now." }));
  }
  const total = result.audio.length;
  Object.assign(headers, { "content-type": "audio/mpeg", "accept-ranges": "bytes", "cache-control": "public, max-age=3600" });
  const range = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || ""));
  if (range && (range[1] || range[2])) {
    const start = range[1] ? Number(range[1]) : Math.max(0, total - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(Number(range[2]), total - 1) : total - 1;
    if (start > end || start >= total) { res.writeHead(416, { ...headers, "content-range": `bytes */${total}` }); return res.end(); }
    res.writeHead(206, { ...headers, "content-range": `bytes ${start}-${end}/${total}`, "content-length": end - start + 1 });
    return res.end(result.audio.subarray(start, end + 1));
  }
  res.writeHead(200, { ...headers, "content-length": total });
  return res.end(result.audio);
}

module.exports = { costOf, paceOf, modelFor, FULL_MODEL, PART_MAX_FULL, createReadAloud, sendReadAloud, speakWithKyro, encodeMp3, readInstructions, partsOf, lessonsOf, fidelity, LANGUAGES, PART_MAX };
