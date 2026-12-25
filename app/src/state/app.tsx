/** Everything the screens share: who is signed in, their data, the language and the look. */
import NetInfo from '@react-native-community/netinfo';
import { reloadAppAsync } from 'expo';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { AppState, I18nManager, Platform } from 'react-native';
import { ApiError, createClient, isRTL, setLocale, translate, type Api, type Client, type Language, type SignIn, type User } from '@justtell/core';
import { clearReminders } from '../reminders';
import { createBackend } from './backend';
import { deviceLanguage, deviceName, localeFor, timeZone } from './device';
import { googleForget, googleIdToken } from './google';
import { kv } from './kv';
import { loadSession, saveSession, type Session } from './session';
import { openStorage } from './storage';

export type Phase = 'loading' | 'signedOut' | 'needsName' | 'ready';
export type ThemeChoice = 'system' | 'light' | 'dark';
export type Translate = (key: string, params?: Record<string, string | number | null | undefined>) => string;

export interface AppValue {
  phase: Phase; user: User | null; client: Client | null; api: Api;
  /** Signed out by the server: signing in again on top of the data on this phone. */
  again: boolean; startAgain(): void; cancelAgain(): void;
  language: Language; setLanguage(language: Language): void; rtl: boolean; t: Translate; errorText(e: unknown): string;
  theme: ThemeChoice; setTheme(theme: ThemeChoice): void;
  /** The server has a model to help with messages. Only changes how the first screen looks; nothing about the model is known here. */
  ai: boolean;
  /** The server can turn a recording into text, and its model can read a photo. Remembered like `ai`. */
  voice: boolean; photo: boolean;
  finishSignIn(result: SignIn): Promise<void>; signInWithGoogle(): Promise<boolean>;
  rename(name: string): Promise<void>; signOut(): Promise<void>; deleteAccount(): Promise<void>;
}

const Context = createContext<AppValue | null>(null);
export const useApp = (): AppValue => { const v = useContext(Context); if (!v) throw new Error('useApp outside AppProvider'); return v; };

const KNOWN_ERRORS = new Set(['wrong_code', 'code_expired', 'too_many', 'bad_destination', 'phone_country', 'phone_off', 'email_off', 'send_failed', 'google_failed', 'name']);
const CHECK_EVERY = 60_000;
// Only "is there a connection" is used; by default this library would also keep asking a Google address.
NetInfo.configure({ reachabilityShouldRun: () => false });

export function AppProvider({ children }: { children: ReactNode }) {
  const [phase, setPhase] = useState<Phase>('loading');
  const [session, setSession] = useState<Session | null>(null);
  const [client, setClient] = useState<Client | null>(null);
  const [again, setAgain] = useState(false);
  const [chosen, setChosen] = useState<Language | null>(() => kv.get('language') as Language | null);
  const [theme, setThemeState] = useState<ThemeChoice>(() => (kv.get('theme') as ThemeChoice | null) || 'system');
  const [server, setServer] = useState(() => ({ ai: kv.get('ai') === '1', voice: kv.get('voice') === '1', photo: kv.get('photo') === '1' }));
  const { ai, voice, photo } = server;
  const current = useRef<Session | null>(null);
  const api = useMemo(() => createBackend(() => current.current?.token ?? null), []);

  // The language is part of the synced settings; before signing in it is the phone's.
  const synced = useSyncExternalStore(client?.onChange ?? noSubscribe, () => client?.settings().language ?? null, () => null);
  const language = synced || chosen || deviceLanguage();
  setLocale(localeFor(language));
  const rtl = isRTL(language);

  const keep = useCallback(async (next: Session | null) => { current.current = next; setSession(next); await saveSession(next); }, []);

  const openAccount = useCallback(async (s: Session) => {
    const next = createClient({
      storage: openStorage(), api, language: (kv.get('language') as Language | null) || deviceLanguage(), timeZone,
      locale: () => localeFor(next.settings().language || (kv.get('language') as string | null) || deviceLanguage()),
    });
    await next.init(s.user.id);
    setClient(next);
    return next;
  }, [api]);

  useEffect(() => {
    let gone = false;
    (async () => {
      const saved = await loadSession();
      if (gone) return;
      if (!saved?.token || !saved.user) { setPhase('signedOut'); return; }
      current.current = saved;
      setSession(saved);
      await openAccount(saved);
      if (!gone) setPhase(saved.user.name ? 'ready' : 'needsName');
    })().catch((e) => { console.error('Starting failed', e); if (!gone) setPhase('signedOut'); });
    return () => { gone = true; };
  }, [openAccount]);

  // Sync when the connection comes back, when the app is opened, and now and then while it is open.
  useEffect(() => {
    if (!client) return undefined;
    let online = true;
    const off = NetInfo.addEventListener((s) => { online = s.isConnected !== false; client.setOnline(online); });
    let zone = new Date().getTimezoneOffset();
    const wake = () => {
      const z = new Date().getTimezoneOffset();
      if (z !== zone) { zone = z; client.tasks.refreshReminderTimes(); }
      if (online && !client.status().signedOut) void client.sync();
    };
    const active = AppState.addEventListener('change', (state) => { if (state === 'active') wake(); });
    const timer = setInterval(() => { if (AppState.currentState === 'active') wake(); }, CHECK_EVERY);
    return () => { off(); active.remove(); clearInterval(timer); };
  }, [client]);

  // The name or address may have been changed on another phone.
  const userId = session?.user.id;
  useEffect(() => {
    if (phase !== 'ready' || !userId) return;
    api.me().then(({ user }) => { if (current.current?.user.id === user?.id) void keep({ token: current.current.token, user }); }).catch(() => {});
  }, [phase, userId, api, keep]);

  // Remembered, so the app looks the same when it is opened without a connection.
  useEffect(() => {
    if (phase !== 'ready') return;
    api.config().then((s) => {
      const has = { ai: Boolean(s.ai), voice: Boolean(s.voice), photo: Boolean(s.ai && s.photo) };
      for (const [key, on] of Object.entries(has)) kv.set(key, on ? '1' : '0');
      setServer(has);
    }).catch(() => {});
  }, [phase, api]);

  // Phones set the text direction once, at start. Changing it needs a restart of the app.
  useEffect(() => {
    if (Platform.OS === 'web') { document.documentElement.dir = rtl ? 'rtl' : 'ltr'; document.documentElement.lang = language; return; }
    if (phase === 'loading' || I18nManager.isRTL === rtl) return;
    I18nManager.allowRTL(rtl);
    I18nManager.forceRTL(rtl);
    void (client?.flush() ?? Promise.resolve()).then(() => reloadAppAsync('Text direction changed'));
  }, [rtl, language, phase, client]);

  const value = useMemo<AppValue>(() => {
    const t: Translate = (key, params) => translate(language, key, params);
    const forget = async () => {
      await clearReminders().catch(() => {});
      await client?.wipe();
      await googleForget();
      await keep(null);
      setClient(null); setAgain(false); setPhase('signedOut');
    };
    return {
      phase, user: session?.user ?? null, client, api, again, language, rtl, t, theme, ai, voice, photo,
      startAgain: () => setAgain(true),
      cancelAgain: () => setAgain(false),
      setLanguage: (l) => { kv.set('language', l); setChosen(l); client?.setSetting('language', l); },
      setTheme: (v) => { kv.set('theme', v); setThemeState(v); },
      errorText: (e) => {
        const code = e instanceof ApiError ? (e.offline ? 'offline' : e.code) : '';
        return t(code === 'offline' || KNOWN_ERRORS.has(code) ? `err.${code}` : 'err.generic');
      },
      finishSignIn: async ({ token, user }) => {
        const same = client && session?.user.id === user.id;
        await keep({ token, user });
        if (same) { setAgain(false); void client.signedIn(); return; }
        if (client) { await clearReminders().catch(() => {}); await client.stop(); setClient(null); }
        const next = await openAccount({ token, user });
        const picked = kv.get('language') as Language | null;
        await next.sync(); // so an existing account opens with its tasks already there
        if (picked && !next.settings().language) next.setSetting('language', picked);
        setAgain(false);
        setPhase(user.name ? 'ready' : 'needsName');
      },
      signInWithGoogle: async () => {
        const idToken = await googleIdToken();
        if (!idToken) return false;
        await value.finishSignIn(await api.google(idToken, deviceName));
        return true;
      },
      rename: async (name) => {
        const { user } = await api.updateMe({ name });
        await keep({ token: current.current!.token, user });
        setPhase('ready');
      },
      signOut: async () => { await api.signOut().catch(() => {}); await forget(); },
      deleteAccount: async () => { await api.deleteAccount(); await forget(); },
    };
  }, [phase, session, client, api, again, language, rtl, theme, ai, voice, photo, keep, openAccount]);

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

const noSubscribe = () => () => {};

/** The signed-in person's data; the component updates whenever anything in it changes. */
export function useData(): Client {
  const { client } = useApp();
  if (!client) throw new Error('useData before signing in');
  useSyncExternalStore(client.onChange, client.version, client.version);
  return client;
}

/** The current time, updated twice a minute and when the app is opened, for "overdue" and "today". */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000);
    const active = AppState.addEventListener('change', (s) => { if (s === 'active') setNow(new Date()); });
    return () => { clearInterval(timer); active.remove(); };
  }, []);
  return now;
}
