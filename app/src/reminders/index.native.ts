/** Keeps the phone's waiting notifications in step with the tasks. */
import * as Notifications from 'expo-notifications';
import { AppState, Platform } from 'react-native';
import { translate, type Client } from '@justtell/core';
import { kv } from '../state/kv';
import { planReminders, type Snooze } from './plan';

export type Permission = 'granted' | 'denied' | 'ask' | 'unavailable';
export interface ReminderOptions { client: Client; language: () => string; open: (taskId: string) => void }

const NORMAL = 'reminders'; const ALARM = 'alarms'; const CATEGORY = 'task';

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
  }
  // These open the app: a button that doesn't is ignored by the system once the app has been closed.
  await Notifications.setNotificationCategoryAsync(CATEGORY, [
    { identifier: 'done', buttonTitle: t('notify.done'), options: { opensAppToForeground: true } },
    { identifier: 'snooze', buttonTitle: t('notify.snooze'), options: { opensAppToForeground: true } },
  ]);
}

export function startReminders({ client, language, open }: ReminderOptions): () => void {
  let stopped = false; let timer: ReturnType<typeof setTimeout> | undefined; let ready = ''; let asked = false; let running = Promise.resolve();

  async function update() {
    if (stopped) return;
    const lang = language();
    if (ready !== lang) { await setUp(lang); ready = lang; }
    const tasks = client.tasks.getTasks();
    const plan = planReminders(tasks, { now: Date.now(), language: lang, snoozes: readSnoozes() });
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
          content: { title: p.title, body: p.body, data: { taskId: p.taskId }, categoryIdentifier: CATEGORY, sound: p.alarm ? 'alarm.wav' : 'default', ...(Platform.OS === 'ios' ? { interruptionLevel: 'active' as const } : {}) },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: p.at, channelId: p.alarm ? ALARM : NORMAL },
        });
      }
    }
    // A task finished here or on another phone doesn't need its old notifications any more.
    const open = new Set(tasks.filter((t) => t.status === 'pending').map((t) => t.id));
    for (const shown of await Notifications.getPresentedNotificationsAsync()) {
      const { taskId } = (shown.request.content.data || {}) as { taskId?: string };
      if (taskId && !open.has(taskId)) await Notifications.dismissNotificationAsync(shown.request.identifier);
    }
  }
  const soon = (ms = 800) => { clearTimeout(timer); timer = setTimeout(() => { running = running.then(update).catch((e) => console.warn('Updating reminders failed', e)); }, ms); };

  const handled = new Set<string>();
  function respond(response: Notifications.NotificationResponse | null) {
    const taskId = response?.notification.request.content.data?.taskId as string | undefined;
    if (!response || !taskId) return;
    const key = `${response.notification.request.identifier}|${response.actionIdentifier}`;
    if (handled.has(key)) return;
    handled.add(key);
    Notifications.clearLastNotificationResponse();
    void Notifications.dismissNotificationAsync(response.notification.request.identifier);
    const task = client.tasks.getTask(taskId);
    if (!task || task.status !== 'pending') return;
    if (response.actionIdentifier === 'done') client.tasks.completeTask(taskId);
    else if (response.actionIdentifier === 'snooze') {
      const at = Date.now() + client.settings().snoozeMinutes * 60_000;
      kv.set('snoozes', JSON.stringify([...readSnoozes().filter((s) => s.taskId !== taskId), { taskId, at }]));
      soon(0);
    } else open(taskId);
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
