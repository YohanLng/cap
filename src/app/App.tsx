import { lazy, Suspense, useEffect, useRef } from 'react';
import { AppStateProvider } from './AppState';
import { Shell } from './Shell';
import { useLocation, type Route } from './router';
import { ToastProvider } from '../ui/Toast';
import { Skeleton } from '../ui/controls';
import Today from '../screens/Today';

// Les écrans secondaires sont chargés à la demande (graphiques, synchronisation, import).
const Budget = lazy(() => import('../screens/Budget'));
const Agenda = lazy(() => import('../screens/Agenda'));
const Mails = lazy(() => import('../screens/Mails'));
const QG = lazy(() => import('../qg/QG'));
const Settings = lazy(() => import('../screens/Settings'));

const TITLES: Record<Route, string> = {
  today: 'Aujourd’hui',
  budget: 'Budget',
  agenda: 'Agenda',
  mails: 'Mails',
  qg: 'QG',
  settings: 'Paramètres',
};

function Screen({ route }: { route: Route }) {
  switch (route) {
    case 'budget':
      return <Budget />;
    case 'agenda':
      return <Agenda />;
    case 'mails':
      return <Mails />;
    case 'qg':
      return <QG />;
    case 'settings':
      return <Settings />;
    default:
      return <Today />;
  }
}

export function App() {
  const { route } = useLocation();
  const first = useRef(true);
  useEffect(() => {
    document.title = `${TITLES[route]} · Cap`;
    if (first.current) {
      first.current = false;
      return;
    }
    // Changement d'écran : on remonte en haut et on place le focus sur le contenu (lecteurs d'écran).
    window.scrollTo({ top: 0 });
    document.getElementById('contenu')?.focus({ preventScroll: true });
  }, [route]);

  return (
    <ToastProvider>
      <AppStateProvider>
        <Shell route={route}>
          <Suspense
            fallback={
              <div className="page">
                <div className="panel">
                  <Skeleton lines={5} />
                </div>
              </div>
            }
          >
            <Screen key={route} route={route} />
          </Suspense>
        </Shell>
      </AppStateProvider>
    </ToastProvider>
  );
}
