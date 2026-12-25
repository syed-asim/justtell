/**
 * Turns a message into changes and a reply.
 *
 * The built-in rule engine comes first: the same code the phone uses offline. When the
 * server has a model (see ai/index.ts) and the rules did not understand a message, the
 * model is asked what it means. It answers with actions from a fixed list, which are
 * checked here and carried out by the same task engine, so whatever a message changed can
 * be undone either way. Speech needs only a new endpoint that returns text for this one.
 */
import { checkActions, createReplica, runMessage, toTimeKey, todayKey, type Action, type Context, type DataRecord, type Task } from '@justtell/core';
import type { TaskForModel } from './ai/index.ts';

export interface MessageRequest {
  id: string; text: string; context: Context; timeZone: string; locale: string | null; language: string; records: DataRecord[];
  /** What a model made of the message. Not trusted: checked against the tasks as they are now. */
  actions?: unknown[] | null;
}

/** What a model is told when it is asked about a message: the moment, and the person's tasks. */
export interface Moment { today: string; weekday: string; time: string; tasks: TaskForModel[] }

/** The time zone if it is a real one, otherwise UTC. */
export function safeTimeZone(v: unknown): string {
  if (typeof v !== 'string' || !/^[A-Za-z][\w+/-]{0,60}$/.test(v)) return 'UTC';
  try { return new Intl.DateTimeFormat('en', { timeZone: v }).resolvedOptions().timeZone; } catch { return 'UTC'; }
}

const MAX_OPEN = 80; const MAX_DONE = 10;
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** The tasks a model gets to see: what is open (soonest first), and the last few finished ones. */
function forModel(tasks: Task[]): TaskForModel[] {
  const brief = (t: Task): TaskForModel => ({ id: t.id, title: t.title, date: t.dueDate, time: t.dueTime, repeats: Boolean(t.repeat), done: t.status === 'completed' });
  const open = tasks.filter((t) => t.status === 'pending').sort((a, b) => (a.dueDate || '9999') < (b.dueDate || '9999') ? -1 : (a.dueDate || '9999') > (b.dueDate || '9999') ? 1 : a.createdAt < b.createdAt ? 1 : -1);
  const done = tasks.filter((t) => t.status === 'completed').sort((a, b) => ((a.completedAt || '') < (b.completedAt || '') ? 1 : -1));
  return [...open.slice(0, MAX_OPEN), ...done.slice(0, MAX_DONE)].map(brief);
}

/** The model's actions if every one of them is allowed, otherwise null. */
function allowed(actions: unknown, tasks: Task[]): Action[] | null {
  try {
    const list = checkActions(actions, tasks.map((t) => t.id));
    // "I can't tell either": the rules' own answer says that better, with examples.
    return list.every((a) => a.do === 'none' && a.why === 'unclear') ? null : list;
  } catch { return null; }
}

export function answer({ id, text, context, timeZone, locale, language, records, actions = null }: MessageRequest) {
  // "Tomorrow at 5" depends on where the person is. Everything between these lines runs
  // without waiting for anything, so no other request can see this setting.
  const before = process.env.TZ;
  process.env.TZ = timeZone;
  try {
    const replica = createReplica({ language });
    replica.load(records);
    const tasks = replica.engine.getTasks();
    const checked = actions ? allowed(actions, tasks) : null;
    const result = checked ? runMessage({ replica, id, actions: checked, context, locale }) : runMessage({ replica, id, text, context, locale });
    const now = new Date();
    const moment: Moment | null = result.unclear && !checked ? { today: todayKey(now), weekday: WEEKDAYS[now.getDay()]!, time: toTimeKey(now), tasks: forModel(tasks) } : null;
    return { ...result, moment, byModel: Boolean(checked) };
  } finally {
    if (before === undefined) delete process.env.TZ; else process.env.TZ = before;
  }
}
