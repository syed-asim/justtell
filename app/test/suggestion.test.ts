import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addDays, createReplica, makeOffer, toDateKey, type Action, type TaskInput } from '@justtell/core';
import { clearsDay, linesOf } from '../src/features/suggestion.ts';

const now = new Date(2026, 2, 11, 8, 0); // a Wednesday, 8:00
const day = (n: number) => toDateKey(addDays(now, n));
function world(inputs: TaskInput[]) {
  const { engine } = createReplica({ now: () => now.getTime() });
  for (const input of inputs) engine.createTask(input);
  const id = (title: string) => engine.getTasks().find((x) => x.title === title)!.id;
  return { engine, id, tasks: () => engine.getTasks() };
}
const DAY: TaskInput[] = [{ title: 'Dentist', dueDate: day(0), dueTime: '15:00' }, { title: 'Report', dueDate: day(0) }, { title: 'Bread', dueDate: day(0) }, { title: 'Bank', dueDate: day(-1) }, { title: 'Standup', dueDate: day(0), dueTime: '09:00' }];
const read = (lines: ReturnType<typeof linesOf>) => lines.map((x) => `${x.title} → ${x.to}${x.guessed ? ' (guess)' : ''}${x.index === null ? ' (fixed)' : ''}`);

test('a plan reads in the order of the day, with the fixed times in between', () => {
  const w = world(DAY);
  const offer = makeOffer({ id: 'o', kind: 'plan', say: 'x', actions: [
    { do: 'move', id: w.id('Bread'), time: '16:30', guess: true }, { do: 'move', id: w.id('Report'), time: '10:00', guess: true }, { do: 'move', id: w.id('Bank'), date: day(0), time: '11:30', guess: true },
  ], day: day(0) });
  const lines = linesOf(offer, w.tasks(), now, 'en');
  assert.deepEqual(read(lines), ['Standup → 9:00 AM (fixed)', 'Report → 10:00 AM (guess)', 'Bank → 11:30 AM (guess)', 'Dentist → 3:00 PM (fixed)', 'Bread → 4:30 PM (guess)']);
  assert.deepEqual(lines.map((x) => x.index), [null, 1, 2, null, 0], 'each line knows which action it is, to leave it out');
  assert.equal(new Set(lines.map((x) => x.key)).size, 5);
});

test('a sick day: what moves says where to, and a message shows its words', () => {
  const w = world(DAY);
  const actions: Action[] = [{ do: 'move', id: w.id('Report'), date: day(1), guess: true }, { do: 'move', id: w.id('Bread'), date: day(3), guess: true }, { do: 'draft', id: w.id('Dentist'), text: 'Hello, I am not well today.' }];
  const offer = makeOffer({ id: 'o', kind: 'sick', say: 'x', actions, day: day(0) });
  const lines = linesOf(offer, w.tasks(), now, 'en');
  assert.deepEqual(read(lines), ['Report → Tomorrow (guess)', 'Bread → Saturday (guess)', 'Dentist → a message to send']);
  assert.deepEqual(lines.map((x) => x.icon), ['move', 'move', 'message']);
  assert.equal(lines[2]!.more, 'Hello, I am not well today.');
  assert.equal(lines.every((x) => x.index !== null), true, 'no fixed lines: only a plan needs the rest of the day');
  // In the person's language.
  assert.deepEqual(read(linesOf(offer, w.tasks(), now, 'es')).at(-1), 'Dentist → un mensaje para enviar');

  // "Clear my day" is promised only when nothing of today is left untouched.
  assert.equal(clearsDay(offer, new Set(), w.tasks(), now), false, 'the standup is still there');
  w.engine.completeTask(w.id('Standup'));
  assert.equal(clearsDay(offer, new Set(), w.tasks(), now), true);
  assert.equal(clearsDay(offer, new Set([1]), w.tasks(), now), false, 'the bread was left out');
  assert.equal(clearsDay({ ...offer, kind: 'plan' }, new Set(), w.tasks(), now), false);
});

test('what was finished or deleted since is not listed; other changes say what they do', () => {
  const w = world(DAY);
  const ids = { report: w.id('Report'), bread: w.id('Bread'), dentist: w.id('Dentist'), bank: w.id('Bank') };
  const sick = makeOffer({ id: 'o', kind: 'sick', say: 'x', actions: [{ do: 'move', id: ids.report, date: day(1) }, { do: 'move', id: ids.bread, date: day(1) }, { do: 'move', id: 'gone', date: day(1) }], day: day(0) });
  w.engine.completeTask(ids.report);
  assert.deepEqual(read(linesOf(sick, w.tasks(), now, 'en')), ['Bread → Tomorrow']);
  w.engine.deleteTask(ids.bread);
  assert.deepEqual(linesOf(sick, w.tasks(), now, 'en'), []);

  const changes = makeOffer({ id: 'c', kind: 'changes', say: 'x', day: day(0), actions: [
    { do: 'delete', id: ids.dentist }, { do: 'delete', id: ids.report }, { do: 'done', id: ids.bank }, { do: 'rename', id: ids.bank, title: 'Call the bank' },
    { do: 'add', title: 'Gym', date: day(1), time: '07:00' }, { do: 'add', title: 'Write to the landlord', draft: 'Hello' }, { do: 'repeat', id: ids.bank, repeat: { freq: 'day' } }, { do: 'none', why: 'talk' },
  ] });
  const lines = linesOf(changes, w.tasks(), now, 'en');
  assert.deepEqual(read(lines), ['Dentist → Delete', 'Report → Delete', 'Bank → Completed', 'Bank → Call the bank', 'Gym → Tomorrow, 7:00 AM', 'Write to the landlord → a message to send', 'Bank → Every day']);
  assert.deepEqual(lines.map((x) => x.danger), [true, true, false, false, false, false, false]);
});
