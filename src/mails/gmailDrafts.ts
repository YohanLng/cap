/**
 * Import automatique du bilan Gmail.
 *
 * La tâche programmée de Claude dépose chaque soir le rapport JSON dans un brouillon Gmail
 * dont l'objet commence par « [Cap] bilan ». Cap lit ces brouillons (droit gmail.readonly),
 * puis les importe comme un rapport collé à la main : mêmes validations, mêmes protections
 * contre les doublons. Cap ne modifie rien dans Gmail.
 *
 * Seuls les brouillons sont lus : un tiers ne peut pas en créer dans votre compte,
 * contrairement à un mail reçu.
 */

import { AuthRequiredError, ApiError } from '../agenda/googleApi';
import { analyzeReport, saveReport } from './importer';

export const DRAFT_SUBJECT_PREFIX = '[Cap] bilan';
/** Requête Gmail : brouillons de Cap des 8 derniers jours. */
export const DRAFT_QUERY = `subject:"${DRAFT_SUBJECT_PREFIX}" newer_than:8d`;
const MAX_DRAFTS = 10;

export interface GmailPart {
  mimeType?: string;
  headers?: { name: string; value: string }[];
  body?: { data?: string; size?: number };
  parts?: GmailPart[];
}

export interface GmailDraft {
  id: string;
  message: { id: string; payload?: GmailPart };
}

export interface GmailDraftsApi {
  listDrafts(q: string, max: number): Promise<{ id: string }[]>;
  getDraft(id: string): Promise<GmailDraft>;
}

/** Droit Gmail absent du jeton (consentement donné avant l'ajout du droit). */
export class GmailScopeError extends Error {
  constructor() {
    super('Cap n’a pas encore l’autorisation de lire Gmail : reconnectez Google dans Paramètres.');
  }
}

const ROOT = 'https://gmail.googleapis.com/gmail/v1/users/me';

export function createGmailDraftsApi(getToken: () => string): GmailDraftsApi {
  async function call<T>(path: string, query: Record<string, string>): Promise<T> {
    const url = new URL(ROOT + path);
    for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
    const res = await fetch(url, { headers: { Authorization: `Bearer ${getToken()}` } });
    if (res.status === 401) throw new AuthRequiredError();
    if (!res.ok) {
      let msg = res.statusText;
      try {
        msg = (await res.json())?.error?.message ?? msg;
      } catch {
        /* réponse non JSON */
      }
      if (res.status === 403 && /scope|insufficient/i.test(msg)) throw new GmailScopeError();
      throw new ApiError(res.status, msg);
    }
    return res.json() as Promise<T>;
  }
  return {
    async listDrafts(q, max) {
      const r = await call<{ drafts?: { id: string }[] }>('/drafts', { q, maxResults: String(max) });
      return r.drafts ?? [];
    },
    getDraft(id) {
      return call<GmailDraft>(`/drafts/${encodeURIComponent(id)}`, { format: 'full' });
    },
  };
}

/** Décode le base64url de l'API Gmail en texte UTF-8. */
export function decodeBase64Url(data: string): string {
  const b64 = data.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder('utf-8').decode(bytes);
}

function header(p: GmailPart | undefined, name: string): string {
  return p?.headers?.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? '';
}

/** Texte du brouillon : partie text/plain de préférence, sinon HTML débarrassé de ses balises. */
export function draftText(p: GmailPart | undefined): string {
  if (!p) return '';
  const plain: string[] = [];
  const html: string[] = [];
  const walk = (x: GmailPart) => {
    if (x.body?.data) {
      if (x.mimeType === 'text/plain') plain.push(decodeBase64Url(x.body.data));
      else if (x.mimeType === 'text/html') html.push(decodeBase64Url(x.body.data));
    }
    x.parts?.forEach(walk);
  };
  walk(p);
  if (plain.length) return plain.join('\n');
  return html
    .join('\n')
    .replace(/<br\s*\/?>|<\/(p|div)>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

export interface AutoImportResult {
  at: number;
  found: number;
  imported: number;
  addedSuggestions: number;
  errors: string[];
}

/** Lit les brouillons de Cap et importe ceux qui ne le sont pas encore. N'écrit rien dans Gmail. */
export async function importFromDrafts(api: GmailDraftsApi): Promise<AutoImportResult> {
  const res: AutoImportResult = { at: Date.now(), found: 0, imported: 0, addedSuggestions: 0, errors: [] };
  const list = await api.listDrafts(DRAFT_QUERY, MAX_DRAFTS);
  // Du plus ancien au plus récent, pour que l'historique reste dans l'ordre.
  for (const { id } of [...list].reverse()) {
    let d: GmailDraft;
    try {
      d = await api.getDraft(id);
    } catch (e) {
      if (e instanceof AuthRequiredError || e instanceof GmailScopeError) throw e;
      res.errors.push(`Brouillon illisible : ${(e as Error).message}`);
      continue;
    }
    const subject = header(d.message.payload, 'Subject');
    if (!subject.startsWith(DRAFT_SUBJECT_PREFIX)) continue;
    res.found++;
    const a = await analyzeReport(draftText(d.message.payload));
    if (!a.ok) {
      res.errors.push(`« ${subject} » : ${a.errors.join(' ; ')}`);
      continue;
    }
    if (a.alreadyImported) continue;
    const { added } = await saveReport(a);
    res.imported++;
    res.addedSuggestions += added;
  }
  return res;
}
