/** Keeps the phone's waiting notifications in step with the tasks. */
import * as Notifications from 'expo-notifications';
import { AppState, Platform } from 'react-native';
import { todayKey, translate, type Client } from '@justtell/core';
import { kv } from '../state/kv';
import { planMorning, planReminders, wishOf, type Snooze } from './plan';

export type Permission = 'granted' | 'denied' | 'ask' | 'unavailable';
export interface ReminderOptions {
  client: Client; language: () => string; open: (taskId: string) => void;
  /** The server has a model: only then is there a morning message, since its button asks for a plan. */
  ai: () => boolean;
  /** Shows the first screen, where an answer appears. */
  home: () => void;
}

const NORMAL = 'reminders'; const ALARM = 'alarms'; const MORNING = 'morning'; const CATEGORY = 'task'; const MORNING_CATEGORY = 'morning';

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
  }
  // An answer can be typed right on the notification, also on the lock screen: it is told to the assistant.
  const tell = { identifier: 'tell', buttonTitle: t('notify.tell'), textInput: { submitButtonTitle: t('notify.tellSend'), placeholder: t('notify.tellHint') }, options: { opensAppToForeground: true } };
  // These open the app: a button that doesn't is ignored by the system once the app has been closed.
  await Notifications.setNotificationCategoryAsync(CATEGORY, [
    { identifier: 'done', buttonTitle: t('notify.done'), options: { opensAppToForeground: true } },
    { identifier: 'snooze', buttonTitle: t('notify.snooze'), options: { opensAppToForeground: true } },
    tell,
  ]);
  await Notifications.setNotificationCategoryAsync(MORNING_CATEGORY, [{ identifier: 'plan', buttonTitle: t('ex.plan'), options: { opensAppToForeground: true } }, tell]);
}

export function startReminders({ client, language, open, ai, home }: ReminderOptions): () => void {
  let stopped = false; let timer: ReturnType<typeof setTimeout> | undefined; let ready = ''; let asked = false; let running = Promise.resolve();

  async function update() {
    if (stopped) return;
    const lang = language();
    if (ready !== lang) { await setUp(lang); ready = lang; }
    const tasks = client.tasks.getTasks();
    const now = Date.now();
    const morning = ai() ? planMorning(client.morning(new Date(now)), { now, language: lang }) : null;
    const plan = [...planReminders(tasks, { now, language: lang, snoozes: readSnoozes() }), ...(morning ? [morning] : [])];
    let permission = await getPermission();
    // Ask at the moment it makes sense: when there is something to remind about.
    if (permission === 'ask' && plan.length && !asked && AppState.currentState === 'active') { asked = true; permission = await askPermission(); }

    const wanted = new Map(plan.map((p) => [p.id, p]));
    for (const old of await Notifications.getAllScheduledNotificationsAsync()) {
      if (!old.identifier.startsWith('jt|')) continue;
      if (permission === 'granted' && wanted.has(old.identifier)) wanted.delete(old.identifier);
      else await Notifications.cancelScheduledNotificationAsync(old.identifier);
    }
    if (permission === 'granted' && !stopped) {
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
    for (const shown of await Notifications.getPresentedNotificationsAsync()) {
      const { taskId, morning: day } = (shown.request.content.data || {}) as { taskId?: string; morning?: string };
      // Yesterday's morning message says nothing about today.
      if ((taskId && !open.has(taskId)) || (day && day !== todayKey(new Date(now)))) await Notifications.dismissNotificationAsync(shown.request.identifier);
    }
  }
  const soon = (ms = 800) => { clearTimeout(timer); timer = setTimeout(() => { running = running.then(update).catch((e) => console.warn('Updating reminders failed', e)); }, ms); };

  const handled = new Set<string>();
  function respond(response: Notifications.NotificationResponse | null) {
    const { taskId, morning } = (response?.notification.request.content.data || {}) as { taskId?: string; morning?: string };
    if (!response || (!taskId && !morning)) return;
    const key = `${response.notification.request.identifier}|${response.actionIdentifier}`;
    if (handled.has(key)) return;
    handled.add(key);
    Notifications.clearLastNotificationResponse();
    void Notifications.dismissNotificationAsync(response.notification.request.identifier);
    const wish = wishOf({ action: response.actionIdentifier, text: response.userText, taskId, morning }, { pending: client.tasks.getTask(taskId || '')?.status === 'pending', planWords: translate(language(), 'ex.plan') });
    if (!wish) return;
    if (wish.do === 'home') home();
    else if (wish.do === 'say') {
      // The answer shows on the first screen, like any other message, with its Undo.
      home();
      void client.sendMessage(wish.text, wish.about ? { about: wish.about } : {}).catch((e) => console.warn('Answering a notification failed', e instanceof Error ? e.message : ''));
    } else if (wish.do === 'done') client.tasks.completeTask(wish.taskId);
    else if (wish.do === 'snooze') {
      const at = Date.now() + client.settings().snoozeMinutes * 60_000;
      kv.set('snoozes', JSON.stringify([...readSnoozes().filter((s) => s.taskId !== wish.taskId), { taskId: wish.taskId, at }]));
      soon(0);
    } else open(wish.taskId);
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
