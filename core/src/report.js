/**
 * Managing tasks by telling the assistant what happened: "I finished the report, the tap is
 * in progress, and I need to buy milk tomorrow".
 *
 * Sits in front of the rule engines (english.js, multilang.js). It splits a message into
 * steps, finds the task and the change in each, runs them in order and gives one reply.
 * Whatever it doesn't recognise goes to the engine as before. When it isn't sure which
 * task is meant it asks, and anything it couldn't use is named in the reply.
 */
import { formatDueLabel, isOverdue, toDateKey } from './dates.js';
import { TODO_STAGE, DONE_STAGE } from './tasks.js';
import { Tape, asTyped, normalize } from './normalize.js';
import { normPattern } from './multilang.js';
import { STATUS } from './packs/status.js';
import { translate } from './i18n/index.js';
import { FIX, FOLLOW_UP_MS } from './sense.js';

const MAX_STEPS = 40;
const MAX_TASKS = 200; // changed by one message
const WORD_CHAR = '[\\p{L}\\p{M}\\p{N}]';
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
/** Abbreviations whose full stop doesn't end a sentence. */
const ABBREVIATION = /(?:^|\s)(?:\p{L}|\p{L}\.\p{L}|dr|dra|mr|mrs|ms|st|no|nr|vs|etc|sr|sra|prof|approx|ca|bzw|usw|ул|г)$/u;

/* ---------- Phrases to regular expressions ---------- */

const compiled = new Map();

/** A stage's name as people say it: other endings in Russian, with or without "the" in Arabic, "review" for "In review". */
function stageName(name) {
  const words = normalize(name).split(/[\s_-]+/).filter(Boolean).map((w) => {
    if (/^[а-я]{4,}$/.test(w)) return `${w.replace(/[аеиоуыэюяь]$/, '')}[а-я]{0,3}`;
    if (/^\p{Script=Arabic}{4,}$/u.test(w)) return `(?:ال|لل|ل)?${escapeRe(w.replace(/^ال(?=.{3})/, ''))}`;
    return escapeRe(w);
  });
  if (!words.length) return null;
  if (words.length > 1 && /^[a-z]{1,3}$/.test(words[0]) && words.slice(1).join('').length > 3) return `(?:${words[0]}[\\s_-]*)?${words.slice(1).join('[\\s_-]*')}`;
  return words.join('[\\s_-]*');
}

function compile(code, stages) {
  const key = `${code}|${stages.map((s) => `${s.id}=${s.name}`).join('|')}`;
  if (compiled.has(key)) return compiled.get(key);
  if (compiled.size > 40) compiled.clear();
  const S = STATUS[code];
  const spaced = code !== 'zh';
  const names = stages.map((s) => ({ id: s.id, own: stageName(s.name), alias: S.names[s.id] ? toRe(S.names[s.id]) : null }));
  const anyStage = [...names.map((n) => n.own), ...names.map((n) => n.alias)].filter(Boolean).join('|') || 'x{99}';
  const verbs = Object.keys(S.verbs || {});
  const doing = Object.keys(S.doingVerbs || {});
  const tokens = {
    x: '(?<x>.+?)', y: '(?<y>.+?)', w: '(?<w>.+)', u: '(?<u>.{1,30}?)', n: `(?<n>\\d{1,2}|${Object.keys(S.numbers).map((w) => toRe(w)).join('|')})`,
    o: `(?<o>${[...S.nth, S.last].map((x) => toRe(x)).join('|')})`, all: `(?:${toRe(S.all)})`, s: `(?<s>${anyStage})`, t: `(?:${anyStage})`,
    v: `(?<v>${S.v === '@verbs' ? verbs.map((w) => toRe(w)).join('|') : toRe(S.v || 'x{99}')})`, p: `(?<v>${toRe(S.p || 'x{99}')})`, g: `(?<g>${S.g === '@doing' ? doing.map((w) => toRe(w)).join('|') : toRe(S.g || 'x{99}')})`,
  };
  function toRe(source) { return normPattern(source).replace(/_/g, '\\s*').replace(/ /g, spaced ? '\\s+' : ''); }
  const fill = (source) => toRe(source).replace(/\{(\w+)\}/g, (m, name) => tokens[name] || m);
  const whole = (source) => new RegExp(`^(?:${fill(source)})$`, 'u');
  const everywhere = { done: ['(?:✅|☑|✔|\\[x\\])\ufe0f?_{x}', '{x}_(?:✅|☑|✔)\ufe0f?'] };
  const list = (v) => (v ? [].concat(v).map(whole) : []);
  const bounded = (source, before, after) => new RegExp(`${before}(?:${fill(source)})${after}`, 'u');
  const edge = spaced ? `(?!${WORD_CHAR})` : '';
  const kinds = [
    ['stage', false, S.stage], ['todo', false, S.todo], ['open', false, S.open], ['drop', false, S.drop], ['doing', false, S.doing], ['done', false, [...S.done, ...everywhere.done]], ['moved', true, S.moved],
    ['past', false, (S.pastSure || []).map((p) => (S.pastSame ? p.replace('{v}', `(?<v>${S.pastSame}|${tokens.v.slice(5, -1)})`) : p))],
    ['doing', true, S.doingSoft], ['done', true, S.doneSoft], ['stage', true, S.stageSoft], ['past', true, S.past],
  ].map(([kind, soft, patterns]) => ({ kind, soft, list: list(patterns) }));
  const numbers = Object.fromEntries(Object.entries(S.numbers || {}).map(([w, n]) => [normalize(w), n]));
  const words = (s) => new Set(normalize(s || '').split(/\s+/).filter(Boolean));
  const c = {
    code, S, spaced, names, kinds, numbers,
    alone: whole(S.alone), about: S.about ? whole(S.about) : null, firstN: list(S.firstN), how: list(S.how),
    ownStage: names.map((n) => [n.id, n.own && new RegExp(`^(?:${n.own})$`, 'u')]), aliasStage: names.map((n) => [n.id, n.alias && new RegExp(`^(?:${n.alias})$`, 'u')]),
    lead: bounded(S.lead, '^[\\s,.:!¿¡-]*', `${edge}[\\s,.:!-]*`), tail: bounded(S.tail, spaced ? `[\\s,]+` : '', '[\\s,.!]*$'),
    neg: spaced ? new RegExp(`(?<!${WORD_CHAR})(?:${toRe(S.neg)})(?!${WORD_CHAR})`, 'u') : new RegExp(`(?:${toRe(S.neg)})`, 'u'),
    negStart: new RegExp(`^(?:${toRe(S.neg)})${spaced ? '\\s+' : ''}(?<x>.+)$`, 'u'),
    too: bounded(S.too, spaced ? `(?<!${WORD_CHAR})` : '', edge), polite: bounded(S.polite, '^[\\s¿¡]*', edge),
    question: S.question ? whole(S.question) : null, notAdd: S.notAdd ? whole(S.notAdd) : null, needs: S.needs ? whole(S.needs) : null, settles: S.settles ? new Set(S.settles.split('|')) : null, board: whole(S.board), newStage: whole(S.newStage), stageOnly: whole(S.stageOnly), stageNew: list(S.stageNew), addTo: list(S.addTo),
    all: whole('{all}'), allIn: list(S.allIn), allToday: list(S.allToday), allBut: list([...(S.except ? [`{all},? (?:${S.except}${S.but ? `|${S.but}` : ''}) {y}`] : []), ...(S.allBut || [])]),
    butTail: S.except ? new RegExp(`^(?<a>(?:.*?[\\s,.])?(?:${toRe(S.all)}))(?<b>(?:\\s[^.!?;]*?)?),?\\s+(?:${toRe(S.except)})\\s+(?<y>[^.!?;,]+)(?<z>.*)$`, 'u') : null, plural: whole(S.plural), nthOf: list(S.nthOf), nth: S.nth.map(whole), last: whole(S.last),
    both: new RegExp(`^(?:${S.both || 'x{99}'})\\s+(?=.+\\s.+\\s)`, 'iu'), noise: words(S.noise), strip: S.strip ? new RegExp(toRe(S.strip), 'gu') : null,
    lone: S.lone ? whole(S.lone) : null,
    // "No, …", "I meant …": what follows may be a new time for the task before.
    fix: FIX[code] ? new RegExp(`^[\\s¿¡]*(?:(?:${toRe(FIX[code])})${spaced ? '(?:[\\s,.:;!-]+|$)' : '[\\s,.:;!-]*'})+`, 'u') : null,
    verbs: new Map(Object.entries({ ...S.verbs, ...S.doingVerbs }).map(([w, base]) => [normalize(w), normalize(base).split(' ')])),
    same: (S.same || []).map((g) => new Set(g)),
    // Where a message can be cut: after a sentence, or at a comma or joining word.
    cut: new RegExp(`(?<strong>[.!?;](?=\\s|$)[.!?;\\s]*|${spaced ? '' : '[.!?;](?!\\d)|'}\\n\\s*)|(?<!\\d),\\s*(?:(?:${toRe(S.joins)})${spaced ? '\\s+' : ''})?|(?<=\\d),(?!\\d)\\s*(?:(?:${toRe(S.joins)})${spaced ? '\\s+' : ''})?|${spaced ? `\\s+(?:${toRe(S.joins)})\\s+` : `(?:${toRe(S.joins)})`}${S.attached ? `|\\s+${toRe(S.attached)}(?=${WORD_CHAR})` : ''}${S.starts ? `|(?<weak>${spaced ? '\\s+' : ''}(?=(?:${toRe(S.starts)})${spaced ? '\\s' : ''}))` : ''}`, 'gu'),
    listCut: new RegExp(`\\s*[,&、]\\s*(?:(?:${toRe(S.joins)})${spaced ? '\\s+' : ''})?|${spaced ? `\\s+(?:${toRe(S.joins)})\\s+` : `(?:${toRe(S.joins)})`}${S.attached ? `|\\s+${toRe(S.attached)}(?=${WORD_CHAR})` : ''}`, 'gu'),
    attached: S.attached ? new RegExp(`^${toRe(S.attached)}(?=${WORD_CHAR})`, 'u') : /x{99}/,
    startJoin: new RegExp(`^\\s*(?:${toRe(S.joins)})${spaced ? '\\s+' : ''}`, 'u'),
  };
  compiled.set(key, c);
  return c;
}

/* ---------- Other forms of a word ---------- */

const undouble = (w) => (/([bdfgklmnprtvz])\1$/.test(w) ? w.slice(0, -1) : w);
const FORMS = {
  en: (w) => {
    if (w.length > 4 && w.endsWith('ied')) return [`${w.slice(0, -3)}y`];
    const m = w.length > 4 && /^(.{2,})(?:ing|ed)$/.exec(w);
    return m ? [m[1], `${m[1]}e`, undouble(m[1])] : [];
  },
  de: (w) => (/^\w{0,4}?ge\w{3,}/.test(w) ? [w.replace(/^(\w{0,4}?)ge/, '$1')] : []),
  id: (w) => {
    const out = w.startsWith('di') ? [w.slice(2)] : [];
    for (const [prefix, first] of [['meny', 's'], ['meng', 'k'], ['mem', 'p'], ['men', 't'], ['me', '']]) if (w.startsWith(prefix) && w.length > prefix.length + 2) out.push(w.slice(prefix.length), first + w.slice(prefix.length));
    return out;
  },
  ar: (w) => (/^[وبلف].{3,}/.test(w) ? [w.slice(1), w.slice(1).replace(/^ال/, '')] : []),
  // Case endings, for words too short for "similar": Аня → Ане, نلکا → نلکے, আনা → আনাকে.
  ru: (w) => (/^[а-я]{2,}[аяуюеиоыьй]$/.test(w) ? [`${w.slice(0, -1)}*`] : []),
  ur: (w) => (/.{2}ے$/.test(w) ? [w.replace(/ے$/, 'ا')] : []),
  hi: (w) => (/.{2}े$/.test(w) ? [w.replace(/े$/, 'ा')] : []),
  roman: (w) => (/^\w{3,}e$/.test(w) ? [w.replace(/e$/, 'a')] : []),
  bn: (w) => { const m = /^(.{2,}?)(?:কে|টাকে|টা|টি|ের|র|য়|তে)$/u.exec(w); return m ? [m[1]] : []; },
};

/* ---------- The reporter ---------- */

export function createReporter({ engine, assistant: A, code, replyLang }) {
  const { getTasks, getTask, getStages, addStage, setTaskStage } = engine;
  const c = compile(code, getStages());
  const { S } = c;
  const noise = (c.noiseWords ||= new Set([...c.noise, ...A.wordsOf(S.noise)]));
  let ctx = { pending: null, lastTaskId: null, shown: [], queue: [], at: 0 };
  const t = (key, params) => translate(replyLang, `a.${key}`, params);
  const reply = (message, extra = {}) => ({ message, actionLog: [], queries: [], note: '', ...extra });
  const stageById = (id) => getStages().find((s) => s.id === id) || null;
  const stageOf = (text) => {
    const n = normalize(text).trim();
    const hit = c.ownStage.find(([, re]) => re?.test(n)) || c.aliasStage.find(([, re]) => re?.test(n));
    return hit ? stageById(hit[0]) : null;
  };

  /** Removes "so", "also", "finally" from the start and "now", "too", "please" from the end. */
  function bare(text, { tail = true } = {}) {
    let s = text.trim();
    for (let i = 0; i < 6; i++) {
      const before = s;
      let tape = new Tape(s);
      if (tape.take(c.lead)) s = tape.rest().trim();
      if (tail) { tape = new Tape(s); if (tape.take(c.tail)) s = tape.rest().trim(); }
      if (s === before) break;
    }
    return s.replace(/^[\s,.:!¿¡-]+|[\s,.!?…。！？؟।]+$/gu, '').trim();
  }

  /* ---------- Which task ---------- */

  const titles = new Map(); // task id → { title, words }
  const known = new Map(); // every word of a title → its forms
  let found = new Map(); // a word somebody said → the known words it stands for
  function titleWords(task) {
    const had = titles.get(task.id);
    if (had?.title === task.title) return had.words;
    const words = [...new Set(A.wordsOf(task.title))];
    for (const w of words) if (!known.has(w)) { known.set(w, forms(w)); found = new Map(); }
    titles.set(task.id, { title: task.title, words });
    return words;
  }
  function forms(w) {
    const set = new Set([w, ...(c.verbs.get(w) || []), ...(FORMS[code]?.(w) || [])]);
    for (const g of c.same) if ([...set].some((x) => g.has(x))) for (const x of g) set.add(`~${x}`); // "~": means the same
    return [...set];
  }
  /** One letter wrong, missing, extra or swapped, in words of five letters or more. */
  function typo(a, b) {
    if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1 || a === b) return false;
    let i = 0; while (a[i] === b[i] && i < a.length) i++;
    let j = 0; while (j < Math.min(a.length, b.length) - i && a.at(-1 - j) === b.at(-1 - j)) j++;
    const [x, y] = [a.slice(i, a.length - j), b.slice(i, b.length - j)];
    return Math.max(x.length, y.length) <= 1 || (x.length === 2 && y.length === 2 && x[0] === y[1] && x[1] === y[0]);
  }
  const plain = (x) => x[0] !== '~';
  const close = (a, b) => { let i = 0; while (i < a.length && a[i] === b[i]) i++; return i >= 3 && i >= Math.min(a.length, b.length) - 2; };
  function sameWord(a, b, loose) {
    for (const x of a) for (const y of b) {
      if (x === y || (x[0] === '~' && x.slice(1) === y) || (y[0] === '~' && y.slice(1) === x)) return true;
      if (x[0] !== '~' && y[0] !== '~' && (A.similar(x, y) || (loose && close(x, y)))) return true;
    }
    return false;
  }

  /** The title words that a word stands for. `strict`: not counting words that only mean the same. */
  function standsFor(word, { loose = false, typos = false, strict = false } = {}) {
    const key = `${word}|${loose}|${typos}|${strict}`;
    if (!found.has(key)) {
      const mine = strict ? forms(word).filter(plain) : forms(word);
      const set = new Set();
      for (const [w, theirs] of known) if (sameWord(mine, strict ? theirs.filter(plain) : theirs, loose) || (typos && typo(word, w))) set.add(w);
      found.set(key, set);
    }
    return found.get(key);
  }

  /** Finds a task by name. sure: named clearly; maybe: worth asking about. */
  function named(phrase, { want = null, verb = null, among = getTasks(), typos = false } = {}) {
    const text = c.strip ? normalize(phrase).replace(c.strip, '') : phrase;
    const words = [...new Set(A.wordsOf(text))];
    if (!words.length) return { status: 'none', tasks: [] };
    const verbWords = new Set(verb ? A.wordsOf(verb) : []);
    const settles = Boolean(verb && normalize(verb).split(' ').some((w) => c.settles?.has(w))); // "bought the milk" is the whole of a task called "Milk"
    const query = words.map((w) => ({ word: w, noise: noise.has(w), loose: code !== 'en' && verbWords.has(w) }));
    const past = Boolean(verb);
    const scored = [];
    const all = among.map((task) => [task, titleWords(task)]); // first, so that every word is known
    for (const q of query) { q.stands = standsFor(q.word, { loose: q.loose, typos }); q.strict = standsFor(q.word, { typos, strict: true }); }
    for (const [task, title] of all) {
      if (!title.length) continue;
      const hit = query.map((q) => title.some((w) => q.stands.has(w)));
      const hits = hit.filter(Boolean).length;
      if (!hits || !query.some((q, i) => hit[i] && !q.noise)) continue;
      const cover = hits / query.filter((q, i) => hit[i] || !q.noise).length;
      const of = title.filter((w) => query.some((q) => q.stands.has(w))).length / title.length;
      const direct = query.some((q, i) => hit[i] && !q.noise && !(c.spaced && verbWords.has(q.word)) && title.some((w) => q.strict.has(w)));
      const verbHit = past && (c.spaced ? query.some((q, i) => hit[i] && verbWords.has(q.word)) : normalize(task.title).includes(normalize(verb).at(-1)));
      const sure = past ? (cover > 0.99 && verbHit && hits > 1) || (of > 0.99 && cover >= 0.5 && (settles || (verbHit && hits > 1))) : cover > 0.99 || (cover >= 0.6 && of >= 0.5) || (of > 0.99 && cover >= 0.5);
      const maybe = direct && (past ? (verbHit || settles || !c.settles) && cover >= 0.5 && (of >= 0.5 || cover > 0.99) : cover >= 0.5 || (of >= 0.5 && cover > 0.34));
      if (sure || maybe) scored.push({ task, cover, of, sure });
    }
    if (!scored.length) return typos || !c.spaced ? { status: 'none', tasks: [] } : named(phrase, { want, verb, among, typos: true });
    if (typos) for (const x of scored) x.sure = false; // ask first
    const anySure = scored.some((x) => x.sure);
    let best = scored.filter((x) => x.sure === anySure);
    const top = Math.max(...best.map((x) => x.cover));
    best = best.filter((x) => x.cover === top);
    if (want && best.some((x) => x.task.status === want)) best = best.filter((x) => x.task.status === want);
    const full = best.filter((x) => x.of > 0.99);
    if (full.length === 1) best = full;
    return { status: anySure ? 'sure' : 'maybe', tasks: best.map((x) => x.task), exact: anySure && best.length === 1 && best[0].cover > 0.99 && best[0].of > 0.99, full: top > 0.99 };
  }

  const alive = (ids) => ids.map(getTask).filter(Boolean);
  function position(norm) {
    for (const re of c.nthOf) {
      const m = re.exec(norm);
      if (!m) continue;
      if (m.groups.n) return c.numbers[m.groups.n] || Number(m.groups.n);
      if (c.last.test(m.groups.o)) return -1;
      const i = c.nth.findIndex((x) => x.test(m.groups.o));
      if (i >= 0) return i + 1;
    }
    return 0;
  }

  /** "The first two", "the first and the third", "1 and 3": places in the list shown last. */
  function places(text, norm) {
    if (!ctx.shown.length) return null;
    for (const re of c.firstN) { const m = re.exec(norm); if (m) return ctx.shown.slice(0, c.numbers[m.groups.n] || Number(m.groups.n)); }
    const parts = pieces(new Tape(text), c.listCut).map((x) => { const n = normalize(x.text).trim(); return position(n) || (/^\d{1,2}$/.test(n) ? Number(n) : c.numbers[n] || 0); });
    if (!parts.length || !parts.every(Boolean) || (parts.length === 1 && !/^\d+$/.test(norm))) return null;
    return parts.map((n) => ctx.shown.at(n < 0 ? -1 : n - 1)).filter(Boolean);
  }

  /** "Everything in review", "all tasks", "today's tasks". */
  function several(norm) {
    for (const re of c.allIn) { const m = re.exec(norm); const stage = m && stageOf(m.groups.s); if (stage) return { tasks: getTasks().filter((x) => (stage.id === DONE_STAGE ? x.status === 'completed' : x.stage === stage.id && x.status === 'pending')), from: stage.id }; }
    if (c.allToday.some((re) => re.test(norm))) { const today = toDateKey(new Date()); return { tasks: getTasks().filter((x) => x.status === 'pending' && x.dueDate && (x.dueDate === today || isOverdue(x))), from: 'today' }; }
    for (const re of c.allBut) {
      const m = re.exec(norm); if (!m) continue;
      const left = resolve(m.groups.y);
      return left.status === 'sure' && !left.missing?.length ? { tasks: getTasks().filter((x) => x.status === 'pending' && !left.tasks.some((y) => y.id === x.id)), from: 'all', exact: true } : null;
    }
    return c.all.test(norm) ? { tasks: getTasks(), from: 'all' } : null;
  }

  /**
   * The tasks a phrase stands for: a name, several names, "it", "both", "the second one", "everything in review".
   * status: sure (all of `tasks`), choose (one of `tasks`), maybe (ask), none.
   */
  function resolve(phrase, { want = null, verb = null } = {}) {
    const text = phrase.trim().replace(/^["'“”«»„]+|["'“”«»„]+$/gu, '').replace(c.both, '').trim();
    const norm = normalize(text).trim();
    const nth = position(norm);
    if (nth && ctx.shown.length) {
      const id = ctx.shown.at(nth < 0 ? -1 : nth - 1);
      const task = id && getTask(id);
      return task ? { status: 'sure', tasks: [task] } : { status: 'none', tasks: [] };
    }
    const listed = places(text, norm);
    if (listed) { const tasks = alive(listed); return tasks.length ? { status: 'sure', tasks, list: true, unsure: [], missing: [] } : { status: 'none', tasks: [], pronoun: true }; }
    if (c.plural.test(norm)) { const list = alive(ctx.shown); if (list.length) return { status: 'sure', tasks: list, ...(list.length > 3 && { bulk: 'all' }) }; }
    if (!text || A.isPronoun(text) || c.plural.test(norm)) { const last = getTask(ctx.lastTaskId); return last ? { status: 'sure', tasks: [last], last: true } : { status: 'none', tasks: [], pronoun: true }; }
    const bulk = several(norm);
    if (bulk) return { status: bulk.tasks.length ? 'sure' : 'none', tasks: bulk.tasks, bulk: bulk.from, exact: bulk.exact };
    if (nth) return { status: 'none', tasks: [], pronoun: true };
    const one = named(text, { want, verb });
    const done = (r) => (r.status === 'sure' && r.tasks.length > 1 ? { ...r, status: 'choose' } : r);
    if (one.status === 'sure' && one.full && one.tasks.length === 1) return one;
    // "the report, the tap and the milk"
    const tape = new Tape(text);
    const parts = pieces(tape, c.listCut).map((x) => x.text).filter(Boolean);
    if (parts.length > 1) {
      const each = parts.map((part) => (verb && !normalize(part).startsWith(normalize(verb)) ? firstSure(named(`${verb} ${part}`, { want, verb }), named(part, { want })) : named(part, { want, verb })));
      if (each.some((r) => r.status === 'sure' && r.tasks.length === 1)) {
        const tasks = []; const unsure = []; const missing = [];
        each.forEach((r, i) => { if (r.status === 'sure' && r.tasks.length === 1) { if (!tasks.includes(r.tasks[0])) tasks.push(r.tasks[0]); } else if (r.status === 'none') missing.push(parts[i]); else unsure.push(done(r)); });
        if (tasks.length + unsure.length > 1 || one.status !== 'sure') return { status: 'sure', tasks, list: true, unsure, missing };
      }
    }
    return done(one);
  }
  const firstSure = (a, b) => (a.status === 'sure' ? a : b.status === 'sure' ? b : a);

  /* ---------- What happened ---------- */

  const WANT = { done: 'pending', doing: 'pending', stage: null, todo: null, open: 'completed', drop: null, moved: null, past: 'pending' };

  /** Reads one step as news about a task: { kind, phrase, target } or null. */
  function report(text) {
    const norm = normalize(text);
    if (c.needs?.test(norm)) return null; // "… has to be done": something new
    const adding = A.isAdd(text) && !c.notAdd?.test(norm);
    let fallback = null;
    for (const { kind, soft, list } of c.kinds) {
      for (const re of list) {
        const m = re.exec(norm);
        if (!m) continue;
        const g = (name) => asTyped(text, m, name);
        let phrase = g('x') || g('y');
        const verb = m.groups.v || m.groups.g;
        if (verb) phrase = kind === 'past' && c.spaced === false ? `${verb}${phrase}` : `${g(m.groups.v ? 'v' : 'g')} ${phrase}`;
        if (!phrase) continue;
        // "is not done" must never be read as done.
        if (!['open', 'todo'].includes(kind) && c.neg.test(normalize(phrase)) && named(phrase).status !== 'sure') continue;
        let stage = null; let when = null;
        if (kind === 'stage') { stage = stageOf(m.groups.s); if (!stage) continue; }
        if (kind === 'moved') { when = A.readDate(m.groups.w); if (!when.date && !when.time) continue; }
        const what = kind === 'stage' && stage.id === DONE_STAGE ? 'done' : kind === 'stage' && stage.id === TODO_STAGE ? 'todo' : kind === 'past' ? 'done' : kind;
        const target = resolve(phrase, { want: WANT[kind], verb });
        const found = { type: 'report', kind: what, stage, when, phrase, soft, target, verb };
        if (['sure', 'choose'].includes(target.status) && (!adding || (['stage', 'done', 'open'].includes(kind) && !verb))) return found;
        if (adding || (kind === 'past' && soft === false && (A.hasDate(phrase) || (S.vTyped && !S.vTyped.test(g('v')))))) continue;
        if (!soft && !fallback) fallback = found;
        else if (soft && !fallback && target.status === 'maybe') fallback = found;
      }
    }
    return lone(norm) || fallback;
  }

  /** "I called", "I bought it": only the verb is known, so ask which task with that verb is meant. */
  function lone(norm) {
    const m = c.lone?.exec(norm);
    if (!m) return null;
    const said = new Set(forms(m.groups.v));
    const tasks = getTasks().filter((t) => t.status === 'pending' && forms(normalize(t.title).split(' ')[0]).some((w) => said.has(w)));
    if (!tasks.length && !m.groups.who) return null;
    const last = tasks.find((t) => t.id === ctx.lastTaskId);
    const target = last || tasks.length === 0 ? { status: last ? 'sure' : 'none', tasks: last ? [last] : [] } : { status: tasks.length > 1 ? 'choose' : 'maybe', tasks };
    return { type: 'report', kind: 'done', stage: null, when: null, phrase: m.groups.v, soft: false, target, verb: m.groups.v };
  }

  /** What one step of a message is about, without doing anything yet. */
  function classify(raw) {
    const text = raw.trim();
    const core = bare(text);
    if (!core) return { type: 'small' };
    const norm = normalize(core);
    if (c.board.test(norm)) return { type: 'board' };
    let m = c.newStage.exec(norm);
    if (m) return { type: 'newStage', name: asTyped(core, m, m.groups.u ? 'u' : 'u2') };
    const asked = /[?？؟]\s*$/u.test(text) && !c.polite.test(normalize(text));
    if (asked || c.question?.test(norm)) {
      // "How is the report going?", "is it done?"
      for (const re of c.how) { m = re.exec(norm); const target = m && !c.all.test(m.groups.x.trim()) && resolve(asTyped(core, m, 'x')); if (target && !target.bulk && (target.status === 'choose' || (target.status === 'sure' && target.tasks.length <= 5))) return { type: 'status', ids: target.tasks.slice(0, 5).map((x) => x.id) }; }
      return { type: 'query', ask: !asked };
    }
    for (const re of c.addTo) { m = re.exec(norm); const stage = m && stageOf(m.groups.s); if (stage && stage.id !== DONE_STAGE && resolve(asTyped(core, m, 'x')).status === 'none') return { type: 'create', strong: true, text: asTyped(core, m, 'x'), stage }; }
    const news = report(core);
    if (news && news.target.status === 'sure' && !news.soft) return news;
    const started = bare(text, { tail: false });
    const probe = A.probe(started);
    if (probe.query) return { type: 'query' };
    if (c.about?.test(norm)) return { type: 'create', strong: true, as: `remind me to ${started}` }; // "check if the report is done"
    // Just "done" or "in progress": about the task we were talking about.
    const alone = c.alone.test(norm) || c.alone.test(normalize(text).replace(/^[\s¡]+|[\s.!,]+$/gu, '')) ? DONE_STAGE : c.aliasStage.find(([id, re]) => id !== TODO_STAGE && re?.test(norm))?.[0] || (c.stageOnly.test(norm) ? stageOf(c.stageOnly.exec(norm).groups.s)?.id : null);
    if (alone && (alone === DONE_STAGE || getTask(ctx.lastTaskId))) return { type: 'report', kind: alone === DONE_STAGE ? 'done' : 'stage', stage: stageById(alone), phrase: '', soft: false, target: resolve('') };
    if (probe.action === 'rename' && stageOf(probe.payload?.title || '')) { // "change the report to in progress"
      const stage = stageOf(probe.payload.title);
      return { type: 'report', kind: stage.id === DONE_STAGE ? 'done' : 'stage', stage, phrase: probe.phrase, soft: false, target: resolve(probe.phrase) };
    }
    const command = probe.action ? { type: 'command', ...probe, target: resolve(probe.phrase, { want: probe.prefer }), text: started } : null;
    if (command && news?.soft && news.verb && ['sure', 'choose'].includes(command.target.status)) return command; // "supprime la réunion" is an order
    if (news && (['sure', 'choose'].includes(news.target.status) || !news.soft)) return news;
    for (const re of c.stageNew) {
      m = re.exec(norm);
      if (!m) continue;
      const target = resolve(asTyped(core, m, 'x')); const name = asTyped(core, m, 'u');
      if (target.status === 'sure' && !A.hasDate(name) && !stageOf(name)) return { type: 'noStage', name, target };
    }
    if (command) return command;
    const strong = A.isAdd(core) && !c.notAdd?.test(norm);
    if (news && !strong && !A.hasDate(core)) return news;
    if (!Object.keys(probe).length) return { type: 'small' };
    return A.isRequest(started) ? { type: 'create', strong } : { type: 'other' };
  }
  const clear = (x) => (x.type === 'report' && (x.target.status !== 'maybe' && x.target.status !== 'none' ? true : !x.soft)) || (x.type === 'command' && (x.count > 0 || x.target.status === 'sure' || x.target.bulk)) || ['create', 'query', 'status', 'board', 'newStage', 'noStage', 'small'].includes(x.type);
  /** The engine would take any task that shares a word; better to ask or to say it isn't there. */
  const vague = (x) => x.count > 0 && Boolean(x.phrase) && !x.target.pronoun && ['maybe', 'none'].includes(x.target.status);
  const settled = (x) => ['report', 'command'].includes(x.type) && x.target.status === 'sure';

  /* ---------- Several things in one message ---------- */

  const typed = (tape, from, to) => tape.original.slice(tape.map[from] ?? tape.original.length, to < tape.map.length ? tape.map[to] : tape.original.length).join('').trim();

  /** Cuts a text at every place the pattern matches. */
  function pieces(tape, re) {
    const out = []; let from = 0; let strong = true; let weak = false;
    for (const m of tape.text.matchAll(re)) {
      if (m.groups?.strong && /^\.\s/.test(m[0]) && ABBREVIATION.test(tape.text.slice(0, m.index))) continue;
      const to = m.index + (m.groups?.strong ? m[0].indexOf('?') + 1 : 0); // keep the question mark
      if (m.index > from) { out.push({ from, to, strong, weak, text: typed(tape, from, to) }); strong = false; weak = Boolean(m.groups?.weak !== undefined); }
      strong ||= Boolean(m.groups?.strong);
      from = m.index + m[0].length;
    }
    if (from < tape.text.length) out.push({ from, to: tape.text.length, strong, weak, text: typed(tape, from, tape.text.length) });
    return out.filter((x) => x.text);
  }

  /** "Everything is done except the milk" → "everything except the milk is done". */
  function exceptions(text) {
    const norm = normalize(text);
    const m = c.butTail?.exec(norm);
    if (!m) return text;
    const g = (name) => asTyped(text, m, name) || '';
    return `${g('a')} ${S.except.split('|')[0].replace(/\(.*/, '')} ${g('y')}${m.groups.b ? ` ${g('b')}` : ''}${m.groups.z ? `${/^[\s,.!?;]/.test(m.groups.z) ? '' : ' '}${m.groups.z}` : ''}`;
  }

  /** The steps of a message. A piece that means nothing alone stays with the one before it: "milk, eggs and bread". */
  function plan(message) {
    const text = exceptions(message);
    const tape = new Tape(text);
    let parts = pieces(tape, c.cut);
    if (parts.length > MAX_STEPS) { const rest = parts.slice(MAX_STEPS - 1); parts = [...parts.slice(0, MAX_STEPS - 1), { ...rest[0], to: rest.at(-1).to, text: typed(tape, rest[0].from, rest.at(-1).to) }]; }
    const steps = [];
    for (const part of parts) {
      const info = { ...classify(part.text), from: part.from, to: part.to, text: part.text };
      if (c.attached.test(part.text)) { // Arabic writes "and" as part of the next word
        const text = part.text.replace(c.attached, ''); const other = classify(text);
        if (clear(other) && (!clear(info) || (other.strong && !info.strong) || (settled(other) && !settled(info)))) Object.assign(info, { strong: false, soft: false }, other, { text, from: part.from + 1 });
      }
      const prev = steps.at(-1);
      if (prev?.type === 'report' && prev.soft && prev.target.status === 'maybe') prev.type = 'other'; // too weak a guess with more to come
      if (!prev || part.strong) { steps.push(info); continue; }
      // No comma or "and" here: only a new step when both halves make sense, unlike "the number I wrote down".
      if (part.weak) { if (settled(prev) && (settled(info) || (info.type === 'create' && info.strong))) steps.push(info); else steps[steps.length - 1] = { ...classify(typed(tape, prev.from, part.to)), from: prev.from, to: part.to, text: typed(tape, prev.from, part.to), stage: prev.stage }; continue; }
      const both = () => ({ ...classify(typed(tape, prev.from, part.to)), from: prev.from, to: part.to, text: typed(tape, prev.from, part.to) });
      const replace = (x) => { steps[steps.length - 1] = x; };
      // "Move everything in review and …": half of it isn't clear, so none of it is safe.
      if (prev.target?.bulk && info.type === 'other') { const x = both(); replace(settled(x) ? x : { type: 'other', from: prev.from, to: part.to, text: typed(tape, prev.from, part.to) }); continue; }
      const onlyStage = prev.type === 'create' && c.stageOnly.exec(normalize(bare(part.text)));
      const stage = onlyStage && stageOf(onlyStage.groups.s);
      if (stage && stage.id !== DONE_STAGE) { prev.stage = stage; prev.shown = prev.shown || prev.to; prev.to = part.to; continue; }
      // "Wash and iron shirts is done": the joining word is part of a task's name.
      if (['create', 'other', 'report'].includes(prev.type)) { const x = both(); if (settled(x) && x.target.exact) { replace(x); continue; } }
      if (clear(info) && !(info.type === 'create' && !info.strong && settled(prev))) {
        if (['other', 'small'].includes(prev.type)) { const x = both(); if (settled(x) && x.target.list && !x.target.missing.length) { replace(x); continue; } }
        steps.push(info);
        continue;
      }
      if (settled(prev)) {
        // "Move the report to Friday and the tap to Monday": the verb counts for both.
        const again = { ...classify(`${bare(prev.text).split(/\s+/)[0]} ${part.text}`), from: part.from, to: part.to, text: part.text };
        if (settled(again)) { steps.push({ ...again, rebuilt: `${bare(prev.text).split(/\s+/)[0]} ${part.text}` }); continue; }
        const norm = normalize(bare(part.text, { tail: false }));
        const no = c.negStart.exec(norm);
        if (prev.type === 'report' && (no || c.too.test(normalize(part.text)))) {
          const phrase = no ? asTyped(bare(part.text, { tail: false }), no, 'x') : bare(part.text).replace(c.too, '');
          const target = resolve(phrase);
          if (['sure', 'choose'].includes(target.status)) { steps.push({ ...info, type: 'report', kind: no ? 'open' : prev.kind, stage: prev.stage, when: prev.when, phrase, target, soft: false }); continue; }
        }
      }
      if (clear(info)) { steps.push(info); continue; }
      const x = both();
      if (['create', 'other', 'small'].includes(prev.type) || (x.type === prev.type && x.kind === prev.kind && x.action === prev.action && x.type !== 'query' && (x.type !== 'report' || settled(x)))) replace({ ...x, stage: x.stage || prev.stage });
      else steps.push(info);
    }
    // New tasks next to each other go to the engine together, as they were typed.
    return steps.reduce((out, x) => {
      const prev = out.at(-1);
      if (prev?.type === 'create' && x.type === 'create' && !prev.stage && !x.stage && !prev.as && !x.as) { prev.to = x.to; prev.text = typed(tape, prev.from, x.to); } else out.push(x);
      return out;
    }, []).filter((x, i, all) => x.type !== 'small' || all.length === 1).map((x) => (x.shown ? { ...x, text: typed(tape, x.from, x.shown) } : x));
  }

  /* ---------- Doing it ---------- */

  const actionFor = ({ kind, stage, when }) => {
    if (kind === 'done') return ['complete', {}];
    if (kind === 'open') return ['reopen', {}];
    if (kind === 'drop') return ['delete', {}];
    if (kind === 'moved') return ['move', { when }];
    const to = kind === 'todo' ? stageById(TODO_STAGE) : kind === 'doing' ? stageById('in_progress') : stage;
    return to ? ['stage', { stage: { id: to.id, name: to.name } }] : [null, {}];
  };

  const merge = (results) => reply(results.map((r) => r.message).filter(Boolean).join('\n'), { actionLog: results.flatMap((r) => r.actionLog), queries: results.flatMap((r) => r.queries) });

  function runner() {
    const results = []; const questions = []; const missing = []; const skipped = [];
    const add = (r) => {
      const after = A.getContext();
      if (after.lastTaskId) ctx.lastTaskId = after.lastTaskId;
      if (after.pending) { questions.push({ pending: after.pending, text: r.message }); A.setContext({ ...after, pending: null }); if (!r.actionLog.length) return; }
      results.push(r);
    };
    const ask = (pending, text) => questions.push({ pending, text });
    /** Runs one action on the tasks a phrase stands for, or asks. */
    function change(action, payload, target, phrase, { offer = null, said = '' } = {}) {
      if (!action) return;
      if (target.status === 'choose') { add(A.choose(target.tasks, action, payload)); return; }
      if (target.status === 'maybe') {
        const [task, ...others] = target.tasks;
        if (others.length) add(A.choose(target.tasks, action, payload)); else ask({ kind: 'confirm', ids: [task.id], action, payload }, t(action === 'complete' ? 'confirmDone' : 'confirm', { title: task.title }));
        return;
      }
      if (target.status === 'none') {
        if (target.pronoun) results.push(reply(t('whichTask'))); else if (target.bulk) results.push(reply(t('nothingToChange')));
        else if (offer && A.title(phrase)) ask({ kind: 'add', title: A.title(phrase), stage: offer.id }, t('addIt', { title: A.title(phrase) }));
        else if (said) skipped.push(said); else missing.push(phrase);
        return;
      }
      let { tasks } = target;
      if (tasks.length > 1 || target.bulk) {
        const needed = { complete: (x) => x.status === 'pending', reopen: (x) => x.status === 'completed', stage: (x) => x.stage !== payload.stage?.id && (target.bulk !== 'all' || x.status === 'pending') }[action];
        if (needed) tasks = tasks.filter(needed);
        if (!tasks.length) { results.push(reply(t('nothingToChange'))); return; }
        tasks = tasks.slice(0, MAX_TASKS);
        if (target.bulk && tasks.length > 1 && (target.bulk === 'all' || action === 'delete')) { ask({ kind: 'confirm', ids: tasks.map((x) => x.id), action, payload }, t(action === 'delete' ? 'deleteMany' : 'confirmMany', { n: tasks.length })); return; }
      }
      for (const task of tasks) add(A.act(action, task, payload));
      for (const r of target.unsure || []) change(action, payload, r, phrase);
      missing.push(...(target.missing || []));
    }

    function step(x) {
      A.setContext({ pending: null, lastTaskId: ctx.lastTaskId });
      switch (x.type) {
        case 'report': {
          const [action, payload] = actionFor(x);
          // Found again now: an earlier step may have added or changed it.
          const target = x.target.last || x.target.status === 'none' ? resolve(x.phrase, { verb: x.verb }) : x.target;
          return change(action, payload, target, x.phrase, { offer: ['doing', 'stage'].includes(x.kind) && !x.soft ? payload.stage : null, said: x.kind === 'done' && x.verb ? x.text : '' });
        }
        case 'command': {
          const pronoun = !x.phrase || A.isPronoun(x.phrase);
          if (x.target.bulk || vague(x) || (x.target.status === 'sure' && (x.target.tasks.length > 1 || !x.count || x.rebuilt))) return change(x.action, x.payload, pronoun ? resolve(x.phrase) : x.target, x.phrase);
          return add(A.processMessage(x.text));
        }
        case 'create': {
          const r = A.processMessage(x.as || (c.startJoin.test(normalize(x.text)) ? x.text.replace(/^\S+\s+/u, '') : x.text));
          if (!r.actionLog.length && !A.getContext().pending) { skipped.push(x.text); return undefined; }
          if (x.stage) for (const e of r.actionLog) if (e.type === 'ADDED') { setTaskStage(e.taskId, x.stage.id); e.detail = [e.detail, x.stage.name].filter(Boolean).join(' · '); }
          return add(r);
        }
        case 'query': return add(A.processMessage(x.ask ? `${x.text.replace(/[\s?.!]+$/u, '')}?` : x.text));
        case 'status': {
          const tasks = alive(x.ids);
          if (tasks.length === 1) ctx.lastTaskId = tasks[0].id;
          const lines = tasks.map((task) => t('statusIs', { title: task.title, stage: stageById(task.stage)?.name || '' }));
          return add(reply(lines.join('\n'), { queries: [{ filter: 'match', label: '', total: tasks.length, tasks }] }));
        }
        case 'board': {
          const all = getTasks();
          return add(reply(getStages().map((s) => `${s.name}: ${all.filter((k) => k.stage === s.id).length}`).join('\n')));
        }
        case 'newStage': return addNewStage(x.name);
        case 'noStage': return ask({ kind: 'stage', name: x.name, ids: x.target.tasks.map((k) => k.id) }, t('noStage', { name: x.name.charAt(0).toUpperCase() + x.name.slice(1) }));
        case 'small': return undefined;
        default: skipped.push(x.text); return undefined;
      }
    }
    function addNewStage(name, ids = []) {
      const clean = name.replace(/^["'“”«»„]+|["'“”«»„]+$/gu, '').trim();
      const stage = stageOf(clean) || addStage(clean.charAt(0).toUpperCase() + clean.slice(1));
      const tasks = alive(ids);
      if (tasks.length) for (const k of tasks) add(A.act('stage', k, { stage: { id: stage.id, name: stage.name } }));
      else results.push(reply(t('stageAdded', { name: stage.name })));
    }

    /** One reply for everything that was done, asked and left out. */
    function finish() {
      const notes = [...missing.map((title) => t('notFound', { title })), ...skipped.map((text) => t('skipped', { text }))];
      const [question, ...later] = questions;
      const log = results.flatMap((r) => r.actionLog);
      const silent = results.filter((r) => !r.actionLog.length);
      const changes = results.filter((r) => r.actionLog.length);
      const same = new Set(log.map((e) => e.taskId)).size === 1 && changes.length <= 3;
      const head = changes.length > 1 && !same ? [t('changedMany', { n: new Set(log.map((e) => e.taskId)).size })] : changes.map((r) => r.message);
      ctx.pending = question?.pending || null;
      ctx.queue = later.slice(0, 3);
      return reply([...head, ...notes, ...silent.map((r) => r.message), question?.text].filter(Boolean).join('\n\n'), { actionLog: log, queries: results.flatMap((r) => r.queries), note: changes.length === 1 ? changes[0].note : '', unclear: !log.length && !question && notes.length > 0 && !silent.length });
    }
    return { step, change, add, results, addNewStage, finish };
  }

  /** "Yes", "no", "the second one", "both" after a question. Returns null when the message is about something else. */
  function answer(text) {
    const { pending } = ctx;
    const said = bare(text) || text.trim();
    const yes = A.says.yes(said) || A.says.yes(text.trim()); const no = A.says.no(said) || A.says.no(text.trim());
    const run = runner();
    A.setContext({ pending: null, lastTaskId: ctx.lastTaskId });
    const own = ['confirm', 'add', 'stage'].includes(pending.kind);
    if (own) {
      if (no) return reply(t('okay'));
      if (!yes) return null;
      if (pending.kind === 'confirm') run.change(pending.action, pending.payload, { status: 'sure', tasks: alive(pending.ids) }, '');
      else if (pending.kind === 'stage') run.addNewStage(pending.name, pending.ids);
      else {
        const task = engine.createTask({ title: pending.title }, 'chat');
        if (stageById(pending.stage)) setTaskStage(task.id, pending.stage);
        ctx.lastTaskId = task.id;
        run.results.push(reply(t('added', { title: task.title }), { actionLog: [{ type: 'ADDED', taskId: task.id, title: task.title, detail: stageById(pending.stage)?.name || '' }] }));
      }
      return run.finish();
    }
    if (pending.kind === 'select') {
      const tasks = alive(pending.ids);
      const norm = normalize(said);
      const nth = position(norm);
      let chosen = null;
      if (c.plural.test(norm) || c.all.test(norm)) chosen = tasks;
      else if (nth) chosen = [tasks.at(nth < 0 ? -1 : nth - 1)].filter(Boolean);
      if (chosen?.length) { run.change(pending.action, pending.payload || {}, { status: 'sure', tasks: chosen }, ''); return run.finish(); }
    } else {
      // Waiting for a date, but the message reports on another task by name.
      const steps = plan(text);
      if (steps.some((x) => settled(x) && !x.target.last) || steps.length > 1) return null;
    }
    A.setContext({ pending, lastTaskId: ctx.lastTaskId });
    const r = A.answer(text);
    if (r) { const after = A.getContext(); ctx.pending = after.pending; if (after.lastTaskId) ctx.lastTaskId = after.lastTaskId; }
    return r;
  }

  /**
   * "No, 4pm", "make it Friday", "an hour later": a new time or day for the task we were just
   * talking about, not a new task. Without correcting words ("4pm") only right after that task.
   */
  function correction(text) {
    const last = getTask(ctx.lastTaskId);
    if (!last || last.status !== 'pending') return null;
    const tape = new Tape(text);
    // "What do I have tomorrow?" asks; it doesn't move anything.
    if (/[?？؟]\s*$/u.test(text) || c.question?.test(tape.text.replace(/[\s.!]+$/u, '').trim()) || A.probe(text).query) return null;
    const m = c.fix?.exec(tape.text);
    if (!m && !(Date.now() - ctx.at < FOLLOW_UP_MS)) return null;
    const rest = m ? tape.original.slice(m[0].length < tape.map.length ? tape.map[m[0].length] : tape.original.length).join('').trim() : text.trim();
    const when = rest && A.onlyWhen(rest, last);
    if (!when) return null;
    A.setContext({ pending: null, lastTaskId: last.id });
    // "Actually Friday", when it is on Friday already: say so, change nothing.
    if ((when.date || last.dueDate) === last.dueDate && (when.time || last.dueTime) === last.dueTime) return { message: t('alreadyWhen', { title: last.title, when: formatDueLabel(last) }), actionLog: [], queries: [], note: '' };
    return A.act('move', last, { when });
  }

  /** Returns the reply, or null when the engine should handle the message itself. */
  function process(message) {
    // "im", "ive", "dont": as people type on a phone.
    const text = code === 'en' ? message.replace(/\b(i)(m|ve)\b/gi, "$1'$2").replace(/\b(is|are|was|were|has|have|had|did|does|do|could|would|should)nt\b/gi, "$1n't") : message;
    if (ctx.pending) {
      const { queue } = ctx;
      const asked = ctx.pending;
      A.setContext({ pending: asked, lastTaskId: ctx.lastTaskId });
      const r = answer(text);
      if (r) {
        if (ctx.pending === asked) ctx.pending = null;
        if (!ctx.pending && queue.length) { const [next, ...rest] = queue; ctx.pending = next.pending; ctx.queue = rest; return { ...r, message: `${r.message}\n\n${next.text}` }; }
        return r;
      }
      ctx.pending = null; ctx.queue = [];
      A.setContext({ pending: null, lastTaskId: ctx.lastTaskId });
    }
    const fixed = correction(text);
    if (fixed) return fixed;
    const steps = plan(text);
    const [first] = steps;
    if (!first) return null;
    const ours = (x) => ['report', 'status', 'board', 'newStage', 'noStage'].includes(x.type) || Boolean(x.stage || x.as) || (x.type === 'query' && x.ask)
      || (x.type === 'command' && (x.target.bulk || vague(x) || (x.target.status === 'sure' && (x.target.tasks.length > 1 || !x.count))));
    if (steps.length === 1 && !ours(first)) return first.type === 'command' && first.count ? A.processMessage(first.text) : null;
    if (steps.length > 1 && !steps.some((x) => ours(x) || x.type === 'command' || (x.type === 'query' && steps.some((y) => y.type === 'create')))) return null;
    const run = runner();
    for (const x of steps) run.step(x);
    return run.finish();
  }

  return {
    isUndo(text) {
      const said = bare(text) || text.trim();
      if (ctx.pending && (A.says.no(said) || A.says.no(text.trim()))) return false;
      return A.says.undo(said) || A.says.undo(text.trim()) || normalize(said) === normalize(translate(replyLang, 'undo')); // the button's own word
    },
    process(text) {
      const r = process(text) || A.processMessage(text);
      const after = A.getContext();
      if (!ctx.pending && after.pending) ctx.pending = after.pending;
      if (after.lastTaskId) ctx.lastTaskId = after.lastTaskId;
      // What "the second one" and "both" refer to next.
      const listed = r.queries.flatMap((q) => (q.tasks || []).map((x) => x.id));
      const changed = [...new Set(r.actionLog.map((e) => e.taskId))];
      ctx.at = r.actionLog.length ? Date.now() : 0; // a time alone only follows a change, not a question
      if (listed.length) ctx.shown = listed.slice(0, 20); else if (changed.length > 1) ctx.shown = changed.slice(0, 20); else if (r.actionLog.some((e) => e.type === 'ADDED')) ctx.shown = [];
      return r;
    },
    getContext: () => ({ pending: ctx.pending, lastTaskId: ctx.lastTaskId, shown: ctx.shown, queue: ctx.queue, at: ctx.at }),
    setContext(saved) { ctx = { pending: saved?.pending || null, lastTaskId: saved?.lastTaskId || null, shown: Array.isArray(saved?.shown) ? saved.shown : [], queue: Array.isArray(saved?.queue) ? saved.queue : [], at: Number(saved?.at) || 0 }; A.setContext({ pending: ctx.pending, lastTaskId: ctx.lastTaskId }); },
  };
}
