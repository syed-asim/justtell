/** Works out which notifications the phone should have waiting. No phone code here, so it can be tested. */
import { formatDueLabel, formatNumber, formatTime, nextOccurrence, plural, translate, type MorningMessage, type Repeat, type Task } from '@justtell/core';

export interface Planned { id: string; taskId: string; at: number; title: string; body: string; alarm: boolean; /** The morning message for this day, not a task's reminder. */ morning?: string }
export interface Snooze { taskId: string; at: number }

/** iPhones keep at most 64 waiting notifications per app. */
export const MAX_PLANNED = 60;
const FOLLOW_UPS = 5;
const COMING = 4;
const AHEAD = 60 * 86_400_000;

/** Short and stable, so an unchanged notification isn't scheduled again. */
function signature(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

/** Days from one date to another, so a reminder keeps its distance from the due date. */
const shift = (from: string, to: string) => {
  const [a, b] = [from, to].map((k) => { const [y, m, d] = k.split('-').map(Number); return [y!, m! - 1, d!] as const; }) as [readonly [number, number, number], readonly [number, number, number]];
  return Math.round((Date.UTC(...b) - Date.UTC(...a)) / 86_400_000);
};

export function planReminders(tasks: Task[], { now, language, snoozes = [] }: { now: number; language: string; snoozes?: Snooze[] }): Planned[] {
  const plan: Planned[] = [];
  const add = (task: Task, at: number, when: { dueDate: string | null; dueTime: string | null }) => {
    if (at <= now || at > now + AHEAD) return;
    const body = when.dueDate ? translate(language, 'notify.due', { when: formatDueLabel(when, new Date(at)) }) : translate(language, 'notify.now');
    plan.push({ id: `jt|${task.id}|${at}|${signature(`${task.title}|${body}|${task.alarmSound}`)}`, taskId: task.id, at, title: task.title, body, alarm: task.alarmSound });
  };
  /** The reminder itself and, if the person asked to be reminded until it's done, a few more. */
  const addWithFollowUps = (task: Task, at: number, when: { dueDate: string | null; dueTime: string | null }, until = Infinity) => {
    add(task, at, when);
    if (task.alertRepeat > 0) for (let i = 1; i <= FOLLOW_UPS; i++) { const next = at + i * task.alertRepeat * 60_000; if (next < until) add(task, next, when); }
  };

  for (const task of tasks) {
    if (task.status !== 'pending' || !task.reminderEnabled || !task.reminderAt) continue;
    const first = Date.parse(task.reminderAt);
    // A repeating task keeps reminding on its next days, even if this one is never ticked off.
    const times: { at: number; dueDate: string | null }[] = [{ at: first, dueDate: task.dueDate }];
    const rule = task.repeat as Repeat | null;
    if (rule && task.dueDate && rule.from === 'schedule') {
      let date: string | null = task.dueDate;
      const left = rule.limit ? rule.limit - (rule.count || 0) - 1 : Infinity;
      for (let i = 0, found = 0; i < Math.min(left, 400) && found < COMING; i++) {
        date = nextOccurrence(rule, date);
        if (!date || (rule.until && date > rule.until)) break;
        const at = new Date(first);
        at.setDate(at.getDate() + shift(task.dueDate, date)); // the same time of day, also when the clocks change
        if (at.getTime() > now) found++;
        times.push({ at: at.getTime(), dueDate: date });
      }
    }
    times.forEach((t, i) => addWithFollowUps(task, t.at, { dueDate: t.dueDate, dueTime: task.dueTime }, times[i + 1]?.at));
  }
  for (const s of snoozes) {
    const task = tasks.find((t) => t.id === s.taskId && t.status === 'pending');
    if (task) add(task, s.at, task);
  }
  const seen = new Set<string>();
  return plan.sort((a, b) => a.at - b.at).filter((p) => !seen.has(p.id) && seen.add(p.id)).slice(0, MAX_PLANNED);
}

/**
 * The morning message as a notification: how much the day holds, what comes first, and the
 * offer to plan it. Only the next one is kept ready; it is worked out again whenever the tasks
 * change or the app is opened, so what it says is as the app last knew it.
 */
export function planMorning(message: MorningMessage | null, { now, language }: { now: number; language: string }): Planned | null {
  if (!message || message.at.getTime() <= now) return null;
  const title = plural(language, 'notify.morning', message.n, { n: formatNumber(message.n, language) });
  const first = message.first?.dueTime ? translate(language, 'today.first', { title: message.first.title, time: formatTime(message.first.dueTime) }) : '';
  const body = [first, translate(language, 'notify.morningAsk')].filter(Boolean).join(' ');
  return { id: `jt|morning|${message.day}|${signature(`${title}|${body}`)}`, taskId: '', at: message.at.getTime(), title, body, alarm: false, morning: message.day };
}

/** What a tap or an answer on a notification asks for. */
export type Wish =
  | { do: 'say'; text: string; about: string | null }
  | { do: 'done' | 'snooze' | 'open'; taskId: string }
  | { do: 'home' };

/**
 * Reads the answer to a notification. Typed words are told to the assistant: about the task,
 * when a task's reminder was answered. "Plan my day" on the morning message says just that.
 * `pending`: whether the task is still open; a finished one has nothing left to do or snooze.
 */
export function wishOf(answer: { action: string; text?: string | null; taskId?: string | null; morning?: string | null }, { pending, planWords }: { pending: boolean; planWords: string }): Wish | null {
  const said = answer.action === 'tell' ? (answer.text || '').trim() : '';
  if (answer.morning) return said ? { do: 'say', text: said, about: null } : answer.action === 'plan' ? { do: 'say', text: planWords, about: null } : { do: 'home' };
  if (!answer.taskId) return null;
  if (said) return { do: 'say', text: said, about: pending ? answer.taskId : null };
  if (!pending) return null;
  return { do: answer.action === 'done' ? 'done' : answer.action === 'snooze' ? 'snooze' : 'open', taskId: answer.taskId };
}
