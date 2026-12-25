/**
 * Turns a message into changes and a reply.
 *
 * The built-in rule engine comes first: the same code the phone uses offline. When the
 * server has a model (see ai/index.ts) and the rules did not understand a message, the
 * model is asked what it means. It answers with actions from a fixed list, which are
 * checked here and carried out by the same task engine, so whatever a message changed can
 * be undone either way. Speech comes in as text too: a recording is turned into words
 * first (speech.ts), and the phone sends those as a message.
 *
 * Two things a model is asked that are not carried out: a plan for today, and how to clear
 * the day of someone who is ill. Those come back as a proposal, checked here against what
 * such a proposal may hold, and wait on the phone for a yes. So do the things to do that
 * a model reads out of a text or a photo somebody shared (foundOffer): new tasks only.
 */
import { checkActions, cleanSay, createReplica, hasFixedTime, offerActions, planScope, runMessage, toTimeKey, todayKey, type Action, type Context, type DataRecord, type Offer, type Task } from '@justtell/core';
import type { Answer, Mode, TaskForModel } from './ai/index.ts';

export interface MessageRequest {
  id: string; text: string; context: Context; timeZone: string; locale: string | null; language: string; records: DataRecord[];
  /** What a model made of the message. Not trusted: checked against the tasks as they are now. */
  actions?: unknown[] | null;
  /** What a model suggests for the day, to be offered instead of done. Not trusted either. */
  propose?: { kind: Offer['kind']; say?: unknown; actions: unknown } | null;
  /** The task whose reminder the message answers, if the phone named one. */
  about?: string | null;
}

/** What a model is told when it is asked: what about, the moment, and the person's tasks. */
export interface Moment { mode: Exclude<Mode, 'read'>; language: string; today: string; weekday: string; time: string; tasks: TaskForModel[]; /** The task (its id) whose reminder the message answers. */ about?: string | null }

/** The time zone if it is a real one, otherwise UTC. */
export function safeTimeZone(v: unknown): string {
  if (typeof v !== 'string' || !/^[A-Za-z][\w+/-]{0,60}$/.test(v)) return 'UTC';
  try { return new Intl.DateTimeFormat('en', { timeZone: v }).resolvedOptions().timeZone; } catch { return 'UTC'; }
}

const MAX_OPEN = 80; const MAX_DONE = 10;

const brief = (t: Task): TaskForModel => ({ id: t.id, title: t.title, date: t.dueDate, time: t.dueTime, repeats: Boolean(t.repeat), done: t.status === 'completed' });
const MAX_DAY = 40;
/**
 * A day's tasks in the order a person would read them: what has a time first, by time. A
 * time that an earlier plan suggested is left out: for the model that task has none yet.
 */
const byTime = (tasks: Task[]) => tasks.map((t) => ({ ...brief(t), time: hasFixedTime(t) ? t.dueTime : null, at: t.createdAt }))
  .sort((a, b) => ((a.time || '99') < (b.time || '99') ? -1 : (a.time || '99') > (b.time || '99') ? 1 : a.at < b.at ? -1 : 1)).slice(0, MAX_DAY).map(({ at: _, ...t }) => t);

/** What a model sees when it is asked about the day, or null when there is nothing in it to suggest about. */
function dayTasks(mode: 'plan' | 'sick', tasks: Task[], now: Date): TaskForModel[] | null {
  if (mode === 'plan') { const { due, free } = planScope(tasks, now); return free.length ? byTime(due) : null; }
  const today = tasks.filter((t) => t.status === 'pending' && t.dueDate === todayKey(now));
  return today.length ? byTime(today) : null;
}

/** Runs something with the clock set to where the person is. Nothing in it may wait for anything, so no other request can see this setting. */
function inZone<T>(timeZone: string, fn: () => T): T {
  const before = process.env.TZ;
  process.env.TZ = timeZone;
  try { return fn(); } finally { if (before === undefined) delete process.env.TZ; else process.env.TZ = before; }
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const momentOf = (mode: Moment['mode'], language: string, tasks: TaskForModel[], now: Date): Moment => ({ mode, language, today: todayKey(now), weekday: WEEKDAYS[now.getDay()]!, time: toTimeKey(now), tasks });

/** The tasks a model gets to see: what is open (soonest first), and the last few finished ones. `about`: a task that has to be among them. */
function forModel(tasks: Task[], about: string | null = null): TaskForModel[] {
  const open = tasks.filter((t) => t.status === 'pending').sort((a, b) => (a.dueDate || '9999') < (b.dueDate || '9999') ? -1 : (a.dueDate || '9999') > (b.dueDate || '9999') ? 1 : a.createdAt < b.createdAt ? 1 : -1);
  const done = tasks.filter((t) => t.status === 'completed').sort((a, b) => ((a.completedAt || '') < (b.completedAt || '') ? 1 : -1));
  const shown = [...open.slice(0, MAX_OPEN), ...done.slice(0, MAX_DONE)];
  const subject = about ? tasks.find((t) => t.id === about) : null;
  return (subject && !shown.includes(subject) ? [subject, ...shown] : shown).map(brief);
}

/** The model's actions if every one of them is allowed, otherwise null. */
function allowed(actions: unknown, tasks: Task[]): Action[] | null {
  try {
    const list = checkActions(actions, tasks.map((t) => t.id));
    // "I can't tell either": the rules' own answer says that better, with examples.
    return list.every((a) => a.do === 'none' && a.why === 'unclear') ? null : list;
  } catch { return null; }
}

export function answer({ id, text, context, timeZone, locale, language, records, actions = null, propose = null, about = null }: MessageRequest) {
  // "Tomorrow at 5" depends on where the person is.
  return inZone(timeZone, () => {
    const replica = createReplica({ language });
    replica.load(records);
    const tasks = replica.engine.getTasks();
    const checked = actions ? allowed(actions, tasks) : null;
    const subject = about && tasks.some((t) => t.id === about) ? about : null;
    const result = checked ? runMessage({ replica, id, actions: checked, context, locale }) : runMessage({ replica, id, text, context, locale, propose, about: subject });
    const now = new Date();
    // What a model could help with: a message the rules didn't understand, one about the whole
    // day, or an answer to a reminder that the rules could only keep as a new task.
    let moment: Moment | null = null;
    if (!checked && !propose) {
      const about = result.intent ? dayTasks(result.intent, tasks, now) : null;
      if (result.intent && about) moment = momentOf(result.intent, result.reply.lang, about, now);
      else if (result.unclear || result.loose) moment = { ...momentOf('message', language, forModel(tasks, subject), now), about: subject };
    }
    return { ...result, moment, byModel: Boolean(checked) };
  });
}

/** For a plan nobody typed a message for: what to ask a model, or null when today holds nothing to plan. */
export function planMoment({ timeZone, language, records }: Pick<MessageRequest, 'timeZone' | 'language' | 'records'>): Moment | null {
  return inZone(timeZone, () => {
    const replica = createReplica({ language });
    replica.load(records);
    const now = new Date();
    const about = dayTasks('plan', replica.engine.getTasks(), now);
    return about ? momentOf('plan', language, about, now) : null;
  });
}

/** A model's plan as a proposal for the phone to keep: only what a plan may hold, or null when nothing of it is left. */
export function planOffer({ timeZone, language, records }: Pick<MessageRequest, 'timeZone' | 'language' | 'records'>, got: Answer): { kind: 'plan'; say: string; actions: Action[] } | null {
  return inZone(timeZone, () => {
    const replica = createReplica({ language });
    replica.load(records);
    const actions = offerActions('plan', got.actions, replica.engine.getTasks());
    return actions.length ? { kind: 'plan', say: cleanSay(got.say), actions } : null;
  });
}

/** For reading a shared text or photo: the day and the time where the person is. */
export function readMoment({ timeZone, language }: Pick<MessageRequest, 'timeZone' | 'language'>): Pick<Moment, 'language' | 'today' | 'weekday' | 'time'> {
  return inZone(timeZone, () => { const now = new Date(); return { language, today: todayKey(now), weekday: WEEKDAYS[now.getDay()]!, time: toTimeKey(now) }; });
}

/**
 * What a model read out of a text or a photo as a proposal for the phone to keep: new tasks
 * only, each checked by itself, so that one line the model got wrong doesn't cost the rest.
 * Null when nothing of it is left.
 */
export function foundOffer(timeZone: string, found: unknown[]): { kind: 'found'; actions: Action[] } | null {
  return inZone(timeZone, () => {
    const now = new Date();
    const actions = offerActions('found', found.flatMap((a) => offerActions('found', [a], [], now)), [], now);
    return actions.length ? { kind: 'found', actions } : null;
  });
}
