/** Works out which language a message is written in. */
import { normalize } from './normalize.js';

const count = (s, re) => (s.match(re) || []).length;

/** Common words that give a language away. A word used by several of them counts for less. */
const HINTS = {
  en: 'yes no the a an to my me i at on in for with of and is are it do does what which when how show list have need must should tomorrow today tonight every remind call buy pay send delete move mark done task tasks next week month monday tuesday wednesday thursday friday saturday sunday morning evening night cancel finish add remember before after am pm please hi hello thanks undo help from by this that weekly daily mon tue tues wed thu thur thurs fri sat sun',
  es: 'no si el la los las un una de del en y a que para con mi por mañana hoy pasado noche tarde recuerdame recordar llamar comprar pagar tengo tareas tarea cada todos dias lunes martes miercoles jueves viernes sabado domingo borra elimina mueve cambia marca hecho hecha termine cuales cual muestra semana proximo proxima hola gracias ayuda deshacer urgente antes hacer enviar ir manana es',
  fr: 'le la les un une de du des et a au aux que pour avec mon ma mes demain aujourd hui soir matin rappelle moi appeler acheter payer dois faire taches tache chaque tous jours lundi mardi mercredi jeudi vendredi samedi dimanche supprime deplace reporte marque termine fini fait quelles quoi est ce montre semaine prochain prochaine bonjour salut merci aide annule envoyer avant ai j d l apres en retard',
  pt: 'o a os as um uma de do da dos em no na e que para com meu minha amanha hoje noite tarde manha me lembre lembra ligar comprar pagar tenho tarefas tarefa cada todos dias segunda terca quarta quinta sexta feira sabado domingo apague apagar exclua mova mude adie marque feito feita terminei quais qual mostre semana proxima proximo ola oi obrigado obrigada ajuda desfazer nao preciso enviar as depois antes',
  de: 'der die das den dem ein eine einen und zu zum zur im am um mit fur mein meine ordnung klar alles sehr gut morgen heute abend fruh ubermorgen erinnere mich an anrufen kaufen bezahlen muss ich aufgaben aufgabe jeden jede tag montag dienstag mittwoch donnerstag freitag samstag sonntag losche verschiebe auf markiere als erledigt fertig was welche zeig woche nachste hallo danke hilfe uhr ist steht an nicht vergessen vorher',
  id: 'yang di ke dari untuk dengan dan saya aku besok lusa hari ini malam pagi siang sore ingatkan telepon menelepon beli bayar harus tugas setiap senin selasa rabu kamis jumat sabtu minggu hapus pindahkan tunda tandai selesai sudah apa tampilkan depan halo terima kasih bantuan jam pukul tolong jangan lupa ada kirim sebelum',
  roman: 'kal aaj aj parson parso ko ka ki ke hai hain mujhe mujhay mjhe yaad yad dilana dilao karna karni krna karo kar kr baje bajay subah shaam sham raat dopahar har roz peer mangal budh jumerat jumma hafta hafte mahine kya kaun konsa kaunsa kitne dikhao batao lena leni dena deni jana aur mein mera meri mere wala wali se tak shukriya nahi haan hatao gaya gayi agle ghante baad pehle zaroori zaruri kaam',
};
/** Letters that mostly appear in one of them. */
const LETTERS = [['es', /[ñ¿¡]/u], ['pt', /[ãõ]/u], ['de', /[ßäöü]/u], ['fr', /[œêùûîë]|\b(?:j|l|d|qu|c|n|s)['’]/iu]];
const WORDS = new Map();
for (const [lang, list] of Object.entries(HINTS)) for (const w of list.split(' ')) { if (!WORDS.has(w)) WORDS.set(w, new Set()); WORDS.get(w).add(lang); }

/**
 * @returns {{ lang: string, replyLang: string }} `lang` picks the word lists ("roman" is Hindi or
 * Urdu in Latin letters); `replyLang` is the language to answer in.
 */
export function detectLanguage(text, appLanguage = 'en') {
  const both = (lang) => ({ lang, replyLang: lang });
  const latin = count(text, /\p{Script=Latin}/gu);
  const scripts = [
    ['zh', 3 * count(text, /\p{Script=Han}/gu)], ['ar', count(text, /\p{Script=Arabic}/gu)], ['hi', count(text, /\p{Script=Devanagari}/gu)],
    ['bn', count(text, /\p{Script=Bengali}/gu)], ['ru', count(text, /\p{Script=Cyrillic}/gu)],
  ].sort((a, b) => b[1] - a[1]);
  const [script, letters] = scripts[0];
  // English words in the middle of a Hindi or Arabic sentence are normal.
  if (letters > 0 && letters * 3 >= latin) {
    if (script !== 'ar') return both(script);
    if (/[ٹڈڑںےۓگچپہھیک]/u.test(text)) return both('ur');
    return both(appLanguage === 'ur' && !/[ةىأإكي]/u.test(text) ? 'ur' : 'ar');
  }

  const appIsLatin = Object.hasOwn(HINTS, appLanguage);
  const home = appLanguage === 'hi' || appLanguage === 'ur' ? 'roman' : appIsLatin ? appLanguage : 'en';
  const scores = Object.fromEntries(Object.keys(HINTS).map((l) => [l, 0]));
  for (const w of normalize(text).split(/[^\p{L}]+/u)) {
    const langs = WORDS.get(w);
    if (langs) for (const l of langs) scores[l] += langs.size === 1 ? 2 : 1 / langs.size;
  }
  for (const [lang, re] of LETTERS) if (re.test(text)) scores[lang] += 2;
  if (home !== 'roman') scores.roman *= 0.75;
  scores[home] += 1.25; // short or unclear messages are in the language the app is set to
  const lang = Object.keys(scores).reduce((best, l) => (scores[l] > scores[best] ? l : best), home);
  // Nothing to tell a language by (a button, a number, an emoji): the answer is in the app's language.
  if (lang === 'roman' || !/\p{L}/u.test(text)) return { lang, replyLang: appLanguage };
  return both(lang);
}
