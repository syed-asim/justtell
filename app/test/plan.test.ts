import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createReplica, toDateKey, toTimeKey, addDays, type TaskInput } from '@justtell/core';
import { MAX_PLANNED, planReminders } from '../src/reminders/plan.ts';

const now = new Date(2026, 2, 11, 10, 0); // a Wednesday
const day = (n: number) => toDateKey(addDays(now, n));
function plan(inputs: TaskInput[], more: { at?: Date; snoozes?: { i: number; at: number }[]; language?: string } = {}) {
  const { engine } = createReplica({ now: () => now.getTime() });
  const tasks = inputs.map((t) => engine.createTask(t));
  inputs.forEach((t, i) => { if (t.status === 'completed') engine.completeTask(tasks[i]!.id); });
  return planReminders(engine.getTasks(), { now: (more.at || now).getTime(), language: more.language || 'en', snoozes: more.snoozes?.map((s) => ({ taskId: tasks[s.i]!.id, at: s.at })) });
}
const when = (p: { at: number }) => { const d = new Date(p.at); return `${toDateKey(d)} ${toTimeKey(d)}`; };

test('a task is announced at its time, or at the default time when it has none', () => {
  const p = plan([{ title: 'Dentist', dueDate: day(1), dueTime: '15:30' }, { title: 'Rent', dueDate: day(2) }, { title: 'Someday' }]);
  assert.deepEqual(p.map((x) => [x.title, when(x)]), [['Dentist', `${day(1)} 15:30`], ['Rent', `${day(2)} 09:00`]]);
  assert.match(p[0]!.body, /^Due .*3:30/);
});

test('earlier reminders, custom reminders and switched-off ones', () => {
  const at = new Date(2026, 2, 15, 8, 5).toISOString();
  const p = plan([{ title: 'A', dueDate: day(1), dueTime: '15:00', reminderOffset: 30 }, { title: 'B', reminderEnabled: true, reminderOffset: 'custom', reminderAt: at }, { title: 'C', dueDate: day(1), reminderEnabled: false }, { title: 'Past', dueDate: day(0), dueTime: '09:00' }]);
  assert.deepEqual(p.map((x) => [x.title, when(x)]), [['A', `${day(1)} 14:30`], ['B', '2026-03-15 08:05']]);
});

test('a repeating task keeps reminding even if it is never ticked off', () => {
  const p = plan([{ title: 'Gym', dueDate: day(5), dueTime: '07:00', repeat: { freq: 'week', every: 1, days: [1, 4] } }]);
  assert.deepEqual(p.map(when), ['2026-03-16 07:00', '2026-03-19 07:00', '2026-03-23 07:00', '2026-03-26 07:00', '2026-03-30 07:00']);
  const late = plan([{ title: 'Pills', dueDate: day(0), dueTime: '21:00', repeat: { freq: 'day' } }], { at: new Date(2026, 2, 25, 12, 0) });
  assert.equal(when(late[0]!), '2026-03-25 21:00');
});

test('a repeat with an end stops, and one counted from finishing waits', () => {
  assert.equal(plan([{ title: 'X', dueDate: day(1), dueTime: '08:00', repeat: { freq: 'day', limit: 3 } }]).length, 3);
  assert.equal(plan([{ title: 'X', dueDate: day(1), dueTime: '08:00', repeat: { freq: 'day', until: day(2) } }]).length, 2);
  assert.equal(plan([{ title: 'X', dueDate: day(1), dueTime: '08:00', repeat: { freq: 'day', every: 3, from: 'completion' } }]).length, 1);
});

test('"keep reminding me" adds follow-ups, with the alarm if it was chosen', () => {
  const p = plan([{ title: 'Oven', dueDate: day(0), dueTime: '11:00', alarmSound: true, alertRepeat: 5 }]);
  assert.deepEqual(p.map((x) => when(x).slice(11)), ['11:00', '11:05', '11:10', '11:15', '11:20', '11:25']);
  assert.ok(p.every((x) => x.alarm));
});

test('snoozed tasks come back; finished ones do not', () => {
  const at = now.getTime() + 600_000;
  assert.deepEqual(plan([{ title: 'A' }, { title: 'B', status: 'completed' }], { snoozes: [{ i: 0, at }, { i: 1, at }] }).map((x) => x.title), ['A']);
});

test('never more than the phone allows, soonest first, and stable ids', () => {
  const many = Array.from({ length: 90 }, (_, i) => ({ title: `T${i}`, dueDate: day(1 + (i % 50)), dueTime: '08:00' }));
  const p = plan(many);
  assert.equal(p.length, MAX_PLANNED);
  assert.ok(p.every((x, i) => !i || p[i - 1]!.at <= x.at));
  assert.equal(new Set(p.map((x) => x.id)).size, p.length);
  const { engine } = createReplica({ now: () => now.getTime() }); const t = engine.createTask({ title: 'Same', dueDate: day(1) });
  const run = () => planReminders(engine.getTasks(), { now: now.getTime(), language: 'en' })[0]!.id;
  const before = run(); assert.equal(run(), before);
  engine.updateTask(t.id, { title: 'Renamed' }); assert.notEqual(run(), before);
});

test('the text follows the language', () => assert.match(plan([{ title: 'Pan', dueDate: day(1), dueTime: '17:00' }], { language: 'es' })[0]!.body, /^(Vence|Para|Fecha)/));
