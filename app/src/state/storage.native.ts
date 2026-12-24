import { openDatabaseAsync } from 'expo-sqlite';
import type { Storage } from '@justtell/core';
import { createSqlStorage } from './sql-storage';

let storage: Storage | null = null;
export const openStorage = (): Storage => (storage ||= createSqlStorage(async () => {
  const db = await openDatabaseAsync('justtell.db');
  await db.execAsync('PRAGMA journal_mode = WAL;');
  return db;
}));
