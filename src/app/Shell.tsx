import type { ReactNode } from 'react';
import { Building2, CalendarDays, KeyRound, Mail, Settings, Sunrise, Wallet, type LucideIcon } from 'lucide-react';
import { href, Link, VAULT_HREF, type Route } from './router';
import { BrandMark } from '../ui/icons';
import { useApp } from './AppState';
import { SyncPill } from './SyncPill';

interface NavDef {
  route: Route | 'vault';
  label: string;
  icon: LucideIcon;
}

const NAV: NavDef[] = [
  { route: 'today', label: 'Aujourd’hui', icon: Sunrise },
  { route: 'budget', label: 'Budget', icon: Wallet },
  { route: 'agenda', label: 'Agenda', icon: CalendarDays },
  { route: 'mails', label: 'Mails', icon: Mail },
  { route: 'qg', label: 'QG', icon: Building2 },
  { route: 'vault', label: 'Coffre', icon: KeyRound },
];

function NavLink({ def, current, className, badge }: { def: NavDef; current: Route; className: string; badge?: number }) {
  const Icon = def.icon;
  const content = (
    <>
      <Icon aria-hidden="true" />
      <span className="nav-label">{def.label}</span>
      {badge ? (
        <span className="nav-badge" aria-label={`${badge} en attente`}>
          {badge}
        </span>
      ) : null}
    </>
  );
  // Le coffre est une page séparée (aucun script tiers) : vrai changement de page.
  if (def.route === 'vault') {
    return (
      <a className={className} href={VAULT_HREF}>
        {content}
      </a>
    );
  }
  return (
    <Link className={className} to={href(def.route)} aria-current={current === def.route ? 'page' : undefined}>
      {content}
    </Link>
  );
}

export function Shell({ route, children }: { route: Route; children: ReactNode }) {
  const { pendingSuggestions } = useApp();
  const badge = (r: NavDef['route']) => (r === 'mails' ? pendingSuggestions : undefined);
  return (
    <div className="shell">
      <a className="skip-link" href="#contenu">
        Aller au contenu
      </a>
      <nav className="sidebar" aria-label="Navigation principale">
        <Link className="brand" to={href('today')} aria-label="Cap, accueil">
          <BrandMark />
          <span>Cap</span>
        </Link>
        {NAV.map((d) => (
          <NavLink key={d.route} def={d} current={route} className="nav-item" badge={badge(d.route)} />
        ))}
        <div className="sidebar-foot">
          <SyncPill />
          <NavLink def={{ route: 'settings', label: 'Paramètres', icon: Settings }} current={route} className="nav-item" />
        </div>
      </nav>

      <main className="main" id="contenu" tabIndex={-1}>
        <div className="mobile-top">
          <Link className="brand" to={href('today')} aria-label="Cap, accueil" style={{ padding: 0 }}>
            <BrandMark />
            <span>Cap</span>
          </Link>
          <div className="row" style={{ gap: 4 }}>
            <SyncPill compact />
            <Link className="icon-btn" to={href('settings')} aria-label="Paramètres" aria-current={route === 'settings' ? 'page' : undefined}>
              <Settings />
            </Link>
          </div>
        </div>
        {children}
      </main>

      <nav className="tabbar" aria-label="Navigation principale">
        {NAV.map((d) => (
          <NavLink key={d.route} def={d} current={route} className="tab" badge={badge(d.route)} />
        ))}
      </nav>
    </div>
  );
}
