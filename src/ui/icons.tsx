import { Banknote, Car, Clapperboard, Gift, HeartPulse, Home, Landmark, Plug, Receipt, RotateCcw, ShoppingBag, ShoppingBasket, Wallet, type LucideIcon } from 'lucide-react';
import { category } from '../budget/categories';

const ICONS: Record<string, LucideIcon> = {
  logement: Home,
  alimentation: ShoppingBasket,
  transports: Car,
  abonnements: Clapperboard,
  energie: Plug,
  sante: HeartPulse,
  loisirs: Gift,
  achats: ShoppingBag,
  impots: Landmark,
  autre: Receipt,
  salaire: Banknote,
  remboursement: RotateCcw,
  'autre-revenu': Wallet,
};

export function CategoryBadge({ id }: { id: string }) {
  const Icon = ICONS[id] ?? Receipt;
  return (
    <span className="cat-badge" style={{ ['--h' as string]: category(id).hue }} aria-hidden="true">
      <Icon />
    </span>
  );
}

/** Marque : une boussole minimaliste dont l'aiguille pointe vers l'ambre de « maintenant ». */
export function BrandMark({ className = 'brand-mark' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="var(--accent)" />
      <circle cx="16" cy="16" r="9.5" fill="none" stroke="var(--accent-ink)" strokeOpacity="0.35" strokeWidth="1.5" />
      <path d="M16 6.5 L19 16 L16 14.6 L13 16 Z" fill="var(--now)" />
      <path d="M16 25.5 L13 16 L16 17.4 L19 16 Z" fill="var(--accent-ink)" />
    </svg>
  );
}
