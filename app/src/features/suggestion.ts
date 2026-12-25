/** A suggestion that waits for a yes (a plan for the day, clearing a sick day, tasks found in a text or a photo), as the lines a person reads. */
import { formatDueLabel, formatTime, hasFixedTime, relativeDayLabel, repeatLabel, todayKey, translate, type Offer, type Task } from '@justtell/core';

export interface Line {
  key: string;
  /** Its place among the suggestion's actions, to leave it out. Null: a fixed appointment, shown only so the plan makes sense. */
  index: number | null;
  icon: 'clock' | 'move' | 'message' | 'plus' | 'check' | 'undo' | 'trash' | 'edit' | 'repeat';
  title: string;
  /** What it becomes: a time, a day, "a message to send". */
  to: string;
  /** The assistant chose this itself: shown dotted. */
  guessed: boolean;
  /** The text of a message written for the person to send, or the words a found task came from. */
  more: string;
  /** `more` is words from the shared text or photo. */
  quote: boolean;
  /** The words could not be read for certain: asked as a question, and left out until the person says yes. */
  unsure: boolean;
  danger: boolean;
  /** For putting a plan in the order of the day. */
  at: string;
}

/**
 * The lines of a suggestion. What was finished or deleted since it was made is left out, as
 * it will be when the person says yes. A plan is read in the order of the day, with today's
 * fixed times in between.
 */
export function linesOf(offer: Offer, tasks: Task[], now: Date, language: string): Line[] {
  const t = (key: string) => translate(language, key);
  const byId = new Map(tasks.map((x) => [x.id, x]));
  const today = todayKey(now);
  const lines: Line[] = [];
  offer.actions.forEach((a, index) => {
    const task = 'id' in a ? byId.get(a.id) : null;
    if ('id' in a && (!task || (offer.kind !== 'changes' && task.status !== 'pending'))) return;
    const line = (icon: Line['icon'], to: string, more: Partial<Line> = {}): Line => ({ key: `a${index}`, index, icon, title: task?.title || '', to, guessed: false, more: '', quote: false, unsure: false, danger: false, at: '', ...more });
    switch (a.do) {
      case 'move': {
        const date = a.date === undefined ? task!.dueDate : a.date;
        const time = a.time === undefined ? (a.date ? null : task!.dueTime) : a.time;
        const to = date && date !== today ? formatDueLabel({ dueDate: date, dueTime: time ?? null }, now) : time ? formatTime(time) : date ? relativeDayLabel(date, now) : t('task.noDay');
        lines.push(line(a.time ? 'clock' : 'move', to, { guessed: Boolean(a.guess), at: time || '' }));
        break;
      }
      case 'draft': lines.push(line('message', t('offer.message'), { more: a.text })); break;
      case 'add': {
        const to = a.draft ? t('offer.message') : a.date ? formatDueLabel({ dueDate: a.date, dueTime: a.time ?? null }, now) : a.repeat ? repeatLabel(a.repeat, language) : '';
        const said = offer.kind === 'found' ? a.said || '' : '';
        lines.push(line('plus', to, { title: a.title, more: a.draft || said, quote: Boolean(said), guessed: Boolean(to && a.guessed?.length), unsure: Boolean(a.unsure) }));
        break;
      }
      case 'done': lines.push(line('check', t('log.COMPLETED'))); break;
      case 'reopen': lines.push(line('undo', t('log.REOPENED'))); break;
      case 'delete': lines.push(line('trash', t('delete'), { danger: true })); break;
      case 'rename': lines.push(line('edit', a.title)); break;
      case 'repeat': lines.push(line('repeat', repeatLabel({ ...a.repeat, ...(a.date ? { start: a.date } : {}) }, language))); break;
      default: break;
    }
  });
  if (offer.kind !== 'plan') return lines;
  const planned = new Set(offer.actions.map((a) => ('id' in a ? a.id : '')));
  const fixed = tasks.filter((x) => x.status === 'pending' && x.dueDate === today && hasFixedTime(x) && !planned.has(x.id))
    .map((x): Line => ({ key: x.id, index: null, icon: 'clock', title: x.title, to: formatTime(x.dueTime!), guessed: false, more: '', quote: false, unsure: false, danger: false, at: x.dueTime! }));
  return [...lines, ...fixed].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
}

/** Whether saying yes leaves nothing open for today that hasn't been taken care of: then the button can promise a clear day. */
export function clearsDay(offer: Offer, skip: ReadonlySet<number>, tasks: Task[], now: Date): boolean {
  if (offer.kind !== 'sick') return false;
  const cared = new Set(offer.actions.flatMap((a, i) => (!skip.has(i) && 'id' in a ? [a.id] : [])));
  const today = tasks.filter((x) => x.status === 'pending' && x.dueDate === todayKey(now));
  return today.length > 0 && today.every((x) => cared.has(x.id));
}
