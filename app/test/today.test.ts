import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { addDays, createReplica, toDateKey, type TaskInput } from '@justtell/core';
import { FRESH_MS, freshReply, todayOf } from '../src/features/today.ts';

const now = new Date(2026, 2, 11, 10, 0); // a Wednesday, 10:00
const day = (n: number) => toDateKey(addDays(now, n));
/** Tasks made one second apart, the last one just before `now`. */
function make(inputs: (TaskInput & { done?: boolean })[]) {
  mock.timers.enable({ apis: ['Date'], now: now.getTime() - 1000 * inputs.length });
  try {
    const { engine } = createReplica();
    for (const { done, ...input } of inputs) { const task = engine.createTask(input); if (done) engine.completeTask(task.id); mock.timers.tick(1000); }
    return engine.getTasks();
  } finally { mock.timers.reset(); }
}
const titles = (list: { title: string }[]) => list.map((x) => x.title);

test('today: tasks with a time first, then the rest; the next one is still ahead', () => {
  const t = todayOf(make([
    { title: 'Bread', dueDate: day(0) }, { title: 'Standup', dueDate: day(0), dueTime: '09:00' }, { title: 'Call mum', dueDate: day(0), dueTime: '17:00' },
    { title: 'Dentist', dueDate: day(0), dueTime: '11:30' }, { title: 'Tomorrow', dueDate: day(1) },
  ]), now);
  assert.deepEqual(titles(t.open), ['Standup', 'Dentist', 'Call mum', 'Bread']);
  assert.equal(t.next?.title, 'Dentist');
  assert.deepEqual([t.done, t.earlier, t.noDay], [[], [], []]);
});

test('nothing ahead: no "first" is named', () => {
  assert.equal(todayOf(make([{ title: 'Standup', dueDate: day(0), dueTime: '09:00' }, { title: 'Bread', dueDate: day(0) }]), now).next, null);
  assert.equal(todayOf([], now).next, null);
});

test('earlier days, no day, and what was finished today', () => {
  const t = todayOf(make([
    { title: 'Tap', dueDate: day(-9) }, { title: 'Bank', dueDate: day(-1), dueTime: '10:00' }, { title: 'Bank early', dueDate: day(-1), dueTime: '08:00' },
    { title: 'Someday' }, { title: 'Later idea' }, { title: 'Paid', dueDate: day(-2), done: true }, { title: 'Walk', dueDate: day(0), done: true },
  ]), now);
  assert.deepEqual(titles(t.earlier), ['Bank early', 'Bank', 'Tap']);
  assert.deepEqual(titles(t.noDay), ['Later idea', 'Someday']);
  assert.deepEqual(titles(t.done), ['Paid', 'Walk']);
  assert.deepEqual(t.open, []);
});

test('a reply is shown at the top only while it is fresh and the last thing said', () => {
  const at = (ms: number) => new Date(now.getTime() - ms).toISOString();
  const reply = { role: 'assistant', createdAt: at(60_000) };
  assert.equal(freshReply([{ role: 'user', createdAt: at(61_000) }, reply], now.getTime()), reply);
  assert.equal(freshReply([reply, { role: 'user', createdAt: at(1000) }], now.getTime()), null);
  assert.equal(freshReply([{ role: 'assistant', createdAt: at(FRESH_MS + 1) }], now.getTime()), null);
  assert.equal(freshReply([], now.getTime()), null);
});
