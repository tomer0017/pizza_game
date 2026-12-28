import { usePrefs } from './prefs.ts';

/**
 * All sounds are made here from simple waves and noise; nothing is downloaded and nothing needs a licence. The music is
 * our own tune as well (assets/audio/music.mjs) and is only fetched when it is switched on.
 */
export type Sound = 'tap' | 'dice' | 'land' | 'card' | 'coin' | 'pop' | 'whoosh' | 'turn' | 'serve' | 'bell' | 'good' | 'bad' | 'tick' | 'sneak' | 'close' | 'win' | 'lose' | 'sizzle' | 'offer';

let ctx: AudioContext | null = null;
let effects: GainNode;
let musicGain: GainNode;
let noiseBuffer: AudioBuffer;

function setup(): AudioContext | null {
  if (ctx) return ctx;
  if (!window.AudioContext) return null;
  ctx = new AudioContext({ latencyHint: 'interactive' });
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -14;
  limiter.connect(ctx.destination);
  effects = ctx.createGain();
  effects.gain.value = 0.55;
  effects.connect(limiter);
  musicGain = ctx.createGain();
  musicGain.gain.value = 0;
  musicGain.connect(limiter);
  noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = noiseBuffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return ctx;
}

interface Tone {
  f: number;
  at?: number;
  ms?: number;
  type?: OscillatorType;
  gain?: number;
  to?: number;
  attack?: number;
}
function tone({ f, at = 0, ms = 160, type = 'sine', gain = 0.3, to, attack = 4 }: Tone): void {
  const c = ctx!;
  const start = c.currentTime + at / 1000;
  const end = start + ms / 1000;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(f, start);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, end);
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(gain, start + attack / 1000);
  g.gain.exponentialRampToValueAtTime(0.0001, end);
  osc.connect(g).connect(effects);
  osc.start(start);
  osc.stop(end + 0.02);
}
interface Noise {
  at?: number;
  ms?: number;
  f?: number;
  to?: number;
  q?: number;
  gain?: number;
  type?: BiquadFilterType;
  attack?: number;
}
function noise({ at = 0, ms = 120, f = 1800, to, q = 1, gain = 0.3, type = 'bandpass', attack = 3 }: Noise): void {
  const c = ctx!;
  const start = c.currentTime + at / 1000;
  const end = start + ms / 1000;
  const source = c.createBufferSource();
  source.buffer = noiseBuffer;
  source.loop = true;
  const filter = c.createBiquadFilter();
  filter.type = type;
  filter.Q.value = q;
  filter.frequency.setValueAtTime(f, start);
  if (to) filter.frequency.exponentialRampToValueAtTime(to, end);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(gain, start + attack / 1000);
  g.gain.exponentialRampToValueAtTime(0.0001, end);
  source.connect(filter).connect(g).connect(effects);
  source.start(start, Math.random() * 0.5);
  source.stop(end + 0.02);
}

const clack = (at: number, gain: number) => {
  noise({ at, ms: 34, f: 2600 + Math.random() * 900, q: 3.5, gain });
  tone({ f: 420 + Math.random() * 160, at, ms: 40, type: 'triangle', gain: gain * 0.55 });
};
const pluck = (f: number, at: number, gain = 0.22, ms = 420) => {
  tone({ f, at, ms, type: 'triangle', gain });
  tone({ f: f * 2, at, ms: ms * 0.6, type: 'sine', gain: gain * 0.4 });
};

const SOUNDS: Record<Sound, () => void> = {
  tap: () => {
    tone({ f: 520, to: 380, ms: 55, type: 'triangle', gain: 0.16 });
    noise({ ms: 18, f: 3200, gain: 0.06 });
  },
  dice: () => [0, 70, 130, 200, 260, 340, 410, 500].forEach((at, i) => clack(at + Math.random() * 18, 0.26 - i * 0.02)),
  land: () => {
    clack(0, 0.34);
    clack(60, 0.2);
    pluck(784, 90, 0.16, 300);
  },
  card: () => noise({ ms: 90, f: 1500, to: 4200, q: 0.8, gain: 0.2 }),
  coin: () => {
    tone({ f: 1568, ms: 90, type: 'square', gain: 0.05 });
    tone({ f: 2093, at: 55, ms: 260, type: 'square', gain: 0.05 });
    tone({ f: 4186, at: 55, ms: 200, gain: 0.05 });
  },
  pop: () => tone({ f: 340, to: 860, ms: 80, gain: 0.24 }),
  whoosh: () => noise({ ms: 260, f: 500, to: 2400, q: 0.9, gain: 0.16, attack: 90 }),
  turn: () => [659, 880, 1319].forEach((f, i) => pluck(f, i * 95, 0.2)),
  serve: () => {
    noise({ ms: 260, f: 700, to: 3000, q: 0.8, gain: 0.14, attack: 70 });
    [523, 659, 784, 1047].forEach((f, i) => pluck(f, 160 + i * 80, 0.18, 380));
  },
  bell: () => {
    tone({ f: 2093, ms: 700, gain: 0.13 });
    tone({ f: 5274, ms: 320, gain: 0.05 });
    tone({ f: 2093, at: 130, ms: 700, gain: 0.1 });
  },
  good: () => [784, 988, 1175].forEach((f, i) => pluck(f, i * 70, 0.17, 300)),
  bad: () => {
    tone({ f: 240, to: 150, ms: 240, type: 'sawtooth', gain: 0.07 });
    tone({ f: 180, to: 110, at: 90, ms: 260, type: 'triangle', gain: 0.18 });
  },
  tick: () => clack(0, 0.16),
  sneak: () => [330, 311, 330, 247].forEach((f, i) => tone({ f, at: i * 110, ms: 95, type: 'triangle', gain: 0.2 })),
  close: () => {
    noise({ ms: 300, f: 300, to: 900, q: 0.7, gain: 0.26, attack: 60 });
    tone({ f: 130, at: 260, ms: 200, type: 'triangle', gain: 0.4 });
  },
  offer: () => [698, 932].forEach((f, i) => pluck(f, i * 120, 0.18, 360)),
  sizzle: () => noise({ ms: 620, f: 5200, to: 3600, q: 0.5, gain: 0.1, attack: 120 }),
  win: () => {
    [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => pluck(f, i * 130, 0.2, 520));
    [262, 330, 392].forEach((f) => tone({ f, at: 780, ms: 1100, type: 'triangle', gain: 0.1 }));
  },
  lose: () => [523, 494, 440, 392].forEach((f, i) => pluck(f, i * 170, 0.16, 460)),
};

export function play(sound: Sound): void {
  if (!usePrefs.getState().sounds || document.hidden || ctx?.state !== 'running') return;
  SOUNDS[sound]();
}

// ---------------------------------------------------------------- music

let loading = false;
let started = false;
/** The tune has a short silence in front, added by the compression; the loop begins after it. */
const LOOP_FROM = 0.06;

async function startMusic(): Promise<void> {
  if (loading || started || !ctx) return;
  loading = true;
  try {
    const { default: url } = await import('../audio/music.mp3?url');
    const { MUSIC_SECONDS } = await import('../audio/length.ts');
    const response = await fetch(url);
    const buffer = await ctx.decodeAudioData(await response.arrayBuffer());
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = LOOP_FROM;
    source.loopEnd = Math.min(buffer.duration, LOOP_FROM + MUSIC_SECONDS);
    source.connect(musicGain);
    source.start(0, LOOP_FROM);
    started = true;
  } catch {
    // No music without a connection; everything else goes on.
  } finally {
    loading = false;
  }
}

function level(): void {
  if (!ctx) return;
  const on = usePrefs.getState().music && !document.hidden;
  musicGain.gain.setTargetAtTime(on ? 0.16 : 0, ctx.currentTime, 0.25);
  if (on && ctx.state === 'running') void startMusic();
}

/** Browsers only allow sound after a tap, so the first one switches it on. */
export function enableAudio(): void {
  const unlock = () => {
    const c = setup();
    if (!c) return;
    if (c.state !== 'running') void c.resume().then(level, () => {});
    else level();
  };
  for (const event of ['pointerup', 'keydown'] as const) window.addEventListener(event, unlock, { passive: true });
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) ctx.suspend().catch(() => {});
    else void ctx.resume().then(level, () => {});
  });
  usePrefs.subscribe(level);
}
