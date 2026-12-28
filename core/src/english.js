/**
 * The built-in assistant for English: everyday phrasing understood with local rules
 * (no AI model, no network). Other languages use multilang.js.
 */
import {
  toDateKey, toTimeKey, addDays, isValidDateKey, isOverdue, formatTime, dayDiff, parseDateKey,
  startOfDay, pad2, combineDateTime, formatDueLabel,
} from './dates.js';
import { repeatPhrase, shortRepeat } from './recurrence.js';
import { TODO_STAGE, DONE_STAGE } from './tasks.js';
import { englishTalk, twinOf } from './sense.js';

export function createEnglish(T, { getSettings }) {
  const {
    getTasks, getTask, createTask, updateTask, deleteTask, completeTask, reopenTask, stopRepeating,
    queryTasks, describeOffset, getStages, setTaskStage, getCategories, cleanCategory,
  } = T;

  /* ---------- Vocabulary ---------- */

  const NUMBER_WORDS = {
    a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
    eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, 'a couple of': 2, 'a few': 3,
  };
  const NUM = '(\\d{1,3}|a couple of|a few|an?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty)';
  const toNumber = (w) => { const k = String(w).toLowerCase().trim(); return /^\d+$/.test(k) ? Number(k) : NUMBER_WORDS[k]; };
  const ORDINALS = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, '1st': 1, '2nd': 2, '3rd': 3, '4th': 4, '5th': 5, last: -1 };
  const WEEKDAY_INDEX = {
    sunday: 0, sun: 0, monday: 1, mon: 1, tuesday: 2, tues: 2, tue: 2, wednesday: 3, wed: 3,
    thursday: 4, thurs: 4, thur: 4, thu: 4, friday: 5, fri: 5, saturday: 6, sat: 6,
  };
  const MONTH_INDEX = {
    january: 0, jan: 0, february: 1, feb: 1, march: 2, mar: 2, april: 3, apr: 3, may: 4, june: 5, jun: 5,
    july: 6, jul: 6, august: 7, aug: 7, september: 8, sept: 8, sep: 8, october: 9, oct: 9, november: 10, nov: 10, december: 11, dec: 11,
  };
  const MONTH = '(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec)';
  const WD_FULL = '(sunday|monday|tuesday|wednesday|thursday|friday|saturday)';
  const WD_SHORT = '(sun|mon|tues|tue|wed|thurs|thur|thu|fri|sat)';
  const PART = '(morning|afternoon|evening|night)';
  const HOUR_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
  const HOUR_WORD = `(${Object.keys(HOUR_WORDS).join('|')})`;
  const MINUTE_WORDS = { 'oh five': 5, ten: 10, fifteen: 15, twenty: 20, 'twenty five': 25, thirty: 30, 'thirty five': 35, forty: 40, 'forty five': 45, fifty: 50, 'fifty five': 55 };
  const MINUTE_WORD = '(oh[\\s-]five|twenty[\\s-]five|thirty[\\s-]five|forty[\\s-]five|fifty[\\s-]five|ten|fifteen|twenty|thirty|forty|fifty)';
  const PREP = '(?:\\b(?:due|on|by|for|until|till|before|from|starting)\\s+)?';
  const PART_TIMES = { morning: '09:00', afternoon: '15:00', evening: '18:00', night: '20:00' };

  /* ---------- Repeats & alarms ("every Monday", "with an alarm") ---------- */

  const WD_ANY = '(?:sun|mon|tues?|wed|thu(?:rs?)?|fri|sat)(?:day|nesday|urday|sday)?s?';
  const wdIndex = (w) => WEEKDAY_INDEX[w.toLowerCase().replace(/s$/, '')] ?? WEEKDAY_INDEX[w.toLowerCase()];
  const UNIT = { day: 'day', days: 'day', week: 'week', weeks: 'week', month: 'month', months: 'month', year: 'year', years: 'year' };

  /** The next date (from today) that is day `n` of a month. */
  function nextMonthDay(n, now) {
    for (let i = 0; i < 13; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() + i, n);
      if (d.getDate() === n && toDateKey(d) >= toDateKey(now)) return toDateKey(d);
    }
    return null;
  }

  /** The next "first Monday" / "last Friday" of a month, from today. */
  function nextNthWeekday(nth, wd, now) {
    for (let i = 0; i < 14; i++) {
      const y = now.getFullYear(); const m = now.getMonth() + i;
      let d;
      if (nth === -1) { const last = new Date(y, m + 1, 0); d = addDays(last, -((last.getDay() - wd + 7) % 7)); }
      else { const first = new Date(y, m, 1); d = new Date(y, m, 1 + ((wd - first.getDay() + 7) % 7) + (nth - 1) * 7); if (d.getMonth() !== new Date(y, m, 1).getMonth()) continue; }
      if (toDateKey(d) >= toDateKey(now)) return toDateKey(d);
    }
    return null;
  }

  /**
   * Pulls repeat and alarm phrases out of a request.
   * Returns { text, repeat, dueDate, alarm, alertRepeat } (undefined when not mentioned).
   */
  function extractRepeat(input, now = new Date()) {
    let text = ` ${input} `;
    let repeat; let dueDate; let alarm; let alertRepeat;
    const take = (re, fn) => { const m = text.match(re); if (!m || fn(m) === false) return false; text = text.replace(re, ' '); return true; };

    take(/[,\s]+(?:and\s+)?(?:keep\s+(?:on\s+)?(?:reminding|nagging|alerting|buzzing)\s+me|remind\s+me\s+again|alert\s+me\s+again|repeat\s+the\s+(?:alert|reminder|alarm))\s+every\s+(\d{1,3}|a|an|one|two|five|ten|fifteen|thirty)?\s*(min(?:ute)?s?|hours?)\b(?:\s+until\s+(?:i(?:'m|\s+am)\s+done|i\s+(?:do|respond)\s+it|done))?/i, (m) => {
      const n = toNumber(m[1] || '1') || 1;
      alertRepeat = /^h/i.test(m[2]) ? n * 60 : n;
    });
    take(/[,\s]+(?:with\s+(?:an?\s+|the\s+)?alarm(?:\s+sound)?|and\s+(?:set\s+|ring\s+)?(?:an?\s+)?alarm|(?:and\s+)?ring\s+(?:an?\s+)?alarm|alarm\s+on|(?:as|like)\s+an\s+alarm)\b/i, () => { alarm = true; });

    const every = '(?:every|each)';
    const done = () => text.replace(/\s+/g, ' ').trim();
    // Specific days of the month / of the week first, then the plain units.
    if (take(new RegExp(`[,\\s]+(?:on\\s+)?(?:the\\s+)?(first|second|third|fourth|last|1st|2nd|3rd|4th)\\s+(${WD_ANY})\\s+(?:of\\s+)?(?:every|each|the)\\s+month\\b|[,\\s]+${every}\\s+(first|second|third|fourth|last|1st|2nd|3rd|4th)\\s+(${WD_ANY})(?:\\s+of\\s+(?:the|every|each)\\s+month)?\\b`, 'i'), (m) => {
      const nth = ORDINALS[(m[1] || m[3]).toLowerCase()];
      const wd = wdIndex(m[2] || m[4]);
      dueDate = nextNthWeekday(nth, wd, now);
      repeat = { freq: 'month', monthBy: nth === -1 ? 'lastWeekday' : 'weekday' };
    })) return { text: done(), repeat, dueDate, alarm, alertRepeat };
    if (take(new RegExp(`[,\\s]+(?:on\\s+)?(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)\\s+(?:of\\s+)?(?:every|each|the)\\s+month\\b|[,\\s]+${every}\\s+month\\s+on\\s+the\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b|[,\\s]+${every}\\s+(\\d{1,2})(?:st|nd|rd|th)\\b`, 'i'), (m) => {
      const n = Number(m[1] || m[2] || m[3]);
      if (n >= 1 && n <= 31) { dueDate = nextMonthDay(n, now); repeat = { freq: 'month', monthBy: 'date' }; }
    }) && repeat) return { text: done(), repeat, dueDate, alarm, alertRepeat };
    // Several days named together repeat every week: "mon wed fri", "on Monday, Wednesday and Friday".
    take(new RegExp(`[,\\s]+(?:(?:${every}|on)\\s+)?(${WD_ANY}(?:(?:\\s*(?:,|&|/|\\band\\b)\\s*|\\s+)(?:on\\s+)?${WD_ANY})+)\\b(?!\\s+(?:of|after)\\b)`, 'i'), (m) => {
      const days = [...new Set(m[1].split(/\s*(?:,|&|\/|\band\b|\s)\s*/i).map((w) => w.replace(/^on\s+/i, '')).filter(Boolean).map(wdIndex))].filter((n) => n !== undefined);
      if (days.length < 2) return false;
      repeat = { freq: 'week', days };
      return true;
    });
    if (repeat) return { text: done(), repeat, dueDate, alarm, alertRepeat };
    take(new RegExp(`[,\\s]+(?:${every}|on)\\s+(${WD_ANY}(?:\\s*(?:,|&|and|or)\\s*(?:on\\s+)?${WD_ANY})*)\\b(?!\\s+(?:of|after)\\b)`, 'i'), (m) => {
      // "on Monday" is a date; "on Mondays" and "every Monday" repeat.
      if (!/^,?\s*(?:every|each)/i.test(m[0].trim()) && !/s$/i.test(m[1].split(/\s*(?:,|&|\band\b|\bor\b)\s*/i)[0])) return false;
      const days = [...new Set(m[1].split(/\s*(?:,|&|\band\b|\bor\b)\s*/i).map((w) => w.replace(/^on\s+/i, '')).filter(Boolean).map(wdIndex))].filter((n) => n !== undefined);
      if (days.length) repeat = { freq: 'week', days };
    });
    if (repeat) return { text: done(), repeat, dueDate, alarm, alertRepeat };
    const rules = [
      [/[,\s]+(?:every|each)\s+week\s*days?\b|[,\s]+on\s+weekdays\b|[,\s]+(?:every|each)\s+work\s*day\b|[,\s]+(?:on\s+)?weekdays\b/i, () => ({ freq: 'week', days: [1, 2, 3, 4, 5] })],
      [/[,\s]+(?:every|each)\s+weekend\b|[,\s]+on\s+weekends\b/i, () => ({ freq: 'week', days: [0, 6] })],
      // Hours stay inside a day: "every 48 hours" is every 2 days.
      [/[,\s]+(?:every|each)\s+other\s+hour\b/i, () => ({ freq: 'hour', every: 2 })],
      [/[,\s]+(?:every|each)\s+(\d{1,2}|two|three|four|five|six|seven|eight|nine|ten|twelve)\s+(?:hours|hrs)\b/i, (m) => { const n = toNumber(m[1]); return n < 24 ? { freq: 'hour', every: n } : { freq: 'day', every: Math.round(n / 24) }; }],
      [/[,\s]+(?:(?:every|each)\s+hour|hourly|once\s+an\s+hour)\b/i, () => ({ freq: 'hour' })],
      [/[,\s]+(?:every|each)\s+other\s+(day|week|month|year)\b/i, (m) => ({ freq: UNIT[m[1].toLowerCase()], every: 2 })],
      [/[,\s]+(?:every|each)\s+(\d{1,2}|two|three|four|five|six|seven|eight|nine|ten|twelve)\s+(days|weeks|months|years)\b/i, (m) => ({ freq: UNIT[m[2].toLowerCase()], every: toNumber(m[1]) })],
      [/[,\s]+(?:fortnightly|bi-?weekly)\b/i, () => ({ freq: 'week', every: 2 })],
      [/[,\s]+(?:every\s*day|each\s+day|daily|every\s+single\s+day|once\s+a\s+day)\b/i, () => ({ freq: 'day' })],
      [/[,\s]+(?:every|each)\s+week\b|[,\s]+(?:weekly|once\s+a\s+week)\b/i, () => ({ freq: 'week' })],
      [/[,\s]+(?:every|each)\s+month\b|[,\s]+(?:monthly|once\s+a\s+month)\b/i, () => ({ freq: 'month', monthBy: 'date' })],
      [/[,\s]+(?:every|each)\s+year\b|[,\s]+(?:yearly|annually|once\s+a\s+year)\b/i, () => ({ freq: 'year' })],
    ];
    for (const [re, make] of rules) {
      if (take(re, (m) => { repeat = make(m); })) break;
    }
    return { text: done(), repeat, dueDate, alarm, alertRepeat };
  }

  /* ---------- Dates & times ---------- */

  function tidy(s) {
    let t = String(s).replace(/\s+/g, ' ').replace(/\s+([,.!?;:])/g, '$1').trim();
    let prev;
    do {
      prev = t;
      t = t.replace(/[\s,;:.!?-]+$/, '').replace(/^[\s,;:-]+/, '')
        .replace(/\s*\b(?:on|by|at|for|due|in|before|until|till|from|this|next|the|and|of|around|starting)$/i, '').trim();
    } while (t !== prev);
    return t;
  }

  /**
   * Finds date/time expressions, removes them from the text and returns
   * { date, time, text, found, ambiguous, dateFromTime }. Uses the local clock only.
   */
  function extractWhen(input, now = new Date()) {
    let text = ` ${input} `;
    const r = { date: null, time: null, part: null, ambiguous: null, found: false, dateFromTime: false, rawHour: false };
    const today = startOfDay(now);
    const take = (re, fn) => {
      const m = re.exec(text);
      if (!m || fn(m) === false) return false;
      text = `${text.slice(0, m.index)} ${text.slice(m.index + m[0].length)}`;
      r.found = true;
      return true;
    };
    const setDay = (d) => { r.date = toDateKey(d); };
    const monthDay = (monthName, dayStr, yearStr) => {
      const month = MONTH_INDEX[monthName.toLowerCase()];
      const day = Number(dayStr);
      let year = yearStr ? Number(yearStr) : now.getFullYear();
      let d = new Date(year, month, day);
      if (d.getMonth() !== month || d.getDate() !== day) return false;
      if (!yearStr && d < today) { year += 1; d = new Date(year, month, day); }
      setDay(d);
      return true;
    };
    const weekday = (name, qualifier, part) => {
      const idx = WEEKDAY_INDEX[name.toLowerCase()];
      let diff = (idx - now.getDay() + 7) % 7;
      if (diff === 0 && !/^this$/i.test(qualifier || '')) diff = 7;
      setDay(addDays(now, diff));
      if (part) r.part = part.toLowerCase();
    };

    // Amounts of time from now
    take(new RegExp(`\\bin\\s+${NUM}\\s+(minutes?|mins?|hours?|hrs?)\\b`, 'i'), (m) => {
      const n = toNumber(m[1]);
      if (!n) return false;
      const d = new Date(now.getTime() + n * (/^h/i.test(m[2]) ? 3_600_000 : 60_000));
      r.date = toDateKey(d); r.time = toTimeKey(d);
      return true;
    });
    take(/\bin\s+half\s+an\s+hour\b/i, () => {
      const d = new Date(now.getTime() + 1_800_000);
      r.date = toDateKey(d); r.time = toTimeKey(d);
    });
    if (!r.date) {
      take(new RegExp(`\\bin\\s+${NUM}\\s+(days?|weeks?|months?)\\b`, 'i'), (m) => {
        const n = toNumber(m[1]);
        if (!n) return false;
        if (/^d/i.test(m[2])) setDay(addDays(now, n));
        else if (/^w/i.test(m[2])) setDay(addDays(now, 7 * n));
        else {
          const first = new Date(now.getFullYear(), now.getMonth() + n, 1);
          const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
          setDay(new Date(first.getFullYear(), first.getMonth(), Math.min(now.getDate(), last)));
        }
        return true;
      });
    }

    // Named days
    if (!r.date) take(/\b(?:on\s+|by\s+|for\s+)?(?:the\s+)?day\s+after\s+tomorrow\b/i, () => setDay(addDays(now, 2)));
    if (!r.date) {
      take(new RegExp(`${PREP}\\btomorrow(?:\\s+${PART})?\\b`, 'i'), (m) => {
        setDay(addDays(now, 1));
        if (m[1]) r.part = m[1].toLowerCase();
      });
    }
    if (!r.date) take(/\b(?:by\s+|for\s+|on\s+)?tonight\b/i, () => { setDay(now); r.part = 'night'; });
    if (!r.date) take(new RegExp(`${PREP}\\btoday\\b`, 'i'), () => setDay(now));
    take(new RegExp(`\\b(?:this|later\\s+this|in\\s+the)\\s+${PART}\\b`, 'i'), (m) => {
      r.part = m[1].toLowerCase();
      if (!r.date && /^\s*(?:this|later)/i.test(m[0])) setDay(now);
    });
    if (!r.date) take(/\b(?:by\s+|before\s+|until\s+|at\s+)?(?:the\s+)?end\s+of\s+(?:the\s+|this\s+)?month\b/i, () => setDay(new Date(now.getFullYear(), now.getMonth() + 1, 0)));
    if (!r.date) take(/\b(?:by\s+|before\s+|until\s+|at\s+)?(?:the\s+)?end\s+of\s+(?:the\s+|this\s+)?week\b/i, () => setDay(addDays(now, (5 - now.getDay() + 7) % 7)));
    if (!r.date) {
      take(/\b(?:on\s+|by\s+|over\s+|for\s+)?(?:this\s+|the\s+)?weekend\b/i, () => {
        const d = now.getDay();
        setDay(d === 6 || d === 0 ? now : addDays(now, 6 - d));
      });
    }
    if (!r.date) take(/\b(?:by\s+|for\s+|on\s+|sometime\s+)?next\s+week\b/i, () => setDay(addDays(now, ((1 - now.getDay() + 7) % 7) || 7)));
    if (!r.date) take(/\b(?:by\s+|for\s+|on\s+|sometime\s+)?next\s+month\b/i, () => setDay(new Date(now.getFullYear(), now.getMonth() + 1, 1)));

    // Calendar dates
    if (!r.date) {
      take(/\b(?:on\s+|by\s+|due\s+|for\s+)?(\d{4})-(\d{2})-(\d{2})\b/, (m) => {
        const key = `${m[1]}-${m[2]}-${m[3]}`;
        if (!isValidDateKey(key)) return false;
        r.date = key;
        return true;
      });
    }
    if (!r.date) take(new RegExp(`${PREP}(?:the\\s+)?\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}\\b\\.?(?:,?\\s+(\\d{4}))?`, 'i'), (m) => monthDay(m[2], m[1], m[3]));
    if (!r.date) take(new RegExp(`${PREP}\\b${MONTH}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:,?\\s+(\\d{4}))?`, 'i'), (m) => monthDay(m[1], m[2], m[3]));
    if (!r.date) {
      take(/\b(?:on\s+|by\s+|due\s+|for\s+)?(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/, (m) => {
        const a = Number(m[1]); const b = Number(m[2]);
        const year = m[3] ? Number(m[3].length === 2 ? `20${m[3]}` : m[3]) : null;
        let day; let month;
        if (a > 12 && b <= 12) { day = a; month = b; } else if (b > 12 && a <= 12) { day = b; month = a; } else if (a === b) { day = a; month = b; } else { r.ambiguous = { a, b }; return true; }
        const y = year ?? now.getFullYear();
        let d = new Date(y, month - 1, day);
        if (d.getMonth() !== month - 1) return false;
        if (!year && d < today) d = new Date(y + 1, month - 1, day);
        setDay(d);
        return true;
      });
    }
    if (!r.date) {
      take(new RegExp(`${PREP}\\bthe\\s+(\\d{1,2})(?:st|nd|rd|th)\\b`, 'i'), (m) => {
        const day = Number(m[1]);
        for (let i = 0; i < 3; i++) {
          const d = new Date(now.getFullYear(), now.getMonth() + i, day);
          if (d.getDate() === day && d >= today) { setDay(d); return true; }
        }
        return false;
      });
    }

    // Weekdays ("Friday", "this Friday", "next Friday", "on fri")
    if (!r.date) take(new RegExp(`${PREP}(?:(this|next|coming|this\\s+coming)\\s+)?\\b${WD_FULL}\\b(?:\\s+${PART})?`, 'i'), (m) => weekday(m[2], m[1], m[3]));
    if (!r.date) take(new RegExp(`\\b(?:on|by|due|next|this|until|before)\\s+${WD_SHORT}\\b\\.?(?:\\s+${PART})?`, 'i'), (m) => weekday(m[1], null, m[2]));

    // Times
    const setTime = (hour, min, meridiem) => {
      let h = hour;
      if (h > 23 || min > 59) return false;
      if (meridiem) {
        if (h < 1 || h > 12) return false;
        const pm = /^p/i.test(meridiem);
        if (h === 12) h = pm ? 12 : 0; else if (pm) h += 12;
      } else {
        r.rawHour = true;
      }
      r.time = `${pad2(h)}:${pad2(min)}`;
      return true;
    };
    // A time in words, the way speech comes out as text: "at ten", "at five thirty", "at half past nine", "at three pm".
    if (!r.time) take(new RegExp(`\\b(?:at|by|around|before)\\s+(half|(?:a\\s+)?quarter)\\s+(past|to)\\s+${HOUR_WORD}\\b(?:\\s*(a\\.?m\\.?|p\\.?m\\.?)(?=[\\s,.!?;]|$))?`, 'i'), (m) => {
      const half = /^half$/i.test(m[1]); const to = /^to$/i.test(m[2]);
      if (half && to) return false;
      const hour = HOUR_WORDS[m[3].toLowerCase()];
      return setTime(to ? (hour + 10) % 12 + 1 : hour, half ? 30 : to ? 45 : 15, m[4]);
    });
    const spoken = (m) => setTime(HOUR_WORDS[m[1].toLowerCase()], m[2] ? MINUTE_WORDS[m[2].toLowerCase().replace(/[\s-]+/g, ' ')] : 0, /^[ap]/i.test(m[3] || '') ? m[3] : null);
    if (!r.time) take(new RegExp(`\\b(?:at|by|around|before)\\s+${HOUR_WORD}(?:[\\s-]+${MINUTE_WORD})?\\s*(a\\.?m\\.?|p\\.?m\\.?|o['’]?clock)(?=[\\s,.!?;]|$)`, 'i'), spoken);
    // Without "pm" or "o'clock", only where a time can end: "at one more shop" is no time.
    if (!r.time) take(new RegExp(`\\b(?:at|around)\\s+${HOUR_WORD}(?:[\\s-]+${MINUTE_WORD})?(?=\\s*(?:$|[,.!?;]|(?:tonight|today|tomorrow|on|this|next|every|each|sharp|in\\s+the|at\\s+night|and|then|with|for)\\b))`, 'i'), spoken);
    if (!r.time) take(/(?:\b(?:at|by|around|from|before)\s+|@\s*|\b)(\d{1,2})[:.](\d{2})\s*(a\.?m\.?|p\.?m\.?)?(?=[\s,.!?;]|$)/i, (m) => setTime(Number(m[1]), Number(m[2]), m[3]));
    if (!r.time) take(/(?:\b(?:at|by|around|from|before)\s+|@\s*|\b)(\d{1,2})\s*(a\.?m\.?|p\.?m\.?)(?=[\s,.!?;]|$)/i, (m) => setTime(Number(m[1]), 0, m[2]));
    if (!r.time) take(/\b(?:at|@|around)\s+(\d{1,2})\b(?!\s*(?:st|nd|rd|th|%|\/|:|minutes?|mins?|hours?|hrs?|days?|weeks?|months?|years?|people|pages?|items?|percent))/i, (m) => setTime(Number(m[1]), 0, null));
    if (!r.time) take(/\b(?:at\s+|by\s+|around\s+)?(?:noon|midday)\b/i, () => { r.time = '12:00'; });
    if (!r.time) take(/\b(?:at\s+|by\s+|before\s+)?midnight\b/i, () => { r.time = '23:59'; });
    take(new RegExp(`\\bin\\s+the\\s+${PART}\\b`, 'i'), (m) => { r.part = m[1].toLowerCase(); });

    // An hour without am/pm: "at 7 tonight" = 19:00, "at 3" = 15:00, "at 10" = 10:00
    if (r.time && r.rawHour) {
      let [h, min] = r.time.split(':').map(Number);
      if (h >= 1 && h < 12) {
        if (r.part && r.part !== 'morning') h += 12;
        else if (!r.part && h <= 6) h += 12;
      }
      r.time = `${pad2(h)}:${pad2(min)}`;
    }
    if (!r.time && r.part) r.time = PART_TIMES[r.part];
    if (r.time && !r.date) {
      // A bare time means today, or tomorrow if that time has already passed.
      r.dateFromTime = true;
      const candidate = combineDateTime(toDateKey(now), r.time);
      r.date = toDateKey(candidate < now ? addDays(now, 1) : now);
    }
    if (!r.date && /\bafter\s+(?:university|uni|school|class|classes|college|work|lunch|dinner|the\s+gym|practice|lectures?)\b/i.test(text)) {
      r.date = toDateKey(now);
    }
    r.text = tidy(text);
    return r;
  }

  /* ---------- Reminder offsets ---------- */

  const OFFSET_AMOUNT = `(the\\s+day|the\\s+night|${NUM}\\s+(?:minutes?|mins?|hours?|hrs?|days?|weeks?))`;
  const OFFSET_RE = new RegExp(`[,\\s]*(?:and\\s+)?(?:(?:please\\s+)?remind\\s+me\\s+|with\\s+a\\s+reminder\\s+|(?:set\\s+)?(?:a\\s+|the\\s+)?reminder\\s+)?${OFFSET_AMOUNT}\\s+(?:before(?:hand)?|early|earlier|ahead(?:\\s+of\\s+time)?)\\b`, 'i');

  /** "30 minutes" → 30, "an hour" → 60, "the day" → 1440. */
  function offsetMinutes(amount) {
    const a = amount.toLowerCase().trim();
    if (/^the\s+(?:day|night)$/.test(a)) return 1440;
    const m = a.match(new RegExp(`^${NUM}\\s+(minutes?|mins?|hours?|hrs?|days?|weeks?)$`, 'i'));
    if (!m) return null;
    const n = toNumber(m[1]);
    if (!n) return null;
    const unit = m[2].toLowerCase();
    const total = n * (unit.startsWith('w') ? 10080 : unit.startsWith('d') ? 1440 : unit.startsWith('h') ? 60 : 1);
    return total <= 43200 ? total : null;
  }

  function extractOffset(s) {
    const m = OFFSET_RE.exec(s);
    if (!m) return { text: s, offset: undefined };
    const offset = offsetMinutes(m[1]);
    if (offset === null) return { text: s, offset: undefined };
    return { text: `${s.slice(0, m.index)} ${s.slice(m.index + m[0].length)}`, offset };
  }

  function reminderMoment(task) {
    if (!task.reminderAt) return '';
    const d = new Date(task.reminderAt);
    return whenPhrase({ dueDate: toDateKey(d), dueTime: toTimeKey(d) }, 'on');
  }

  /* ---------- Titles, flags, splitting ---------- */

  const LEADING = [
    /^(?:and|also|then|so|oh|ok|okay|hey|hi|please|plus|but|um|uh)\b[\s,]*/i,
    /^(?:can|could|would|will)\s+you\s+(?:please\s+)?/i,
    /^(?:remind\s+me\s+(?:to|that|about|of)?|remember\s+(?:to|that)?|don'?t\s+(?:let\s+me\s+)?forget\s+(?:to|about|that)?|make\s+sure\s+(?:i|to)?)\s*/i,
    /^(?:add|create|make|put|set\s+up|set)\s+(?:a\s+|an\s+)?(?:new\s+)?(?:task|todo|to-do|reminder|item|note)\b\s*(?:to|for|about|that|:)?\s*/i,
    /^add\s+/i,
    /^(?:new\s+)?(?:task|todo|to-do)\s*:\s*/i,
    /^i\s+(?:really\s+|still\s+|also\s+)?(?:need|have|want|got|ought|plan|hope)\s+to\s+/i,
    /^i(?:'m|\s+am)\s+(?:going|supposed|meant)\s+to\s+/i,
    /^i(?:'?m|\s+am)\s+gonna\s+/i,
    /^(?:i'?ve|i\s+have)\s+got\s+to\s+/i,
    /^i(?:'ll|\s+will|\s+must|\s+should|\s+gotta|\s+gonna)\s+/i,
    /^(?:need|have|want|got|ought)\s+to\s+/i,
    /^(?:gotta|gonna|must|should)\s+/i,
    /^(?:i\s+have|i'?ve\s+got|i\s+got|there'?s|there\s+is|i'?ve)\s+(?:a\s+|an\s+|my\s+|the\s+|some\s+)?/i,
    /^(?:a|an|the)\s+/i,
    /^to\s+/i,
  ];

  function makeTitle(s) {
    let t = String(s).trim();
    const quoted = /^(["']+)([^"]*)\1$/.exec(t);
    if (quoted) t = quoted[2]; else if ((t.match(/"/g) || []).length % 2) t = t.replace(/^"|"$/g, '');
    let changed = true;
    while (changed) {
      changed = false;
      for (const re of LEADING) {
        const next = t.replace(re, '').trim();
        if (next !== t) { t = next; changed = true; break; }
      }
    }
    t = t.replace(/(?:[\s,]+(?:please|for me|thanks|thank you|ok|okay))+$/i, '');
    t = tidy(t).replace(/\bi\b/g, 'I');
    if (!t) return '';
    return (t.charAt(0).toUpperCase() + t.slice(1)).slice(0, 200);
  }

  function extractFlags(s) {
    let text = s;
    let priority;
    let reminderEnabled;
    const low = /[,\s]*(?:(?:it'?s|it\s+is)\s+)?(?:low[-\s]priority|not\s+(?:urgent|important)|no\s+rush|whenever|someday|if\s+i\s+(?:have|get)\s+(?:the\s+)?time)\b/i;
    const high = /[,\s]*(?:(?:it'?s|it\s+is|this\s+is)\s+)?(?:very\s+|really\s+|super\s+)?(?:urgent|asap|a\.s\.a\.p\.?|high[-\s]priority|top\s+priority|critical)\b!*/i;
    const important = /[,\s]*(?:(?:it'?s|it\s+is|this\s+is|that'?s)\s+(?:very\s+|really\s+|super\s+)?important|(?:very|really|super)\s+important\s*$)!*/i;
    if (low.test(text)) { priority = 'low'; text = text.replace(low, ' '); } else if (high.test(text)) { priority = 'high'; text = text.replace(high, ' '); } else if (important.test(text)) { priority = 'high'; text = text.replace(important, ' '); }
    const noReminder = /[,\s]*(?:(?:but\s+)?(?:with\s+)?(?:no|without(?:\s+a)?)\s+reminders?|(?:but\s+)?(?:don'?t|do\s+not)\s+remind\s+me)\b/i;
    if (noReminder.test(text)) { reminderEnabled = false; text = text.replace(noReminder, ' '); }
    // Category: "#work", "… in the Uni category", "… category: home"
    let category;
    const tag = /(^|\s)#([\p{L}\p{N}][\p{L}\p{N}_-]{0,29})/u;
    const named = /[,\s]*\b(?:in|under|for|to|into)\s+(?:the\s+|my\s+)?([\p{L}\p{N}][\p{L}\p{N}' -]{0,28}?)\s+category\b/iu;
    const trailing = /[,\s]*\b(?:category|label)\s*[:\s]\s*([\p{L}\p{N}][\p{L}\p{N}' -]{0,28})$/iu;
    let m;
    if ((m = text.match(tag))) { category = m[2]; text = text.replace(tag, '$1'); }
    else if ((m = text.match(named))) { category = m[1]; text = text.replace(named, ' '); }
    else if ((m = text.match(trailing))) { category = m[1]; text = text.replace(trailing, ' '); }
    text = text.replace(/(?:^|\s)#[\p{L}\p{N}_-]+/gu, ' ');
    return { text, priority, reminderEnabled, category: category ? cleanCategory(category) : undefined };
  }

  const STARTERS = "(?:i\\b|i'|need|want|have\\s+to|got\\s+to|gotta|must|should|remind|also|then|don'?t|remember|call|text|email|buy|get|pick|study|submit|finish|pay|book|go|send|clean|read|write|meet|make|take|prepare|review|practi[cs]e|visit|attend|cook|fix|return|check|plan|start|complete|do|wash|water|feed|order|print|renew|schedule|ring|phone|message)";

  /** "Do X tomorrow, need to Y, and want to Z" → three requests. Lists like "milk, eggs and bread" stay together. */
  function splitRequests(text) {
    const splitter = new RegExp(`\\s*,\\s*(?:and\\s+|then\\s+|also\\s+|plus\\s+)?(?=${STARTERS}\\b)|\\s+(?:and|then|plus)\\s+(?:also\\s+|then\\s+)?(?=(?:i\\b|i'|need|want|have\\s+to|got\\s+to|gotta|must|remind|also|don'?t|remember)\\b)`, 'i');
    return text.split(/\s*[;\n]+\s*/).flatMap((p) => p.split(splitter)).map((s) => s.trim()).filter(Boolean);
  }

  /* ---------- Matching existing tasks ---------- */

  const STOP = new Set("my the a an to task tasks reminder reminders todo todos to-do item items that this one for of about on in with please as is it its it's thing deadline due date time priority and me i list".split(' '));

  function stem(word) {
    const w = word.toLowerCase();
    if (w.length <= 4) return w;
    if (w.endsWith('ies')) return `${w.slice(0, -3)}y`;
    if (/(?:sses|ches|shes|xes)$/.test(w)) return w.slice(0, -2);
    if (w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
    return w;
  }
  const wordsOf = (s) => (String(s).toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter((w) => !STOP.has(w)).map(stem);
  const similar = (a, b) => a === b || (Math.min(a.length, b.length) >= 4 && (a.startsWith(b) || b.startsWith(a)));

  function findTasks(phrase, prefer = null, pool = getTasks()) {
    const query = wordsOf(phrase);
    if (!query.length) return [];
    const scored = pool.map((t) => {
      const words = wordsOf(`${t.title} ${(t.tags || []).join(' ')}`);
      const hits = query.filter((w) => words.some((x) => similar(w, x))).length;
      return { t, hits, score: hits / query.length };
    }).filter((s) => s.hits > 0);
    if (!scored.length) return [];
    const best = Math.max(...scored.map((s) => s.score));
    let candidates = scored.filter((s) => s.score === best).map((s) => s.t);
    if (prefer) {
      const preferred = candidates.filter((t) => t.status === prefer);
      if (preferred.length) candidates = preferred;
    }
    const exact = candidates.filter((t) => t.title.toLowerCase() === String(phrase).toLowerCase().trim());
    return exact.length === 1 ? exact : candidates;
  }

  /* ---------- Conversation state ---------- */

  let pending = null;   // a question we're waiting on: which task / when
  let lastTaskId = null; // for "it" / "that task"

  const PRONOUN = /^(?:it|that|this|them|that one|this one|that task|this task|the task|the last one|the last task|the one i just added|that reminder|the reminder)$/i;

  function lastTaskFrom(history) {
    if (lastTaskId && getTask(lastTaskId)) return getTask(lastTaskId);
    for (let i = history.length - 1; i >= 0; i--) {
      const log = history[i].actionLog;
      if (!log?.length) continue;
      for (let j = log.length - 1; j >= 0; j--) {
        const t = getTask(log[j].taskId);
        if (t) return t;
      }
    }
    return null;
  }

  const cleanTarget = (s) => String(s || '').replace(/\b(?:the\s+)?(?:deadline|due\s+date|date|time)\s+(?:of|for|on)\s+/i, '').replace(/[.!?]+$/, '').trim();

  function resolveTargets(phrase, history, prefer) {
    const p = cleanTarget(phrase);
    if (!p || PRONOUN.test(p) || !wordsOf(p).length) {
      const t = lastTaskFrom(history);
      return t ? [t] : [];
    }
    return findTasks(p, prefer);
  }

  /* ---------- Replies ---------- */

  const reply = (message, extra = {}) => ({ message, actionLog: [], queries: [], note: '', ...extra });
  const quote = (s) => `“${s}”`;
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const logEntry = (label, task, detail = '') => ({ type: label.toUpperCase(), label, taskId: task.id, title: task.title, detail });

  function dayPhrase(dateKey) {
    const diff = dayDiff(dateKey);
    if (diff === 0) return 'today';
    if (diff === 1) return 'tomorrow';
    if (diff === -1) return 'yesterday';
    const d = parseDateKey(dateKey);
    if (diff > 1 && diff < 7) return d.toLocaleDateString('en', { weekday: 'long' });
    const opts = { weekday: 'short', day: 'numeric', month: 'short' };
    if (d.getFullYear() !== new Date().getFullYear()) opts.year = 'numeric';
    return d.toLocaleDateString('en', opts);
  }

  /** whenPhrase(task, 'for') → "for tomorrow at 10:00 AM" / "for Friday"; prep 'on' → "on Friday" / "today". */
  function whenPhrase(task, prep = '') {
    if (!task.dueDate) return '';
    const day = dayPhrase(task.dueDate);
    const relative = ['today', 'tomorrow', 'yesterday'].includes(day);
    const lead = prep && (!relative || prep === 'for' || prep === 'to') ? `${prep} ` : '';
    return `${lead}${day}${task.dueTime ? ` at ${formatTime(task.dueTime)}` : ''}`;
  }

  const HELP_TEXT = [
    "Here are some things you can tell me:",
    '',
    '• Remind me to submit my assignment tomorrow at 10 am',
    '• I need to call Ahmed on Friday, and buy groceries tonight',
    '• Move my chemistry task to next Monday',
    '• Make the assignment high priority',
    '• Remind me 30 minutes before my exam',
    '• Gym every Monday and Thursday at 7 am with an alarm',
    '• Pay rent on the 1st of every month',
    '• I finished the assignment, and the essay is in progress',
    '• Buy printer ink #work',
    '• Move my essay to In progress',
    "• What's in progress?",
    '• Undo',
    '• Delete my grocery reminder',
    '• What do I have tomorrow?',
    '• Which task should I do first?',
  ].join('\n');

  function askWhich(candidates, action, payload) {
    const list = candidates.slice(0, 5);
    pending = { kind: 'select', ids: list.map((t) => t.id), action, payload };
    const lines = list.map((t, i) => `${i + 1}. ${t.title}${t.dueDate ? ` (${formatDueLabel(t)})` : ''}${t.status === 'completed' ? ' (completed)' : ''}`);
    return reply(`I found ${candidates.length} tasks that could match. Which one do you mean?\n\n${lines.join('\n')}`);
  }

  let probing = false; // only finding out what a message would do
  const probed = (probe) => ({ probe });

  function withTarget(phrase, history, prefer, action, payload = {}) {
    if (probing) return probed({ action, payload, prefer, phrase: cleanTarget(phrase), count: resolveTargets(phrase, history, prefer).length });
    const candidates = resolveTargets(phrase, history, prefer);
    if (!candidates.length) {
      const p = cleanTarget(phrase);
      return reply(p && !PRONOUN.test(p)
        ? `I couldn't find a task matching ${quote(p)}. You can check the exact name in My Tasks.`
        : 'Which task do you mean? Tell me its name, like “my chemistry task”.', { unclear: true });
    }
    if (candidates.length > 1) return askWhich(candidates, action, payload);
    return perform(action, candidates[0], payload);
  }

  function changesFromWhen(task, when) {
    const changes = {};
    if (when.date && !(when.dateFromTime && task.dueDate)) changes.dueDate = when.date;
    if (when.time) changes.dueTime = when.time;
    return changes;
  }

  /** Runs one action on one task (validated by the task engine). */
  function perform(action, task, payload = {}) {
    lastTaskId = task.id;
    const t = task.title;
    switch (action) {
      case 'complete': {
        if (task.status === 'completed') return reply(`${quote(t)} is already marked as completed.`);
        const done = completeTask(task.id);
        const next = done.nextDueDate ? ` It comes back ${whenPhrase({ ...task, dueDate: done.nextDueDate, ...(done.nextDueTime ? { dueTime: done.nextDueTime } : {}) }, 'on')}.` : '';
        return reply(`Nice work! I've marked ${quote(t)} as completed.${next}`, { actionLog: [logEntry('Completed', done)] });
      }
      case 'reopen': {
        if (task.status === 'pending') return reply(`${quote(t)} is already on your list.`);
        const open = reopenTask(task.id);
        const when = whenPhrase(open, 'for');
        return reply(`Okay, ${quote(t)} is back on your list${when ? ` ${when}` : ''}.`, { actionLog: [logEntry('Reopened', open, formatDueLabel(open))] });
      }
      case 'delete': {
        deleteTask(task.id);
        lastTaskId = null;
        return reply(`Done. I've deleted ${quote(t)}.`, { actionLog: [logEntry('Deleted', task)] });
      }
      case 'priority': {
        const { after } = updateTask(task.id, { priority: payload.priority });
        return reply(`Done. ${quote(t)} is now ${payload.priority} priority.`, { actionLog: [logEntry('Updated', after, `${payload.priority} priority`)] });
      }
      case 'rename': {
        const { after } = updateTask(task.id, { title: payload.title });
        return reply(`Done. I've renamed it to ${quote(after.title)}.`, { actionLog: [logEntry('Updated', after, 'renamed')] });
      }
      case 'move': {
        const changes = { ...changesFromWhen(task, payload.when), ...(payload.extraChanges || {}) };
        // A task getting its first due date gets a reminder, like a new task with a date would.
        if (payload.enableReminder || (!task.dueDate && changes.dueDate)) changes.reminderEnabled = true;
        const { after } = updateTask(task.id, changes);
        let msg = payload.enableReminder
          ? `Done. I'll remind you about ${quote(t)} ${whenPhrase(after, 'on')}.`
          : `Done! I've moved ${quote(t)} ${whenPhrase(after, 'to')}.`;
        if (Number.isInteger(payload.extraChanges?.reminderOffset) && after.reminderAt) {
          msg += ` I'll remind you ${describeOffset(after.reminderOffset)} (${reminderMoment(after)}).`;
        }
        return reply(msg, { actionLog: [logEntry('Updated', after, formatDueLabel(after))] });
      }
      case 'shift': {
        const base = task.dueDate ? parseDateKey(task.dueDate) : startOfDay(new Date());
        const { after } = updateTask(task.id, { dueDate: toDateKey(addDays(base, payload.days)), ...(task.dueDate ? {} : { reminderEnabled: true }) });
        return reply(`Done! I've moved ${quote(t)} ${whenPhrase(after, 'to')}.`, { actionLog: [logEntry('Updated', after, formatDueLabel(after))] });
      }
      case 'offset': {
        if (!task.dueDate) {
          pending = { kind: 'when', taskId: task.id, extraChanges: { reminderEnabled: true, reminderOffset: payload.minutes } };
          return reply(`${quote(t)} doesn't have a due date yet, so I can't count back from it. When is it due?`);
        }
        const { after } = updateTask(task.id, { reminderEnabled: true, reminderOffset: payload.minutes });
        const passed = Date.parse(after.reminderAt) < Date.now() ? ' That time has already passed, though, so it won\'t go off.' : '';
        return reply(`Okay, I'll remind you about ${quote(t)} ${describeOffset(payload.minutes)} (${reminderMoment(after)}).${passed}`, { actionLog: [logEntry('Updated', after, `reminder ${describeOffset(payload.minutes)}`)] });
      }
      case 'customReminder': {
        const { after } = updateTask(task.id, { reminderEnabled: true, reminderOffset: 'custom', reminderAt: payload.at });
        const passed = Date.parse(after.reminderAt) < Date.now() ? ' That time has already passed, though, so it won\'t go off.' : '';
        return reply(`Okay, I'll remind you about ${quote(t)} ${reminderMoment(after)}.${passed}`, { actionLog: [logEntry('Updated', after, `reminder ${reminderMoment(after)}`)] });
      }
      case 'category': {
        const { after } = updateTask(task.id, { category: payload.category });
        return reply(after.category ? `Done. ${quote(t)} is now in ${after.category}.` : `Done. ${quote(t)} no longer has a category.`,
          { actionLog: [logEntry('Updated', after, after.category ? `category ${after.category}` : 'no category')] });
      }
      case 'stage': {
        const st = payload.stage;
        if (st.id === DONE_STAGE) return perform('complete', task);
        if (task.stage === st.id) return reply(`${quote(t)} is already in ${st.name}.`);
        const wasDone = task.status === 'completed';
        const { after } = setTaskStage(task.id, st.id);
        return reply(wasDone ? `Okay, I've reopened ${quote(t)} and put it in ${st.name}.` : `Done. ${quote(t)} is now in ${st.name}.`,
          { actionLog: [logEntry(wasDone ? 'Reopened' : 'Updated', after, `moved to ${st.name}`)] });
      }
      case 'stoprepeat': {
        if (!task.repeat) return reply(`${quote(t)} doesn't repeat.`);
        const after = stopRepeating(task.id);
        return reply(`Okay, ${quote(t)} won't repeat any more. It's still due ${whenPhrase(after, 'on') || 'as before'}.`, { actionLog: [logEntry('Updated', after, 'no longer repeats')] });
      }
      case 'setrepeat': {
        const changes = { repeat: payload.repeat };
        if (payload.dueDate && !task.dueDate) changes.dueDate = payload.dueDate;
        if (!task.dueDate) changes.reminderEnabled = true;
        if (task.status === 'completed') reopenTask(task.id);
        const { after } = updateTask(task.id, changes);
        return reply(`Done. ${quote(t)} now repeats ${repeatPhrase(after.repeat, { withEnd: false })}, next ${whenPhrase(after, 'on')}.`, { actionLog: [logEntry('Updated', after, shortRepeat(after.repeat))] });
      }
      case 'alarm': {
        if (!payload.on) {
          if (!task.alarmSound) return reply(`${quote(t)} doesn't have an alarm.`);
          const { after } = updateTask(task.id, { alarmSound: false });
          return reply(`Okay, no alarm for ${quote(t)}.${after.reminderEnabled ? ' The normal reminder stays on.' : ''}`, { actionLog: [logEntry('Updated', after, 'alarm off')] });
        }
        if (!task.dueDate && task.reminderOffset !== 'custom') {
          pending = { kind: 'when', taskId: task.id, extraChanges: { alarmSound: true, reminderEnabled: true } };
          return reply(`${quote(t)} doesn't have a date yet. When should the alarm ring?`);
        }
        const { after } = updateTask(task.id, { alarmSound: true, reminderEnabled: true });
        const passed = after.reminderAt && Date.parse(after.reminderAt) < Date.now() ? " That time has already passed, though, so move the task if you'd like it to ring." : '';
        return reply(`Okay, an alarm will ring for ${quote(t)} ${after.reminderAt ? reminderMoment(after) : ''}.${passed}`.replace(' .', '.'), { actionLog: [logEntry('Updated', after, 'alarm on')] });
      }
      case 'askWhen':
        pending = { kind: 'when', taskId: task.id };
        return reply(`Sure. When should I move ${quote(t)} to?`);
      case 'reminder': {
        if (payload.on && !task.dueDate) {
          pending = { kind: 'when', taskId: task.id, enableReminder: true };
          return reply(`${quote(t)} doesn't have a due date yet. When should I remind you?`);
        }
        const { after } = updateTask(task.id, { reminderEnabled: payload.on });
        const msg = payload.on
          ? `Okay, I'll remind you about ${quote(t)} ${whenPhrase(after, 'on')}.`
          : `Okay, I've turned off the reminder for ${quote(t)}.`;
        return reply(msg, { actionLog: [logEntry('Updated', after, payload.on ? 'reminder on' : 'reminder off')] });
      }
      case 'couldnt':
        pending = { kind: 'reschedule', taskId: task.id };
        return reply(`No problem, it happens. Would you like to reschedule ${quote(t)}? Just tell me when, for example “tomorrow at 5 pm”.`);
      case 'whenis':
        if (!task.dueDate) {
          pending = { kind: 'when', taskId: task.id };
          return reply(`${quote(t)} doesn't have a due date yet. Want to set one? Just tell me when.`);
        }
        return reply(`${quote(t)} is ${task.status === 'completed' ? 'already done. It was due' : isOverdue(task) ? 'overdue. It was due' : 'due'} ${whenPhrase(task, 'on')}.`);
      default:
        return reply("Sorry, I couldn't do that.");
    }
  }

  function resolvePending(text, history, now) {
    const p = pending;
    const lower = text.toLowerCase().replace(/[.!?]+$/, '').trim();
    if (/^(?:no|nope|nah|never ?mind|cancel|forget it|leave it|not now|no thanks|no thank you|skip)$/.test(lower)) {
      pending = null;
      return reply(p.kind === 'reschedule' ? "Okay, I'll leave it as it is." : 'Okay, never mind.');
    }
    if (p.kind === 'select') {
      const tasks = p.ids.map(getTask).filter(Boolean);
      if (/^(?:both|all|all of them|every one|each of them)$/.test(lower)) {
        pending = null;
        const results = tasks.map((t) => perform(p.action, t, p.payload));
        return reply(results.map((r) => r.message).join('\n'), { actionLog: results.flatMap((r) => r.actionLog) });
      }
      let chosen = null;
      const ord = lower.match(/^(?:the\s+|number\s+|no\.?\s*)?(first|second|third|fourth|fifth|last|1st|2nd|3rd|4th|5th|\d)(?:\s+one)?$/);
      if (ord) {
        let i = /^\d$/.test(ord[1]) ? Number(ord[1]) : ORDINALS[ord[1]];
        if (i === -1) i = tasks.length;
        chosen = tasks[i - 1] || null;
      } else {
        const matches = findTasks(text, null, tasks);
        if (matches.length === 1) [chosen] = matches;
      }
      if (!chosen) return null;
      pending = null;
      return perform(p.action, chosen, p.payload);
    }
    if (p.kind === 'when' || p.kind === 'reschedule') {
      const task = getTask(p.taskId);
      if (!task) return null;
      if (/^(?:yes|yeah|yep|sure|ok|okay|please|yes please|sounds good|go ahead)$/.test(lower)) {
        pending = { ...p, kind: 'when' };
        return reply('Sure. When works for you?');
      }
      const when = extractWhen(text, now);
      if (when.date || when.time) {
        pending = null;
        return perform('move', task, { when, enableReminder: p.enableReminder, extraChanges: p.extraChanges });
      }
    }
    return null;
  }

  /* ---------- Creating tasks ---------- */

  const REMIND_ME = /^(?:please\s+)?(?:can you\s+|could you\s+)?remind\s+me\b/i;

  function handleCreate(text, now) {
    if (probing) return probed({ create: true });
    const parsed = splitRequests(text).map((chunk) => {
      const flags = extractFlags(chunk);
      const rep = extractRepeat(flags.text, now);
      const offset = extractOffset(rep.text);
      const when = extractWhen(offset.text, now);
      return { chunk, flags, rep, offset: offset.offset, when, title: makeTitle(when.text) };
    });

    // ", remind me 1 hour before" on its own belongs to the request before it.
    for (let i = parsed.length - 1; i > 0; i--) {
      const p = parsed[i];
      if (p.offset !== undefined && !p.title && !p.when.found && !p.rep.repeat) {
        if (parsed[i - 1].offset === undefined) parsed[i - 1].offset = p.offset;
        parsed.splice(i, 1);
      }
    }

    const unclear = parsed.find((p) => p.when.ambiguous);
    if (unclear) {
      const { a, b } = unclear.when.ambiguous;
      const fmt = (day, month) => new Date(now.getFullYear(), month - 1, day).toLocaleDateString('en', { day: 'numeric', month: 'long' });
      return reply(`Just to be sure, does “${a}/${b}” mean ${fmt(a, b)} or ${fmt(b, a)}? Please write the month as a word, like “${fmt(a, b)}”.`);
    }

    const created = []; const already = []; const filled = [];
    const skipped = [];
    for (const p of parsed) {
      if (!p.title || p.title.length < 2 || !/[\p{L}]/u.test(p.title)) { skipped.push(p.chunk); continue; }
      const guessedDay = Boolean(p.when.dateFromTime && p.when.date && !p.rep.repeat && !p.rep.dueDate);
      const input = {
        title: p.title,
        // "Every Monday at 7": the time alone doesn't pick the day, the repeat does.
        dueDate: p.rep.dueDate || (p.rep.repeat && p.when.dateFromTime ? null : p.when.date) || null,
        dueTime: p.when.time,
        ...(p.rep.repeat ? { repeat: p.rep.repeat } : {}),
        ...(p.rep.alarm ? { alarmSound: true } : {}),
        ...(p.rep.alertRepeat ? { alertRepeat: p.rep.alertRepeat } : {}),
        ...(p.flags.priority ? { priority: p.flags.priority } : {}),
        ...(p.flags.category ? { category: p.flags.category } : {}),
        ...(p.flags.reminderEnabled === false ? { reminderEnabled: false } : {}),
        ...(p.offset !== undefined && (p.when.date || p.rep.repeat || p.rep.dueDate) && p.flags.reminderEnabled !== false ? { reminderEnabled: true, reminderOffset: p.offset } : {}),
      };
      // Already on the list: nothing is added twice. A day or time it didn't have yet is filled in.
      const twin = twinOf(getTasks(), wordsOf, input);
      if (twin?.fill) { filled.push(updateTask(twin.task.id, { ...twin.fill, reminderEnabled: true }).after); continue; }
      if (twin) { already.push(twin.task); continue; }
      created.push(createTask({ ...input, said: p.chunk, guessed: guessedDay ? ['date'] : [] }, 'chat'));
    }

    const last = created.at(-1) || filled.at(-1) || already.at(-1);
    if (!last) return reply(`Sorry, I didn't quite catch that. ${HELP_TEXT}`, { unclear: true });
    lastTaskId = last.id;
    const actionLog = [
      ...created.map((t) => logEntry('Added', t, [formatDueLabel(t), t.repeat ? shortRepeat(t.repeat) : '', t.alarmSound ? 'alarm' : '', t.priority !== 'medium' ? `${t.priority} priority` : '', t.category || ''].filter(Boolean).join(' · '))),
      ...filled.map((t) => logEntry('Updated', t, formatDueLabel(t))),
    ];

    const lines = [];
    if (created.length === 1) {
      const t = created[0];
      const when = whenPhrase(t, 'for');
      let message = when ? `Added ${quote(t.title)} ${when}.` : `Added ${quote(t.title)}.`;
      if (t.guessed.includes('date')) message += ' I guessed the day.';
      if (t.repeat) message += ` It repeats ${repeatPhrase(t.repeat, { withEnd: false })}.`;
      if (t.alarmSound && t.reminderAt) message += ` An alarm will ring ${reminderMoment(t)}${t.alertRepeat ? `, and again every ${t.alertRepeat === 60 ? 'hour' : `${t.alertRepeat} min`} until you answer it` : ''}.`;
      else if (t.alertRepeat && t.reminderAt) message += ` I'll keep reminding you every ${t.alertRepeat === 60 ? 'hour' : `${t.alertRepeat} minutes`} until you answer.`;
      if (t.priority === 'high') message += " I've marked it as high priority.";
      if (t.category) message += ` It's in ${t.category}.`;
      if (Number.isInteger(t.reminderOffset) && t.reminderOffset > 0 && t.reminderAt) message += ` I'll remind you ${describeOffset(t.reminderOffset)} (${reminderMoment(t)}).`;
      else if (parsed[0].offset !== undefined && !t.dueDate) message += ' Give it a due date and I can remind you before it.';
      else if (!t.dueDate && REMIND_ME.test(parsed[0].chunk)) {
        // "Remind me to call Sam": there is nothing to remind at yet, so ask instead of staying silent.
        pending = { kind: 'when', taskId: t.id, enableReminder: true };
        message += ' When should I remind you?';
      }
      lines.push(message);
    } else if (created.length) lines.push(`Added ${created.length} tasks.`);
    for (const t of filled) lines.push(`${quote(t.title)} was already on your list. It's now ${whenPhrase(t, 'for')}.`);
    for (const t of already) lines.push(`${quote(t.title)} is already on your list${t.dueDate ? ` ${whenPhrase(t, 'for')}` : ''}.`);
    const message = lines.join(' ');
    const note = skipped.length ? `I wasn't sure what to add for ${skipped.map(quote).join(', ')}.` : '';
    return reply(message, { actionLog, note });
  }

  /* ---------- Questions about tasks ---------- */

  // Words that make an otherwise unrecognised question one about the task list.
  const ABOUT_TASKS = /\b(?:tasks?|to-?\s?dos?|list|agenda|plans?|planned|schedul\w*|calendar|deadlines?|reminders?|due|plate|have|got|do i|i do|doing|now|else|free|busy|things?|stuff|chores?|for me)\b/;
  const QUESTION_WORDS = /\b(?:what|which|who|where|when|why|how|show|tell|give|about|are|am|was|did|does|do|can|could|any|there|you|your|many|much)\b/g;

  /** A question that isn't clearly about the list: tasks it names, or an honest "I didn't understand". */
  function unknownQuestion(lower) {
    const hits = findTasks(lower.replace(/'\w+/g, '').replace(QUESTION_WORDS, ' '));
    if (hits.length && hits.length <= 5) {
      if (hits.length === 1) lastTaskId = hits[0].id;
      return reply(hits.length === 1 ? `${quote(hits[0].title)} is in ${getStages().find((s) => s.id === hits[0].stage)?.name || 'your list'}.` : 'Here\'s what I found:', { queries: [{ filter: 'match', label: hits.length === 1 ? 'Matching task' : 'Matching tasks', total: hits.length, tasks: hits }] });
    }
    return reply("Sorry, I didn't understand that. I can add, change and find your tasks. Try “What do I have today?”, or say “help” for more examples.", { unclear: true });
  }

  function handleQuery(text, now) {
    if (probing) return probed({ query: true });
    const lower = text.toLowerCase();
    if (/\b(?:summary|my day|how(?:'s|\s+is|\s+does)?\s+(?:my|the)\s+day|how am i doing|overview)\b/.test(lower)) {
      return reply('Sure! Here\'s a quick look at your day.', { queries: [{ filter: 'summary', label: 'Your day', tasks: [] }] });
    }
    const askedCategory = categoryInQuestion(lower);
    if (askedCategory) {
      const res = queryTasks('category', { category: askedCategory, limit: 20 }, now);
      const n = res.total;
      return reply(n ? `You have ${plural(n, 'open task')} in ${res.label}:` : `Nothing open in ${res.label} right now.`, res.tasks.length ? { queries: [res] } : {});
    }
    const askedStage = stageInQuestion(lower);
    if (askedStage) {
      const res = queryTasks('stage', { stage: askedStage.id, limit: 20 }, now);
      const n = res.total;
      return reply(n ? `${n === 1 ? 'There is 1 task' : `There are ${n} tasks`} in ${askedStage.name}:` : `Nothing is in ${askedStage.name} right now.`, res.tasks.length ? { queries: [res] } : {});
    }
    const countMatch = lower.match(new RegExp(`\\b(?:next|top|first)\\s+${NUM}\\b`));
    let limit = countMatch ? toNumber(countMatch[1]) : undefined;
    let filter;
    let date;
    if (/\b(?:overdue|late|missed|behind)\b/.test(lower)) filter = 'overdue';
    else if (/\b(?:completed|finished|accomplished)\b|\b(?:have i|i've|did i)\s+(?:already\s+)?(?:done|finish(?:ed)?|complete[d]?|accomplish(?:ed)?|do|get\s+done|gotten\s+done)\b/.test(lower)) filter = 'completed';
    else if (/^(?:how many|how much|what(?:'s| is| are)?|which|show(?: me)?)\b.*\b(?:done|complete|closed)$/.test(lower.replace(/[?.!\s]+$/, '')) && !/\b(?:to be|not|needs?|get|have to|must)\b/.test(lower)) filter = 'completed';
    else if (/\b(?:left|remaining|pending|outstanding|unfinished|still|incomplete|everything|all\s+(?:of\s+)?my|to-?do\s+list|my\s+(?:tasks|list))\b/.test(lower) && !countMatch) filter = 'pending';
    else if (/\btomorrow\b/.test(lower)) filter = 'tomorrow';
    else if (/\b(?:today|tonight)\b/.test(lower)) filter = 'today';
    else if (/\b(?:upcoming|coming up|this week|later|soon|ahead|next week|future)\b/.test(lower)) filter = 'upcoming';
    else if (limit || /\b(?:first|start with|begin with|focus on|should i|most (?:important|urgent|pressing)|priorit\w*|urgent|next)\b/.test(lower)) {
      filter = 'next';
      if (!limit) limit = /\b(?:tasks|things|ones|priorities)\b/.test(lower) ? 3 : 1;
    } else {
      const when = extractWhen(text, now);
      if (when.date && !when.dateFromTime) { filter = 'date'; date = when.date; }
      else if (ABOUT_TASKS.test(lower) || /^(?:list|show(?: me)?)$/.test(lower)) filter = 'pending';
      else return unknownQuestion(lower);
    }

    const res = queryTasks(filter, { date, limit }, now);
    const n = res.total;
    const attach = res.tasks.length ? { queries: [res] } : {};
    let message;
    switch (filter) {
      case 'today': {
        const overdue = res.tasks.filter((t) => isOverdue(t, now)).length;
        message = n ? `Here's what's on your plate today${overdue ? ` (including ${plural(overdue, 'overdue task')})` : ''}:` : 'Nothing is due today. Enjoy the free time, or tell me what you\'d like to add.';
        break;
      }
      case 'tomorrow': message = n ? `Tomorrow you have ${plural(n, 'thing')} planned:` : 'Nothing is planned for tomorrow yet.'; break;
      case 'overdue': message = n ? `You have ${plural(n, 'overdue task')}. Want to reschedule any of them?` : 'Nothing is overdue. Nice work!'; break;
      case 'upcoming': message = n ? `Here's what's coming up (${n}):` : 'Nothing is scheduled after today.'; break;
      case 'completed': message = n ? `You've completed ${plural(n, 'task')}. Here are the most recent:` : "Nothing completed yet. You've got this!"; break;
      case 'date': {
        const day = dayPhrase(date);
        const on = ['today', 'tomorrow', 'yesterday'].includes(day) ? day : `on ${day}`;
        message = n ? `Here's what you have ${on}:` : `Nothing is planned ${on}.`;
        break;
      }
      case 'next': {
        if (!n) { message = "You're all caught up. There's nothing on your list!"; break; }
        if (limit === 1) {
          const t = res.tasks[0];
          lastTaskId = t.id;
          let why;
          if (isOverdue(t, now)) why = "it's overdue";
          else if (t.dueDate && dayDiff(t.dueDate, now) === 0) why = `it's due today${t.dueTime ? ` at ${formatTime(t.dueTime)}` : ''}`;
          else if (t.dueDate) why = `it's due soonest (${whenPhrase(t)})`;
          else if (t.priority === 'high') why = "it's high priority";
          else why = "it's been on your list the longest";
          if (t.priority === 'high' && !why.includes('high')) why += ', and it\'s high priority';
          message = `I'd start with ${quote(t.title)}, because ${why}.`;
        } else {
          message = `Here are your next ${Math.min(limit, n)} tasks:`;
        }
        break;
      }
      default: message = n ? `You have ${plural(n, 'task')} to do:` : 'Your list is empty. What do you need to get done?';
    }
    return reply(message, attach);
  }

  /* ---------- Commands on existing tasks ---------- */

  const normPriority = (p) => ({ top: 'high', urgent: 'high', normal: 'medium' }[p.toLowerCase()] || p.toLowerCase());

  function matchCommand(t, history, now) {
    let m;
    // Reminders on/off
    if ((m = t.match(/^(?:please\s+)?(?:turn\s+off|disable|stop|remove|cancel|switch\s+off|mute|delete|silence)\s+(?:the\s+|my\s+|all\s+)?(?:reminders?|notifications?|alerts?)(?:\s+(?:for|on|of|about|to)\s+(.+))?$/i))) return withTarget(m[1] || '', history, null, 'reminder', { on: false });
    if ((m = t.match(/^(?:please\s+)?(?:don'?t|do\s+not|no\s+need\s+to)\s+remind\s+me(?:\s+(?:about|of|to)\s+(.+))?$/i))) return withTarget(m[1] || '', history, null, 'reminder', { on: false });
    if ((m = t.match(/^(?:please\s+)?(?:turn\s+on|enable|switch\s+on|add|set)\s+(?:a\s+|the\s+)?(?:reminders?|notifications?|alerts?)(?:\s+(?:for|on|to|about)\s+(.+))?$/i))) {
      if (m[1] && !resolveTargets(m[1], history).length) return handleCreate(m[1], now);
      return withTarget(m[1] || '', history, null, 'reminder', { on: true });
    }

    // Complete / reopen
    if ((m = t.match(/^(?:please\s+)?(?:mark|set|tick|check|cross)\s+(.+?)\s+(?:as\s+)?(?:done|complete|completed|finished|off)$/i))) return withTarget(m[1], history, 'pending', 'complete');
    if ((m = t.match(/^(?:please\s+)?(?:mark|set)\s+(.+?)\s+(?:as\s+)?(?:not\s+done|not\s+completed?|undone|incomplete|pending|open|unfinished)$/i))) return withTarget(m[1], history, 'completed', 'reopen');
    if ((m = t.match(/^(?:please\s+)?(?:reopen|re-open|unmark|uncheck|undo|restore|bring\s+back)\s+(.+)$/i))) return withTarget(m[1], history, 'completed', 'reopen');
    if ((m = t.match(/^(?:please\s+)?(?:complete|tick\s+off|check\s+off|cross\s+off)\s+(.+)$/i))) {
      if (!extractWhen(m[1], now).found && resolveTargets(m[1], history, 'pending').length) return withTarget(m[1], history, 'pending', 'complete');
      return null;
    }
    if ((m = t.match(/^(.+?)\s+(?:is|are)\s+(?:done|complete|completed|finished|sorted)$/i))) return withTarget(m[1], history, 'pending', 'complete');

    // Delete
    if ((m = t.match(/^(?:please\s+)?(?:delete|remove|cancel|drop|erase|scrap|get\s+rid\s+of|forget\s+about|forget|clear|take\s+off)\s+(.+?)(?:\s+(?:from|off)\s+(?:my\s+|the\s+)?(?:list|tasks?|to-?do(?:\s+list)?))?$/i))) {
      if (!probing && !resolveTargets(m[1], history).length) {
        return reply(`I couldn't find a task matching ${quote(cleanTarget(m[1]))}, so nothing was deleted. To add it as a new task instead, say “Remind me to ${t.charAt(0).toLowerCase()}${t.slice(1)}”.`);
      }
      return withTarget(m[1], history, null, 'delete');
    }

    // Priority
    if ((m = t.match(/^(?:please\s+)?(?:change|set|update)\s+(?:the\s+)?priority\s+(?:of|for|on)\s+(.+?)\s+to\s+(high|low|medium|normal|top|urgent)$/i))) return withTarget(m[1], history, null, 'priority', { priority: normPriority(m[2]) });
    if ((m = t.match(/^(?:please\s+)?(?:make|set|mark|change|switch|bump|put)\s+(.+?)\s+(?:to\s+|as\s+|at\s+)?(?:a\s+)?(high|low|medium|normal|top|urgent)(?:\s+priority)?$/i))) return withTarget(m[1], history, null, 'priority', { priority: normPriority(m[2]) });
    if ((m = t.match(/^(?:please\s+)?prioriti[sz]e\s+(.+)$/i))) return withTarget(m[1], history, null, 'priority', { priority: 'high' });
    if ((m = t.match(/^(?:please\s+)?(?:deprioriti[sz]e|lower\s+(?:the\s+)?priority\s+(?:of|for|on))\s+(.+)$/i))) return withTarget(m[1], history, null, 'priority', { priority: 'low' });
    if ((m = t.match(/^(.+?)\s+is\s+(?:very\s+|really\s+|super\s+)?(?:urgent|important|high\s+priority|a\s+priority|top\s+priority)$/i)) && resolveTargets(m[1], history).length) return withTarget(m[1], history, null, 'priority', { priority: 'high' });

    // Rename
    if ((m = t.match(/^(?:please\s+)?(?:rename|retitle)\s+(.+?)\s+(?:to|as)\s+(.+)$/i)) || (m = t.match(/^(?:please\s+)?change\s+the\s+(?:name|title)\s+of\s+(.+?)\s+to\s+(.+)$/i))) {
      return withTarget(m[1], history, null, 'rename', { title: makeTitle(m[2]) || m[2] });
    }

    // Shift by an amount: "push my essay back two days"
    if ((m = t.match(new RegExp(`^(?:please\\s+)?(?:push|move|postpone|delay|bump|shift)\\s+(.+?)\\s+(back|forward|ahead)?\\s*(?:by\\s+)?${NUM}\\s+(days?|weeks?)(?:\\s+(later|earlier))?$`, 'i')))) {
      const n = toNumber(m[3]);
      if (n) {
        const sign = /forward|ahead/i.test(m[2] || '') || /earlier/i.test(m[5] || '') ? -1 : 1;
        return withTarget(m[1], history, null, 'shift', { days: sign * n * (/^w/i.test(m[4]) ? 7 : 1) });
      }
    }

    // Move / reschedule: "move my chemistry task to Friday", "change the deadline of X to tomorrow"
    if ((m = t.match(/^(?:please\s+)?(?:move|reschedule|push|postpone|shift|delay|bump|change|set|update|put)\s+(.+?)\s+(?:back\s+|forward\s+)?(?:to|for|until|till|on|by|into)\s+(.+)$/i))) {
      const when = extractWhen(m[2], now);
      if (when.date || when.time) return withTarget(m[1], history, null, 'move', { when });
      if (/^(?:change|update)/i.test(t)) return withTarget(m[1], history, null, 'rename', { title: makeTitle(m[2]) || m[2] });
    }
    if ((m = t.match(/^(?:please\s+)?(?:make|set|have)\s+(.+?)\s+due\s+(.+)$/i))) {
      const when = extractWhen(m[2], now);
      if (when.date || when.time) return withTarget(m[1], history, null, 'move', { when });
    }
    if ((m = t.match(/^(?:please\s+)?(?:move|reschedule|postpone|push\s+back|delay)\s+(.+)$/i))) {
      const when = extractWhen(m[1], now);
      if (when.date || when.time) return withTarget(when.text, history, null, 'move', { when });
      return withTarget(m[1], history, null, 'askWhen');
    }
    return null;
  }

  /* ---------- Categories ---------- */

  const knownCategory = (name) => {
    const k = cleanCategory(name).toLowerCase();
    return k ? getCategories().find((c) => c.name.toLowerCase() === k) || null : null;
  };

  /** "Set the category of X to Work", "put X in the Uni category", "X is #home", "remove the category from X". */
  function matchCategoryCommand(t, history) {
    let m;
    if ((m = t.match(/^(?:please\s+)?(?:set|change|update|make)\s+(?:the\s+)?(?:category|label)\s+(?:of|for|on)\s+(.+?)\s+(?:to|as)\s+#?(.+)$/i))
      || (m = t.match(/^(?:please\s+)?(?:set|change|update)\s+(.+?)(?:'s|s')\s+(?:category|label)\s+to\s+#?(.+)$/i))
      || (m = t.match(/^(?:please\s+)?(?:put|move|add|file|tag|categori[sz]e|label)\s+(.+?)\s+(?:in|into|under|to|as|with)\s+(?:the\s+|my\s+)?#?(.+?)\s+(?:category|label)$/i))
      || (m = t.match(/^(?:please\s+)?(?:tag|label|categori[sz]e|put|move|add)\s+(.+?)\s+(?:as\s+|with\s+|in\s+|into\s+|to\s+)?#([\p{L}\p{N}][\p{L}\p{N}_-]{0,29})$/iu))) {
      const category = cleanCategory(m[2]);
      // "Add milk to the shopping category" with no such task is a new task, not a change.
      if (/^(?:please\s+)?add\b/i.test(t) && !resolveTargets(m[1], history).length) return null;
      if (category) return withTarget(m[1], history, null, 'category', { category });
    }
    if ((m = t.match(/^(?:please\s+)?(?:remove|clear|delete|drop)\s+(?:the\s+)?(?:category|label)\s+(?:from|of|on|for)\s+(.+)$/i))) {
      return withTarget(m[1], history, null, 'category', { category: null });
    }
    return null;
  }

  /** A category a question asks about: "what's in the Uni category?", "show my #work tasks", "show my home tasks". */
  function categoryInQuestion(lower) {
    const q = lower.replace(/[?.!]+$/, '');
    let m;
    if ((m = q.match(/#([\p{L}\p{N}][\p{L}\p{N}_-]{0,29})/u))) return cleanCategory(m[1]);
    if ((m = q.match(/\b(?:in|under|for)\s+(?:the\s+|my\s+)?(.+?)\s+(?:category|label)\b/))) return cleanCategory(m[1]);
    if ((m = q.match(/\b(?:my|the)\s+(.+?)\s+(?:tasks?|things|stuff|to-?dos?)\b/)) && knownCategory(m[1])) return knownCategory(m[1]).name;
    return null;
  }

  /* ---------- Board stages ---------- */

  const normStage = (s) => s.toLowerCase().replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
  const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const stagePattern = (st) => normStage(st.name).split(' ').map(escapeRe).join('[\\s-]*');

  /** The stage a phrase names ("in progress", "the waiting column", "to-do"), or null. */
  function stageFromPhrase(phrase) {
    const p = normStage(phrase.replace(/[?.!]+$/, ''))
      .replace(/^(?:the|my|a)\s+/, '')
      .replace(/\s+(?:stage|column|lane|status|list|pile)$/, '')
      .replace(/^(?:stage|column)\s+/, '');
    if (!p) return null;
    const list = getStages();
    const squash = (x) => x.replace(/\s+/g, '');
    return list.find((st) => normStage(st.name) === p)
      || list.find((st) => squash(normStage(st.name)) === squash(p))
      || null;
  }

  /** A stage a question asks about: "what's in progress?", "show my waiting tasks", "what's in the Do today column?" */
  function stageInQuestion(lower) {
    const q = lower.replace(/[?.!]+$/, '');
    for (const st of getStages()) {
      if (st.id === DONE_STAGE) continue; // "done" questions are about completed tasks
      const name = stagePattern(st);
      const res = [
        new RegExp(`\\b(?:in|on|under)\\s+(?:the\\s+|my\\s+)?${name}\\s+(?:stage|column|lane)\\b`),
        new RegExp(`\\b${name}\\s+(?:stage|column|lane)\\b`),
      ];
      if (st.id !== TODO_STAGE) {
        res.push(
          new RegExp(`\\b(?:in|on|under|got|have|things?|tasks?|stuff|currently)\\s+(?:the\\s+|my\\s+)?${name}$`),
          new RegExp(`\\b${name}\\s+(?:tasks?|items?|things?)\\b`),
          new RegExp(`^(?:what(?:'s|\\s+is|\\s+are)?|whats|show(?:\\s+me)?|list)\\s+(?:my\\s+|the\\s+)?${name}$`),
          new RegExp(`\\b(?:is|are)\\s+(?:currently\\s+|still\\s+|now\\s+)?${name}$`),
        );
      }
      if (res.some((re) => re.test(q))) return st;
    }
    return null;
  }

  /** "Move my essay to In progress", "put X in Waiting", "mark X as in progress", "start X", "X is in progress". */
  function matchStageCommand(t, history, now) {
    let m;
    const found = (phrase) => resolveTargets(phrase, history).length > 0;
    if ((m = t.match(/^(?:please\s+)?(?:move|put|drag|shift|change|set|send|place|add|drop)\s+(.+?)\s+(?:back\s+)?(?:to|into|in|under|onto|on)\s+(.+)$/i))) {
      const st = stageFromPhrase(m[2]);
      if (st && (!/^add\b/i.test(t) || found(m[1]))) return withTarget(m[1], history, null, 'stage', { stage: st });
    }
    if ((m = t.match(/^(?:please\s+)?(?:mark|set|flag)\s+(.+?)\s+as\s+(.+)$/i))) {
      const st = stageFromPhrase(m[2]);
      if (st && st.id !== DONE_STAGE) return withTarget(m[1], history, null, 'stage', { stage: st });
    }
    if ((m = t.match(/^(.+?)\s+(?:is|are)\s+(?:now\s+)?(.+)$/i))) {
      const st = stageFromPhrase(m[2]);
      if (st && st.id !== DONE_STAGE && found(m[1])) return withTarget(m[1], history, null, 'stage', { stage: st });
    }
    if ((m = t.match(/^(?:i(?:'m|\s+am|'ve|\s+have)\s+)?(?:(?:just\s+)?start(?:ed|ing)?|began|begin|(?:now\s+)?working)\s+(?:on\s+|working\s+on\s+)?(.+)$/i))) {
      const st = getStages().find((x) => x.id === 'in_progress') || stageFromPhrase('in progress');
      if (st && !extractWhen(m[1], now).found && found(m[1])) return withTarget(m[1], history, 'pending', 'stage', { stage: st });
    }
    return null;
  }

  /** "Remind me 30 minutes before my exam", "Remind me about my essay tomorrow at 8 am", "Set the reminder for X to 1 hour before". */
  function matchReminderCommand(t, history, now) {
    let m;
    if ((m = t.match(/^(?:please\s+)?(?:stop|don'?t|do\s+not|no\s+longer)\s+repeat(?:ing)?\s+(?:the\s+|my\s+)?(.+?)(?:\s+(?:task|any\s+more|anymore))?$/i)) && resolveTargets(m[1], history).length) {
      return withTarget(m[1], history, null, 'stoprepeat');
    }
    if ((m = t.match(/^(?:please\s+)?(?:make|set|have)\s+(?:the\s+|my\s+)?(.+?)\s+(?:to\s+)?(?:repeat|recur)\s+(.+)$/i)) || (m = t.match(/^(?:please\s+)?repeat\s+(?:the\s+|my\s+)?(.+?)\s+((?:every|each|daily|weekly|monthly|yearly|annually|on\s+week|fortnightly).*)$/i))) {
      const rule = extractRepeat(` ${m[2]}`, now);
      if (rule.repeat && resolveTargets(m[1], history).length) return withTarget(m[1], history, null, 'setrepeat', { repeat: rule.repeat, dueDate: rule.dueDate });
    }
    if ((m = t.match(/^(?:please\s+)?(?:add|set|turn\s+on|put|use)\s+(?:an?\s+|the\s+)?alarm(?:\s+sound)?\s+(?:for|on|to)\s+(?:the\s+|my\s+)?(.+)$/i)) && resolveTargets(m[1], history).length) {
      return withTarget(m[1], history, null, 'alarm', { on: true });
    }
    if ((m = t.match(/^(?:please\s+)?(?:turn\s+off|remove|disable|stop|cancel|delete)\s+(?:the\s+|my\s+)?alarm(?:\s+sound)?\s+(?:for|on|from|of)\s+(?:the\s+|my\s+)?(.+)$/i)) && resolveTargets(m[1], history).length) {
      return withTarget(m[1], history, null, 'alarm', { on: false });
    }
    const tryOffset = (target, amount) => {
      const minutes = offsetMinutes(amount);
      if (minutes === null || !resolveTargets(target, history).length) return null;
      return withTarget(target, history, null, 'offset', { minutes });
    };
    if ((m = t.match(new RegExp(`^(?:please\\s+)?remind\\s+me\\s+${OFFSET_AMOUNT}\\s+before\\s+(.+)$`, 'i')))) {
      const r = tryOffset(m[3], m[1]); // m[2] is the number inside the amount
      if (r) return r;
    }
    if ((m = t.match(new RegExp(`^(?:please\\s+)?remind\\s+me\\s+(?:about|of)\\s+(.+?)\\s+${OFFSET_AMOUNT}\\s+(?:before(?:hand)?|early|earlier|ahead)$`, 'i')))) {
      const r = tryOffset(m[1], m[2]);
      if (r) return r;
    }
    if ((m = t.match(new RegExp(`^(?:please\\s+)?(?:set|change|move|make|update)\\s+(?:the\\s+|my\\s+)?reminder\\s+(?:for|on|of|about)\\s+(.+?)\\s+(?:to\\s+)?${OFFSET_AMOUNT}\\s+before$`, 'i')))) {
      const r = tryOffset(m[1], m[2]);
      if (r) return r;
    }
    if ((m = t.match(/^(?:please\s+)?remind\s+me\s+(?:about|of)\s+(.+)$/i)) || (m = t.match(/^(?:please\s+)?(?:set|change|move)\s+(?:the\s+|my\s+)?reminder\s+(?:for|on|of|about)\s+(.+)$/i))) {
      const when = extractWhen(m[1].replace(/\s+to\s+(?=(?:\d|tomorrow|today|tonight|next|this|on|at|noon|midnight))/i, ' '), now);
      if ((when.date || when.time) && !when.ambiguous && resolveTargets(when.text, history).length) {
        const at = combineDateTime(when.date, when.time || getSettings().defaultReminderTime);
        return withTarget(when.text, history, null, 'customReminder', { at: at.toISOString() });
      }
    }
    return null;
  }

  /* ---------- Main entry ---------- */

  const GREETING = /^(?:hi|hello|hey|hiya|yo|howdy|good\s+(?:morning|afternoon|evening))(?:\s+(?:there|justtell))?$/i;
  const THANKS = /^(?:thanks|thank you|thank u|thx|ty|cheers|great|awesome|perfect|cool|nice|ok|okay|got it|alright|sounds good|good|great thanks|thanks a lot|yes|no|yeah|nope)$/i;
  const HELP = /^(?:help|what can you do|how does this work|how do i use (?:this|you)|commands|examples|what can i say)$/i;
  const COULDNT = /^(?:i\s+)?(?:couldn'?t|could\s+not|didn'?t|did\s+not|wasn'?t\s+able\s+to|was\s+not\s+able\s+to|failed\s+to|haven'?t|have\s+not|never)\s+(?:get\s+(?:to|around\s+to)\s+|manage\s+to\s+|have\s+time\s+to\s+)?(?:finish|complete|do|start|submit|call|send|pay|study\s+for|work\s+on|get\s+to)\s+(.+)$/i;
  const DONE_I = /^(?:i\s+)?(?:have\s+|'ve\s+|just\s+|already\s+)*(?:finished|completed|did(?!\s+i\b)|done\s+with|got\s+done\s+with|submitted|sent|called|paid)\s+(.+)$/i;
  const WHEN_Q = /^when(?:'s|\s+is|\s+are|\s+was|\s+do\s+i\s+(?:have|need)\s+to\s+do|\s+do\s+i\s+have|\s+should\s+i\s+do)\s+(.+)$/i;
  const QUERY_START = /^(?:what|what's|whats|which|show|list|tell me|give me|do i have|have i got|is there|are there|anything|how many|how's|how is|how am i|any\b|am i\b|did i\b|have i\b)/i;
  const CREATE_START = /^(?:please\s+)?(?:remind me|remember to|don'?t (?:let me )?forget|make sure (?:i|to)|i\s+(?:really\s+|still\s+|also\s+)?(?:need|have|want|got|ought|plan)\s+to|i(?:'m|\s+am)\s+(?:going|supposed)\s+to|i'?ve got|i have\b|i got\b|i'll\b|i will\b|i must\b|i should\b|i gotta\b|need to|have to|got to|gotta|add\b|create\b|new task|todo:|task:)/i;

  function processMessage(userText, history = []) {
    const now = new Date();
    const text = String(userText).replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim();
    if (!text) return reply('What would you like to do?');

    if (pending) {
      const answered = resolvePending(text, history, now);
      if (answered) return answered;
      pending = null;
    }

    const t = text.replace(/[.!]+$/, '').trim();
    const isQuestion = /\?$/.test(t);
    const bare = t.replace(/\?+$/, '').trim();
    let m;

    if (GREETING.test(bare)) return reply('Hi! What do you need to get done?');
    if (HELP.test(bare)) return reply(HELP_TEXT);
    if (THANKS.test(bare)) return reply("Anytime! Tell me whenever there's something else to add or change.");

    // "Hmm not sure", "ok great thanks", "I love milk": talk, not a task.
    const talk = englishTalk(bare);
    if (talk && !extractWhen(bare, now).found) return reply(talk === 'thanks' ? "You're welcome." : "Okay. I didn't add anything.");
    // "Not today", "not now": an answer, not a task called "Not".
    if (/^(?:no[,.]?\s+)?not\s+(?:today|tonight|now|right now|yet|this (?:morning|afternoon|evening|week))$/i.test(bare)) return reply("Okay. I didn't add anything.");

    if ((m = bare.match(COULDNT))) return withTarget(m[1], history, 'pending', 'couldnt');
    if (!isQuestion && (m = bare.match(DONE_I))) return withTarget(m[1], history, 'pending', 'complete');
    if ((m = bare.match(WHEN_Q))) return withTarget(m[1], history, null, 'whenis');
    if (QUERY_START.test(bare)) return handleQuery(bare, now);
    const categoryCommand = matchCategoryCommand(bare, history);
    if (categoryCommand) return categoryCommand;
    const stageCommand = matchStageCommand(bare, history, now);
    if (stageCommand) return stageCommand;
    const reminderCommand = matchReminderCommand(bare, history, now);
    if (reminderCommand) return reminderCommand;
    if (!CREATE_START.test(bare)) {
      const command = matchCommand(bare, history, now);
      if (command) return command;
      if (isQuestion) return handleQuery(bare, now);
    }
    return handleCreate(bare, now);
  }

  /** What the assistant remembers between messages ("it", a question it is waiting on). Plain data. */
  const getContext = () => ({ pending, lastTaskId });
  function setContext(c) { pending = c?.pending || null; lastTaskId = c?.lastTaskId || null; }

  /** What a message would do, without doing it: { action, payload, phrase } for a change, { create } or { query }. */
  function probe(text) {
    const before = getContext();
    probing = true;
    try { pending = null; return processMessage(text).probe || {}; } finally { probing = false; setContext(before); }
  }
  // Certainly something new, unlike "I have…", which can also be "I have finished…".
  const ADD_START = /^(?:please\s+)?(?:remind me|remember to|don'?t (?:let me )?forget|make sure (?:i|to)|i\s+(?:really\s+|still\s+|also\s+)?(?:need|have|want|got|ought|plan)\s+to|i(?:'m|\s+am)\s+(?:going|supposed)\s+to|i'll\b|i will\b|i must\b|i should\b|i gotta\b|need to|have to|got to|gotta|add\b|create\b|new task|todo:|task:)/i;
  const VERB_START = new RegExp(`^(?:please\\s+)?(?!i\\b|i')${STARTERS}\\b`, 'i');

  const SHIFT = /^(?:(?:push|move|bump|shift|delay|postpone)\s+(?:it|that)\s+(?:back\s+|forward\s+|up\s+)?(?:by\s+)?)?(half\s+an|an?|one|two|three|four|five|six|\d{1,3})\s*(min(?:ute)?s?|hours?|hrs?|days?|weeks?)\s+(later|earlier|sooner|after|before|back)$/i;
  /** A text that is nothing but a day or a time ("4pm", "at 5 tomorrow", "an hour later"), read for `task`. Otherwise null. */
  function onlyWhen(input, task) {
    const text = String(input).replace(/[’‘]/g, "'").replace(/\s+/g, ' ').replace(/[.!]+$/, '').replace(/^(?:at|to|for|on|by)\s+/i, '').replace(/[,\s]+(?:instead|please|rather|not\s+.+)$/i, '').trim();
    const m = SHIFT.exec(text);
    if (m && task) {
      const n = /half/i.test(m[1]) ? 0.5 : toNumber(m[1]);
      const unit = m[2][0].toLowerCase(); const sign = /earlier|sooner|before/i.test(m[3]) ? -1 : 1;
      if (unit === 'm' || unit === 'h') {
        const at = task.dueDate && task.dueTime ? combineDateTime(task.dueDate, task.dueTime) : null;
        if (!at || !n) return null;
        at.setMinutes(at.getMinutes() + sign * n * (unit === 'h' ? 60 : 1));
        return { date: toDateKey(at), time: toTimeKey(at) };
      }
      if (!Number.isInteger(n)) return null;
      return { date: toDateKey(addDays(task.dueDate ? parseDateKey(task.dueDate) : startOfDay(new Date()), sign * n * (unit === 'w' ? 7 : 1))), time: null };
    }
    const when = extractWhen(text, new Date());
    if (!when.date && !when.time) return null;
    return /[\p{L}\p{N}]/u.test(makeTitle(when.text)) ? null : when;
  }

  return {
    processMessage, getContext, setContext, probe, onlyWhen,
    /** An answer to the question that is open, or null. */
    answer: (s) => (pending ? resolvePending(String(s).replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim(), [], new Date()) : null),
    readDate: (s) => extractWhen(s, new Date()),
    isAdd: (s) => ADD_START.test(s.replace(/[’‘]/g, "'")),
    act: perform, choose: askWhich, wordsOf, similar, isPronoun: (s) => PRONOUN.test(s), title: makeTitle,
    hasDate: (s) => { const w = extractWhen(s, new Date()); return Boolean(w.date || w.time); },
    /** "Buy milk", "I need to…", "Dentist on Friday": something to add, not a remark. */
    isRequest: (s) => {
      if (CREATE_START.test(s) || VERB_START.test(s)) return true;
      const when = extractWhen(s, new Date());
      return when.found && /\p{L}{2}/u.test(makeTitle(when.text)) && !/\b(?:was|were|had|is|are|been|went|got|did|feels?|felt)\b/i.test(s);
    },
    says: {
      undo: (s) => /^(?:undo|undo\s+(?:that|it|this|the\s+(?:delete|last\s+(?:one|change|thing)))|(?:restore|bring\s+back)\s+(?:it|that)|bring\s+(?:it|that)\s+back|take\s+(?:it|that)\s+back|revert(?:\s+(?:it|that))?)$/i.test(s),
      yes: (s) => /^(?:yes|yeah|yep|yup|sure|ok|okay|please|yes please|sounds good|go ahead|do it|of course)$/i.test(s),
      no: (s) => /^(?:no|nope|nah|never ?mind|cancel|forget it|leave it|not now|no thanks|no thank you|skip|don'?t)$/i.test(s),
    },
  };
}
