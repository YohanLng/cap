import type { OpKind } from '../lib/types';

export interface Category {
  id: string;
  label: string;
  kind: OpKind;
  /** Teinte (HSL) : la couleur est dérivée selon le thème dans le CSS. */
  hue: number;
}

export const CATEGORIES: Category[] = [
  { id: 'logement', label: 'Logement', kind: 'expense', hue: 212 },
  { id: 'alimentation', label: 'Alimentation', kind: 'expense', hue: 145 },
  { id: 'transports', label: 'Transports', kind: 'expense', hue: 32 },
  { id: 'abonnements', label: 'Abonnements', kind: 'expense', hue: 268 },
  { id: 'energie', label: 'Énergie et télécom', kind: 'expense', hue: 48 },
  { id: 'sante', label: 'Santé', kind: 'expense', hue: 352 },
  { id: 'loisirs', label: 'Loisirs', kind: 'expense', hue: 188 },
  { id: 'achats', label: 'Achats', kind: 'expense', hue: 320 },
  { id: 'impots', label: 'Impôts et frais', kind: 'expense', hue: 0 },
  { id: 'autre', label: 'Autre dépense', kind: 'expense', hue: 220 },
  { id: 'salaire', label: 'Salaire', kind: 'income', hue: 150 },
  { id: 'remboursement', label: 'Remboursement', kind: 'income', hue: 170 },
  { id: 'autre-revenu', label: 'Autre revenu', kind: 'income', hue: 130 },
];

const byId = new Map(CATEGORIES.map((c) => [c.id, c]));

export function category(id: string): Category {
  return byId.get(id) ?? { id, label: id, kind: 'expense', hue: 220 };
}

export function categoriesFor(kind: OpKind): Category[] {
  return CATEGORIES.filter((c) => c.kind === kind);
}

/** Retrouve une catégorie à partir d'un libellé libre (ex. venant d'un bilan Gmail). */
export function guessCategory(text: string | undefined, kind: OpKind): string {
  const t = (text ?? '').toLowerCase();
  const rules: [RegExp, string][] = [
    [/abonnement|streaming|musique|netflix|spotify|logiciel|cloud|presse/, 'abonnements'],
    [/loyer|logement|assurance habitation|syndic|charges/, 'logement'],
    [/course|supermarch|aliment|restaurant|boulanger/, 'alimentation'],
    [/train|sncf|essence|carburant|transport|navigo|parking|péage|peage/, 'transports'],
    [/électricit|electricit|gaz|internet|mobile|téléphon|telephon|box|énergie|energie/, 'energie'],
    [/santé|sante|pharmac|médecin|medecin|mutuelle|dentiste/, 'sante'],
    [/cinéma|cinema|concert|loisir|sport|voyage|livre/, 'loisirs'],
    [/impôt|impot|taxe|frais bancaire|amende/, 'impots'],
    [/achat|commande|boutique|vêtement|vetement/, 'achats'],
  ];
  if (kind === 'income') return /salaire|paie/.test(t) ? 'salaire' : /rembours/.test(t) ? 'remboursement' : 'autre-revenu';
  for (const [re, id] of rules) if (re.test(t)) return id;
  return 'autre';
}
