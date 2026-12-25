/**
 * The server's part, inside the page, for a preview that needs no server (EXPO_PUBLIC_PREVIEW=1,
 * see tools/make-preview.mjs). Accounts live in this browser only. It uses the same merge and
 * message code as the real server, and has none of its protection: never use it for anything real.
 */
import { ApiError, MAX_FOUND, addDays, checkOp, createReplica, formatTime, generateId, hasFixedTime, keyOf, mergeOp, planScope, replyId, runMessage, toDateKey, toTimeKey, todayKey, translate, type Action, type Api, type Context, type DataRecord, type Op, type Task, type User } from '@justtell/core';

type Stored = DataRecord & { rev: number };
interface Account { user: User; rev: number; records: Record<string, Stored> }
interface World { accounts: Record<string, Account>; sessions: Record<string, string>; codes: Record<string, { to: string; code: string }> }
type Page = typeof globalThis & { previewOffline?: boolean };

const KEY = 'jt.server';
const page = globalThis as Page;
const read = (): World => { try { return JSON.parse(localStorage.getItem(KEY) || '') as World; } catch { return { accounts: {}, sessions: {}, codes: {} }; } };
const write = (w: World) => { try { localStorage.setItem(KEY, JSON.stringify(w)); } catch { /* private window */ } };

/*
 * A stand-in for the model, so the preview can show a plan for the day and a sick day. It is
 * not a model and understands nothing: it spreads what has no time over the hours that are
 * left, and fills a fixed sample message. A real server asks a real model instead.
 */
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

function samplePlan(tasks: Task[], now: Date): Action[] {
  const { due, free } = planScope(tasks, now);
  const taken = due.filter(hasFixedTime).map((x) => minutes(x.dueTime!));
  let at = Math.max(9 * 60, Math.ceil((minutes(toTimeKey(now)) + 30) / 30) * 30);
  const actions: Action[] = [];
  for (const task of free.slice(0, 8)) {
    while (taken.some((m) => Math.abs(m - at) < 60)) at += 30;
    if (at > 20 * 60) break;
    actions.push({ do: 'move', id: task.id, time: clock(at) });
    taken.push(at);
    at += 90;
  }
  return actions;
}

const SAMPLE_MESSAGE: Record<string, string> = {
  en: 'Hello, I’m not well today and can’t make it to “{title}” at {time}. Could we find another time? Thank you.',
  es: 'Hola, hoy no me encuentro bien y no podré ir a «{title}» a las {time}. ¿Podríamos buscar otro momento? Gracias.',
  fr: 'Bonjour, je ne me sens pas bien aujourd’hui et je ne pourrai pas venir à « {title} » à {time}. Pourrions-nous trouver un autre moment ? Merci.',
  pt: 'Olá, hoje não estou bem e não vou conseguir ir a “{title}” às {time}. Podemos marcar outro horário? Agradeço desde já.',
  de: 'Hallo, mir geht es heute nicht gut und ich schaffe „{title}“ um {time} leider nicht. Können wir einen anderen Termin finden? Vielen Dank.',
  id: 'Halo, hari ini saya kurang sehat dan tidak bisa datang ke “{title}” pukul {time}. Bisakah kita cari waktu lain? Terima kasih.',
  ru: 'Здравствуйте, сегодня я плохо себя чувствую и не смогу прийти на «{title}» в {time}. Можно перенести на другое время? Спасибо.',
  ar: 'مرحبًا، لست بخير اليوم ولن أتمكن من حضور «{title}» في {time}. هل يمكن أن نجد وقتًا آخر؟ شكرًا لك.',
  hi: 'नमस्ते, आज मेरी तबीयत ठीक नहीं है, इसलिए {time} पर “{title}” के लिए आना संभव नहीं होगा। क्या हम कोई और समय तय कर सकते हैं? धन्यवाद।',
  ur: 'السلام علیکم، آج میری طبیعت ٹھیک نہیں ہے، اس لیے {time} پر ”{title}“ کے لیے آنا ممکن نہیں ہوگا۔ کیا ہم کوئی اور وقت طے کر سکتے ہیں؟ شکریہ۔',
  bn: 'নমস্কার, আজ আমার শরীর ভালো নেই, তাই {time}-এ “{title}”-এ আসা সম্ভব হবে না। আমরা কি অন্য কোনো সময় ঠিক করতে পারি? ধন্যবাদ।',
  zh: '您好，我今天身体不舒服，{time}的“{title}”去不了了。可以另约时间吗？谢谢。',
};

function sampleSickDay(tasks: Task[], now: Date, language: string): Action[] {
  const today = tasks.filter((x) => x.status === 'pending' && x.dueDate === todayKey(now) && !x.repeat);
  const tomorrow = toDateKey(addDays(now, 1));
  const text = SAMPLE_MESSAGE[language] || SAMPLE_MESSAGE.en!;
  return [
    ...today.filter((x) => !hasFixedTime(x)).map((x): Action => ({ do: 'move', id: x.id, date: tomorrow })),
    ...today.filter((x) => hasFixedTime(x) && !x.draft).slice(0, 3).map((x): Action => ({ do: 'draft', id: x.id, text: text.replace('{title}', x.title).replace('{time}', formatTime(x.dueTime!)) })),
  ];
}

/**
 * A stand-in for reading a text: it is taken sentence by sentence, and each sentence that
 * names a day and that the rules would make a task of is offered, with that sentence as the
 * words it came from. A text of one sentence is offered as the rules read it. A real server
 * gives the whole text to a model, which also understands what the rules can't.
 */
export function sampleRead(text: string, language: string, locale: string | null = null): Action[] {
  const found: Action[] = [];
  const sentences = text.split(/(?<=[.!?۔।])\s+|(?<=[。！？])|\n+/u).map((s) => s.trim()).filter(Boolean).slice(0, 40);
  for (const said of sentences) {
    const replica = createReplica({ language });
    runMessage({ replica, id: generateId(), text: said, context: null, locale });
    for (const task of replica.engine.getTasks()) {
      if (sentences.length > 1 && !task.dueDate && !task.repeat) continue;
      const guessed = task.guessed.filter((g): g is 'date' | 'time' => g === 'date' || g === 'time');
      found.push({ do: 'add', title: task.title, date: task.dueDate, time: task.dueTime, repeat: null, said, ...(guessed.length ? { guessed } : {}) });
    }
  }
  return found.slice(0, MAX_FOUND);
}

/** The preview can't see a photo. It answers as if the photo showed this note; the last line as if it was hard to read. */
export const SAMPLE_NOTE: Record<string, string> = {
  en: 'Send the signed form on Friday. Book the hall for Saturday at 6 PM. Bring the invoices tomorrow.',
  es: 'Envía el formulario firmado el viernes. Reserva la sala para el sábado a las 18:00. Trae las facturas mañana.',
  fr: 'Envoyer le formulaire signé vendredi. Réserver la salle samedi à 18h. Apporter les factures demain.',
  pt: 'Enviar o formulário assinado na sexta-feira. Reservar a sala no sábado às 18h. Trazer as faturas amanhã.',
  de: 'Das unterschriebene Formular am Freitag schicken. Den Saal für Samstag um 18 Uhr buchen. Die Rechnungen morgen mitbringen.',
  id: 'Kirim formulir yang sudah ditandatangani hari Jumat. Pesan aula untuk hari Sabtu jam 6 sore. Bawa faktur besok.',
  ru: 'Отправить подписанную форму в пятницу. Забронировать зал на субботу в 18:00. Принести счета завтра.',
  ar: 'أرسل النموذج الموقّع يوم الجمعة. احجز القاعة يوم السبت الساعة 6 مساءً. أحضر الفواتير غدًا.',
  hi: 'शुक्रवार को हस्ताक्षर किया हुआ फ़ॉर्म भेजना है। शनिवार शाम 6 बजे के लिए हॉल बुक करना है। कल बिल लाने हैं।',
  ur: 'جمعے کو دستخط شدہ فارم بھیجنا ہے۔ ہفتے کی شام 6 بجے کے لیے ہال بُک کرنا ہے۔ کل بل لانے ہیں۔',
  bn: 'শুক্রবার সই করা ফর্ম পাঠাতে হবে। শনিবার সন্ধ্যা ৬টায় হল বুক করতে হবে। আগামীকাল বিলগুলো আনতে হবে।',
  zh: '周五把签好的表格发过去。周六下午6点订会议厅。明天把发票带来。',
};

export function sampleFromPhoto(language: string, locale: string | null = null): Action[] {
  const found = sampleRead(SAMPLE_NOTE[language] || SAMPLE_NOTE.en!, SAMPLE_NOTE[language] ? language : 'en', locale);
  const last = found.at(-1);
  if (found.length > 1 && last?.do === 'add') last.unsure = true;
  return found;
}

/** What the sample recording "says": the example sentences, one after the other. */
let spoken = 0;

export function createPreviewBackend(getToken: () => string | null): Api {
  // The other phone on the page changed something: look, as an app does when it's opened.
  page.addEventListener?.('storage', (e) => { if (e.key === KEY) document.dispatchEvent(new Event('visibilitychange')); });

  /** Runs like a request: takes a moment, fails without a connection, returns copies. */
  async function request<T>(fn: (w: World, save: () => void) => T): Promise<T> {
    await new Promise((r) => setTimeout(r, 180));
    if (page.previewOffline) throw new ApiError('offline');
    const w = read();
    let changed = false;
    const result = fn(w, () => { changed = true; });
    if (changed) write(w);
    return JSON.parse(JSON.stringify(result)) as T;
  }
  const mine = (w: World): Account => {
    const account = w.accounts[w.sessions[getToken() || ''] || ''];
    if (!account) throw new ApiError('signed_out', 401);
    return account;
  };
  const store = (a: Account, ops: Op[]) => {
    const rejected: string[] = [];
    for (const raw of ops) {
      let op: Op;
      try { op = checkOp(raw); } catch { rejected.push(raw.id); continue; }
      const key = keyOf(op.kind, op.rid);
      a.records[key] = { ...mergeOp(a.records[key], op), rev: ++a.rev };
    }
    return rejected;
  };
  const news = (a: Account, since: number, rejected: string[]) => ({
    rev: a.rev, more: false, serverTime: Date.now(), rejected,
    records: Object.values(a.records).filter((r) => r.rev > since).map(({ rev: _, ...r }) => r),
  });

  return {
    // No model is connected here: messages are read by the rules, in the page, and stand-ins (above) make the plan and the sick day, read a text or a photo, and "hear" a recording. Offline shows the plain look.
    config: () => request(() => ({ google: false, email: true, phone: true, dev: true, ai: true, voice: true, photo: true })),
    startCode: (to) => request((w, save) => {
      const text = to.trim().toLowerCase();
      const phone = text.replace(/[\s().-]/g, '');
      const address = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text) ? text : /^\+\d{8,15}$/.test(phone) ? phone : null;
      if (!address) throw new ApiError('bad_destination', 400);
      const challengeId = crypto.randomUUID();
      const code = String(Math.floor(Math.random() * 1e6)).padStart(6, '0');
      w.codes = { [challengeId]: { to: address, code } };
      save();
      return { challengeId, to: address, resendIn: 15, devCode: code };
    }),
    verifyCode: (challengeId, code) => request((w, save) => {
      const c = w.codes[challengeId];
      if (!c) throw new ApiError('code_expired', 400);
      if (c.code !== code) throw new ApiError('wrong_code', 400);
      const isNew = !w.accounts[c.to];
      const account = (w.accounts[c.to] ??= { rev: 0, records: {}, user: { id: crypto.randomUUID(), name: null, google: false, email: c.to.includes('@') ? c.to : null, phone: c.to.includes('@') ? null : c.to } });
      const token = crypto.randomUUID();
      w.sessions[token] = c.to;
      w.codes = {};
      save();
      return { token, user: account.user, isNew };
    }),
    google: () => Promise.reject(new ApiError('google', 422)),
    me: () => request((w) => ({ user: mine(w).user })),
    updateMe: ({ name }) => request((w, save) => { const a = mine(w); a.user.name = name?.trim() || a.user.name; save(); return { user: a.user }; }),
    signOut: () => request((w, save) => { delete w.sessions[getToken() || '']; save(); return {}; }),
    deleteAccount: () => request((w, save) => {
      const address = w.sessions[getToken() || ''];
      if (address) { delete w.accounts[address]; for (const [t, a] of Object.entries(w.sessions)) if (a === address) delete w.sessions[t]; save(); }
      return {};
    }),
    exportData: () => request((w) => Object.values(mine(w).records)),
    sync: ({ since, ops }) => request((w, save) => { const a = mine(w); const rejected = store(a, ops); if (ops.length) save(); return news(a, since, rejected); }),
    message: (input) => request((w, save) => {
      const { id, text, context, language, locale, since, ops, about } = input as { id: string; text: string; context: Context; language: string; locale: string | null; since: number; ops: Op[]; about?: string | null };
      const a = mine(w);
      const rejected = store(a, ops);
      save();
      const done = a.records[keyOf('message', replyId(id))];
      if (done) return { ...news(a, since, rejected), reply: { id: replyId(id), ...done.data.body }, context };
      const run = (propose: Parameters<typeof runMessage>[0]['propose'] = null) => {
        const replica = createReplica({ language });
        replica.load(Object.values(a.records).filter((r) => r.kind !== 'message'));
        return { ...runMessage({ replica, id, text, context, locale, propose, about }), tasks: replica.engine.getTasks() };
      };
      let result = run();
      // About the whole day: offered, as a server with a model would, from the stand-in above.
      if (result.intent) {
        const actions = result.intent === 'plan' ? samplePlan(result.tasks, new Date()) : sampleSickDay(result.tasks, new Date(), result.reply.lang);
        if (actions.length) result = run({ kind: result.intent, actions });
      }
      store(a, result.ops);
      return { ...news(a, since, rejected), reply: result.reply, context: result.context };
    }),
    plan: () => request((w) => {
      const replica = createReplica();
      replica.load(Object.values(mine(w).records).filter((r) => r.kind !== 'message'));
      const actions = samplePlan(replica.engine.getTasks(), new Date());
      return { offer: actions.length ? { kind: 'plan' as const, say: '', actions } : null };
    }),
    voice: ({ language }) => request((w) => { mine(w); return { text: translate(language, `ex.${(spoken++ % 3) + 1}`) }; }),
    read: (body) => request((w) => {
      mine(w);
      const actions = 'image' in body ? sampleFromPhoto(body.language, body.locale) : sampleRead(body.text, body.language, body.locale);
      return { read: true, offer: actions.length ? { kind: 'found' as const, actions } : null };
    }),
  };
}
