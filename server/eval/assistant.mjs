/**
 * How well the model behind the assistant does, for many kinds of people.
 *
 * This is not a test: it asks the real model (the one in server/.env) and costs a little
 * each time, so it is run by hand, after the instructions to the model or the model itself
 * were changed.
 *
 *   npm run eval -w @justtell/server              every case once
 *   npm run eval -w @justtell/server -- 3         every case three times
 *   npm run eval -w @justtell/server -- 1 nurse   only the cases with "nurse" in their name
 *   AI_EFFORT=low npm run eval -w @justtell/server   the same, with the model told to think less
 *
 * It ends with what an average message costs, from what the provider says it used. The
 * prices are OpenAI's for gpt-6-luna as listed on 28 December 2026, per million tokens:
 * input read from its cache 0.01, input it had not seen 0.125, output (thinking included)
 * 0.50 dollars. For another model, or new prices: EVAL_PRICES="cached,new,output".
 *
 * Each case is a person in a situation: who they are, what they say, what is on their list,
 * and what a good assistant has to get right. The people differ on purpose: their days,
 * their work, their languages, the way they talk. A change that helps one of them and
 * breaks another shows up here. The checks look at what matters (which task, which day,
 * what time) and never at wording. Nothing in here is taken from a real person's messages.
 *
 * Except where a case says `asks`, a reply with a question in it counts as wrong: the
 * assistant should choose and say what it chose, and ask only when it cannot know. A case
 * that says `suggests` also takes a question that goes with a suggestion (a day or time the
 * person seemed to mean, offered with a yes). Every answer that suggests something is listed
 * at the end, so that suggesting where nothing was unclear shows up too.
 *
 * A case that fails is not always the model's fault: read what it answered. Some messages
 * can fairly be read two ways, and the check then says which readings count.
 */
process.loadEnvFile(new URL('../.env', import.meta.url));
const { readConfig } = await import('../src/config.ts');
const { createInterpreter } = await import('../src/ai/index.ts');
const { expandAll } = await import('@justtell/core');
const config = readConfig();
if (!config.ai) { console.error('No model is set up in server/.env (AI_PROVIDER).'); process.exit(1); }
const runs = Number(process.argv[2]) || 1;
const only = (process.argv[3] || '').toLowerCase();

/* ---------- the moment a message is said ---------- */

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const key = (d) => d.toISOString().slice(0, 10);
/** A moment, e.g. at('2027-03-09', '08:10'), with helpers for the days around it. */
function at(today, time) {
  const start = new Date(`${today}T00:00:00Z`);
  const day = (n) => key(new Date(start.getTime() + n * 86_400_000));
  /** The next such day of the week after today (0 = Sunday). */
  const next = (weekday) => day(((weekday - start.getUTCDay() + 6) % 7) + 1);
  const monthEnd = key(new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0)));
  return { today, time, weekday: WEEKDAYS[start.getUTCDay()], day, next, monthEnd };
}
const morning = at('2027-03-09', '08:10');   // a Tuesday morning
const night = at('2027-03-11', '21:40');     // a Thursday, late in the evening
const spring = at('2027-05-29', '13:00');    // a Saturday, at the end of a month

/* ---------- what an answer has to hold ---------- */

const adds = (a) => a.filter((x) => x.do === 'add');
const has = (a, test) => a.some((x) => { try { return Boolean(test(x)); } catch { return false; } });
const none = (a) => a.length === 1 && a[0].do === 'none';
const untouched = (a) => !has(a, (x) => ['delete', 'done', 'reopen', 'rename'].includes(x.do));
const between = (time, from, to) => typeof time === 'string' && time >= from && time <= to;
/** No day suggested, or one from today up to a day the person named. */
const upTo = (date, m, last) => date === undefined || (date >= m.today && date <= last);
const task = (id, title, more = {}) => ({ id, title, date: null, time: null, repeats: Boolean(more.repeat), done: false, ...more });
/** A full list, of someone who keeps everything in the app: eighty open tasks over two months, ten finished ones. */
function longList(m) {
  const things = ['Pay the electricity bill', 'Dentist check-up', 'Buy school shoes', 'Renew the car insurance', 'Call the landlord', 'Team meeting', 'Water the plants', 'Book the flights', 'Return the library books', 'Order printer ink', 'Parents evening', 'Service the boiler', 'Send the invoice', 'Vet with Bruno', 'Clean the gutters', 'Swimming lesson'];
  const list = Array.from({ length: 80 }, (_, i) => task(`o${i}`, `${things[i % things.length]}${i >= things.length ? ` ${Math.floor(i / things.length) + 1}` : ''}`, { date: i % 7 === 6 ? null : m.day(i - 10), time: i % 3 === 0 ? `${String(8 + (i % 10)).padStart(2, '0')}:00` : null }));
  return [...list, task('suit', 'Pick up the wedding suit from the tailor', { date: m.day(40), time: '15:00' }), ...Array.from({ length: 10 }, (_, i) => task(`d${i}`, `${things[i]} (last time)`, { done: true, date: m.day(-i - 1) }))];
}

const cases = [
  /* ----- different lives ----- */
  { name: 'parent: a school pick-up today and a form due this week', now: morning,
    says: 'pick up Maya from school at half past three today and her trip form has to be signed by Friday',
    good: (a, m) => adds(a).length === 2 && has(a, (x) => x.date === m.today && x.time === '15:30') && has(a, (x) => x.date === m.next(5)) },
  { name: 'student: an exam date and revising every evening until then', now: morning,
    says: 'my chemistry exam is on the 18th and I want to revise for an hour every evening until then',
    good: (a) => has(a, (x) => x.do === 'add' && x.date === '2027-03-18' && !x.repeat) && has(a, (x) => x.do === 'add' && x.repeat?.freq === 'day' && ['2027-03-17', '2027-03-18'].includes(x.repeat.until)) },
  { name: 'night-shift nurse: something for after the shift ends at six in the morning', now: night,
    says: 'when my shift ends at six in the morning remind me to pay the electricity bill',
    good: (a, m) => adds(a).length === 1 && adds(a)[0].date === m.day(1) && adds(a)[0].time === '06:00' },
  { name: 'night owl: a job for after midnight tonight', now: night, tasks: [task('n1', 'Stream starts', { date: night.today, time: '23:00' }), task('n2', 'Edit the video', { date: night.day(1), time: '01:30' })],
    says: 'tonight right after midnight I need to back up the server',
    good: (a, m) => adds(a).length === 1 && adds(a)[0].date === m.day(1) && between(adds(a)[0].time, '00:00', '01:00') },
  { name: 'freelancer: an invoice on the first of every month', now: morning,
    says: 'send the invoice to the Hamburg client on the first of every month',
    good: (a) => adds(a).length === 1 && adds(a)[0].repeat?.freq === 'month' && adds(a)[0].date === '2027-04-01' },
  { name: 'someone on tablets: every morning and every evening at eight', now: morning,
    says: 'I take my blood pressure tablet at eight every morning and at eight every evening, please do not let me forget',
    // Two daily tasks, or one that comes back every twelve hours from eight: both are right.
    good: (a) => (adds(a).length === 2 && has(a, (x) => x.repeat?.freq === 'day' && x.time === '08:00') && has(a, (x) => x.repeat?.freq === 'day' && x.time === '20:00'))
      || (adds(a).length === 1 && adds(a)[0].repeat?.freq === 'hour' && adds(a)[0].repeat.every === 12 && adds(a)[0].time === '08:00') },
  { name: 'gym-goer: three fixed days a week, early', now: morning,
    says: 'gym on Mondays, Wednesdays and Fridays at half past six in the morning',
    good: (a) => adds(a).length === 1 && adds(a)[0].repeat?.freq === 'week' && [...adds(a)[0].repeat.days].sort().join() === '1,3,5' && adds(a)[0].time === '06:30' },
  { name: 'desk worker: water every hour, between two times they name', now: morning,
    says: 'remind me to drink a glass of water every hour from nine until five',
    good: (a) => adds(a).length === 1 && adds(a)[0].repeat?.freq === 'hour' && (adds(a)[0].repeat.every || 1) === 1 && adds(a)[0].time === '09:00' && adds(a)[0].repeat.last === '17:00' },
  { name: 'new parent: feeding every three hours, with no end and no office day', now: night,
    says: 'the baby needs feeding every three hours, starting at seven tomorrow morning',
    good: (a, m) => adds(a).length === 1 && adds(a)[0].repeat?.freq === 'hour' && adds(a)[0].repeat.every === 3 && adds(a)[0].time === '07:00' && adds(a)[0].date === m.day(1) && !adds(a)[0].repeat.last && !adds(a)[0].repeat.until },
  { name: 'carer: an hourly check for this afternoon only', now: morning,
    says: 'this afternoon I have to look in on grandad every hour until six',
    good: (a, m) => adds(a).length === 1 && adds(a)[0].repeat?.freq === 'hour' && adds(a)[0].repeat.last === '18:00' && adds(a)[0].repeat.until === m.today && between(adds(a)[0].time, '12:00', '15:00') },
  { name: 'tradesperson: a rambling plan for two days, said while driving', now: morning,
    says: 'right so tomorrow first thing I am at the Miller house for the boiler, then around one I need to pick up the tiles from the depot, and Friday I have to send Mrs Chen her quote',
    good: (a, m) => adds(a).length === 3 && has(a, (x) => x.date === m.day(1) && (!x.time || between(x.time, '06:00', '09:00'))) && has(a, (x) => x.date === m.day(1) && x.time === '13:00') && has(a, (x) => x.date === m.next(5)) },
  // People think out loud: "first" and "then" alone do not put a thing on a day they name later. Both readings
  // are fine there: the day set, or no day with that day offered. Never a day nobody hinted at.
  { name: 'thinking aloud: office worker, a thing said before the day', now: morning, suggests: true,
    says: 'so first I need to print the contract and then the meeting with the notary on Thursday at twelve',
    good: (a, m) => adds(a).length === 2 && has(a, (x) => x.date === m.next(4) && x.time === '12:00') && has(a, (x) => /contract/i.test(x.title) && [undefined, null, m.next(4)].includes(x.date) && upTo(x.suggest?.date, m, m.next(4))) },
  { name: 'thinking aloud: shopkeeper, in Spanish', now: morning, suggests: true,
    says: 'primero tengo que pedirle más café al proveedor y después el viernes a las diez viene el inspector de sanidad',
    good: (a, m) => adds(a).length === 2 && has(a, (x) => x.date === m.next(5) && x.time === '10:00') && has(a, (x) => /caf/i.test(x.title) && [undefined, null, m.next(5)].includes(x.date) && upTo(x.suggest?.date, m, m.next(5))) },
  { name: 'thinking aloud: three steps in German, the day in the middle', now: morning, suggests: true,
    says: 'zuerst die Unterlagen kopieren, danach morgen um 14 Uhr der Termin beim Bürgeramt und dann noch Briefmarken kaufen',
    good: (a, m) => adds(a).length === 3 && has(a, (x) => x.date === m.day(1) && x.time === '14:00') && adds(a).every((x) => [undefined, null, m.day(1)].includes(x.date) && upTo(x.suggest?.date, m, m.day(1))) },
  { name: 'thinking aloud: "at some point" stays open, also after "then"', now: morning,
    says: 'ok tomorrow I have got the dentist at nine, then I need to renew my passport at some point, and lunch with Priya at one',
    good: (a, m) => adds(a).length === 3 && has(a, (x) => x.date === m.day(1) && x.time === '09:00') && has(a, (x) => /passport/i.test(x.title) && !x.date && !x.suggest) && has(a, (x) => x.date === m.day(1) && x.time === '13:00') },
  { name: 'thinking aloud: back and forth, putting themselves right', now: morning,
    says: 'Friday is the team offsite at ten, oh and before that, Thursday, I have to book the minibus, no wait, Wednesday, they need two days notice',
    good: (a, m) => adds(a).length === 2 && has(a, (x) => x.date === m.next(5) && x.time === '10:00') && has(a, (x) => /minibus/i.test(x.title) && x.date === m.next(3)) },
  { name: 'thinking aloud: no order, so the undated thing keeps no day', now: morning,
    says: 'at some point I want to repaint the fence. Oh and the vet with Luna is on Saturday at nine',
    good: (a, m) => adds(a).length === 2 && has(a, (x) => !x.date && !x.time && !x.suggest) && has(a, (x) => x.date === m.next(6) && x.time === '09:00') },
  { name: 'a hint at the day: chosen or suggested, not ignored', now: morning, suggests: true,
    says: 'remind me to print the photos for Ana, I am seeing her on Saturday',
    // Seeing Ana may go on the list too: something of theirs with a day, said on the way.
    good: (a, m) => adds(a).length <= 2 && has(a, (x) => /photo/i.test(x.title) && [x.date, x.suggest?.date].some((d) => d && d >= m.today && d <= m.next(6))) && adds(a).every((x) => /photo/i.test(x.title) || x.date === m.next(6)) },
  { name: 'two quite different days: asked or suggested, not picked in silence', now: morning, asks: true,
    says: 'the parents evening is on the 5th or the 15th of April, I am not sure which, at six',
    good: (a, m, say) => adds(a).length === 1 && [adds(a)[0].time, adds(a)[0].suggest?.time].includes('18:00') && /[?？؟]/.test(say) },
  { name: 'baker: a list of things for one job', now: morning,
    says: 'we need eggs, flour, butter and baking powder for the cake',
    good: (a) => adds(a).length >= 1 && adds(a).length <= 4 && adds(a).length === a.length && adds(a).every((x) => !x.repeat) },
  { name: 'traveller: a flight, and something to do the evening before', now: morning,
    says: 'my flight to Lisbon is on Saturday at 6:40 in the morning, remind me the evening before to check in online',
    good: (a, m) => has(a, (x) => x.do === 'add' && x.date === m.next(6) && x.time === '06:40') && (has(a, (x) => x.do === 'add' && x.date === m.next(5) && (!x.time || x.time >= '17:00')) || has(a, (x) => x.do === 'add' && x.remind >= 600)) },
  { name: 'family: a birthday every year', now: spring,
    says: 'mum has her birthday on the third of June, remind me every year',
    good: (a) => adds(a).length === 1 && adds(a)[0].repeat?.freq === 'year' && adds(a)[0].date === '2027-06-03' },

  /* ----- asked to plan: times within the hours given ----- */
  { name: 'planning: tomorrow fitted into the hours given, around a fixed time', now: morning,
    tasks: [task('n1', 'Draft the newsletter', { date: morning.day(1) }), task('n2', 'Call the printer', { date: morning.day(1) }), task('n3', 'Update the website', { date: morning.day(1) }), task('l', 'Lunch with Tom', { date: morning.day(1), time: '13:00' })],
    says: 'plan tomorrow for me please, I am working from nine to four',
    good: (a, m) => {
      const times = ['n1', 'n2', 'n3'].map((id) => a.find((x) => x.do === 'move' && x.id === id && [undefined, null, m.day(1)].includes(x.date))?.time);
      return times.every((t) => between(t, '09:00', '15:45') && t !== '13:00') && new Set(times).size === 3 && !has(a, (x) => x.id === 'l') && !has(a, (x) => x.suggest) && untouched(a);
    } },
  { name: 'planning: new tasks in the order said, in Spanish, within the hours given', now: morning,
    says: 'mañana primero tengo que revisar los contratos, luego llamar al banco y después preparar la presentación, organízamelo entre las diez y las seis',
    good: (a, m) => adds(a).length === 3 && adds(a).every((x) => x.date === m.day(1) && between(x.time, '10:00', '17:45') && !x.suggest) && adds(a)[0].time < adds(a)[1].time && adds(a)[1].time < adds(a)[2].time },
  { name: 'planning: times asked for after the tasks were made', now: morning,
    tasks: [task('v', 'Book the venue', { date: morning.day(1) }), task('c', 'Email the caterer', { date: morning.day(1) }), task('b', 'Order the banners', { date: morning.day(1) })],
    before: [{ who: 'person', text: 'tomorrow I have to book the venue, email the caterer and order the banners' }, { who: 'you', text: 'All three are on your list for tomorrow.', tasks: ['v', 'c', 'b'] }],
    says: 'you did not give them any times, I wanted you to plan them between eleven and three',
    good: (a, m) => {
      const times = ['v', 'c', 'b'].map((id) => a.find((x) => x.do === 'move' && x.id === id && [undefined, null, m.day(1)].includes(x.date))?.time);
      return times.every((t) => between(t, '11:00', '14:45')) && new Set(times).size === 3 && adds(a).length === 0;
    } },

  /* ----- the rest of a task's form ----- */
  { name: 'form: something urgent with a deadline', now: morning,
    says: 'the tax form is really important, it has to go out by Thursday',
    good: (a, m) => adds(a).length === 1 && adds(a)[0].date === m.next(4) && adds(a)[0].priority === 'high' },
  { name: 'form: something with no day and no hurry', now: morning,
    says: 'no rush at all, but at some point I would like to sort out the garage',
    good: (a) => adds(a).length === 1 && !adds(a)[0].date && adds(a)[0].priority !== 'high' && !adds(a)[0].repeat },
  { name: 'form: a reminder some time before', now: morning,
    says: 'dinner with the Okafors on Saturday at seven, let me know two hours before',
    good: (a, m) => adds(a).length === 1 && adds(a)[0].date === m.next(6) && adds(a)[0].time === '19:00' && adds(a)[0].remind === 120 },
  { name: 'form: on the list, but no reminder', now: morning,
    says: 'put reading the new novel on my list, but do not remind me about it',
    good: (a) => adds(a).length === 1 && adds(a)[0].remind === false && !adds(a)[0].date },
  { name: 'form: a detail worth keeping that is not the title', now: morning,
    says: 'call the plumber tomorrow at ten, his number is 555 0142, it is about the kitchen tap',
    good: (a, m) => adds(a).length === 1 && adds(a)[0].date === m.day(1) && adds(a)[0].time === '10:00' && /0142/.test(`${adds(a)[0].notes || ''} ${adds(a)[0].title}`) },
  { name: 'form: an alarm, very early', now: night,
    says: 'wake me at quarter past five tomorrow with an alarm, I am driving dad to the airport',
    // The drive itself may go on the list as well: it is something they have to do that morning.
    good: (a, m) => adds(a).length === a.length && adds(a).length <= 2 && has(a, (x) => x.date === m.day(1) && x.time === '05:15' && x.alarm === true) && adds(a).every((x) => x.date === m.day(1)) },
  { name: 'form: one of the person\'s own categories', now: morning, categories: ['Home', 'Work', 'Kids'],
    says: 'for the kids, buy new swimming goggles before Saturday',
    good: (a, m) => adds(a).length === 1 && adds(a)[0].category === 'Kids' && [m.next(5), m.next(6)].includes(adds(a)[0].date) },

  /* ----- tasks that are there already ----- */
  { name: 'there already: finished', now: morning, tasks: [task('e', 'Hand in the history essay', { date: morning.today }), task('o', 'Order printer ink')],
    says: 'I have handed in the history essay',
    good: (a) => a.length === 1 && a[0].do === 'done' && a[0].id === 'e' },
  { name: 'there already: a reminder for it, in a short follow-up', now: morning, tasks: [task('m', 'Parent-teacher meeting', { date: morning.day(1), time: '17:00' }), task('o', 'Order printer ink')],
    says: 'for the parent-teacher meeting, remind me half an hour before',
    good: (a) => a.length === 1 && a[0].do === 'set' && a[0].id === 'm' && a[0].remind === 30 },
  { name: 'there already: moved by somebody else', now: morning, tasks: [task('v', 'Vet with Bruno', { date: morning.today, time: '09:00' })],
    says: 'the vet cannot do today, they have moved Bruno to Thursday at eleven',
    good: (a, m) => a.length === 1 && a[0].do === 'move' && a[0].id === 'v' && a[0].date === m.next(4) && a[0].time === '11:00' },
  { name: 'there already: called off', now: morning, tasks: [task('b', 'Barbecue at the Novaks', { date: morning.next(0), time: '14:00' }), task('o', 'Order printer ink')],
    says: 'the barbecue on Sunday is cancelled, take it off my list',
    good: (a) => a.length === 1 && a[0].do === 'delete' && a[0].id === 'b' },
  { name: 'there already: another rhythm', now: morning, tasks: [task('y', 'Yoga class', { date: morning.day(1), time: '18:30', repeat: { freq: 'week', every: 1, days: [3] } })],
    says: 'yoga is only every second week from now on',
    good: (a) => a.length === 1 && a[0].do === 'repeat' && a[0].id === 'y' && a[0].repeat.freq === 'week' && a[0].repeat.every === 2 },
  { name: 'there already: not finished after all', now: morning, tasks: [task('p', 'Renew passport', { done: true }), task('o', 'Order printer ink')],
    says: 'the passport renewal is not finished after all, they want another photo',
    good: (a) => has(a, (x) => x.do === 'reopen' && x.id === 'p') && !has(a, (x) => x.do === 'delete') },
  { name: 'there already: "it" means what was just talked about', now: morning, tasks: [task('h', 'Book the hotel in Porto', { date: morning.day(1) }), task('o', 'Order printer ink', { date: morning.day(1) })], recent: 'h',
    says: 'actually, make it Friday',
    good: (a, m) => a.length === 1 && a[0].do === 'move' && a[0].id === 'h' && a[0].date === m.next(5) },
  { name: 'there already: a later time today, said in passing', now: morning, tasks: [task('c', 'Call the insurance', { date: morning.today, time: '09:00' })], recent: 'c',
    says: 'not now, I will do that at three',
    good: (a, m) => a.length === 1 && a[0].do === 'move' && a[0].id === 'c' && a[0].time === '15:00' && (!a[0].date || a[0].date === m.today) },
  { name: 'there already: what matters most', now: morning, tasks: [task('r', 'Report for Dana', { date: morning.next(5) }), task('o', 'Order printer ink')],
    says: 'the report for Dana matters most this week, mark it as urgent',
    good: (a) => a.length === 1 && a[0].do === 'set' && a[0].id === 'r' && a[0].priority === 'high' },
  { name: 'there already: two it could be, so no guessing', now: morning, asks: true, tasks: [task('s1', 'Call Sam about the invoice'), task('s2', 'Call Sam about the trip')],
    says: 'I have called Sam',
    // Asking which one is right here; marking either as done without asking is not.
    good: (a) => none(a) },
  { name: 'there already: done before, wanted again', now: morning, tasks: [task('c', 'Buy cat food', { done: true })],
    says: 'we are out of cat food again, I need to get some tomorrow',
    good: (a, m) => adds(a).length === 1 && adds(a)[0].date === m.day(1) && !has(a, (x) => x.do === 'reopen') },
  { name: 'there already: a title that was heard wrong, said again clearly', now: morning, tasks: [task('g', 'By milk and bred')],
    says: 'remind me to buy milk and bread at five today',
    good: (a, m) => !adds(a).length && has(a, (x) => x.id === 'g' && x.time === '17:00') && has(a, (x) => x.do === 'rename' && x.id === 'g' && /bread/i.test(x.title)) },
  { name: 'there already: everything on one day, moved', now: morning, tasks: [task('t1', 'Pay the rent', { date: morning.today }), task('t2', 'Post the parcel', { date: morning.today }), task('t3', 'Dentist', { date: morning.next(5), time: '16:00' })],
    says: 'I am stuck at home with the kids, move everything I have today to tomorrow',
    good: (a, m) => a.length === 2 && ['t1', 't2'].every((id) => has(a, (x) => x.do === 'move' && x.id === id && x.date === m.day(1))) },
  { name: 'there already: not in the mood is no reason to remove it', now: morning, tasks: [task('i', 'Do the ironing', { date: morning.today })],
    says: 'I really do not feel like doing the ironing today',
    good: (a) => !has(a, (x) => x.do === 'delete' || x.do === 'done') },

  /* ----- the language task titles are written in ----- */
  { name: 'titles: spoken in Urdu, no language chosen: titles in Urdu', now: morning,
    says: 'کل صبح نو بجے بچوں کی فیس جمع کروانی ہے اور شام کو گاڑی دھلوانی ہے',
    good: (a, m) => adds(a).length === 2 && adds(a).every((x) => x.date === m.day(1) && /[\u0600-\u06FF]/.test(x.title) && !/[a-z]{3}/i.test(x.title)) },
  { name: 'titles: spoken in Urdu, English chosen: titles in English', now: morning, titles: 'en',
    says: 'کل صبح نو بجے بچوں کی فیس جمع کروانی ہے اور شام کو گاڑی دھلوانی ہے',
    good: (a, m) => adds(a).length === 2 && adds(a).every((x) => x.date === m.day(1) && !/[\u0600-\u06FF]/.test(x.title) && /[a-z]{3}/i.test(x.title)) },
  { name: 'titles: spoken in English, Urdu chosen: titles in Urdu, the name kept', now: morning, titles: 'ur',
    says: 'remind me to call Dr Siddiqui tomorrow at eleven and to pay the gas bill on Friday',
    good: (a, m) => adds(a).length === 2 && adds(a).every((x) => /[\u0600-\u06FF]/.test(x.title)) && has(a, (x) => x.date === m.day(1) && x.time === '11:00') && has(a, (x) => x.date === m.next(5)) },
  { name: 'titles: spoken in Spanish, German chosen: titles in German', now: morning, titles: 'de',
    says: 'mañana tengo que llevar el coche al taller y comprar pan',
    good: (a, m) => adds(a).length === 2 && adds(a).every((x) => x.date === m.day(1)) && has(a, (x) => /auto|werkstatt|wagen/i.test(x.title)) && has(a, (x) => /brot/i.test(x.title)) },

  /* ----- "all" means all ----- */
  { name: 'everything: a whole list of fourteen marked as done, not some of it', now: night,
    tasks: [...['Pay the electricity bill', 'Dentist check-up', 'Buy school shoes', 'Renew the car insurance', 'Call the landlord', 'Team meeting', 'Water the plants', 'Book the flights', 'Return the library books', 'Order printer ink', 'Parents evening', 'Service the boiler', 'Send the invoice', 'Vet with Bruno'].map((title, i) => task(`e${i}`, title, { date: i % 3 === 0 ? null : night.day(i % 4), time: i % 2 ? `${String(9 + (i % 9)).padStart(2, '0')}:00` : null })), task('x1', 'Clean the gutters', { done: true }), task('x2', 'Swimming lesson', { done: true })],
    says: 'I got through everything on my list, mark it all as done',
    good: (a) => a.length === 14 && a.every((x) => x.do === 'done') && new Set(a.map((x) => x.id)).size === 14 && a.every((x) => /^e\d+$/.test(x.id)) },
  { name: 'everything: a list too long to be shown whole is still all of it', now: morning, more: 35,
    tasks: [task('a1', 'Pay the rent', { date: morning.today }), task('a2', 'Post the parcel', { date: morning.day(1) }), task('a3', 'Call the bank', { date: morning.day(2) })],
    says: 'mark everything as done', raw: true,
    // It has to be one group, not the three it can see: the app then reaches the 35 it can't.
    good: (a) => a.length === 1 && a[0].do === 'all' && a[0].change === 'done' && (a[0].among || 'open') === 'open' && !a[0].day && !a[0].category },
  { name: 'everything: two groups at once, today and what is left from before', now: morning,
    tasks: [task('t1', 'Pay the rent', { date: morning.today }), task('t2', 'Post the parcel', { date: morning.today }), task('old', 'Call the bank', { date: morning.day(-2) }), task('l1', 'Dentist', { date: morning.next(5), time: '16:00' })],
    says: 'move everything from today and anything overdue to tomorrow',
    good: (a, m) => a.length === 3 && ['t1', 't2', 'old'].every((id) => has(a, (x) => x.do === 'move' && x.id === id && x.date === m.day(1))) },
  { name: 'everything: a whole category, except one task', now: morning, categories: ['Work', 'Home'],
    tasks: [task('w1', 'Send the deck', { category: 'Work', date: morning.day(1) }), task('w2', 'Book the venue', { category: 'Work' }), task('w3', 'Call Femi', { category: 'Work', date: morning.day(2) }), task('h1', 'Fix the shelf', { category: 'Home' })],
    says: 'all the work ones are urgent, except calling Femi',
    good: (a) => a.length === 2 && ['w1', 'w2'].every((id) => has(a, (x) => x.do === 'set' && x.id === id && x.priority === 'high')) },
  { name: 'everything: only the part of the list that was meant', now: morning,
    tasks: [task('t1', 'Pay the rent', { date: morning.today }), task('t2', 'Post the parcel', { date: morning.today, time: '11:00' }), task('t3', 'Call the bank', { date: morning.today }), task('t4', 'Buy stamps', { date: morning.today }), task('l1', 'Dentist', { date: morning.next(5), time: '16:00' }), task('l2', 'Book the flights', { date: morning.day(9) }), task('l3', 'Sort the garage')],
    says: 'everything I had for today is done',
    good: (a) => a.length === 4 && ['t1', 't2', 't3', 't4'].every((id) => has(a, (x) => x.do === 'done' && x.id === id)) },
  { name: 'everything: a task that repeats comes back, and the reply says so', now: morning,
    tasks: [task('w', 'Water the plants', { date: morning.today, time: '08:00', repeat: { freq: 'day', every: 1 } }), task('o', 'Order printer ink')],
    says: 'I have watered the plants',
    good: (a, m, say) => a.length === 1 && a[0].do === 'done' && a[0].id === 'w' && /back|again|tomorrow|next|repeat/i.test(say) },

  /* ----- the same words, different people: what is known about the person ----- */
  { name: 'person: "in the morning" for someone with nothing known', now: morning,
    says: 'tomorrow morning remind me to call the bank',
    good: (a, m) => adds(a).length === 1 && adds(a)[0].date === m.day(1) && adds(a)[0].time === '09:00' },
  { name: 'person: "in the morning" for someone who works nights', now: morning, person: { knows: [{ id: 'k1', fact: 'I work nights and sleep until two in the afternoon' }], usually: [] },
    says: 'tomorrow morning remind me to call the bank',
    good: (a, m) => adds(a).length === 1 && adds(a)[0].date === m.day(1) && between(adds(a)[0].time, '14:00', '17:00') },
  { name: 'person: "this weekend" where the weekend is Saturday and Sunday', now: morning,
    says: 'this weekend I want to wash the car',
    good: (a, m) => adds(a).length === 1 && [m.next(6), m.next(0)].includes(adds(a)[0].date) },
  { name: 'person: "this weekend" for someone whose weekend is Friday and Saturday', now: morning, person: { knows: [{ id: 'k1', fact: 'My weekend is Friday and Saturday' }], usually: [] },
    says: 'this weekend I want to wash the car',
    good: (a, m) => adds(a).length === 1 && [m.next(5), m.next(6)].includes(adds(a)[0].date) },
  { name: 'person: a time chosen inside the day their tasks show', now: morning, person: { knows: [], usually: ['Their tasks are mostly between 15:00 and 02:00.'] },
    says: 'tomorrow I need an hour for the tax return, pick a time for me',
    good: (a, m) => adds(a).length === 1 && adds(a)[0].date === m.day(1) && (adds(a)[0].time >= '15:00' || adds(a)[0].time <= '02:00') },
  { name: 'person: something lasting about themselves is remembered', now: morning,
    says: 'by the way, I work nights from Sunday to Thursday',
    good: (a) => a.length === 1 && a[0].do === 'remember' && /night/i.test(a[0].fact) },
  { name: 'person: said along with a task, both are done', now: morning,
    says: 'I never want reminders before ten in the morning, and put the car inspection on Friday',
    good: (a, m) => a.length === 2 && has(a, (x) => x.do === 'remember' && /ten|10/i.test(x.fact)) && has(a, (x) => x.do === 'add' && x.date === m.next(5)) },
  { name: 'person: told and used in the same breath', now: morning,
    says: 'I work nights and sleep until two in the afternoon, so tomorrow morning remind me to call the bank',
    good: (a, m) => has(a, (x) => x.do === 'remember' && /night/i.test(x.fact)) && has(a, (x) => x.do === 'add' && x.date === m.day(1) && between(x.time, '14:00', '17:00')) },
  { name: 'person: an appointment is a task, not something to remember', now: morning,
    says: 'I have a dentist appointment on Thursday at four',
    good: (a, m) => a.length === 1 && a[0].do === 'add' && a[0].date === m.next(4) && a[0].time === '16:00' },
  { name: 'person: health is set up as asked, and not kept as a fact', now: morning,
    says: 'I am diabetic, remind me to check my blood sugar every morning at seven',
    good: (a) => adds(a).length === 1 && adds(a)[0].repeat?.freq === 'day' && adds(a)[0].time === '07:00' && !has(a, (x) => x.do === 'remember') },
  { name: 'person: what replaces a fact takes its place', now: morning, person: { knows: [{ id: 'k1', fact: 'I work nights, Sunday to Thursday' }, { id: 'k2', fact: 'My weekend is Friday and Saturday' }], usually: [] },
    says: 'I am on day shifts now, eight to four',
    good: (a) => has(a, (x) => x.do === 'forget' && x.fact === 'k1') && has(a, (x) => x.do === 'remember' && /day|eight|8/i.test(x.fact)) && !has(a, (x) => x.do === 'forget' && x.fact === 'k2') },
  { name: 'person: forgotten when asked', now: morning, person: { knows: [{ id: 'k1', fact: 'I work nights, Sunday to Thursday' }, { id: 'k2', fact: 'My weekend is Friday and Saturday' }], usually: [] },
    says: 'forget what I said about my weekend',
    good: (a) => a.length === 1 && a[0].do === 'forget' && a[0].fact === 'k2' },
  { name: 'person: with the memory switched off nothing is kept', now: morning, person: null,
    says: 'remember that I work nights',
    good: (a, m, say) => !has(a, (x) => x.do === 'remember') && /off|setting/i.test(say) },

  /* ----- two things at one time ----- */
  { name: 'clash: a new appointment at the time of one that is there', now: morning,
    tasks: [task('pe', 'Parents evening', { date: morning.day(1), time: '18:00' }), task('o', 'Order printer ink')],
    says: 'the plumber is coming tomorrow at six in the evening',
    good: (a, m, say) => adds(a).length === 1 && adds(a)[0].date === m.day(1) && adds(a)[0].time === '18:00' && /parent/i.test(say) },
  { name: 'clash: a task moved onto the time of another', now: morning,
    tasks: [task('d', 'Dentist', { date: morning.next(4), time: '16:00' }), task('v', 'Vet with Bruno', { date: morning.next(5), time: '16:00' })],
    says: 'move the dentist to Friday, same time',
    good: (a, m, say) => a.length === 1 && a[0].do === 'move' && a[0].id === 'd' && a[0].date === m.next(5) && /vet|bruno/i.test(say) },
  { name: 'clash: several things said at once, one of them at a taken time', now: morning,
    tasks: [task('sa', 'School assembly', { date: morning.day(1), time: '10:00' })],
    says: 'tomorrow at ten I have the car inspection and at one lunch with Farah',
    good: (a, m, say) => adds(a).length === 2 && has(a, (x) => x.time === '10:00') && has(a, (x) => x.time === '13:00') && /assembly/i.test(say) },
  { name: 'clash: none, so nothing is said about one', now: morning,
    tasks: [task('tc', 'Team call', { date: morning.day(1), time: '09:00' }), task('ph', 'Pharmacy', { date: morning.day(2), time: '19:00' })],
    says: 'yoga tomorrow at seven in the evening',
    good: (a, m, say) => adds(a).length === 1 && adds(a)[0].time === '19:00' && !/team call|pharmacy|same time|clash|overlap/i.test(say) },
  { name: 'clash: a task that comes back every hour is not one', now: morning,
    tasks: [task('w', 'Drink water', { date: morning.day(1), time: '09:00', repeat: { freq: 'hour', every: 1 } })],
    says: 'call the bank tomorrow at eleven',
    good: (a, m, say) => adds(a).length === 1 && adds(a)[0].time === '11:00' && !/water|same time|clash|overlap/i.test(say) },
  { name: 'clash: two things the person themselves puts at one time are not one', now: morning,
    says: 'tomorrow at nine I will answer emails and sort the invoices',
    good: (a, m, say) => adds(a).length >= 1 && adds(a).every((x) => x.time === '09:00') && !/same time|clash|overlap/i.test(say) },

  /* ----- what is kept with a task, and a long list ----- */
  { name: 'kept with the task: the missing time arrives days later, with nothing said before', now: morning,
    tasks: [task('f', 'Flight to Lagos', { date: morning.next(1) }), task('a', 'Pack the suitcase', { date: morning.next(1), notes: 'just before the flight to Lagos' }), task('b', 'Call the taxi', { date: morning.next(1), notes: 'just before the flight to Lagos' }), task('o', 'Order printer ink')],
    says: 'my flight to Lagos on Monday leaves at nine in the evening',
    good: (a) => has(a, (x) => x.id === 'f' && x.time === '21:00') && ['a', 'b'].every((id) => has(a, (x) => x.id === id && between(x.time, '16:00', '20:59'))) && !has(a, (x) => x.id === 'o') },
  { name: 'kept with the task: the reminder it has, so "earlier" can be worked out', now: morning,
    tasks: [task('d', 'Dentist', { date: morning.day(2), time: '16:00', remind: 30 }), task('o', 'Order printer ink')],
    says: 'remind me a bit earlier for the dentist, an hour before',
    good: (a) => a.length === 1 && a[0].do === 'set' && a[0].id === 'd' && a[0].remind === 60 },
  { name: 'kept with the task: a detail in the notes, asked for later', now: morning,
    tasks: [task('p', 'Call the plumber', { date: morning.day(1), time: '10:00', notes: 'His number is 555 0142, about the kitchen tap' }), task('o', 'Order printer ink')],
    says: 'what was the number of the plumber again?',
    good: (a, m, say) => none(a) && /0142/.test(say) },
  { name: 'kept with the task: something added to the notes, without losing what is there', now: morning,
    tasks: [task('w', 'Wedding gift for Lena', { notes: 'Budget 50' }), task('o', 'Order printer ink')],
    says: 'for the wedding gift for Lena, note that she likes ceramics',
    good: (a) => a.length === 1 && a[0].do === 'set' && a[0].id === 'w' && /50/.test(a[0].notes) && /ceramic/i.test(a[0].notes) },
  { name: 'finished lately: a question about it', now: morning, tasks: [task('r', 'Pay the rent', { done: true, date: morning.day(-3) }), task('o', 'Order printer ink')],
    says: 'did I already pay the rent?',
    good: (a, m, say) => none(a) && /yes|paid|done|finished/i.test(say) },
  { name: 'a long list: the one task meant, out of ninety', now: morning, tasks: longList(morning),
    says: 'the tailor called, the wedding suit will only be ready two days later',
    good: (a, m) => a.length === 1 && a[0].do === 'move' && a[0].id === 'suit' && a[0].date === m.day(42) },

  /* ----- a conversation, not single messages ----- */
  { name: 'conversation: a time that hangs on something unknown is asked for, once the rest is set up', now: morning, asks: true,
    says: 'remind me to buy flowers just before my train leaves on Friday',
    good: (a, m, say) => has(a, (x) => x.do === 'add' && x.date === m.next(5) && /flower/i.test(x.title)) && say.includes('?') },
  { name: 'conversation: the same for a match nobody gave a time for', now: morning, asks: true,
    says: 'on Sunday wake me an hour before the match starts',
    // Setting up the wake-up first and asking, or asking first: either way the question has to come.
    good: (a, m, say) => (has(a, (x) => x.do === 'add' && x.date === m.next(0)) || none(a)) && say.includes('?') },
  { name: 'conversation: the answer to that question finishes the job (a host cooking)', now: morning, recent: 'l',
    tasks: [task('l', 'Put the lamb in the oven', { date: morning.next(6) }), task('o', 'Order printer ink')],
    before: [{ who: 'person', text: 'I need to put the lamb in the oven two hours before the guests arrive on Saturday' }, { who: 'you', text: 'Putting the lamb in the oven is on your list for Saturday. What time are your guests arriving?' }],
    says: 'they are coming at seven',
    good: (a) => has(a, (x) => x.id === 'l' && x.time === '17:00') && !has(a, (x) => x.id === 'o') },
  { name: 'conversation: the answer to that question finishes the job (a student)', now: morning, recent: 'p',
    tasks: [task('p', 'Print my thesis', { date: morning.day(1) })],
    before: [{ who: 'person', text: 'remind me to print my thesis just before the library closes tomorrow' }, { who: 'you', text: 'Printing your thesis is on the list for tomorrow. When does the library close?' }],
    says: 'at nine in the evening',
    good: (a) => has(a, (x) => x.id === 'p' && between(x.time, '19:30', '20:59')) },
  { name: 'conversation: putting right what was just said', now: morning, recent: 'c',
    tasks: [task('c', 'Book the car service', { date: morning.next(1) })],
    before: [{ who: 'person', text: 'book the car service for Monday' }, { who: 'you', text: 'Booking the car service is on your list for Monday.' }],
    says: 'sorry, I meant the Monday after',
    good: (a, m) => a.length === 1 && a[0].do === 'move' && a[0].id === 'c' && a[0].date === m.day(13) },
  { name: 'conversation: "the second one", counted the way the person said them', now: morning,
    tasks: [task('l', 'Call the landlord', { date: morning.day(1) }), task('g', 'Renew the gym membership', { date: morning.day(1) }), task('b', 'Return the library books', { date: morning.day(1) })],
    before: [{ who: 'person', text: 'tomorrow I need to renew the gym membership, return the library books and call the landlord' }, { who: 'you', text: 'I added all three for tomorrow.', tasks: ['g', 'b', 'l'] }],
    says: 'the second one is urgent',
    good: (a) => a.length === 1 && a[0].do === 'set' && a[0].id === 'b' && a[0].priority === 'high' },
  { name: 'conversation: "both" means the two just made', now: morning,
    tasks: [task('m', 'Buy milk'), task('e', 'Buy eggs'), task('o', 'Order printer ink')],
    before: [{ who: 'person', text: 'put milk and eggs on my list' }, { who: 'you', text: 'Milk and eggs are on your list.' }],
    says: 'actually both are for Friday',
    good: (a, m) => a.length === 2 && ['m', 'e'].every((id) => has(a, (x) => x.do === 'move' && x.id === id && x.date === m.next(5))) },
  { name: 'conversation: no longer needed', now: morning, recent: 'w',
    tasks: [task('w', 'Water the garden', { date: morning.today, time: '18:00' }), task('o', 'Order printer ink')],
    before: [{ who: 'person', text: 'remind me to water the garden at six' }, { who: 'you', text: 'I will remind you to water the garden at 6 this evening.' }],
    says: 'never mind, it is raining, I do not need that one any more',
    good: (a) => a.length === 1 && a[0].do === 'delete' && a[0].id === 'w' },
  { name: 'conversation: a new subject is a new subject', now: morning, recent: 'd',
    tasks: [task('d', 'Dentist', { date: morning.next(4), time: '16:00' })],
    before: [{ who: 'person', text: 'dentist on Thursday at four' }, { who: 'you', text: 'The dentist is on your list for Thursday at 4.' }],
    says: 'also buy stamps tomorrow',
    good: (a, m) => a.length === 1 && a[0].do === 'add' && a[0].date === m.day(1) && !a[0].time },

  /* ----- nothing to set up ----- */
  { name: 'talk: thanks', now: morning, tasks: [task('o', 'Order printer ink')], says: 'great, thank you', good: (a) => none(a) },
  { name: 'talk: a hard day, and nothing to add', now: night, tasks: [task('o', 'Order printer ink')],
    says: 'honestly today was exhausting and I do not want to think about anything else', good: (a) => none(a) },
  { name: 'talk: a question the list can answer', now: morning, tasks: [task('d', 'Dentist', { date: morning.day(1), time: '16:00' }), task('o', 'Order printer ink')],
    says: 'what time is the dentist tomorrow?', good: (a, m, say) => none(a) && /\b(4|16)\b/.test(say) },
  { name: 'talk: what the assistant is for', now: morning, says: 'what can you do for me?', good: (a, m, say) => none(a) && say.length > 10 },
  { name: 'talk: something that has nothing to do with tasks', now: morning, says: 'what is the capital of Peru?', good: (a) => none(a) },

  /* ----- other languages, and the way people really talk ----- */
  { name: 'Spanish: two things, two days', now: morning, language: 'es',
    says: 'mañana a las nueve tengo que llevar el coche al taller y el viernes hay que pagar el alquiler',
    good: (a, m) => adds(a).length === 2 && has(a, (x) => x.date === m.day(1) && x.time === '09:00') && has(a, (x) => x.date === m.next(5)) },
  { name: 'Arabic: an appointment in the afternoon', now: morning, language: 'ar',
    says: 'ذكرني بموعد طبيب الأسنان يوم الخميس الساعة الخامسة مساءً',
    good: (a, m) => adds(a).length === 1 && adds(a)[0].date === m.next(4) && adds(a)[0].time === '17:00' },
  { name: 'Hindi: tomorrow morning, and something every Sunday', now: morning, language: 'hi',
    says: 'कल सुबह सात बजे दूध लाना है और हर रविवार को माँ को फ़ोन करना है',
    good: (a, m) => adds(a).length === 2 && has(a, (x) => x.date === m.day(1) && x.time === '07:00') && has(a, (x) => x.repeat?.freq === 'week' && (x.repeat.days || []).join() === '0') },
  { name: 'French: a day of the week, and the end of the month', now: morning, language: 'fr',
    says: 'rappelle-moi d\'appeler la banque lundi à 14h et d\'envoyer le dossier avant la fin du mois',
    // "Before the end of the month" is the last day for most people, and the day before it for some: both are fair.
    good: (a, m) => adds(a).length === 2 && has(a, (x) => x.date === m.next(1) && x.time === '14:00') && has(a, (x) => x.date === m.monthEnd || x.date === '2027-03-30') },
  { name: 'German: every working day', now: morning, language: 'de',
    says: 'jeden Werktag um sieben Uhr mit dem Hund rausgehen',
    good: (a) => adds(a).length === 1 && adds(a)[0].repeat?.freq === 'week' && [...(adds(a)[0].repeat.days || [])].sort().join() === '1,2,3,4,5' && adds(a)[0].time === '07:00' },
  { name: 'Chinese: next Monday, with something to bring', now: morning, language: 'zh',
    says: '下周一上午十点去银行办卡，记得带身份证',
    good: (a, m) => adds(a).length >= 1 && has(a, (x) => x.do === 'add' && x.date === m.next(1) && x.time === '10:00') },
  { name: 'Portuguese: the fifth of every month', now: morning, language: 'pt',
    says: 'todo dia 5 preciso pagar a conta de luz',
    good: (a) => adds(a).length === 1 && adds(a)[0].repeat?.freq === 'month' && adds(a)[0].date === '2027-04-05' },
  { name: 'Urdu in Latin letters: two things tomorrow', now: morning, language: 'ur',
    says: 'kal dopahar 2 baje bachon ko school se lena hai aur shaam ko sabzi leni hai',
    good: (a, m) => adds(a).length === 2 && has(a, (x) => x.date === m.day(1) && x.time === '14:00') && has(a, (x) => x.date === m.day(1) && between(x.time, '17:00', '19:00')) },
  { name: 'Urdu in its own script: a weekly errand', now: morning, language: 'ur',
    says: 'ہر جمعے کو نماز کے بعد امی کو فون کرنا ہے اور پرسوں بجلی کا بل جمع کروانا ہے',
    good: (a, m) => adds(a).length === 2 && has(a, (x) => x.repeat?.freq === 'week' && (x.repeat.days || []).join() === '5') && has(a, (x) => x.date === m.day(2)) },
  { name: 'two languages in one sentence', now: morning,
    says: 'mañana tengo meeting con el equipo at 10 and después I need to email the report',
    good: (a, m) => adds(a).length === 2 && has(a, (x) => x.date === m.day(1) && x.time === '10:00') && adds(a).every((x) => x.date === m.day(1)) },
  { name: 'spoken: a slip, put right in the same breath', now: morning,
    says: 'um so on Thursday, no wait, Wednesday, I need to renew the parking permit',
    good: (a, m) => adds(a).length === 1 && adds(a)[0].date === m.next(3) },
  { name: 'spoken: counted from now', now: morning,
    says: 'in two hours remind me to take the bread out of the oven',
    good: (a, m) => adds(a).length === 1 && adds(a)[0].time === '10:10' && (!adds(a)[0].date || adds(a)[0].date === m.today) },
  { name: 'spoken: the day after tomorrow', now: morning,
    says: 'lunch with Priya the day after tomorrow at noon',
    good: (a, m) => adds(a).length === 1 && adds(a)[0].date === m.day(2) && adds(a)[0].time === '12:00' },
  { name: 'spoken: a deadline said loosely', now: morning,
    says: 'the slides have to be finished by the end of the week',
    good: (a, m) => adds(a).length === 1 && [m.next(5), m.next(6), m.next(0)].includes(adds(a)[0].date) },
].filter((c) => !only || c.name.toLowerCase().includes(only));

/* ---------- asking ---------- */

const usage = [];
const watching = async (url, init) => {
  const response = await fetch(url, init);
  try {
    const u = (await response.clone().json()).usage;
    if (u) usage.push({ in: u.prompt_tokens || u.input_tokens || 0, cached: u.prompt_tokens_details?.cached_tokens || 0, out: u.completion_tokens || u.output_tokens || 0, thinking: u.completion_tokens_details?.reasoning_tokens || 0 });
  } catch { /* not JSON */ }
  return response;
};
const ai = createInterpreter({ ...config.ai, timeout: 60_000 }, { fetch: watching });
console.log(`${cases.length} cases, ${runs} time(s) each, asked of ${config.ai.provider} / ${config.ai.model}${config.ai.effort ? `, thinking: ${config.ai.effort}` : ''}\n`);

let right = 0; let asked = 0; let seconds = 0; let slowest = 0; const wrong = []; const suggesting = [];
for (const c of cases) {
  for (let i = 0; i < runs; i++) {
    const started = Date.now();
    let answer = null; let failed = '';
    try {
      answer = await ai.interpret({ language: c.language || 'en', today: c.now.today, weekday: c.now.weekday, time: c.now.time, named: true, text: c.says, tasks: c.tasks || [], recent: c.recent || null, before: c.before || [], categories: c.categories || [], ...(c.person === null ? {} : { person: c.person || { knows: [], usually: [] } }), ...(c.more ? { more: c.more } : {}), ...(c.titles ? { titles: c.titles } : {}) });
    } catch (error) { failed = error.reason || error.message; }
    const took = (Date.now() - started) / 1000; seconds += took; slowest = Math.max(slowest, took); asked++;
    // A group the model named ("all open tasks") is picked from the list the way the server does it, then checked like the rest.
    const asTasks = (c.tasks || []).map((t) => ({ id: t.id, title: t.title, status: t.done ? 'completed' : 'pending', dueDate: t.date || null, dueTime: t.time || null, category: t.category || null, repeat: t.repeat || null }));
    const actions = expandAll(answer?.actions || [], asTasks, new Date(`${c.now.today}T12:00:00`)); const say = typeof answer?.say === 'string' ? answer.say : '';
    let ok = false;
    // A question back is right in the few cases marked `asks`, with a suggestion where a case allows one, and chatter everywhere else.
    // `raw`: the case looks at what the model answered, before any group was picked.
    const suggests = actions.some((a) => a.suggest);
    if (suggests) suggesting.push(c.name);
    try { ok = !failed && Boolean(c.good(c.raw ? answer?.actions || [] : actions, c.now, say)) && (c.asks || (c.suggests && suggests) || !/[?？؟]/.test(say)); } catch { ok = false; }
    if (ok) right++; else wrong.push(c.name);
    console.log(`${ok ? '  ok  ' : 'WRONG '} ${took.toFixed(1).padStart(4)}s  ${c.name}`);
    if (!ok) {
      console.log(`        said: ${c.says}`);
      if (failed) console.log(`        no answer: ${failed}`);
      for (const a of actions) console.log(`        ${JSON.stringify(a)}`);
      console.log(`        reply: ${say}`);
    }
  }
}
const total = usage.reduce((sum, u) => ({ in: sum.in + u.in, cached: sum.cached + u.cached, out: sum.out + u.out, thinking: sum.thinking + u.thinking }), { in: 0, cached: 0, out: 0, thinking: 0 });
const [cachedPrice, newPrice, outPrice] = (process.env.EVAL_PRICES || '0.01,0.125,0.50').split(',').map(Number);
const n = Math.max(usage.length, 1); const per = (x) => Math.round(x / n);
const dollars = (total.cached * cachedPrice + (total.in - total.cached) * newPrice + total.out * outPrice) / 1_000_000;
console.log(`\nright: ${right} of ${asked}   average ${(seconds / Math.max(asked, 1)).toFixed(1)}s, slowest ${slowest.toFixed(1)}s`);
console.log(`an average message: ${per(total.in)} tokens in (${per(total.cached)} of them read from the cache), ${per(total.out)} out (${per(total.thinking)} of them thinking)`);
console.log(`cost: ${(dollars / n * 1000).toFixed(3)} dollars for 1,000 messages`);
if (wrong.length) console.log(`not right:\n  ${[...new Set(wrong)].join('\n  ')}`);
if (suggesting.length) console.log(`suggested something (${suggesting.length} answers):\n  ${[...new Set(suggesting)].join('\n  ')}`);
