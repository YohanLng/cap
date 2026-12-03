/* Modèle de données partagé. Tous les montants sont en centimes d'euro. */

export type OpKind = 'income' | 'expense';
/** prévu → payé (dépense) ou encaissé (revenu). */
export type OpStatus = 'planned' | 'paid' | 'received';

export interface SourceRef {
  kind: 'gmail';
  reportId: string;
  suggestionKey: string;
  mailId?: string;
  mailLink?: string;
  label: string;
}

export interface Operation {
  id: string;
  kind: OpKind;
  label: string;
  amountCents: number;
  category: string;
  plannedDate: string; // AAAA-MM-JJ
  effectiveDate?: string; // AAAA-MM-JJ
  status: OpStatus;
  /** Échéance générée depuis une opération récurrente. */
  recurringId?: string;
  isSubscription?: boolean;
  notes?: string;
  sources?: SourceRef[];
  createdAt: number;
  updatedAt: number;
  demo?: boolean;
}

export type Frequency = 'weekly' | 'monthly' | 'quarterly' | 'yearly';

export interface Recurring {
  id: string;
  kind: OpKind;
  label: string;
  /** Autres libellés possibles chez le marchand (rapprochement des reçus). */
  aliases?: string[];
  amountCents: number;
  category: string;
  frequency: Frequency;
  startDate: string; // première échéance
  endDate?: string;
  isSubscription: boolean;
  active: boolean;
  /** Échéances supprimées volontairement : ne jamais les recréer. */
  skippedDates?: string[];
  createdAt: number;
  updatedAt: number;
  demo?: boolean;
}

export interface SavingsGoal {
  id: string;
  name: string;
  targetCents: number;
  deadline?: string;
  contributions: { id: string; date: string; amountCents: number }[];
  createdAt: number;
  demo?: boolean;
}

export interface Recurrence {
  freq: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';
  interval: number;
  until?: string; // AAAA-MM-JJ inclus
  count?: number;
}

export interface CalEvent {
  id: string;
  /** 'local' = sur cet appareil uniquement ; sinon identifiant d'agenda Google. */
  calendarId: string;
  googleId?: string;
  etag?: string;
  /** Pour une occurrence d'une série Google : identifiant de l'événement maître. */
  recurringEventId?: string;
  title: string;
  description?: string;
  location?: string;
  allDay: boolean;
  /** Journée entière : 'AAAA-MM-JJ' (fin exclusive). Sinon : instant ISO UTC. */
  start: string;
  end: string;
  /** Série locale (créée dans le dashboard). */
  recurrence?: Recurrence;
  /** Occurrences supprimées d'une série locale (dates AAAA-MM-JJ). */
  exdates?: string[];
  htmlLink?: string;
  source?: SourceRef;
  updatedAt: number;
  demo?: boolean;
}

/** Occurrence affichable (événement simple ou occurrence d'une série locale). */
export interface EventInstance {
  key: string;
  event: CalEvent;
  occurrenceDate?: string; // pour les séries locales
  allDay: boolean;
  start: string;
  end: string;
  startDate: string;
  endDate: string; // inclus
}

export interface CalendarInfo {
  id: string;
  summary: string;
  color: string;
  primary?: boolean;
  writable: boolean;
  visible: boolean;
}

export type OutboxKind = 'create' | 'update' | 'delete' | 'series-update' | 'series-delete';

export interface OutboxOp {
  /** Identifiant local de l'événement (ou « series:<id Google> »). */
  key: string;
  kind: OutboxKind;
  calendarId: string;
  googleId?: string;
  baseEtag?: string;
  /** Champs pour une modification de série. */
  fields?: { title?: string; description?: string; location?: string };
  createdAt: number;
  attempts: number;
  lastError?: string;
  blocked?: boolean;
}

export interface SyncConflict {
  key: string; // id local de l'événement
  type: 'modified' | 'deleted';
  local: CalEvent | null;
  remote: CalEvent | null;
  detectedAt: number;
}

export interface SettingsData {
  theme: 'auto' | 'light' | 'dark';
  googleClientId: string;
  writeCalendarId: string;
  approvedAdSenders: string[];
  reportHour: number;
  vaultAutoLockMinutes: number;
  onboarded: boolean;
  lastSyncAt?: number;
  lastSyncError?: string;
  googleConnectedOnce?: boolean;
}
