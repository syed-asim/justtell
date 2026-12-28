/**
 * A day or time the person seemed to mean, but did not say for certain: the task is kept as
 * they said it, and the assistant's idea waits under its reply for a yes.
 */
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { checkActions, createReplica, generateId, openOffer, runMessage, translate } from '../src/index.js';

mock.timers.enable({ apis: ['Date'], now: new Date(2026, 2, 12, 8, 0) }); // Thursday 12 March 2026, 8 am
const TODAY = '2026-03-12'; const TOMORROW = '2026-03-13';

function person(language = 'en') {
  const replica = createReplica({ language });
  let context = null;
  const run = (options) => { mock.timers.tick(5); const r = runMessage({ replica, id: generateId(), context, ...options }); context = JSON.parse(JSON.stringify(r.context)); p.last = r; return r.reply; };
  const p = {
    replica,
    /** What a model did with a message, with its own reply. */
    model: (text, actions, inWords) => run({ text, actions, inWords }),
    say: (text) => run({ text }),
    answer: (yes, skip) => run({ answer: { yes, skip }, quiet: true }),
    offer: () => openOffer(context),
    task: (title) => replica.engine.getTasks().find((t) => t.title === title),
    add: (input) => replica.engine.createTask(input, 'manual'),
  };
  return p;
}

test('a new task is kept as said, and the day it seems to have waits for a yes', () => {
  const p = person();
  const reply = p.model('first finish the slides, then the client call tomorrow at ten', [
    { do: 'add', title: 'Finish the slides', suggest: { date: TOMORROW } },
    { do: 'add', title: 'Client call', date: TOMORROW, time: '10:00' },
  ], 'Added the slides and the client call tomorrow at 10. Put the slides on tomorrow as well?');
  assert.equal(p.task('Finish the slides').dueDate, null, 'not set before a yes');
  assert.equal(p.task('Client call').dueDate, TOMORROW);
  assert.equal(reply.text, 'Added the slides and the client call tomorrow at 10. Put the slides on tomorrow as well?');
  const offer = p.offer();
  assert.ok(offer, 'a suggestion waits');
  assert.equal(offer.id, reply.id, 'under this reply');
  assert.deepEqual(offer.actions, [{ do: 'move', id: p.task('Finish the slides').id, date: TOMORROW, time: null }]);
  p.answer(true, []);
  assert.equal(p.task('Finish the slides').dueDate, TOMORROW);
  assert.equal(p.offer(), null, 'answered');
});

test('“yes”, said or typed, takes the suggestion too; “no” leaves the task as it was said', () => {
  const p = person();
  p.model('book the vet, maybe Saturday', [{ do: 'add', title: 'Book the vet', suggest: { date: '2026-03-14' } }], 'Added booking the vet. On Saturday?');
  p.say('yes');
  assert.equal(p.task('Book the vet').dueDate, '2026-03-14');

  const q = person();
  q.model('book the vet, maybe Saturday', [{ do: 'add', title: 'Book the vet', suggest: { date: '2026-03-14' } }], 'Added booking the vet. On Saturday?');
  q.say('no');
  assert.equal(q.task('Book the vet').dueDate, null);
  assert.equal(q.task('Book the vet').status, 'pending', 'still on the list');
  assert.equal(q.offer(), null);
});

test('a move can be only a suggestion: nothing moves until yes', () => {
  const p = person();
  const report = p.add({ title: 'Write the report', dueDate: TODAY });
  p.model('I might get to the report tomorrow', [{ do: 'move', id: report.id, suggest: { date: TOMORROW } }], 'Move the report to tomorrow?');
  assert.equal(p.task('Write the report').dueDate, TODAY);
  assert.deepEqual(p.offer().actions, [{ do: 'move', id: report.id, date: TOMORROW, time: null }]);
  p.answer(true, []);
  assert.equal(p.task('Write the report').dueDate, TOMORROW);
});

test('a time alone is offered for the next time it comes, and keeps a day the task has', () => {
  const p = person();
  p.model('call mum', [{ do: 'add', title: 'Call mum', suggest: { time: '07:00' } }], 'Added. At 7?');
  assert.deepEqual(p.offer().actions.map((a) => [a.date, a.time]), [[TOMORROW, '07:00']], '7 am has passed today');
  const q = person();
  const gym = q.add({ title: 'Gym', dueDate: '2026-03-16' });
  q.model('gym on Monday, early probably', [{ do: 'move', id: gym.id, suggest: { time: '06:30' } }], 'Early, at 6:30?');
  assert.deepEqual(q.offer().actions.map((a) => [a.date, a.time]), [['2026-03-16', '06:30']]);
});

test('nothing is offered that the task has already, and a broken suggestion is simply left out', () => {
  const p = person();
  p.model('dentist tomorrow', [{ do: 'add', title: 'Dentist', date: TOMORROW, suggest: { date: TOMORROW } }], 'The dentist is on tomorrow.');
  assert.equal(p.offer(), null);
  p.model('pay rent', [{ do: 'add', title: 'Pay rent', suggest: { date: '2026-02-31', time: 'soon' } }], 'Added paying the rent.');
  assert.ok(p.task('Pay rent'), 'the task is there all the same');
  assert.equal(p.offer(), null);
  assert.deepEqual(checkActions([{ do: 'add', title: 'X', suggest: { date: 'nope' } }], []), [{ do: 'add', title: 'X', date: null, time: null, repeat: null }]);
  assert.throws(() => checkActions([{ do: 'move', id: 'a' }], ['a']), /when/, 'a move with nothing in it is still refused');
});

test('when the model’s own words can’t be used, the app asks in its own', () => {
  const p = person('de');
  const twin = p.add({ title: 'Folien fertig machen' });
  // The same task again: the app answers itself ("already there"), so the model's sentence is not used.
  p.model('zuerst die Folien fertig machen', [{ do: 'add', title: 'Folien fertig machen' }, { do: 'move', id: twin.id, suggest: { date: TOMORROW } }], 'Folien hinzugefügt. Auch morgen?');
  assert.ok(p.last.reply.text.endsWith(translate('de', 'a.suggestSay')), p.last.reply.text);
  assert.equal(p.offer().say, translate('de', 'a.suggestSay'));
});
