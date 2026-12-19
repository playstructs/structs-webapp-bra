// Renders structs-webapp's pages to static HTML, with the Brazilian Portuguese
// overlay applied: the game (templates/game/index.html.twig on
// templates/base.html.twig) and the public Sector Blitz leaderboard
// (templates/sector_blitz/index.html.twig), once for /sector-blitz and once per
// sector, as webapp's routes serve it.
//
// Only what those templates use is understood: blocks, comments, path() of
// their routes, the sector and the webpack asset() call. Anything else Twig-shaped stops the build, so a
// template change upstream is noticed rather than shipped half-rendered.
const fs = require('node:fs');
const path = require('node:path');
const {UPSTREAM_SRC, translate} = require('./translate.cjs');

const BASE = 'templates/base.html.twig';
const GAME = 'templates/game/index.html.twig';
const LEADERBOARD = 'templates/sector_blitz/index.html.twig';
const ROUTES = {app_game: '/', app_sector_blitz: '/sector-blitz'};
const BLOCK = /{%\s*block\s+(\w+)\s*%}([\s\S]*?){%\s*endblock\s*%}/g;

function read(rel, stale) {
  const result = translate(rel, fs.readFileSync(path.join(UPSTREAM_SRC, rel), 'utf8'));
  result.stale.forEach(text => stale.push(`${rel} no longer contains ${JSON.stringify(text)}`));
  return result.code.replace(/{#[\s\S]*?#}/g, '');
}

/**
 * @param {string} indexBundle the built entry, relative to the site root
 * @return {{html: string, stale: string[], dependencies: string[]}}
 */
function renderPage(indexBundle) {
  const stale = [];
  const child = read(GAME, stale);
  const blocks = {};
  for (const [, name, body] of child.matchAll(BLOCK)) {
    blocks[name] = body;
  }

  let html = read(BASE, stale)
    .replace(BLOCK, (match, name, fallback) => blocks[name] ?? fallback)
    .replace(/{{\s*asset\('js\/index\.js',\s*'webpack'\)\s*}}/g, '/' + indexBundle)
    .replace('</head>', '    <link rel="stylesheet" href="/ptbr/ptbr.css">\n    </head>');

  return {html: rendered(html), stale, dependencies: [BASE, GAME].map(rel => path.join(UPSTREAM_SRC, rel))};
}

function rendered(html) {
  const leftover = html.match(/{[{%][\s\S]*?[}%]}/);
  if (leftover) {
    throw new Error(`ptbr: page: unrendered Twig ${JSON.stringify(leftover[0])}`);
  }
  return html;
}

/** The scoring sectors, as SectorBlitzConstants lists them (webapp's route allows the same). */
function sectorIds() {
  const constants = fs.readFileSync(path.join(UPSTREAM_SRC, 'js/constants/SectorBlitzConstants.js'), 'utf8');
  const block = constants.match(/export const SECTORS = [\s\S]*?\]\);/)?.[0] ?? '';
  return [...block.matchAll(/\bid:\s*(\d+)/g)].map(([, id]) => id);
}

/**
 * One contest's leaderboard: /sector-blitz/contest/{contest} and
 * /sector-blitz/contest/{contest}/{sector}. That is a page per contest,
 * which a static site can't build ahead of time, so this page is the site's
 * 404.html: what a static host (GitHub Pages) answers with at any address it
 * has no file for. It reads the contest and the sector from its address, as
 * webapp's routes do, and only then starts the leaderboard. At any other
 * address it goes to the game.
 *
 * @param {string} html the leaderboard page for the latest contest
 * @param {string} bundle the built sectorBlitz entry, relative to the site root
 * @param {string[]} sectors
 * @return {string}
 */
function contestPage(html, bundle, sectors) {
  const script = `<script src="/${bundle}"></script>`;
  if (!html.includes(script)) {
    throw new Error(`ptbr: leaderboard: the page no longer loads ${script}`);
  }
  // A contest's id, as webapp's route requires it (SectorBlitzController::CONTEST_ID).
  const contest = '[1-9][0-9]{0,17}';
  const start = `<script>
            (function () {
              var match = window.location.pathname.match(/^\\/sector-blitz\\/contest\\/(${contest})(?:\\/(${sectors.join('|')}))?\\/?$/);
              if (!match) {
                window.location.replace('${ROUTES.app_game}');
                return;
              }
              var root = document.getElementById('public-leaderboard');
              root.dataset.contest = match[1];
              root.dataset.sector = match[2] || '';
              root.dataset.homeUrl = '${ROUTES.app_sector_blitz}/contest/' + match[1];
              var script = document.createElement('script');
              script.src = '/${bundle}';
              document.body.appendChild(script);
            })();
        </script>`;
  return html.replace(script, () => start);
}

/**
 * @param {string} bundle the built sectorBlitz entry, relative to the site root
 * @return {{pages: Object<string, string>, stale: string[], dependencies: string[]}} html by output path
 */
function renderLeaderboard(bundle) {
  const stale = [];
  const template = read(LEADERBOARD, stale)
    .replace(/{{\s*path\('(\w+)'\)\s*}}/g, (match, route) => {
      if (!(route in ROUTES)) throw new Error(`ptbr: leaderboard: unknown route ${route}`);
      return ROUTES[route];
    })
    // These pages are the latest contest's; one contest's is contestPage.
    .replace(/{{\s*contest\s*\?\?\s*''\s*}}/g, '')
    .replace(/{{\s*contest\s*\?\s*path\('app_sector_blitz_contest',\s*{contest:\s*contest}\)\s*:\s*path\('app_sector_blitz'\)\s*}}/g, ROUTES.app_sector_blitz)
    .replace(/{{\s*asset\('js\/sectorBlitz\.js',\s*'webpack'\)\s*}}/g, '/' + bundle)
    .replace('</head>', '    <link rel="stylesheet" href="/ptbr/ptbr.css">\n    </head>');
  const page = sector => rendered(template.replace(/{{\s*sector\s*\?\?\s*''\s*}}/g, sector));
  const pages = {'sector-blitz/index.html': page('')};
  const sectors = sectorIds();
  for (const id of sectors) {
    pages[`sector-blitz/${id}/index.html`] = page(id);
  }
  pages['404.html'] = contestPage(page(''), bundle, sectors);
  const dependencies = [LEADERBOARD, 'js/constants/SectorBlitzConstants.js'].map(rel => path.join(UPSTREAM_SRC, rel));
  return {pages, stale, dependencies};
}

module.exports = {renderPage, renderLeaderboard};
