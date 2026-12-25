/**
 * Common sense in front of the rules: "no, 4pm" corrects what was just said, "ok thanks" is
 * not a task, and a task that is already on the list isn't added twice.
 *
 * The word lists are per language and written naturally; everything else is shared by
 * english.js and multilang.js.
 */
import { normalize } from './normalize.js';

/** How long a time or a day on its own still belongs to the task before it. */
export const FOLLOW_UP_MS = 10 * 60_000;

/** Words that start a correction: "no, …", "I meant …", "make it …". */
export const FIX = {
  en: "no|nope|nah|oops|sorry|actually|wait|rather|i meant?|make (?:it|that)|change (?:it|that)(?: to)?|set (?:it|that)(?: to| for| at)?|it should be|should be|it'?s|it is|let'?s say|let'?s make it",
  es: 'no|perdón|perdona|mejor|en realidad|quise decir|quería decir|que sea|ponlo|cámbialo',
  fr: 'non|pardon|désolée?|plutôt|en fait|je voulais dire|mets(?:-le)?|change(?:-le)?',
  pt: 'não|desculpa|desculpe|melhor|na verdade|quis dizer|queria dizer|coloca|muda',
  de: 'nein|sorry|entschuldigung|doch|eigentlich|ich meinte|mach(?: es)?|lieber',
  id: 'bukan|tidak|eh|maaf|maksud saya|maksudku|jadikan|ganti|ubah',
  ru: 'нет|извини|прости|лучше|вернее|точнее|я имела? в виду|сделай|давай',
  ar: 'لا|عفوا|آسف|آسفة|بل|قصدت|أقصد|اجعلها|خليها',
  hi: 'नहीं|सॉरी|माफ़ करना|बल्कि|मेरा मतलब(?: था)?|कर दो',
  ur: 'نہیں|سوری|معاف کرنا|بلکہ|میرا مطلب(?: تھا)?|کر دو',
  bn: 'না|সরি|দুঃখিত|বরং|আমি বলতে চেয়েছি|আমার মানে|করে দাও',
  zh: '不对|不是|不|抱歉|我是说|我的意思是|改成|改为|改到|应该是',
  roman: 'nahi|nahin|nai|sorry|balke|mera matlab(?: tha)?|kar do|kr do',
};

/** Things people say that are not tasks, on top of each language's own "thanks", "yes" and "no". */
export const TALK = {
  es: 'm+|hm+|eh+|no sé|no lo sé|no estoy segur[oa]|nada|olvídalo|da igual|quizás?|tal vez|ja(?:ja)+|muy bien|está bien|bien|de acuerdo|claro|genial|perfecto|entendido|buenas noches',
  fr: 'hm+|euh+|je ne sais pas|je sais pas|pas sûre?|rien|laisse tomber|peu importe|peut-être|ha(?:ha)+|très bien|bien|ça marche|c\'est bon|parfait|compris|entendu|bonne nuit',
  pt: 'hm+|não sei|sei lá|não tenho certeza|nada|deixa pra lá|esquece|talvez|ha(?:ha)+|kk+|tudo bem|tudo certo|muito bem|legal|beleza|entendi|combinado|boa noite',
  de: 'hm+|äh+|ich weiß nicht|weiß nicht|keine ahnung|nicht sicher|nichts|egal|vergiss es|vielleicht|ha(?:ha)+|alles klar|in ordnung|sehr gut|gut|passt|klar|verstanden|gute nacht',
  id: 'hm+|nggak tahu|tidak tahu|gak tau|entahlah|belum yakin|tidak yakin|tidak ada|lupakan|mungkin|ha(?:ha)+|wk(?:wk)+|baiklah|baik|sip|mantap|paham|mengerti|selamat malam',
  ru: 'хм+|эм+|не знаю|не уверена?|ничего|неважно|забудь|может быть|наверное|ха(?:ха)+|понятно|ясно|понял|поняла|отлично|спокойной ночи',
  ar: 'همم+|لا أعرف|لا أدري|مش عارف|لست متأكد[اة]?|لا شيء|انس الأمر|ربما|هه+|مفهوم|فهمت|ممتاز|جيد|تصبح على خير',
  hi: 'हम्म+|पता नहीं|मालूम नहीं|कुछ नहीं|रहने दो|छोड़ो|शायद|हा(?:हा)+|शुभ प्रभात|शुभ रात्रि|बहुत बढ़िया|बढ़िया|बहुत अच्छा|समझ गया|समझ गई',
  ur: 'ہمم+|پتہ نہیں|معلوم نہیں|کچھ نہیں|رہنے دو|چھوڑو|شاید|ہا(?:ہا)+|بہت خوب|خوب|بہت اچھا|سمجھ گیا|سمجھ گئی|شب بخیر',
  bn: 'হুম+|জানি না|নিশ্চিত নই|কিছু না|থাক|বাদ দাও|হয়তো|হা(?:হা)+|সুপ্রভাত|শুভ রাত্রি|বেশ|দারুণ|বুঝেছি',
  zh: '嗯+|呃+|不知道|不确定|不清楚|没什么|没事|算了|也许|可能吧|哈(?:哈)+|不错|知道了|明白了|明白|好吧|很好|晚安',
  roman: 'hm+|pata nahi|pata nahin|maloom nahi|kuch nahi|rehne do|chhoro|choro|shayad|ha(?:ha)+|bohat khoob|bahut khoob|khoob|bahut badhiya|bohat acha|bahut accha|samajh gaya|samajh gayi|shab bakhair',
};

const EN_WORD = [
  'ok(?:ay)?|k+|alright|all right|fine|sure|cool|nice|great|good|awesome|perfect|wonderful|amazing|brilliant|sweet|neat|lovely|excellent|fantastic|super|wow|yay|oh|ah+|aha|hm+|um+|uh+|er+|huh|lol|ha(?:ha)+|he(?:he)+|nice one|good one|well done|good ?night|night',
  "you(?:'?re| are) (?:the best|awesome|great|amazing)|yes|yeah|yep|yup|no|nope|nah|please|got it|i see|makes sense|understood|noted|right|exactly|indeed|true|same|me too|will do|sounds good|never ?mind|nvm|forget it|nothing(?: else)?|no worries|no problem|np|bye|goodbye|see you|later|maybe(?: later)?|not now",
  "that'?s (?:great|good|fine|all|it|ok(?:ay)?|right|nice|cool|perfect)|that is (?:all|it|fine|great)|(?:very|so|really|pretty) (?:good|nice|great|cool)",
  "(?:i'?m |i am )?not (?:so |too |really )?sure(?: yet| really)?|i (?:don'?t|do not) know|i dunno|dunno|idk|no idea|let me think|i'?ll think about it|we'?ll see",
].join('|');
const EN_THANKS = "thanks?(?: a lot| so much| again)?|thank you(?: so much| very much)?|thank u|thx|ty|cheers|much appreciated|appreciate it|you'?re welcome";
const EN_ALL = new RegExp(`^(?:(?:${EN_WORD}|${EN_THANKS})[\\s,.!…]*)+$`, 'i');
const EN_HAS_THANKS = new RegExp(`(?:^|[\\s,.!])(?:${EN_THANKS})(?:$|[\\s,.!])`, 'i');
/** Feelings and opinions: "I love milk", "I'm tired". */
const EN_REMARK = /^(?:i (?:really |just |do |also |kinda |kind of )*(?:love|like|hate|enjoy|adore|miss|prefer|dislike)\b(?! to\b).+|i(?:'m| am) (?:so |very |really |a bit |a little |too |just |quite )*(?:tired|happy|sad|bored|hungry|fine|good|great|ok(?:ay)?|exhausted|sleepy|stressed|excited|sorry|glad|confused|lost|back|here|home)|i feel .+|(?:it|that|this)(?:'s| is| was) (?:so |very |really |pretty )*(?:great|good|nice|cool|fun|funny|bad|sad|weird|strange|awesome|amazing|interesting))$/i;

/** English small talk: 'thanks', 'talk' or null. A message with a day or a time in it is never small talk. */
export function englishTalk(text) {
  const s = String(text).replace(/[’‘]/g, "'").replace(/[\s.!?…]+$/u, '').trim();
  if (!s) return null;
  if (EN_ALL.test(s)) return EN_HAS_THANKS.test(s) ? 'thanks' : 'talk';
  return EN_REMARK.test(s) ? 'talk' : null;
}

const key = (words) => words.join(' ');

/**
 * A task that is already on the list under the same name.
 *   { task }        the same thing again: add nothing
 *   { task, fill }  the same thing with a day or a time it didn't have: set those
 * Only open tasks count; doing something again after it is done is normal.
 */
export function twinOf(tasks, wordsOf, input) {
  const name = key(wordsOf(input.title));
  if (!name || input.repeat) return null;
  const same = tasks.filter((t) => t.status === 'pending' && !t.repeat && key(wordsOf(t.title)) === name);
  if (!same.length) return null;
  const { dueDate = null, dueTime = null } = input;
  if (!dueDate) return dueTime ? null : { task: same[0] };
  const exact = same.find((t) => t.dueDate === dueDate && (!dueTime || t.dueTime === dueTime));
  if (exact) return { task: exact };
  const open = same.find((t) => (t.dueDate === dueDate && !t.dueTime) || !t.dueDate);
  return open ? { task: open, fill: { dueDate, ...(dueTime ? { dueTime } : {}) } } : null;
}

/**
 * Things said about the whole day, not about one task:
 *   sick  "I'm sick today": today's tasks can wait
 *   plan  "plan my day", "what should I do first?"
 * The whole message has to be one of these sentences, in any of the languages, so that
 * "call the doctor, I'm sick" is still a task. Written naturally; matched in normalized form.
 */
const DAY = {
  today: "today|hoy|aujourd'?hui|hoje|heute|hari ini|сегодня|اليوم|आज|آج|আজ|今天|aaj|aj",
  sick: [
    "i(?:'?m| am)(?: (?:really|so|very|quite|a bit|a little|too|feeling))* (?:sick|ill|unwell|poorly|not (?:feeling )?(?:so |very |too )?(?:well|good|great)|under the weather|down with (?:a |the )?(?:flu|cold|fever))",
    "i(?: really| just)? (?:feel|am feeling|'?m feeling)(?: (?:really|so|very|quite|a bit))* (?:sick|ill|unwell|awful|terrible|rough)",
    "i (?:don'?t|do not) feel (?:so |very |too )?(?:well|good|great)",
    "i(?:'?ve| have)(?: got)? (?:a |the )?(?:flu|fever|cold|migraine|stomach bug)",
    "(?:i(?:'?m| am) )?(?:calling|called) in sick|(?:i need |i(?:'?m| am) taking )?a sick day|sick day|(?:please )?clear my day|i can'?t do anything",
    'estoy (?:muy )?(?:enferm[oa]|mal(?:it[oa])?|resfriad[oa])|me siento (?:muy )?mal|no me siento bien|me encuentro mal|tengo (?:gripe|fiebre)',
    "je suis malade|je ne me sens pas (?:très )?bien|je me sens mal|j'ai (?:la grippe|de la fièvre)",
    'estou doente|tô doente|não me sinto bem|não estou bem|estou mal|estou com (?:gripe|febre)',
    "ich bin krank|ich bin erkältet|mir geht es nicht gut|mir geht'?s nicht gut|ich fühle mich (?:nicht gut|krank|schlecht)|ich habe (?:grippe|fieber)",
    '(?:saya|aku) (?:lagi |sedang )?sakit|(?:lagi|sedang) sakit|(?:saya |aku )?(?:tidak|nggak|gak) enak badan|(?:saya|aku) demam',
    'я заболела?|я болею|я больна?|я болен|мне плохо|я плохо себя чувствую|плохо себя чувствую|у меня (?:температура|грипп)|я простудил(?:ся|ась)',
    'أنا مريضة?|أنا تعبانة?|لست بخير|مش كويسة?|أشعر بالمرض|عندي (?:حمى|انفلونزا|إنفلونزا)',
    'मैं बीमार हूँ|मैं बीमार हूं|मेरी तबीयत (?:ख़राब|खराब) है|(?:मेरी )?तबीयत ठीक नहीं(?: है)?|मुझे बुखार है',
    'میں بیمار ہوں|میری طبیعت خراب ہے|(?:میری )?طبیعت ٹھیک نہیں(?: ہے)?|مجھے بخار ہے',
    'আমি অসুস্থ|আমার শরীর খারাপ|(?:আমার )?শরীর (?:ভালো|ভাল) নেই|আমার জ্বর(?: হয়েছে)?',
    '我生病了|我病了|我不舒服|身体不舒服|我发烧了|我感冒了',
    '(?:main|mein|mai) (?:bimar|bimaar|beemar) (?:hun|hoon|hu)|meri tabiyat kharab hai|(?:meri )?tabiyat (?:theek|thik) (?:nahi|nahin)(?: hai)?|mujhe bukhar hai',
  ].join('|'),
  plan: [
    "(?:(?:please|can you|could you) )?(?:plan|organi[sz]e|sort out|sort) (?:my day|the day|my today|today)(?: for me)?(?: please)?|(?:help me )?plan(?: my day)?|make (?:me )?a plan(?: for today| for the day)?",
    "what (?:should|do|shall|can) i do (?:first|now|next)|where (?:do|should|shall) i start|what(?:'s| is) the (?:best )?(?:plan|order)(?: for (?:today|the day))?|what comes first",
    'planifica mi día|organiza mi día|planea mi día|qué hago primero|por dónde empiezo|qué debo hacer primero',
    'planifie ma journée|organise ma journée|par quoi je commence|par où commencer|que dois-je faire en premier',
    'planeja o meu dia|planeje (?:o )?meu dia|organiza o meu dia|organize (?:o )?meu dia|por onde começo|o que faço primeiro',
    'plane meinen tag|plan meinen tag|organisiere meinen tag|womit fange ich an|womit soll ich anfangen|was soll ich zuerst (?:machen|tun)',
    'rencanakan hari (?:saya|ku)|rencanakan hariku|atur hari (?:saya|ku)|atur hariku|mulai dari mana|apa yang harus (?:saya|aku) kerjakan (?:dulu|dahulu)',
    'спланируй мой день|распланируй мой день|составь план на день|с чего (?:мне )?начать|что (?:мне )?(?:с)?делать сначала',
    'خطط يومي|نظم يومي|رتب يومي|بماذا أبدأ|من أين أبدأ|ماذا أفعل أولا',
    'मेरा दिन प्लान करो|मेरे दिन की योजना बनाओ|आज का प्लान बनाओ|पहले क्या करूँ|पहले क्या करूं|कहाँ से शुरू करूँ|कहां से शुरू करूं',
    'میرا دن پلان کرو|میرے دن کا منصوبہ بناؤ|آج کا پلان بناؤ|پہلے کیا کروں|کہاں سے شروع کروں',
    'আমার দিন পরিকল্পনা করো|আজকের পরিকল্পনা করো|আজকের প্ল্যান করো|আগে কী করব|আগে কি করব|কোথা থেকে শুরু করব',
    '安排我的一天|规划我的一天|计划我的一天|帮我安排今天|帮我计划今天|我先做什么|先做什么|从哪里开始',
    'mera din plan (?:karo|kar do)|aaj ka plan banao|pehle kya (?:karun|karoon|karu)|kahan se shuru (?:karun|karoon|karu)',
  ].join('|'),
};
/** normalize() for a pattern, leaving its escapes alone (the same as multilang.js does for its word lists). */
const norm = (source) => source.replace(/\\[pP]\{[^}]*\}|\\.|[^\\]+/g, (m) => (m[0] === '\\' ? m : normalize(m)));
const around = (words) => new RegExp(`^(?:(?:${norm(DAY.today)})[\\s,]*)?(?:${norm(words)})(?:[\\s,]*(?:${norm(DAY.today)}))?$`, 'u');
const DAY_RE = { sick: around(DAY.sick), plan: around(DAY.plan) };

/** 'sick', 'plan' or null. */
export function dayIntent(text) {
  const s = normalize(String(text ?? '')).replace(/[\s.!?…]+$/u, '').replace(/^[\s,¿¡]+/u, '').replace(/\s+/g, ' ');
  if (!s || s.length > 80) return null;
  return DAY_RE.sick.test(s) ? 'sick' : DAY_RE.plan.test(s) ? 'plan' : null;
}
