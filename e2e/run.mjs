// Vérifications de bout en bout sur le build, servi comme sur GitHub Pages (sous /cap/).
// Usage : npm run build:pages && npm run test:e2e   (captures dans e2e/out/)
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { startPagesServer } from './pages-server.mjs';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const root = fileURLToPath(new URL('..', import.meta.url));
const BASE = process.env.BASE_PATH ?? '/cap/';
const PORT = 4321;
// E2E_URL=https://<compte>.github.io/<dépôt>/ pour vérifier le site publié.
const LIVE = process.env.E2E_URL ? new URL(process.env.E2E_URL) : null;
const ORIGIN = LIVE ? LIVE.origin : `http://localhost:${PORT}`;
const SITE = LIVE ? LIVE.href : ORIGIN + BASE;
const OUT = root + 'e2e/out/';
mkdirSync(OUT, { recursive: true });

const results = [];
let failures = 0;
async function check(name, fn) {
  try {
    await fn();
    results.push(`✓ ${name}`);
  } catch (e) {
    failures++;
    results.push(`✗ ${name}\n    ${String(e.message ?? e).split('\n').slice(0, 4).join('\n    ')}`);
  }
}
function assert(c, msg) {
  if (!c) throw new Error(msg);
}

const server = LIVE ? { close() {} } : await startPagesServer(root + 'dist', BASE, PORT);
const browser = await chromium.launch();

const PROFILES = [
  { name: 'pc-clair', ctx: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, colorScheme: 'light' } },
  { name: 'iphone-sombre', ctx: { ...devices['iPhone 14'], colorScheme: 'dark' } },
  { name: 'pc-sombre', ctx: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, colorScheme: 'dark' } },
  { name: 'iphone-clair', ctx: { ...devices['iPhone 14'], colorScheme: 'light' } },
];

async function newPage(profile, opts = {}) {
  const context = await browser.newContext({ ...profile.ctx, locale: 'fr-FR', timezoneId: 'Europe/Paris', acceptDownloads: true, ...opts });
  const page = await context.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  // Les liens directs sont servis par 404.html (statut 404, comme GitHub Pages) : ce message est attendu.
  page.on('console', (m) => m.type() === 'error' && !/status of 404/.test(m.text()) && page.errors.push(m.text()));
  page.on('response', (r) => r.status() >= 400 && r.request().resourceType() !== 'document' && page.errors.push(`HTTP ${r.status()} ${r.url()}`));
  return { context, page };
}

async function expectClipboard(page, value, msg) {
  for (let i = 0; i < 20; i++) {
    if ((await page.evaluate(() => navigator.clipboard.readText())) === value) return;
    await page.waitForTimeout(100);
  }
  throw new Error(msg);
}

async function noOverflow(page, label) {
  const w = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  assert(w[0] <= w[1] + 1, `${label} : débordement horizontal (${w[0]} > ${w[1]})`);
}

async function smallTargets(page) {
  return page.evaluate(() =>
    [...document.querySelectorAll('button, a[href], input:not([type=hidden]), select, [role=tab]')]
      .filter((el) => el.offsetParent && !el.closest('.ribbon, .week-grid, .month-grid, .sr-only, .skip-link'))
      .map((el) => ({ el, r: el.getBoundingClientRect() }))
      .filter(({ r }) => r.width > 0 && (r.height < 32 || r.width < 32))
      .map(({ el, r }) => `${el.tagName.toLowerCase()}«${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30)}» ${Math.round(r.width)}×${Math.round(r.height)}`),
  );
}

for (const profile of PROFILES) {
  const mobile = !!profile.ctx.isMobile;
  const { context, page } = await newPage(profile);
  const P = `[${profile.name}]`;

  await check(`${P} premier lancement sans données compréhensible`, async () => {
    await page.goto(SITE);
    await page.getByRole('button', { name: 'Explorer avec des exemples' }).waitFor();
  });

  await check(`${P} données d'exemple + écran Aujourd'hui`, async () => {
    await page.getByRole('button', { name: 'Explorer avec des exemples' }).click();
    await page.getByText('Reste à vivre').first().waitFor();
    await page.getByText('Paiements à venir').first().waitFor();
    await page.getByText('Loyer').first().waitFor();
    await page.waitForTimeout(1200);
    await noOverflow(page, 'Aujourd’hui');
    await page.screenshot({ path: `${OUT}aujourdhui-${profile.name}.png`, fullPage: true });
  });

  for (const [path, title] of [['budget', 'Budget'], ['agenda?vue=semaine', 'Agenda'], ['mails', 'Mails'], ['parametres', 'Paramètres']]) {
    await check(`${P} lien direct + rechargement /${path}`, async () => {
      const r = await page.goto(SITE + path);
      assert(r.status() === 404 || r.status() === 200, `statut ${r.status()}`);
      await page.getByRole('heading', { level: 1, name: title }).waitFor({ timeout: 5000 });
      await page.reload();
      await page.getByRole('heading', { level: 1, name: title }).waitFor({ timeout: 5000 });
      await page.waitForTimeout(300);
      await noOverflow(page, path);
      if (profile.name === 'pc-clair' || profile.name === 'iphone-sombre') await page.screenshot({ path: `${OUT}${path.split('?')[0]}-${profile.name}.png`, fullPage: !mobile });
    });
  }

  await check(`${P} ajouter une dépense (persistée après rechargement)`, async () => {
    await page.goto(SITE + 'budget');
    await page.getByRole('button', { name: 'Ajouter une opération' }).click();
    const dlg = page.getByRole('dialog');
    await dlg.getByLabel('Montant').fill('12,34');
    await dlg.getByLabel('Libellé').fill(`Test ${profile.name}`);
    await dlg.getByRole('button', { name: 'Ajouter', exact: true }).click();
    await dlg.waitFor({ state: 'detached' });
    await page.reload();
    await page.getByText(`Test ${profile.name}`).first().waitFor();
    await page.getByText('12,34').first().waitFor();
  });

  await check(`${P} modifier un rendez-vous`, async () => {
    await page.goto(SITE + 'agenda?vue=jour');
    await page.getByRole('heading', { level: 1, name: 'Agenda' }).waitFor();
    // Premier rendez-vous de la semaine qui en a un.
    let opened = false;
    for (let i = 0; i < 10 && !opened; i++) {
      const item = page.locator('.day-list .event-row').first();
      if (await item.count()) {
        await item.click();
        opened = true;
      } else await page.getByRole('button', { name: 'Période suivante' }).click();
    }
    assert(opened, 'aucun rendez-vous trouvé');
    const dlg = page.getByRole('dialog');
    const title = dlg.getByLabel('Titre');
    await title.fill('RDV modifié e2e');
    await dlg.getByRole('button', { name: 'Enregistrer' }).click();
    await dlg.waitFor({ state: 'detached' });
    await page.getByText('RDV modifié e2e').first().waitFor();
  });

  await check(`${P} valider une suggestion Gmail`, async () => {
    await page.goto(SITE + 'mails');
    const first = page.locator('section[aria-label="Suggestions à traiter"] li button, section[aria-label="Suggestions à traiter"] li a').first();
    await first.waitFor();
    await first.click();
    const dlg = page.getByRole('dialog');
    await dlg.getByRole('button', { name: 'Ajouter à l’agenda' }).last().click();
    // Heure manquante dans le mail : le formulaire le signale et reste ouvert.
    await dlg.getByText('Complétez le titre, la date et l’heure.').waitFor();
    await dlg.getByLabel('Date').fill('2026-12-11');
    await dlg.getByLabel('Début').fill('20:00');
    await dlg.getByRole('button', { name: 'Ajouter à l’agenda' }).last().click();
    await dlg.waitFor({ state: 'detached' });
    await page.locator('.toast').first().waitFor();
  });

  if (profile.name === 'pc-clair' || profile.name === 'iphone-sombre') {
    await check(`${P} cibles tactiles ≥ 32 px (hors frises)`, async () => {
      for (const path of ['', 'budget', 'mails', 'parametres']) {
        await page.goto(SITE + path);
        await page.waitForTimeout(300);
        const small = await smallTargets(page);
        assert(!mobile || small.length === 0, `/${path} : ${small.slice(0, 6).join(', ')}`);
      }
    });
  }

  if (page.errors.length) results.push(`! ${P} erreurs console : ${[...new Set(page.errors)].slice(0, 5).join(' | ')}`);
  await context.close();
}

// Clavier : lien d'évitement et focus visible.
await check('[pc] navigation clavier et focus visible', async () => {
  const { context, page } = await newPage(PROFILES[0]);
  await page.goto(SITE);
  await page.keyboard.press('Tab');
  const skip = await page.evaluate(() => document.activeElement?.textContent?.trim());
  assert(skip === 'Aller au contenu', `premier Tab : ${skip}`);
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  const outline = await page.evaluate(() => {
    const s = getComputedStyle(document.activeElement);
    return s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2 ? 'ok' : `${s.outlineStyle} ${s.outlineWidth}`;
  });
  assert(outline === 'ok', `focus peu visible : ${outline}`);
  await page.keyboard.press('Enter'); // ouvre l'élément de navigation focalisé
  await context.close();
});

// Mouvement réduit.
await check('[pc] prefers-reduced-motion : transitions quasi nulles', async () => {
  const { context, page } = await newPage(PROFILES[0], { reducedMotion: 'reduce' });
  await page.goto(SITE + 'parametres');
  await page.getByRole('heading', { level: 1, name: 'Paramètres' }).waitFor();
  const d = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--dur-panel').trim());
  assert(/^0|^1ms|^0\.01/.test(d) || d === '1ms', `--dur-panel = ${d}`);
  await context.close();
});

// Sauvegarde → effacement → restauration.
await check('[pc] sauvegarde puis restauration sur un « autre appareil »', async () => {
  const a = await newPage(PROFILES[0]);
  await a.page.goto(SITE);
  await a.page.getByRole('button', { name: 'Explorer avec des exemples' }).click();
  await a.page.getByText('Loyer').first().waitFor();
  await a.page.waitForTimeout(1200);
  await a.page.goto(SITE + 'parametres');
  const [dl] = await Promise.all([a.page.waitForEvent('download'), a.page.getByRole('button', { name: 'Télécharger une sauvegarde' }).click()]);
  const file = OUT + 'sauvegarde-test.json';
  await dl.saveAs(file);
  const json = readFileSync(file, 'utf8');
  assert(!/demo-cap-2026|kdbx|access_token/i.test(json), 'la sauvegarde contient des données du coffre ou un jeton');
  await a.context.close();

  const b = await newPage(PROFILES[0]);
  await b.page.goto(SITE + 'parametres');
  await b.page.locator('input[type=file][accept*="json"]').setInputFiles(file);
  await b.page.getByRole('button', { name: 'Remplacer mes données' }).click();
  await b.page.getByText('Sauvegarde restaurée').waitFor();
  await b.page.goto(SITE + 'budget');
  await b.page.getByText('Loyer').first().waitFor({ timeout: 5000 });
  await b.context.close();
});

// Coffre : ouverture, recherche, copie, verrouillage, sans aucune requête hors du site.
await check('[coffre] ouverture, recherche, copie et verrouillage sans envoi réseau', async () => {
  for (const profile of [PROFILES[0], PROFILES[1]]) {
    const { context, page } = await newPage(profile);
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: ORIGIN });
    const requests = [];
    page.on('request', (r) => requests.push({ url: r.url(), method: r.method(), phase: 'avant' }));
    await page.goto(SITE + 'coffre');
    assert(page.url().endsWith('/coffre/'), `pas de redirection vers /coffre/ : ${page.url()}`);
    await page.getByRole('heading', { level: 1, name: 'Coffre' }).waitFor();
    const csp = await page.evaluate(() => document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.getAttribute('content') ?? '');
    assert(csp.includes("connect-src 'none'"), 'CSP absente');
    await page.waitForLoadState('networkidle');
    requests.forEach((r) => (r.phase = 'chargement'));
    await page.getByLabel('Fichier KeePass (.kdbx)').setInputFiles(root + 'tests/fixtures/coffre-demo.kdbx');
    await page.getByLabel('Mot de passe maître').fill('mauvais');
    await page.getByRole('button', { name: 'Déverrouiller' }).click();
    await page.getByText('Mot de passe ou fichier clé incorrect').waitFor({ timeout: 15000 });
    await page.getByLabel('Mot de passe maître').fill('demo-cap-2026');
    await page.getByRole('button', { name: 'Déverrouiller' }).click();
    await page.getByLabel('Rechercher un compte').waitFor({ timeout: 15000 });
    await page.getByLabel('Rechercher un compte').fill('banque');
    const row = page.locator('.vault-row', { hasText: 'Banque Fictive' });
    await row.waitFor();
    assert((await page.locator('.vault-row').count()) === 1, 'recherche non filtrée');
    assert(!(await page.content()).includes('Bq-Fictif-2026!'), 'mot de passe affiché dans la page');
    await row.getByRole('button', { name: 'Copier l’identifiant' }).click();
    await expectClipboard(page, '00123456', 'identifiant non copié');
    await row.getByRole('button', { name: 'Copier le mot de passe' }).click();
    await expectClipboard(page, 'Bq-Fictif-2026!', 'mot de passe non copié');
    await page.getByText(/effacement dans \d+ s/).first().waitFor();
    await noOverflow(page, 'coffre');
    await page.screenshot({ path: `${OUT}coffre-${profile.name}.png` });
    // Stockage : rien du coffre dans IndexedDB / localStorage.
    const stored = await page.evaluate(async () => {
      const dbs = (await indexedDB.databases?.()) ?? [];
      return { dbs: dbs.map((d) => d.name), ls: Object.keys(localStorage).map((k) => k + '=' + localStorage.getItem(k)).join(';') };
    });
    assert(!stored.dbs.length || !stored.dbs.some((n) => /coffre|vault|kdbx/i.test(n)), `IndexedDB : ${stored.dbs}`);
    assert(!/Bq-Fictif|demo-cap|00123456/.test(stored.ls), 'données du coffre dans localStorage');
    await page.getByRole('button', { name: 'Verrouiller' }).click();
    await page.getByRole('button', { name: 'Déverrouiller' }).waitFor();
    assert(!(await page.content()).includes('Banque Fictive'), 'entrées encore affichées après verrouillage');
    const after = requests.filter((r) => r.phase === 'avant');
    const foreign = requests.filter((r) => !r.url.startsWith(ORIGIN) && !r.url.startsWith('data:') && !r.url.startsWith('blob:'));
    const nonGet = requests.filter((r) => r.method !== 'GET');
    assert(!foreign.length, `requêtes hors site : ${foreign.map((r) => r.url).join(', ')}`);
    assert(!nonGet.length, `requêtes d’envoi : ${nonGet.map((r) => r.method + ' ' + r.url).join(', ')}`);
    assert(after.every((r) => r.url.startsWith(SITE + 'assets/')), `requêtes après chargement : ${after.map((r) => r.url).join(', ')}`);
    results.push(`  ${profile.name} : ${requests.length} requêtes, toutes GET sur ${SITE} ; après chargement : ${after.map((r) => r.url.replace(SITE, '')).join(', ') || 'aucune'}`);
    if (page.errors.length) results.push(`! [coffre ${profile.name}] erreurs console : ${[...new Set(page.errors)].join(' | ')}`);
    await context.close();
  }
});

await check('[coffre] verrouillage automatique après inactivité', async () => {
  const { context, page } = await newPage(PROFILES[0]);
  await page.clock.install();
  await page.goto(SITE + 'coffre/');
  await page.getByLabel('Fichier KeePass (.kdbx)').setInputFiles(root + 'tests/fixtures/coffre-demo.kdbx');
  await page.getByLabel('Mot de passe maître').fill('demo-cap-2026');
  await page.getByRole('button', { name: 'Déverrouiller' }).click();
  await page.getByLabel('Rechercher un compte').waitFor({ timeout: 15000 });
  await page.clock.runFor(6 * 60_000);
  await page.getByRole('button', { name: 'Déverrouiller' }).waitFor({ timeout: 5000 });
  await context.close();
});

await browser.close();
server.close();
const report = results.join('\n');
writeFileSync(OUT + 'rapport.txt', report + '\n');
console.log(report);
console.log(failures ? `\n${failures} vérification(s) en échec` : '\nToutes les vérifications passent');
process.exit(failures ? 1 : 0);
