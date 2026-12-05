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
    await page.getByRole('button', { name: 'Ajouter une opération' }).first().click();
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

// ---------------------------------------------------------------- refonte « Obsidienne » : contrastes, fonds, verre, police, cibles
// Mesures faites dans la page (getComputedStyle), sans donnée aléatoire : données d'exemple fixes.
const REFONTE_ROUTES = ['', 'budget', 'agenda?vue=semaine', 'mails', 'parametres'];

// Exécuté dans la page : renvoie les contrastes mesurés (texte principal, texte secondaire) et les fonds.
function mesurerRefonte() {
  const parse = (c) => {
    const m = /^rgba?\(([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)(?:[ ,/]+([\d.]+%?))?\)$/.exec(c.trim());
    if (!m) throw new Error(`couleur non analysable : ${c}`);
    const a = m[4] === undefined ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
    return [+m[1], +m[2], +m[3], a];
  };
  const over = (top, bottom) => top.slice(0, 3).map((v, i) => v * top[3] + bottom[i] * (1 - top[3]));
  const lum = ([r, g, b]) => {
    const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const ratio = (a, b) => {
    const [l1, l2] = [lum(a), lum(b)].sort((x, y) => y - x);
    return (l1 + 0.05) / (l2 + 0.05);
  };
  // Fond effectif : on empile les fonds des ancêtres jusqu'au premier opaque.
  const fond = (el) => {
    const pile = [];
    for (let e = el; e; e = e.parentElement) {
      const c = parse(getComputedStyle(e).backgroundColor);
      if (c[3] > 0) pile.push(c);
      if (c[3] >= 1) break;
    }
    let acc = [255, 255, 255];
    for (const c of pile.reverse()) acc = over(c, acc);
    return acc;
  };
  const texte = (el) => over(parse(getComputedStyle(el).color), fond(el));
  const visible = (e) => {
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden';
  };
  const hex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
  const lib = (el) => `${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]}«${(el.textContent || '').trim().slice(0, 24)}»`;

  const bodyBg = parse(getComputedStyle(document.body).backgroundColor);
  const page = fond(document.body);
  const out = { pageBg: hex(page), bodyOpaque: bodyBg[3] === 1, pageLum: lum(page), pageRgb: page, principal: [], secondaire: [] };
  // Texte principal : couleur du body sur le fond de page ; couleur de chaque carte sur son fond.
  out.principal.push({ sur: 'fond de page', ratio: ratio(texte(document.body), page), detail: `${hex(texte(document.body))} sur ${hex(page)}` });
  for (const p of [...document.querySelectorAll('.panel')].filter(visible).slice(0, 4)) {
    const f = fond(p);
    out.principal.push({ sur: 'carte', ratio: ratio(texte(p), f), detail: `${lib(p)} ${hex(texte(p))} sur ${hex(f)}` });
    out.panelRgb = f;
  }
  // Texte secondaire : tous les .muted visibles qui portent du texte, sur leur fond réel.
  for (const el of document.querySelectorAll('.muted')) {
    if (!visible(el) || !(el.textContent || '').trim()) continue;
    const f = fond(el);
    out.secondaire.push({ sur: el.closest('.panel') ? 'carte' : 'fond de page', ratio: ratio(texte(el), f), detail: `${lib(el)} ${hex(texte(el))} sur ${hex(f)}` });
  }
  // Verre : backdrop-filter sur tout élément visible et ses pseudo-éléments.
  out.verre = [];
  for (const el of document.querySelectorAll('body, body *')) {
    if (!visible(el)) continue;
    for (const pseudo of [null, '::before', '::after']) {
      const s = getComputedStyle(el, pseudo);
      const v = s.getPropertyValue('backdrop-filter') || s.getPropertyValue('-webkit-backdrop-filter');
      if (v && v !== 'none') out.verre.push(`${lib(el)}${pseudo ?? ''} backdrop-filter: ${v}`);
    }
  }
  return out;
}

for (const profile of PROFILES) {
  const mobile = !!profile.ctx.isMobile;
  const sombre = profile.ctx.colorScheme === 'dark';
  const P = `[refonte ${profile.name}]`;
  const { context, page } = await newPage(profile);
  const mesures = {};
  let preparation = null;
  try {
    await page.goto(SITE);
    await page.getByRole('button', { name: 'Explorer avec des exemples' }).click();
    await page.getByText('Reste à vivre').first().waitFor();
    for (const path of REFONTE_ROUTES) {
      await page.goto(SITE + path);
      await page.getByRole('heading', { level: 1 }).first().waitFor({ timeout: 5000 });
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(300);
      mesures[path || 'aujourdhui'] = await page.evaluate(mesurerRefonte);
    }
    // Feuille de dialogue ouverte : c'est là que le verre (flou) se cachait le plus souvent.
    await page.goto(SITE + 'budget');
    await page.getByRole('button', { name: 'Ajouter une opération' }).first().click();
    await page.getByRole('dialog').waitFor();
    await page.waitForTimeout(300);
    mesures['dialogue'] = await page.evaluate(mesurerRefonte);
    mesures['dialogue'].champs = await page.evaluate(() =>
      [...document.querySelectorAll('[role=dialog] input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]), [role=dialog] select, [role=dialog] textarea')]
        .filter((e) => e.getBoundingClientRect().height > 0)
        .map((e) => `${e.tagName.toLowerCase()}«${e.getAttribute('aria-label') || e.id || e.name || ''}» ${Math.round(e.getBoundingClientRect().height)}`),
    );
    mesures['dialogue'].boutons = await page.evaluate(() =>
      [...document.querySelectorAll('[role=dialog] .btn')].filter((e) => e.getBoundingClientRect().height > 0).map((e) => `${(e.textContent || '').trim().slice(0, 20)} ${Math.round(e.getBoundingClientRect().height)}`),
    );
    await page.keyboard.press('Escape');
  } catch (e) {
    preparation = e;
  }
  const mesure = (nom) => {
    if (preparation) throw new Error(`préparation impossible : ${preparation.message}`);
    return mesures[nom];
  };

  await check(`${P} contraste texte principal et secondaire ≥ 4,5:1 (fond de page et cartes)`, async () => {
    const trop = [];
    const vus = { principal: new Set(), secondaire: new Set() };
    for (const [ecran, m] of Object.entries(mesures)) {
      if (preparation) break;
      for (const t of ['principal', 'secondaire']) {
        for (const x of m[t]) {
          vus[t].add(x.sur);
          if (x.ratio < 4.5) trop.push(`${ecran} · ${t} sur ${x.sur} : ${x.ratio.toFixed(2)} (${x.detail})`);
        }
      }
    }
    mesure('aujourdhui');
    assert(!trop.length, `contraste insuffisant : ${[...new Set(trop)].slice(0, 5).join(' ; ')}`);
    // Garde-fou : la vérification doit avoir réellement mesuré les deux supports, sinon elle ne prouve rien.
    for (const t of ['principal', 'secondaire']) for (const sur of ['fond de page', 'carte']) assert(vus[t].has(sur), `aucune mesure du texte ${t} sur ${sur}`);
  });

  await check(`${P} fond de page ${sombre ? 'quasi noir, pas verdâtre' : 'jamais blanc pur'}`, async () => {
    const m = mesure('aujourdhui');
    const [r, g, b] = m.pageRgb.map(Math.round);
    assert(m.bodyOpaque, 'le fond du body est transparent');
    if (sombre) {
      assert(m.pageLum < 0.01, `fond ${m.pageBg} trop clair pour du quasi noir (luminance ${m.pageLum.toFixed(4)})`);
      assert(!(g > r && g > b), `fond ${m.pageBg} verdâtre (composante verte dominante)`);
    } else {
      assert(!(r === 255 && g === 255 && b === 255), `fond de page ${m.pageBg} : blanc pur interdit`);
      assert(m.pageLum < 0.95, `fond ${m.pageBg} trop proche du blanc (luminance ${m.pageLum.toFixed(3)})`);
      if (m.panelRgb) assert(!m.panelRgb.every((v) => Math.round(v) === 255), 'carte en blanc pur (#fff interdit)');
    }
  });

  await check(`${P} aucun backdrop-filter actif (écrans et dialogue ouvert)`, async () => {
    mesure('aujourdhui');
    const verre = Object.entries(mesures).flatMap(([ecran, m]) => m.verre.map((v) => `${ecran} : ${v}`));
    assert(!verre.length, `verre résiduel : ${[...new Set(verre)].slice(0, 4).join(' ; ')}`);
  });

  await check(`${P} police Inter en tête de pile et chargée`, async () => {
    mesure('aujourdhui');
    const f = await page.evaluate(async () => {
      await document.fonts.ready;
      return {
        pile: getComputedStyle(document.body).fontFamily,
        check: document.fonts.check('16px "Inter Variable"') && document.fonts.check('600 16px "Inter Variable"'),
        // check() renvoie aussi true quand aucune police ne correspond : on exige une FontFace réellement chargée.
        chargees: [...document.fonts].filter((x) => x.status === 'loaded').map((x) => x.family.replace(/"/g, '')),
      };
    });
    const premiere = f.pile.split(',')[0].trim().replace(/["']/g, '');
    assert(/^Inter/.test(premiere), `police du body : ${f.pile}`);
    assert(f.check, 'document.fonts.check(Inter Variable) est faux');
    assert(f.chargees.some((n) => /^Inter/.test(n)), `aucune FontFace Inter chargée (chargées : ${f.chargees.join(', ') || 'aucune'})`);
  });

  if (mobile) {
    await check(`${P} boutons et champs principaux ≥ 44 px de haut`, async () => {
      mesure('aujourdhui');
      const trop = [];
      // Boutons standard (hors .btn-sm), navigation du bas, champs de saisie, sur les écrans principaux.
      for (const path of REFONTE_ROUTES) {
        await page.goto(SITE + path);
        await page.getByRole('heading', { level: 1 }).first().waitFor({ timeout: 5000 });
        await page.waitForTimeout(200);
        const petits = await page.evaluate(() =>
          [...document.querySelectorAll('.btn:not(.btn-sm), .nav-item, input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]), select, textarea')]
            .filter((el) => !el.closest('.sr-only, .skip-link, .ribbon, .week-grid, .month-grid'))
            .map((el) => ({ el, r: el.getBoundingClientRect() }))
            .filter(({ r }) => r.width > 0 && r.height > 0 && r.height < 43.5)
            .map(({ el, r }) => `${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]}«${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 24)}» ${Math.round(r.height * 10) / 10} px`),
        );
        petits.forEach((p) => trop.push(`/${path.split('?')[0]} ${p}`));
      }
      mesures['dialogue'].champs.concat(mesures['dialogue'].boutons).forEach((c) => parseFloat(c.split(' ').pop()) < 43.5 && trop.push(`dialogue ${c} px`));
      assert(!trop.length, `trop petit : ${[...new Set(trop)].slice(0, 6).join(' ; ')}`);
    });

    await check(`${P} commutateurs segmentés ≥ 44 px`, async () => {
      const trop = [];
      for (const path of ['budget', 'agenda?vue=semaine', 'parametres']) {
        await page.goto(SITE + path);
        await page.getByRole('heading', { level: 1 }).first().waitFor({ timeout: 5000 });
        trop.push(...(await page.evaluate((p) => [...document.querySelectorAll('.segmented button')]
          .map((b) => [b, b.getBoundingClientRect().height]).filter(([, h]) => h > 0 && h < 43.5)
          .map(([b, h]) => `/${p.split('?')[0]} «${b.textContent.trim()}» ${h} px`), path)));
      }
      assert(!trop.length, `trop petit : ${trop.join(' ; ')}`);
    });
  }

  if (page.errors.length) results.push(`! ${P} erreurs console : ${[...new Set(page.errors)].slice(0, 5).join(' | ')}`);
  await context.close();
}

// Clavier : lien d'évitement et focus visible.
await check('[pc] navigation clavier et focus visible', async () => {
  const { context, page } = await newPage(PROFILES[0]);
  await page.goto(SITE);
  await page.getByRole('button', { name: 'Explorer avec des exemples' }).waitFor(); // appli montée avant de presser Tab
  await page.keyboard.press('Tab');
  const skip = await page.evaluate(() => document.activeElement?.textContent?.trim());
  assert(skip === 'Aller au contenu', `premier Tab : ${skip}`);
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  const outline = await page.evaluate(() => {
    const s = getComputedStyle(document.activeElement);
    // Anneau de focus = vrai contour (outline) de 2 px décalé de 2 px (double anneau avec le fond), couleur opaque.
    const w = parseFloat(s.outlineWidth);
    const off = parseFloat(s.outlineOffset);
    return s.outlineStyle === 'solid' && w >= 2 && off >= 2 && !/rgba\(.*, 0\)/.test(s.outlineColor) ? 'ok' : `outline ${s.outlineStyle} ${s.outlineWidth} décalage ${s.outlineOffset} ${s.outlineColor}`;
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


// ---------------------------------------------------------------- onglet QG (données servies par des fixtures)
const QG_AGENTS = readFileSync(root + 'tests/fixtures/qg/agents.json', 'utf8');
const QG_ETAT = readFileSync(root + 'tests/fixtures/qg/etat.json', 'utf8');
const QG_NB = JSON.parse(QG_AGENTS).agents.length;
// Dans les fixtures : 2 au travail (leo, basile), 2 à l'accord/en attente (yohan, ines), 2 absents (forge par défaut, nora),
// « fantome » est dans l'état mais pas dans l'équipe ; tous les autres en pause.
const QG_PAUSE = QG_NB - 2 - 2 - 2;
const QG_GLOB = '**/YohanLng/cap/etat/*.json*';

async function servirQG(page, { agents = QG_AGENTS, etat = QG_ETAT, status = 200, hits } = {}) {
  await page.route(QG_GLOB, (route) => {
    const url = route.request().url();
    hits?.push(url);
    const corps = url.includes('/agents.json') ? agents : etat;
    return route.fulfill({ status, contentType: 'application/json; charset=utf-8', headers: { 'access-control-allow-origin': '*' }, body: status === 200 ? corps : '{"message":"erreur simulée"}' });
  });
}
const spriteLeo = (page) => page.locator('.qg-agent', { hasText: 'Léo' }).locator('.qg-perso').innerHTML();

for (const profile of [PROFILES[0], PROFILES[1]]) {
  const mobile = !!profile.ctx.isMobile;
  const P = `[qg ${profile.name}]`;

  await check(`${P} titre, 26 agents, mission et compteurs`, async () => {
    const { context, page } = await newPage(profile);
    const hits = [];
    await servirQG(page, { hits });
    await page.goto(SITE + 'qg');
    await page.getByRole('heading', { level: 1, name: 'QG' }).waitFor({ timeout: 5000 });
    assert((await page.title()) === 'QG · Cap', `titre « ${await page.title()} »`);
    await page.locator('.qg-agent').first().waitFor({ timeout: 5000 });
    const n = await page.locator('.qg-agent').count();
    assert(n === QG_NB && n === 26, `${n} agents affichés (attendu 26)`);
    await page.getByText('Mission de test').waitFor();
    const c = (await page.locator('.qg-compteurs').innerText()).replace(/\s+/g, ' ');
    assert(/2 au travail/.test(c), `compteur travail : ${c}`);
    assert(new RegExp(`${QG_PAUSE} en pause`).test(c), `compteur pause : ${c}`);
    assert(/2 attendent ton accord/.test(c), `compteur accord : ${c}`);
    // libellés accessibles : un agent par statut
    for (const re of [/Léo.*au travail : Onglet QG/, /Yohan.*attend ton accord/, /Inès.*en attente/, /Forge.*absent/, /Nora.*absent/]) {
      assert((await page.getByRole('button', { name: re }).count()) === 1, `libellé introuvable : ${re}`);
    }
    assert((await page.getByText('Inconnu de l’équipe').count()) + (await page.getByText('fantome').count()) === 0, 'agent hors équipe affiché');
    assert(hits.some((u) => u.includes('/agents.json?m=')) && hits.some((u) => u.includes('/etat.json?m=')), `URL anti-cache absente : ${hits.join(', ')}`);
    await page.getByText(/Mis à jour à/).waitFor();
    await page.getByText('attend ton accord').first().waitFor(); // fil d'activité
    await noOverflow(page, 'QG');
    await page.screenshot({ path: `${OUT}qg-${profile.name}.png`, fullPage: true });
    if (page.errors.length) throw new Error(`erreurs console : ${[...new Set(page.errors)].join(' | ')}`);
    await context.close();
  });

  await check(`${P} fiche d'un agent : ouverture, ?agent=, Échap`, async () => {
    const { context, page } = await newPage(profile);
    await servirQG(page);
    await page.goto(SITE + 'qg');
    await page.locator('.qg-agent').first().waitFor({ timeout: 5000 });
    await page.getByRole('button', { name: /^Léo,/ }).click();
    const dlg = page.getByRole('dialog');
    await dlg.waitFor({ timeout: 3000 });
    assert(/[?&]agent=leo\b/.test(page.url()), `URL sans ?agent=leo : ${page.url()}`);
    await dlg.getByText('Onglet QG').waitFor();
    await dlg.getByText('2 missions terminées').waitFor();
    await noOverflow(page, 'fiche QG');
    await page.screenshot({ path: `${OUT}qg-fiche-${profile.name}.png` });
    await page.keyboard.press('Escape');
    await dlg.waitFor({ state: 'detached', timeout: 3000 });
    assert(!/agent=/.test(page.url()), `?agent= encore dans l’URL : ${page.url()}`);
    // lien direct vers la fiche, puis agent inconnu : pas de fiche, pas de plantage
    await page.goto(SITE + 'qg?agent=yohan');
    await page.getByRole('dialog').waitFor({ timeout: 5000 });
    await page.goto(SITE + 'qg?agent=nimporte');
    await page.locator('.qg-agent').first().waitFor({ timeout: 5000 });
    assert((await page.getByRole('dialog').count()) === 0, 'fiche ouverte pour un agent inconnu');
    if (page.errors.length) throw new Error(`erreurs console : ${[...new Set(page.errors)].join(' | ')}`);
    await context.close();
  });

  await check(`${P} données en échec (500) : message d’erreur et bouton Actualiser, puis reprise`, async () => {
    const { context, page } = await newPage(profile);
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));
    await servirQG(page, { status: 500 });
    await page.goto(SITE + 'qg');
    await page.getByText('Impossible de charger le QG').waitFor({ timeout: 5000 });
    await page.getByText('Données indisponibles').waitFor();
    const bouton = page.getByRole('button', { name: 'Actualiser' });
    await bouton.waitFor();
    assert(await bouton.isEnabled(), 'bouton Actualiser désactivé');
    assert((await page.locator('.qg-agent').count()) === 0, 'agents affichés malgré l’erreur');
    await noOverflow(page, 'QG en erreur');
    await page.screenshot({ path: `${OUT}qg-erreur-${profile.name}.png` });
    // le réseau revient : Actualiser récupère les données
    await page.unroute(QG_GLOB);
    await servirQG(page);
    await bouton.click();
    await page.locator('.qg-agent').first().waitFor({ timeout: 5000 });
    assert((await page.locator('.qg-agent').count()) === QG_NB, 'agents absents après reprise');
    assert((await page.getByText('Données indisponibles').count()) === 0, 'message d’erreur persistant après reprise');
    assert(!pageErrors.length, `erreurs JS : ${pageErrors.join(' | ')}`);
    await context.close();
  });

  await check(`${P} échec après un succès : dernières données conservées et signalées`, async () => {
    const { context, page } = await newPage(profile);
    await servirQG(page);
    await page.goto(SITE + 'qg');
    await page.locator('.qg-agent').first().waitFor({ timeout: 5000 });
    await page.unroute(QG_GLOB);
    await page.route(QG_GLOB, (r) => r.abort('failed'));
    await page.getByRole('button', { name: 'Actualiser' }).click();
    await page.getByText(/Données indisponibles · dernières données de/).waitFor({ timeout: 5000 });
    assert((await page.locator('.qg-agent').count()) === QG_NB, 'agents disparus après un échec');
    await page.getByText('Mission de test').waitFor();
    // rechargement avec réseau coupé : le cache localStorage prend le relais
    await page.reload();
    await page.locator('.qg-agent').first().waitFor({ timeout: 5000 });
    assert((await page.locator('.qg-agent').count()) === QG_NB, 'cache non utilisé après rechargement');
    await context.close();
  });
}

await check('[qg] aucun défilement horizontal à 390 px (liste et fiche ouverte)', async () => {
  const { context, page } = await newPage({ ctx: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'light' } });
  await servirQG(page);
  await page.goto(SITE + 'qg');
  await page.locator('.qg-agent').first().waitFor({ timeout: 5000 });
  await page.waitForTimeout(500);
  assert((await page.evaluate(() => window.innerWidth)) === 390, 'viewport ≠ 390');
  await noOverflow(page, 'QG 390');
  const qg = await page.evaluate(() => document.querySelector('.qg-space').scrollWidth - document.querySelector('.qg-space').clientWidth);
  assert(qg <= 1, `open space plus large que son conteneur (${qg}px)`);
  await page.getByRole('button', { name: /^Basile,/ }).click();
  await page.getByRole('dialog').waitFor();
  await noOverflow(page, 'fiche 390');
  await context.close();
});

await check('[qg] prefers-reduced-motion : sprite figé ; sinon il s’anime', async () => {
  const mesure = async (opts) => {
    const { context, page } = await newPage(PROFILES[0], opts);
    await servirQG(page);
    await page.goto(SITE + 'qg');
    await page.locator('.qg-agent').first().waitFor({ timeout: 5000 });
    const vus = new Set([await spriteLeo(page)]);
    for (let i = 0; i < 6; i++) {
      await page.waitForTimeout(400);
      vus.add(await spriteLeo(page));
    }
    await context.close();
    return vus.size;
  };
  const fige = await mesure({ reducedMotion: 'reduce' });
  assert(fige === 1, `sprite modifié ${fige - 1} fois malgré reduced-motion`);
  const anime = await mesure({ reducedMotion: 'no-preference' });
  assert(anime > 1, 'sans reduced-motion le sprite ne bouge pas (test non discriminant)');
});

await browser.close();
server.close();
const report = results.join('\n');
writeFileSync(OUT + 'rapport.txt', report + '\n');
console.log(report);
console.log(failures ? `\n${failures} vérification(s) en échec` : '\nToutes les vérifications passent');
process.exit(failures ? 1 : 0);
