"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { encodeMp3 } = require("../../server/koachlearn-read-aloud.js");

// Every recording was silent (23 Dec 2026): the file had the right length and size, and the words had been checked from the voice service's own transcript, never from the file.
// Without a player here, each MP3 frame says how many bits of sound it holds (part2_3_length): a silent frame holds next to none.
function soundBits(mp3) {
  const bits = [];
  for (let at = 0; at + 13 < mp3.length;) {
    if (mp3[at] !== 0xff || (mp3[at + 1] & 0xe0) !== 0xe0) { at += 1; continue; }
    const side = at + 4 + (mp3[at + 1] & 1 ? 0 : 2);
    // MPEG-2, one channel: 8 bits of main_data_begin, 1 private bit, then the 12 bits wanted
    bits.push(((mp3[side + 1] & 0x7f) << 5) | (mp3[side + 2] >> 3));
    at += 96 + ((mp3[at + 2] >> 1) & 1);
  }
  return bits;
}

test("what the voice says can be heard in the file", async () => {
  // three seconds of something shaped like speech: pitched sound with breath noise, rising and falling
  let seed = 7;
  const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5);
  const pcm = Buffer.alloc(24000 * 3 * 2);
  for (let i = 0; i < 24000 * 3; i += 1) {
    const loud = 0.5 + 0.5 * Math.sin((2 * Math.PI * 3 * i) / 24000);
    const voice = [180, 360, 720, 1440, 2900].reduce((sum, hz, n) => sum + Math.sin((2 * Math.PI * hz * i) / 24000) / (n + 1), 0);
    pcm.writeInt16LE(Math.round(Math.max(-1, Math.min(1, loud * (voice * 0.3 + noise() * 0.3))) * 24000), i * 2);
  }
  const bits = soundBits(await encodeMp3(pcm));
  assert.ok(bits.length >= 100, `three seconds is over a hundred frames: ${bits.length}`);
  const average = bits.reduce((sum, n) => sum + n, 0) / bits.length;
  assert.ok(average > 400, `the frames hold sound, not silence: ${Math.round(average)} bits each`);
});
