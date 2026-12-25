/** What the first screen shows: today's tasks, what is left from earlier days, and what has no day yet. */
import { toDateKey, toTimeKey, todayKey, type Task } from '@justtell/core';

export interface Today {
  /** Open tasks for today: those with a time first, in order. */
  open: Task[];
  /** Finished today, the latest last. */
  done: Task[];
  /** Open tasks from days before today, the most recent day first. */
  earlier: Task[];
  /** Open tasks nobody gave a day, the newest first. */
  noDay: Task[];
  /** The next one today that has a time still ahead. */
  next: Task | null;
}

const text = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export function todayOf(tasks: Task[], now: Date): Today {
  const today = todayKey(now);
  const clock = toTimeKey(now);
  const pending = tasks.filter((x) => x.status === 'pending');
  const open = pending.filter((x) => x.dueDate === today).sort((a, b) => text(a.dueTime || '99', b.dueTime || '99') || text(a.createdAt, b.createdAt));
  return {
    open,
    done: tasks.filter((x) => x.status === 'completed' && x.completedAt && toDateKey(new Date(x.completedAt)) === today).sort((a, b) => text(a.completedAt!, b.completedAt!)),
    earlier: pending.filter((x) => x.dueDate && x.dueDate < today).sort((a, b) => text(b.dueDate!, a.dueDate!) || text(a.dueTime || '99', b.dueTime || '99')),
    noDay: pending.filter((x) => !x.dueDate).sort((a, b) => text(b.createdAt, a.createdAt)),
    next: open.find((x) => x.dueTime && x.dueTime >= clock) || null,
  };
}

/** The reply to show at the top: the newest one, while it is still fresh enough to be answered ("no, 4pm"). */
export const FRESH_MS = 10 * 60_000;
export function freshReply<M extends { role: string; createdAt: string }>(messages: M[], now: number): M | null {
  const last = messages.at(-1);
  if (!last || last.role !== 'assistant') return null;
  const age = now - Date.parse(last.createdAt);
  return age < FRESH_MS && age > -FRESH_MS ? last : null;
}
