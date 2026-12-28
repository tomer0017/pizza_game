// Composes and renders the music of the game: a waltz for mandolin, guitar, accordion and double bass. Tune, harmony and
// instruments are our own, made from plain mathematics, so nobody else has a claim on it.
// Run with: node assets/audio/music.mjs
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Mp3Encoder } from '@breezystack/lamejs';

const RATE = 44100;
const BPM = 156;
const BEAT = 60 / BPM;
const A = `B4 D5 G5|F#5:1.5 E5:.5 D5|C5 E5 A5|G5:1.5 F#5:.5 E5|D5 F#5 C6|B5 A5 F#5|G5:2 D5|B4:3|B4 D5 G5|F5:1.5 E5:.5 D5|E5 G5 C6|B5:1.5 A5:.5 G5|E5 A5 C6|B5 A5 F#5|G5:3|- D5 D5`;
const A_CHORDS = 'G G D7 D7 D7 D7 G G G G7 C C Am D7 G G';
const B = `E5 G5 B5|A5:1.5 G5:.5 F#5|F#5 A5 B5|D#5:2 F#5|G5 F#5 E5|B4:2 E5|A5 C6 B5|A5:3|F#5 A5 C6|B5 A5 F#5|G5 B5 D6|B5:2 G5|C6 B5 A5|B5 A5 F#5|G5 F#5 E5|D5:3`;
const B_CHORDS = 'Em Em B7 B7 Em Em Am Am D7 D7 G G Am B7 Em D7';
const C = `E5 G5 E5|C5 E5 G5|D5 G5 B5|A5 G5 D5|F#5 A5 F#5|C5 D5 F#5|B4 D5 G5|F5:3|E5 G5 C6|D#5 G5 C6|B5 G5 D5|G#5 B5 E5|A5 C6 E6|D6 C6 A5|G5:2 B5|A5:1.5 F#5:.5 D5`;
const C_CHORDS = 'C C G G D7 D7 G G7 C Cm G E7 Am D7 G D7';
const A2 = `B4 D5:.5 B4:.5 G5|F#5:.5 G5:.5 F#5:.5 E5:.5 D5|C5 E5:.5 C5:.5 A5|G5:.5 A5:.5 G5:.5 F#5:.5 E5|D5 F#5:.5 A5:.5 C6|B5:.5 C6:.5 B5:.5 A5:.5 F#5|G5:2 D5|B4:3|B4 D5:.5 B4:.5 G5|F5:.5 G5:.5 F5:.5 E5:.5 D5|E5 G5:.5 E5:.5 C6|B5:.5 C6:.5 B5:.5 A5:.5 G5|E5 A5:.5 E5:.5 C6|B5:.5 A5:.5 G5:.5 A5:.5 F#5|G5:3|G5:2 D5`;

const STEPS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const midi = (name) => {
  const [, letter, sharp, octave] = /^([A-G])(#?)(\d)$/.exec(name);
  return STEPS[letter] + (sharp ? 1 : 0) + (Number(octave) + 1) * 12;
};
const hz = (m) => 440 * 2 ** ((m - 69) / 12);
const chord = (name) => {
  const [, letter, sharp, kind] = /^([A-G])(#?)(m7|m|7)?$/.exec(name);
  const root = STEPS[letter] + (sharp ? 1 : 0);
  return { root, notes: [0, kind?.startsWith('m') ? 3 : 4, 7, ...(kind?.includes('7') ? [10] : [])].map((n) => root + n) };
};

const sections = [[A, A_CHORDS, 'mandolin'], [B, B_CHORDS, 'mandolin'], [C, C_CHORDS, 'accordion'], [A2, A_CHORDS, 'both']];
const bars = sections.flatMap(([tune, chords, lead], s) => {
  const list = chords.split(' ');
  return tune.split('|').map((bar, i) => ({ bar, chord: list[i], lead, section: s, i }));
});
const SECONDS = bars.length * 3 * BEAT;
const TAIL = 3;
const out = new Float32Array(Math.ceil((SECONDS + TAIL) * RATE));

let seed = 7;
const random = () => {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return seed / 0x7fffffff;
};

/** A plucked string: a burst of noise that runs around a delay line and loses its high tones first. */
function pluck(at, m, { gain = 0.3, length = 1.4, bright = 0.5, pick = 0.18, damp = 0.996 } = {}) {
  // The filter below delays the wave by one sample, so the line itself is that much shorter.
  const period = RATE / hz(m) - 1;
  const n = Math.floor(period);
  const part = period - n;
  const line = new Float32Array(n + 1);
  let low = 0;
  for (let i = 0; i <= n; i++) {
    low += (random() * 2 - 1 - low) * bright;
    line[i] = low;
  }
  // The place where the string is plucked takes some overtones away.
  const comb = Math.max(1, Math.floor(n * pick));
  const shaped = line.map((v, i) => v - line[(i + n + 1 - comb) % (n + 1)] * 0.8);
  const middle = shaped.reduce((a, v) => a + v, 0) / shaped.length;
  line.set(shaped.map((v) => v - middle));
  const start = Math.floor(at * RATE);
  const end = Math.min(out.length, start + Math.floor(length * RATE));
  let last = 0;
  for (let i = start, k = 0; i < end; i++, k = (k + 1) % (n + 1)) {
    const next = line[(k + 1) % (n + 1)];
    const value = line[k] * part + next * (1 - part);
    const fade = Math.min(1, (end - i) / (0.05 * RATE)) * Math.min(1, (i - start) / 30);
    out[i] += value * gain * fade;
    last = (value + last) * 0.5;
    line[k] = last * damp;
  }
}

/** Two reeds that are slightly out of tune with each other, as in an accordion. */
function reed(at, m, seconds, gain) {
  const start = Math.floor(at * RATE);
  const total = Math.floor(seconds * RATE);
  for (const cents of [-6, 5]) {
    const f = hz(m) * 2 ** (cents / 1200);
    for (let h = 1; h <= 9 && f * h < 9000; h++) {
      const level = (gain / h ** 1.25) * (h % 2 ? 1 : 0.7);
      const step = (2 * Math.PI * f * h) / RATE;
      let phase = random() * 6.28;
      for (let i = 0; i < total && start + i < out.length; i++, phase += step) {
        const t = i / RATE;
        const env = Math.min(1, t / 0.05) * Math.min(1, (total - i) / (0.07 * RATE)) * (1 + 0.1 * Math.sin(t * 32));
        out[start + i] += Math.sin(phase) * level * env;
      }
    }
  }
}

function brush(at, gain) {
  const start = Math.floor(at * RATE);
  let low = 0;
  for (let i = 0; i < 0.07 * RATE && start + i < out.length; i++) {
    const white = random() * 2 - 1;
    low += (white - low) * 0.35;
    out[start + i] += (white - low) * gain * Math.exp(-i / (0.016 * RATE));
  }
}

bars.forEach(({ bar, chord: name, lead, section, i: inSection }, b) => {
  const t0 = b * 3 * BEAT;
  const { root, notes } = chord(name);
  // Bass on one, alternating between the root and the fifth; guitar on two and three.
  const low = 36 + ((root + 8) % 12) - 8 + 12 * (((root + 8) % 12) - 8 < -6 ? 1 : 0);
  pluck(t0, inSection % 2 ? low + (notes[2] - notes[0] > 6 && low > 38 ? -5 : 7) : low, { gain: 0.62, length: 1.1, bright: 0.1, pick: 0.3, damp: 0.994 });
  const voicing = notes.map((n) => 55 + ((n - 55 + 120) % 12));
  for (const beat of [1, 2]) {
    voicing.forEach((n, k) => pluck(t0 + beat * BEAT + k * 0.007, n, { gain: 0.1, length: 0.42, bright: 0.35, damp: 0.985 }));
    brush(t0 + beat * BEAT, 0.03);
  }
  if (section === 1 || section === 2) for (const n of voicing.slice(0, 3)) reed(t0, n + (section === 2 ? 0 : 0), 3 * BEAT * 0.97, 0.012);
  let at = t0;
  for (const token of bar.split(' ')) {
    const [note, beats = '1'] = token.split(':');
    const seconds = Number(beats) * BEAT;
    if (note !== '-') {
      const m = midi(note);
      const late = (random() - 0.5) * 0.008;
      if (lead !== 'accordion') {
        // Long notes tremble, short ones are plucked once.
        const strokes = seconds > BEAT * 1.4 ? Math.round(seconds / 0.088) : 1;
        for (let k = 0; k < strokes; k++) {
          const soft = strokes === 1 ? 1 : 0.42 + 0.3 * Math.sin((Math.PI * k) / strokes);
          for (const detune of [0, 0.05]) pluck(at + late + k * 0.088 + detune * 0.04, m + detune, { gain: 0.2 * soft, length: strokes === 1 ? 0.9 : 0.35, bright: 0.72, pick: 0.13, damp: 0.993 });
        }
      }
      if (lead === 'accordion') reed(at, m, seconds * 0.94, 0.05);
      if (lead === 'both' && Number(beats) >= 1) reed(at, m - 12, seconds * 0.94, 0.02);
    }
    at += seconds;
  }
});

// A small room: a few echoes that lose their high tones, folded back into the beginning so the loop has no seam.
const wet = new Float32Array(out.length);
for (const [ms, feedback] of [[29.7, 0.74], [37.1, 0.72], [41.1, 0.7], [43.7, 0.69]]) {
  const d = Math.floor((ms / 1000) * RATE);
  const line = new Float32Array(d);
  let low = 0;
  for (let i = 0, k = 0; i < out.length; i++, k = (k + 1) % d) {
    const y = line[k];
    low += (y - low) * 0.42;
    line[k] = out[i] + low * feedback;
    wet[i] += y * 0.25;
  }
}
const loop = Math.floor(SECONDS * RATE);
const mix = new Float32Array(loop);
for (let i = 0; i < out.length; i++) mix[i % loop] += out[i] * 0.86 + wet[i] * 0.2;
let peak = 0;
for (const v of mix) peak = Math.max(peak, Math.abs(v));
// The beginning is repeated at the end: the player's loop point then always falls inside the sound.
const total = loop + Math.floor(0.3 * RATE);
const pcm = new Int16Array(total);
for (let i = 0; i < total; i++) pcm[i] = Math.round(Math.tanh((mix[i % loop] / peak) * 1.25) * 0.9 * 32767);

const encoder = new Mp3Encoder(1, RATE, 64);
const parts = [];
for (let i = 0; i < pcm.length; i += 1152) parts.push(Buffer.from(encoder.encodeBuffer(pcm.subarray(i, i + 1152))));
parts.push(Buffer.from(encoder.flush()));
const folder = fileURLToPath(new URL('../../apps/client/src/audio/', import.meta.url));
writeFileSync(`${folder}music.mp3`, Buffer.concat(parts));
writeFileSync(`${folder}length.ts`, `// Written by assets/audio/music.mjs.\nexport const MUSIC_SECONDS = ${(loop / RATE).toFixed(5)};\n`);
if (process.argv[2]) {
  const head = Buffer.alloc(44);
  head.write('RIFF', 0); head.writeUInt32LE(36 + pcm.byteLength, 4); head.write('WAVEfmt ', 8); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22);
  head.writeUInt32LE(RATE, 24); head.writeUInt32LE(RATE * 2, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(pcm.byteLength, 40);
  writeFileSync(process.argv[2], Buffer.concat([head, Buffer.from(pcm.buffer)]));
}
console.log(`${SECONDS.toFixed(1)} s, ${(Buffer.concat(parts).length / 1024).toFixed(0)} KB`);
