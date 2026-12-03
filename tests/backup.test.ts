import { describe, expect, it } from 'vitest';
import { all, getSettings, put, updateSettings, clearTable } from '../src/lib/db';
import { exportBackup, parseBackup, restoreBackup } from '../src/lib/backup';
import { newOperation } from '../src/budget/actions';

describe('sauvegarde et restauration', () => {
  it('restaure exactement les données exportées', async () => {
    await put('operations', newOperation({ id: 'o1', label: 'Pain', amountCents: 120 }));
    await updateSettings({ approvedAdSenders: ['promo@exemple.fr'], theme: 'dark' });
    const json = JSON.stringify(await exportBackup());
    expect(json).not.toMatch(/access_token|motDePasse|kdbx/i);

    await clearTable('operations');
    await updateSettings({ approvedAdSenders: [] });
    const parsed = parseBackup(json);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.summary.counts.operations).toBe(1);
    await restoreBackup(parsed.backup);
    expect((await all('operations')).map((o) => o.label)).toEqual(['Pain']);
    expect((await getSettings()).approvedAdSenders).toEqual(['promo@exemple.fr']);
  });
  it('refuse un fichier étranger', () => {
    expect(parseBackup('{"app":"autre"}').ok).toBe(false);
    expect(parseBackup('pas du json').ok).toBe(false);
  });
});
