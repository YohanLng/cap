const FMT_HEURE = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' });
const FMT_JOUR = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'short' });
const FMT_CLE = new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris' });

/** « 14:05 », heure de Paris. */
export function heureParis(iso: string): string {
  return FMT_HEURE.format(new Date(iso));
}

/** « 14:05 » si c'est aujourd'hui (à Paris), sinon « 3 déc., 14:05 ». */
export function heureOuDate(iso: string, now: number = Date.now()): string {
  const d = new Date(iso);
  return FMT_CLE.format(d) === FMT_CLE.format(new Date(now)) ? FMT_HEURE.format(d) : `${FMT_JOUR.format(d)}, ${FMT_HEURE.format(d)}`;
}
