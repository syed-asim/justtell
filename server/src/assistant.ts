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
 * A server can also have the model read messages first (AI_LONG_WORDS: from how many words
 * on; 1 is every message). The rules read a sentence by its words: they keep a long one as
 * new tasks in the words it was said in, and take "remind me an hour before the dentist" for
 * a new task of that name. A model sees the person's tasks and what was just talked about,
 * so it can tell. The rules still run first, every time: they are the answer when the model
 * fails or is slow, and they keep what is the app's own business ("undo", a yes or no to a
 * proposal, an answer to a question they asked) and questions about the list, which they
 * answer at once with the tasks themselves.
 *
 * Two things a model is asked that are not carried out: a plan for today, and how to clear
 * the day of someone who is ill. Those come back as a proposal, checked here against what
 * such a proposal may hold, and wait on the phone for a yes. So do the things to do that
 * a model reads out of a text or a photo somebody shared (foundOffer): new tasks only.
 */
import { MAX_NEW, SWEEP, checkActions, detectLanguage, expandAll, cleanReply, cleanSay, createReplica, factsOf, habitsOf, hasFixedTime, offerActions, planScope, runMessage, toTimeKey, todayKey, type Action, type Context, type DataRecord, type Offer, type Task } from '@justtell/core';
import type { Answer, Mode, TaskForModel } from './ai/index.ts';

export interface MessageRequest {
  id: string; text: string; context: Context; timeZone: string; locale: string | null; language: string; records: DataRecord[];
  /** What a model made of the message. Not trusted: checked against the tasks as they are now. */
  actions?: unknown[] | null;
  /** What a model suggests for the day, to be offered instead of done. Not trusted either. */
  propose?: { kind: Offer['kind']; say?: unknown; actions: unknown } | null;
  /** The task whose reminder the message answers, if the phone named one. */
  about?: string | null;
  /** From how many words on a message that the rules read as new tasks is one for a model. 0 or left out: never. */
  longFrom?: number;
  /** The reply a model wrote along with `actions`. Shown when every action did what it says; never trusted beyond being a line of text. */
  say?: unknown;
  /** The last things said before this message, oldest first: what a model needs to follow the conversation. */
  before?: { who: 'person' | 'you'; text: string; tasks?: string[] }[];
}

/** How many words a message has. Chinese has no spaces between words: there, two characters count as one. */
export function wordCount(text: string): number {
  const han = text.match(/\p{Script=Han}/gu)?.length ?? 0;
  return text.replace(/\p{Script=Han}/gu, ' ').split(/\s+/).filter(Boolean).length + Math.ceil(han / 2);
}

/** What a model is told when it is asked: what about, the moment, and the person's tasks. */
export interface Moment { mode: Exclude<Mode, 'read'>; language: string; today: string; weekday: string; time: string; tasks: TaskForModel[]; /** The task (its id) whose reminder the message answers. */ about?: string | null; /** For a message: the names of the person's categories. */ categories?: string[]; /** For a message: the task (its id) the last message was about. */ recent?: string | null; /** For a message: how many more open tasks there are than the model is shown, when the list is that long. */ more?: number; /** For a message: the language the person wants task titles in, when they chose one. */ titles?: string | null; /** For a message: what is known about the person, unless they switched that off. */ person?: { knows: { id: string; fact: string }[]; usually: string[] }; /** For a message: the last things said, oldest first; a reply with the tasks (their ids) it was about. */ before?: { who: 'person' | 'you'; text: string; tasks?: string[] }[] }

/** The time zone if it is a real one, otherwise UTC. */
export function safeTimeZone(v: unknown): string {
  if (typeof v !== 'string' || !/^[A-Za-z][\w+/-]{0,60}$/.test(v)) return 'UTC';
  try { return new Intl.DateTimeFormat('en', { timeZone: v }).resolvedOptions().timeZone; } catch { return 'UTC'; }
}

/** How much of a list a model is shown: what is open, soonest first, and what was finished lately. */
const MAX_OPEN = 80; const MAX_DONE = 15; const DONE_DAYS = 14;
/** A question about the list is short ("what do I have tomorrow?"). A longer message that the rules took for one usually asks for more, and goes to the model. */
const LOOKUP_WORDS = 12;
/** Notes are shown cut to this: enough for a number, a place, or what a task waits for. */
const MAX_NOTES = 240;

/**
 * What a model sees of a task: the whole of it, as far as it bears on what the person may
 * say next. The notes are part of that: they hold what a task waits for ("just before the
 * flight"), so the job can be finished whenever the missing time is said, days later or in
 * another conversation. What a task doesn't have is left out, not sent as "none": every
 * word here is paid for with each message.
 */
const brief = (t: Task): TaskForModel => ({
  id: t.id, title: t.title, date: t.dueDate, time: t.dueTime, repeats: Boolean(t.repeat), done: t.status === 'completed',
  ...(t.repeat ? { repeat: { freq: t.repeat.freq, every: t.repeat.every, ...(t.repeat.days?.length ? { days: t.repeat.days } : {}), ...(t.repeat.last ? { last: t.repeat.last } : {}), ...(t.repeat.until ? { until: t.repeat.until } : {}), ...(t.repeat.limit ? { limit: t.repeat.limit } : {}) } } : {}),
  ...(t.priority !== 'medium' ? { priority: t.priority } : {}), ...(t.category ? { category: t.category } : {}),
  ...(t.description ? { notes: t.description.replace(/\s+/g, ' ').trim().slice(0, MAX_NOTES) } : {}),
  // The reminder, when it is not simply at the task's own time: minutes before, or -1 for none at all.
  ...(t.status === 'pending' && t.dueDate ? (!t.reminderEnabled ? { remind: -1 } : typeof t.reminderOffset === 'number' && t.reminderOffset > 0 ? { remind: t.reminderOffset } : {}) : {}),
  ...(t.alarmSound ? { alarm: true } : {}),
});
const MAX_CATEGORIES = 20;

/** What a person's tasks show about their days, in plain sentences for a model. Nothing when there are too few tasks to tell. */
function habitLines(tasks: Task[], now: Date): string[] {
  const { hours, lead } = habitsOf(tasks, now);
  return [
    ...(hours ? [`Their tasks are mostly between ${hours.from} and ${hours.to}.`] : []),
    ...(lead ? [`They usually want to be reminded ${lead} minutes before a task.`] : []),
  ];
}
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
  // Finished in the last two weeks: enough to answer "did I pay the rent?" and to tell doing something again from reopening it.
  const since = new Date(Date.now() - DONE_DAYS * 86_400_000).toISOString();
  const done = tasks.filter((t) => t.status === 'completed' && (t.completedAt || '') >= since).sort((a, b) => ((a.completedAt || '') < (b.completedAt || '') ? 1 : -1));
  const shown = [...open.slice(0, MAX_OPEN), ...done.slice(0, MAX_DONE)];
  const subject = about ? tasks.find((t) => t.id === about) : null;
  return (subject && !shown.includes(subject) ? [subject, ...shown] : shown).map(brief);
}

/** The model's actions if every one of them is allowed, otherwise null. */
function allowed(actions: unknown, tasks: Task[], say: unknown = null, facts: string[] = []): Action[] | null {
  try {
    // A group the model named ("everything for today") is picked here, from the whole list.
    const list = checkActions(expandAll(actions, tasks), tasks.map((t) => t.id), undefined, facts);
    // A model that makes a heap of new tasks out of one message has misread it: the rules answer.
    if (list.filter((a) => a.do === 'add').length > MAX_NEW) return null;
    // "I can't tell either", and not a word with it: the rules' own answer says that better, with
    // examples. With words of its own (which of two tasks is meant?) the model's answer stands.
    return list.every((a) => a.do === 'none' && a.why === 'unclear') && !cleanReply(say) ? null : list;
  } catch { return null; }
}

export function answer({ id, text, context, timeZone, locale, language, records, actions = null, propose = null, about = null, longFrom = 0, say = null, before = [] }: MessageRequest) {
  // "Tomorrow at 5" depends on where the person is.
  return inZone(timeZone, () => {
    const replica = createReplica({ language });
    replica.load(records);
    const tasks = replica.engine.getTasks();
    // What is known about the person: what they said about themselves, and what their tasks show. Not when they switched it off.
    const settings = replica.settings();
    const knows = factsOf(settings);
    const person = settings.memory === false ? undefined : { knows: knows.map((f) => ({ id: f.id, fact: f.text })), usually: habitLines(tasks, new Date()) };
    const checked = actions ? allowed(actions, tasks, say, knows.map((f) => f.id)) : null;
    const subject = about && tasks.some((t) => t.id === about) ? about : null;
    // Deleting more than one task, or changing more than a handful at once, on the strength of one
    // sentence that may have been misheard: shown first, and done on a yes. The rules ask the same.
    const touched = new Set((checked || []).flatMap((a) => ('id' in a && a.do !== 'draft' ? [a.id] : []))).size;
    const sweep = Boolean(checked) && (checked!.filter((a) => a.do === 'delete').length > 1 || touched > SWEEP);
    const result = checked && !sweep ? runMessage({ replica, id, actions: checked, inWords: say, context, locale })
      : runMessage({ replica, id, text, context, locale, propose: sweep ? { kind: 'changes', actions: checked } : propose, about: subject });
    const now = new Date();
    // What a model could help with: a message the rules didn't understand, one about the whole
    // day, or an answer to a reminder that the rules could only keep as a new task. And, on a
    // server that asks for it, every message of some length that is not the app's own business
    // and not a plain question about the list (see the top of this file).
    let moment: Moment | null = null;
    if (!checked && !propose) {
      const about = result.intent ? dayTasks(result.intent, tasks, now) : null;
      const lookup = result.reply.queries.length > 0 && !result.reply.log.length && wordCount(text) <= LOOKUP_WORDS;
      // A very long list is not shown whole. The model is told how much it does not see, so that it never says "all" of a part.
      const hidden = Math.max(0, tasks.filter((t) => t.status === 'pending').length - MAX_OPEN);
      const first = longFrom > 0 && wordCount(text) >= longFrom && !result.own && !lookup;
      // The task the last message was about, as the phone remembers it: what "it" most likely means.
      const last = (context as { lastTaskId?: unknown } | null)?.lastTaskId;
      const recent = typeof last === 'string' && last !== subject && tasks.some((t) => t.id === last) ? last : null;
      if (result.intent && about) moment = momentOf(result.intent, result.reply.lang, about, now);
      else if (result.unclear || result.loose || first) moment = { ...momentOf('message', language, forModel(tasks, subject || recent), now), about: subject, recent, before, ...(hidden > 0 ? { more: hidden } : {}), ...(settings.taskLanguage ? { titles: settings.taskLanguage } : {}), ...(person ? { person } : {}), categories: replica.engine.getCategories().map((x) => x.name).slice(0, MAX_CATEGORIES) };
    }
    return { ...result, moment, byModel: Boolean(checked) };
  });
}

/**
 * Words the person is likely to say, for speech to text: the names on their list. What is
 * coming soonest counts most, then what they finished lately, then their categories. Most
 * likely last: Whisper keeps the end of a hint that is too long, and the end weighs most.
 * Null when there is nothing on the list.
 */
export function speechHint(records: DataRecord[], language: string, max = 600): string | null {
  const replica = createReplica({ language });
  replica.load(records);
  const tasks = replica.engine.getTasks();
  const since = new Date(Date.now() - DONE_DAYS * 86_400_000).toISOString();
  const open = tasks.filter((t) => t.status === 'pending').sort((a, b) => ((a.dueDate || '9999') < (b.dueDate || '9999') ? -1 : (a.dueDate || '9999') > (b.dueDate || '9999') ? 1 : a.createdAt < b.createdAt ? 1 : -1));
  const done = tasks.filter((t) => t.status === 'completed' && (t.completedAt || '') >= since).sort((a, b) => ((a.completedAt || '') < (b.completedAt || '') ? 1 : -1));
  const names = [...open, ...done].map((t) => t.title).concat(replica.engine.getCategories().map((c) => c.name));
  const seen = new Set<string>(); const kept: string[] = []; let length = 0;
  for (const raw of names) {
    // A separator inside a name would split it in two on the other side.
    const name = raw.replace(/[,،、;\n]+/g, ' ').replace(/\s+/g, ' ').trim();
    const key = name.toLocaleLowerCase();
    if (!name || seen.has(key) || length + name.length + 2 > max) continue;
    seen.add(key); kept.push(name); length += name.length + 2;
  }
  return kept.length ? `${kept.reverse().join(', ')}.` : null;
}

/**
 * The languages a person speaks, as far as the app can tell, most likely first: the one they
 * want their tasks in, the app's, the ones their last messages were in, and the ones their
 * phone is set up for. English last of all, because so many mix it in. Speech to text uses
 * this to choose when it is unsure, and between Urdu and Hindi, which sound the same.
 */
export function speechLanguages(records: DataRecord[], appLanguage: string, phone: string[] = []): string[] {
  const replica = createReplica({ language: appLanguage });
  replica.load(records);
  const settings = replica.settings();
  const app = settings.language || appLanguage;
  const said = new Map<string, number>();
  for (const m of replica.messages().filter((x) => x.role === 'user').slice(-30)) {
    const { lang } = detectLanguage(m.text, app);
    if (lang && lang !== 'roman') said.set(lang, (said.get(lang) || 0) + 1);
  }
  const spoken = [...said].sort((a, b) => b[1] - a[1]).map(([code]) => code);
  const all = [settings.taskLanguage, app, ...spoken, ...phone, 'en'].filter((c): c is string => typeof c === 'string' && /^[a-z]{2,3}$/.test(c));
  return [...new Set(all)].slice(0, 8);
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
export function readMoment({ timeZone, language, titles = null }: Pick<MessageRequest, 'timeZone' | 'language'> & { titles?: string | null }): Pick<Moment, 'language' | 'today' | 'weekday' | 'time' | 'titles'> {
  return inZone(timeZone, () => { const now = new Date(); return { language, today: todayKey(now), weekday: WEEKDAYS[now.getDay()]!, time: toTimeKey(now), ...(titles ? { titles } : {}) }; });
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
