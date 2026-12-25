/** Web: no reminders. Phones use index.native.ts. */
import type { Client } from '@justtell/core';

export type Permission = 'granted' | 'denied' | 'ask' | 'unavailable';
export interface ReminderOptions { client: Client; language: () => string; open: (taskId: string) => void; ai: () => boolean; home: () => void }

export const getPermission = async (): Promise<Permission> => 'unavailable';
export const askPermission = async (): Promise<Permission> => 'unavailable';
export const startReminders = (_options: ReminderOptions): (() => void) => () => {};
export const clearReminders = async (): Promise<void> => {};
