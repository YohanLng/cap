import { describe, expect, it } from 'vitest';
import { all } from '../src/lib/db';
import { AuthRequiredError } from '../src/agenda/googleApi';
import { DRAFT_QUERY, draftText, importFromDrafts, type GmailDraft, type GmailDraftsApi } from '../src/mails/gmailDrafts';
import { buildReportPrompt } from '../src/mails/prompt';
import { demoReport } from '../src/lib/demo';

const b64url = (t: string) => Buffer.from(t, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function draft(id: string, subject: string, body: string, mime = 'text/plain'): GmailDraft {
  return { id, message: { id: `m${id}`, payload: { mimeType: 'multipart/alternative', headers: [{ name: 'Subject', value: subject }], parts: [{ mimeType: mime, body: { data: b64url(body) } }] } } };
}

class FakeGmail implements GmailDraftsApi {
  queries: string[] = [];
  authOk = true;
  constructor(public drafts: GmailDraft[]) {}
  async listDrafts(q: string) {
    if (!this.authOk) throw new AuthRequiredError();
    this.queries.push(q);
    return this.drafts.map((d) => ({ id: d.id }));
  }
  async getDraft(id: string) {
    return this.drafts.find((d) => d.id === id)!;
  }
}

const report = (fin: string) => ({ ...(demoReport('2026-12-03') as Record<string, unknown>), rapportId: `bilan-${fin}`, periode: { debut: '2026-12-02T18:00:00+01:00', fin } });

describe('import automatique depuis les brouillons Gmail', () => {
  it('importe le brouillon « [Cap] bilan », accents compris, sans doublon au second passage', async () => {
    const r = report('2026-12-03T18:00:00+01:00');
    const api = new FakeGmail([draft('d1', '[Cap] bilan 2026-12-03T18:00:00+01:00', JSON.stringify(r) + '\n— Santé, Électricité')]);
    const first = await importFromDrafts(api);
    expect(api.queries[0]).toBe(DRAFT_QUERY);
    expect(first).toMatchObject({ found: 1, imported: 1, errors: [] });
    expect((await all('reports')).length).toBe(1);
    const second = await importFromDrafts(api);
    expect(second).toMatchObject({ found: 1, imported: 0 });
    expect((await all('reports')).length).toBe(1);
  });

  it('ignore les brouillons sans le bon objet et signale un rapport invalide', async () => {
    const api = new FakeGmail([
      draft('d1', 'Autre brouillon', JSON.stringify(report('2026-12-03T18:00:00+01:00'))),
      draft('d2', '[Cap] bilan cassé', '{ pas du json'),
    ]);
    const r = await importFromDrafts(api);
    expect(r.found).toBe(1);
    expect(r.imported).toBe(0);
    expect(r.errors[0]).toMatch(/\[Cap\] bilan cassé/);
    expect((await all('reports')).length).toBe(0);
  });

  it('lit un brouillon HTML si le texte brut est absent', () => {
    const json = JSON.stringify({ a: 'l’été & "x"' });
    const html = '<div>' + json.replace(/&/g, '&amp;').replace(/"/g, '&quot;') + '</div>';
    const t = draftText(draft('d', '[Cap] bilan', html, 'text/html').message.payload);
    expect(JSON.parse(t.trim())).toEqual({ a: 'l’été & "x"' });
  });

  it('remonte l’erreur de connexion pour redemander l’autorisation', async () => {
    const api = new FakeGmail([]);
    api.authOk = false;
    await expect(importFromDrafts(api)).rejects.toBeInstanceOf(AuthRequiredError);
  });

  it('seul le prompt programmé demande le dépôt en brouillon', () => {
    const p = buildReportPrompt({ mode: 'programme', approvedSenders: [] });
    expect(p).toContain('DÉPÔT DU RAPPORT');
    expect(p).toContain('N’ENVOIE PAS');
    expect(p).toContain('[Cap] bilan');
    const m = buildReportPrompt({ mode: 'manuel', from: '2026-12-03T00:00:00+01:00', approvedSenders: [] });
    expect(m).not.toContain('DÉPÔT DU RAPPORT');
    expect(m).toContain('ne crée aucun brouillon');
  });
});
