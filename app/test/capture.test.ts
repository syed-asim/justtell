import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LANGUAGES, addDays, toDateKey, type Offer } from '@justtell/core';
import { MAX_RECORD_MS, audioType, heard, isOneLine, loudness, pickShared } from '../src/features/capture.ts';
import { linesOf } from '../src/features/suggestion.ts';
import { SAMPLE_NOTE, sampleFromPhoto, sampleRead } from '../src/state/preview.ts';

test('silence and a slip of the finger are not sent to be turned into words', () => {
  assert.equal(heard(3000, -20), true);
  assert.equal(heard(3000, -60), false, 'a quiet room');
  assert.equal(heard(3000, -160), false, 'nothing at all');
  assert.equal(heard(300, -10), false, 'too short to hold a word');
  assert.equal(heard(3000, null), true, 'a phone that does not measure loudness: the length decides');
  assert.equal(MAX_RECORD_MS, 60_000);
});

test('loudness is drawn between nothing and full', () => {
  assert.equal(loudness(-160), 0);
  assert.equal(loudness(-60), 0);
  assert.equal(loudness(-35), 0.5);
  assert.equal(loudness(0), 1);
  assert.equal(loudness(undefined), 0);
  assert.equal(loudness(Number.NaN), 0);
});

test('a recording is sent as the kind it was saved as', () => {
  assert.equal(audioType('file:///data/cache/Audio/recording-1.m4a'), 'audio/mp4');
  assert.equal(audioType('file:///x/y.webm?token=1'), 'audio/webm');
  assert.equal(audioType('file:///x/y.3gp'), 'audio/3gpp');
  assert.equal(audioType('file:///x/noext'), 'audio/mp4');
});

test('from what another app shares, a text or one picture is taken; the rest is left', () => {
  assert.deepEqual(pickShared([{ value: '  Bring the form on Friday ', shareType: 'text' }]), { text: 'Bring the form on Friday' });
  assert.deepEqual(pickShared([{ value: 'https://example.com/a', shareType: 'url' }]), { text: 'https://example.com/a' }, 'a link is text; nothing is fetched');
  assert.deepEqual(pickShared([{ value: 'Trip', shareType: 'text' }, { value: 'Trip', shareType: 'text' }, { value: 'https://example.com', shareType: 'url' }]), { text: 'Trip\nhttps://example.com' });
  assert.deepEqual(pickShared([{ value: 'content://a.mp4', shareType: 'video' }, { value: 'content://b.jpg', shareType: 'image', mimeType: 'image/jpeg' }]), { picture: 1 });
  assert.deepEqual(pickShared([{ value: 'content://b', shareType: 'file', mimeType: 'image/png' }]), { picture: 0 });
  assert.equal(pickShared([{ value: 'content://a.pdf', shareType: 'file', mimeType: 'application/pdf' }]), null);
  assert.equal(pickShared([{ value: '   ', shareType: 'text' }]), null);
  assert.equal(pickShared([]), null);
});

test('one short line could have been typed; a letter or a link could not', () => {
  assert.equal(isOneLine('Buy milk tomorrow'), true);
  assert.equal(isOneLine('Dear parents,\nthe trip is on Friday'), false);
  assert.equal(isOneLine('x'.repeat(201)), false);
  assert.equal(isOneLine('https://example.com/form'), false);
  assert.equal(isOneLine('  '), false);
});

test('found tasks show the words they came from, what was guessed, and what is a question', () => {
  const now = new Date(2026, 2, 11, 10, 0);
  const friday = toDateKey(addDays(now, 2));
  const offer: Offer = {
    id: 'o1', kind: 'found', say: '', day: toDateKey(now), asked: true,
    actions: [
      { do: 'add', title: 'Send the form', date: friday, time: null, repeat: null, said: 'Please send the signed form on Friday.' },
      { do: 'add', title: 'Pack lunch', date: friday, time: '07:00', repeat: null, said: 'Bring a packed lunch.', guessed: ['time'] },
      { do: 'add', title: 'Bulbs', date: null, time: null, repeat: null, unsure: true },
    ],
  };
  const lines = linesOf(offer, [], now, 'en');
  assert.deepEqual(lines.map((x) => [x.title, x.quote, x.more, x.guessed, x.unsure]), [
    ['Send the form', true, 'Please send the signed form on Friday.', false, false],
    ['Pack lunch', true, 'Bring a packed lunch.', true, false],
    ['Bulbs', false, '', false, true],
  ]);
  assert.match(lines[1]!.to, /7/);
  assert.equal(lines[2]!.to, '');
  // The same words on a plan or a sick day are not a quotation.
  assert.equal(linesOf({ ...offer, kind: 'changes' }, [], now, 'en')[0]!.quote, false);
});

test('the preview’s stand-in reads a text sentence by sentence, in every language', () => {
  for (const code of LANGUAGES) {
    const note = SAMPLE_NOTE[code];
    assert.ok(note, `a sample note in ${code}`);
    const found = sampleRead(note, code);
    assert.equal(found.length, 3, `${code}: ${JSON.stringify(found.map((a) => (a.do === 'add' ? a.title : '')))}`);
    for (const a of found) {
      assert.ok(a.do === 'add' && a.title && a.date && a.said && note.includes(a.said), `${code}: ${JSON.stringify(a)}`);
    }
    assert.ok(found.some((a) => a.do === 'add' && a.time === '18:00'), `${code}: the time that was written`);
    const photo = sampleFromPhoto(code);
    assert.deepEqual(photo.map((a) => a.do === 'add' && Boolean(a.unsure)), [false, false, true], code);
  }
});

test('the stand-in offers nothing for talk, questions and greetings', () => {
  assert.deepEqual(sampleRead('Hi! How are you? Thanks for yesterday.', 'en'), []);
  const found = sampleRead('Hello!\nCall the bank tomorrow at 9.\nWhat do I have today?', 'en');
  assert.deepEqual(found.map((a) => a.do === 'add' && [a.title, a.time, a.said]), [['Call the bank', '09:00', 'Call the bank tomorrow at 9.']]);
});
