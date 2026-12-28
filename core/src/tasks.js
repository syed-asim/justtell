/**
 * The task engine: validation, changes, sorting, filters and queries.
 * The phone and the server each build one from the person's records, so a task
 * behaves the same online and offline. It knows nothing about storage or sync.
 */
import {
  isValidDateKey, normalizeTime, combineDateTime, isOverdue, dueDateTime, todayKey, toDateKey, addDays, startOfDay,
  dayDiff, formatDueLabel, relativeDayLabel, toTimeKey, formatTime, parseDateKey,
} from './dates.js';
import * as recurrence from './recurrence.js';
import { generateId, deriveId } from './ids.js';

const PRIORITIES = ['low', 'medium', 'high'];
const STATUSES = ['pending', 'completed'];
const EDITABLE_FIELDS = ['title', 'description', 'dueDate', 'dueTime', 'priority', 'stage', 'reminderEnabled', 'reminderOffset', 'reminderAt', 'category', 'tags', 'repeat', 'alarmSound', 'alertRepeat', 'draft'];
/** How often an unanswered reminder alerts again (minutes; 0 = once). */
const ALERT_REPEATS = [0, 1, 2, 5, 10, 15, 30, 60];
const MAX_REMINDER_OFFSET = 43200; // 30 days, in minutes
export const MAX_SAID = 300;
export const MAX_DRAFT = 1000;
/** A message written for the person to send: plain text, a few short paragraphs at most. */
export const cleanDraft = (v) => (typeof v === 'string' ? v.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '').replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, MAX_DRAFT).trim() : '') || null;
/** Parts of a task the assistant can fill in by itself. Shown as a guess until the person sets them. */
const GUESSABLE = ['date', 'time'];
const PRIORITY_RANK = { high: 0, medium: 1, low: 2 };

class TaskError extends Error {
  /** `code` picks the translated text (error.* in i18n). */
  constructor(message, code = 'invalid') { super(message); this.code = code; }
}

/* ---------- Board stages ---------- */

const TODO_STAGE = 'todo';
const DONE_STAGE = 'done';
const LOCKED_STAGES = [TODO_STAGE, DONE_STAGE]; // can be renamed or hidden, never deleted
const STAGE_COLORS = ['slate', 'blue', 'violet', 'amber', 'green', 'rose', 'teal', 'orange'];
const MAX_STAGES = 12;
const MAX_STAGE_NAME = 30;
const DEFAULT_STAGES = Object.freeze([
  { id: TODO_STAGE, name: 'To do', color: 'slate', hidden: false },
  { id: 'in_progress', name: 'In progress', color: 'blue', hidden: false },
  { id: DONE_STAGE, name: 'Done', color: 'green', hidden: false },
]);


export { PRIORITIES, STATUSES, ALERT_REPEATS, TaskError, TODO_STAGE, DONE_STAGE, LOCKED_STAGES, STAGE_COLORS, MAX_STAGES, DEFAULT_STAGES };

export function createTasks({ getSettings = () => ({ defaultReminderTime: '09:00' }) } = {}) {
  let stages = DEFAULT_STAGES.map((st) => ({ ...st }));
  let newId = generateId;
  /** Uses predictable ids while a message is processed, so the phone and the server agree (null = random). */
  const setIdSource = (fn) => { newId = fn || generateId; };

  const cleanStageName = (n) => (typeof n === 'string' ? n.replace(/\s+/g, ' ').trim().slice(0, MAX_STAGE_NAME) : '');
  const stageKey = (n) => cleanStageName(n).toLowerCase();

  /** Repairs a stored or imported stage list. To do and Done always exist. */
  function normalizeStages(raw) {
    const out = [];
    const ids = new Set();
    const names = new Set();
    for (const item of Array.isArray(raw) ? raw : []) {
      if (!item || typeof item !== 'object') continue;
      const id = typeof item.id === 'string' && /^[a-z0-9_-]{1,40}$/i.test(item.id) ? item.id : null;
      const name = cleanStageName(item.name);
      if (!id || !name || ids.has(id) || names.has(name.toLowerCase())) continue;
      ids.add(id); names.add(name.toLowerCase());
      out.push({ id, name, color: STAGE_COLORS.includes(item.color) ? item.color : 'slate', hidden: item.hidden === true });
      if (out.length >= MAX_STAGES) break;
    }
    for (const def of DEFAULT_STAGES.filter((d) => LOCKED_STAGES.includes(d.id))) {
      if (ids.has(def.id)) continue;
      let name = def.name;
      for (let i = 2; names.has(name.toLowerCase()); i++) name = `${def.name} ${i}`;
      names.add(name.toLowerCase());
      if (def.id === TODO_STAGE) out.unshift({ ...def, name }); else out.push({ ...def, name });
    }
    return out.slice(0, MAX_STAGES + LOCKED_STAGES.length);
  }

  const getStages = () => stages.map((st) => ({ ...st }));
  const getStage = (id) => { const st = stages.find((x) => x.id === id); return st ? { ...st } : null; };
  const stageIdSet = () => new Set(stages.map((st) => st.id));
  const findStageByName = (name) => { const k = stageKey(name); const st = k && stages.find((x) => x.name.toLowerCase() === k); return st ? { ...st } : null; };

  function commitStages() {
    listeners.forEach((fn) => { try { fn([]); } catch (e) { console.error(e); } });
  }

  function assertStageName(name, exceptId = null) {
    const clean = cleanStageName(name);
    if (!clean) throw new TaskError('A stage needs a name.', 'stageName');
    if (stages.some((st) => st.id !== exceptId && st.name.toLowerCase() === clean.toLowerCase())) throw new TaskError(`There's already a stage called "${clean}".`, 'stageTaken');
    return clean;
  }

  function addStage(name, color) {
    if (stages.length >= MAX_STAGES) throw new TaskError(`You can have up to ${MAX_STAGES} stages.`, 'stageLimit');
    const clean = assertStageName(name);
    let id;
    do { id = `s_${newId().slice(0, 8)}`; } while (stages.some((st) => st.id === id));
    const used = new Set(stages.map((st) => st.color));
    const stage = { id, name: clean, color: STAGE_COLORS.includes(color) ? color : (STAGE_COLORS.find((c) => !used.has(c)) || 'slate'), hidden: false };
    // New stages go just before Done.
    const doneIndex = stages.findIndex((st) => st.id === DONE_STAGE);
    stages.splice(doneIndex === -1 ? stages.length : doneIndex, 0, stage);
    commitStages();
    return { ...stage };
  }

  function updateStage(id, changes = {}) {
    const i = stages.findIndex((st) => st.id === id);
    if (i === -1) throw new TaskError("That stage doesn't exist.");
    const next = { ...stages[i] };
    if ('name' in changes) next.name = assertStageName(changes.name, id);
    if ('color' in changes && STAGE_COLORS.includes(changes.color)) next.color = changes.color;
    if ('hidden' in changes) next.hidden = Boolean(changes.hidden);
    stages[i] = next;
    commitStages();
    return { ...next };
  }

  function moveStage(id, direction) {
    const i = stages.findIndex((st) => st.id === id);
    const j = i + (direction < 0 ? -1 : 1);
    if (i === -1 || j < 0 || j >= stages.length) return false;
    [stages[i], stages[j]] = [stages[j], stages[i]];
    commitStages();
    return true;
  }

  const stageTaskCount = (id) => tasks.filter((t) => t.stage === id).length;

  /** Deletes a stage; its tasks move to another stage (To do by default). */
  function deleteStage(id, moveTo = TODO_STAGE) {
    if (LOCKED_STAGES.includes(id)) throw new TaskError("To do and Done can't be deleted, but you can rename or hide them.");
    if (!stages.some((st) => st.id === id)) throw new TaskError("That stage doesn't exist.");
    if (moveTo === id || !stages.some((st) => st.id === moveTo)) moveTo = TODO_STAGE;
    const now = new Date().toISOString();
    const moved = [];
    tasks = tasks.map((t) => {
      if (t.stage !== id) return t;
      moved.push(t.id);
      return applyStage({ ...t, updatedAt: now }, moveTo, now);
    });
    stages = stages.filter((st) => st.id !== id);
    commitStages();
    return { moved: moved.length };
  }

  function replaceStages(list) {
    stages = normalizeStages(list);
  }

  /** Keeps stage and status in step: Done ⇔ completed. Mutates and returns the task. */
  function applyStage(task, stageId, nowIso = new Date().toISOString()) {
    task.stage = stageId;
    if (stageId === DONE_STAGE && task.status !== 'completed') {
      task.status = 'completed';
      task.completedAt = nowIso;
    } else if (stageId !== DONE_STAGE && task.status === 'completed') {
      task.status = 'pending';
      task.completedAt = null;
    }
    return task;
  }

  let tasks = [];
  const listeners = new Set();

  /* ---------- Categories (one optional category per task) ---------- */

  const MAX_CATEGORY = 30;
  const NO_CATEGORY = '__none__';
  const cleanCategory = (c) => (typeof c === 'string' ? c.replace(/^#+/, '').replace(/\s+/g, ' ').trim().slice(0, MAX_CATEGORY) : '');

  /** Reuses the spelling of an existing category ("uni" → "Uni"), so filters don't split. */
  function canonicalCategory(name) {
    const clean = cleanCategory(name);
    if (!clean) return null;
    const existing = tasks.find((t) => t.category && t.category.toLowerCase() === clean.toLowerCase());
    return existing ? existing.category : clean;
  }

  /** Categories in use, alphabetically, with their open-task counts. */
  function getCategories() {
    const map = new Map();
    for (const t of tasks) {
      if (!t.category) continue;
      const k = t.category.toLowerCase();
      if (!map.has(k)) map.set(k, { name: t.category, open: 0, total: 0 });
      const c = map.get(k);
      c.total++;
      if (t.status === 'pending') c.open++;
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  }

  /** '' = any category, NO_CATEGORY = tasks without one, otherwise a category name (case-insensitive). */
  function matchesCategory(task, category) {
    if (!category) return true;
    if (category === NO_CATEGORY) return !task.category;
    return Boolean(task.category) && task.category.toLowerCase() === String(category).toLowerCase();
  }

  function onTasksChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

  function commit(changed = []) {
    listeners.forEach((fn) => { try { fn(changed); } catch (e) { console.error(e); } });
  }

  const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
  const cleanTitle = (t) => (typeof t === 'string' ? t.replace(/\s+/g, ' ').trim().slice(0, 200) : '');

  function toBool(v) {
    if (typeof v === 'boolean') return v;
    if (v === 'true' || v === 1) return true;
    if (v === 'false' || v === 0) return false;
    return null;
  }

  /**
   * Validates task fields coming from the AI, the task form, or an import.
   * With partial=true only present fields are checked (used for updates).
   */
  function sanitizeFields(input, { partial = false, stageIds = null } = {}) {
    const out = {};
    const errors = [];
    if (!input || typeof input !== 'object') return { ok: false, value: out, errors: ['Invalid task data.'] };

    if (!partial || has(input, 'title')) {
      const title = cleanTitle(input.title);
      if (!title) errors.push('A task needs a title.'); else out.title = title;
    }
    if (has(input, 'description')) {
      out.description = typeof input.description === 'string' ? input.description.trim().slice(0, 2000) : '';
    }
    if (has(input, 'dueDate')) {
      const v = input.dueDate;
      if (v === null || v === '' || v === undefined) out.dueDate = null;
      else if (isValidDateKey(v)) out.dueDate = v;
      else errors.push(`"${String(v).slice(0, 30)}" isn't a valid date.`);
    }
    if (has(input, 'dueTime')) {
      const v = input.dueTime;
      if (v === null || v === '' || v === undefined) out.dueTime = null;
      else {
        const t = normalizeTime(String(v));
        if (t) out.dueTime = t; else errors.push(`"${String(v).slice(0, 30)}" isn't a valid time.`);
      }
    }
    if (has(input, 'priority') && input.priority !== undefined && input.priority !== null) {
      const p = String(input.priority).toLowerCase().trim();
      if (PRIORITIES.includes(p)) out.priority = p; else errors.push('Priority must be low, medium or high.');
    }
    if (has(input, 'reminderEnabled') && input.reminderEnabled !== undefined && input.reminderEnabled !== null) {
      const b = toBool(input.reminderEnabled);
      if (b === null) errors.push('Reminder must be on or off.'); else out.reminderEnabled = b;
    }
    if (has(input, 'reminderOffset')) {
      // null = at the due time (or the default time for date-only tasks); a number = minutes before; 'custom' = reminderAt
      const v = input.reminderOffset;
      if (v === null || v === undefined || v === '' || v === 'default') out.reminderOffset = null;
      else if (v === 'custom') out.reminderOffset = 'custom';
      else {
        const n = Number(v);
        if (Number.isInteger(n) && n >= 0 && n <= MAX_REMINDER_OFFSET) out.reminderOffset = n;
        else errors.push('A reminder can be set from 0 minutes to 30 days before.');
      }
    }
    if (has(input, 'reminderAt')) {
      const v = input.reminderAt;
      if (v === null || v === undefined || v === '') out.reminderAt = null;
      else if (typeof v === 'string' && !Number.isNaN(Date.parse(v))) out.reminderAt = new Date(v).toISOString();
      else errors.push("That reminder time isn't valid.");
    }
    if (has(input, 'stage') && input.stage !== undefined && input.stage !== null && input.stage !== '') {
      const v = String(input.stage).trim();
      const known = stageIds || stageIdSet();
      const byName = !known.has(v) ? findStageByName(v) : null;
      if (known.has(v)) out.stage = v;
      else if (byName) out.stage = byName.id;
      else errors.push(`There's no stage called "${v.slice(0, 30)}".`);
    }
    if (has(input, 'category')) {
      out.category = input.category === null || input.category === undefined ? null : canonicalCategory(String(input.category));
    }
    if (has(input, 'repeat')) {
      const r = recurrence.normalizeRepeat(input.repeat);
      if (r.ok) out.repeat = r.value; else errors.push(r.error);
    }
    if (has(input, 'alarmSound') && input.alarmSound !== undefined && input.alarmSound !== null) {
      const b = toBool(input.alarmSound);
      if (b === null) errors.push('Alarm sound must be on or off.'); else out.alarmSound = b;
    }
    if (has(input, 'alertRepeat') && input.alertRepeat !== undefined) {
      const n = input.alertRepeat === null || input.alertRepeat === '' ? 0 : Number(input.alertRepeat);
      // Round odd values (e.g. "every 7 minutes" from chat) to the nearest supported one.
      if (!Number.isFinite(n) || n < 0 || n > 240) errors.push('Repeat the alert every 1 to 60 minutes.');
      else out.alertRepeat = n === 0 ? 0 : ALERT_REPEATS.slice(1).reduce((best, v) => (Math.abs(v - n) < Math.abs(best - n) ? v : best), 1);
    }
    if (has(input, 'said')) out.said = typeof input.said === 'string' && input.said.trim() ? input.said.replace(/\s+/g, ' ').trim().slice(0, MAX_SAID) : null;
    if (has(input, 'draft')) out.draft = cleanDraft(input.draft);
    if (has(input, 'guessed')) out.guessed = [...new Set((Array.isArray(input.guessed) ? input.guessed : []).filter((g) => GUESSABLE.includes(g)))];
    if (has(input, 'tags')) {
      const list = Array.isArray(input.tags) ? input.tags : [];
      out.tags = [...new Set(list.filter((t) => typeof t === 'string').map((t) => t.trim().slice(0, 30)).filter(Boolean))].slice(0, 10);
    }
    return { ok: errors.length === 0, value: out, errors };
  }

  /** When the reminder should fire, or null. Date-only tasks use the default reminder time. */
  function computeReminderAt(task) {
    if (!task.reminderEnabled) return null;
    if (task.reminderOffset === 'custom') {
      return typeof task.reminderAt === 'string' && !Number.isNaN(Date.parse(task.reminderAt)) ? task.reminderAt : null;
    }
    if (!task.dueDate) return null;
    const fallback = getSettings().defaultReminderTime;
    const time = task.dueTime || (normalizeTime(fallback) ?? '09:00');
    const at = combineDateTime(task.dueDate, time);
    if (!at) return null;
    const offset = Number.isInteger(task.reminderOffset) ? task.reminderOffset : 0;
    return new Date(at.getTime() - offset * 60_000).toISOString();
  }

  function assertReminderComplete(task) {
    if (task.reminderEnabled && task.reminderOffset === 'custom' && !task.reminderAt) {
      throw new TaskError('Choose a date and time for the reminder.', 'reminderDate');
    }
  }

  /** Short reminder label for task lists: '' when it's simply at the due time, else e.g. "9:00 AM" or "Thursday, 3:30 PM". */
  function reminderLabel(task, now = new Date()) {
    if (!task.reminderEnabled || !task.reminderAt) return '';
    const d = new Date(task.reminderAt);
    if (Number.isNaN(d.getTime())) return '';
    const key = toDateKey(d);
    const time = toTimeKey(d);
    if (task.dueDate === key) return task.dueTime === time ? '' : formatTime(time);
    return `${relativeDayLabel(key, now)}, ${formatTime(time)}`;
  }

  /** Full sentence-style description, e.g. "Thursday, 3:30 PM (30 minutes before)". */
  function describeOffset(minutes) {
    if (!Number.isInteger(minutes) || minutes === 0) return 'at the due time';
    const unit = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
    if (minutes % 10080 === 0) return `${unit(minutes / 10080, 'week')} before`;
    if (minutes % 1440 === 0) return `${unit(minutes / 1440, 'day')} before`;
    if (minutes % 60 === 0) return `${unit(minutes / 60, 'hour')} before`;
    return `${unit(minutes, 'minute')} before`;
  }

  /** Repairs a stored/imported record; returns null if it can't be salvaged. */
  function normalizeStoredTask(raw, stageIds = stageIdSet()) {
    if (!raw || typeof raw !== 'object') return null;
    const { value } = sanitizeFields(raw, { partial: true, stageIds });
    const title = value.title || cleanTitle(raw.title);
    if (!title) return null;
    const nowIso = new Date().toISOString();
    const validIso = (v) => typeof v === 'string' && !Number.isNaN(Date.parse(v));
    const task = {
      id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim().slice(0, 64) : generateId(),
      title,
      description: value.description ?? '',
      dueDate: value.dueDate ?? null,
      dueTime: value.dueDate ? (value.dueTime ?? null) : null,
      priority: value.priority ?? 'medium',
      status: STATUSES.includes(raw.status) ? raw.status : 'pending',
      stage: TODO_STAGE,
      createdAt: validIso(raw.createdAt) ? raw.createdAt : nowIso,
      updatedAt: validIso(raw.updatedAt) ? raw.updatedAt : nowIso,
      completedAt: validIso(raw.completedAt) ? raw.completedAt : null,
      reminderAt: null,
      reminderEnabled: value.reminderEnabled ?? false,
      reminderOffset: value.reminderOffset ?? null,
      // Older data had only tags: the first tag becomes the category.
      category: value.category !== undefined ? value.category : (raw.category === undefined && value.tags?.length ? cleanCategory(value.tags[0]) || null : null),
      tags: value.tags ?? [],
      source: ['chat', 'manual', 'import'].includes(raw.source) ? raw.source : 'manual',
      repeat: null,
      alarmSound: value.alarmSound ?? false,
      alertRepeat: value.alertRepeat ?? 0,
      said: value.said ?? null,
      guessed: value.guessed ?? [],
      draft: value.draft ?? null,
    };
    // A repeat rule keeps its start date and count; it needs a due date to follow.
    if (raw.repeat && task.dueDate) task.repeat = recurrence.normalizeRepeat(raw.repeat, task.dueDate).value;
    if (task.status === 'completed' && !task.completedAt) task.completedAt = task.updatedAt;
    if (task.status === 'pending') task.completedAt = null;
    // Older data has no stage: pending → To do, completed → Done.
    if (task.status === 'completed') task.stage = DONE_STAGE;
    else task.stage = value.stage && value.stage !== DONE_STAGE ? value.stage : TODO_STAGE;
    task.reminderAt = validIso(raw.reminderAt) ? raw.reminderAt : null;
    if (task.reminderOffset === 'custom' && !task.reminderAt) task.reminderOffset = null;
    task.reminderAt = computeReminderAt(task);
    return task;
  }

  /** Normalizes a list and removes duplicate IDs (keeps the most recently updated). */
  function normalizeTaskList(list, stageIds = stageIdSet()) {
    const byId = new Map();
    let invalid = 0;
    for (const raw of Array.isArray(list) ? list : []) {
      const t = normalizeStoredTask(raw, stageIds);
      if (!t) { invalid++; continue; }
      const existing = byId.get(t.id);
      if (!existing || existing.updatedAt < t.updatedAt) byId.set(t.id, t);
      else invalid++;
    }
    return { tasks: [...byId.values()], invalid };
  }

  /**
   * Replaces what the engine holds with stored records (at start, and after a sync).
   * `deleted` are recently deleted tasks, so "undo" still works.
   */
  function load({ tasks: list = [], stages: stageList = DEFAULT_STAGES, deleted = [] }) {
    stages = normalizeStages(stageList);
    tasks = normalizeTaskList(list).tasks;
    for (const raw of deleted) { const t = normalizeStoredTask(raw); if (t) recentlyDeleted.set(t.id, t); }
    listeners.forEach((fn) => { try { fn([]); } catch (e) { console.error(e); } });
  }

  /** The live arrays (not copies). Tasks are replaced, never mutated, so identity shows what changed. */
  const raw = () => ({ tasks, stages });

  const copyTask = (t) => ({ ...t, tags: [...t.tags], guessed: [...(t.guessed || [])], repeat: t.repeat ? { ...t.repeat, ...(t.repeat.days ? { days: [...t.repeat.days] } : {}) } : null });
  const getTasks = () => tasks.map(copyTask);
  function getTask(id) {
    if (typeof id !== 'string') return null;
    const t = tasks.find((x) => x.id === id);
    return t ? copyTask(t) : null;
  }

  /**
   * Gives a repeating task its anchor: the rule starts on the due date, and a task
   * with no date gets the first matching day from today.
   */
  function anchorRepeat(task, keepCount = 0, { fresh = false, retime = false } = {}) {
    if (!task.repeat) return;
    if (task.repeat.freq === 'hour') { anchorHourly(task, keepCount, { fresh, retime }); return; }
    if (!task.dueDate) {
      const today = todayKey();
      const probe = recurrence.normalizeRepeat({ ...task.repeat, start: today, until: null }).value;
      let first = recurrence.firstOnOrAfter(probe, today);
      // "Every day at 9 am", said in the afternoon, starts tomorrow.
      if (first === today && task.dueTime && combineDateTime(today, task.dueTime) <= new Date()) first = recurrence.nextOccurrence(probe, today);
      task.dueDate = first;
    }
    const r = recurrence.normalizeRepeat({ ...task.repeat, start: task.dueDate, count: keepCount });
    if (!r.ok) throw new TaskError(r.error);
    task.repeat = r.value;
  }

  /**
   * An hourly rule needs a time to count from. Without one it counts from the usual
   * reminder time (9 in the morning, unless the person changed it): counting from "now"
   * would make an evening the start of every day after. `fresh`: the task is new, so a time
   * that has passed already is not where it starts: it starts at its next time that is
   * still to come ("from 10, every 2 hours", said at ten past three, starts at 4).
   * `retime`: the time was set anew, and is the day's first one from here on.
   */
  function anchorHourly(task, keepCount, { fresh, retime }) {
    const now = new Date(); const today = todayKey(now);
    const usual = normalizeTime(getSettings().defaultReminderTime) ?? '09:00';
    const untimed = !task.dueTime;
    if (untimed) task.dueTime = usual;
    const given = recurrence.normalizeRepeat(task.repeat).value;
    const first = !retime && given.first ? given.first : task.dueTime;
    const rule = { ...given, first };
    const passed = (date) => combineDateTime(date, task.dueTime) <= now;
    if (!task.dueDate || ((fresh || untimed) && task.dueDate <= today && passed(task.dueDate))) {
      const slot = !task.dueDate && !passed(today) ? { date: today, time: task.dueTime } : recurrence.slotAfter(rule, today, task.dueTime, today, toTimeKey(now));
      task.dueDate = slot.date; task.dueTime = slot.time;
    }
    const r = recurrence.normalizeRepeat({ ...rule, start: task.dueDate, count: keepCount });
    if (!r.ok) throw new TaskError(r.error);
    task.repeat = r.value;
  }

  function createTask(input, source = 'manual') {
    const { ok, value, errors } = sanitizeFields(input, { partial: false });
    if (!ok) throw new TaskError(errors.join(' '));
    const now = new Date().toISOString();
    let dueDate = value.dueDate ?? null;
    const dueTime = value.dueTime ?? null;
    if (dueTime && !dueDate && !value.repeat) dueDate = todayKey(); // a bare time means today (a repeat picks its own first day)
    const task = {
      id: newId(),
      title: value.title,
      description: value.description ?? '',
      dueDate,
      dueTime,
      priority: value.priority ?? 'medium',
      status: 'pending',
      stage: TODO_STAGE,
      createdAt: now,
      updatedAt: now,
      completedAt: null,
      reminderAt: value.reminderOffset === 'custom' ? (value.reminderAt ?? null) : null,
      reminderEnabled: value.reminderEnabled ?? Boolean(dueDate || (value.reminderOffset === 'custom' && value.reminderAt)),
      reminderOffset: value.reminderOffset ?? null,
      category: value.category ?? null,
      tags: value.tags ?? [],
      source,
      repeat: value.repeat ?? null,
      alarmSound: value.alarmSound ?? false,
      alertRepeat: value.alertRepeat ?? 0,
      said: value.said ?? null,
      guessed: (value.guessed ?? []).filter((g) => (g === 'date' ? dueDate : dueTime)),
      draft: value.draft ?? null,
    };
    while (tasks.some((t) => t.id === task.id)) task.id = newId();
    if (task.repeat) {
      const hadDate = Boolean(task.dueDate);
      anchorRepeat(task, 0, { fresh: true });
      if (!hadDate && value.reminderEnabled === undefined) task.reminderEnabled = true;
    }
    if (task.alarmSound && value.reminderEnabled === undefined) task.reminderEnabled = Boolean(task.dueDate || task.reminderAt);
    if (value.stage) applyStage(task, value.stage, now);
    assertReminderComplete(task);
    task.reminderAt = computeReminderAt(task);
    tasks.push(task);
    commit([task.id]);
    return copyTask(task);
  }

  function findIndexOrThrow(id) {
    const i = tasks.findIndex((t) => t.id === id);
    if (i === -1) throw new TaskError("I couldn't find that task.", 'gone');
    return i;
  }

  function updateTask(id, changes) {
    const i = findIndexOrThrow(id);
    const { ok, value, errors } = sanitizeFields(changes, { partial: true });
    if (!ok) throw new TaskError(errors.join(' '));
    const before = { ...tasks[i] };
    const next = { ...before, ...value };
    if (next.dueDate === null) next.dueTime = null;
    if (next.dueTime && !next.dueDate) next.dueDate = todayKey();
    next.updatedAt = new Date().toISOString();
    // A part that was set again is no longer a guess.
    if (!('guessed' in value)) next.guessed = (before.guessed || []).filter((g) => (g === 'date' ? next.dueDate === before.dueDate : next.dueTime === before.dueTime));
    next.guessed = next.guessed.filter((g) => (g === 'date' ? next.dueDate : next.dueTime));
    if (value.stage && value.stage !== before.stage) applyStage(next, value.stage, next.updatedAt);
    if (next.reminderOffset === undefined) next.reminderOffset = null;
    // A new rule or a moved date re-anchors the rule (keeping how many times it was done).
    // Moved past the day its repeat ends: the end moves along by as many days, so the series keeps its length.
    if (next.repeat?.until && 'dueDate' in value && !('repeat' in value) && before.dueDate && next.dueDate && next.dueDate > next.repeat.until) {
      next.repeat = { ...next.repeat, until: toDateKey(addDays(parseDateKey(next.repeat.until), dayDiff(next.dueDate, parseDateKey(before.dueDate)))) };
    }
    const hourly = next.repeat?.freq === 'hour';
    // An hourly rule counts from the task's time: a new time, or a rule that was not hourly before, starts it there.
    if (next.repeat && ('repeat' in value || 'dueDate' in value || (hourly && 'dueTime' in value))) anchorRepeat(next, before.repeat?.count || 0, { fresh: hourly && before.repeat?.freq !== 'hour', retime: hourly && (('dueTime' in value && next.dueTime !== before.dueTime) || before.repeat?.freq !== 'hour') });
    assertReminderComplete(next);
    next.reminderAt = computeReminderAt(next);
    tasks[i] = next;
    commit([id]);
    return { before, after: copyTask(next) };
  }

  /** Tasks deleted since the page was opened, so a delete can be undone. Kept in memory only. */
  const recentlyDeleted = new Map();

  function deleteTask(id) {
    const i = findIndexOrThrow(id);
    const [removed] = tasks.splice(i, 1);
    recentlyDeleted.set(id, removed);
    commit([id]);
    return removed;
  }

  /** Deletes several tasks at once (unknown ids are ignored). Returns the ids that were deleted. */
  function deleteTasks(ids) {
    const wanted = new Set(ids);
    const removed = tasks.filter((t) => wanted.has(t.id));
    if (!removed.length) return [];
    tasks = tasks.filter((t) => !wanted.has(t.id));
    removed.forEach((t) => recentlyDeleted.set(t.id, t));
    commit(removed.map((t) => t.id));
    return removed.map((t) => t.id);
  }

  const canRestore = (id) => recentlyDeleted.has(id) && !tasks.some((t) => t.id === id);

  /** Undoes deleteTask() / deleteTasks(). Returns how many tasks came back. */
  function restoreTasks(ids) {
    const back = ids.filter(canRestore);
    for (const id of back) {
      const task = recentlyDeleted.get(id);
      recentlyDeleted.delete(id);
      // Its stage may have been deleted in the meantime.
      tasks.push(stages.some((st) => st.id === task.stage) ? task : { ...task, stage: TODO_STAGE });
    }
    if (back.length) commit(back);
    return back.length;
  }

  /** Recent completions of repeating tasks, so they can be undone: copy id → task before. */
  const recentRepeats = new Map();

  /**
   * Completes a task. A repeating task is moved to its next date (back in To do) and a
   * completed copy is kept for history; the copy is returned with
   * { repeated: true, seriesId, nextDueDate, nextDueTime (hourly rules only) }. When the rule has run out, the task is
   * simply completed and returned with { seriesEnded: true }.
   */
  function completeTask(id) {
    const i = findIndexOrThrow(id);
    const now = new Date().toISOString();
    const task = tasks[i];
    if (task.repeat && task.status === 'pending') {
      const step = recurrence.advance(task.repeat, task.dueDate, todayKey(), { time: task.dueTime, now: toTimeKey(new Date()) });
      if (!step.ended) {
        const copy = { ...copyTask(task), id: deriveId(`${task.id}|${task.dueDate}|${task.repeat.count || 0}`), status: 'completed', stage: DONE_STAGE, completedAt: now, updatedAt: now, repeat: null, alarmSound: false, alertRepeat: 0, reminderEnabled: false, reminderOffset: null, reminderAt: null };
        while (tasks.some((t) => t.id === copy.id)) copy.id = generateId();
        const shift = dayDiff(step.next, parseDateKey(task.dueDate));
        // An hourly rule moves the time as well as the day.
        const next = { ...task, dueDate: step.next, ...(step.time ? { dueTime: step.time } : {}), stage: TODO_STAGE, updatedAt: now, repeat: { ...task.repeat, count: step.count }, draft: null };
        // A reminder at a fixed date & time moves along with the task.
        if (next.reminderOffset === 'custom' && next.reminderAt) {
          const r = new Date(next.reminderAt);
          const [was, will] = [combineDateTime(task.dueDate, task.dueTime), combineDateTime(next.dueDate, next.dueTime)];
          if (step.time && was && will) r.setTime(r.getTime() + will.getTime() - was.getTime()); else r.setDate(r.getDate() + shift);
          next.reminderAt = r.toISOString();
        }
        next.reminderAt = computeReminderAt(next);
        recentRepeats.set(copy.id, copyTask(task));
        if (recentRepeats.size > 20) recentRepeats.delete(recentRepeats.keys().next().value);
        tasks[i] = next;
        tasks.push(copy);
        commit([id, copy.id]);
        return { ...copyTask(copy), repeated: true, seriesId: id, nextDueDate: step.next, nextDueTime: step.time || null };
      }
      tasks[i] = { ...task, status: 'completed', stage: DONE_STAGE, completedAt: now, updatedAt: now, repeat: { ...task.repeat, count: step.count } };
      commit([id]);
      return { ...copyTask(tasks[i]), seriesEnded: true };
    }
    tasks[i] = { ...task, status: 'completed', stage: DONE_STAGE, completedAt: now, updatedAt: now };
    commit([id]);
    return copyTask(tasks[i]);
  }

  /** Undoes completeTask() on a repeating task: removes the copy and puts the task back. */
  function undoRepeatCompletion(copyId) {
    const before = recentRepeats.get(copyId);
    if (!before) return false;
    recentRepeats.delete(copyId);
    tasks = tasks.filter((t) => t.id !== copyId);
    const i = tasks.findIndex((t) => t.id === before.id);
    if (i !== -1) tasks[i] = { ...before, updatedAt: new Date().toISOString() };
    commit([copyId, before.id]);
    return true;
  }

  /** Ends a repeating task's rule without completing it ("stop repeating"). */
  function stopRepeating(id) {
    const i = findIndexOrThrow(id);
    tasks[i] = { ...tasks[i], repeat: null, updatedAt: new Date().toISOString() };
    commit([id]);
    return copyTask(tasks[i]);
  }

  /** Reopens a task into the given stage (To do by default). */
  function reopenTask(id, stage = TODO_STAGE) {
    const i = findIndexOrThrow(id);
    const target = stage !== DONE_STAGE && stages.some((st) => st.id === stage) ? stage : TODO_STAGE;
    tasks[i] = { ...tasks[i], status: 'pending', stage: target, completedAt: null, updatedAt: new Date().toISOString() };
    tasks[i].reminderAt = computeReminderAt(tasks[i]);
    commit([id]);
    return { ...tasks[i] };
  }

  /** Moves a task to a board stage. Done completes it; leaving Done reopens it. */
  function setTaskStage(id, stageId) {
    const i = findIndexOrThrow(id);
    if (!stages.some((st) => st.id === stageId)) throw new TaskError("That stage doesn't exist.");
    const before = copyTask(tasks[i]);
    if (before.stage === stageId) return { before, after: { ...before } };
    // Dropping a repeating task on Done completes this time and moves it on.
    if (stageId === DONE_STAGE && before.repeat && before.status === 'pending') {
      const completion = completeTask(id);
      return { before, after: getTask(id), completion };
    }
    const now = new Date().toISOString();
    const next = applyStage({ ...before, updatedAt: now }, stageId, now);
    next.reminderAt = computeReminderAt(next);
    tasks[i] = next;
    commit([id]);
    return { before, after: copyTask(next) };
  }

  function replaceAllTasks(list) {
    const { tasks: normalized, invalid } = normalizeTaskList(list);
    tasks = normalized;
    recentlyDeleted.clear();
    commit(normalized.map((t) => t.id));
    return { count: tasks.length, invalid };
  }

  /** Recomputes reminder times, e.g. after the default reminder time changes. */
  function refreshReminderTimes() {
    tasks = tasks.map((t) => ({ ...t, reminderAt: computeReminderAt(t) }));
    commit([]);
  }

  /* ---------- Sorting & views ---------- */

  function dueMs(task) {
    const d = dueDateTime(task);
    return d ? d.getTime() : Number.POSITIVE_INFINITY;
  }

  /** Overdue → earliest deadline → high priority → oldest first. */
  function compareTasks(a, b, now = new Date()) {
    const ao = isOverdue(a, now); const bo = isOverdue(b, now);
    if (ao !== bo) return ao ? -1 : 1;
    const ad = dueMs(a); const bd = dueMs(b);
    if (ad !== bd) return ad < bd ? -1 : 1;
    const pr = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
    if (pr !== 0) return pr;
    return a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0;
  }

  const sortTasks = (list, now = new Date()) => [...list].sort((a, b) => compareTasks(a, b, now));
  const byCompletedDesc = (a, b) => (b.completedAt || '').localeCompare(a.completedAt || '');

  const pendingTasks = (now = new Date()) => sortTasks(tasks.filter((t) => t.status === 'pending'), now);
  const completedTasks = () => tasks.filter((t) => t.status === 'completed').sort(byCompletedDesc);

  /** Sections for each task view: today | upcoming | all | completed. */
  function getView(view, now = new Date()) {
    const today = todayKey(now);
    const pending = pendingTasks(now);
    const overdue = pending.filter((t) => isOverdue(t, now));
    const notOverdue = pending.filter((t) => !isOverdue(t, now));

    switch (view) {
      case 'today':
        return [
          { key: 'overdue', label: 'Overdue', tasks: overdue },
          { key: 'today', label: 'Today', tasks: notOverdue.filter((t) => t.dueDate === today) },
        ];
      case 'upcoming': {
        const groups = new Map();
        for (const t of notOverdue.filter((x) => x.dueDate && x.dueDate > today)) {
          if (!groups.has(t.dueDate)) groups.set(t.dueDate, []);
          groups.get(t.dueDate).push(t);
        }
        return [...groups.entries()].map(([date, list]) => ({ key: date, label: relativeDayLabel(date, now), tasks: list }));
      }
      case 'completed':
        return [{ key: 'completed', label: 'Completed', tasks: completedTasks() }];
      case 'all':
      default:
        return [
          { key: 'overdue', label: 'Overdue', tasks: overdue },
          { key: 'scheduled', label: 'Scheduled', tasks: notOverdue.filter((t) => t.dueDate) },
          { key: 'nodate', label: 'No due date', tasks: notOverdue.filter((t) => !t.dueDate) },
        ];
    }
  }

  function getViewCounts(now = new Date()) {
    const count = (v) => getView(v, now).reduce((n, s) => n + s.tasks.length, 0);
    return { today: count('today'), upcoming: count('upcoming'), all: count('all'), completed: count('completed') };
  }

  /* ---------- Date filters (My Tasks list and board) ---------- */

  const DATE_FILTERS = Object.freeze([
    { id: 'any', label: 'Any date' },
    { id: 'overdue', label: 'Overdue' },
    { id: 'today', label: 'Today' },
    { id: 'tomorrow', label: 'Tomorrow' },
    { id: 'week', label: 'This week' },
    { id: 'month', label: 'This month' },
    { id: 'nodate', label: 'No date' },
    { id: 'custom', label: 'Custom' },
  ]);

  /** The inclusive date range of a filter as YYYY-MM-DD keys (null ends are open). Weeks run Monday–Sunday. */
  function dateFilterRange(filter, now = new Date()) {
    const day = startOfDay(now);
    switch (filter?.type) {
      case 'today': return { from: toDateKey(day), to: toDateKey(day) };
      case 'tomorrow': { const k = toDateKey(addDays(day, 1)); return { from: k, to: k }; }
      case 'week': {
        const monday = addDays(day, -((day.getDay() + 6) % 7));
        return { from: toDateKey(monday), to: toDateKey(addDays(monday, 6)) };
      }
      case 'month': {
        const first = new Date(day.getFullYear(), day.getMonth(), 1);
        const last = new Date(day.getFullYear(), day.getMonth() + 1, 0);
        return { from: toDateKey(first), to: toDateKey(last) };
      }
      case 'custom': {
        let from = isValidDateKey(filter.from) ? filter.from : null;
        let to = isValidDateKey(filter.to) ? filter.to : null;
        if (from && to && from > to) [from, to] = [to, from];
        return { from, to };
      }
      default: return null;
    }
  }

  /** Filters for periods that contain today also show overdue tasks, so nothing late is hidden. */
  const INCLUDES_OVERDUE = new Set(['today', 'week', 'month']);

  /**
   * Whether a task matches a date filter. Tasks match on their due date; completed
   * tasks also match on the day they were completed. "Today", "This week" and
   * "This month" also include open overdue tasks, so each wider filter shows
   * everything the narrower one does.
   */
  function matchesDateFilter(task, filter, now = new Date()) {
    const type = filter?.type || 'any';
    if (type === 'any') return true;
    if (type === 'nodate') return !task.dueDate;
    if (type === 'overdue') return isOverdue(task, now);
    if (INCLUDES_OVERDUE.has(type) && isOverdue(task, now)) return true;
    const range = dateFilterRange(filter, now);
    if (!range || (!range.from && !range.to)) return true;
    const inRange = (key) => Boolean(key) && (!range.from || key >= range.from) && (!range.to || key <= range.to);
    if (inRange(task.dueDate)) return true;
    return task.status === 'completed' && Boolean(task.completedAt) && inRange(toDateKey(new Date(task.completedAt)));
  }

  /**
   * Open-task counts for each date filter chip. "Today" counts what is still due today;
   * overdue tasks (which it also shows) have their own count, so nothing is counted twice.
   */
  function getDateFilterCounts({ category = '' } = {}, now = new Date()) {
    const open = tasks.filter((t) => t.status === 'pending' && matchesCategory(t, category));
    const counts = {};
    for (const f of DATE_FILTERS) {
      if (f.id === 'custom' || f.id === 'any') continue;
      counts[f.id] = open.filter((t) => matchesDateFilter(t, { type: f.id }, now)).length;
    }
    counts.today -= counts.overdue;
    counts.any = open.length;
    return counts;
  }

  /** Lower-case without accents, so "cafe" finds "Café". */
  const foldText = (s) => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const searchWords = (query) => foldText(query).split(/\s+/).filter(Boolean);

  /** Whether every word of a search is in the task's title, notes or category. */
  function matchesSearch(task, query) {
    const text = foldText(`${task.title}\n${task.description}\n${task.category || ''}`);
    return searchWords(query).every((w) => text.includes(w));
  }

  /** A search looks through every task; otherwise the date and category filters apply. */
  const matchesFilters = (task, filter, { category = '', search = '' }, now) => (search
    ? matchesSearch(task, search)
    : matchesDateFilter(task, filter, now) && matchesCategory(task, category));

  /** Grouped sections for the list layout. status: open | completed | all. */
  function getListSections(filter, status = 'open', options = {}, now = new Date()) {
    const matching = tasks.filter((t) => matchesFilters(t, filter, options, now));
    const sections = [];
    if (status !== 'completed') {
      const open = sortTasks(matching.filter((t) => t.status === 'pending'), now);
      const overdue = open.filter((t) => isOverdue(t, now));
      sections.push({ key: 'overdue', label: 'Overdue', tasks: overdue });
      const groups = new Map();
      for (const t of open.filter((x) => !isOverdue(x, now) && x.dueDate)) {
        if (!groups.has(t.dueDate)) groups.set(t.dueDate, []);
        groups.get(t.dueDate).push(t);
      }
      for (const [date, list] of groups) sections.push({ key: date, label: relativeDayLabel(date, now), tasks: list });
      sections.push({ key: 'nodate', label: 'No due date', tasks: open.filter((t) => !isOverdue(t, now) && !t.dueDate) });
    }
    if (status !== 'open') {
      sections.push({ key: 'completed', label: 'Completed', tasks: matching.filter((t) => t.status === 'completed').sort(byCompletedDesc) });
    }
    return sections.map((sec) => ({ ...sec, tasks: sec.tasks.map((t) => ({ ...t, tags: [...t.tags] })) }));
  }

  /** Columns for the board layout: every stage (hidden ones flagged) with its matching tasks. */
  function getBoard(filter, options = {}, now = new Date()) {
    const matching = tasks.filter((t) => matchesFilters(t, filter, options, now));
    return stages.map((st) => {
      const list = matching.filter((t) => t.stage === st.id);
      const sorted = st.id === DONE_STAGE ? list.sort(byCompletedDesc) : sortTasks(list, now);
      return { stage: { ...st }, tasks: sorted.map((t) => ({ ...t, tags: [...t.tags] })) };
    });
  }

  /* ---------- Queries (used by chat) ---------- */

  function queryTasks(filter, { date, limit, stage, category } = {}, now = new Date()) {
    const today = todayKey(now);
    const tomorrow = toDateKey(addDays(now, 1));
    const pending = pendingTasks(now);
    let list; let label;
    switch (filter) {
      case 'today': list = pending.filter((t) => t.dueDate === today || isOverdue(t, now)); label = 'Today'; break;
      case 'tomorrow': list = pending.filter((t) => t.dueDate === tomorrow); label = 'Tomorrow'; break;
      case 'overdue': list = pending.filter((t) => isOverdue(t, now)); label = 'Overdue'; break;
      case 'upcoming': list = pending.filter((t) => t.dueDate && t.dueDate > today); label = 'Upcoming'; break;
      case 'completed': list = completedTasks(); label = 'Completed'; break;
      case 'date':
        list = sortTasks(tasks.filter((t) => t.dueDate === date), now);
        label = relativeDayLabel(date, now);
        break;
      case 'next': list = pending; label = 'Up next'; break;
      case 'category': {
        list = sortTasks(tasks.filter((t) => t.status === 'pending' && matchesCategory(t, category)), now);
        label = getCategories().find((c) => c.name.toLowerCase() === String(category).toLowerCase())?.name || cleanCategory(category) || 'Category';
        break;
      }
      case 'stage': {
        const st = getStage(stage);
        list = st ? (st.id === DONE_STAGE ? completedTasks() : sortTasks(tasks.filter((t) => t.stage === st.id), now)) : [];
        label = st ? st.name : 'Stage';
        break;
      }
      case 'pending':
      default: list = pending; label = 'Pending'; break;
    }
    const max = Math.min(Math.max(Number(limit) || (filter === 'next' ? 3 : 20), 1), 20);
    return { filter, label, total: list.length, tasks: list.slice(0, max).map((t) => ({ ...t })) };
  }

  /* ---------- Daily summary (always from real local data) ---------- */

  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

  function getDailySummary(now = new Date()) {
    const today = todayKey(now);
    const completedToday = tasks.filter((t) => t.status === 'completed' && t.completedAt && toDateKey(new Date(t.completedAt)) === today).length;
    const pending = pendingTasks(now);
    const overdue = pending.filter((t) => isOverdue(t, now));
    const dueToday = pending.filter((t) => t.dueDate === today && !isOverdue(t, now));
    const next = pending.find((t) => t.dueDate && dayDiff(t.dueDate, now) <= 0) || pending[0] || null;

    return {
      completedToday, dueToday: dueToday.length, overdue: overdue.length, pending: pending.length, next,
    };
  }

  return { NO_CATEGORY, MAX_CATEGORY, cleanCategory, canonicalCategory, getCategories, matchesCategory, PRIORITIES, STATUSES, EDITABLE_FIELDS, TaskError, TODO_STAGE, DONE_STAGE, LOCKED_STAGES, STAGE_COLORS, MAX_STAGES, DEFAULT_STAGES, normalizeStages, getStages, getStage, findStageByName, addStage, updateStage, moveStage, deleteStage, replaceStages, stageTaskCount, setTaskStage, DATE_FILTERS, dateFilterRange, matchesDateFilter, getDateFilterCounts, matchesSearch, searchWords, foldText, getListSections, getBoard, onTasksChange, cleanTitle, sanitizeFields, computeReminderAt, reminderLabel, describeOffset, normalizeStoredTask, normalizeTaskList, getTasks, getTask, createTask, updateTask, deleteTask, deleteTasks, canRestore, restoreTasks, completeTask, undoRepeatCompletion, stopRepeating, ALERT_REPEATS, reopenTask, replaceAllTasks, refreshReminderTimes, compareTasks, sortTasks, pendingTasks, completedTasks, getView, getViewCounts, queryTasks, getDailySummary, load, raw, setIdSource };
}
