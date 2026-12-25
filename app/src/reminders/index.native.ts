/** Keeps the phone's waiting notifications in step with the tasks, and carries out what is answered on them. */
import * as Notifications from 'expo-notifications';
import { AppState, Platform } from 'react-native';
import { setLocale, todayKey, translate, type Client } from '@justtell/core';
import * as account from '../state/account';
import { deviceLanguage, localeFor } from '../state/device';
import { kv } from '../state/kv';
import { loadSession } from '../state/session';
import { carryOut, firstTime, planMorning, planReminders, readAnswer, type Answer, type Phone, type Snooze } from './plan';

export type Permission = 'granted' | 'denied' | 'ask' | 'unavailable';
export interface ReminderOptions {
  client: Client; language: () => string; open: (taskId: string) => void;
  /** The server has a model: only then is there a morning message, since it leads to a plan. */
  ai: () => boolean;
  /** Shows the first screen, where an answer appears. */
  home: () => void;
}

const NORMAL = 'reminders'; const ALARM = 'alarms'; const MORNING = 'morning'; const REPLIES = 'replies'; const CATEGORY = 'task'; const MORNING_CATEGORY = 'morning';

/**
 * On Android an answer is carried out without opening the app: the phone runs the task in
 * background.native.ts. An iPhone does that only while the app is still in memory and drops
 * the tap otherwise, so there every button opens the app.
 */
const IN_PLACE = Platform.OS === 'android';

Notifications.setNotificationHandler({ handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }) });

const read = (p: { granted: boolean; canAskAgain: boolean }): Permission => (p.granted ? 'granted' : p.canAskAgain ? 'ask' : 'denied');
export const getPermission = async (): Promise<Permission> => read(await Notifications.getPermissionsAsync());
export const askPermission = async (): Promise<Permission> => read(await Notifications.requestPermissionsAsync());

const readSnoozes = (): Snooze[] => { try { return (JSON.parse(kv.get('snoozes') || '[]') as Snooze[]).filter((s) => s.at > Date.now()); } catch { return []; } };

/** Texts of the buttons and channels follow the app's language. */
async function setUp(language: string) {
  const t = (key: string) => translate(language, key);
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(NORMAL, { name: t('notify.channel'), importance: Notifications.AndroidImportance.HIGH, enableVibrate: true });
    await Notifications.setNotificationChannelAsync(ALARM, {
      name: t('notify.alarmChannel'), importance: Notifications.AndroidImportance.MAX, sound: 'alarm.wav', enableVibrate: true, vibrationPattern: [0, 600, 400, 600, 400, 600],
      audioAttributes: { usage: Notifications.AndroidAudioUsage.ALARM, contentType: Notifications.AndroidAudioContentType.SONIFICATION },
    });
    await Notifications.setNotificationChannelAsync(MORNING, { name: t('notify.morningChannel'), importance: Notifications.AndroidImportance.DEFAULT });
    // Quiet: it answers something the person has just typed.
    await Notifications.setNotificationChannelAsync(REPLIES, { name: t('notify.replyChannel'), importance: Notifications.AndroidImportance.LOW });
  }
  const options = { opensAppToForeground: !IN_PLACE };
  // An answer can be typed right on the notification, also on the lock screen: it is told to the assistant.
  const tell = { identifier: 'tell', buttonTitle: t('notify.tell'), textInput: { submitButtonTitle: t('notify.tellSend'), placeholder: t('notify.tellHint') }, options };
  await Notifications.setNotificationCategoryAsync(CATEGORY, [
    { identifier: 'done', buttonTitle: t('notify.done'), options },
    { identifier: 'snooze', buttonTitle: t('notify.snooze'), options },
    tell,
  ]);
  // "Plan my day" leads to a plan that waits for a yes, so it needs the app. On Android a tap on the message itself
  // opens it, and the first screen offers the plan; a button there would start the background task as well.
  await Notifications.setNotificationCategoryAsync(MORNING_CATEGORY, IN_PLACE ? [tell] : [{ identifier: 'plan', buttonTitle: t('ex.plan'), options: { opensAppToForeground: true } }, tell]);
}

let prepared = ''; let asked = false;

/**
 * Brings the waiting notifications in line with the tasks.
 * `mayAsk`: the app is in front, so this is a moment to ask for permission. `stopped`: the person has signed out meanwhile.
 */
async function refresh(client: Client, { language, ai, mayAsk = false, stopped = () => false }: { language: string; ai: boolean; mayAsk?: boolean; stopped?: () => boolean }): Promise<void> {
  if (prepared !== language) { await setUp(language); prepared = language; }
  const tasks = client.tasks.getTasks();
  const now = Date.now();
  const morning = ai ? planMorning(client.morning(new Date(now)), { now, language }) : null;
  const plan = [...planReminders(tasks, { now, language, snoozes: readSnoozes() }), ...(morning ? [morning] : [])];
  let permission = await getPermission();
  // Ask at the moment it makes sense: when there is something to remind about.
  if (permission === 'ask' && plan.length && mayAsk && !asked) { asked = true; permission = await askPermission(); }

  const wanted = new Map(plan.map((p) => [p.id, p]));
  for (const old of await Notifications.getAllScheduledNotificationsAsync()) {
    if (!old.identifier.startsWith('jt|')) continue;
    if (permission === 'granted' && wanted.has(old.identifier)) wanted.delete(old.identifier);
    else await Notifications.cancelScheduledNotificationAsync(old.identifier);
  }
  if (permission === 'granted' && !stopped()) {
    for (const p of wanted.values()) {
      await Notifications.scheduleNotificationAsync({
        identifier: p.id,
        content: p.morning
          ? { title: p.title, body: p.body, data: { morning: p.morning }, categoryIdentifier: MORNING_CATEGORY, sound: 'default' }
          : { title: p.title, body: p.body, data: { taskId: p.taskId }, categoryIdentifier: CATEGORY, sound: p.alarm ? 'alarm.wav' : 'default', ...(Platform.OS === 'ios' ? { interruptionLevel: 'active' as const } : {}) },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: p.at, channelId: p.morning ? MORNING : p.alarm ? ALARM : NORMAL },
      });
    }
  }
  // A task finished here or on another phone doesn't need its old notifications any more.
  const open = new Set(tasks.filter((t) => t.status === 'pending').map((t) => t.id));
  const front = AppState.currentState === 'active';
  for (const shown of await Notifications.getPresentedNotificationsAsync()) {
    const { taskId, morning: day, reply } = (shown.request.content.data || {}) as { taskId?: string; morning?: string; reply?: boolean };
    // Yesterday's morning message says nothing about today, and a reply is on the first screen once the app is open.
    if ((taskId && !open.has(taskId)) || (day && day !== todayKey(new Date(now))) || (reply && front)) await Notifications.dismissNotificationAsync(shown.request.identifier);
  }
}

/** The phone's side of carrying out an answer; with `ui`, the app's screens are there to show things on. */
const phone = (ui: { open(taskId: string): void; home(): void } | null): Phone => ({
  dismiss: (id) => { void Notifications.dismissNotificationAsync(id).catch(() => {}); },
  snooze: (taskId, at) => kv.set('snoozes', JSON.stringify([...readSnoozes().filter((s) => s.taskId !== taskId), { taskId, at }])),
  show: async ({ title, body }) => {
    await Notifications.scheduleNotificationAsync({ identifier: `jt|reply|${Date.now()}`, content: { title, body, data: { reply: true } }, trigger: Platform.OS === 'android' ? { channelId: REPLIES } : null });
  },
  ...(ui || {}),
});

const key = (answer: Answer) => `${answer.id}|${answer.action}`;

/**
 * Android, with the app not in front: the background task calls this for every button and
 * typed answer. The app may be closed altogether, so this opens the person's data itself.
 */
export async function answerInBackground(raw: unknown): Promise<void> {
  const answer = readAnswer(raw);
  if (!answer || !firstTime(key(answer), kv)) return;
  const who = account.session() || await loadSession();
  if (!who?.token || !who.user) { await Notifications.dismissNotificationAsync(answer.id).catch(() => {}); return; }
  if (!account.session()) account.setSession(who);
  const client = await account.open(who.user.id);
  const language = client.settings().language || kv.get('language') || deviceLanguage();
  setLocale(localeFor(language));
  await carryOut(client, answer, { language, phone: phone(null), quiet: true });
  await refresh(client, { language, ai: kv.get('ai') === '1' });
  await client.flush();
  // Tell the server now if that is quick. Otherwise the change waits on the phone, like any made without a connection.
  await Promise.race([client.sync().catch(() => false), new Promise((done) => setTimeout(done, 8000))]);
}

export function startReminders({ client, language, open, ai, home }: ReminderOptions): () => void {
  let stopped = false; let timer: ReturnType<typeof setTimeout> | undefined; let running = Promise.resolve();

  const update = () => (stopped ? Promise.resolve() : refresh(client, { language: language(), ai: ai(), mayAsk: AppState.currentState === 'active', stopped: () => stopped }));
  const soon = (ms = 800) => { clearTimeout(timer); timer = setTimeout(() => { running = running.then(update).catch((e) => console.warn('Updating reminders failed', e)); }, ms); };

  function respond(response: Notifications.NotificationResponse | null) {
    const answer = readAnswer(response);
    // The background task may have carried it out already, while the app was closed.
    if (!answer || !firstTime(key(answer), kv)) return;
    Notifications.clearLastNotificationResponse();
    void carryOut(client, answer, { language: language(), phone: phone({ open, home }), quiet: IN_PLACE && AppState.currentState !== 'active' })
      .catch((e) => console.warn('Answering a notification failed', e instanceof Error ? e.message : ''))
      .finally(() => soon(0));
  }

  const off = client.onChange(() => soon());
  const listener = Notifications.addNotificationResponseReceivedListener(respond);
  const active = AppState.addEventListener('change', (state) => { if (state === 'active') soon(0); });
  respond(Notifications.getLastNotificationResponse()); // the app was opened by tapping one
  soon(0);
  return () => { stopped = true; clearTimeout(timer); off(); listener.remove(); active.remove(); };
}

/** When signing out: nothing about the previous person may appear on this phone. */
export async function clearReminders(): Promise<void> {
  kv.set('snoozes', null);
  await Notifications.cancelAllScheduledNotificationsAsync();
  await Notifications.dismissAllNotificationsAsync();
}
