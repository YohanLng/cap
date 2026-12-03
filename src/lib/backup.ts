import { getDB, notify, TABLES, type TableName } from './db';

/**
 * Sauvegarde complète des données locales (budget, agenda en cache, file de synchronisation,
 * historique des bilans Gmail, réglages) dans un fichier JSON.
 * Le coffre KeePass n'en fait jamais partie : il n'est jamais stocké par le dashboard.
 * Les jetons Google non plus : ils ne vivent qu'en mémoire.
 */
export const BACKUP_APP = 'cap-tableau-de-bord';
export const BACKUP_FORMAT = 1;

export interface BackupFile {
  app: typeof BACKUP_APP;
  format: typeof BACKUP_FORMAT;
  exportedAt: string;
  tables: Partial<Record<Exclude<TableName, 'kv'>, unknown[]>>;
  kv: Record<string, unknown>;
}

const DATA_TABLES = TABLES.filter((t): t is Exclude<TableName, 'kv'> => t !== 'kv');

export async function exportBackup(): Promise<BackupFile> {
  const db = await getDB();
  const tables: BackupFile['tables'] = {};
  for (const t of DATA_TABLES) tables[t] = await db.getAll(t);
  const kv: Record<string, unknown> = {};
  const tx = db.transaction('kv');
  let cursor = await tx.store.openCursor();
  while (cursor) {
    kv[String(cursor.key)] = cursor.value;
    cursor = await cursor.continue();
  }
  return { app: BACKUP_APP, format: BACKUP_FORMAT, exportedAt: new Date().toISOString(), tables, kv };
}

export function backupFileName(d = new Date()): string {
  const s = d.toLocaleDateString('fr-CA', { timeZone: 'Europe/Paris' });
  return `cap-sauvegarde-${s}.json`;
}

export interface BackupSummary {
  exportedAt: string;
  counts: Record<string, number>;
}

export function parseBackup(text: string): { ok: true; backup: BackupFile; summary: BackupSummary } | { ok: false; error: string } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: 'Ce fichier n’est pas un JSON lisible.' };
  }
  const b = raw as Partial<BackupFile>;
  if (!b || b.app !== BACKUP_APP) return { ok: false, error: 'Ce fichier ne provient pas de ce tableau de bord.' };
  if (b.format !== BACKUP_FORMAT) return { ok: false, error: `Format de sauvegarde ${String(b.format)} non pris en charge.` };
  if (!b.tables || typeof b.tables !== 'object' || !b.kv || typeof b.kv !== 'object') return { ok: false, error: 'Sauvegarde incomplète.' };
  const counts: Record<string, number> = {};
  for (const t of DATA_TABLES) {
    const rows = (b.tables as Record<string, unknown>)[t];
    if (rows !== undefined && !Array.isArray(rows)) return { ok: false, error: `Table « ${t} » invalide.` };
    counts[t] = Array.isArray(rows) ? rows.length : 0;
  }
  return { ok: true, backup: b as BackupFile, summary: { exportedAt: String(b.exportedAt ?? ''), counts } };
}

/** Remplace toutes les données locales par celles de la sauvegarde (en une seule transaction). */
export async function restoreBackup(backup: BackupFile): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(TABLES, 'readwrite');
  for (const t of DATA_TABLES) {
    const store = tx.objectStore(t);
    await store.clear();
    for (const row of (backup.tables[t] ?? []) as never[]) await store.put(row);
  }
  const kv = tx.objectStore('kv');
  await kv.clear();
  for (const [k, v] of Object.entries(backup.kv)) await kv.put(v, k);
  await tx.done;
  notify(...TABLES);
}
