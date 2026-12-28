/** What the assistant suggests waits for a yes: a plan for the day, clearing a sick day, messages written for the person to send. */
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_DRAFT, checkActions, cleanDraft, cleanSay, createClient, createReplica, dayIntent, generateId, hasFixedTime, offerActions, openOffer, planDue, planScope, runMessage, sickActions, translate, LANGUAGES, MAX_OFFER } from '../src/index.js';
import { createFakeServer, memoryStorage } from './fake-server.js';

mock.timers.enable({ apis: ['Date'], now: new Date(2026, 2, 12, 8, 0) }); // Thursday 12 March 2026, 8 am
const TODAY = '2026-03-12'; const TOMORROW = '2026-03-13';

function person(language = 'en') {
  const replica = createReplica({ language });
  let context = null;
  const run = (options) => { mock.timers.tick(5); const r = runMessage({ replica, id: generateId(), context, ...options }); context = JSON.parse(JSON.stringify(r.context)); p.last = r; return r.reply; };
  const p = {
    replica, engine: replica.engine,
    say: (text) => run({ text }),
    propose: (text, propose) => run({ text, propose }),
    answer: (yes, skip) => run({ answer: { yes, skip }, quiet: true }),
    act: (actions) => run({ actions, quiet: true }),
    offer: () => openOffer(context),
    task: (title) => replica.engine.getTasks().find((t) => t.title === title),
    add: (input) => replica.engine.createTask(input, 'manual'),
  };
  return p;
}
const when = (t) => `${t.dueDate || '-'} ${t.dueTime || '-'}`;
/** A day with a fixed appointment, two things without a time, a daily habit, and one thing left from yesterday. */
function busy(language) {
  const p = person(language);
  p.add({ title: 'Dentist', dueDate: TODAY, dueTime: '15:00' });
  p.add({ title: 'Write the report', dueDate: TODAY });
  p.add({ title: 'Buy bread', dueDate: TODAY });
  p.add({ title: 'Stretch', dueDate: TODAY, repeat: { freq: 'day' } });
  p.add({ title: 'Call the bank', dueDate: '2026-03-11' });
  p.add({ title: 'Book flights', dueDate: '2026-03-20' });
  return p;
}

test('“I’m sick today” proposes, and changes nothing until yes', () => {
  const p = busy();
  const reply = p.say("I'm sick today");
  assert.equal(reply.text, translate('en', 'a.sickSay'));
  assert.deepEqual(reply.log, []);
  assert.equal(p.last.intent, 'sick');
  assert.equal(when(p.task('Write the report')), `${TODAY} -`);
  assert.equal(p.engine.getTasks().length, 6, 'no task called “I’m sick”');
  const offer = p.offer();
  assert.equal(offer.kind, 'sick');
  // What has a time, repeats, or belongs to another day is left alone.
  assert.deepEqual(offer.actions.map((a) => p.engine.getTask(a.id).title).sort(), ['Buy bread', 'Write the report']);

  const done = p.say('yes');
  assert.equal(when(p.task('Write the report')), `${TOMORROW} -`);
  assert.equal(when(p.task('Buy bread')), `${TOMORROW} -`);
  assert.deepEqual(p.task('Buy bread').guessed, ['date'], 'the new day is marked as the assistant’s choice');
  assert.equal(when(p.task('Dentist')), `${TODAY} 15:00`);
  assert.equal(when(p.task('Stretch')), `${TODAY} -`);
  assert.equal(when(p.task('Call the bank')), '2026-03-11 -');
  assert.equal(done.text, translate('en', 'a.clearedSome'), 'the dentist is still today, so it does not say the day is clear');
  assert.equal(done.log.length, 2);
  assert.equal(p.offer(), null);

  // One undo takes the whole proposal back.
  p.say('undo');
  assert.equal(when(p.task('Write the report')), `${TODAY} -`);
  assert.equal(when(p.task('Buy bread')), `${TODAY} -`);
});

test('with nothing that can wait, being sick changes and offers nothing', () => {
  const p = person();
  p.add({ title: 'Dentist', dueDate: TODAY, dueTime: '15:00' });
  assert.equal(p.say('I am not feeling well').text, translate('en', 'a.sickNone'));
  assert.equal(p.offer(), null);
  assert.equal(p.engine.getTasks().length, 1);
});

test('“no” leaves everything as it was', () => {
  const p = busy();
  p.say("I'm sick");
  assert.equal(p.say('no').text, translate('en', 'a.offerLeft'));
  assert.equal(when(p.task('Buy bread')), `${TODAY} -`);
  assert.equal(p.offer(), null);
  // Nothing is waiting any more, so a later "yes" is only small talk.
  p.say('yes');
  assert.equal(when(p.task('Buy bread')), `${TODAY} -`);
});

test('after another message, a typed “yes” no longer answers the proposal, but its buttons do', () => {
  const p = busy();
  p.say("I'm sick today");
  p.say('buy milk friday');
  assert.equal(p.offer().asked, false);
  p.say('yes');
  assert.equal(when(p.task('Buy bread')), `${TODAY} -`, 'a stray yes does not clear the day');
  const offer = p.offer();
  // Leaving a line out: only the others are done.
  const skip = [offer.actions.findIndex((a) => p.engine.getTask(a.id).title === 'Buy bread')];
  p.answer(true, skip);
  assert.equal(when(p.task('Buy bread')), `${TODAY} -`);
  assert.equal(when(p.task('Write the report')), `${TOMORROW} -`);
  assert.equal(p.offer(), null);
});

test('a proposal is for the day it was made on, and skips what was finished or deleted meanwhile', () => {
  const p = busy();
  p.say("I'm sick today");
  assert.equal(openOffer({ offer: p.offer() }, new Date(2026, 2, 13, 8, 0)), null, 'gone the next day');
  p.engine.completeTask(p.task('Buy bread').id);
  p.engine.deleteTask(p.task('Write the report').id);
  assert.equal(p.answer(true).text, translate('en', 'a.offerGone'));
  assert.equal(p.engine.getTask(p.replica.engine.getTasks().find((t) => t.title === 'Buy bread').id).status, 'completed');
});

test('a plan from a model: only times today for what is due and has none', () => {
  const p = busy();
  const id = (title) => p.task(title).id;
  const reply = p.propose('plan my day', { kind: 'plan', say: '  The dentist is at 3,\nso the report needs your morning. ', actions: [
    { do: 'move', id: id('Write the report'), time: '09:30' },
    { do: 'move', id: id('Call the bank'), time: '11:30' }, // left from yesterday: comes to today
    { do: 'move', id: id('Buy bread'), time: '16:00', date: TODAY },
    { do: 'move', id: id('Dentist'), time: '10:00' }, // has a time already: fixed
    { do: 'move', id: id('Stretch'), time: '07:30' }, // repeats, and 7:30 is over
    { do: 'move', id: id('Book flights'), time: '12:00' }, // not due yet
    { do: 'move', id: id('Buy bread'), time: '17:00' }, // twice
    { do: 'delete', id: id('Buy bread') }, { do: 'add', title: 'Drink water', time: '10:00' }, { do: 'done', id: id('Dentist') }, // not what a plan is
  ] });
  assert.equal(reply.text, 'The dentist is at 3, so the report needs your morning.');
  assert.deepEqual(reply.log, []);
  const offer = p.offer();
  assert.equal(offer.kind, 'plan');
  assert.deepEqual(offer.actions.map((a) => [p.engine.getTask(a.id).title, a.date, a.time, a.guess]), [['Write the report', null, '09:30', true], ['Call the bank', TODAY, '11:30', true], ['Buy bread', null, '16:00', true]]);
  assert.equal(when(p.task('Write the report')), `${TODAY} -`, 'nothing is changed yet');

  const done = p.answer(true);
  assert.equal(done.text, translate('en', 'a.planned'));
  assert.equal(when(p.task('Write the report')), `${TODAY} 09:30`);
  assert.deepEqual(p.task('Write the report').guessed, ['time']);
  assert.equal(when(p.task('Call the bank')), `${TODAY} 11:30`);
  assert.deepEqual(p.task('Call the bank').guessed.sort(), ['date', 'time']);
  assert.equal(when(p.task('Dentist')), `${TODAY} 15:00`);
  assert.equal(p.engine.getTasks().length, 6);
  // A time the person sets themselves is no longer a guess.
  p.engine.updateTask(id('Write the report'), { dueTime: '10:00' });
  assert.deepEqual(p.task('Write the report').guessed, []);
});

test('a time that a plan suggested is not an appointment: it can wait, and can be planned again', () => {
  const p = busy();
  const id = (title) => p.task(title).id;
  p.propose('plan my day', { kind: 'plan', say: 'x', actions: [{ do: 'move', id: id('Write the report'), time: '09:30' }, { do: 'move', id: id('Buy bread'), time: '16:00' }] });
  p.answer(true);
  assert.equal(when(p.task('Buy bread')), `${TODAY} 16:00`);
  assert.equal(hasFixedTime(p.task('Buy bread')), false);
  assert.equal(hasFixedTime(p.task('Dentist')), true);
  assert.deepEqual(planScope(p.engine.getTasks()).free.map((t) => t.title).sort(), ['Buy bread', 'Call the bank', 'Write the report']);
  // Planned again, later in the day: the suggested times may change, the dentist's may not.
  p.propose('plan my day', { kind: 'plan', say: 'x', actions: [{ do: 'move', id: id('Buy bread'), time: '17:30' }, { do: 'move', id: id('Dentist'), time: '17:00' }] });
  assert.deepEqual(p.offer().actions.map((a) => [p.engine.getTask(a.id).title, a.time]), [['Buy bread', '17:30']]);
  p.answer(false);
  // Ill: both planned tasks wait until tomorrow, without the times of a day that didn't happen.
  p.say("I'm sick today");
  assert.deepEqual(p.offer().actions.map((a) => p.engine.getTask(a.id).title).sort(), ['Buy bread', 'Write the report']);
  p.say('yes');
  assert.equal(when(p.task('Buy bread')), `${TOMORROW} -`);
  assert.equal(when(p.task('Write the report')), `${TOMORROW} -`);
  assert.equal(when(p.task('Dentist')), `${TODAY} 15:00`);
  // Taken back, the plan is as it was, suggested times included.
  p.say('undo');
  assert.equal(when(p.task('Buy bread')), `${TODAY} 16:00`);
  assert.deepEqual(p.task('Buy bread').guessed, ['time']);
  p.say("I'm sick today"); p.say('yes');
  // A time the person sets is theirs.
  p.engine.updateTask(id('Buy bread'), { dueDate: TODAY, dueTime: '18:00' });
  assert.equal(hasFixedTime(p.task('Buy bread')), true);
  assert.deepEqual(sickActions(p.engine.getTasks()).map((a) => p.engine.getTask(a.id).title), []);
});

test('a model’s plan that holds nothing a plan may hold falls back to the rules’ own answer', () => {
  const p = busy();
  const reply = p.propose('plan my day', { kind: 'plan', say: 'Delete it all.', actions: [{ do: 'delete', id: p.task('Buy bread').id }] });
  assert.equal(p.offer(), null);
  assert.equal(reply.text, translate('en', 'a.summary'));
  assert.equal(p.last.intent, 'plan');
  assert.equal(p.engine.getTasks().length, 6, 'and no task called “Plan my day”');
  // Not an action list at all.
  p.propose('plan my day', { kind: 'plan', say: 'x', actions: 'everything' });
  assert.equal(p.offer(), null);
});

test('a sick day from a model: what can wait moves, an appointment gets a message to send', () => {
  const p = busy();
  const id = (title) => p.task(title).id;
  const reply = p.propose("I'm sick today", { kind: 'sick', say: 'Get well soon. Only the dentist needs a message.', actions: [
    { do: 'move', id: id('Write the report'), date: TOMORROW },
    { do: 'move', id: id('Buy bread'), date: '2026-03-14', time: '18:00' },
    { do: 'draft', id: id('Dentist'), text: 'Hello, I am not well today and cannot come at 3 PM.\n\n\n\nCould I have another time this week? Thank you.' },
    { do: 'move', id: id('Stretch'), date: TOMORROW }, // repeats: moving it would move the series
    { do: 'move', id: id('Book flights'), date: '2026-03-21' }, // not today's
    { do: 'move', id: id('Write the report'), date: TODAY }, // not later
    { do: 'delete', id: id('Dentist') },
  ] });
  assert.equal(reply.text, 'Get well soon. Only the dentist needs a message.');
  assert.deepEqual(p.offer().actions.map((a) => a.do), ['move', 'move', 'draft']);
  assert.equal(p.task('Dentist').draft, null);

  const done = p.say('yes');
  assert.equal(when(p.task('Write the report')), `${TOMORROW} -`);
  assert.equal(when(p.task('Buy bread')), '2026-03-14 -', 'a sick day moves days, it does not set times');
  assert.equal(when(p.task('Dentist')), `${TODAY} 15:00`, 'the appointment itself stays until the person rearranges it');
  assert.equal(p.task('Dentist').draft, 'Hello, I am not well today and cannot come at 3 PM.\n\nCould I have another time this week? Thank you.');
  assert.equal(done.text, `${translate('en', 'a.clearedSome')} ${translate('en', 'a.draftReady')}`);
  assert.equal(done.log.find((e) => e.title === 'Dentist').detail, translate('en', 'draft.ready'));
  p.say('undo');
  assert.equal(p.task('Dentist').draft, null);
  assert.equal(when(p.task('Write the report')), `${TODAY} -`);
});

test('deleting several tasks at once is shown first', () => {
  const p = busy();
  const actions = [{ do: 'delete', id: p.task('Buy bread').id }, { do: 'delete', id: p.task('Stretch').id }];
  const reply = p.propose('get rid of the bread and the stretching', { kind: 'changes', say: 'Trust me.', actions });
  assert.equal(reply.text, translate('en', 'a.deleteMany', { n: 2 }), 'the question is the app’s own, never a model’s words');
  assert.equal(p.engine.getTasks().length, 6);
  p.say('yes');
  assert.equal(p.engine.getTasks().length, 4);
  p.say('undo');
  assert.equal(p.engine.getTasks().length, 6);
});

test('a message can be written for a task, or come with a new one', () => {
  const p = busy();
  const reply = p.act([{ do: 'draft', id: p.task('Dentist').id, text: 'Hello,\u202e could we move my appointment?\u0007 ' }]);
  assert.equal(p.task('Dentist').draft, 'Hello, could we move my appointment?');
  assert.equal(reply.text, translate('en', 'a.drafted', { title: 'Dentist' }));
  const added = p.act([{ do: 'add', title: 'Message the landlord about the heater', draft: 'Hello, the heater in my flat stopped working. Could someone look at it this week? Thank you.' }]);
  assert.match(added.text, /ready when you are/);
  assert.match(p.task('Message the landlord about the heater').draft, /^Hello, the heater/);
  // The person can change it or take it off; it is cut at a length a message can have.
  p.engine.updateTask(p.task('Dentist').id, { draft: 'x'.repeat(5000) });
  assert.equal(p.task('Dentist').draft.length, MAX_DRAFT);
  p.engine.updateTask(p.task('Dentist').id, { draft: '  ' });
  assert.equal(p.task('Dentist').draft, null);
  assert.equal(cleanDraft(42), null);
  assert.throws(() => checkActions([{ do: 'draft', id: p.task('Dentist').id, text: '' }], [p.task('Dentist').id]), /action: draft/);
  assert.throws(() => checkActions([{ do: 'draft', id: 'nobody', text: 'Hello' }], [p.task('Dentist').id]), /action: task/);
  assert.equal(cleanSay('a\nb\u0000c' + 'x'.repeat(400)).length, 200);
});

test('a message belongs to one round of a repeating task', () => {
  const p = busy();
  const id = p.task('Stretch').id;
  p.engine.updateTask(id, { draft: 'Running late today.' });
  const done = p.engine.completeTask(id);
  assert.equal(done.draft, 'Running late today.');
  assert.equal(p.engine.getTask(id).draft, null);
  assert.equal(p.engine.getTask(id).dueDate, TOMORROW);
});

test('“plan my day” without a model shows the day and adds no task; the rules’ own “what first?” keeps its answer', () => {
  const p = busy();
  const reply = p.say('plan my day');
  assert.equal(reply.text, translate('en', 'a.summary'));
  assert.equal(reply.queries[0].filter, 'today');
  assert.equal(p.last.intent, 'plan');
  assert.equal(p.engine.getTasks().length, 6);
  const first = p.say('what should I do first?');
  assert.equal(p.last.intent, 'plan');
  assert.notEqual(first.text, translate('en', 'a.summary'));
  assert.equal(p.engine.getTasks().length, 6);
  const empty = person();
  assert.equal(empty.say('plan my day').text, translate('en', 'a.nothingPlanned'));
});

test('being sick and asking for a plan are understood in every language, and only as whole sentences', () => {
  const sick = ["I'm sick today", 'im sick', 'I am not feeling well', "Today I'm really sick.", 'I feel awful', "I've got the flu", 'clear my day', 'estoy enfermo hoy', 'Hoy estoy enferma', 'je suis malade', "Je ne me sens pas bien aujourd'hui", 'estou doente', 'não me sinto bem hoje', 'ich bin krank', "Mir geht's nicht gut heute", 'saya sakit', 'aku lagi sakit hari ini', 'я заболел', 'мне плохо сегодня', 'أنا مريض اليوم', 'انا مريضة', 'मैं बीमार हूँ', 'आज मेरी तबीयत खराब है', 'میں بیمار ہوں', 'آج میری طبیعت خراب ہے', 'আমি অসুস্থ', 'আজ আমার শরীর খারাপ', '我生病了', '今天我不舒服', 'main bimar hun', 'aaj meri tabiyat kharab hai'];
  const plan = ['plan my day', 'Plan my day please', 'what should I do first?', 'where do I start?', 'organise my day', 'planifica mi día', '¿por dónde empiezo?', 'organise ma journée', 'planeje meu dia', 'plane meinen Tag', 'womit fange ich an?', 'atur hariku', 'спланируй мой день', 'с чего начать?', 'رتب يومي', 'من أين أبدأ؟', 'आज का प्लान बनाओ', 'پہلے کیا کروں؟', 'আজকের পরিকল্পনা করো', '帮我安排今天', '我先做什么？', 'aaj ka plan banao'];
  const neither = ["call the doctor, I'm sick", "I'm sick of this report", 'buy flu medicine', 'sick leave form tomorrow', 'plan the party on Friday', 'plan my trip', "I'm tired", 'what do I have today?', 'dentist today 3pm', 'estoy enfermo, llama al médico', 'ich bin krank geschrieben bis Freitag', 'today', 'hoy', ''];
  for (const s of sick) assert.equal(dayIntent(s), 'sick', s);
  for (const s of plan) assert.equal(dayIntent(s), 'plan', s);
  for (const s of neither) assert.equal(dayIntent(s), null, s);
  // The phrase each language's own texts tell people to say.
  for (const code of LANGUAGES) assert.equal(dayIntent(translate(code, 'ex.plan')), 'plan', code);
  // In another language than the app's, and answered in it.
  const p = busy('en');
  assert.equal(p.say('estoy enferma hoy').text, translate('es', 'a.sickSay'));
  assert.equal(p.say('sí').text, translate('es', 'a.clearedSome'));
});

test('a button is answered in the app’s language, whatever its script', () => {
  for (const [code, say] of [['ar', 'أنا مريض اليوم'], ['zh', '我生病了'], ['ru', 'я заболел'], ['bn', 'আমি অসুস্থ'], ['hi', 'मैं बीमार हूँ'], ['es', 'estoy enfermo'], ['en', "I'm sick"]]) {
    const p = busy(code);
    assert.equal(p.say(say).text, translate(code, 'a.sickSay'), code);
    assert.equal(p.answer(true).text, translate(code, 'a.clearedSome'), code);
    assert.equal(p.last.reply.lang, code);
    // A suggestion from the person's own tasks (stage one's "Repeat it") is a button too.
    assert.equal(p.act([{ do: 'done', id: p.task('Dentist').id }]).lang, code);
  }
});

test('what a proposal may hold is checked again whoever made it', () => {
  const p = busy();
  const tasks = p.engine.getTasks();
  const bread = p.task('Buy bread').id;
  assert.deepEqual(offerActions('plan', [{ do: 'move', id: bread, time: '07:00' }], tasks), [], 'a time that has passed');
  assert.deepEqual(offerActions('plan', [{ do: 'move', id: bread, time: '10:00', date: TOMORROW }], tasks), [], 'a plan stays in today');
  assert.deepEqual(offerActions('plan', [{ do: 'move', id: 'unknown', time: '10:00' }, { do: 'move', id: bread, time: '10:00' }], tasks), [], 'one unknown task spoils the list');
  assert.deepEqual(offerActions('sick', [{ do: 'move', id: bread, date: TODAY }], tasks), []);
  assert.deepEqual(offerActions('plan', Array.from({ length: MAX_OFFER + 1 }, () => ({ do: 'move', id: bread, time: '10:00' })), tasks), [], 'too long');
  assert.deepEqual(offerActions('sick', null, tasks), []);
  assert.equal(offerActions('changes', [{ do: 'none', why: 'talk' }, { do: 'done', id: bread }], tasks).length, 1);
});

/* ---------- On the phone ---------- */

const phone = async (server, extra = {}) => { const c = createClient({ storage: memoryStorage(), api: server.api, autoSync: false, now: () => Date.now(), ...extra }); await c.init('user-1'); return c; };
const fill = (c) => { for (const [title, dueTime] of [['Dentist', '15:00'], ['Write the report', null], ['Buy bread', null]]) c.tasks.createTask({ title, dueDate: TODAY, dueTime }); };

test('the morning plan: asked once a day, kept on the phone until answered, and done with one tap', async () => {
  const seen = [];
  const server = createFakeServer({ planner: (tasks) => { seen.push(tasks.length); const free = tasks.filter((t) => !t.dueTime); return { say: 'Report first, then bread.', actions: free.map((t, i) => ({ do: 'move', id: t.id, time: `${10 + i}:00` })) }; } });
  const a = await phone(server);
  assert.equal(a.planDue(), false, 'an empty day needs no plan');
  fill(a);
  assert.equal(a.planDue(), true);
  const offer = await a.plan();
  assert.deepEqual(seen, [3], 'what was still waiting on the phone was sent first');
  assert.equal(offer.say, 'Report first, then bread.');
  assert.equal(offer.unasked, true);
  assert.equal(a.offer().actions.length, 2);
  assert.equal(a.planDue(), false, 'not twice on one day');
  assert.equal(a.settings().plan.day, TODAY);
  assert.equal(a.tasks.getTasks().find((t) => t.title === 'Buy bread').dueTime, null, 'nothing changed yet');

  const reply = a.answerOffer(true);
  assert.equal(reply.text, translate('en', 'a.planned'));
  assert.deepEqual(a.tasks.getTasks().filter((t) => t.title !== 'Dentist').map((t) => t.dueTime).sort(), ['10:00', '11:00']);
  assert.equal(a.offer(), null);
  assert.equal(a.undoable(), reply.id);
  await a.sync();
  // The other phone knows it was asked today, and has the planned times.
  const b = await phone(server);
  await b.sync();
  assert.equal(b.planDue(), false);
  assert.equal(b.tasks.getTasks().find((t) => t.title === 'Buy bread').guessed.includes('time'), true);
  await a.undo();
  assert.deepEqual(a.tasks.getTasks().map((t) => t.dueTime).sort(), ['15:00', null, null].sort());
});

test('“Not now” twice in a row ends the morning plan; asking for one brings it back', async () => {
  const server = createFakeServer({ planner: (tasks) => ({ say: '', actions: tasks.filter((t) => !t.dueTime).map((t) => ({ do: 'move', id: t.id, time: '12:00' })) }) });
  const a = await phone(server);
  fill(a);
  for (const [day, due] of [[12, true], [13, true], [14, false]]) {
    mock.timers.setTime(new Date(2026, 2, day, 8, 0).getTime());
    for (const t of a.tasks.getTasks()) a.tasks.updateTask(t.id, { dueDate: `2026-03-${day}` });
    assert.equal(a.planDue(), due, `March ${day}`);
    if (!due) break;
    const offer = await a.plan();
    assert.equal(offer.say, translate('en', 'a.planSay'), 'without a sentence from the model the app has its own');
    assert.equal(a.answerOffer(false), null);
    assert.equal(a.offer(), null);
    assert.equal(a.messages().length, 0, 'turning a plan down leaves no trace in the conversation');
  }
  assert.equal(a.settings().plan.no, 2);
  // A plan that was asked for and turned down does not count.
  await a.sendMessage('plan my day');
  assert.equal(a.offer()?.unasked, undefined);
  a.answerOffer(false);
  assert.equal(a.settings().plan.no, 2);
  // Asking still works, and saying yes to one starts the mornings again.
  await a.sendMessage('plan my day');
  a.answerOffer(true);
  assert.equal(a.settings().plan.no, 0);
  mock.timers.setTime(new Date(2026, 2, 12, 8, 0).getTime());
});

test('when to ask for a plan by itself', () => {
  const p = busy();
  const tasks = p.engine.getTasks();
  const at = (h) => new Date(2026, 2, 12, h, 0);
  assert.equal(planDue(tasks, {}, at(8)), true);
  assert.equal(planDue(tasks, {}, at(4)), false, 'not at night');
  assert.equal(planDue(tasks, {}, at(16)), false, 'not when the day is half over');
  assert.equal(planDue(tasks, { plan: { day: TODAY, no: 0 } }, at(8)), false);
  assert.equal(planDue(tasks, { plan: { day: '2026-03-11', no: 2 } }, at(8)), false);
  assert.equal(planDue(tasks.filter((t) => t.title !== 'Call the bank' && t.title !== 'Buy bread'), {}, at(8)), false, 'one loose task needs no plan');
});

test('no plan without a connection or a model, and a failed request can be tried again', async () => {
  const server = createFakeServer({ planner: null });
  const a = await phone(server);
  fill(a);
  assert.equal(await a.plan(), null, 'the server has nothing to suggest');
  assert.equal(a.settings().plan.day, TODAY);
  const b = await phone(createFakeServer({ planner: () => ({ say: 'x', actions: [] }) }));
  fill(b);
  b.setOnline(false);
  assert.equal(await b.plan(), null);
  assert.equal(b.settings().plan.day, null, 'not counted as asked');
  const down = createFakeServer({ planner: () => ({ say: 'x', actions: [] }) });
  const c = await phone(down);
  fill(c);
  down.fail('down');
  assert.equal(await c.plan(), null);
  assert.equal(c.settings().plan.day, null);
  // A client without the endpoint (an older server) simply has no plans.
  const { plan: _, ...old } = createFakeServer().api;
  const d = await phone({ api: old });
  assert.equal(await d.plan(), null);
});

test('a drafted message and an open proposal survive on the phone and sync like the rest', async () => {
  const server = createFakeServer();
  const storage = memoryStorage();
  const a = await phone(server, { storage });
  fill(a);
  const dentist = a.tasks.getTasks().find((t) => t.title === 'Dentist').id;
  a.act([{ do: 'draft', id: dentist, text: 'Hello, could we move my appointment?' }]);
  await a.sendMessage("I'm sick today");
  assert.equal(a.offer().kind, 'sick');
  await a.sync(); await a.flush();
  const b = await phone(server);
  await b.sync();
  assert.equal(b.tasks.getTask(dentist).draft, 'Hello, could we move my appointment?');
  assert.equal(b.offer(), null, 'a proposal stays on the phone it was made on');
  // Closing and opening the app keeps it.
  const again = await phone(server, { storage });
  assert.equal(again.offer().kind, 'sick');
  again.answerOffer(true);
  assert.equal(again.tasks.getTasks().find((t) => t.title === 'Buy bread').dueDate, TOMORROW);
});
