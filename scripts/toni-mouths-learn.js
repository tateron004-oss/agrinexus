"use strict";
// Learns Toni's mouth shapes from videos of her talking, for public/toni-mouth.js. Run once, with ffmpeg installed:
//   node scripts/toni-mouths-learn.js <folder of her talking videos>
// It writes public/toni-mouths.json (a very small model, and where her head is in each picture of her listening loop) and public/toni-mouths.jpg (the mouths).
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const { RATE, HOP, hear, heardWith } = require("../public/toni-mouth.js");

const PUBLIC = path.join(__dirname, "..", "public");
const FACE = 512; // the picture size everything is measured in
const AREA = { x: 150, y: 120, w: 212, h: 240 }; // eyes to below the chin: all that is read from each picture
const EYES = { x: 196, y: 168, w: 120, h: 64 }; // what is matched to find where her head is
const PATCH = { x: 196, y: 236, w: 120, h: 92, across: 8 };
const SMALL = { w: 30, h: 23 }; // the mouth as it is compared
const SHAPES = 10, HIDDEN = 72, MOUTHS = 48, REACH = 14;

const ffmpeg = (args, input) => execFileSync("ffmpeg", ["-v", "error", ...args], { maxBuffer: 1 << 30, input });
function pictures(file) {
  const raw = ffmpeg(["-i", file, "-an", "-vf", `fps=25,scale=${FACE}:${FACE},crop=${AREA.w}:${AREA.h}:${AREA.x}:${AREA.y}`, "-pix_fmt", "rgb24", "-f", "rawvideo", "-"]);
  const size = AREA.w * AREA.h * 3, out = [];
  for (let at = 0; at + size <= raw.length; at += size) out.push(raw.subarray(at, at + size));
  return out;
}
const sound = file => { const raw = ffmpeg(["-i", file, "-vn", "-f", "s16le", "-ac", "1", "-ar", String(RATE), "-"]); return Float32Array.from({ length: raw.length >> 1 }, (_, n) => raw.readInt16LE(n * 2) / 32768); };
const grey = (picture, x, y) => { const at = ((y - AREA.y) * AREA.w + (x - AREA.x)) * 3; return picture[at] * 0.3 + picture[at + 1] * 0.59 + picture[at + 2] * 0.11; };

// how far her head is from where it was in `base`
function headOf(base, picture) {
  const score = (dx, dy) => { let sum = 0; for (let y = EYES.y; y < EYES.y + EYES.h; y += 3) for (let x = EYES.x; x < EYES.x + EYES.w; x += 3) sum += Math.abs(grey(base, x, y) - grey(picture, x + dx, y + dy)); return sum; };
  let best = [0, 0], least = Infinity;
  for (let dy = -REACH; dy <= REACH; dy += 2) for (let dx = -REACH; dx <= REACH; dx += 2) { const s = score(dx, dy); if (s < least) { least = s; best = [dx, dy]; } }
  const [cx, cy] = best;
  for (let dy = cy - 1; dy <= cy + 1; dy += 1) for (let dx = cx - 1; dx <= cx + 1; dx += 1) { const s = score(dx, dy); if (s < least) { least = s; best = [dx, dy]; } }
  return best;
}
function patchOf(picture, [dx, dy]) {
  const out = Buffer.alloc(PATCH.w * PATCH.h * 3);
  for (let row = 0; row < PATCH.h; row += 1) {
    const from = ((PATCH.y + row + dy - AREA.y) * AREA.w + (PATCH.x + dx - AREA.x)) * 3;
    picture.copy(out, row * PATCH.w * 3, from, from + PATCH.w * 3);
  }
  return out;
}
function smallOf(patch) {
  const out = new Float64Array(SMALL.w * SMALL.h), sx = PATCH.w / SMALL.w, sy = PATCH.h / SMALL.h;
  for (let y = 0; y < SMALL.h; y += 1) for (let x = 0; x < SMALL.w; x += 1) {
    let sum = 0, n = 0;
    for (let j = Math.floor(y * sy); j < Math.floor((y + 1) * sy); j += 1) for (let i = Math.floor(x * sx); i < Math.floor((x + 1) * sx); i += 1) { const at = (j * PATCH.w + i) * 3; sum += patch[at] * 0.3 + patch[at + 1] * 0.59 + patch[at + 2] * 0.11; n += 1; }
    out[y * SMALL.w + x] = sum / n / 255;
  }
  return out;
}

let seed = 7;
const random = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
const dot = (a, b) => { let sum = 0; for (let n = 0; n < a.length; n += 1) sum += a[n] * b[n]; return sum; };

// the few ways her mouth differs from its usual shape
function ways(rows, count) {
  const size = rows[0].length, mean = new Float64Array(size);
  for (const row of rows) for (let n = 0; n < size; n += 1) mean[n] += row[n] / rows.length;
  const centred = rows.map(row => row.map((value, n) => value - mean[n]));
  const found = [];
  for (let k = 0; k < count; k += 1) {
    let way = Float64Array.from({ length: size }, () => random() - 0.5);
    for (let turn = 0; turn < 30; turn += 1) {
      const next = new Float64Array(size);
      for (const row of centred) { const along = dot(row, way); for (let n = 0; n < size; n += 1) next[n] += row[n] * along; }
      for (const before of found) { const along = dot(next, before); for (let n = 0; n < size; n += 1) next[n] -= before[n] * along; }
      const length = Math.sqrt(dot(next, next));
      way = next.map(value => value / length);
    }
    found.push(way);
  }
  return centred.map(row => found.map(way => dot(row, way)));
}

// a very small network: what is heard -> the shape of the mouth
function train(inputs, targets, rounds) {
  const I = inputs[0].length, O = targets[0].length;
  const make = (rows, cols, scale) => Array.from({ length: rows }, () => Float64Array.from({ length: cols }, () => (random() - 0.5) * scale));
  const w1 = make(HIDDEN, I, 2 / Math.sqrt(I)), w2 = make(O, HIDDEN, 2 / Math.sqrt(HIDDEN)), b1 = new Float64Array(HIDDEN), b2 = new Float64Array(O);
  const all = [...w1, b1, ...w2, b2], grads = all.map(a => new Float64Array(a.length)), m = all.map(a => new Float64Array(a.length)), v = all.map(a => new Float64Array(a.length));
  const hidden = new Float64Array(HIDDEN), out = new Float64Array(O), back = new Float64Array(HIDDEN);
  const run = input => { for (let h = 0; h < HIDDEN; h += 1) hidden[h] = Math.tanh(dot(w1[h], input) + b1[h]); for (let o = 0; o < O; o += 1) out[o] = dot(w2[o], hidden) + b2[o]; return out; };
  const order = inputs.map((_, n) => n);
  let step = 0;
  for (let round = 0; round < rounds; round += 1) {
    for (let n = order.length - 1; n > 0; n -= 1) { const j = Math.floor(random() * (n + 1)); [order[n], order[j]] = [order[j], order[n]]; }
    for (let at = 0; at < order.length; at += 64) {
      const batch = order.slice(at, at + 64);
      grads.forEach(g => g.fill(0));
      for (const n of batch) {
        const input = inputs[n].map(value => (random() < 0.05 ? 0 : value));
        run(input); back.fill(0);
        for (let o = 0; o < O; o += 1) {
          const wrong = (out[o] - targets[n][o]) / batch.length;
          const g = grads[HIDDEN + 1 + o];
          for (let h = 0; h < HIDDEN; h += 1) { g[h] += wrong * hidden[h]; back[h] += wrong * w2[o][h]; }
          grads[HIDDEN + 1 + O][o] += wrong;
        }
        for (let h = 0; h < HIDDEN; h += 1) {
          const d = back[h] * (1 - hidden[h] * hidden[h]), g = grads[h];
          for (let i = 0; i < I; i += 1) g[i] += d * input[i];
          grads[HIDDEN][h] += d;
        }
      }
      step += 1;
      const rate = 0.004 * (1 - (0.8 * round) / rounds);
      all.forEach((weights, p) => {
        for (let i = 0; i < weights.length; i += 1) {
          const g = grads[p][i] + (p < HIDDEN || (p > HIDDEN && p < HIDDEN + 1 + O) ? 0.0006 * weights[i] : 0);
          m[p][i] = 0.9 * m[p][i] + 0.1 * g; v[p][i] = 0.999 * v[p][i] + 0.001 * g * g;
          weights[i] -= (rate * (m[p][i] / (1 - 0.9 ** step))) / (Math.sqrt(v[p][i] / (1 - 0.999 ** step)) + 1e-8);
        }
      });
    }
  }
  return { w1, b1, w2, b2, run };
}
const match = (a, b) => { const mean = list => list.reduce((s, x) => s + x, 0) / list.length, ma = mean(a), mb = mean(b); let top = 0, l = 0, r = 0; for (let n = 0; n < a.length; n += 1) { top += (a[n] - ma) * (b[n] - mb); l += (a[n] - ma) ** 2; r += (b[n] - mb) ** 2; } return top / Math.sqrt(l * r); };

function main(folder) {
  const loop = pictures(path.join(PUBLIC, "toni-listening.mp4"));
  const base = loop[0];
  const head = loop.map(picture => headOf(base, picture));
  const files = fs.readdirSync(folder).filter(name => name.endsWith(".mp4")).sort().map(name => path.join(folder, name));
  const clips = [];
  let count = 0;
  for (const file of files) {
    if (count >= 14000) break;
    const seen = pictures(file);
    if (seen.length > 900) continue;
    const patches = seen.map(picture => patchOf(picture, headOf(base, picture)));
    clips.push({ audio: sound(file), patches, smalls: patches.map(smallOf) });
    count += patches.length;
  }
  console.log("videos", clips.length, "pictures", count);
  const patches = clips.flatMap(clip => clip.patches);
  const shapes = ways(clips.flatMap(clip => clip.smalls), SHAPES);
  const held = clips.map((_, n) => n % 8 === 0); // (kept aside, never learned from: how well it does on lines it has not heard)
  const build = shift => {
    const inputs = [], targets = [], tests = [], answers = [];
    let at = 0;
    clips.forEach((clip, c) => {
      const rows = hear(clip.audio, shift);
      for (let n = 0; n < clip.patches.length; n += 1, at += 1) {
        if (n >= rows.length) continue;
        (held[c] ? tests : inputs).push(heardWith(rows, n));
        (held[c] ? answers : targets).push(shapes[at]);
      }
    });
    const size = inputs[0].length, mean = new Array(size).fill(0), spread = new Array(size).fill(0);
    for (const row of inputs) for (let n = 0; n < size; n += 1) mean[n] += row[n] / inputs.length;
    for (const row of inputs) for (let n = 0; n < size; n += 1) spread[n] += (row[n] - mean[n]) ** 2 / inputs.length;
    for (let n = 0; n < size; n += 1) spread[n] = Math.sqrt(spread[n]) || 1;
    const scale = row => Float64Array.from(row, (value, n) => (value - mean[n]) / spread[n]);
    return { inputs: inputs.map(scale), targets, tests: tests.map(scale), answers, mean, spread };
  };
  const score = (data, net) => { const got = data.tests.map(input => Array.from(net.run(input))); return shapes[0].map((_, k) => match(got.map(row => row[k]), data.answers.map(row => row[k]))); };
  // the best fit between sound and picture in time (her videos may run a moment ahead of or behind their sound)
  let best = null;
  for (const shift of [-1280, -640, 0, 640, 1280]) {
    const data = build(shift), net = train(data.inputs, data.targets, 8), result = score(data, net).slice(0, 5).reduce((a, b) => a + Math.max(0, b), 0);
    console.log("sound shifted", (shift / RATE) * 1000, "ms: match", result.toFixed(3));
    if (!best || result > best.result) best = { shift, result };
  }
  const data = build(best.shift), net = train(data.inputs, data.targets, 36);
  const found = score(data, net);
  console.log("match on lines never learned from (1 = exact):", found.map(x => x.toFixed(2)).join(" "));
  // only what follows the sound counts when a mouth is chosen (lighting and the like would only make her flicker)
  const weight = found.map(r => (r > 0.25 ? r * r : 0));
  // the mouths she is given: real ones, spread over the shapes she makes; the first is her mouth at rest
  const smalls = clips.flatMap(clip => clip.smalls);
  const unlike = (x, y) => x.reduce((sum, value, n) => sum + (value - y[n]) ** 2, 0);
  const nearest = (list, want) => list.reduce((pick, item, n) => (unlike(item, want) < unlike(list[pick], want) ? n : pick), 0);
  const restAt = nearest(smalls, smallOf(patchOf(base, [0, 0])));
  const weighted = shapes.map(shape => shape.map((value, k) => value * Math.sqrt(weight[k])));
  const centres = [weighted[restAt].slice()];
  while (centres.length < MOUTHS) { const far = weighted.map(shape => Math.min(...centres.map(c => unlike(shape, c)))); let pick = random() * far.reduce((x, y) => x + y, 0), n = 0; while (pick > far[n]) { pick -= far[n]; n += 1; } centres.push(weighted[n].slice()); }
  for (let turn = 0; turn < 20; turn += 1) {
    const sums = centres.map(c => c.map(() => 0)), counts = centres.map(() => 0);
    for (const shape of weighted) { const c = nearest(centres, shape); counts[c] += 1; shape.forEach((value, k) => { sums[c][k] += value; }); }
    centres.forEach((c, n) => { if (n && counts[n]) c.forEach((_, k) => { c[k] = sums[n][k] / counts[n]; }); });
  }
  // (of the pictures with that mouth, one whose face otherwise looks like the face at rest)
  const calm = shapes.map((shape, n) => [...weighted[n], ...shape.map((value, k) => (weight[k] ? 0 : (value - shapes[restAt][k]) * 0.6))]);
  const chosen = centres.map((c, n) => (n ? nearest(calm, [...c, ...shapes[0].map(() => 0)]) : restAt));
  // the picture of all the mouths
  const down = Math.ceil(MOUTHS / PATCH.across), sheet = Buffer.alloc(PATCH.w * PATCH.across * PATCH.h * down * 3);
  chosen.forEach((from, n) => { for (let row = 0; row < PATCH.h; row += 1) patches[from].copy(sheet, ((Math.floor(n / PATCH.across) * PATCH.h + row) * PATCH.w * PATCH.across + (n % PATCH.across) * PATCH.w) * 3, row * PATCH.w * 3, (row + 1) * PATCH.w * 3); });
  ffmpeg(["-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${PATCH.w * PATCH.across}x${PATCH.h * down}`, "-i", "-", "-frames:v", "1", "-q:v", "3", path.join(PUBLIC, "toni-mouths.jpg")], sheet);
  const short = value => Math.round(value * 10000) / 10000;
  fs.writeFileSync(path.join(PUBLIC, "toni-mouths.json"), JSON.stringify({
    face: FACE, patch: PATCH, head, shift: best.shift, lift: 1.25, weight: weight.map(short),
    mean: data.mean.map(short), spread: data.spread.map(short), w1: net.w1.map(row => Array.from(row, short)), b1: Array.from(net.b1, short), w2: net.w2.map(row => Array.from(row, short)), b2: Array.from(net.b2, short),
    mouths: chosen.map(from => shapes[from].map(short))
  }));
  console.log("written", fs.statSync(path.join(PUBLIC, "toni-mouths.json")).size, fs.statSync(path.join(PUBLIC, "toni-mouths.jpg")).size);
}

main(process.argv[2]);
