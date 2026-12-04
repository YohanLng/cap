/**
 * Format JSON partagé entre le prompt du bilan Gmail (exécuté par Claude) et l'importeur du site.
 * Version 1 — toute évolution incompatible doit incrémenter `version` (voir docs/bilan-gmail-format.md).
 *
 * Le contenu d'un rapport est une donnée NON FIABLE : il est validé champ par champ,
 * affiché comme du texte brut, et aucune instruction qu'il contient n'est exécutée.
 */
import { isDateStr, isTimeStr } from '../lib/tz';

export const REPORT_SCHEMA = 'cap.bilan-gmail';
export const REPORT_VERSION = 1;

export type Confiance = 'haute' | 'moyenne' | 'faible';

export interface SourceMail {
  /** Identifiant Gmail du message (ou du fil) si disponible. */
  id?: string;
  /** Lien https://mail.google.com/… si disponible. */
  lien?: string;
  expediteur?: string;
  objet?: string;
  /** Date de réception, ISO 8601. */
  date?: string;
}

export interface MailImportant {
  source: SourceMail;
  categorie: string;
  resume: string;
  actionAttendue?: string;
  urgence: 'haute' | 'normale' | 'basse';
}

export interface ResumeCategorie {
  categorie: string;
  nombre: number;
  resume: string;
}

export interface Publicite {
  source: SourceMail;
  /** Adresse e-mail de l'expéditeur. */
  adresse: string;
  /** proposee = à traiter dans Gmail ; corbeille = déplacée (réussite confirmée) ; echec = tentative échouée. */
  statut: 'proposee' | 'corbeille' | 'echec';
  detail?: string;
}

export interface RendezVousSuggere {
  source: SourceMail;
  titre: string;
  date: string | null;
  heureDebut: string | null;
  heureFin: string | null;
  journeeEntiere: boolean;
  lieu: string | null;
  confiance: Confiance;
  champsManquants: string[];
  ambiguites: string[];
}

export type NatureDepense = 'facture' | 'recu' | 'confirmation_paiement' | 'prelevement_annonce' | 'autre';

export interface DepenseSuggeree {
  source: SourceMail;
  nature: NatureDepense;
  marchand: string;
  /** Montant TTC en euros (ex. 12.99), null si inconnu. */
  montant: number | null;
  devise: string;
  dateOperation: string | null;
  dateEcheance: string | null;
  categorie: string | null;
  abonnement: boolean;
  reference: string | null;
  confiance: Confiance;
  champsManquants: string[];
  ambiguites: string[];
}

export interface BilanGmail {
  schema: typeof REPORT_SCHEMA;
  version: typeof REPORT_VERSION;
  rapportId: string;
  genereLe: string;
  declenchement: 'programme' | 'manuel' | 'rattrapage';
  periode: { debut: string; fin: string };
  /** false si l'analyse n'a pas pu couvrir toute la période. */
  complet: boolean;
  mailsImportants: MailImportant[];
  resumeParCategorie: ResumeCategorie[];
  publicites: Publicite[];
  rendezVousSuggeres: RendezVousSuggere[];
  depensesSuggerees: DepenseSuggeree[];
  erreurs: { etape: string; message: string }[];
  actionsIndisponibles: { action: string; raison: string }[];
}

export interface StoredReport {
  id: string;
  hash: string;
  importedAt: number;
  report: BilanGmail;
  warnings: string[];
}

export type SuggestionStatus = 'pending' | 'applied' | 'ignored';

export interface AppliedRef {
  table: 'events' | 'operations';
  id: string;
  action: string;
  at: number;
}

export interface StoredSuggestion {
  key: string;
  reportId: string;
  kind: 'event' | 'expense';
  event?: RendezVousSuggere;
  expense?: DepenseSuggeree;
  status: SuggestionStatus;
  applied?: AppliedRef;
  decidedAt?: number;
  firstSeenAt: number;
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

export type ValidationResult = { ok: true; report: BilanGmail; warnings: string[] } | { ok: false; errors: string[] };

const MAX_TEXT = 2000;
const MAX_ITEMS = 500;

/** Retire les caractères de contrôle et limite la longueur : le texte sera affiché tel quel. */
export function cleanText(v: unknown, max = MAX_TEXT): string {
  if (typeof v !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  return v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F‪-‮⁦-⁩]/g, '').trim().slice(0, max);
}

/** N'accepte que les liens https vers Gmail ; tout le reste est ignoré. */
export function safeMailLink(v: unknown): string | undefined {
  if (typeof v !== 'string' || !v) return undefined;
  try {
    const u = new URL(v);
    if (u.protocol !== 'https:' || u.hostname !== 'mail.google.com' || u.username || u.password) return undefined;
    return u.toString();
  } catch {
    return undefined;
  }
}

function isIsoInstant(v: unknown): v is string {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v) && !Number.isNaN(Date.parse(v));
}

/** Extrait le JSON d'un texte collé (accepte un bloc ```json … ``` ou du texte autour). */
export function extractJson(text: string): unknown {
  const t = text.trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fence ? fence[1] : t;
  const start = body.indexOf('{');
  const end = body.lastIndexOf('}');
  if (start < 0 || end < start) throw new Error('Aucun objet JSON trouvé dans le texte collé.');
  return JSON.parse(body.slice(start, end + 1));
}

export function validateReport(raw: unknown): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, errors: ['Le rapport doit être un objet JSON.'] };
  const r = raw as Record<string, unknown>;

  if (r.schema !== REPORT_SCHEMA) errors.push(`Champ « schema » attendu : "${REPORT_SCHEMA}".`);
  if (r.version !== REPORT_VERSION) errors.push(`Version ${String(r.version)} non prise en charge (attendue : ${REPORT_VERSION}).`);
  const periode = r.periode as Record<string, unknown> | undefined;
  if (!periode || !isIsoInstant(periode.debut) || !isIsoInstant(periode.fin)) errors.push('« periode.debut » et « periode.fin » doivent être des dates ISO 8601 avec heure.');
  else if (Date.parse(periode.debut as string) > Date.parse(periode.fin as string)) errors.push('La période se termine avant de commencer.');
  if (!isIsoInstant(r.genereLe)) errors.push('« genereLe » doit être une date ISO 8601 avec heure.');
  if (typeof r.complet !== 'boolean') errors.push('« complet » doit valoir true ou false.');
  for (const k of ['mailsImportants', 'resumeParCategorie', 'publicites', 'rendezVousSuggeres', 'depensesSuggerees', 'erreurs', 'actionsIndisponibles']) {
    if (r[k] !== undefined && !Array.isArray(r[k])) errors.push(`« ${k} » doit être une liste.`);
    else if (Array.isArray(r[k]) && (r[k] as unknown[]).length > MAX_ITEMS) errors.push(`« ${k} » contient trop d’éléments.`);
  }
  if (errors.length) return { ok: false, errors };

  const list = (k: string) => ((r[k] as unknown[] | undefined) ?? []).filter((x): x is Record<string, unknown> => !!x && typeof x === 'object');

  const source = (v: unknown, where: string): SourceMail => {
    const s = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
    const id = cleanText(s.id, 200) || undefined;
    // Lien fourni s'il est sûr ; sinon reconstruit depuis l'identifiant Gmail (hexadécimal).
    const lien = safeMailLink(s.lien) ?? (id && /^[0-9a-f]{8,32}$/i.test(id) ? `https://mail.google.com/mail/u/0/#all/${id}` : undefined);
    if (s.lien && !safeMailLink(s.lien) && !lien) warnings.push(`${where} : lien ignoré (seuls les liens https://mail.google.com sont acceptés).`);
    return {
      id,
      lien,
      expediteur: cleanText(s.expediteur, 300) || undefined,
      objet: cleanText(s.objet, 500) || undefined,
      date: isIsoInstant(s.date) ? s.date : undefined,
    };
  };
  const conf = (v: unknown): Confiance => (v === 'haute' || v === 'moyenne' || v === 'faible' ? v : 'faible');
  const strList = (v: unknown) => (Array.isArray(v) ? v.map((x) => cleanText(x, 300)).filter(Boolean).slice(0, 20) : []);

  const rendezVousSuggeres: RendezVousSuggere[] = list('rendezVousSuggeres').map((x, i) => {
    const where = `Rendez-vous ${i + 1}`;
    const manquants = strList(x.champsManquants);
    const ambig = strList(x.ambiguites);
    const date = isDateStr(x.date) ? x.date : null;
    if (x.date && !date) ambig.push(`Date illisible : ${cleanText(x.date, 40)}`);
    const heureDebut = isTimeStr(x.heureDebut) ? x.heureDebut : null;
    const heureFin = isTimeStr(x.heureFin) ? x.heureFin : null;
    const journeeEntiere = x.journeeEntiere === true;
    if (!date && !manquants.includes('date')) manquants.push('date');
    if (!heureDebut && !journeeEntiere && !manquants.includes('heure')) manquants.push('heure');
    const titre = cleanText(x.titre, 200);
    if (!titre) manquants.push('titre');
    return { source: source(x.source, where), titre, date, heureDebut, heureFin, journeeEntiere, lieu: cleanText(x.lieu, 300) || null, confiance: conf(x.confiance), champsManquants: manquants, ambiguites: ambig };
  });

  const natures: NatureDepense[] = ['facture', 'recu', 'confirmation_paiement', 'prelevement_annonce', 'autre'];
  const depensesSuggerees: DepenseSuggeree[] = list('depensesSuggerees').map((x, i) => {
    const where = `Dépense ${i + 1}`;
    const manquants = strList(x.champsManquants);
    const ambig = strList(x.ambiguites);
    let montant: number | null = null;
    if (typeof x.montant === 'number' && Number.isFinite(x.montant) && x.montant >= 0 && x.montant < 1_000_000) montant = Math.round(x.montant * 100) / 100;
    else if (typeof x.montant === 'string' && /^\d+([.,]\d{1,2})?$/.test(x.montant.trim())) montant = Number(x.montant.trim().replace(',', '.'));
    else if (x.montant !== null && x.montant !== undefined) ambig.push(`Montant illisible : ${cleanText(String(x.montant), 40)}`);
    if (montant === null && !manquants.includes('montant')) manquants.push('montant');
    const devise = cleanText(x.devise, 5).toUpperCase() || 'EUR';
    if (devise !== 'EUR') ambig.push(`Montant en ${devise} : à convertir en euros.`);
    const nature = natures.includes(x.nature as NatureDepense) ? (x.nature as NatureDepense) : 'autre';
    if (!natures.includes(x.nature as NatureDepense)) warnings.push(`${where} : nature inconnue, traitée comme « autre ».`);
    const marchand = cleanText(x.marchand, 200);
    if (!marchand) manquants.push('marchand');
    return {
      source: source(x.source, where),
      nature,
      marchand,
      montant,
      devise,
      dateOperation: isDateStr(x.dateOperation) ? x.dateOperation : null,
      dateEcheance: isDateStr(x.dateEcheance) ? x.dateEcheance : null,
      categorie: cleanText(x.categorie, 100) || null,
      abonnement: x.abonnement === true,
      reference: cleanText(x.reference, 100) || null,
      confiance: conf(x.confiance),
      champsManquants: manquants,
      ambiguites: ambig,
    };
  });

  const statuts = ['proposee', 'corbeille', 'echec'];
  const report: BilanGmail = {
    schema: REPORT_SCHEMA,
    version: REPORT_VERSION,
    rapportId: cleanText(r.rapportId, 200),
    genereLe: r.genereLe as string,
    declenchement: r.declenchement === 'programme' || r.declenchement === 'rattrapage' ? r.declenchement : 'manuel',
    periode: { debut: periode!.debut as string, fin: periode!.fin as string },
    complet: r.complet as boolean,
    mailsImportants: list('mailsImportants').map((x, i) => ({
      source: source(x.source, `Mail important ${i + 1}`),
      categorie: cleanText(x.categorie, 100) || 'Autre',
      resume: cleanText(x.resume),
      actionAttendue: cleanText(x.actionAttendue, 500) || undefined,
      urgence: x.urgence === 'haute' || x.urgence === 'basse' ? x.urgence : 'normale',
    })),
    resumeParCategorie: list('resumeParCategorie').map((x) => ({
      categorie: cleanText(x.categorie, 100) || 'Autre',
      nombre: typeof x.nombre === 'number' && x.nombre >= 0 ? Math.floor(x.nombre) : 0,
      resume: cleanText(x.resume),
    })),
    publicites: list('publicites').map((x, i) => ({
      source: source(x.source, `Publicité ${i + 1}`),
      adresse: cleanText(x.adresse, 300).toLowerCase(),
      statut: statuts.includes(x.statut as string) ? (x.statut as Publicite['statut']) : 'proposee',
      detail: cleanText(x.detail, 500) || undefined,
    })),
    rendezVousSuggeres,
    depensesSuggerees,
    erreurs: list('erreurs').map((x) => ({ etape: cleanText(x.etape, 200), message: cleanText(x.message, 1000) })),
    actionsIndisponibles: list('actionsIndisponibles').map((x) => ({ action: cleanText(x.action, 200), raison: cleanText(x.raison, 1000) })),
  };
  if (!report.rapportId) warnings.push('Pas de « rapportId » : l’empreinte du contenu servira d’identifiant.');
  return { ok: true, report, warnings };
}
