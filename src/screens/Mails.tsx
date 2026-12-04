import { useMemo, useState } from 'react';
import { AlertTriangle, CalendarPlus, ClipboardPaste, Copy, ExternalLink, History, Inbox, MailCheck, Megaphone, Receipt, Trash2, Clock } from 'lucide-react';
import { all, getSettings, updateSettings } from '../lib/db';
import { useLive } from '../lib/useLive';
import { useNow } from '../lib/useNow';
import { copyText, readText } from '../lib/clipboard';
import { formatDateTime, formatEuros, formatRelativeDay, plural } from '../lib/format';
import { buildReportPrompt } from '../mails/prompt';
import { analyzeReport, reportStatus, saveReport, type ImportAnalysis } from '../mails/importer';
import { safeMailLink, type StoredReport, type StoredSuggestion } from '../mails/schema';
import { SuggestionSheet } from '../mails/SuggestionSheet';
import { setQuery, useLocation } from '../app/router';
import { useApp } from '../app/AppState';
import { Banner, EmptyState, PanelHead, Segmented, Skeleton } from '../ui/controls';
import { Sheet } from '../ui/Sheet';
import { useToast } from '../ui/Toast';

type Tab = 'traiter' | 'bilan' | 'pubs' | 'historique';
const GMAIL_TRASH = 'https://mail.google.com/mail/u/0/#trash';

export default function Mails() {
  const { query } = useLocation();
  const now = useNow();
  const toast = useToast();
  const tab = ((['traiter', 'bilan', 'pubs', 'historique'] as Tab[]).includes(query.get('vue') as Tab) ? query.get('vue') : 'traiter') as Tab;
  const [promptOpen, setPromptOpen] = useState(query.get('rattrapage') === '1');
  const [pasteOpen, setPasteOpen] = useState(false);

  const data = useLive(async () => ({ reports: (await all('reports')).sort((a, b) => Date.parse(b.report.periode.fin) - Date.parse(a.report.periode.fin)), suggestions: await all('suggestions'), settings: await getSettings() }), ['reports', 'suggestions', 'kv']);
  const status = useMemo(() => (data ? reportStatus(data.reports, now, data.settings.reportHour) : null), [data, now]);
  const pending = (data?.suggestions ?? []).filter((s) => s.status === 'pending').sort((a, b) => b.firstSeenAt - a.firstSeenAt);
  const latest = data?.reports[0];
  const selected = data?.suggestions.find((s) => s.key === query.get('suggestion')) ?? null;
  const { gmailImport, auth } = useApp();

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1 className="page-title">Mails</h1>
          <p className="page-sub">Bilan préparé par Claude depuis Gmail, validé ici avant toute action.</p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn btn-secondary" onClick={() => setPromptOpen(true)}>
            <Copy aria-hidden="true" /> Copier le prompt du bilan
          </button>
          <button type="button" className="btn btn-primary" onClick={() => setPasteOpen(true)}>
            <ClipboardPaste aria-hidden="true" /> Coller le rapport
          </button>
        </div>
      </header>

      {gmailImport && 'error' in gmailImport ? (
        <div style={{ marginBottom: 'var(--s-4)' }}>
          <Banner tone="warning" icon={AlertTriangle} title="Import automatique du bilan impossible">
            {gmailImport.error}
          </Banner>
        </div>
      ) : (
        <p className="small muted" style={{ marginBottom: 'var(--s-4)' }} aria-live="polite">
          {gmailImport
            ? `Import automatique : vérifié le ${formatDateTime(new Date(gmailImport.at).toISOString())}${gmailImport.imported ? ` — ${plural(gmailImport.imported, 'nouveau bilan importé', 'nouveaux bilans importés')}` : ''}.${gmailImport.errors.length ? ` ${gmailImport.errors.join(' ')}` : ''}`
            : auth === 'connected'
              ? 'Import automatique : vérification en cours…'
              : 'Import automatique : connectez Google (Paramètres) pour récupérer le bilan déposé par Claude dans vos brouillons Gmail.'}
        </p>
      )}

      {status?.missing && (
        <div style={{ marginBottom: 'var(--s-4)' }}>
          <Banner
            tone="now"
            icon={Inbox}
            title={`Bilan de ${data!.settings.reportHour} h non importé`}
            actions={
              <>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => setPromptOpen(true)}>
                  Préparer le rattrapage
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPasteOpen(true)}>
                  Coller un rapport déjà produit
                </button>
              </>
            }
          >
            {status.lastCompleteEnd ? `Le dernier bilan complet s’arrête le ${formatDateTime(status.lastCompleteEnd)}. Le prompt de rattrapage couvre la période depuis.` : 'Aucun bilan complet importé. Le site ne lit pas Gmail lui-même : lancez le prompt dans Claude, ou collez le rapport produit par Cowork.'}
          </Banner>
        </div>
      )}

      <div className="tabs" role="tablist" aria-label="Sections Mails">
        {(
          [
            ['traiter', `À traiter${pending.length ? ` (${pending.length})` : ''}`],
            ['bilan', 'Dernier bilan'],
            ['pubs', 'Publicités'],
            ['historique', 'Historique'],
          ] as const
        ).map(([v, l]) => (
          <button key={v} type="button" role="tab" aria-selected={tab === v} onClick={() => setQuery({ vue: v === 'traiter' ? undefined : v }, { replace: true })}>
            {l}
          </button>
        ))}
      </div>

      {!data ? (
        <div className="panel">
          <Skeleton />
        </div>
      ) : tab === 'traiter' ? (
        <section className="panel" aria-label="Suggestions à traiter">
          {pending.length ? (
            <ul className="list">
              {pending.map((s) => (
                <SuggestionRow key={s.key} s={s} />
              ))}
            </ul>
          ) : (
            <EmptyState icon={MailCheck} title="Rien à valider" action={<button type="button" className="btn btn-secondary" onClick={() => setPasteOpen(true)}><ClipboardPaste aria-hidden="true" /> Coller un rapport</button>}>
              Les rendez-vous et dépenses repérés dans vos mails apparaîtront ici. Aucune action n’est appliquée sans votre validation.
            </EmptyState>
          )}
        </section>
      ) : tab === 'bilan' ? (
        latest ? <ReportView r={latest} /> : <div className="panel"><EmptyState icon={Inbox} title="Aucun bilan importé">Copiez le prompt, lancez-le dans Claude connecté à Gmail, puis collez le rapport.</EmptyState></div>
      ) : tab === 'pubs' ? (
        <AdsView latest={latest} approved={data.settings.approvedAdSenders} />
      ) : (
        <HistoryView reports={data.reports} suggestions={data.suggestions} />
      )}

      <PromptSheet open={promptOpen} onClose={() => (setPromptOpen(false), query.get('rattrapage') && setQuery({ rattrapage: undefined }, { replace: true }))} catchUpFrom={status?.missing ? status.catchUpFrom : undefined} lastEnd={status?.lastCompleteEnd} approved={data?.settings.approvedAdSenders ?? []} />
      <PasteSheet open={pasteOpen} onClose={() => setPasteOpen(false)} onSaved={(n) => (toast({ message: n ? `Rapport enregistré · ${plural(n, 'nouvelle suggestion', 'nouvelles suggestions')}` : 'Rapport enregistré' }), setQuery({ vue: undefined }))} />
      <SuggestionSheet suggestion={selected} onClose={() => setQuery({ suggestion: undefined }, { replace: true })} />
    </div>
  );
}

function SuggestionRow({ s }: { s: StoredSuggestion }) {
  const incomplete = !!((s.event ?? s.expense)!.champsManquants.length || (s.event ?? s.expense)!.ambiguites.length);
  const src = (s.event ?? s.expense)!.source;
  return (
    <li>
      <button type="button" className="list-row" onClick={() => setQuery({ suggestion: s.key })}>
        <span className={`sug-icon ${s.kind}`} aria-hidden="true">
          {s.kind === 'event' ? <CalendarPlus /> : <Receipt />}
        </span>
        <span className="list-main">
          <span className="list-title" style={{ display: 'block' }}>
            {s.kind === 'event' ? s.event!.titre || 'Rendez-vous' : `${s.expense!.marchand || 'Dépense'}${s.expense!.montant !== null ? ` · ${formatEuros(Math.round(s.expense!.montant * 100))}` : ''}`}
          </span>
          <span className="list-sub" style={{ display: 'block' }}>
            {s.kind === 'event' ? (s.event!.date ? formatRelativeDay(s.event!.date) : 'Date à préciser') : s.expense!.nature.replace('_', ' ')} · {src.expediteur ?? src.objet ?? 'mail'}
          </span>
        </span>
        {incomplete ? <span className="chip chip-warning">À compléter</span> : <span className="chip chip-accent">Prêt</span>}
      </button>
    </li>
  );
}

function ReportView({ r }: { r: StoredReport }) {
  const rep = r.report;
  return (
    <div className="mails-grid">
      <section className="panel" aria-labelledby="imp-title">
        <PanelHead id="imp-title" icon={MailCheck} title={`Mails importants (${rep.mailsImportants.length})`} />
        <p className="small muted" style={{ marginBottom: 'var(--s-3)' }}>
          Du {formatDateTime(rep.periode.debut)} au {formatDateTime(rep.periode.fin)} · {rep.complet ? 'analyse complète' : 'analyse incomplète'}
        </p>
        {rep.mailsImportants.length ? (
          rep.mailsImportants.map((m, k) => {
            const link = safeMailLink(m.source.lien);
            return (
              <article key={k} className="mail-card">
                <div className="row wrap" style={{ gap: 6 }}>
                  <span className={`chip ${m.urgence === 'haute' ? 'chip-now' : ''}`}>{m.categorie}</span>
                  {m.urgence === 'haute' && <span className="chip chip-now">Urgent</span>}
                </div>
                <strong>{m.source.objet ?? '(sans objet)'}</strong>
                <span className="small muted">{m.source.expediteur}</span>
                <p className="small">{m.resume}</p>
                {m.actionAttendue && <p className="small"><strong>À faire :</strong> {m.actionAttendue}</p>}
                {link && (
                  <a className="small" href={link} target="_blank" rel="noopener noreferrer">
                    Ouvrir dans Gmail
                  </a>
                )}
              </article>
            );
          })
        ) : (
          <p className="muted small">Aucun mail important sur la période.</p>
        )}
      </section>
      <div className="stack">
        <section className="panel" aria-labelledby="cat-sum-title">
          <PanelHead id="cat-sum-title" title="Par catégorie" />
          <ul className="list">
            {rep.resumeParCategorie.map((c, k) => (
              <li key={k} className="list-row" style={{ alignItems: 'flex-start' }}>
                <span className="list-main">
                  <span className="list-title" style={{ display: 'block' }}>
                    {c.categorie}
                  </span>
                  <span className="small muted" style={{ display: 'block' }}>
                    {c.resume}
                  </span>
                </span>
                <span className="num chip">{c.nombre}</span>
              </li>
            ))}
          </ul>
        </section>
        {(rep.erreurs.length > 0 || rep.actionsIndisponibles.length > 0 || r.warnings.length > 0) && (
          <section className="panel" aria-labelledby="err-title">
            <PanelHead id="err-title" icon={AlertTriangle} title="Erreurs et limites" />
            <ul className="stack-sm small" style={{ paddingLeft: 18, margin: 0 }}>
              {rep.erreurs.map((e, k) => (
                <li key={`e${k}`}>
                  <strong>{e.etape}</strong> : {e.message}
                </li>
              ))}
              {rep.actionsIndisponibles.map((a, k) => (
                <li key={`a${k}`}>
                  <strong>{a.action}</strong> indisponible : {a.raison}
                </li>
              ))}
              {r.warnings.map((w, k) => (
                <li key={`w${k}`}>{w}</li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}

function AdsView({ latest, approved }: { latest?: StoredReport; approved: string[] }) {
  const toast = useToast();
  const [draft, setDraft] = useState('');
  const pubs = latest?.report.publicites ?? [];
  const add = async (addr: string) => {
    const a = addr.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(a)) {
      toast({ message: 'Adresse e-mail invalide', tone: 'error' });
      return;
    }
    if (approved.includes(a)) return;
    await updateSettings({ approvedAdSenders: [...approved, a].sort() });
    toast({ message: `${a} ajouté à la liste approuvée` });
  };
  return (
    <div className="mails-grid">
      <section className="panel" aria-labelledby="pubs-title">
        <PanelHead
          id="pubs-title"
          icon={Megaphone}
          title="Publicités du dernier bilan"
          action={
            <a className="btn btn-ghost btn-sm" href={GMAIL_TRASH} target="_blank" rel="noopener noreferrer">
              <Trash2 aria-hidden="true" /> Corbeille Gmail <ExternalLink aria-hidden="true" />
            </a>
          }
        />
        <p className="small muted" style={{ marginBottom: 'var(--s-3)' }}>
          Seules les publicités d’expéditeurs approuvés peuvent être mises à la corbeille par Claude, jamais supprimées définitivement. Une erreur ? Restaurez le message depuis la corbeille Gmail (conservé 30 jours).
        </p>
        {pubs.length ? (
          <ul className="list">
            {pubs.map((p, k) => {
              const link = safeMailLink(p.source.lien);
              return (
                <li key={k} className="list-row" style={{ flexWrap: 'wrap' }}>
                  <span className="list-main">
                    <span className="list-title" style={{ display: 'block' }}>
                      {p.source.objet ?? p.adresse}
                    </span>
                    <span className="list-sub" style={{ display: 'block' }}>
                      {p.adresse}
                    </span>
                  </span>
                  <span className={`chip ${p.statut === 'corbeille' ? 'chip-positive' : p.statut === 'echec' ? 'chip-negative' : 'chip-planned'}`}>{p.statut === 'corbeille' ? 'Mis à la corbeille' : p.statut === 'echec' ? 'Échec' : 'À traiter dans Gmail'}</span>
                  {link && (
                    <a className="btn btn-ghost btn-sm" href={link} target="_blank" rel="noopener noreferrer" aria-label={`Ouvrir ${p.source.objet ?? 'le message'} dans Gmail`}>
                      Ouvrir
                    </a>
                  )}
                  {!approved.includes(p.adresse) && p.adresse && (
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => add(p.adresse)}>
                      Approuver l’expéditeur
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="muted small">Aucune publicité dans le dernier bilan.</p>
        )}
      </section>
      <section className="panel" aria-labelledby="appr-title">
        <PanelHead id="appr-title" title={`Expéditeurs approuvés (${approved.length})`} />
        <p className="small muted" style={{ marginBottom: 'var(--s-3)' }}>
          Cette liste est copiée dans le prompt. Modifiez-la puis recopiez le prompt programmé dans Cowork.
        </p>
        <form className="contrib" onSubmit={(e) => (e.preventDefault(), add(draft).then(() => setDraft('')))}>
          <label className="sr-only" htmlFor="new-sender">
            Adresse d’un expéditeur publicitaire
          </label>
          <input id="new-sender" className="input" type="email" inputMode="email" placeholder="promo@marque.fr" value={draft} onChange={(e) => setDraft(e.target.value)} />
          <button type="submit" className="btn btn-secondary">
            Ajouter
          </button>
        </form>
        <ul className="list" style={{ marginTop: 'var(--s-3)' }}>
          {approved.map((a) => (
            <li key={a} className="list-row" style={{ minHeight: 44 }}>
              <span className="list-main small" style={{ overflowWrap: 'anywhere' }}>
                {a}
              </span>
              <button type="button" className="icon-btn sm" aria-label={`Retirer ${a}`} onClick={() => updateSettings({ approvedAdSenders: approved.filter((x) => x !== a) })}>
                <Trash2 />
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function HistoryView({ reports, suggestions }: { reports: StoredReport[]; suggestions: StoredSuggestion[] }) {
  const decided = suggestions.filter((s) => s.status !== 'pending').sort((a, b) => (b.decidedAt ?? 0) - (a.decidedAt ?? 0));
  return (
    <div className="mails-grid">
      <section className="panel" aria-labelledby="hist-title">
        <PanelHead id="hist-title" icon={History} title="Rapports importés" />
        {reports.length ? (
          <ul className="list">
            {reports.map((r) => (
              <li key={r.id} className="list-row">
                <span className="list-main">
                  <span className="list-title" style={{ display: 'block' }}>
                    {formatDateTime(r.report.periode.debut)} → {formatDateTime(r.report.periode.fin)}
                  </span>
                  <span className="list-sub" style={{ display: 'block' }}>
                    Importé le {formatDateTime(r.importedAt)} · {r.report.declenchement}
                  </span>
                </span>
                <span className={`chip ${r.report.complet ? 'chip-positive' : 'chip-warning'}`}>{r.report.complet ? 'Complet' : 'Incomplet'}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="small muted">Aucun rapport pour l’instant.</p>
        )}
      </section>
      <section className="panel" aria-labelledby="dec-title">
        <PanelHead id="dec-title" icon={Clock} title="Décisions" />
        {decided.length ? (
          <ul className="list">
            {decided.map((s) => (
              <li key={s.key}>
                <button type="button" className="list-row" onClick={() => setQuery({ suggestion: s.key })}>
                  <span className="list-main">
                    <span className="list-title" style={{ display: 'block' }}>
                      {s.event?.titre ?? s.expense?.marchand}
                    </span>
                    <span className="list-sub" style={{ display: 'block' }}>
                      {s.status === 'applied' ? s.applied?.action : 'Ignorée'} · {s.decidedAt ? formatDateTime(s.decidedAt) : ''}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="small muted">Aucune suggestion traitée.</p>
        )}
      </section>
    </div>
  );
}

function PromptSheet({ open, onClose, catchUpFrom, lastEnd, approved }: { open: boolean; onClose: () => void; catchUpFrom?: string; lastEnd?: string; approved: string[] }) {
  const toast = useToast();
  const [mode, setMode] = useState<'demande' | 'programme'>('demande');
  const from = catchUpFrom ?? lastEnd ?? new Date(Date.now() - 24 * 3600_000).toISOString();
  const text = useMemo(
    () => (mode === 'programme' ? buildReportPrompt({ mode: 'programme', approvedSenders: approved }) : buildReportPrompt({ mode: catchUpFrom ? 'rattrapage' : 'manuel', from, approvedSenders: approved })),
    [mode, from, approved, catchUpFrom],
  );
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Prompt du bilan Gmail"
      labelledBy="prompt-sheet-title"
      wide
      footer={
        <button
          type="button"
          className="btn btn-primary"
          onClick={() =>
            copyText(text).then(
              () => toast({ message: 'Prompt copié — collez-le dans Claude' }),
              (e) => toast({ message: (e as Error).message, tone: 'error' }),
            )
          }
        >
          <Copy aria-hidden="true" /> Copier le prompt
        </button>
      }
    >
      <div className="stack">
        <Segmented
          full
          label="Type de prompt"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'demande', label: catchUpFrom ? 'Rattrapage' : 'À la demande' },
            { value: 'programme', label: 'Programmé à 18 h' },
          ]}
        />
        {mode === 'demande' ? (
          <p className="small muted">Couvre la période depuis le {formatDateTime(from)} jusqu’à maintenant. Collez-le dans une conversation Claude où le connecteur Gmail est activé, puis copiez la réponse JSON et utilisez « Coller le rapport ».</p>
        ) : (
          <ol className="small muted" style={{ paddingLeft: 18, margin: 0, display: 'grid', gap: 4 }}>
            <li>Dans Claude, créez une tâche programmée chaque jour peu après 18 h, fuseau Europe/Paris, avec le connecteur Gmail.</li>
            <li>Collez ce prompt comme instruction de la tâche.</li>
            <li>Claude dépose le rapport dans un brouillon Gmail « [Cap] bilan … » ; Cap l’importe tout seul quand Google est connecté.</li>
            <li>Si vous modifiez la liste des expéditeurs approuvés, remplacez le prompt de la tâche.</li>
          </ol>
        )}
        <label className="sr-only" htmlFor="prompt-text">
          Texte du prompt
        </label>
        <textarea id="prompt-text" className="textarea mono prompt-box" readOnly value={text} rows={14} />
      </div>
    </Sheet>
  );
}

function PasteSheet({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: (n: number) => void }) {
  const toast = useToast();
  const [text, setText] = useState('');
  const [analysis, setAnalysis] = useState<ImportAnalysis | null>(null);
  const close = () => {
    setText('');
    setAnalysis(null);
    onClose();
  };
  const check = async (t = text) => setAnalysis(t.trim() ? await analyzeReport(t) : null);

  return (
    <Sheet
      open={open}
      onClose={close}
      title="Coller le rapport"
      labelledBy="paste-sheet-title"
      wide
      footer={
        analysis?.ok ? (
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setAnalysis(null)}>
              Modifier
            </button>
            <span className="spacer" />
            <button
              type="button"
              className="btn btn-primary"
              disabled={analysis.alreadyImported}
              onClick={async () => {
                const r = await saveReport(analysis);
                close();
                onSaved(r.added);
              }}
            >
              Enregistrer dans l’historique
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() =>
                readText().then(
                  (t) => (setText(t), check(t)),
                  (e) => toast({ message: (e as Error).message, tone: 'error' }),
                )
              }
            >
              <ClipboardPaste aria-hidden="true" /> Coller
            </button>
            <span className="spacer" />
            <button type="button" className="btn btn-primary" disabled={!text.trim()} onClick={() => check()}>
              Vérifier le rapport
            </button>
          </>
        )
      }
    >
      {!analysis?.ok ? (
        <div className="stack">
          <p className="small muted">Collez la réponse JSON de Claude. Le contenu est vérifié et affiché comme du texte : aucune instruction qu’il contient n’est exécutée.</p>
          <label className="sr-only" htmlFor="report-text">
            Rapport JSON
          </label>
          <textarea id="report-text" data-autofocus className="textarea mono" rows={12} value={text} onChange={(e) => (setText(e.target.value), setAnalysis(null))} placeholder='{ "schema": "cap.bilan-gmail", "version": 1, … }' spellCheck={false} />
          {analysis && !analysis.ok && (
            <Banner tone="error" icon={AlertTriangle} title="Rapport refusé">
              {analysis.errors.join(' ')}
            </Banner>
          )}
        </div>
      ) : (
        <div className="stack">
          {analysis.alreadyImported ? (
            <Banner tone="info" icon={History} title="Ce rapport est déjà dans l’historique">
              Rien ne sera ajouté ni rejoué.
            </Banner>
          ) : (
            <Banner tone="info" icon={MailCheck} title="Rapport valide">
              Du {formatDateTime(analysis.report.periode.debut)} au {formatDateTime(analysis.report.periode.fin)} · {analysis.report.complet ? 'analyse complète' : 'analyse incomplète'}
            </Banner>
          )}
          <div className="preview-stats">
            <div className="stat">
              <strong>{analysis.report.mailsImportants.length}</strong>
              <span className="small muted">mails importants</span>
            </div>
            <div className="stat">
              <strong>{analysis.report.rendezVousSuggeres.length}</strong>
              <span className="small muted">rendez-vous</span>
            </div>
            <div className="stat">
              <strong>{analysis.report.depensesSuggerees.length}</strong>
              <span className="small muted">dépenses</span>
            </div>
            <div className="stat">
              <strong>{analysis.report.publicites.length}</strong>
              <span className="small muted">publicités</span>
            </div>
          </div>
          <p className="small">
            {plural(analysis.newSuggestions, 'nouvelle suggestion', 'nouvelles suggestions')} à valider
            {analysis.knownSuggestions ? ` · ${plural(analysis.knownSuggestions, 'déjà connue (décision conservée)', 'déjà connues (décisions conservées)')}` : ''}.
          </p>
          {analysis.warnings.length > 0 && (
            <Banner tone="warning" icon={AlertTriangle} title="Points d’attention">
              {analysis.warnings.join(' ')}
            </Banner>
          )}
        </div>
      )}
    </Sheet>
  );
}
