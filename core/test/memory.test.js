/** What the assistant keeps about a person: things they said about themselves, and what their own tasks show. */
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_FACTS, checkActions, checkOp, cleanFact, createReplica, factsOf, generateId, habitsOf, offerActions, runMessage, translate, withFact, LANGUAGES } from '../src/index.js';

mock.timers.enable({ apis: ['Date'], now: new Date(2026, 2, 12, 9, 15) }); // Thursday 12 March 2026

function person(language = 'en') {
  const replica = createReplica({ language });
  let context = null;
  const run = (more) => { mock.timers.tick(5); const r = runMessage({ replica, id: generateId(), context, ...more }); context = JSON.parse(JSON.stringify(r.context)); return r; };
  return { replica, engine: replica.engine, say: (text) => run({ text }).reply, act: (actions, inWords = null) => run({ actions, inWords }), facts: () => factsOf(replica.settings()).map((f) => f.text), settings: () => replica.settings() };
}

test('a fact is one line of the person’s own words, kept once, and the list has an end', () => {
  assert.equal(cleanFact('  I work\n nights,\tSunday to Thursday  '), 'I work nights, Sunday to Thursday');
  assert.equal(cleanFact(42), ''); assert.equal(cleanFact('x'.repeat(500)).length, 160);
  const one = withFact([], 'I work nights');
  assert.deepEqual(one.map((f) => f.text), ['I work nights']);
  assert.match(one[0].id, /^[\w-]{4,16}$/); assert.ok(!Number.isNaN(Date.parse(one[0].at)));
  // The same thing in other capitals or commas is the same thing.
  assert.equal(withFact(one, 'i work NIGHTS.'), null);
  assert.equal(withFact(one, '   '), null);
  let full = [];
  for (let i = 0; i < MAX_FACTS; i++) full = withFact(full, `Fact number ${i}`);
  assert.equal(full.length, MAX_FACTS); assert.equal(withFact(full, 'One too many'), null);
  // Switched off, nothing is known, whatever is still stored.
  assert.deepEqual(factsOf({ memory: false, facts: one }), []);
  assert.deepEqual(factsOf({ facts: [{ id: 'a', text: 'ok', at: 'x' }, null, { text: 'no id' }] }).map((f) => f.text), ['ok']);
  assert.deepEqual(factsOf(null), []);
});

test('what a person’s tasks show: the hours of their day, whenever that day is', () => {
  const now = new Date(2026, 2, 12, 9, 15);
  const tasks = (times, more = {}) => times.map((dueTime, i) => ({ id: `t${i}`, dueDate: '2026-03-10', dueTime, guessed: [], reminderEnabled: true, reminderOffset: null, ...more }));
  // Too few tasks say nothing yet.
  assert.deepEqual(habitsOf(tasks(['09:00', '10:00', '17:00']), now), { hours: null, lead: null });
  // An office day. One flight at dawn does not make five the morning.
  const office = ['05:10', '08:30', '09:00', '09:00', '10:00', '11:30', '13:00', '14:00', '15:00', '16:30', '17:00', '17:30', '18:00', '18:45'];
  assert.deepEqual(habitsOf(tasks(office), now).hours, { from: '08:00', to: '18:00' });
  // Someone on nights: the day runs past midnight, and is still one day.
  const nights = ['15:00', '16:00', '17:30', '19:00', '20:00', '21:00', '22:30', '23:00', '23:45', '00:30', '01:00', '01:30', '02:00', '02:30'];
  assert.deepEqual(habitsOf(tasks(nights), now).hours, { from: '16:00', to: '02:00' });
  // A time that a plan suggested is not the person's own, and old tasks are another life.
  assert.equal(habitsOf(tasks(office, { guessed: ['time'] }), now).hours, null);
  assert.equal(habitsOf(tasks(office, { dueDate: '2025-06-01' }), now).hours, null);
  // How long before a task they usually want to be told: only when most of their reminders are like that.
  assert.equal(habitsOf(tasks(office, { reminderOffset: 30 }), now).lead, 30);
  assert.equal(habitsOf(tasks(office), now).lead, null);
  assert.equal(habitsOf([...tasks(office.slice(0, 11)), ...tasks(office.slice(11), { reminderOffset: 60 })], now).lead, null);
});

test('“remember”: kept in the settings, said so, told once where to find it, and undone like anything else', () => {
  const p = person();
  const first = p.act([{ do: 'remember', fact: 'I work nights, Sunday to Thursday' }], 'I’ll remember that you work nights.');
  assert.deepEqual(p.facts(), ['I work nights, Sunday to Thursday']);
  // The model's own sentence, and the first time a line of the app's about where this is kept.
  assert.equal(first.reply.text, `I’ll remember that you work nights.\n\n${translate('en', 'a.memoryFirst')}`);
  assert.equal(p.settings().memoryTold, true);
  // It travels to the server as a change to the settings, with the rest of the message.
  assert.ok(first.ops.some((op) => op.kind === 'settings' && op.rid === 'main' && op.set.facts?.length === 1));
  for (const op of first.ops) assert.doesNotThrow(() => checkOp(op), JSON.stringify(op).slice(0, 120));

  // A second one: no notice any more. Without words of its own the app says what it kept.
  const second = p.act([{ do: 'remember', fact: 'My weekend is Friday and Saturday' }]);
  assert.equal(second.reply.text, 'I’ll remember that: My weekend is Friday and Saturday');
  assert.equal(p.facts().length, 2);
  // Said again: nothing new, and no complaint.
  p.act([{ do: 'remember', fact: 'my weekend is friday and saturday.' }], 'Noted.');
  assert.equal(p.facts().length, 2);

  // "Undo" takes back the last thing only.
  p.act([{ do: 'remember', fact: 'The school run is at 7:30' }]);
  assert.equal(p.facts().length, 3);
  p.say('undo');
  assert.deepEqual(p.facts(), ['I work nights, Sunday to Thursday', 'My weekend is Friday and Saturday']);

  // Forgetting names a fact by its id; one that is not there is refused whole.
  const [nights] = factsOf(p.settings());
  assert.equal(p.act([{ do: 'forget', fact: nights.id }], 'I’ve forgotten that you work nights.').reply.text, 'I’ve forgotten that you work nights.');
  assert.deepEqual(p.facts(), ['My weekend is Friday and Saturday']);
  assert.equal(p.act([{ do: 'forget', fact: 'no-such-id' }]).reply.text, translate('en', 'a.failed'));
  assert.equal(p.facts().length, 1);
});

test('a fact and tasks in one message both happen, and one undo takes both back', () => {
  const p = person();
  const r = p.act([{ do: 'add', title: 'Buy scrubs', date: '2026-03-13' }, { do: 'remember', fact: 'I work nights' }, { do: 'add', title: 'Sleep mask', date: '2026-03-14' }], 'Both are on your list, and I’ll remember that you work nights.');
  assert.deepEqual(p.engine.getTasks().map((t) => t.title).sort(), ['Buy scrubs', 'Sleep mask']);
  assert.deepEqual(p.facts(), ['I work nights']);
  assert.deepEqual(r.reply.log.map((e) => e.type), ['ADDED', 'ADDED']);
  p.say('undo');
  assert.equal(p.engine.getTasks().filter((t) => t.status === 'pending').length, 0);
  assert.deepEqual(p.facts(), []);
});

test('switched off, nothing is kept and the person is told why; a full list says so too', () => {
  const p = person();
  p.replica.put('settings', 'main', { memory: false });
  const r = p.act([{ do: 'remember', fact: 'I work nights' }], 'I’ll remember that.');
  assert.deepEqual(p.facts(), []);
  assert.equal(r.reply.text, translate('en', 'a.memoryOff'), 'the model’s sentence would not be true');
  assert.equal(r.ops.some((op) => op.kind === 'settings' && 'facts' in op.set), false);

  const q = person();
  for (let i = 0; i < MAX_FACTS; i++) q.act([{ do: 'remember', fact: `Thing number ${i} about me` }]);
  assert.equal(q.facts().length, MAX_FACTS);
  assert.match(q.act([{ do: 'remember', fact: 'One more' }], 'Noted.').reply.text, /can’t remember more than 20/);
  assert.equal(q.facts().length, MAX_FACTS);
});

test('only real facts pass the checks, on the phone and on the server', () => {
  assert.deepEqual(checkActions([{ do: 'remember', fact: '  I work\nnights ' }], []), [{ do: 'remember', fact: 'I work nights' }]);
  assert.deepEqual(checkActions([{ do: 'forget', fact: 'abc' }], [], 10, ['abc']), [{ do: 'forget', fact: 'abc' }]);
  for (const bad of [[{ do: 'remember' }], [{ do: 'remember', fact: '   ' }], [{ do: 'remember', fact: 7 }], [{ do: 'forget', fact: 'abc' }], [{ do: 'forget' }]]) assert.throws(() => checkActions(bad, []), /^Error: action:/, JSON.stringify(bad));
  // A proposal is about tasks: what to remember is never part of one.
  assert.deepEqual(offerActions('changes', [{ do: 'remember', fact: 'I work nights' }, { do: 'add', title: 'Buy scrubs' }], []).map((a) => a.do), ['add']);
  // What a phone sends as its settings is checked like everything else.
  const op = (set) => ({ id: generateId(), kind: 'settings', rid: 'main', at: 5, set });
  const fact = { id: 'a1b2c3d4', text: 'I work nights', at: '2026-03-12T09:15:00.000Z' };
  assert.deepEqual(checkOp(op({ facts: [fact], memory: false, memoryTold: true })).set, { facts: [fact], memory: false, memoryTold: true });
  assert.deepEqual(checkOp(op({ facts: null, memory: null, memoryTold: null })).set, { facts: [], memory: true, memoryTold: false }, 'what "undo" puts back when there was nothing before');
  for (const bad of [{ facts: 'I work nights' }, { facts: [{ ...fact, text: 'x'.repeat(161) }] }, { facts: [{ ...fact, id: 'not an id!' }] }, { facts: [{ ...fact, at: 'yesterday' }] }, { facts: Array.from({ length: 21 }, () => fact) }, { memory: 'yes' }, { memoryTold: 1 }]) assert.throws(() => checkOp(op(bad)), JSON.stringify(bad).slice(0, 80));
});

test('every language has its own words for it', () => {
  const keys = ['a.remembered', 'a.forgotten', 'a.memoryOff', 'a.memoryFull', 'a.memoryFirst', 'memory.title', 'memory.switch', 'memory.hint', 'memory.told', 'memory.none', 'memory.seen', 'memory.seenNone', 'memory.hours', 'memory.lead', 'memory.offAsk', 'memory.off', 'memory.forget'];
  for (const lang of LANGUAGES) for (const key of keys) {
    const text = translate(lang, key);
    assert.ok(text && text !== key, `${lang} ${key}`);
    if (lang !== 'en') assert.notEqual(text, translate('en', key), `${lang} ${key} is still English`);
  }
  // The parts that are filled in are there in every language.
  for (const lang of LANGUAGES) {
    assert.ok(translate(lang, 'memory.hours').includes('{from}') && translate(lang, 'memory.hours').includes('{to}'), lang);
    assert.ok(translate(lang, 'memory.lead').includes('{span}') && translate(lang, 'a.remembered').includes('{fact}') && translate(lang, 'a.memoryFull').includes('{n}'), lang);
  }
});

test('the language tasks are written in is the person’s choice: none (as they speak) or one of the app’s languages', () => {
  const op = (set) => ({ id: generateId(), kind: 'settings', rid: 'main', at: 5, set });
  assert.equal(createReplica().settings().taskLanguage, null, 'as they speak, unless they choose');
  assert.deepEqual(checkOp(op({ taskLanguage: 'ur' })).set, { taskLanguage: 'ur' });
  assert.deepEqual(checkOp(op({ taskLanguage: null })).set, { taskLanguage: null });
  for (const bad of ['klingon', 'EN', 7, '']) assert.throws(() => checkOp(op({ taskLanguage: bad })), String(bad));
  for (const lang of LANGUAGES) for (const key of ['set.titles', 'set.titlesSpoken', 'set.titlesHint']) {
    assert.ok(translate(lang, key) && translate(lang, key) !== key, `${lang} ${key}`);
    if (lang !== 'en') assert.notEqual(translate(lang, key), translate('en', key), `${lang} ${key} is still English`);
  }
});
