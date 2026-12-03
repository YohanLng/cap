import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type {
  CalEvent,
  CalendarInfo,
  Operation,
  OutboxOp,
  Recurring,
  SavingsGoal,
  SettingsData,
  SyncConflict,
} from './types';
import type { StoredReport, StoredSuggestion } from '../mails/schema';

/**
 * Base IndexedDB « cap » : toutes les données réelles restent dans ce navigateur.
 * Le coffre KeePass n'y est JAMAIS écrit (il vit dans une autre page, en mémoire).
 */
export interface CapDB extends DBSchema {
  operations: { key: string; value: Operation; indexes: { byDate: string; byRecurring: string } };
  recurrings: { key: string; value: Recurring };
  goals: { key: string; value: SavingsGoal };
  events: { key: string; value: CalEvent; indexes: { byCalendar: string } };
  outbox: { key: string; value: OutboxOp };
  conflicts: { key: string; value: SyncConflict };
  calendars: { key: string; value: CalendarInfo };
  reports: { key: string; value: StoredReport };
  suggestions: { key: string; value: StoredSuggestion; indexes: { byReport: string } };
  kv: { key: string; value: unknown };
}

export type TableName = 'operations' | 'recurrings' | 'goals' | 'events' | 'outbox' | 'conflicts' | 'calendars' | 'reports' | 'suggestions' | 'kv';
export const TABLES: TableName[] = ['operations', 'recurrings', 'goals', 'events', 'outbox', 'conflicts', 'calendars', 'reports', 'suggestions', 'kv'];

export const DB_NAME = 'cap-tableau-de-bord';
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase<CapDB>> | null = null;

export function getDB(): Promise<IDBPDatabase<CapDB>> {
  if (!dbPromise) {
    dbPromise = openDB<CapDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        const ops = db.createObjectStore('operations', { keyPath: 'id' });
        ops.createIndex('byDate', 'plannedDate');
        ops.createIndex('byRecurring', 'recurringId');
        db.createObjectStore('recurrings', { keyPath: 'id' });
        db.createObjectStore('goals', { keyPath: 'id' });
        const ev = db.createObjectStore('events', { keyPath: 'id' });
        ev.createIndex('byCalendar', 'calendarId');
        db.createObjectStore('outbox', { keyPath: 'key' });
        db.createObjectStore('conflicts', { keyPath: 'key' });
        db.createObjectStore('calendars', { keyPath: 'id' });
        db.createObjectStore('reports', { keyPath: 'id' });
        const sug = db.createObjectStore('suggestions', { keyPath: 'key' });
        sug.createIndex('byReport', 'reportId');
        db.createObjectStore('kv');
      },
    });
  }
  return dbPromise;
}

/** Pour les tests : ferme et oublie la connexion. */
export async function resetDBConnection(): Promise<void> {
  if (dbPromise) (await dbPromise).close();
  dbPromise = null;
}

// ---------- Notifications de changement (rafraîchissement de l'interface) ----------

type Listener = (tables: Set<TableName>) => void;
const listeners = new Set<Listener>();

export function subscribe(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function notify(...tables: TableName[]): void {
  const set = new Set(tables);
  listeners.forEach((fn) => fn(set));
}

// ---------- Accès génériques ----------

type StoreValue<T extends TableName> = CapDB[T]['value'];

export async function all<T extends Exclude<TableName, 'kv'>>(table: T): Promise<StoreValue<T>[]> {
  return (await getDB()).getAll(table) as Promise<StoreValue<T>[]>;
}

export async function get<T extends Exclude<TableName, 'kv'>>(table: T, key: string): Promise<StoreValue<T> | undefined> {
  return (await getDB()).get(table, key) as Promise<StoreValue<T> | undefined>;
}

export async function put<T extends Exclude<TableName, 'kv'>>(table: T, value: StoreValue<T>): Promise<void> {
  await (await getDB()).put(table, value as never);
  notify(table);
}

export async function putMany<T extends Exclude<TableName, 'kv'>>(table: T, values: StoreValue<T>[]): Promise<void> {
  if (!values.length) return;
  const tx = (await getDB()).transaction(table, 'readwrite');
  await Promise.all([...values.map((v) => tx.store.put(v as never)), tx.done]);
  notify(table);
}

export async function del<T extends Exclude<TableName, 'kv'>>(table: T, key: string): Promise<void> {
  await (await getDB()).delete(table, key);
  notify(table);
}

export async function delMany<T extends Exclude<TableName, 'kv'>>(table: T, keys: string[]): Promise<void> {
  if (!keys.length) return;
  const tx = (await getDB()).transaction(table, 'readwrite');
  await Promise.all([...keys.map((k) => tx.store.delete(k)), tx.done]);
  notify(table);
}

export async function clearTable(table: TableName): Promise<void> {
  await (await getDB()).clear(table);
  notify(table);
}

// ---------- Réglages ----------

export const DEFAULT_SETTINGS: SettingsData = {
  theme: 'auto',
  googleClientId: (import.meta.env?.VITE_GOOGLE_CLIENT_ID as string | undefined) ?? '',
  writeCalendarId: '',
  approvedAdSenders: [],
  reportHour: 18,
  vaultAutoLockMinutes: 5,
  onboarded: false,
};

export async function getSettings(): Promise<SettingsData> {
  const stored = (await (await getDB()).get('kv', 'settings')) as Partial<SettingsData> | undefined;
  return { ...DEFAULT_SETTINGS, ...(stored ?? {}) };
}

export async function updateSettings(patch: Partial<SettingsData>): Promise<SettingsData> {
  const next = { ...(await getSettings()), ...patch };
  await (await getDB()).put('kv', next, 'settings');
  notify('kv');
  return next;
}
