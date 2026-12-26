// Renders structs-webapp's pages to static HTML, with the Brazilian Portuguese
// overlay applied: the game (templates/game/index.html.twig on
// templates/base.html.twig) and the public Sector Blitz leaderboard
// (templates/sector_blitz/index.html.twig), once for /sector-blitz and once per
// sector, as webapp's routes serve it.
//
// Only what those templates use is understood: blocks, comments, path() of
// their routes, the sector, asset() and the link preview tags
// (templates/_page_meta.html.twig). robots.txt and sitemap.xml are rendered
// from templates/crawler/. Anything else Twig-shaped stops the build, so a
// template change upstream is noticed rather than shipped half-rendered.
const fs = require('node:fs');
const path = require('node:path');
const {UPSTREAM_SRC, translate} = require('./translate.cjs');

const BASE = 'templates/base.html.twig';
const GAME = 'templates/game/index.html.twig';
const LEADERBOARD = 'templates/sector_blitz/index.html.twig';
const META = 'templates/_page_meta.html.twig';
const ROBOTS = 'templates/crawler/robots.txt.twig';
const SITEMAP = 'templates/crawler/sitemap.xml.twig';
const ROUTES = {app_game: '/', app_sector_blitz: '/sector-blitz', app_sitemap: '/sitemap.xml'};

// webapp takes the host of its absolute URLs (link previews, robots.txt, the
// sitemap) from each request. A static site has one: the site's own, as its
// guild publishes it on chain.
const HOST = 'estrut.net';
const ORIGIN = new URL(`https://${HOST}`).origin;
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

  let html = shared(read(BASE, stale)
    .replace(BLOCK, (match, name, fallback) => blocks[name] ?? fallback)
    .replace(/{{\s*asset\('js\/index\.js',\s*'webpack'\)\s*}}/g, '/' + indexBundle)
    .replace('</head>', '    <link rel="stylesheet" href="/ptbr/ptbr.css">\n    </head>'), ROUTES.app_game, stale);

  return {html: rendered(html), stale, dependencies: [BASE, GAME, META].map(rel => path.join(UPSTREAM_SRC, rel))};
}

const escapeHtml = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * The search and link preview tags (templates/_page_meta.html.twig), as the
 * page includes them with its title and description. Without a host, or for
 * a page served at many addresses, the tags that name the page's own address
 * are left out.
 *
 * @param {string} title
 * @param {string} description
 * @param {string|null} address the page's path on the site
 * @param {string[]} stale
 * @return {string}
 */
function pageMeta(title, description, address, stale) {
  const here = ORIGIN && address !== null ? ORIGIN + address : null;
  return read(META, stale)
    .replace(/{%\s*set origin = 'https:\/\/' ~ app\.request\.httpHost\s*%}\n?/, '')
    .split('\n')
    .filter(line => !/{{\s*origin\b/.test(line) || (/app\.request/.test(line) ? here !== null : ORIGIN !== ''))
    .join('\n')
    .replace(/{{\s*origin ~ app\.request\.(pathInfo|requestUri)\s*}}/g, () => escapeHtml(here))
    .replace(/{{\s*origin\s*}}/g, ORIGIN)
    .replace(/{{\s*title\s*}}/g, () => escapeHtml(title))
    .replace(/{{\s*description\s*}}/g, () => escapeHtml(description))
    .trim();
}

/**
 * What both pages share: the link preview tags and the stylesheets' addresses.
 *
 * @param {string} html
 * @param {string|null} address the page's path on the site; null when it is served at many
 * @param {string[]} stale
 * @return {string}
 */
function shared(html, address, stale) {
  return html
    .replace(/{{\s*include\('_page_meta\.html\.twig',\s*{\s*title:\s*'([^']*)',\s*description:\s*'([^']*)',?\s*},\s*with_context\s*=\s*false\)\s*}}/g,
      (match, title, description) => pageMeta(title, description, address, stale))
    // Symfony's asset() adds a version to the address; a static site serves the file as it is.
    .replace(/{{\s*asset\('(css\/[\w\/.-]+)'\)\s*}}/g, '/$1');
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
  const page = (sector, address) => rendered(shared(template.replace(/{{\s*sector\s*\?\?\s*''\s*}}/g, sector), address, stale));
  // Each is a folder here, so its address ends in a slash.
  const pages = {'sector-blitz/index.html': page('', `${ROUTES.app_sector_blitz}/`)};
  const sectors = sectorIds();
  for (const id of sectors) {
    pages[`sector-blitz/${id}/index.html`] = page(id, `${ROUTES.app_sector_blitz}/${id}/`);
  }
  // Served at any contest's address, so it names none as its own.
  pages['404.html'] = contestPage(page('', null), bundle, sectors);
  const dependencies = [LEADERBOARD, META, 'js/constants/SectorBlitzConstants.js'].map(rel => path.join(UPSTREAM_SRC, rel));
  return {pages, stale, dependencies};
}

/**
 * robots.txt and sitemap.xml (templates/crawler/), which name the site by its
 * full address: none without a host.
 *
 * @return {{files: Object<string, string>, stale: string[], dependencies: string[]}} text by output path
 */
function renderCrawlerFiles() {
  const stale = [];
  const files = {};
  if (ORIGIN) {
    const rendered = (rel, text) => {
      const leftover = text.match(/{[{%][\s\S]*?[}%]}/);
      if (leftover) {
        throw new Error(`ptbr: page: unrendered Twig ${JSON.stringify(leftover[0])} in ${rel}`);
      }
      return text.trim() + '\n';
    };
    const path_ = name => {
      if (!(name in ROUTES)) throw new Error(`ptbr: page: no path for route ${name}`);
      return ROUTES[name];
    };
    files['robots.txt'] = rendered(ROBOTS, read(ROBOTS, stale)
      .replace(/https:\/\/{{\s*app\.request\.httpHost\s*}}{{\s*path\('(\w+)'\)\s*}}/g, (match, name) => ORIGIN + path_(name)));
    files['sitemap.xml'] = rendered(SITEMAP, read(SITEMAP, stale)
      .replace(/{%\s*set origin = 'https:\/\/' ~ app\.request\.httpHost\s*%}\n?/, '')
      // webapp lists the leaderboard while its feature flag is on; this site always has the page.
      .replace(/{%\s*if constant\('App\\\\Constant\\\\FeatureFlags::SECTOR_BLITZ'\)\s*%}\n?([\s\S]*?){%\s*endif\s*%}\n?/g,
        (match, body) => body)
      // The leaderboard is a folder here, so its address ends in a slash.
      .replace(/{{\s*origin ~ path\('(\w+)'\)\s*}}/g, (match, name) => ORIGIN + path_(name) + (name === 'app_sector_blitz' ? '/' : '')));
  }
  const dependencies = [ROBOTS, SITEMAP].map(rel => path.join(UPSTREAM_SRC, rel));
  return {files, stale, dependencies};
}

module.exports = {renderPage, renderLeaderboard, renderCrawlerFiles};
