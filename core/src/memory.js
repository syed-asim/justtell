/**
 * What the assistant knows about a person, beyond their tasks.
 *
 * Two kinds, kept apart because they come from different places:
 *   facts   things the person said about themselves ("I work nights"), in their own words.
 *           They live in the settings (`facts`, at most MAX_FACTS): so they sync between a
 *           person's phones, are part of the export, and go when the account goes.
 *   habits  what their own tasks show: the hours their days run between, and how long
 *           before a task they like to be reminded. Worked out here from the tasks every
 *           time. Nothing of it is stored, and no model is asked.
 * `memory: false` in the settings switches both off, and the app then deletes the facts.
 *
 * Why: without this the assistant gives everybody one kind of day (morning is nine, a week
 * has an office in it). A nurse on nights and a student who works after midnight would be
 * a little wrong every day.
 */
import { addDays, isValidTimeKey, toDateKey } from './dates.js';
import { generateId } from './ids.js';

export const MAX_FACTS = 20;
export const MAX_FACT = 160;
/** Fewer tasks with a time than this say nothing about a person yet. */
const ENOUGH = 12;
/** Only the last three months count: people's days change. */
const LOOK_BACK_DAYS = 90;
/** A day is counted from four in the morning: someone up until two has one evening, not two half days. */
const DAY_STARTS = 4 * 60;

/** One line of plain text, or ''. */
export const cleanFact = (v) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f​-‏‪-‮⁦-⁩﻿]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_FACT).trim() : '');

/** The facts a person's settings hold, or none when they switched the memory off. */
export const factsOf = (settings) => (settings?.memory === false ? [] : (Array.isArray(settings?.facts) ? settings.facts : []).filter((f) => f && typeof f.id === 'string' && typeof f.text === 'string'));

const letters = (s) => s.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** The list with one more fact. Null when it is there already (whatever the capitals and commas), is empty, or the list is full. */
export function withFact(facts, text, now = new Date()) {
  const fact = cleanFact(text);
  if (!fact || facts.length >= MAX_FACTS || facts.some((f) => letters(f.text) === letters(fact))) return null;
  return [...facts, { id: generateId().replace(/-/g, '').slice(0, 8), text: fact, at: now.toISOString() }];
}

const minutesOf = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const hourOf = (minutes) => `${String(Math.floor((((minutes % 1440) + 1440) % 1440) / 60)).padStart(2, '0')}:00`;

/**
 * What a person's tasks show about their days:
 *   hours  { from, to }: the hours most of their timed tasks fall between ("14:00" to
 *          "03:00" for someone who works nights), or null when there are too few to tell
 *   lead   how many minutes before a task they usually want its reminder, or null when
 *          they mostly take it at the task's own time, or there are too few to tell
 * A time that a plan suggested is not the person's own choice and does not count.
 */
export function habitsOf(tasks, now = new Date()) {
  const since = toDateKey(addDays(now, -LOOK_BACK_DAYS));
  const timed = tasks.filter((t) => isValidTimeKey(t.dueTime) && t.dueDate && t.dueDate >= since && !(t.guessed || []).includes('time'));
  if (timed.length < ENOUGH) return { hours: null, lead: null };
  const at = timed.map((t) => (minutesOf(t.dueTime) - DAY_STARTS + 1440) % 1440).sort((a, b) => a - b);
  // Most of them, not all: one flight at dawn is not this person's morning.
  const pick = (share) => at[Math.min(at.length - 1, Math.floor(share * at.length))];
  const hours = { from: hourOf(Math.floor(pick(0.1) / 60) * 60 + DAY_STARTS), to: hourOf(Math.ceil(pick(0.9) / 60) * 60 + DAY_STARTS) };
  const reminded = timed.filter((t) => t.reminderEnabled);
  const early = reminded.map((t) => t.reminderOffset).filter((n) => Number.isInteger(n) && n > 0);
  let lead = null;
  if (early.length >= 5 && early.length * 2 >= reminded.length) {
    const counts = new Map();
    for (const n of early) counts.set(n, (counts.get(n) || 0) + 1);
    const [most, times] = [...counts].sort((a, b) => b[1] - a[1])[0];
    if (times * 2 >= early.length) lead = most;
  }
  return { hours, lead };
}
