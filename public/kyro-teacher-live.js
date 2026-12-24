// TONI MOVING IN THE CLASSROOM (owner, 24 December 2026: "interactive and animated is how we win the day"). A talking-photo service (Simli) draws her face with her lips
// moving to the lesson voice and sends back picture and sound together, so the two stay in step. Her likeness is used with her approval, and she is labelled an AI teacher.
// ONE RULE ABOVE ALL: the lesson is never silent. The lesson voice plays as it always did until her face is here and can be heard; if anything goes wrong (no key, a limit,
// a slow or dropped line, an old browser) her still picture and the plain voice carry on. The learner's own microphone is never sent to the face service.
// the video library (about a third of a megabyte sent): fetched only when a learner first presses the talk button
const VIDEO_LIBRARY = "/vendor/livekit-client/livekit-client.esm.mjs";
const SERVICE = "wss://api.simli.ai/compose/webrtc/livekit";
const RATE = 16000; // what the face service hears
const CHUNK = 2048; // samples: about an eighth of a second
const SOUND = 0.008; // louder than this is the voice, not the line's hiss
const TAIL_MS = 700; // the quiet after a sentence that is still sent, so her mouth closes
const QUIET_MS = 60000; // nothing said for this long: the face is let go (it costs by the minute)
const ARRIVE_MS = 20000;

const TAP = `registerProcessor("kyro-teacher-tap", class extends AudioWorkletProcessor {
  constructor() { super(); this.samples = new Int16Array(${CHUNK}); this.at = 0; }
  process(inputs) {
    const heard = inputs[0] && inputs[0][0];
    if (heard) for (let i = 0; i < heard.length; i += 1) {
      this.samples[this.at++] = Math.max(-1, Math.min(1, heard[i])) * 32767;
      if (this.at === ${CHUNK}) { this.port.postMessage(this.samples.slice(0)); this.at = 0; }
    }
    return true;
  }
});`;

const loudness = samples => { let sum = 0; for (const value of samples) sum += value * value; return Math.sqrt(sum / samples.length); };

export function createTeacherLive(win) {
  const doc = win.document;
  const element = (tag, set) => Object.assign(doc.createElement(tag), set);
  const video = element("video", { autoplay: true, playsInline: true, muted: true });
  video.setAttribute("playsinline", ""); video.setAttribute("aria-hidden", "true");
  const speaker = element("audio", { autoplay: true }); // her sound, in step with her lips
  const voice = element("audio", { autoplay: true }); // the lesson voice's own element (handed to the voice, so it can be turned down while she speaks it)

  let state = "off"; // off | coming | ready (face here, not yet switched to) | live
  let never = false; // no face for the rest of this visit (turned off, at a limit, or this browser cannot)
  let notBefore = 0, run = 0, session = null;
  let context = null, tap = null, tapped = null, voiceTap = null, ears = null, wave = null;
  let heardAt = 0, sentAt = 0, answeredAt = 0, liveAt = 0, voiceOffSince = 0;
  const clips = new Set(); // the volume of each spoken recording that runs through here
  const voiceOn = () => { try { return win.realtimeVoiceActive() === true; } catch { return false; } };

  async function listen() {
    if (!context) {
      context = new win.AudioContext({ sampleRate: RATE });
      const url = URL.createObjectURL(new Blob([TAP], { type: "text/javascript" }));
      await context.audioWorklet.addModule(url);
      URL.revokeObjectURL(url);
      tap = new win.AudioWorkletNode(context, "kyro-teacher-tap", { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1, channelCountMode: "explicit" });
      const silent = context.createGain(); silent.gain.value = 0;
      tap.connect(silent).connect(context.destination);
      tap.port.onmessage = event => heard(event.data);
    }
    if (context.state !== "running") await context.resume();
  }

  // every eighth of a second of the lesson voice
  function heard(samples) {
    const now = Date.now();
    if (loudness(samples) / 32767 > SOUND) heardAt = now;
    if (state === "live" && now - heardAt < TAIL_MS && session?.line?.readyState === 1) {
      session.line.send(new Uint8Array(samples.buffer));
      if (heardAt === now && !sentAt) sentAt = now;
    }
  }

  function hearVoice() {
    const stream = voice.srcObject;
    if (!tap || !stream || stream === tapped || !stream.getAudioTracks().length) return;
    try { voiceTap?.disconnect(); voiceTap = context.createMediaStreamSource(stream); voiceTap.connect(tap); tapped = stream; } catch (error) { fail(`the voice could not be heard: ${error.message}`); }
  }

  // a recording the page plays itself (the languages whose words the page speaks)
  function hearClip(audio) {
    if (!tap || (state !== "ready" && state !== "live") || context.state !== "running") return; // (left to play as it is)
    try {
      const source = context.createMediaElementSource(audio), volume = context.createGain();
      volume.gain.value = state === "live" ? 0 : 1;
      source.connect(tap); source.connect(volume).connect(context.destination);
      clips.add(volume);
      audio.addEventListener("ended", () => clips.delete(volume), { once: true });
      audio.addEventListener("pause", () => clips.delete(volume), { once: true });
    } catch { /* it plays as it is */ }
  }

  function turnDown(down) {
    voice.muted = down;
    for (const volume of clips) volume.gain.value = down ? 0 : 1;
  }

  async function connect() {
    if (never || state !== "off" || Date.now() < notBefore) return;
    state = "coming";
    voiceOffSince = 0; // (the voice may take a few seconds to connect: it is waited for from now, not from when the page opened)
    const mine = run += 1;
    const stale = () => mine !== run;
    try {
      await listen();
      const { Room, RoomEvent, Track } = await import(VIDEO_LIBRARY);
      if (stale()) return;
      const response = await win.fetch("/api/teacher/face", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: "{}" });
      const made = await response.json().catch(() => ({}));
      if (!response.ok || !made.ok) {
        if (["off", "day", "month"].includes(made.reason) || response.status === 401 || response.status === 404) never = true;
        throw new Error(`no face (${made.reason || response.status})`);
      }
      if (stale()) return void ended(made.id);
      const room = new Room();
      const line = new win.WebSocket(`${SERVICE}?session_token=${encodeURIComponent(made.token)}`);
      line.binaryType = "arraybuffer";
      session = { id: made.id, room, line };
      room.on(RoomEvent.TrackSubscribed, track => {
        if (stale()) return;
        if (track.kind === Track.Kind.Video) track.attach(video);
        else if (track.kind === Track.Kind.Audio) track.attach(speaker);
      });
      room.on(RoomEvent.Disconnected, () => { if (!stale()) fail("the picture line closed"); });
      line.onmessage = async event => {
        if (stale() || typeof event.data !== "string") return;
        if (event.data.startsWith("{")) {
          let told = null;
          try { told = JSON.parse(event.data); } catch { return; }
          if (told.livekit_url && told.livekit_token) { try { await room.connect(told.livekit_url, told.livekit_token); } catch (error) { if (!stale()) fail(`the picture line: ${error.message}`); } }
          return;
        }
        if (/^(STOP|ERROR|CLOSING|RATE)\b/i.test(event.data)) stop();
      };
      line.onerror = () => { if (!stale()) fail("the face service line"); };
      line.onclose = () => { if (stale()) return; if (state === "live") stop(); else fail("the face service closed the line"); };
      win.setTimeout(() => { if (!stale() && state === "coming") fail("she did not arrive in time"); }, ARRIVE_MS);
    } catch (error) {
      if (!stale()) fail(error.message);
    }
  }

  // switched to only between sentences, and only once she can really be seen and heard
  function goLive() {
    if (state !== "ready" || context?.state !== "running" || speaker.paused || Date.now() - heardAt < 350) return;
    try {
      ears = context.createAnalyser(); ears.fftSize = 2048; wave = new Float32Array(ears.fftSize);
      context.createMediaStreamSource(speaker.srcObject).connect(ears);
    } catch (error) { return void fail(`her sound could not be checked: ${error.message}`); }
    state = "live"; liveAt = Date.now(); sentAt = 0; answeredAt = 0;
    turnDown(true);
  }

  function ended(id) {
    if (!id) return;
    win.fetch("/api/teacher/face/end", { method: "POST", credentials: "same-origin", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify({ id }) }).catch(() => {});
  }

  function stop() {
    run += 1;
    const old = session; session = null;
    state = "off"; ears = null;
    turnDown(false); // the plain voice is heard again at once
    video.remove();
    if (!old) return;
    try { if (old.line.readyState === 1) old.line.send("DONE"); old.line.close(); } catch { /* already gone */ }
    try { void old.room.disconnect(); } catch { /* already gone */ }
    ended(old.id);
  }

  function fail(why) {
    console.warn("[teacher] her still picture stays:", why); // (the lesson and its voice carry on)
    notBefore = Date.now() + 60000; // (not tried again at once)
    stop();
  }

  // the learner started talking: she stops mid-sentence
  function hush() {
    heardAt = 0; sentAt = 0;
    if (state === "live" && session?.line?.readyState === 1) session.line.send("SKIP");
  }

  // every fifth of a second
  function tick() {
    const now = Date.now();
    hearVoice();
    if (state === "coming" && video.srcObject && video.readyState >= 2 && speaker.srcObject) state = "ready";
    if (state === "ready") goLive();
    if (state === "live") {
      ears.getFloatTimeDomainData(wave);
      if (loudness(wave) > SOUND) answeredAt = now;
      if (context.state !== "running" || speaker.paused) return void fail("her sound stopped");
      if (sentAt && now - sentAt > 4000 && answeredAt < sentAt) return void fail("she was silent"); // she was given words and made no sound
      if (now - heardAt > 1500) sentAt = 0;
      if (now - Math.max(heardAt, liveAt) > QUIET_MS) return void stop();
    }
    voiceOffSince = voiceOn() ? 0 : voiceOffSince || now;
    if (state !== "off" && voiceOffSince && now - voiceOffSince > 8000) return void stop();
    if (state === "off" && voiceOn() && now - heardAt < 1000) void connect(); // (she was let go while it was quiet, and the lesson is talking again)
  }

  // where she is drawn: in place of her picture while she is here
  function mount(figure) {
    const picture = figure.querySelector("img");
    const here = state === "live";
    if (here && video.parentNode !== figure) { figure.insertBefore(video, figure.firstChild); video.play().catch(() => {}); }
    if (!here && video.parentNode === figure) video.remove();
    if (picture) picture.hidden = here;
    figure.classList.toggle("klc-live", here);
  }

  // the talk button (and "Read it to me", which presses it) brings her in. It does not switch the voice off, so it never sends her away: she goes when it is quiet or off.
  doc.addEventListener("click", event => {
    if (!event.target?.closest?.("#nexusPermanentMicrophoneBtn")) return;
    notBefore = 0; void connect(); // (nothing happens if she is already here or on her way)
  }, true);
  win.addEventListener("pagehide", stop);
  win.setInterval(tick, 200);

  return Object.freeze({ voiceElement: () => voice, hearClip, hush, mount, stop, state: () => state });
}
