/*
 * Page du coffre : isolée du reste de l'application.
 * - aucun script tiers (pas de Google Identity Services), aucune télémétrie ;
 * - au build, une politique CSP « connect-src 'none' » interdit tout envoi réseau ;
 * - n'importe ni IndexedDB ni le module de synchronisation.
 */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../styles/tokens.css';
import '../styles/base.css';
import '../styles/components.css';
import '../styles/screens.css';
import './vault.css';
import { applyTheme, storedTheme } from '../lib/theme';
import { VaultApp } from './VaultApp';

applyTheme(storedTheme());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <VaultApp />
  </StrictMode>,
);
