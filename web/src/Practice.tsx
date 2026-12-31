import { useEffect, useRef, useState } from 'react';
import type { TaskKind } from '../../shared/messages.ts';
import { TASKS } from './tasks/index.ts';
import { RunTask } from './tasks/Run.tsx';

const KINDS = Object.keys(TASKS) as TaskKind[];
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
type Try = { kind: TaskKind; seed: number };

// Any task, as often as you like. No room, no server, nothing at stake.
export function Practice() {
  const [now, setNow] = useState<Try | null>(null);
  const [best, setBest] = useState<Partial<Record<TaskKind, number>>>({});
  const begin = (kind: TaskKind) => setNow({ kind, seed: 1 + Math.floor(Math.random() * 1e6) });
  if (now) return <Attempt key={now.seed} {...now} onLeave={() => setNow(null)} onAgain={() => begin(now.kind)} onNext={() => begin(KINDS[(KINDS.indexOf(now.kind) + 1) % KINDS.length]!)} onTime={ms => setBest(b => ({ ...b, [now.kind]: Math.min(ms, b[now.kind] ?? Infinity) }))} />;
  return (
    <main className="choose practice">
      <header><h1 className="shout cut">Practice</h1><button className="press" onClick={() => { location.hash = ''; }}>Home</button></header>
      <div className="victims">
        {KINDS.map(kind => <button key={kind} onClick={() => begin(kind)}>{TASKS[kind].name}<small>{best[kind] ? `Best ${seconds(best[kind])}` : 'Not tried'}</small></button>)}
      </div>
    </main>
  );
}

function Attempt({ kind, seed, onLeave, onAgain, onNext, onTime }: Try & { onLeave: () => void; onAgain: () => void; onNext: () => void; onTime: (ms: number) => void }) {
  const [took, setTook] = useState<number | null>(null);
  const [slips, setSlips] = useState(0);
  const began = useRef(0);
  useEffect(() => { began.current = performance.now(); }, []);
  if (took !== null) return (
    <main className="choose practice result">
      <header><h1 className="shout cut">{seconds(took)}</h1></header>
      <p>{TASKS[kind].name}. {slips === 0 ? 'No slips.' : slips === 1 ? 'One slip.' : `${slips} slips.`}</p>
      <div className="victims"><button onClick={onAgain}>Again</button><button onClick={onNext}>Next task</button><button onClick={onLeave}>All tasks</button></div>
    </main>
  );
  return (
    <main className={`holding practice ${kind}`}>
      <div className="head"><h1 className="shout cut"><span>Practice</span></h1><button className="press" onClick={onLeave}>Stop</button></div>
      <RunTask kind={kind} seed={seed} mood={1} danger={0} onSlip={() => setSlips(n => n + 1)} onDone={() => { const ms = performance.now() - began.current; setTook(ms); onTime(ms); }} />
    </main>
  );
}
