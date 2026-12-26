// TONI'S MOVING FACE on the lesson screen (owner, 24 December 2026: "i need her face and lips to move"). A talking-photo service (Simli) is given each of her recorded lines
// and sends back picture and sound together, so her lips stay in step. Her likeness is used with her approval and she is labelled an AI teacher.
// ONE RULE ABOVE ALL: the lesson is never silent. If the face is not there, is slow, or makes no sound, her listening loop and the plain recording carry on.
// It says what is not filmed (public/toni-lesson.js): answers to questions, and a line nobody has asked for before. The service serves only so many at once, so it is let go soon.
// The learner's microphone is never sent to the face service.
(() => {
  "use strict";
  // the video library (about a third of a megabyte sent) is fetched only once a lesson starts
  const LIBRARY = "/vendor/livekit-client/livekit-client.esm.mjs";
  const SERVICE = "wss://api.simli.ai/compose/webrtc/livekit";
  const RATE = 16000; // what the face service hears
  const PIECE = 3000; // samples sent at a time
  const ARRIVE_MS = 20000;
  const START_MS = 3500; // given a line, she starts within this or the plain voice says it
  const AWAY_MS = 40000; // nothing said or done for this long: the face is let go (it is paid for by the minute, and there are only so many at once)

  window.createToniFace = ({ video, onShow }) => {
    const speaker = new Audio(); // her sound, in step with her lips
    speaker.autoplay = true;
    let state = "off"; // off | coming | here
    let never = false; // no face for the rest of this visit (not set up, at a limit, or not signed in)
    let notBefore = 0, run = 0, session = null, waiting = [];
    let saying = null; // the line she is on
    let context = null, ears = null, wave = null;
    let usedAt = Date.now();
    const lines = new Map(); // a line changed once into what the service takes

    const settle = ok => { const list = waiting; waiting = []; list.forEach(done => done(ok)); };
    const finish = said => { const line = saying; if (!line) return; saying = null; clearInterval(line.watch); line.done(said); };
    const open = () => session?.line?.readyState === 1;

    let live = null; // a live conversation she is following (her words as they are made, not a recorded line)
    function unfollow() {
      const tap = live; live = null;
      if (!tap) return;
      tap.node.onaudioprocess = null;
      try { tap.source.disconnect(); tap.node.disconnect(); tap.mute.disconnect(); } catch { /* already gone */ }
      if (open()) session.line.send("SKIP");
    }
    // Her lips follow a live conversation: the sound coming in is passed on as it arrives, and she is heard from the face, in step. -> false when there is no face to follow with
    function follow(stream) {
      if (live) return true;
      if (state !== "here" || !open() || !context?.createScriptProcessor) return false;
      finish(true);
      const source = context.createMediaStreamSource(stream), node = context.createScriptProcessor(2048, 1, 1), mute = context.createGain(), step = context.sampleRate / RATE;
      mute.gain.value = 0;
      node.onaudioprocess = event => {
        if (!open()) return;
        const input = event.inputBuffer.getChannelData(0), out = new Int16Array(Math.floor(input.length / step));
        for (let n = 0; n < out.length; n += 1) out[n] = Math.max(-1, Math.min(1, input[Math.floor(n * step)])) * 32767;
        usedAt = Date.now();
        session.line.send(out.buffer);
      };
      source.connect(node); node.connect(mute); mute.connect(context.destination);
      live = { source, node, mute };
      if (speaker.paused) speaker.play().catch(() => {});
      return true;
    }
    function close(rest = 0) {
      unfollow();
      run += 1;
      const old = session; session = null;
      state = "off"; ears = null;
      notBefore = Date.now() + rest;
      video.srcObject = null;
      onShow(false);
      finish(false);
      settle(false);
      if (!old) return;
      try { if (old.line.readyState === 1) old.line.send("DONE"); old.line.close(); } catch { /* already gone */ }
      try { void old.room.disconnect(); } catch { /* already gone */ }
      fetch("/api/teacher/face/end", { method: "POST", credentials: "same-origin", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify({ id: old.id }) }).catch(() => {});
    }
    const fail = why => { console.warn("[teacher] her live face is not used:", why); close(60000); };

    function arrived() {
      if (state !== "coming" || !video.srcObject || video.readyState < 2 || !speaker.srcObject) return;
      try {
        ears = context.createAnalyser(); ears.fftSize = 2048; wave = new Float32Array(ears.fftSize);
        context.createMediaStreamSource(speaker.srcObject).connect(ears);
      } catch (error) { return fail(`her sound could not be checked: ${error.message}`); }
      state = "here";
      onShow(true);
      settle(true);
    }
    video.addEventListener("loadeddata", arrived);
    video.addEventListener("playing", arrived);

    const soundNow = () => {
      if (!ears) return false;
      ears.getFloatTimeDomainData(wave);
      let sum = 0;
      for (const value of wave) sum += value * value;
      return Math.sqrt(sum / wave.length) > 0.008;
    };

    // what the service says about the line she is on
    function told(word) {
      if (/^(STOP|ERROR|CLOSING|RATE)\b/i.test(word)) return close(10000);
      if (!saying) return;
      if (word === "SPEAK" && !saying.spokeAt) saying.spokeAt = Date.now();
      // (a pause inside a long line is not the end of it)
      if (word === "SILENT" && saying.spokeAt && Date.now() - saying.spokeAt > saying.ms - 700) { const line = saying; setTimeout(() => { if (saying === line) finish(true); }, 200); }
    }

    // -> resolves true once she can be seen and heard, false when there is no face this time
    function connect() {
      usedAt = Date.now();
      if (state === "here") return Promise.resolve(true);
      if (never || (state === "off" && Date.now() < notBefore) || !context) return Promise.resolve(false);
      const promise = new Promise(resolve => waiting.push(resolve));
      if (state === "off") void arrive();
      return promise;
    }
    async function arrive() {
      state = "coming";
      const mine = run += 1;
      const stale = () => mine !== run;
      try {
        const { Room, RoomEvent, Track } = await import(LIBRARY);
        if (stale()) return;
        const response = await fetch("/api/teacher/face", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: "{}" });
        const made = await response.json().catch(() => ({}));
        if (!response.ok || !made.ok) {
          if (["off", "day", "month"].includes(made.reason) || [401, 403, 404].includes(response.status)) never = true;
          throw new Error(`no face (${made.reason || response.status})`);
        }
        const room = new Room();
        const line = new WebSocket(`${SERVICE}?session_token=${encodeURIComponent(made.token)}`);
        line.binaryType = "arraybuffer";
        if (stale()) { line.close(); return; }
        session = { id: made.id, room, line };
        room.on(RoomEvent.TrackSubscribed, track => {
          if (stale()) return;
          if (track.kind === Track.Kind.Video) track.attach(video);
          else if (track.kind === Track.Kind.Audio) { track.attach(speaker); speaker.play().catch(() => {}); }
          arrived();
        });
        room.on(RoomEvent.Disconnected, () => { if (!stale()) close(5000); });
        line.onmessage = async event => {
          if (stale() || typeof event.data !== "string") return;
          if (!event.data.startsWith("{")) return told(event.data);
          let info = null;
          try { info = JSON.parse(event.data); } catch { return; }
          if (info.livekit_url && info.livekit_token && room.state === "disconnected") {
            try { await room.connect(info.livekit_url, info.livekit_token); } catch (error) { if (!stale()) fail(`the picture line: ${error.message}`); }
          }
        };
        line.onerror = () => { if (!stale()) fail("the face service line"); };
        line.onclose = () => { if (!stale()) close(state === "here" ? 0 : 60000); };
        setTimeout(() => { if (!stale() && state === "coming") fail("she did not arrive in time"); }, ARRIVE_MS);
      } catch (error) {
        if (!stale()) fail(error.message);
      }
    }

    async function pieces(url) {
      if (!lines.has(url)) {
        const sound = await context.decodeAudioData(await (await fetch(url)).arrayBuffer());
        const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
        const resample = new Offline(1, Math.ceil(sound.duration * RATE), RATE);
        const source = resample.createBufferSource();
        source.buffer = sound; source.connect(resample.destination); source.start();
        const samples = (await resample.startRendering()).getChannelData(0);
        lines.set(url, { ms: sound.duration * 1000, data: Int16Array.from(samples, value => Math.max(-1, Math.min(1, value)) * 32767) });
      }
      return lines.get(url);
    }

    // Says one recorded line with her lips moving. -> true when she said it (or was stopped), false when the plain voice should.
    async function say(url, stale) {
      if (state !== "here" || !open()) return false;
      let sound;
      try { sound = await pieces(url); } catch { return false; }
      if (stale()) return true;
      if (state !== "here" || !open()) return false;
      if (context.state !== "running") void context.resume();
      if (speaker.paused) speaker.play().catch(() => {});
      finish(true);
      usedAt = Date.now();
      return new Promise(done => {
        const sentAt = Date.now();
        const line = { ms: sound.ms, spokeAt: 0, heard: false, done, watch: 0 };
        line.watch = setInterval(() => {
          const now = Date.now();
          if (soundNow()) line.heard = true;
          // no start, or lips with no sound: the plain voice says this line
          if ((!line.spokeAt && now - sentAt > START_MS) || (line.spokeAt && !line.heard && now - line.spokeAt > 2500) || (line.spokeAt && speaker.paused)) return fail("she was not heard");
          if (line.spokeAt && now - line.spokeAt > line.ms + 1500) finish(true);
          else if (now - sentAt > line.ms + 8000) finish(true);
        }, 100);
        saying = line;
        for (let at = 0; at < sound.data.length; at += PIECE) session.line.send(sound.data.slice(at, at + PIECE).buffer);
      });
    }

    // stopped by the learner: she stops mid-sentence
    function hush() {
      if (!saying) return;
      if (open()) session.line.send("SKIP");
      finish(true);
    }

    // a learner who is thinking or talking keeps her there; one who has walked away does not
    setInterval(() => {
      if (state !== "here" || !open() || saying) return;
      if (Date.now() - usedAt > AWAY_MS) return close(0);
      session.line.send(new Int16Array(PIECE).buffer);
    }, 20000);
    window.addEventListener("pagehide", () => close(0));

    return Object.freeze({
      // (called from a tap: a phone only lets a tap start sound)
      wake(audioContext) { context = audioContext || context; if (!speaker.srcObject) { speaker.src = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA="; speaker.play().catch(() => {}); } usedAt = Date.now(); },
      connect, say, hush, follow, unfollow, close: () => close(0),
      // (the learner began to speak during a live conversation: she stops at once)
      quiet: () => { if (live && open()) session.line.send("SKIP"); },
      here: () => state === "here",
      following: () => Boolean(live) && state === "here" && !speaker.paused
    });
  };
})();
