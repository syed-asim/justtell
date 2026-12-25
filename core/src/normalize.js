/**
 * Makes different spellings of the same word equal: case, accents, digits of other
 * scripts, Arabic and Urdu letter variants. The word lists go through the same function,
 * so they can be written naturally.
 */
const DIGIT_ZEROS = [0x0660, 0x06f0, 0x0966, 0x09e6, 0xff10];
const LETTERS = {
  'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ٱ': 'ا', 'ى': 'ي', 'ی': 'ي', 'ئ': 'ي', 'ؤ': 'و', 'ة': 'ه', 'ہ': 'ه', 'ھ': 'ه', 'ۃ': 'ه', 'ك': 'ک', 'ں': 'ن', 'ۓ': 'ے',
  'ँ': 'ं', 'ঁ': 'ং', 'ß': 's', 'ø': 'o', 'æ': 'a', 'œ': 'o', 'ı': 'i',
  '’': "'", '‘': "'", '`': "'", '“': '"', '”': '"', '«': '"', '»': '"', '？': '?', '؟': '?', '！': '!', '，': ',', '،': ',', '；': ';', '؛': ';', '：': ':', '。': '.', '।': '.', '۔': '.', '（': '(', '）': ')', '\u3000': ' ', '\u00a0': ' ', '\u202f': ' ',
};
// Arabic vowel marks and tatweel, Hindi/Bengali dots under letters, zero-width characters, direction marks.
const DROPPED = /[\u064b-\u0655\u0670\u0640\u093c\u09bc\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/;

const seen = new Map(); // the same few characters come back all the time
function normChar(ch) {
  let out = seen.get(ch);
  if (out === undefined) { out = readChar(ch); if (seen.size < 5000) seen.set(ch, out); }
  return out;
}
function readChar(ch) {
  if (DROPPED.test(ch)) return '';
  if (LETTERS[ch]) return LETTERS[ch];
  const code = ch.codePointAt(0);
  if (code < 128) return ch.toLowerCase();
  for (const zero of DIGIT_ZEROS) if (code >= zero && code <= zero + 9) return String(code - zero);
  // Accents: "mañana" and "manana" are the same word. (Vowel signs of Indian scripts are kept.)
  const base = code < 0x0600 || (code >= 0x1e00 && code < 0x2000) ? ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '') : ch;
  const lower = base.toLowerCase();
  return [...lower].length === 1 ? (LETTERS[lower] || lower) : lower;
}

export const normalize = (s) => [...String(s).normalize('NFC')].map(normChar).join('');

/**
 * Text that can be searched in its normalized form while remembering the original, so a
 * date can be cut out and the rest used as a title exactly as it was typed.
 */
export class Tape {
  constructor(input) {
    this.original = [...String(input).normalize('NFC')];
    this.text = '';
    this.map = [];
    this.original.forEach((ch, i) => { for (const c of normChar(ch).split('')) { this.text += c; this.map.push(i); } });
    this.cut = new Array(this.original.length).fill(false);
  }

  /** Finds a pattern; unless fn returns false, cuts the match out. */
  take(re, fn = () => {}) {
    const m = re.exec(this.text);
    if (!m || !m[0] || fn(m.groups || {}, m) === false) return false;
    const end = m.index + m[0].length;
    const upTo = end < this.map.length ? this.map[end] : this.original.length; // takes ignored marks along
    for (let i = this.map[m.index]; i < upTo; i++) this.cut[i] = true;
    this.text = this.text.slice(0, m.index) + '\u0001'.repeat(m[0].length) + this.text.slice(end);
    return true;
  }

  /** After take(): also cuts joining words right before or after what was cut. */
  widen(before, after) {
    const cutBefore = () => {
      const at = this.text.search(/\s*\u0001/);
      if (at <= 0) return false;
      const m = before.exec(this.text.slice(0, at));
      return Boolean(m && m[0].trim()) && this.#remove(m.index, at);
    };
    const cutAfter = () => {
      const at = this.text.lastIndexOf('\u0001') + 1;
      if (!at) return false;
      const m = after.exec(this.text.slice(at));
      return Boolean(m && m[0].trim()) && this.#remove(at, at + m[0].length);
    };
    for (let i = 0; before && i < 2 && cutBefore(); i++);
    for (let i = 0; after && i < 2 && cutAfter(); i++);
  }

  #remove(start, end) {
    const upTo = end < this.map.length ? this.map[end] : this.original.length;
    for (let i = this.map[start]; i < upTo; i++) this.cut[i] = true;
    this.text = this.text.slice(0, start) + '\u0001'.repeat(end - start) + this.text.slice(end);
    return true;
  }

  /** What is left, as typed. */
  rest() {
    let out = '';
    this.original.forEach((ch, i) => { out += this.cut[i] ? ' ' : ch; });
    return out.replace(/\s+/g, ' ').trim();
  }
}

/** A group of a match on normalized text, as it was typed: names keep their capitals and accents. */
export function asTyped(text, m, name) {
  const value = m.groups?.[name];
  if (!value) return '';
  const tape = new Tape(text);
  const at = tape.text.indexOf(value, m.index);
  return at < 0 ? value : tape.original.slice(tape.map[at], tape.map[at + value.length - 1] + 1).join('').trim();
}
