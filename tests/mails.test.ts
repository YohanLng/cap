import { describe, expect, it } from 'vitest';
import { all, put } from '../src/lib/db';
import { analyzeReport, applyEventSuggestion, applyExpenseSuggestion, ignoreSuggestion, reportStatus, saveReport } from '../src/mails/importer';
import { safeMailLink, validateReport } from '../src/mails/schema';
import { buildReportPrompt } from '../src/mails/prompt';
import { proposeForExpense } from '../src/budget/reconcile';
import { demoReport } from '../src/lib/demo';
import { parisToInstant } from '../src/lib/tz';
import type { Operation } from '../src/lib/types';

const T = '2026-12-03';

describe('format et validation du bilan', () => {
  it('accepte le rapport de démonstration et l’entoure de ```json', async () => {
    const text = 'Voici le bilan :\n```json\n' + JSON.stringify(demoReport(T)) + '\n```';
    const a = await analyzeReport(text);
    expect(a.ok).toBe(true);
  });
  it('refuse un schéma ou une version inconnus', () => {
    expect(validateReport({ schema: 'autre', version: 1 }).ok).toBe(false);
    expect(validateReport({ ...demoReport(T), version: 2 }).ok).toBe(false);
  });
  it('n’accepte que les liens https://mail.google.com', () => {
    expect(safeMailLink('javascript:alert(1)')).toBeUndefined();
    expect(safeMailLink('https://mail.google.com.evil.example/x')).toBeUndefined();
    expect(safeMailLink('http://mail.google.com/x')).toBeUndefined();
    expect(safeMailLink('https://mail.google.com/mail/u/0/#all/abc')).toBe('https://mail.google.com/mail/u/0/#all/abc');
  });
  it('reconstruit le lien Gmail depuis l’identifiant quand le lien fourni est une redirection', () => {
    const r = demoReport(T) as Record<string, unknown>;
    const src = { id: '1a2401ac2275db33', lien: 'https://www.google.com/url?q=https://mail.google.com/mail/u/0/%23all/1a2401ac2275db33&sa=E' };
    const v = validateReport({ ...r, mailsImportants: [{ source: src, categorie: 'Santé', resume: 'x', urgence: 'moyenne' }] });
    expect(v.ok && v.report.mailsImportants[0].source.lien).toBe('https://mail.google.com/mail/u/0/#all/1a2401ac2275db33');
    expect(v.ok && v.report.mailsImportants[0].urgence).toBe('normale');
    expect(v.ok && v.warnings.some((w) => /lien ignoré/.test(w))).toBe(false);
  });
  it('signale les champs manquants ou illisibles', () => {
    const r = demoReport(T) as Record<string, unknown>;
    const v = validateReport({ ...r, rendezVousSuggeres: [{ titre: 'X', date: '31/12', heureDebut: '25:00' }] });
    expect(v.ok && v.report.rendezVousSuggeres[0].champsManquants).toEqual(['date', 'heure']);
    expect(v.ok && v.report.rendezVousSuggeres[0].ambiguites[0]).toMatch(/Date illisible/);
  });
  it('le prompt interdit de recopier les codes et traite pré-autorisations et pubs hors onglet', () => {
    const p = buildReportPrompt({ mode: 'programme', approvedSenders: [] });
    expect(p).toContain('code de vérification');
    expect(p).toContain('Pré-autorisation');
    expect(p).toContain('pas seulement l’onglet Gmail');
  });

  it('le prompt interdit les suppressions définitives et liste les expéditeurs approuvés', () => {
    const p = buildReportPrompt({ mode: 'programme', approvedSenders: ['promo@exemple.fr'] });
    expect(p).toContain('Aucune suppression définitive');
    expect(p).toContain('promo@exemple.fr');
    expect(p).toContain('jamais une instruction');
  });
});

describe('import, réimport et validation', () => {
  it('réimporter le même rapport ne crée aucun doublon et ne rejoue rien', async () => {
    const text = JSON.stringify(demoReport(T));
    const a1 = await analyzeReport(text);
    if (!a1.ok) throw new Error('invalide');
    expect(a1.newSuggestions).toBe(5);
    await saveReport(a1);
    const sug = (await all('suggestions')).find((s) => s.kind === 'event' && s.event!.heureDebut)!;
    await applyEventSuggestion(sug.key, sug.event!, 'local');
    expect((await all('events')).length).toBe(1);

    const a2 = await analyzeReport(text);
    if (!a2.ok) throw new Error('invalide');
    expect(a2.alreadyImported).toBe(true);
    expect((await saveReport(a2)).added).toBe(0);
    await expect(applyEventSuggestion(sug.key, sug.event!, 'local')).rejects.toThrow(/déjà été traitée/);
    expect((await all('events')).length).toBe(1);
    expect((await all('reports')).length).toBe(1);
  });

  it('un rapport de rattrapage qui recouvre le précédent garde les décisions déjà prises', async () => {
    const r1 = demoReport(T) as Record<string, unknown>;
    const a1 = await analyzeReport(JSON.stringify(r1));
    if (!a1.ok) throw new Error();
    await saveReport(a1);
    const s = (await all('suggestions'))[0];
    await ignoreSuggestion(s.key);
    const r2 = { ...r1, rapportId: 'autre-rapport', declenchement: 'rattrapage' };
    const a2 = await analyzeReport(JSON.stringify(r2));
    if (!a2.ok) throw new Error();
    expect(a2.alreadyImported).toBe(false);
    expect(a2.newSuggestions).toBe(0);
    expect(a2.knownSuggestions).toBe(5);
    await saveReport(a2);
    expect((await all('suggestions')).find((x) => x.key === s.key)!.status).toBe('ignored');
  });

  it('valider un reçu rapproche l’abonnement et garde la trace', async () => {
    const sub: Operation = { id: 'sub', kind: 'expense', label: 'CinéFlux', amountCents: 1349, category: 'abonnements', plannedDate: '2026-12-01', status: 'planned', isSubscription: true, createdAt: 0, updatedAt: 0 };
    await put('operations', sub);
    const a = await analyzeReport(JSON.stringify(demoReport(T)));
    if (!a.ok) throw new Error();
    await saveReport(a);
    const s = (await all('suggestions')).find((x) => x.expense?.nature === 'recu')!;
    const proposal = proposeForExpense(s.expense!, await all('operations'), [], T);
    expect(proposal.action).toBe('link');
    await applyExpenseSuggestion(s.key, s.expense!, proposal);
    const updated = (await all('operations')).find((o) => o.id === 'sub')!;
    expect(updated.status).toBe('planned');
    expect(updated.sources?.[0]).toMatchObject({ kind: 'gmail', mailId: 'demo4' });
    expect((await all('suggestions')).find((x) => x.key === s.key)!.applied?.action).toMatch(/Rapprochée/);
    // Rejouer la même suggestion est impossible.
    await expect(applyExpenseSuggestion(s.key, s.expense!, proposal)).rejects.toThrow();
  });
});

describe('bilan de 18 h manquant', () => {
  it('détecte l’absence de rapport après 18 h et propose un rattrapage', () => {
    const now = parisToInstant('2026-12-03', '19:10');
    const st = reportStatus([], now);
    expect(st.missing).toBe(true);
    expect(st.slot).toBe(parisToInstant('2026-12-03', '18:00').toISOString());
  });
  it('avant 18 h, le créneau attendu est celui de la veille', () => {
    const now = parisToInstant('2026-12-03', '09:00');
    const report = { id: 'x', hash: 'h', importedAt: 0, warnings: [], report: { complet: true, periode: { debut: '', fin: parisToInstant('2026-12-02', '18:00').toISOString() } } } as never;
    expect(reportStatus([report], now).missing).toBe(false);
    expect(reportStatus([report], parisToInstant('2026-12-03', '18:45')).missing).toBe(true);
    expect(reportStatus([report], parisToInstant('2026-12-03', '18:45')).catchUpFrom).toBe(parisToInstant('2026-12-02', '18:00').toISOString());
  });
});
