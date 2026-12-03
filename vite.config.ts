/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
import { copyFileSync } from 'node:fs';

/**
 * Chemin de base : GitHub Pages sert le site sous /<dépôt>/.
 * Le workflow fournit BASE_PATH=/<dépôt>/ ; en local on reste sur « / ».
 */
const base = process.env.BASE_PATH ?? '/';

/**
 * Politique de sécurité stricte pour la page du coffre (uniquement au build,
 * le serveur de dev de Vite a besoin de scripts en ligne).
 * connect-src 'none' interdit tout envoi réseau (fetch, XHR, WebSocket, beacon).
 */
const VAULT_CSP = [
  "default-src 'none'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'none'",
  "manifest-src 'self'",
  "form-action 'none'",
  "base-uri 'none'",
  "frame-src 'none'",
  "worker-src 'none'",
  "object-src 'none'",
].join('; ');

function vaultCsp(): Plugin {
  return {
    name: 'coffre-csp',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        if (!ctx.filename.replace(/\\/g, '/').endsWith('coffre/index.html')) return html;
        return html.replace(
          '<meta charset="UTF-8" />',
          `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${VAULT_CSP}" />`,
        );
      },
    },
  };
}

/** GitHub Pages renvoie 404.html pour toute URL inconnue : on y copie l'application. */
function spaFallback(): Plugin {
  return {
    name: 'spa-404',
    apply: 'build',
    closeBundle() {
      const out = resolve(__dirname, 'dist');
      copyFileSync(resolve(out, 'index.html'), resolve(out, '404.html'));
    },
  };
}

export default defineConfig({
  base,
  plugins: [react(), vaultCsp(), spaFallback()],
  build: {
    target: 'es2022',
    rollupOptions: {
      input: {
        app: resolve(__dirname, 'index.html'),
        coffre: resolve(__dirname, 'coffre/index.html'),
      },
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    setupFiles: ['tests/setup.ts'],
  },
});
