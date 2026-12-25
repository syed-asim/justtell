/**
 * Android: "Done", "Snooze" and an answer typed on a reminder are carried out without opening
 * the app. The phone starts the app's code in the background for that and runs this task, so
 * the app's start file loads this before anything else.
 */
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';
import { answerInBackground } from './index.native';

const TASK = 'justtell-answer';

if (Platform.OS === 'android') {
  TaskManager.defineTask<Notifications.NotificationTaskPayload>(TASK, async ({ data, error }) => {
    if (error || !data) return;
    await answerInBackground(data).catch((e: unknown) => console.warn('Answering a notification in the background failed', e instanceof Error ? e.message : ''));
  });
  // Where this isn't offered (the Expo Go app), the buttons simply wait for the app to be opened.
  void Notifications.registerTaskAsync(TASK).catch(() => {});
}
