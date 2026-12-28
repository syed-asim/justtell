/**
 * Records and how they merge.
 *
 * Everything a person owns is a record: { kind, id, data, times }. `data` is split into
 * small groups of fields that only make sense together (a due date, its time and its
 * repeat rule), and `times` holds when each group was last changed. Merging keeps the
 * newest version of every group, so:
 *   - edits to different parts of a task on two devices are both kept;
 *   - the result is the same whatever order changes arrive in, or how often.
 *
 * A change ("op") is { id, kind, rid, at, set: { group: value } }. Deleting is a change too.
 */
import { isValidDateKey, isValidTimeKey } from './dates.js';
import { normalizeRepeat } from './recurrence.js';
import { ALERT_REPEATS, PRIORITIES, STAGE_COLORS } from './tasks.js';

export const TASK_GROUPS = {
  title: ['title'],
  description: ['description'],
  priority: ['priority'],
  category: ['category'],
  state: ['status', 'stage', 'completedAt'],
  due: ['dueDate', 'dueTime', 'repeat'],
  reminder: ['reminderEnabled', 'reminderOffset', 'reminderAt'],
  alert: ['alarmSound', 'alertRepeat'],
  meta: ['createdAt', 'source'],
  origin: ['said', 'guessed'], // the words it came from, and which parts the assistant filled in
  draft: ['draft'], // a message written for the person to send themselves
};

export const keyOf = (kind, id) => `${kind}:${id}`;

/** JSON with sorted keys, so equal values compare equal wherever they were stored. */
export function canonical(v) {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`;
  return JSON.stringify(v ?? null);
}

/** Applies one change to a record (or to nothing). Returns a new record; never mutates. */
export function mergeOp(record, op) {
  const data = { ...(record?.data || {}) };
  const times = { ...(record?.times || {}) };
  for (const [group, value] of Object.entries(op.set)) {
    const had = times[group];
    const newer = had === undefined || op.at > had || (op.at === had && canonical(value) > canonical(data[group]));
    if (newer) { data[group] = value; times[group] = op.at; }
  }
  return { kind: op.kind, id: op.rid, data, times };
}

export const isDeleted = (record) => Boolean(record?.data?.deletedAt);
export const lastChange = (record) => Math.max(0, ...Object.values(record?.times || {}));

export function taskToData(task) {
  const data = {};
  for (const [group, fields] of Object.entries(TASK_GROUPS)) {
    data[group] = fields.length === 1 ? task[fields[0]] : Object.fromEntries(fields.map((f) => [f, task[f]]));
  }
  // The reminder moment is worked out from the due date unless the person picked it.
  if (task.reminderOffset !== 'custom') data.reminder.reminderAt = null;
  return data;
}

export function recordToTask(record) {
  const task = { id: record.id, updatedAt: new Date(lastChange(record)).toISOString() };
  for (const [group, fields] of Object.entries(TASK_GROUPS)) {
    const v = record.data[group];
    if (v === undefined) continue;
    if (fields.length === 1) task[fields[0]] = v; else Object.assign(task, v);
  }
  return task;
}

/* ---------- Checking changes that arrive from a device ---------- */

const text = (v, max) => { if (typeof v !== 'string' || v.length > max) throw new Error('text'); return v; };
const iso = (v) => { if (typeof v !== 'string' || v.length > 40 || Number.isNaN(Date.parse(v))) throw new Error('date'); return new Date(v).toISOString(); };
const oneOf = (v, list) => { if (!list.includes(v)) throw new Error('value'); return v; };
const bool = (v) => { if (typeof v !== 'boolean') throw new Error('flag'); return v; };
const orNull = (fn) => (v) => (v === null || v === undefined ? null : fn(v));
const whole = (v, min, max) => { if (!Number.isInteger(v) || v < min || v > max) throw new Error('number'); return v; };
const slug = (v) => { if (typeof v !== 'string' || !/^[\w-]{1,64}$/.test(v)) throw new Error('id'); return v; };
const plain = (v, maxBytes) => { const s = JSON.stringify(v); if (s === undefined || s.length > maxBytes) throw new Error('size'); return JSON.parse(s); };

const deletedAt = orNull(iso);

export const LANGUAGES = ['en', 'zh', 'hi', 'es', 'ar', 'fr', 'bn', 'pt', 'ru', 'ur', 'id', 'de'];

const CHECKS = {
  task: {
    title: (v) => { const s = text(v, 200).trim(); if (!s) throw new Error('title'); return s; },
    description: (v) => text(v, 2000),
    priority: (v) => oneOf(v, PRIORITIES),
    category: orNull((v) => text(v, 30)),
    state: (v) => ({ status: oneOf(v.status, ['pending', 'completed']), stage: slug(v.stage), completedAt: orNull(iso)(v.completedAt) }),
    due: (v) => {
      const dueDate = orNull((d) => { if (!isValidDateKey(d)) throw new Error('date'); return d; })(v.dueDate);
      const dueTime = dueDate ? orNull((t) => { if (!isValidTimeKey(t)) throw new Error('time'); return t; })(v.dueTime) : null;
      const r = normalizeRepeat(v.repeat ?? null, dueDate);
      if (!r.ok) throw new Error('repeat');
      return { dueDate, dueTime, repeat: dueDate ? r.value : null };
    },
    reminder: (v) => ({
      reminderEnabled: bool(v.reminderEnabled),
      reminderOffset: v.reminderOffset === 'custom' ? 'custom' : orNull((n) => whole(n, 0, 43200))(v.reminderOffset),
      reminderAt: v.reminderOffset === 'custom' ? iso(v.reminderAt) : null,
    }),
    alert: (v) => ({ alarmSound: bool(v.alarmSound), alertRepeat: oneOf(v.alertRepeat, ALERT_REPEATS) }),
    meta: (v) => ({ createdAt: iso(v.createdAt), source: oneOf(v.source, ['chat', 'manual', 'import']) }),
    draft: orNull((s) => text(s, 1000)),
    origin: (v) => ({ said: orNull((s) => text(s, 300))(v.said), guessed: (Array.isArray(v.guessed) ? v.guessed : []).map((g) => oneOf(g, ['date', 'time'])).slice(0, 2) }),
    deletedAt,
  },
  stage: {
    name: (v) => { const s = text(v, 30).trim(); if (!s) throw new Error('name'); return s; },
    color: (v) => oneOf(v, STAGE_COLORS),
    hidden: bool,
    deletedAt,
  },
  settings: {
    language: (v) => oneOf(v, LANGUAGES),
    defaultReminderTime: (v) => { if (!isValidTimeKey(v)) throw new Error('time'); return v; },
    snoozeMinutes: (v) => whole(v, 1, 240),
    stageOrder: (v) => { if (!Array.isArray(v) || v.length > 20) throw new Error('order'); return v.map(slug); },
    chatClearedAt: orNull(iso),
    // Suggestions the person answered "Not now" to: never offered again.
    declined: (v) => { if (!Array.isArray(v) || v.length > 200) throw new Error('list'); return v.map((k) => text(k, 120)); },
    // The morning plan: the day it was last asked for, and how often in a row it was answered "Not now".
    plan: (v) => ({ day: orNull((d) => { if (!isValidDateKey(d)) throw new Error('date'); return d; })(v?.day), no: whole(v?.no ?? 0, 0, 99) }),
    // The morning message on a full day (a notification): on unless the person turned it off.
    morning: bool,
    // The language the assistant writes task titles in, or null: the language the person speaks.
    taskLanguage: (v) => (v === null ? null : oneOf(v, LANGUAGES)),
    // What the assistant may remember about the person (see memory.js): on unless they turned it off,
    // whether they were told where to find it, and the things they said about themselves.
    memory: (v) => (v === null ? true : bool(v)),
    memoryTold: (v) => (v === null ? false : bool(v)),
    facts: (v) => {
      if (v === null) return [];
      if (!Array.isArray(v) || v.length > 20) throw new Error('list');
      return v.map((f) => ({ id: slug(f?.id), text: text(f?.text, 160), at: iso(f?.at) }));
    },
  },
  message: {
    body: (v) => ({
      role: oneOf(v.role, ['user', 'assistant']),
      text: text(v.text, 4000),
      lang: oneOf(v.lang, LANGUAGES),
      createdAt: iso(v.createdAt),
      replyTo: orNull(slug)(v.replyTo),
      log: plain(v.log ?? [], 20_000),
      queries: plain(v.queries ?? [], 20_000),
    }),
    deletedAt,
  },
};

/** Returns a clean copy of a change, or throws if any part of it isn't valid. */
export function checkOp(op) {
  if (!op || typeof op !== 'object') throw new Error('change');
  const checks = Object.hasOwn(CHECKS, op.kind) ? CHECKS[op.kind] : null;
  if (!checks) throw new Error('kind');
  const rid = slug(op.rid);
  if (op.kind === 'settings' && rid !== 'main') throw new Error('id');
  if (!Number.isFinite(op.at) || op.at < 0) throw new Error('time');
  const set = {};
  for (const [group, value] of Object.entries(op.set || {})) {
    if (!Object.hasOwn(checks, group)) throw new Error('field');
    if (value === undefined || (typeof value !== 'object' && value === null)) throw new Error('value');
    set[group] = checks[group](value);
  }
  if (!Object.keys(set).length) throw new Error('empty');
  return { id: slug(op.id), kind: op.kind, rid, at: Math.floor(op.at), set };
}
