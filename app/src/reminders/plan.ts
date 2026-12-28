/** Works out which notifications the phone should have waiting. No phone code here, so it can be tested. */
import { combineDateTime, formatDueLabel, formatNumber, formatTime, nextOccurrence, nextSlot, plural, translate, type Client, type MorningMessage, type Repeat, type Task } from '@justtell/core';

export interface Planned { id: string; taskId: string; at: number; title: string; body: string; alarm: boolean; /** The morning message for this day, not a task's reminder. */ morning?: string }
export interface Snooze { taskId: string; at: number }

/** iPhones keep at most 64 waiting notifications per app. */
export const MAX_PLANNED = 60;
const FOLLOW_UPS = 5;
const COMING = 4;
/** An hourly task: enough of its next times to last the day, also when the app is not opened again. */
const COMING_HOURLY = 12;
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
    const times: { at: number; dueDate: string | null; dueTime?: string }[] = [{ at: first, dueDate: task.dueDate }];
    const rule = task.repeat as Repeat | null;
    const due = rule?.freq === 'hour' && task.dueDate && task.dueTime ? combineDateTime(task.dueDate, task.dueTime) : null;
    if (rule && due && rule.from === 'schedule') {
      // Every so many hours: the times that follow this one, each as long before its own time as this reminder is.
      const lead = due.getTime() - first;
      let slot = { date: task.dueDate!, time: task.dueTime! };
      const left = rule.limit ? rule.limit - (rule.count || 0) - 1 : Infinity;
      for (let i = 0, found = 0; i < Math.min(left, 200) && found < COMING_HOURLY; i++) {
        slot = nextSlot(rule, slot.date, slot.time);
        if (rule.until && slot.date > rule.until) break;
        const at = combineDateTime(slot.date, slot.time)!.getTime() - lead;
        if (at > now) found++;
        times.push({ at, dueDate: slot.date, dueTime: slot.time });
      }
    } else if (rule && rule.freq !== 'hour' && task.dueDate && rule.from === 'schedule') {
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
    times.forEach((t, i) => addWithFollowUps(task, t.at, { dueDate: t.dueDate, dueTime: t.dueTime ?? task.dueTime }, times[i + 1]?.at));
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

/** An answer to a notification: which one, which button, and what was typed. */
export interface Answer {
  id: string; action: string; text: string | null; taskId: string | null; morning: string | null;
  /** The notification was the assistant's reply to an earlier typed answer. */
  reply: boolean;
}

/**
 * Reads an answer as the phone hands it over. The open app gets the notification's data
 * unpacked; the background task on Android gets it still as text. Null for a notification
 * that isn't one of ours.
 */
export function readAnswer(raw: unknown): Answer | null {
  const r = raw as { actionIdentifier?: unknown; userText?: unknown; notification?: { request?: { identifier?: unknown; content?: { data?: unknown; dataString?: unknown } | null } | null } | null } | null;
  const request = r?.notification?.request;
  if (!r || typeof r.actionIdentifier !== 'string' || !request || typeof request.identifier !== 'string') return null;
  let data: unknown = request.content?.data;
  if ((!data || typeof data !== 'object') && typeof request.content?.dataString === 'string') {
    try { data = JSON.parse(request.content.dataString); } catch { data = null; }
  }
  const d = (data && typeof data === 'object' ? data : {}) as { taskId?: unknown; morning?: unknown; reply?: unknown };
  const taskId = typeof d.taskId === 'string' && d.taskId ? d.taskId : null;
  const morning = typeof d.morning === 'string' && d.morning ? d.morning : null;
  const reply = d.reply === true;
  if (!taskId && !morning && !reply) return null;
  return { id: request.identifier, action: r.actionIdentifier, text: typeof r.userText === 'string' ? r.userText : null, taskId, morning, reply };
}

/** What a tap or an answer on a notification asks for. */
export type Wish =
  | { do: 'say'; text: string; about: string | null }
  | { do: 'done' | 'snooze' | 'open'; taskId: string }
  | { do: 'home' };

/**
 * Reads the answer to a notification. Typed words are told to the assistant: about the task,
 * when a task's reminder was answered. "Plan my day" on the morning message says just that.
 * A tap on the assistant's reply shows the first screen, where the same answer stands.
 * `pending`: whether the task is still open; a finished one has nothing left to do or snooze.
 */
export function wishOf(answer: { action: string; text?: string | null; taskId?: string | null; morning?: string | null; reply?: boolean }, { pending, planWords }: { pending: boolean; planWords: string }): Wish | null {
  const said = answer.action === 'tell' ? (answer.text || '').trim() : '';
  if (answer.reply) return { do: 'home' };
  if (answer.morning) return said ? { do: 'say', text: said, about: null } : answer.action === 'plan' ? { do: 'say', text: planWords, about: null } : { do: 'home' };
  if (!answer.taskId) return null;
  if (said) return { do: 'say', text: said, about: pending ? answer.taskId : null };
  if (!pending) return null;
  return { do: answer.action === 'done' ? 'done' : answer.action === 'snooze' ? 'snooze' : 'open', taskId: answer.taskId };
}

/** Whether this answer is new. The phone can hand the same one over twice: to the background task, and again when the app is next opened. */
export function firstTime(key: string, store: { get(key: string): string | null; set(key: string, value: string | null): void }): boolean {
  let seen: string[] = [];
  try { const list: unknown = JSON.parse(store.get('answered') || '[]'); if (Array.isArray(list)) seen = list.filter((x): x is string => typeof x === 'string'); } catch { /* start again */ }
  if (seen.includes(key)) return false;
  store.set('answered', JSON.stringify([...seen, key].slice(-40)));
  return true;
}

/** What carrying out an answer needs from the phone. `open` and `home` are there only while the app's screens are. */
export interface Phone {
  dismiss(id: string): void;
  snooze(taskId: string, at: number): void;
  /** Shows what the assistant made of a typed answer, as a notification. */
  show(reply: { title: string; body: string }): Promise<void>;
  open?(taskId: string): void;
  home?(): void;
}

/**
 * Carries out what was answered on a notification: done, later, or words for the assistant.
 * `quiet`: the app is not in front, so the assistant's reply comes back as a notification too.
 * Returns the wish it carried out, or null when there was nothing to do.
 */
export async function carryOut(client: Pick<Client, 'tasks' | 'settings' | 'sendMessage'>, answer: Answer, { language, phone, quiet, now = Date.now() }: { language: string; phone: Phone; quiet: boolean; now?: number }): Promise<Wish | null> {
  phone.dismiss(answer.id);
  const wish = wishOf(answer, { pending: client.tasks.getTask(answer.taskId || '')?.status === 'pending', planWords: translate(language, 'ex.plan') });
  if (!wish) return null;
  if (wish.do === 'home') phone.home?.();
  else if (wish.do === 'open') phone.open?.(wish.taskId);
  else if (wish.do === 'done') client.tasks.completeTask(wish.taskId);
  else if (wish.do === 'snooze') phone.snooze(wish.taskId, now + client.settings().snoozeMinutes * 60_000);
  else if (wish.do === 'say') {
    // The answer shows on the first screen, like any other message, with its Undo.
    phone.home?.();
    const reply = await client.sendMessage(wish.text, wish.about ? { about: wish.about } : {});
    if (quiet && reply?.text) await phone.show({ title: translate(language, 'today.youSaid', { text: wish.text }), body: reply.text.slice(0, 500) });
  }
  return wish;
}
