/**
 * Données fictives de démonstration. Toutes marquées `demo: true` (ou préfixées « demo- »)
 * pour pouvoir les retirer d'un clic dans Paramètres.
 */
import { all, delMany, putMany } from './db';
import { addDays, addMonths, monthKey, parisToInstant, startOfMonth, today, weekday } from './tz';
import type { CalEvent, Operation, Recurring, SavingsGoal } from './types';
import { ensureRecurringOccurrences } from '../budget/actions';
import { missingOccurrences } from '../budget/recurring';
import { saveReport, analyzeReport } from '../mails/importer';
import { REPORT_SCHEMA } from '../mails/schema';

const at = (date: string, time: string) => parisToInstant(date, time).toISOString();

function ev(id: string, title: string, date: string, start: string, end: string, extra: Partial<CalEvent> = {}): CalEvent {
  return { id: `demo-ev-${id}`, calendarId: 'local', title, allDay: false, start: at(date, start), end: at(date, end), updatedAt: Date.now(), demo: true, ...extra };
}

export function demoEvents(t = today()): CalEvent[] {
  const d = (n: number) => addDays(t, n);
  return [
    ev('dentiste', 'Dentiste — contrôle annuel', t, '09:30', '10:00', { location: 'Cabinet du Dr Morel, 12 rue des Lilas' }),
    ev('dejeuner', 'Déjeuner avec Camille', t, '12:30', '13:45', { location: 'Le Comptoir du Marché' }),
    ev('visio', 'Point travaux avec l’artisan', t, '15:00', '15:30', { description: 'Valider le devis de la salle de bains.' }),
    ev('yoga', 'Yoga', t, '18:30', '19:30', { location: 'Studio Respire', recurrence: { freq: 'WEEKLY', interval: 1 } }),
    ev('diner', 'Dîner chez Inès et Hugo', t, '20:15', '22:30'),
    { id: 'demo-ev-anniv', calendarId: 'local', title: 'Anniversaire de Léa', allDay: true, start: d(1), end: d(2), updatedAt: Date.now(), demo: true },
    ev('ct', 'Contrôle technique de la voiture', d(1), '10:00', '11:00', { location: 'Autosur, zone des Prés' }),
    ev('courses', 'Courses de la semaine', d(2), '18:00', '19:00'),
    ev('kine', 'Kinésithérapeute', d(3), '08:15', '09:00'),
    ev('cine', 'Cinéma avec Malik', d(4), '20:30', '22:45'),
    ev('parents', 'Déjeuner chez les parents', d(5), '12:00', '15:00'),
    ev('banque', 'Rendez-vous conseillère bancaire', d(8), '11:00', '11:45'),
    { id: 'demo-ev-vacances', calendarId: 'local', title: 'Week-end à Annecy', allDay: true, start: d(16), end: d(18), updatedAt: Date.now(), demo: true },
  ];
}

export function demoBudget(t = today()): { recurrings: Recurring[]; operations: Operation[]; goals: SavingsGoal[] } {
  const now = Date.now();
  const first = startOfMonth(t);
  const rec = (id: string, label: string, cents: number, category: string, day: number, opts: Partial<Recurring> = {}): Recurring => ({
    id: `demo-rec-${id}`,
    kind: 'expense',
    label,
    amountCents: cents,
    category,
    frequency: 'monthly',
    startDate: addMonths(first, -6).slice(0, 8) + String(day).padStart(2, '0'),
    isSubscription: false,
    active: true,
    createdAt: now,
    updatedAt: now,
    demo: true,
    ...opts,
  });
  const recurrings: Recurring[] = [
    rec('salaire', 'Salaire', 285000, 'salaire', 1, { kind: 'income' }),
    rec('loyer', 'Loyer', 89000, 'logement', 5),
    rec('elec', 'Électricité — Volta Énergie', 6400, 'energie', 2, { aliases: ['Volta'] }),
    rec('box', 'Box internet — Fibrenet', 2999, 'energie', 12, { isSubscription: true, aliases: ['Fibrenet'] }),
    rec('mobile', 'Forfait mobile — Ondes', 1299, 'energie', 14, { isSubscription: true }),
    rec('video', 'CinéFlux', 1349, 'abonnements', 1, { isSubscription: true, aliases: ['CineFlux', 'Cine Flux'] }),
    rec('musique', 'Mélodia Premium', 1099, 'abonnements', 18, { isSubscription: true, aliases: ['Melodia'] }),
    rec('transport', 'Abonnement transports', 8880, 'transports', 2, { isSubscription: true }),
    rec('assurance', 'Assurance habitation', 1850, 'logement', 10),
    rec('mutuelle', 'Mutuelle santé', 4200, 'sante', 3),
  ];
  // Variables (passées confirmées, mois en cours partiellement)
  const variable: [string, number, string][] = [
    ['Courses — Marché Frais', 6420, 'alimentation'],
    ['Boulangerie', 1260, 'alimentation'],
    ['Pharmacie', 1890, 'sante'],
    ['Restaurant', 4800, 'alimentation'],
    ['Librairie', 2350, 'loisirs'],
    ['Carburant', 5600, 'transports'],
    ['Vêtements', 7990, 'achats'],
    ['Courses — Marché Frais', 7135, 'alimentation'],
  ];
  const operations: Operation[] = [];
  for (let m = -5; m <= 0; m++) {
    const month = addMonths(first, m);
    variable.forEach(([label, cents, cat], i) => {
      const date = addDays(month, 2 + i * 3 + ((m + 6) % 3));
      if (m === 0 && date > t) return;
      const jitter = Math.round(cents * (0.85 + ((i * 7 + m * 13 + 100) % 30) / 100));
      operations.push({ id: `demo-op-${m}-${i}`, kind: 'expense', label, amountCents: jitter, category: cat, plannedDate: date, effectiveDate: date, status: 'paid', createdAt: now, updatedAt: now, demo: true });
    });
  }
  operations.push({ id: 'demo-op-remb', kind: 'income', label: 'Remboursement mutuelle', amountCents: 3450, category: 'remboursement', plannedDate: addDays(t, 6), status: 'planned', createdAt: now, updatedAt: now, demo: true });
  operations.push({ id: 'demo-op-impots', kind: 'expense', label: 'Taxe foncière — 3e mensualité', amountCents: 21500, category: 'impots', plannedDate: addDays(t, 9), status: 'planned', createdAt: now, updatedAt: now, demo: true });

  const goals: SavingsGoal[] = [
    {
      id: 'demo-goal-vacances',
      name: 'Vacances d’été',
      targetCents: 180000,
      deadline: `${Number(t.slice(0, 4)) + 1}-06-30`,
      contributions: [-3, -2, -1, 0].map((m) => ({ id: `demo-c-${m}`, date: addDays(addMonths(first, m), 1), amountCents: 15000 })),
      createdAt: now,
      demo: true,
    },
    {
      id: 'demo-goal-urgence',
      name: 'Fonds de sécurité',
      targetCents: 500000,
      contributions: [-5, -4, -3, -2, -1].map((m) => ({ id: `demo-u-${m}`, date: addDays(addMonths(first, m), 3), amountCents: 20000 })),
      createdAt: now,
      demo: true,
    },
  ];
  return { recurrings, operations, goals };
}

/** Rapport Gmail fictif couvrant la veille 18 h → aujourd'hui 18 h. */
export function demoReport(t = today()): object {
  const end = parisToInstant(addDays(t, -1), '18:00').toISOString();
  const start = parisToInstant(addDays(t, -2), '18:00').toISOString();
  const recv = (h: string) => parisToInstant(addDays(t, -1), h).toISOString();
  const nextTue = (() => {
    let d = addDays(t, 1);
    while (weekday(d) !== 1) d = addDays(d, 1);
    return d;
  })();
  const link = (id: string) => `https://mail.google.com/mail/u/0/#all/${id}`;
  return {
    schema: REPORT_SCHEMA,
    version: 1,
    rapportId: `demo-bilan-${end}`,
    genereLe: end,
    declenchement: 'programme',
    periode: { debut: start, fin: end },
    complet: true,
    mailsImportants: [
      { source: { id: 'demo1', lien: link('demo1'), expediteur: 'Mairie de Villeneuve <etat-civil@exemple.fr>', objet: 'Votre demande de passeport', date: recv('09:12') }, categorie: 'Administratif', resume: 'Le passeport est prêt. Retrait en mairie sur rendez-vous, pièce d’identité à présenter.', actionAttendue: 'Prendre rendez-vous pour le retrait', urgence: 'haute' },
      { source: { id: 'demo2', lien: link('demo2'), expediteur: 'Camille <camille@exemple.fr>', objet: 'Photos du week-end', date: recv('11:40') }, categorie: 'Famille et amis', resume: 'Camille partage l’album photo et propose un dîner la semaine prochaine.', urgence: 'normale' },
    ],
    resumeParCategorie: [
      { categorie: 'Administratif', nombre: 2, resume: 'Passeport prêt, avis d’échéance de la taxe foncière.' },
      { categorie: 'Achats et factures', nombre: 4, resume: 'Reçu CinéFlux, confirmation de prélèvement d’électricité, facture du plombier.' },
      { categorie: 'Publicités', nombre: 9, resume: 'Promotions et newsletters.' },
    ],
    publicites: [
      { source: { id: 'demo-p1', lien: link('demo-p1'), expediteur: 'MaisonDéco <promo@maisondeco.example>', objet: '-30 % sur les luminaires', date: recv('08:02') }, adresse: 'promo@maisondeco.example', statut: 'proposee' },
      { source: { id: 'demo-p2', lien: link('demo-p2'), expediteur: 'VoyagesPlus <news@voyagesplus.example>', objet: 'Vos prochaines escapades', date: recv('13:30') }, adresse: 'news@voyagesplus.example', statut: 'proposee' },
    ],
    rendezVousSuggeres: [
      { source: { id: 'demo3', lien: link('demo3'), expediteur: 'Centre médical Saint-Roch <rdv@exemple.fr>', objet: 'Confirmation de votre rendez-vous', date: recv('10:05') }, titre: 'Ophtalmologue — Dr Benali', date: nextTue, heureDebut: '17:15', heureFin: '17:45', journeeEntiere: false, lieu: 'Centre médical Saint-Roch', confiance: 'haute', champsManquants: [], ambiguites: [] },
      { source: { id: 'demo2', lien: link('demo2'), expediteur: 'Camille <camille@exemple.fr>', objet: 'Photos du week-end', date: recv('11:40') }, titre: 'Dîner avec Camille', date: addDays(t, 6), heureDebut: null, heureFin: null, journeeEntiere: false, lieu: null, confiance: 'moyenne', champsManquants: ['heure'], ambiguites: ['« vendredi ou samedi soir » : jour à confirmer'] },
    ],
    depensesSuggerees: [
      { source: { id: 'demo4', lien: link('demo4'), expediteur: 'CinéFlux <facturation@cineflux.example>', objet: 'Votre reçu CinéFlux', date: recv('07:15') }, nature: 'recu', marchand: 'CinéFlux', montant: 13.49, devise: 'EUR', dateOperation: startOfMonth(t), dateEcheance: null, categorie: 'Abonnements', abonnement: true, reference: 'CF-88231', confiance: 'haute', champsManquants: [], ambiguites: [] },
      { source: { id: 'demo5', lien: link('demo5'), expediteur: 'Volta Énergie <clients@volta.example>', objet: 'Votre prélèvement a été effectué', date: recv('16:20') }, nature: 'confirmation_paiement', marchand: 'Volta Énergie', montant: 64, devise: 'EUR', dateOperation: addDays(startOfMonth(t), 1), dateEcheance: null, categorie: 'Énergie', abonnement: true, reference: null, confiance: 'haute', champsManquants: [], ambiguites: [] },
      { source: { id: 'demo6', lien: link('demo6'), expediteur: 'Plomberie Dubois <contact@plomberie-dubois.example>', objet: 'Facture n° 2026-118', date: recv('17:02') }, nature: 'facture', marchand: 'Plomberie Dubois', montant: 185, devise: 'EUR', dateOperation: null, dateEcheance: addDays(t, 12), categorie: 'Logement', abonnement: false, reference: '2026-118', confiance: 'haute', champsManquants: [], ambiguites: [] },
    ],
    erreurs: [],
    actionsIndisponibles: [],
  };
}

export async function seedDemo(): Promise<void> {
  const t = today();
  const { recurrings, operations, goals } = demoBudget(t);
  await putMany('recurrings', recurrings);
  await putMany('operations', operations);
  await putMany('goals', goals);
  await putMany('events', demoEvents(t));
  await ensureRecurringOccurrences(t);
  // Historique de six mois pour les graphiques.
  const existing = new Set((await all('operations')).map((o) => o.id));
  await putMany('operations', missingOccurrences(recurrings, existing, addMonths(startOfMonth(t), -6), t));
  // Échéances passées des récurrences : confirmées (payées / encaissées), sauf celles du mois en cours à venir.
  const ops = await all('operations');
  const settled = ops
    .filter((o) => o.demo && o.recurringId && o.status === 'planned' && (o.plannedDate < t || monthKey(o.plannedDate) < monthKey(t)))
    .filter((o) => !(o.recurringId === 'demo-rec-video' && monthKey(o.plannedDate) === monthKey(t)) && !(o.recurringId === 'demo-rec-elec' && monthKey(o.plannedDate) === monthKey(t)))
    .map((o) => ({ ...o, status: o.kind === 'income' ? ('received' as const) : ('paid' as const), effectiveDate: o.plannedDate }));
  await putMany('operations', settled);
  const analysis = await analyzeReport(JSON.stringify(demoReport(t)));
  if (analysis.ok) await saveReport(analysis);
}

export async function removeDemo(): Promise<void> {
  for (const table of ['operations', 'recurrings', 'goals', 'events'] as const) {
    const rows = (await all(table)) as { id: string; demo?: boolean; recurringId?: string }[];
    await delMany(table, rows.filter((r) => r.demo || r.id.startsWith('demo-') || r.recurringId?.startsWith('demo-')).map((r) => r.id));
  }
  const reports = await all('reports');
  await delMany('reports', reports.filter((r) => r.id.startsWith('demo-')).map((r) => r.id));
  const sugs = await all('suggestions');
  await delMany('suggestions', sugs.filter((s) => s.reportId.startsWith('demo-')).map((s) => s.key));
}

export async function hasDemo(): Promise<boolean> {
  return (await all('events')).some((e) => e.demo) || (await all('operations')).some((o) => o.demo);
}
