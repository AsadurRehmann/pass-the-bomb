import type { ComponentType } from 'react';
import type { TaskKind } from '../../../shared/messages.ts';
import type { TaskProps } from './tools.ts';
import { Balloon } from './Balloon.tsx';
import { Feed } from './Feed.tsx';
import { Fly } from './Fly.tsx';
import { Popups } from './Popups.tsx';
import { Runaway } from './Runaway.tsx';
import { Stroop } from './Stroop.tsx';
import { Terms } from './Terms.tsx';
import { Wires } from './Wires.tsx';

// name is for the practice page. won and lost are what the stamp says.
type Task = { play: ComponentType<TaskProps>; name: string; won: string; lost: string };

export const TASKS: Record<TaskKind, Task> = {
  runaway: { play: Runaway, name: 'Runaway button', won: 'Caught', lost: 'Missed' },
  stroop: { play: Stroop, name: 'Ink trap', won: 'Correct', lost: 'Wrong' },
  terms: { play: Terms, name: 'Small print', won: 'Agreed', lost: 'Tricked' },
  balloon: { play: Balloon, name: 'Balloon', won: 'Perfect', lost: 'Burst' },
  popups: { play: Popups, name: "Don't touch", won: 'Ignored', lost: 'Touched' },
  wires: { play: Wires, name: 'Cut a wire', won: 'Snipped', lost: 'Zapped' },
  feed: { play: Feed, name: 'Feeding time', won: 'Eaten', lost: 'Rejected' },
  fly: { play: Fly, name: 'Swat the fly', won: 'Swatted', lost: 'Revolting' },
};
