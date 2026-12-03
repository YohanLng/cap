/**
 * Lecture d'une base KeePass (.kdbx) entièrement locale, en lecture seule.
 * Chargé à la demande (import dynamique) au moment du déverrouillage.
 *
 * Bibliothèque : kdbxweb 2.1.1 (celle de KeeWeb), Argon2 via hash-wasm (WebAssembly).
 * Prise en charge : KDBX 3.1, 4.0 et 4.1 ; chiffrement AES-256 ou ChaCha20 ;
 * dérivation AES-KDF, Argon2d ou Argon2id ; mot de passe et/ou fichier clé.
 * Non pris en charge : KeePass 1.x (.kdb), chiffrement Twofish (greffon), compte Windows,
 * clés matérielles (YubiKey challenge-réponse).
 */
import * as kdbxweb from 'kdbxweb';
import { argon2d, argon2id } from 'hash-wasm';

kdbxweb.CryptoEngine.setArgon2Impl(async (password, salt, memory, iterations, length, parallelism, type) => {
  const opts = { password: new Uint8Array(password), salt: new Uint8Array(salt), memorySize: memory, iterations, hashLength: length, parallelism, outputType: 'binary' as const };
  const out = type === 2 ? await argon2id(opts) : await argon2d(opts);
  return out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength) as ArrayBuffer;
});

export interface VaultEntry {
  id: string;
  title: string;
  username: string;
  url: string;
  group: string;
  notes: string;
  /** Mot de passe gardé chiffré en mémoire (ProtectedValue) ; déchiffré seulement à la copie. */
  password: kdbxweb.ProtectedValue | string;
  hasPassword: boolean;
}

export interface OpenedVault {
  name: string;
  version: string;
  entries: VaultEntry[];
}

export class VaultError extends Error {
  constructor(
    message: string,
    public suggestKeePass = false,
  ) {
    super(message);
  }
}

/** Lit l'en-tête pour donner un message précis avant même de tenter le déchiffrement. */
export function inspectHeader(buf: ArrayBuffer): { major: number; minor: number } {
  if (buf.byteLength < 12) throw new VaultError('Ce fichier est trop court pour être une base KeePass.');
  const v = new DataView(buf);
  const sig1 = v.getUint32(0, true);
  const sig2 = v.getUint32(4, true);
  if (sig1 !== 0x9aa2d903) throw new VaultError('Ce fichier n’est pas une base KeePass (.kdbx).');
  if (sig2 === 0xb54bfb65) throw new VaultError('Base KeePass 1.x (.kdb) : format non pris en charge. Ouvrez-la dans KeePass et enregistrez-la au format KDBX 4.', true);
  if (sig2 !== 0xb54bfb67) throw new VaultError('Signature KeePass inconnue.', true);
  const minor = v.getUint16(8, true);
  const major = v.getUint16(10, true);
  if (major > 4 || (major === 4 && minor > 1)) throw new VaultError(`Format KDBX ${major}.${minor} plus récent que ceux pris en charge (jusqu’à 4.1). Ouvrez le fichier dans KeePass.`, true);
  if (major < 3) throw new VaultError(`Format KDBX ${major}.${minor} trop ancien. Ouvrez le fichier dans KeePass et enregistrez-le de nouveau.`, true);
  return { major, minor };
}

function field(e: kdbxweb.KdbxEntry, name: string): string {
  const v = e.fields.get(name);
  if (v === undefined) return '';
  return typeof v === 'string' ? v : v.getText();
}

export async function openVault(file: ArrayBuffer, name: string, password: string, keyFile?: ArrayBuffer): Promise<OpenedVault> {
  if (!globalThis.crypto?.subtle) throw new VaultError('Ce navigateur ne fournit pas WebCrypto ici (page non sécurisée ?). Ouvrez le coffre en HTTPS.');
  const { major, minor } = inspectHeader(file);
  const creds = new kdbxweb.KdbxCredentials(password ? kdbxweb.ProtectedValue.fromString(password) : null, keyFile ?? null);
  let db: kdbxweb.Kdbx;
  try {
    db = await kdbxweb.Kdbx.load(file, creds);
  } catch (e) {
    const code = (e as { code?: string }).code;
    const msg = String((e as Error).message ?? '');
    if (code === kdbxweb.Consts.ErrorCodes.InvalidKey) throw new VaultError('Mot de passe ou fichier clé incorrect.');
    if (/cipher/i.test(msg) || code === kdbxweb.Consts.ErrorCodes.Unsupported) throw new VaultError(`Paramètre non pris en charge (${msg || code}). Le chiffrement Twofish, par exemple, n’est pas disponible ici : ouvrez la base dans KeePass ou passez-la en AES-256/ChaCha20.`, true);
    if (/WebAssembly|wasm/i.test(msg)) throw new VaultError('Argon2 nécessite WebAssembly, indisponible dans ce navigateur. Ouvrez le fichier dans KeePass.', true);
    if (code === kdbxweb.Consts.ErrorCodes.FileCorrupt) throw new VaultError('Fichier endommagé ou incomplet (synchronisation en cours ?).', true);
    throw new VaultError(`Ouverture impossible : ${msg || code || 'erreur inconnue'}.`, true);
  }
  const recycleBin = db.meta.recycleBinUuid?.id;
  const entries: VaultEntry[] = [];
  const walk = (g: kdbxweb.KdbxGroup, path: string[]) => {
    if (recycleBin && g.uuid.id === recycleBin) return;
    const here = g === db.getDefaultGroup() ? path : [...path, g.name ?? ''];
    for (const e of g.entries) {
      const pw = e.fields.get('Password');
      entries.push({
        id: e.uuid.id,
        title: field(e, 'Title') || '(sans titre)',
        username: field(e, 'UserName'),
        url: field(e, 'URL'),
        notes: field(e, 'Notes'),
        group: here.join(' › '),
        password: pw ?? '',
        hasPassword: !!pw && (typeof pw === 'string' ? pw.length > 0 : pw.byteLength > 0),
      });
    }
    for (const sub of g.groups) walk(sub, here);
  };
  walk(db.getDefaultGroup(), []);
  entries.sort((a, b) => a.title.localeCompare(b.title, 'fr'));
  return { name, version: `KDBX ${major}.${minor}`, entries };
}

export function revealPassword(e: VaultEntry): string {
  return typeof e.password === 'string' ? e.password : e.password.getText();
}
