// Small pieces shared by the projector and the phones.
import { memo, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { DANGER_STARTS_MS, MOOD_STARTS_MS } from '../../shared/constants.ts';
import { bomb, type Mood, type Pose } from './art.ts';
import type { Seen } from './net.ts';

// Our own drawings only. Never pass player text through here.
export const Art = memo(({ svg, className }: { svg: string; className?: string }) => (
  <div className={className} aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg }} />
));

const MOOD_POSES: Pose[] = ['stand', 'stand', 'wring', 'panic', 'scream'];
export const Bomb = memo(({ mood, danger = 0, pose, className = '' }: { mood: Mood; danger?: number; pose?: Pose; className?: string }) => {
  const [svg, setSvg] = useState('');
  useLayoutEffect(() => setSvg(bomb(mood, pose ?? MOOD_POSES[mood]!)), [mood, pose]);
  return <Art svg={svg} className={`${className} mood-${mood} danger-${danger}`} />;
});

// The bomb's mood follows time since the round started, which everyone can
// see. Nobody but the server knows how much time is left.
export const useMood = (state: Seen) => useStep(state, MOOD_STARTS_MS) as Mood;

// 0 to 6. Swells the bomb, hurries the ticking and colours the plate.
export const useDanger = (state: Seen) => useStep(state, DANGER_STARTS_MS);

function useStep(state: Seen, starts: readonly number[]) {
  const at = () => {
    const elapsed = state.elapsedMs + performance.now() - state.receivedAt;
    return Math.max(0, starts.findLastIndex(t => elapsed >= t));
  };
  const [step, setStep] = useState(at);
  useEffect(() => {
    setStep(at());
    const timer = setInterval(() => setStep(at()), 200);
    return () => clearInterval(timer);
  }, [state.roundId, state.receivedAt]);
  return step;
}

export function useSize() {
  const [size, setSize] = useState({ W: innerWidth, H: innerHeight });
  useEffect(() => {
    const update = () => setSize({ W: innerWidth, H: innerHeight });
    addEventListener('resize', update);
    return () => removeEventListener('resize', update);
  }, []);
  return { ...size, tall: size.H > size.W, m: Math.min(size.W, size.H) };
}

// Type that grows or shrinks to fill its parent's width, up to a height.
export function Fit({ children, className, max, as: Tag = 'h1' }: { children: ReactNode; className: string; max: number; as?: 'h1' | 'p' }) {
  const ref = useRef<HTMLHeadingElement & HTMLParagraphElement>(null);
  const { W, H } = useSize();
  useLayoutEffect(() => {
    const el = ref.current!;
    const fit = () => {
      if (!el.isConnected) return;
      el.style.fontSize = '100px';
      el.style.fontSize = `${Math.min((100 * el.parentElement!.clientWidth) / el.scrollWidth, max / 0.8)}px`;
    };
    fit();
    document.fonts.load('900 100px Archivo').then(fit);
  }, [children, max, W, H]);
  return <Tag ref={ref} className={className} style={{ display: 'inline-block' }}>{children}</Tag>;
}

// Shakes something and lets it settle. size is the first, biggest jolt in px.
export function shake(el: Element | null, size: number, ms: number) {
  if (!el || reducedMotion()) return;
  const jolts = Math.round(ms / 45);
  const frames = Array.from({ length: jolts + 1 }, (_, i) => {
    const left = size * (1 - i / jolts) ** 1.6, side = i % 2 ? 1 : -1;
    return { transform: `translate(${side * left}px, ${Math.sin(i * 2.4) * left * 0.8}px) rotate(${(side * left) / 22}deg)` };
  });
  el.animate(frames, { duration: ms });
}

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const BARS = `<svg viewBox="0 0 30 22"><path d="M2 15h6v5H2z" fill="#d3261a" stroke="#16120e" stroke-width="3"/><path d="M12 9h6v11h-6zM22 2h6v18h-6z" fill="none" stroke="#16120e" stroke-width="3"/></svg>`;

// Says when the connection is gone, and more quietly when it is only slow.
export function Reconnecting({ online, weak = false }: { online: boolean; weak?: boolean }) {
  // A short blip is not worth a banner.
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (online) return setShow(false);
    const timer = setTimeout(() => setShow(true), 700);
    return () => clearTimeout(timer);
  }, [online]);
  if (show) return <p className="offline" role="status">Connection lost. Getting you back in.</p>;
  return weak && online ? <p className="weak" role="status"><Art svg={BARS} />Weak connection</p> : null;
}

// Roughly how wide a name is, in ordinary letters. W and M count nearly double.
export const letters = (name: string) => [...name].reduce((sum, c) => sum + (/[WM@%]/i.test(c) ? 1.75 : c >= 'A' && c <= 'Z' ? 1.15 : 1), 0);

export const nameOf = (state: Seen, id: string | null) => state.players.find(p => p.id === id)?.name ?? '';
export const aliveCount = (state: Seen) => state.players.filter(p => p.alive).length;
