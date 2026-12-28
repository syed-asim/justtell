import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createReplica, toDateKey, toTimeKey, addDays, type TaskInput } from '@justtell/core';
import { morningMessage } from '@justtell/core';
import { MAX_PLANNED, firstTime, planMorning, planReminders, readAnswer, wishOf } from '../src/reminders/plan.ts';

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

test('a task that comes back every few hours reminds at each of its times, today and the day after', (t) => {
  // An hourly task starts at its next time that is still to come, so the clock matters here.
  t.mock.timers.enable({ apis: ['Date'], now: now.getTime() });
  const p = plan([{ title: 'Feed the baby', dueTime: '12:00', repeat: { freq: 'hour', every: 4 } }]);
  assert.deepEqual(p.slice(0, 5).map(when), ['2026-03-11 12:00', '2026-03-11 16:00', '2026-03-11 20:00', '2026-03-12 12:00', '2026-03-12 16:00']);
  assert.match(p[1]!.body, /4:00/);
  // A last time of the day, and an end: nothing after either.
  const worked = plan([{ title: 'Checks', dueDate: day(1), dueTime: '10:00', repeat: { freq: 'hour', every: 2, last: '18:00', until: day(1) } }]);
  assert.deepEqual(worked.map(when), ['10:00', '12:00', '14:00', '16:00', '18:00'].map((time) => `${day(1)} ${time}`));
  // Reminded a quarter of an hour early, every time.
  const early = plan([{ title: 'Pills', dueDate: day(1), dueTime: '08:00', reminderOffset: 15, repeat: { freq: 'hour', every: 6 } }]);
  assert.deepEqual(early.slice(0, 4).map(when), [`${day(1)} 07:45`, `${day(1)} 13:45`, `${day(1)} 19:45`, `${day(2)} 07:45`]);
  // Not ticked off all day: the times still to come are announced all the same.
  const late = plan([{ title: 'Water', dueTime: '11:00', repeat: { freq: 'hour', every: 2 } }], { at: new Date(2026, 2, 11, 16, 30) });
  assert.deepEqual(late.slice(0, 2).map(when), ['2026-03-11 17:00', '2026-03-11 19:00']);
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

test('the morning message says how much the day holds, what comes first, and offers a plan', () => {
  const evening = new Date(2026, 2, 10, 20, 0);
  const { engine } = createReplica({ now: () => evening.getTime() });
  for (const t of [{ title: 'Dentist', dueDate: day(0), dueTime: '15:00' }, { title: 'Report', dueDate: day(0) }, { title: 'Bread', dueDate: day(0) }, { title: 'Bank', dueDate: day(0) }] as TaskInput[]) engine.createTask(t);
  const message = morningMessage(engine.getTasks(), { defaultReminderTime: '09:00' }, evening);
  const p = planMorning(message, { now: evening.getTime(), language: 'en' })!;
  assert.equal(when(p), `${day(0)} 08:00`);
  assert.equal(p.title, '4 things for today');
  assert.equal(p.body, 'First: Dentist, 3:00 PM. Shall I plan the day?');
  assert.equal(p.morning, day(0));
  assert.ok(p.id.startsWith(`jt|morning|${day(0)}|`));
  // The same message is not scheduled twice; a changed one replaces it.
  assert.equal(planMorning(message, { now: evening.getTime(), language: 'en' })!.id, p.id);
  engine.createTask({ title: 'Call Sam', dueDate: day(0) });
  assert.notEqual(planMorning(morningMessage(engine.getTasks(), {}, evening), { now: evening.getTime(), language: 'en' })!.id, p.id);
  // In the person's language, with its own digits.
  const ar = planMorning(message, { now: evening.getTime(), language: 'ar' })!;
  assert.notEqual(ar.title, p.title);
  assert.ok(!/\{/.test(`${ar.title}${ar.body}`));
});

test('no morning message without one to give, or once its time has passed', () => {
  assert.equal(planMorning(null, { now: now.getTime(), language: 'en' }), null);
  const at = new Date(2026, 2, 11, 8, 0);
  assert.equal(planMorning({ at, day: day(0), n: 4, first: null }, { now: at.getTime(), language: 'en' }), null);
  assert.equal(planMorning({ at, day: day(0), n: 4, first: null }, { now: at.getTime() - 1000, language: 'en' })!.body, 'Shall I plan the day?');
});

test('an answer typed on a reminder is told to the assistant, about that task', () => {
  const on = { pending: true, planWords: 'Plan my day' };
  assert.deepEqual(wishOf({ action: 'tell', text: '  moved to Friday ', taskId: 't1' }, on), { do: 'say', text: 'moved to Friday', about: 't1' });
  assert.deepEqual(wishOf({ action: 'tell', text: 'done already', taskId: 't1' }, { ...on, pending: false }), { do: 'say', text: 'done already', about: null }, 'a finished task is not what the words are about');
  assert.deepEqual(wishOf({ action: 'tell', text: '   ', taskId: 't1' }, on), { do: 'open', taskId: 't1' }, 'nothing typed: the task is shown');
  assert.deepEqual(wishOf({ action: 'done', taskId: 't1' }, on), { do: 'done', taskId: 't1' });
  assert.deepEqual(wishOf({ action: 'snooze', taskId: 't1' }, on), { do: 'snooze', taskId: 't1' });
  assert.deepEqual(wishOf({ action: 'expo.modules.notifications.actions.DEFAULT', taskId: 't1' }, on), { do: 'open', taskId: 't1' });
  assert.equal(wishOf({ action: 'done', taskId: 't1' }, { ...on, pending: false }), null);
  assert.equal(wishOf({ action: 'done' }, on), null);
});

test('the morning message: its button asks for a plan, typed words are sent as they are, a tap opens today', () => {
  const on = { pending: false, planWords: 'Plan my day' };
  assert.deepEqual(wishOf({ action: 'plan', morning: '2026-03-11' }, on), { do: 'say', text: 'Plan my day', about: null });
  assert.deepEqual(wishOf({ action: 'tell', text: 'I am sick today', morning: '2026-03-11' }, on), { do: 'say', text: 'I am sick today', about: null });
  assert.deepEqual(wishOf({ action: 'expo.modules.notifications.actions.DEFAULT', morning: '2026-03-11' }, on), { do: 'home' });
});

const DEFAULT = 'expo.modules.notifications.actions.DEFAULT';
const handed = (content: object, more: object = {}) => ({ actionIdentifier: 'done', notification: { date: 1, request: { identifier: 'jt|t1|123|abc', trigger: null, content: { title: 'Dentist', body: 'Due today', ...content } } }, ...more });

test('an answer reads the same from the open app and from the background task', () => {
  const expected = { id: 'jt|t1|123|abc', action: 'done', text: null, taskId: 't1', morning: null, reply: false };
  // The open app gets the notification's data unpacked; the background task on Android still as text.
  assert.deepEqual(readAnswer(handed({ data: { taskId: 't1' } })), expected);
  assert.deepEqual(readAnswer(handed({ dataString: '{"taskId":"t1"}' })), expected);
  assert.deepEqual(readAnswer(handed({ data: null, dataString: '{"taskId":"t1"}' })), expected);
  assert.deepEqual(readAnswer({ ...handed({ dataString: '{"taskId":"t1"}' }), actionIdentifier: 'tell', userText: 'they never picked up' }), { ...expected, action: 'tell', text: 'they never picked up' });
  assert.deepEqual(readAnswer({ ...handed({ dataString: '{"morning":"2026-03-11"}' }), actionIdentifier: 'tell', userText: 'I am sick' }), { ...expected, action: 'tell', text: 'I am sick', taskId: null, morning: '2026-03-11' });
  assert.deepEqual(readAnswer({ ...handed({ data: { reply: true } }), actionIdentifier: DEFAULT }), { ...expected, action: DEFAULT, taskId: null, reply: true });
});

test('what is not an answer to one of our notifications is left alone', () => {
  for (const raw of [null, undefined, 'x', {}, { actionIdentifier: 'done' }, { actionIdentifier: 'done', notification: null }, handed({}), handed({ dataString: 'not json' }), handed({ data: { taskId: 7 } }), handed({ data: { other: 'x' } }),
    { notification: { request: { identifier: 'x', content: { data: { taskId: 't1' } } } } }, { notification: null, data: { dataString: '{}' } }]) {
    assert.equal(readAnswer(raw), null, JSON.stringify(raw));
  }
});

test('a tap on the assistant’s reply shows the first screen, whatever else it says', () => {
  const on = { pending: true, planWords: 'Plan my day' };
  assert.deepEqual(wishOf({ action: DEFAULT, reply: true }, on), { do: 'home' });
  assert.deepEqual(wishOf({ action: 'tell', text: 'again', reply: true }, on), { do: 'home' });
});

test('the same answer is carried out once, also when the phone hands it over again later', () => {
  const kept = new Map<string, string>();
  const store = { get: (k: string) => kept.get(k) ?? null, set: (k: string, v: string | null) => { if (v === null) kept.delete(k); else kept.set(k, v); } };
  assert.equal(firstTime('jt|t1|123|abc|done', store), true);
  assert.equal(firstTime('jt|t1|123|abc|done', store), false);
  assert.equal(firstTime('jt|t1|123|abc|tell', store), true); // another button on the same notification
  assert.equal(firstTime('jt|t1|999|abc|done', store), true); // the next reminder for the same task
  for (let i = 0; i < 60; i++) firstTime(`k${i}`, store);
  assert.equal(JSON.parse(kept.get('answered')!).length, 40); // it doesn't grow for ever
  assert.equal(firstTime('k59', store), false);
  // Whatever was kept there before, it starts again without failing.
  kept.set('answered', 'not json'); assert.equal(firstTime('a', store), true);
  kept.set('answered', '{"a":1}'); assert.equal(firstTime('a', store), true);
});
