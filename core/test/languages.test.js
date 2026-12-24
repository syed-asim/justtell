import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { CASES } from './language-cases.js';
import { createReplica } from '../src/replica.js';
import { runMessage } from '../src/message.js';
import { detectLanguage } from '../src/detect.js';
import { TEXTS, LANGUAGE_LIST, translate, offsetLabel, repeatLabel } from '../src/i18n/index.js';
import { generateId } from '../src/ids.js';

mock.timers.enable({ apis: ['Date'], now: new Date(2026, 2, 11, 10, 0) });

export function talk(language) {
  const replica = createReplica({ language });
  let context = null;
  const say = (text) => { mock.timers.tick(5); const r = runMessage({ replica, id: generateId(), text, context }); context = r.context; return r; };
  return { replica, say, tasks: () => replica.engine.getTasks() };
}

const appLanguage = (code) => (code === 'roman' ? 'ur' : code);

for (const [code, set] of Object.entries(CASES)) {
  const app = appLanguage(code);
  for (const [text, title, date, time, extra = {}] of set.add) {
    test(`${code}: ${text}`, () => {
      assert.equal(detectLanguage(text, app).lang, code, 'language');
      const { say, tasks } = talk(app);
      const { reply } = say(text);
      const list = tasks();
      assert.equal(list.length, 1, `one task, got ${list.map((t) => t.title).join(' | ') || reply.text}`);
      const [t] = list;
      assert.deepEqual({ title: t.title, date: t.dueDate, time: t.dueTime }, { title, date, time });
      assert.equal(t.priority, extra.priority || 'medium');
      assert.equal(t.repeat?.freq || null, extra.freq || (extra.days ? 'week' : null));
      if (extra.days) assert.deepEqual(t.repeat.days, extra.days);
      assert.equal(t.reminderOffset, extra.offset ?? null);
      assert.ok(reply.text.includes(title));
    });
  }
  test(`${code}: conversation`, () => {
    const { say, tasks } = talk(app);
    for (const i of [0, 1, 4, 5, 6]) say(set.add[i][0]); // milk, dentist, meeting, rent, yoga
    assert.equal(tasks().length, 5);
    for (const [text, expected, title] of set.chat) {
      const { reply } = say(text);
      const where = `${text} → ${reply.text}`;
      if (/^[A-Z]+$/.test(expected)) {
        assert.equal(reply.log[0]?.type, expected, where);
        assert.equal(reply.log[0].title, title, where);
        if (expected === 'UPDATED') assert.equal(tasks().find((t) => t.title === title).dueDate, '2026-03-16', where);
      } else {
        assert.equal(reply.log.length, 0, where);
        assert.notEqual(reply.text, translate(app, 'a.notUnderstood'), where);
        assert.equal(reply.queries[0]?.filter || (expected === 'none' ? 'none' : 'reply'), expected, where);
      }
      assert.equal(tasks().filter((t) => t.status === 'pending' || t.status === 'completed').length, expected === 'DELETED' ? 4 : 5, where);
    }
  });
  test(`${code}: two tasks in one message`, () => {
    const { say, tasks } = talk(app);
    const [text, a, b] = set.two;
    say(text);
    assert.deepEqual(tasks().map((t) => [t.title, t.dueDate]), [[a, '2026-03-12'], [b, '2026-03-13']]);
  });
}

for (const { code } of LANGUAGE_LIST) {
  test(`${code}: the examples in the app work`, () => {
    const one = talk(code); one.say(translate(code, 'ex.1'));
    assert.deepEqual(one.tasks().map((t) => [t.dueDate, t.dueTime, t.repeat]), [['2026-03-12', '17:00', null]]);
    const two = talk(code); two.say(translate(code, 'ex.2'));
    assert.deepEqual(two.tasks().map((t) => [t.dueDate, t.dueTime, t.repeat?.days]), [['2026-03-16', '07:00', [1]]]);
    const { reply } = two.say(translate(code, 'ex.3'));
    assert.equal(reply.lang, code);
    assert.equal(reply.log.length, 0, reply.text);
    assert.notEqual(reply.text, translate(code, 'a.notUnderstood'));
    assert.equal(two.tasks().length, 1);
  });
  test(`${code}: every text exists, with the same placeholders`, () => {
    const holes = (s) => [...s.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort().join();
    assert.deepEqual(Object.keys(TEXTS[code]).filter((k) => !k.startsWith('repeat.n.')).sort(), Object.keys(TEXTS.en).sort());
    for (const [k, v] of Object.entries(TEXTS.en)) if (typeof v === 'string') { assert.ok(TEXTS[code][k].trim(), k); assert.equal(holes(TEXTS[code][k]), holes(v), k); }
    for (const minutes of [0, 5, 30, 60, 120, 1440, 2880, 10080]) assert.ok(!/[{}]|undefined/.test(offsetLabel(minutes, code)));
    for (const rule of [{ freq: 'day' }, { freq: 'day', every: 3 }, { freq: 'week', days: [1, 4] }, { freq: 'week', every: 2, days: [1] }, { freq: 'month', monthBy: 'date' }, { freq: 'month', monthBy: 'lastWeekday' }, { freq: 'year', until: '2030-01-01' }, { freq: 'week', every: 1, from: 'completion' }]) {
      const label = repeatLabel({ every: 1, start: '2026-03-11', days: [], ...rule }, code);
      assert.ok(label && !/[{}]|undefined|repeat\./.test(label), label);
    }
  });
}
