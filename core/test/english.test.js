import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createReplica, runMessage, generateId, detectLanguage } from '../src/index.js';

mock.timers.enable({ apis: ['Date'], now: new Date(2026, 2, 12, 15, 0) }); // Thursday afternoon

function talk() {
  const replica = createReplica({ language: 'en' }); let context = null;
  const say = (text) => { mock.timers.tick(5); const r = runMessage({ replica, id: generateId(), text, context }); context = r.context; return r.reply; };
  return { say, tasks: () => replica.engine.getTasks(), replica };
}

const ADD = [
  ['Remind me to call Ahmed tomorrow at 5pm', 'Call Ahmed', '2026-03-13', '17:00'],
  ['gym every monday and thursday at 7am', 'Gym', '2026-03-16', '07:00', [1, 4]],
  ['I need to submit the report by Friday', 'Submit the report', '2026-03-13', null],
  ['Buy milk, eggs and bread', 'Buy milk, eggs and bread', null, null],
  ['Dentist on 20 March at 3:30 pm', 'Dentist', '2026-03-20', '15:30'],
  ['Pay rent next week', 'Pay rent', '2026-03-16', null],
  ['take medicine every day at 9 pm', 'Take medicine', '2026-03-12', '21:00'],
  ['meeting in 2 hours', 'Meeting', '2026-03-12', '17:00'],
];
for (const [text, title, date, time, days] of ADD) {
  test(`en: ${text}`, () => {
    assert.equal(detectLanguage(text, 'en').lang, 'en');
    const { say, tasks } = talk(); const r = say(text); const list = tasks();
    assert.equal(list.length, 1, r.text);
    assert.deepEqual([list[0].title, list[0].dueDate, list[0].dueTime], [title, date, time]);
    if (days) assert.deepEqual(list[0].repeat.days, days);
  });
}

test('en: conversation', () => {
  const { say, tasks } = talk();
  say('Call Ana tomorrow at 10am, and pay the electricity bill on Friday');
  assert.equal(tasks().length, 2);
  assert.equal(say('move it to monday').log[0].type, 'UPDATED');
  assert.equal(tasks()[1].dueDate, '2026-03-16');
  assert.equal(say('what do I have tomorrow?').queries[0].filter, 'tomorrow');
  assert.equal(say('mark call ana as done').log[0].type, 'COMPLETED');
  assert.equal(say('delete the electricity bill').log[0].type, 'DELETED');
  assert.equal(say('undo').log[0].type, 'RESTORED');
  const day = say("how's my day?"); assert.equal(day.log.length, 0); assert.ok(day.text);
  say('water the plants every day at 8am');
  assert.match(say('I watered the plants').text + say('mark water the plants as done').text, /comes back|marked/);
});

test('people can switch language in the middle of a conversation', () => {
  const { say, tasks } = talk();
  assert.equal(say('Comprar leche mañana').lang, 'es');
  assert.equal(say('delete it').lang, 'en');
  assert.equal(tasks().length, 0);
  assert.equal(say('kal doctor ko call karna hai').lang, 'en');
  assert.equal(tasks()[0].title, 'Doctor ko call karna');
  assert.equal(say('अब दूध खरीदना है').lang, 'hi');
});

test('strange input never breaks the assistant', () => {
  const { say, tasks } = talk();
  for (const text of ['?', '...', '   a   ', '99999999999', '😀', '<script>alert(1)</script>', 'null', '{{x}}', '(((', '[a-', '\\', '\u202eabc', 'ا', 'é'.repeat(900), 'a '.repeat(500), '明', 'मे', '#', '#tag', '32/13', '25:99', 'every', 'every 0 days', 'delete', 'move', 'move x to', 'toString', '__proto__', 'constructor tomorrow']) assert.ok(say(text).text.length > 0, text);
  for (const t of tasks()) assert.ok(t.title.length > 0 && t.title.length <= 200);
});
