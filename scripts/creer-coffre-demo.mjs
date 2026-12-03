// Crée un coffre KeePass FICTIF pour les tests : tests/fixtures/coffre-demo.kdbx
// Mot de passe maître : « demo-cap-2026 » (fictif, publié volontairement).
import kdbxwebMod from 'kdbxweb';
const kdbxweb = kdbxwebMod.default ?? kdbxwebMod;
import { argon2d, argon2id } from 'hash-wasm';
import { writeFileSync, mkdirSync } from 'node:fs';
import { webcrypto } from 'node:crypto';

if (!globalThis.crypto) globalThis.crypto = webcrypto;
kdbxweb.CryptoEngine.setArgon2Impl(async (password, salt, memory, iterations, length, parallelism, type) => {
  const opts = { password: new Uint8Array(password), salt: new Uint8Array(salt), memorySize: memory, iterations, hashLength: length, parallelism, outputType: 'binary' };
  const out = type === 2 ? await argon2id(opts) : await argon2d(opts);
  return out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength);
});

const creds = new kdbxweb.Credentials(kdbxweb.ProtectedValue.fromString('demo-cap-2026'));
const db = kdbxweb.Kdbx.create(creds, 'Coffre de démonstration');
db.setKdf(kdbxweb.Consts.KdfId.Argon2id);
db.header.kdfParameters.set('M', kdbxweb.VarDictionary.ValueType.UInt64, kdbxweb.Int64.from(16 * 1024 * 1024));
const root = db.getDefaultGroup();
const perso = db.createGroup(root, 'Personnel');
const factures = db.createGroup(root, 'Factures');
const data = [
  [perso, 'Messagerie exemple', 'camille.exemple@example.com', 'Ex-Mail-7841', 'https://mail.example.com'],
  [perso, 'Banque Fictive', '00123456', 'Bq-Fictif-2026!', 'https://banque.example.org'],
  [perso, 'Réseau social démo', 'camille_demo', 'Demo-Social-55', 'https://social.example.net'],
  [factures, 'Électricité Démo', 'client-889201', 'Elec-Demo-31', 'https://energie.example.com'],
  [factures, 'StreamFlix (fictif)', 'camille.exemple@example.com', 'Stream-Demo-09', 'https://streaming.example.com'],
  [factures, 'Box Internet Démo', 'ligne-0412', 'Box-Demo-777', 'https://fai.example.fr'],
  [root, 'Wi-Fi maison', '', 'wifi-demo-cap', ''],
];
for (const [g, title, user, pass, url] of data) {
  const e = db.createEntry(g);
  e.fields.set('Title', title);
  e.fields.set('UserName', user);
  e.fields.set('Password', kdbxweb.ProtectedValue.fromString(pass));
  e.fields.set('URL', url);
}
const buf = await db.save();
mkdirSync('tests/fixtures', { recursive: true });
writeFileSync('tests/fixtures/coffre-demo.kdbx', Buffer.from(buf));
console.log('tests/fixtures/coffre-demo.kdbx créé (KDBX 4, Argon2id, mot de passe : demo-cap-2026)');
