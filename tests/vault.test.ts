import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { openVault, revealPassword, inspectHeader, VaultError } from '../src/vault/kdbx';

const file = () => {
  const b = readFileSync(new URL('./fixtures/coffre-demo.kdbx', import.meta.url));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};

describe('coffre KeePass (fictif)', () => {
  it('ouvre la base avec le bon mot de passe et liste les entrées', async () => {
    const v = await openVault(file(), 'coffre-demo.kdbx', 'demo-cap-2026');
    expect(v.version).toBe('KDBX 4.0');
    expect(v.entries.length).toBe(7);
    const banque = v.entries.find((e) => e.title === 'Banque Fictive')!;
    expect(banque.username).toBe('00123456');
    expect(banque.group).toBe('Personnel');
    expect(typeof banque.password).not.toBe('string'); // reste protégé en mémoire
    expect(revealPassword(banque)).toBe('Bq-Fictif-2026!');
  }, 30000);

  it('refuse un mauvais mot de passe avec un message clair', async () => {
    await expect(openVault(file(), 'x', 'faux')).rejects.toThrow('Mot de passe ou fichier clé incorrect');
  }, 30000);

  it('détecte les fichiers non pris en charge', () => {
    const kdb = new Uint8Array(16);
    new DataView(kdb.buffer).setUint32(0, 0x9aa2d903, true);
    new DataView(kdb.buffer).setUint32(4, 0xb54bfb65, true);
    expect(() => inspectHeader(kdb.buffer)).toThrow(VaultError);
    expect(() => inspectHeader(new ArrayBuffer(20))).toThrow('n’est pas une base KeePass');
  });
});
