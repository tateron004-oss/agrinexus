// TONI'S LIPS, FOLLOWING HER WORDS, AT NO COST PER LEARNER (owner, 25 December 2026: "her lips are not matching up to the course material"). Her own footage taught a very small
// model which mouth shape goes with which sound (scripts/toni-mouths-learn.js). The phone listens ahead to the line, picks a mouth for every 40 milliseconds and lays it on
// her listening loop while the line is said. Nothing is sent anywhere and nothing is paid per minute.
(() => {
  "use strict";
  const RATE = 16000; // samples a second that are listened to
  const HOP = 640; // 40 ms: one mouth
  const SIZE = 1024;
  const BANDS = 16;
  const AROUND = 2; // mouths before and after that are heard with each one

  const toMel = hz => 2595 * Math.log10(1 + hz / 700);
  const fromMel = mel => 700 * (10 ** (mel / 2595) - 1);
  const EDGES = Array.from({ length: BANDS + 2 }, (_, n) => Math.round((fromMel(toMel(90) + (n * (toMel(7200) - toMel(90))) / (BANDS + 1)) * SIZE) / RATE));

  function spectrum(re, im) {
    for (let i = 1, j = 0; i < SIZE; i += 1) {
      let bit = SIZE >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
    }
    for (let len = 2; len <= SIZE; len <<= 1) {
      const angle = (-2 * Math.PI) / len, wr = Math.cos(angle), wi = Math.sin(angle);
      for (let i = 0; i < SIZE; i += len) {
        let cr = 1, ci = 0;
        for (let k = 0; k < len / 2; k += 1) {
          const a = i + k, b = a + len / 2, xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
          re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
          const next = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = next;
        }
      }
    }
  }

  // how one moment sounds: the sound around `start`, in bands from low to high, and how loud it is
  const re = new Float64Array(SIZE), im = new Float64Array(SIZE);
  function rowOf(samples, start) {
    re.fill(0); im.fill(0);
    for (let n = 0; n < SIZE; n += 1) re[n] = (samples[start + n] || 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * n) / (SIZE - 1)));
    spectrum(re, im);
    const row = new Array(BANDS + 1);
    let whole = 1e-9;
    for (let band = 0; band < BANDS; band += 1) {
      let sum = 1e-9;
      for (let bin = EDGES[band]; bin < EDGES[band + 2]; bin += 1) sum += (re[bin] ** 2 + im[bin] ** 2) * (1 - Math.abs(bin - EDGES[band + 1]) / Math.max(1, (EDGES[band + 2] - EDGES[band]) / 2));
      row[band] = Math.log(Math.max(sum, 1e-9));
      whole += sum;
    }
    row[BANDS] = Math.log(whole);
    return row;
  }

  // what a line sounds like, one row for every 40 ms, the same however loud the recording is
  function hear(samples, shift = 0) {
    const count = Math.ceil(samples.length / HOP), rows = [];
    for (let at = 0; at < count; at += 1) rows.push(rowOf(samples, at * HOP + shift - (SIZE - HOP) / 2));
    const loudest = rows.map(row => row[BANDS]).sort((a, b) => a - b)[Math.floor(rows.length * 0.95)] || 0;
    for (const row of rows) for (let n = 0; n <= BANDS; n += 1) row[n] = Math.max(-12, row[n] - loudest);
    return rows;
  }
  const heardWith = (rows, at) => {
    const out = [];
    for (let k = -AROUND; k <= AROUND; k += 1) out.push(...rows[Math.min(rows.length - 1, Math.max(0, at + k))]);
    return out;
  };

  // the shape the mouth has when this is heard
  function shapeOf(rows, at, model) {
    const input = heardWith(rows, at).map((value, n) => (value - model.mean[n]) / model.spread[n]);
    const hidden = model.w1.map((weights, h) => Math.tanh(weights.reduce((sum, w, n) => sum + w * input[n], model.b1[h])));
    return model.w2.map((weights, o) => weights.reduce((sum, w, n) => sum + w * hidden[n], model.b2[o]));
  }
  // the picture of her mouth that comes closest to it (`near`: the shapes just before, at and just after this moment)
  function closest(near, model) {
    const want = near[1].map((value, n) => (near[0][n] + 2 * value + near[2][n]) / 4 * model.lift);
    let best = 0, least = Infinity;
    model.mouths.forEach((shape, mouth) => {
      const far = shape.reduce((sum, value, n) => sum + model.weight[n] * (value - want[n]) ** 2, 0);
      if (far < least) { least = far; best = mouth; }
    });
    return best;
  }

  // the mouth number for every 40 ms of a line
  function mouthsFor(samples, model) {
    const rows = hear(samples, model.shift);
    const shapes = rows.map((_, at) => shapeOf(rows, at, model));
    return rows.map((row, at) => (row[BANDS] < -6.5 ? 0 : closest([shapes[at - 1] || shapes[at], shapes[at], shapes[at + 1] || shapes[at]], model))); // (quiet: her mouth rests)
  }

  if (typeof module !== "undefined") { module.exports = { RATE, HOP, BANDS, hear, heardWith, mouthsFor }; return; }

  // ON THE PHONE. canvas lies over the listening loop; while a line is said it shows the loop's picture of that moment with the right mouth laid on.
  window.createToniMouth = ({ canvas, loop, frame }) => {
    let model = null, patches = [];
    const lines = new Map();
    const pen = canvas.getContext("2d");
    const ready = Promise.all([
      fetch("/toni-mouths.json").then(response => (response.ok ? response.json() : null)),
      new Promise(resolve => { const picture = new Image(); picture.onload = () => resolve(picture); picture.onerror = () => resolve(null); picture.src = "/toni-mouths.jpg"; })
    ]).then(([made, picture]) => {
      if (!made || !picture) return false;
      const { w, h, across } = made.patch;
      patches = made.mouths.map((_, n) => {
        const piece = document.createElement("canvas"); piece.width = w; piece.height = h;
        const draw = piece.getContext("2d");
        draw.drawImage(picture, (n % across) * w, Math.floor(n / across) * h, w, h, 0, 0, w, h);
        // soft edges, so the mouth belongs to the face it is laid on
        draw.globalCompositeOperation = "destination-in";
        draw.translate(w / 2, h / 2); draw.scale(w / 2, h / 2);
        const fade = draw.createRadialGradient(0, 0, 0.62, 0, 0, 1);
        fade.addColorStop(0, "#000"); fade.addColorStop(1, "#0000");
        draw.fillStyle = fade; draw.fillRect(-1, -1, 2, 2);
        return piece;
      });
      canvas.width = canvas.height = made.face;
      model = made;
      return true;
    }).catch(() => false);

    function listenTo(url) {
      if (!lines.has(url)) {
        lines.set(url, ready.then(async ok => {
          if (!ok) return null;
          const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
          const sound = await new Offline(1, 1, RATE).decodeAudioData(await (await fetch(url)).arrayBuffer());
          return mouthsFor(sound.getChannelData(0), model);
        }).catch(() => null));
      }
      return lines.get(url);
    }

    // Her lips move with `player` while it says `url`. -> call what it returns when the line is over
    function speak(url, player) {
      let mouths = null, going = true, shown = false;
      void listenTo(url).then(made => { mouths = made; });
      const draw = () => {
        if (!going) return;
        requestAnimationFrame(draw);
        // (held to hear the learner: her mouth closes)
        if (shown && player.paused) { shown = false; frame.classList.remove("lips"); }
        if (!mouths || player.paused || !player.currentTime || loop.readyState < 2) return;
        const mouth = mouths[Math.min(mouths.length - 1, Math.floor(player.currentTime * (RATE / HOP)))] || 0;
        const [dx, dy] = model.head[Math.floor(loop.currentTime * (RATE / HOP)) % model.head.length] || [0, 0];
        pen.drawImage(loop, 0, 0, model.face, model.face);
        pen.drawImage(patches[mouth], model.patch.x + dx, model.patch.y + dy);
        if (!shown) { shown = true; frame.classList.add("lips"); }
      };
      requestAnimationFrame(draw);
      return () => { going = false; frame.classList.remove("lips"); };
    }
    // Her lips move with a voice that is arriving live. The sound is listened to as it plays (nothing is added to what the learner hears). -> call what it returns to stop
    function follow(stream, context) {
      let going = true, source = null, meter = null, shown = false, rest = 0, loudest = 0, last = 0;
      const rows = [], shapes = [];
      try {
        void context.resume();
        source = context.createMediaStreamSource(stream);
        meter = context.createAnalyser(); meter.fftSize = 4096; source.connect(meter);
      } catch { return () => {}; }
      const raw = new Float32Array(meter.fftSize), ratio = context.sampleRate / RATE, down = new Float32Array(SIZE);
      const draw = time => {
        if (!going) return;
        requestAnimationFrame(draw);
        if (!model || loop.readyState < 2 || time - last < (HOP / RATE) * 1000 - 4) return;
        last = time;
        meter.getFloatTimeDomainData(raw);
        // (the newest sound, at the rate the mouths were learned at)
        const start = Math.max(0, raw.length - Math.ceil(SIZE * ratio));
        for (let n = 0; n < SIZE; n += 1) {
          const from = Math.floor(start + n * ratio), to = Math.max(from + 1, Math.floor(start + (n + 1) * ratio));
          let sum = 0;
          for (let i = from; i < to; i += 1) sum += raw[i] || 0;
          down[n] = sum / (to - from);
        }
        const row = rowOf(down, 0);
        const level = row[row.length - 1];
        loudest = Math.max(level, loudest - 0.03); // (her loudest lately, so that how loud the phone is does not matter)
        rows.push(row.map(value => Math.max(-12, value - loudest)));
        if (rows.length > AROUND + 2) rows.shift();
        // (what comes next is not known yet: the newest moment stands in for it, so her lips do not run late)
        const now = shapeOf(rows, rows.length - 1, model);
        shapes.push(now); if (shapes.length > 2) shapes.shift();
        // (silence: her mouth rests, and after a moment her own listening face is shown again)
        if (level < -4 || row[row.length - 1] - loudest < -6.5) { rest += 1; if (rest > 8 && shown) { shown = false; frame.classList.remove("lips"); } if (!shown) return; }
        else rest = 0;
        const mouth = rest ? 0 : closest([shapes[0], now, now], model);
        const [dx, dy] = model.head[Math.floor(loop.currentTime * (RATE / HOP)) % model.head.length] || [0, 0];
        pen.drawImage(loop, 0, 0, model.face, model.face);
        pen.drawImage(patches[mouth], model.patch.x + dx, model.patch.y + dy);
        if (!shown) { shown = true; frame.classList.add("lips"); }
      };
      void ready.then(ok => { if (ok && going) requestAnimationFrame(draw); });
      return () => { going = false; frame.classList.remove("lips"); try { source.disconnect(); } catch { /* already gone */ } };
    }
    return Object.freeze({ speak, listenTo, follow, ready });
  };
})();
