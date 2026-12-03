import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, Copy, ExternalLink, FileKey2, KeyRound, Lock, Mail, Search, Settings, ShieldCheck, Sunrise, Unlock, Wallet, type LucideIcon } from 'lucide-react';
import { BrandMark } from '../ui/icons';
import { ToastProvider, useToast } from '../ui/Toast';
import { Banner, EmptyState, Field } from '../ui/controls';
import { copyText } from '../lib/clipboard';
import type { OpenedVault, VaultEntry } from './kdbx';

const BASE = import.meta.env.BASE_URL;
const NAV: [string, string, LucideIcon][] = [
  ['', 'Aujourd’hui', Sunrise],
  ['budget', 'Budget', Wallet],
  ['agenda', 'Agenda', CalendarDays],
  ['mails', 'Mails', Mail],
];
const AUTOLOCK_KEY = 'cap.vault.autolock';
const CLEAR_AFTER_S = 30;

function readAutolock(): number {
  try {
    const v = Number(localStorage.getItem(AUTOLOCK_KEY));
    return v > 0 ? v : 5;
  } catch {
    return 5;
  }
}

export function VaultApp() {
  return (
    <ToastProvider>
      <div className="shell">
        <a className="skip-link" href="#contenu">
          Aller au contenu
        </a>
        <nav className="sidebar" aria-label="Navigation principale">
          <a className="brand" href={BASE} aria-label="Cap, accueil">
            <BrandMark />
            <span>Cap</span>
          </a>
          {NAV.map(([p, l, I]) => (
            <a key={p} className="nav-item" href={BASE + p}>
              <I aria-hidden="true" />
              <span className="nav-label">{l}</span>
            </a>
          ))}
          <a className="nav-item" href={`${BASE}coffre/`} aria-current="page">
            <KeyRound aria-hidden="true" />
            <span className="nav-label">Coffre</span>
          </a>
          <div className="sidebar-foot">
            <a className="nav-item" href={BASE + 'parametres'}>
              <Settings aria-hidden="true" />
              <span className="nav-label">Paramètres</span>
            </a>
          </div>
        </nav>
        <main className="main" id="contenu" tabIndex={-1}>
          <div className="mobile-top">
            <a className="brand" href={BASE} style={{ padding: 0 }}>
              <BrandMark />
              <span>Cap</span>
            </a>
            <a className="icon-btn" href={BASE + 'parametres'} aria-label="Paramètres">
              <Settings />
            </a>
          </div>
          <Vault />
        </main>
        <nav className="tabbar" aria-label="Navigation principale">
          {NAV.map(([p, l, I]) => (
            <a key={p} className="tab" href={BASE + p}>
              <I aria-hidden="true" />
              <span>{l}</span>
            </a>
          ))}
          <a className="tab" href={`${BASE}coffre/`} aria-current="page">
            <KeyRound aria-hidden="true" />
            <span>Coffre</span>
          </a>
        </nav>
      </div>
    </ToastProvider>
  );
}

function Vault() {
  const toast = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [keyFile, setKeyFile] = useState<File | null>(null);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; keepass: boolean } | null>(null);
  const [vault, setVault] = useState<OpenedVault | null>(null);
  const [q, setQ] = useState('');
  const [autolock, setAutolock] = useState(readAutolock);
  const [copied, setCopied] = useState<{ id: string; what: string; left: number } | null>(null);
  const lastActivity = useRef(Date.now());
  const hiddenAt = useRef<number | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const lock = useCallback(
    (reason?: string) => {
      setVault(null); // le coffre déchiffré n'est plus référencé : libéré par le ramasse-miettes
      setPassword('');
      setQ('');
      setCopied(null);
      // Remplace les messages en cours (ils peuvent citer un nom d'entrée).
      toast({ message: reason ?? 'Coffre verrouillé', replace: true });
    },
    [toast],
  );

  // Verrouillage automatique : inactivité, ou onglet masqué plus d'une minute.
  useEffect(() => {
    if (!vault) return;
    const bump = () => (lastActivity.current = Date.now());
    const events = ['pointerdown', 'keydown', 'wheel', 'touchstart'];
    events.forEach((e) => window.addEventListener(e, bump, { passive: true }));
    const onVis = () => {
      if (document.visibilityState === 'hidden') hiddenAt.current = Date.now();
      else if (hiddenAt.current && Date.now() - hiddenAt.current > 60_000) lock('Coffre verrouillé (onglet masqué)');
    };
    document.addEventListener('visibilitychange', onVis);
    const t = setInterval(() => {
      if (Date.now() - lastActivity.current > autolock * 60_000) lock(`Coffre verrouillé après ${autolock} min d’inactivité`);
    }, 5000);
    return () => {
      events.forEach((e) => window.removeEventListener(e, bump));
      document.removeEventListener('visibilitychange', onVis);
      clearInterval(t);
    };
  }, [vault, autolock, lock]);

  // Compte à rebours puis tentative d'effacement du presse-papiers.
  useEffect(() => {
    if (!copied) return;
    if (copied.left <= 0) {
      navigator.clipboard?.writeText(' ').then(
        () => toast({ message: 'Presse-papiers effacé' }),
        () => toast({ message: 'Effacement du presse-papiers refusé par le navigateur : copiez autre chose pour le remplacer.', tone: 'error' }),
      );
      setCopied(null);
      return;
    }
    const t = setTimeout(() => setCopied((c) => (c ? { ...c, left: c.left - 1 } : c)), 1000);
    return () => clearTimeout(t);
  }, [copied, toast]);

  async function unlock(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return setError({ message: 'Choisissez d’abord votre fichier .kdbx.', keepass: false });
    if (!password && !keyFile) return setError({ message: 'Saisissez le mot de passe maître ou choisissez un fichier clé.', keepass: false });
    setBusy(true);
    setError(null);
    try {
      const { openVault, VaultError } = await import('./kdbx');
      try {
        const v = await openVault(await file.arrayBuffer(), file.name, password, keyFile ? await keyFile.arrayBuffer() : undefined);
        setPassword('');
        lastActivity.current = Date.now();
        setVault(v);
        setTimeout(() => searchRef.current?.focus(), 50);
      } catch (err) {
        setError({ message: (err as Error).message, keepass: err instanceof VaultError && err.suggestKeePass });
      }
    } catch {
      setError({ message: 'Le module de lecture KeePass n’a pas pu être chargé. Rechargez la page.', keepass: true });
    } finally {
      setBusy(false);
    }
  }

  async function copy(entry: VaultEntry, what: 'username' | 'password') {
    try {
      const value = what === 'username' ? entry.username : (await import('./kdbx')).revealPassword(entry);
      if (!value) throw new Error(what === 'username' ? 'Cette entrée n’a pas d’identifiant.' : 'Cette entrée n’a pas de mot de passe.');
      await copyText(value);
      if (what === 'password') setCopied({ id: entry.id, what: 'Mot de passe', left: CLEAR_AFTER_S });
      else setCopied(null);
      toast({ message: what === 'username' ? `Identifiant de « ${entry.title} » copié` : 'Mot de passe copié' });
    } catch (e) {
      toast({ message: (e as Error).message, tone: 'error' });
    }
  }

  const results = useMemo(() => {
    if (!vault) return [];
    const n = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    const terms = n(q).split(/\s+/).filter(Boolean);
    return vault.entries.filter((e) => terms.every((t) => n(`${e.title} ${e.username} ${e.url} ${e.group}`).includes(t))).slice(0, 100);
  }, [vault, q]);

  if (!vault)
    return (
      <div className="page vault">
        <header className="page-head">
          <div>
            <h1 className="page-title">Coffre</h1>
            <p className="page-sub">Votre base KeePass, ouverte en lecture seule sur cet appareil.</p>
          </div>
        </header>
        <div className="vault-grid">
          <form className="panel stack unlock" onSubmit={unlock} noValidate>
            <div className="unlock-icon" aria-hidden="true">
              <Lock />
            </div>
            <Field label="Fichier KeePass (.kdbx)" hint={file ? `${file.name} · ${(file.size / 1024).toFixed(0)} Ko` : 'Le fichier est lu sur place, jamais copié ni envoyé.'}>
              {(id, d) => <input id={id} aria-describedby={d} type="file" accept=".kdbx,application/octet-stream" className="input file-input" onChange={(e) => (setFile(e.target.files?.[0] ?? null), setError(null))} />}
            </Field>
            <Field label="Mot de passe maître">
              {(id) => <input id={id} type="password" className="input" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} />}
            </Field>
            <details className="small">
              <summary>Fichier clé (facultatif)</summary>
              <Field label="Fichier clé" hint={keyFile ? keyFile.name : '.key, .keyx ou tout fichier utilisé comme clé'}>
                {(id, d) => <input id={id} aria-describedby={d} type="file" className="input file-input" onChange={(e) => setKeyFile(e.target.files?.[0] ?? null)} />}
              </Field>
            </details>
            {error && (
              <Banner tone="error" icon={Lock} title="Le coffre reste verrouillé">
                {error.message}
                {error.keepass && ' Vous pouvez toujours ouvrir ce fichier dans l’application KeePass (KeePass, KeePassXC, KeePassium sur iPhone).'}
              </Banner>
            )}
            <button type="submit" className="btn btn-primary btn-lg" disabled={busy}>
              <Unlock aria-hidden="true" /> {busy ? 'Déverrouillage…' : 'Déverrouiller'}
            </button>
          </form>
          <aside className="panel stack-sm small vault-info" aria-label="Sécurité du coffre">
            <h2 className="panel-title">
              <ShieldCheck aria-hidden="true" /> Ce que fait cette page
            </h2>
            <ul>
              <li>Déchiffre la base dans la mémoire de l’onglet, sans aucun envoi réseau (bloqué par la politique de sécurité de la page).</li>
              <li>N’enregistre ni le fichier, ni le mot de passe maître, ni les entrées : ni dans le navigateur, ni dans les sauvegardes.</li>
              <li>Se verrouille au bout de {autolock} min d’inactivité, ou si l’onglet reste masqué plus d’une minute.</li>
              <li>Lecture seule : modifiez vos entrées dans KeePass.</li>
            </ul>
            <p className="muted">Pris en charge : KDBX 3.1, 4.0 et 4.1 ; AES-256 ou ChaCha20 ; AES-KDF, Argon2d et Argon2id ; mot de passe et/ou fichier clé. Non pris en charge : KeePass 1.x, Twofish, compte Windows, YubiKey.</p>
            <label className="field">
              <span className="field-label">Verrouillage automatique</span>
              <select
                className="select"
                value={autolock}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setAutolock(v);
                  try {
                    localStorage.setItem(AUTOLOCK_KEY, String(v));
                  } catch {
                    /* sans conséquence */
                  }
                }}
              >
                {[1, 2, 5, 10, 15].map((m) => (
                  <option key={m} value={m}>
                    Après {m} min
                  </option>
                ))}
              </select>
            </label>
          </aside>
        </div>
      </div>
    );

  return (
    <div className="page vault">
      <header className="page-head">
        <div>
          <h1 className="page-title">Coffre</h1>
          <p className="page-sub vault-file">
            {vault.name} · {vault.version} · {vault.entries.length} entrées
          </p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn btn-secondary" onClick={() => lock()}>
            <Lock aria-hidden="true" /> Verrouiller
          </button>
        </div>
      </header>

      <div className="vault-search">
        <Search aria-hidden="true" />
        <label className="sr-only" htmlFor="vault-q">
          Rechercher un compte
        </label>
        <input id="vault-q" ref={searchRef} className="input" type="search" placeholder="Rechercher un compte, un identifiant, un site…" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" spellCheck={false} />
      </div>

      {copied && (
        <div className="copy-timer" role="status">
          <span>
            {copied.what} copié · effacement dans <span className="num">{copied.left}</span> s
          </span>
          <span className="copy-bar" style={{ transform: `scaleX(${copied.left / CLEAR_AFTER_S})` }} aria-hidden="true" />
        </div>
      )}

      <section className="panel" aria-label="Résultats">
        {results.length ? (
          <ul className="list">
            {results.map((e) => (
              <li key={e.id} className="vault-row">
                <span className="vault-avatar" aria-hidden="true">
                  {e.title.charAt(0).toUpperCase()}
                </span>
                <span className="list-main">
                  <span className="list-title" style={{ display: 'block' }}>
                    {e.title}
                  </span>
                  <span className="list-sub" style={{ display: 'block' }}>
                    {e.username || 'Sans identifiant'}
                    {e.group ? ` · ${e.group}` : ''}
                  </span>
                </span>
                <span className="vault-actions">
                  <button type="button" className="btn btn-secondary btn-sm" disabled={!e.username} onClick={() => copy(e, 'username')}>
                    <Copy aria-hidden="true" /> Copier l’identifiant
                  </button>
                  <button type="button" className="btn btn-primary btn-sm" disabled={!e.hasPassword} onClick={() => copy(e, 'password')}>
                    <FileKey2 aria-hidden="true" /> Copier le mot de passe
                  </button>
                  {safeUrl(e.url) && (
                    <a className="icon-btn sm" href={safeUrl(e.url)} target="_blank" rel="noopener noreferrer" aria-label={`Ouvrir le site de ${e.title}`}>
                      <ExternalLink />
                    </a>
                  )}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState compact icon={Search} title="Aucun compte trouvé">
            Essayez un autre mot : nom du site, identifiant ou dossier.
          </EmptyState>
        )}
      </section>
      <p className="small muted vault-note">
        Le presse-papiers peut être conservé hors de cette page : historique Windows (Win + V), presse-papiers cloud de Windows, presse-papiers universel entre l’iPhone et le Mac, gestionnaires tiers. Le dashboard tente de l’effacer après {CLEAR_AFTER_S} s, mais ne peut pas vider ces historiques.
      </p>
    </div>
  );
}

function safeUrl(u: string): string | undefined {
  try {
    const url = new URL(u);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}
