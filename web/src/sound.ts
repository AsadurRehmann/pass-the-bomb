// Every sound is made here with the Web Audio API. No audio files.
// Browsers keep a page silent until someone taps it, so the first tap or key
// press anywhere switches sound on. Until then nothing is queued up.
import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { Mood } from './art.ts';

let audio: AudioContext | undefined;
let out: AudioNode;
let hiss: AudioBuffer;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach(f => f());
const isOn = () => audio?.state === 'running';

function wake() {
  if (!window.AudioContext) return;
  if (!audio) {
    audio = new AudioContext();
    audio.onstatechange = tell;
    const limiter = audio.createDynamicsCompressor();
    limiter.connect(audio.destination);
    out = limiter;
    hiss = audio.createBuffer(1, audio.sampleRate * 2, audio.sampleRate);
    const data = hiss.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  // Also covers a phone that was locked or took a call.
  if (!isOn()) void audio.resume().then(tell, () => {});
}
for (const event of ['pointerup', 'touchend', 'click', 'keydown']) addEventListener(event, wake, { passive: true });
document.addEventListener('visibilitychange', () => { if (audio && !document.hidden) wake(); });

export const useSoundOn = () => useSyncExternalStore(f => { listeners.add(f); return () => listeners.delete(f); }, isOn);

// A volume that jumps up and dies away, so nothing clicks at the end.
function fade(at: number, peak: number, seconds: number) {
  const gain = audio!.createGain();
  gain.gain.setValueAtTime(peak, at);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
  gain.connect(out);
  return gain;
}
function noise(at: number, seconds: number, type: BiquadFilterType, from: number, to: number, peak: number) {
  const source = audio!.createBufferSource(), filter = audio!.createBiquadFilter();
  source.buffer = hiss;
  filter.type = type;
  filter.frequency.setValueAtTime(from, at);
  filter.frequency.exponentialRampToValueAtTime(to, at + seconds);
  source.connect(filter).connect(fade(at, peak, seconds));
  source.start(at, Math.random() * 0.3, seconds);
}
function tone(at: number, seconds: number, type: OscillatorType, from: number, to: number, peak: number) {
  const source = audio!.createOscillator();
  source.type = type;
  source.frequency.setValueAtTime(from, at);
  source.frequency.exponentialRampToValueAtTime(to, at + seconds);
  source.connect(fade(at, peak, seconds));
  source.start(at);
  source.stop(at + seconds);
}

function tick(tock: boolean) {
  if (!isOn()) return;
  const at = audio!.currentTime;
  noise(at, 0.035, 'bandpass', tock ? 1900 : 2700, tock ? 1500 : 2200, 0.9);
  tone(at, 0.05, 'triangle', tock ? 620 : 860, tock ? 420 : 600, 0.3);
}

export function boom() {
  if (!isOn()) return;
  const at = audio!.currentTime;
  noise(at, 0.09, 'highpass', 900, 3000, 1); // the crack
  noise(at, 1.7, 'lowpass', 2600, 60, 1.6); // the blast rolling away
  tone(at, 1.1, 'sine', 130, 28, 1.4); // the thump in the chest
  tone(at, 0.35, 'square', 85, 30, 0.35);
  for (const [i, wait] of [0.45, 0.62, 0.86, 1.2].entries()) tone(at + wait, 0.09, 'triangle', 1500 - i * 260, 500, 0.12); // bits landing
}

// Short noises for the tasks. Only the phone doing the task makes them.
const now = (make: (at: number) => void) => () => { if (isOn()) make(audio!.currentTime); };
export const noises = {
  good: now(at => { tone(at, 0.09, 'square', 520, 540, 0.14); tone(at + 0.09, 0.18, 'square', 780, 800, 0.14); }),
  bad: now(at => { tone(at, 0.42, 'sawtooth', 210, 70, 0.3); }),
  pop: now(at => { noise(at, 0.16, 'highpass', 700, 2600, 1); tone(at, 0.1, 'square', 240, 60, 0.4); }),
  snip: now(at => { noise(at, 0.05, 'highpass', 3200, 5200, 0.8); noise(at + 0.07, 0.05, 'highpass', 2600, 4600, 0.8); }),
  zap: now(at => { for (let i = 0; i < 6; i++) tone(at + i * 0.06, 0.05, 'sawtooth', 90 + (i % 2) * 70, 60, 0.35); }),
  chomp: now(at => { for (const i of [0, 1, 2]) noise(at + i * 0.13, 0.08, 'lowpass', 1400, 300, 0.9); }),
  spit: now(at => { noise(at, 0.3, 'bandpass', 900, 300, 1); }),
  slap: now(at => { noise(at, 0.07, 'bandpass', 1700, 500, 1.2); }),
  dodge: now(at => { tone(at, 0.13, 'triangle', 420, 1100, 0.25); }),
  stamp: now(at => { tone(at, 0.12, 'sine', 150, 50, 0.9); noise(at, 0.05, 'lowpass', 900, 200, 0.7); }),
};
// Higher as the balloon gets fuller.
export function squeak(full: number) {
  now(at => tone(at, 0.09, 'triangle', 500 + full * 900, 720 + full * 1300, 0.22))();
}

// The ticking gets faster with the bomb's mood and then with the danger, so with
// time since the round started and never with time left.
const TICK_MS = [720, 600, 490, 390, 310] as const;
export function useTicking(on: boolean, mood: Mood, danger: number) {
  const last = useRef({ at: 0, tock: false });
  useEffect(() => {
    if (!on) return;
    let timer = 0;
    // Carry on from the last tick, so a change of mood never skips a beat.
    const wait = () => {
      timer = window.setTimeout(() => {
        last.current = { at: performance.now(), tock: !last.current.tock };
        tick(last.current.tock);
        wait();
      }, Math.max(0, last.current.at + TICK_MS[mood] - danger * 20 - performance.now()));
    };
    wait();
    return () => clearTimeout(timer);
  }, [on, mood, danger]);
}
