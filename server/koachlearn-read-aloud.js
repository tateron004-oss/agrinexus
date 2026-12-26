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
// Even the larger model repeated itself on 200 characters (heard on the live server, 23 December 2026), and not on single sentences.
// So it is given one sentence at a time, and each is listened back to.
const UNIT_MAX = 110;
const LISTEN_MODEL = "gpt-transcribe";
const LISTEN_USD_PER_SECOND = 0.0045 / 60; // (OpenAI's price list, 23 December 2026)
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

// A part cut at line ends and sentence ends (and at Ethiopic commas where a sentence is still long), for a voice that is given one at a time.
function unitsOf(text, max = UNIT_MAX) {
  const cut = (piece, marks) => (piece.length <= max ? [piece] : piece.split(marks));
  return String(text || "").split("\n").flatMap(line => cut(line.trim(), /(?<=[.!?؟።])\s+/)).flatMap(sentence => cut(sentence, /(?<=[፣፤])\s+/)).map(unit => unit.trim()).filter(Boolean);
}

// Words said again straight away, or far more heard than was written: what a listener hears as repeating.
function stutters(text, heard) {
  const words = value => String(value || "").replace(/\uFFFD+/g, "").toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) || [];
  const again = list => {
    let found = 0;
    for (let at = 0; at < list.length; at += 1) {
      for (let size = 1; size <= 12 && at + size * 2 <= list.length; size += 1) {
        const block = list.slice(at, at + size);
        if ((size > 1 || block[0].length >= 3) && block.every((word, i) => word === list[at + size + i]) && !block.every(word => /^\p{N}+$/u.test(word))) { found += 1; at += size - 1; break; }
      }
    }
    return found;
  };
  const size = String(text).length + 4 * (String(text).match(/\p{N}/gu) || []).length;
  // (the listener sometimes writes Amharic in another alphabet, which spells each sound with two or three characters: vowels are not counted there)
  const letters = String(heard || "").replace(/[\p{M}\uFFFD]+/gu, "");
  const length = ((letters.match(/[\u1200-\u139f]/g) || []).length * 2 > letters.length ? letters : letters.replace(/[aeiou]/gi, "")).length;
  return again(words(heard)) > again(words(text)) || length > 1.5 * size + 12;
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

// What a listener would hear in a recording, written down.
async function hearBack(pcm, { apiKey, fetchImpl = fetch }) {
  const head = Buffer.alloc(44);
  head.write("RIFF", 0); head.writeUInt32LE(36 + pcm.length, 4); head.write("WAVEfmt ", 8); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22);
  head.writeUInt32LE(RATE, 24); head.writeUInt32LE(RATE * 2, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34); head.write("data", 36); head.writeUInt32LE(pcm.length, 40);
  const form = new FormData();
  form.append("file", new Blob([head, pcm], { type: "audio/wav" }), "part.wav");
  form.append("model", LISTEN_MODEL);
  form.append("prompt", "Amharic. አማርኛ።");
  const response = await fetchImpl("https://api.openai.com/v1/audio/transcriptions", { method: "POST", headers: { Authorization: `Bearer ${apiKey}` }, body: form, signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error("The recording could not be listened to.");
  return String((await response.json()).text || "");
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
function createReadAloud({ env = process.env, fetchImpl = fetch, speak = speakWithKyro, encode = encodeMp3, hear = hearBack, directory, prices = [], now = Date.now, log = () => {} } = {}) {
  const folder = directory || env.KOACHLEARN_VOICE_DIR || (env.NEXUS_EXPORT_DIR ? path.join(path.dirname(env.NEXUS_EXPORT_DIR), "koachlearn-voice") : path.join(fs.existsSync("/var/data") ? "/var/data" : require("os").tmpdir(), "koachlearn-voice"));
  const dailyNew = Number(env.KOACHLEARN_VOICE_DAILY_NEW || 6000);
  // (the whole catalogue in ten languages is about 17 GB of her voice: at 2.5 GB recordings were thrown away and paid for again, owner, 25 December 2026)
  const maxBytes = Number(env.KOACHLEARN_VOICE_MAX_MB || 20000) * 1024 * 1024;
  const SPARE_BYTES = 1024 * 1024 * 1024; // left on the disk for everything else that is saved there
  const monthlyUsd = Number(env.KOACHLEARN_VOICE_MONTHLY_USD ?? 50); // (raised from 10 for the January pilot, then from 30 for more courses, owner, 24 and 25 December 2026)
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

  // The recordings not heard for the longest are dropped when the folder is full. The folder is counted once and then added up, so this stays quick with hundreds of
  // thousands of recordings, and the room is never more than the disk really has.
  let held = null; // bytes in the folder
  let trimming = false;
  async function recordings() {
    const files = [];
    for (const name of (await fs.promises.readdir(folder)).filter(file => file.endsWith(".mp3"))) {
      const stat = await fs.promises.stat(path.join(folder, name)).catch(() => null);
      if (stat) files.push({ name, size: stat.size, at: stat.mtimeMs });
    }
    return files;
  }
  async function room() {
    const disk = fs.promises.statfs ? await fs.promises.statfs(folder).catch(() => null) : null;
    return disk ? Math.min(maxBytes, Math.max(0, held + disk.bavail * disk.bsize - SPARE_BYTES)) : maxBytes;
  }
  async function makeRoom(added) {
    if (held === null) held = (await recordings()).reduce((sum, file) => sum + file.size, 0); // (the new one is already among them)
    else held += added;
    if (trimming) return;
    const limit = await room();
    if (held <= limit) return;
    trimming = true;
    try {
      const files = await recordings();
      let total = files.reduce((sum, file) => sum + file.size, 0);
      // (down to a little under, so it is not done again at the next recording)
      for (const file of files.sort((a, b) => a.at - b.at)) {
        if (total <= limit * 0.95) break;
        await fs.promises.rm(path.join(folder, file.name), { force: true });
        total -= file.size;
      }
      held = total;
    } finally { trimming = false; }
  }

  // One piece of speech: a second try when words went missing, it ran long or it repeated (a third only while it still runs long or repeats).
  async function take(text, instructions, { check, model, listen }) {
    let best = null;
    const rank = one => (one.pace === "runaway" ? 0 : (one.again ? 2 : 4) + (one.pace === "ok" ? 1 : 0));
    for (let attempt = 0; attempt < 3; attempt += 1) {
      if (best && best.pace === "ok" && !best.again && (best.score >= 0.9 || attempt === 2)) break;
      const spoken = await speak(text, instructions, { apiKey: env.OPENAI_API_KEY, model });
      await spend(costOf(spoken.usage, model));
      const score = check ? fidelity(text, spoken.transcript) : 1;
      const seconds = spoken.pcm.length / (RATE * 2);
      const pace = check ? paceOf(text, seconds) : "ok";
      let again = false;
      if (listen) {
        // The voice writes down what it meant to say; only listening to the sound shows a sentence said twice. If listening fails, the recording still plays.
        const heard = await hear(spoken.pcm, { apiKey: env.OPENAI_API_KEY }).catch(() => null);
        if (heard !== null) { again = stutters(text, heard); await spend(seconds * LISTEN_USD_PER_SECOND); }
      }
      log({ score, pace, again, model, usage: spoken.usage, seconds, characters: text.length });
      const one = { ...spoken, score, pace, again, seconds };
      if (!best || rank(one) > rank(best) || (rank(one) === rank(best) && (one.again ? one.seconds < best.seconds : one.score > best.score))) best = one;
    }
    return best;
  }

  async function recording(text, instructions, { check, model = MODEL }) {
    const bySentence = check && model === FULL_MODEL;
    const file = path.join(folder, `${crypto.createHash("sha256").update([RECORDING_VERSION, VOICE, model, ...(bySentence ? ["by-sentence"] : []), instructions, text].join("\n")).digest("hex").slice(0, 32)}.mp3`);
    const kept = await fs.promises.readFile(file).catch(() => null);
    // (heard again, so it is among the last to be dropped)
    if (kept) { const at = new Date(now()); void fs.promises.utimes?.(file, at, at).catch(() => {}); return { audio: kept }; }
    if (making.has(file)) return making.get(file);
    const today = new Date(now()).toISOString().slice(0, 10);
    if (today !== day) { day = today; made = 0; }
    if (env.KOACHLEARN_VOICE_OFF === "1" || !env.OPENAI_API_KEY) return { status: 503 };
    if ((await spending()).usd >= monthlyUsd) return { status: 429 };
    if (making.has(file)) return making.get(file);
    if (made >= dailyNew || making.size >= 8) return { status: 429 };
    made += 1;
    const work = (async () => {
      const pieces = bySentence ? unitsOf(text) : [text];
      const takes = [];
      for (let at = 0; at < pieces.length; at += 4) takes.push(...await Promise.all(pieces.slice(at, at + 4).map(piece => take(piece, instructions, { check, model, listen: bySentence }))));
      // A recording that says something else, or runs on and on, is not kept or played.
      const said = takes.map(one => one.transcript).join(" ");
      if (takes.some(one => one.pace === "runaway" || (takes.length > 1 && one.score < 0.5 && one.transcript.split(/\s+/).length > 3))) return { status: 502 };
      if (check && fidelity(text, said) < 0.75) return { status: 502 };
      const pause = Buffer.alloc(Math.round(RATE * 0.3) * 2); // between sentences
      const pcm = Buffer.concat(takes.flatMap((one, i) => (i ? [pause, one.pcm] : [one.pcm])));
      const audio = await encode(pcm);
      await fs.promises.mkdir(folder, { recursive: true });
      await fs.promises.writeFile(`${file}.part`, audio);
      await fs.promises.rename(`${file}.part`, file);
      await makeRoom(audio.length).catch(() => {});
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

  // One of the lesson's own lines, for Toni's lesson screen (nexus/knowledge/toni-lesson.js): the same voice, the same kept recordings and the same month's ceiling.
  async function say(lang, text) {
    const words = String(text || "").trim().slice(0, PART_MAX);
    if (!Object.hasOwn(LANGUAGES, lang) || !words) return { status: 404 };
    return recording(words, readInstructions(LANGUAGES[lang]), { check: true, model: lang === "am" ? FULL_MODEL : MODEL });
  }

  return { handle, say, folder };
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

module.exports = { costOf, paceOf, modelFor, FULL_MODEL, PART_MAX_FULL, createReadAloud, sendReadAloud, speakWithKyro, encodeMp3, readInstructions, partsOf, lessonsOf, fidelity, unitsOf, stutters, hearBack, LANGUAGES, PART_MAX };
