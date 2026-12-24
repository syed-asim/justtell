import { es, fr, pt, de, id } from './latin.js';
import { ru } from './cyrillic.js';
import { ar, ur } from './arabic.js';
import { hi, bn, roman } from './indic.js';
import { zh } from './chinese.js';

/** Words and phrases per language. `roman` is Hindi/Urdu typed in Latin letters. */
export const PACKS = { es, fr, pt, de, id, ru, ar, ur, hi, bn, zh, roman };
