/**
 * The server's part, inside the page, for a preview that needs no server (EXPO_PUBLIC_PREVIEW=1,
 * see tools/make-preview.mjs). Accounts live in this browser only. It uses the same merge and
 * message code as the real server, and has none of its protection: never use it for anything real.
 */
import { ApiError, checkOp, createReplica, keyOf, mergeOp, replyId, runMessage, type Api, type Context, type DataRecord, type Op, type User } from '@justtell/core';

type Stored = DataRecord & { rev: number };
interface Account { user: User; rev: number; records: Record<string, Stored> }
interface World { accounts: Record<string, Account>; sessions: Record<string, string>; codes: Record<string, { to: string; code: string }> }
type Page = typeof globalThis & { previewOffline?: boolean };

const KEY = 'jt.server';
const page = globalThis as Page;
const read = (): World => { try { return JSON.parse(localStorage.getItem(KEY) || '') as World; } catch { return { accounts: {}, sessions: {}, codes: {} }; } };
const write = (w: World) => { try { localStorage.setItem(KEY, JSON.stringify(w)); } catch { /* private window */ } };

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
    // `ai` only picks the look here: messages are read by the rules, in the page. Offline shows the plain look.
    config: () => request(() => ({ google: false, email: true, phone: true, dev: true, ai: true })),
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
      const { id, text, context, language, locale, since, ops } = input as { id: string; text: string; context: Context; language: string; locale: string | null; since: number; ops: Op[] };
      const a = mine(w);
      const rejected = store(a, ops);
      save();
      const done = a.records[keyOf('message', replyId(id))];
      if (done) return { ...news(a, since, rejected), reply: { id: replyId(id), ...done.data.body }, context };
      const replica = createReplica({ language });
      replica.load(Object.values(a.records).filter((r) => r.kind !== 'message'));
      const result = runMessage({ replica, id, text, context, locale });
      store(a, result.ops);
      return { ...news(a, since, rejected), reply: result.reply, context: result.context };
    }),
  };
}
