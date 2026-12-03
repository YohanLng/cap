import { useEffect, useRef, useState } from 'react';
import { CalendarSync, Download, HardDrive, KeyRound, Monitor, Palette, ShieldCheck, Sparkles, Trash2, Upload } from 'lucide-react';
import { DB_NAME, getSettings, updateSettings } from '../lib/db';
import { useLive } from '../lib/useLive';
import { backupFileName, exportBackup, parseBackup, restoreBackup, type BackupFile, type BackupSummary } from '../lib/backup';
import { hasDemo, removeDemo, seedDemo } from '../lib/demo';
import { formatDateTime } from '../lib/format';
import { GOOGLE_SCOPES } from '../agenda/googleAuth';
import { useApp } from '../app/AppState';
import { useLocation, VAULT_HREF } from '../app/router';
import { Banner, Field, PanelHead, Segmented } from '../ui/controls';
import { Sheet } from '../ui/Sheet';
import { useToast } from '../ui/Toast';

const TABLE_LABEL: Record<string, string> = {
  operations: 'opérations',
  recurrings: 'récurrences',
  goals: 'objectifs d’épargne',
  events: 'événements',
  outbox: 'modifications d’agenda en attente',
  conflicts: 'conflits',
  calendars: 'agendas',
  reports: 'bilans Gmail',
  suggestions: 'suggestions Gmail',
};

export default function Settings() {
  const toast = useToast();
  const { query } = useLocation();
  const { auth, connect, disconnect } = useApp();
  const settings = useLive(getSettings, ['kv']);
  const demo = useLive(hasDemo, ['events', 'operations']);
  const [clientId, setClientId] = useState('');
  const [storage, setStorage] = useState<{ usage?: number; persisted?: boolean }>({});
  const [restore, setRestore] = useState<{ backup: BackupFile; summary: BackupSummary } | null>(null);
  const [wipe, setWipe] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const googleRef = useRef<HTMLElement>(null);

  useEffect(() => setClientId(settings?.googleClientId ?? ''), [settings?.googleClientId]);
  useEffect(() => {
    navigator.storage?.estimate?.().then((e) => setStorage((s) => ({ ...s, usage: e.usage })));
    navigator.storage?.persisted?.().then((p) => setStorage((s) => ({ ...s, persisted: p })));
  }, []);
  useEffect(() => {
    if (query.get('section') === 'google') googleRef.current?.scrollIntoView({ block: 'start' });
  }, [query]);

  async function download() {
    const data = await exportBackup();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = backupFileName();
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    await updateSettings({});
    toast({ message: 'Sauvegarde téléchargée' });
  }

  async function onFile(f: File | undefined) {
    if (!f) return;
    const parsed = parseBackup(await f.text());
    if (fileRef.current) fileRef.current.value = '';
    if (!parsed.ok) toast({ message: parsed.error, tone: 'error' });
    else setRestore({ backup: parsed.backup, summary: parsed.summary });
  }

  const origin = window.location.origin;

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1 className="page-title">Paramètres</h1>
          <p className="page-sub">Données, sauvegardes, connexion Google et apparence.</p>
        </div>
      </header>

      <div className="settings-grid">
        <section className="panel" aria-labelledby="data-title">
          <PanelHead id="data-title" icon={HardDrive} title="Vos données restent sur cet appareil" />
          <div className="stack-sm small">
            <p>Budget, cache de l’agenda, historique des bilans Gmail et réglages sont enregistrés dans ce navigateur (IndexedDB), sur cet appareil et pour ce profil de navigateur uniquement. Ils ne sont envoyés à aucun serveur.</p>
            <p>Votre PC et votre iPhone ont donc chacun leurs propres données. Pour les transférer, téléchargez une sauvegarde sur un appareil et restaurez-la sur l’autre. Les rendez-vous, eux, se retrouvent partout grâce à Google Agenda.</p>
            <p className="muted">En navigation privée, ou si vous effacez les données du site, tout est perdu. Sur iPhone, Safari peut effacer les données d’un site non utilisé pendant 7 jours : ajoutez Cap à l’écran d’accueil (Partager › Sur l’écran d’accueil) et sauvegardez régulièrement.</p>
            <p className="muted">
              Espace utilisé : {storage.usage !== undefined ? `${(storage.usage / 1024).toFixed(0)} Ko` : 'inconnu'} · stockage {storage.persisted ? 'protégé contre l’effacement automatique' : 'non protégé'}.
              {!storage.persisted && navigator.storage?.persist && (
                <>
                  {' '}
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigator.storage.persist().then((p) => (setStorage((s) => ({ ...s, persisted: p })), toast({ message: p ? 'Stockage protégé' : 'Le navigateur a refusé la protection', tone: p ? 'success' : 'error' })))}>
                    Demander la protection
                  </button>
                </>
              )}
            </p>
          </div>
        </section>

        <section className="panel" aria-labelledby="backup-title">
          <PanelHead id="backup-title" icon={Download} title="Sauvegarde et restauration" />
          <p className="small" style={{ marginBottom: 'var(--s-4)' }}>
            Le fichier contient toutes les données locales ci-dessus, en clair : rangez-le dans un endroit sûr. Il ne contient ni le coffre KeePass, ni mot de passe, ni jeton Google.
          </p>
          <div className="row wrap">
            <button type="button" className="btn btn-primary" onClick={download}>
              <Download aria-hidden="true" /> Télécharger une sauvegarde
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => fileRef.current?.click()}>
              <Upload aria-hidden="true" /> Restaurer…
            </button>
            <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => onFile(e.target.files?.[0])} />
          </div>
        </section>

        <section className="panel" aria-labelledby="google-title" ref={googleRef}>
          <PanelHead id="google-title" icon={CalendarSync} title="Google Agenda" />
          <div className="stack">
            <p className="small">Le dashboard utilise sa propre autorisation Google, distincte de celle donnée à Claude. Créez un client OAuth « Application Web » dans Google Cloud (voir le README), puis collez son identifiant ici. Aucun secret n’est nécessaire.</p>
            <Field label="Identifiant client OAuth" hint="Se termine par .apps.googleusercontent.com">
              {(id, d) => <input id={id} aria-describedby={d} className="input" value={clientId} onChange={(e) => setClientId(e.target.value)} placeholder="123456-abc.apps.googleusercontent.com" autoComplete="off" spellCheck={false} />}
            </Field>
            <dl className="kv">
              <dt>Origine à autoriser</dt>
              <dd>
                <code>{origin}</code>
              </dd>
              <dt>Permissions</dt>
              <dd>{GOOGLE_SCOPES.map((s) => s.replace('https://www.googleapis.com/auth/', '')).join(', ')}</dd>
              <dt>État</dt>
              <dd>{auth === 'connected' ? 'Connecté (jeton en mémoire jusqu’à la fermeture de l’onglet)' : auth === 'expired' ? 'Connexion expirée' : 'Non connecté'}</dd>
            </dl>
            <div className="row wrap">
              <button
                type="button"
                className="btn btn-secondary"
                disabled={clientId.trim() === (settings?.googleClientId ?? '')}
                onClick={async () => {
                  const v = clientId.trim();
                  if (v && !/^[\w-]+\.apps\.googleusercontent\.com$/.test(v)) return toast({ message: 'Identifiant inattendu : il doit se terminer par .apps.googleusercontent.com', tone: 'error' });
                  await updateSettings({ googleClientId: v });
                  toast({ message: 'Identifiant enregistré' });
                }}
              >
                Enregistrer
              </button>
              {auth === 'connected' ? (
                <button type="button" className="btn btn-danger" onClick={disconnect}>
                  Déconnecter
                </button>
              ) : (
                <button type="button" className="btn btn-primary" disabled={!settings?.googleClientId} onClick={() => connect().then(() => toast({ message: 'Google Agenda connecté' }), (e) => toast({ message: (e as Error).message, tone: 'error' }))}>
                  Connecter Google
                </button>
              )}
            </div>
            {settings?.lastSyncAt && <p className="small muted">Dernière synchronisation : {formatDateTime(settings.lastSyncAt)}</p>}
          </div>
        </section>

        <section className="panel" aria-labelledby="look-title">
          <PanelHead id="look-title" icon={Palette} title="Apparence" />
          <Segmented
            full
            label="Thème"
            value={settings?.theme ?? 'auto'}
            onChange={(theme) => updateSettings({ theme })}
            options={[
              { value: 'auto', label: <span className="row" style={{ gap: 6 }}><Monitor size={16} aria-hidden="true" /> Auto</span> },
              { value: 'light', label: 'Clair' },
              { value: 'dark', label: 'Sombre' },
            ]}
          />
          <p className="small muted" style={{ marginTop: 'var(--s-3)' }}>
            Les animations suivent le réglage « Réduire les animations » de votre appareil.
          </p>
        </section>

        <section className="panel" aria-labelledby="vault-title">
          <PanelHead id="vault-title" icon={KeyRound} title="Coffre KeePass" />
          <p className="small" style={{ marginBottom: 'var(--s-3)' }}>
            Le coffre s’ouvre dans une page séparée, sans script externe ni connexion réseau. Il n’est jamais enregistré : à chaque visite, vous resélectionnez le fichier .kdbx.
          </p>
          <a className="btn btn-secondary" href={VAULT_HREF}>
            <ShieldCheck aria-hidden="true" /> Ouvrir le coffre
          </a>
        </section>

        <section className="panel" aria-labelledby="demo-title">
          <PanelHead id="demo-title" icon={Sparkles} title="Données d’exemple" />
          <p className="small" style={{ marginBottom: 'var(--s-3)' }}>
            {demo ? 'Des données fictives sont présentes. Retirez-les avant de saisir vos vraies données (vos propres saisies sont conservées).' : 'Ajoutez des données fictives pour découvrir l’interface.'}
          </p>
          {demo ? (
            <button type="button" className="btn btn-secondary" onClick={async () => (await removeDemo(), toast({ message: 'Exemples retirés' }))}>
              Retirer les exemples
            </button>
          ) : (
            <button type="button" className="btn btn-secondary" onClick={async () => (await seedDemo(), toast({ message: 'Exemples ajoutés' }))}>
              Ajouter des exemples
            </button>
          )}
        </section>

        <section className="panel danger-zone" aria-labelledby="wipe-title">
          <PanelHead id="wipe-title" icon={Trash2} title="Effacer cet appareil" />
          <p className="small" style={{ marginBottom: 'var(--s-3)' }}>
            Supprime toutes les données locales de Cap dans ce navigateur. Vos événements Google Agenda ne sont pas touchés.
          </p>
          <button type="button" className="btn btn-danger" onClick={() => setWipe(true)}>
            Tout effacer…
          </button>
        </section>
      </div>

      <Sheet
        open={!!restore}
        onClose={() => setRestore(null)}
        title="Restaurer la sauvegarde ?"
        labelledBy="restore-title"
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setRestore(null)}>
              Annuler
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={async () => {
                await restoreBackup(restore!.backup);
                setRestore(null);
                toast({ message: 'Sauvegarde restaurée' });
              }}
            >
              Remplacer mes données
            </button>
          </>
        }
      >
        {restore && (
          <div className="stack">
            <Banner tone="warning" icon={Upload} title="Les données actuelles de cet appareil seront remplacées">
              Téléchargez d’abord une sauvegarde de cet appareil si vous voulez la garder.
            </Banner>
            <p className="small">Sauvegarde du {restore.summary.exportedAt ? formatDateTime(restore.summary.exportedAt) : 'date inconnue'} :</p>
            <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
              {Object.entries(restore.summary.counts)
                .filter(([, n]) => n)
                .map(([t, n]) => (
                  <li key={t}>
                    {n} {TABLE_LABEL[t] ?? t}
                  </li>
                ))}
            </ul>
          </div>
        )}
      </Sheet>

      <Sheet
        open={wipe}
        onClose={() => setWipe(false)}
        title="Tout effacer ?"
        labelledBy="wipe-sheet-title"
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setWipe(false)}>
              Annuler
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={async () => {
                (await import('../lib/db')).resetDBConnection().then(() => {
                  const req = indexedDB.deleteDatabase(DB_NAME);
                  req.onsuccess = req.onerror = () => window.location.reload();
                });
              }}
            >
              Effacer définitivement
            </button>
          </>
        }
      >
        <p>Budget, cache de l’agenda, modifications en attente et historique Gmail de ce navigateur seront supprimés. Cette action ne peut pas être annulée sans sauvegarde.</p>
      </Sheet>
    </div>
  );
}
