// Builds structs-webapp's client (the structs-webapp submodule) as a static
// Brazilian Portuguese site, estrut.net. structs-webapp's own webpack config is the starting point, so
// its entry, resolution, loaders and plugins follow upstream; this file only
// adds the Portuguese overlay, the rendered page and the static files, and points
// the output at dist/.
const fs = require('node:fs');
const path = require('node:path');
const webpack = require('webpack');
const {UPSTREAM_SRC} = require('./ptbr/translate.cjs');
const {renderPage, renderLeaderboard, renderCrawlerFiles} = require('./ptbr/page.cjs');

const upstreamConfigFile = path.join(UPSTREAM_SRC, 'webpack.config.js');
if (!fs.existsSync(upstreamConfigFile)) {
  throw new Error('structs-webapp is missing: run `git submodule update --init`');
}
const upstream = require(upstreamConfigFile);

const PUBLIC_DIRS = [
  path.join(UPSTREAM_SRC, 'public'),
  path.join(__dirname, 'ptbr/public'),
];

// Upstream's public/ is served by PHP: skip the front controller, Apache's
// rules and anything a local upstream build left there (ours replace them).
const SKIP = /^(index\.php|\.htaccess|data\/(?!journal\/)|js\/(index|sectorBlitz|test|vendors-)|js\/manifest\.json|js\/workers\/)|(^|\/)\.DS_Store$/;

// The guild this site serves, VitalityDAO, fixed: never looked up, nor set
// per build (ptbr/runtime/guild.js). Its services are read from its guild.json
// on the chain's public node.
const GUILD_ID = '0-7';
const DEFAULT_LCD = 'https://public.testnet.structs.network';
// Used only when the guild's guild.json can't be read and none was read before.
const FALLBACK = {
  api: 'https://beta.playstructs.com/api',
  grass: 'wss://beta.playstructs.com:1443',
  chainWs: 'wss://public.testnet.structs.network:26657',
};

function walk(dir, base = dir, out = []) {
  for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(file, base, out);
    } else {
      out.push(path.relative(base, file).split(path.sep).join('/'));
    }
  }
  return out;
}

/** Emits index.html and every static file, in dev (memory) as in a build. */
class PtbrSitePlugin {
  apply(compiler) {
    const {Compilation, sources, WebpackError} = compiler.webpack;
    compiler.hooks.thisCompilation.tap('PtbrSitePlugin', compilation => {
      compilation.hooks.processAssets.tap({
        name: 'PtbrSitePlugin', stage: Compilation.PROCESS_ASSETS_STAGE_ADDITIONAL,
      }, () => {
        for (const dir of PUBLIC_DIRS) {
          compilation.contextDependencies.add(dir);
          for (const rel of walk(dir)) {
            if (dir === PUBLIC_DIRS[0] && SKIP.test(rel)) {
              continue;
            }
            // Served as upstream ships them: marked minimized so no minifier rewrites them.
            const asset = new sources.RawSource(fs.readFileSync(path.join(dir, rel)));
            compilation.getAsset(rel)
              ? compilation.updateAsset(rel, asset, {minimized: true})
              : compilation.emitAsset(rel, asset, {minimized: true});
          }
        }

        const files = compilation.entrypoints.get('index').getFiles().filter(file => file.endsWith('.js'));
        if (files.length !== 1) {
          throw new Error('Expected one JavaScript bundle for index');
        }
        const {html, stale, dependencies} = renderPage(files[0]);
        dependencies.forEach(file => compilation.fileDependencies.add(file));
        compilation.contextDependencies.add(path.join(__dirname, 'ptbr/strings/templates'));
        stale.forEach(message => compilation.warnings.push(new WebpackError(`ptbr: ${message}`)));
        compilation.emitAsset('index.html', new sources.RawSource(html), {minimized: true});
        // robots.txt and sitemap.xml, as webapp's routes answer them.
        const crawler = renderCrawlerFiles();
        crawler.dependencies.forEach(file => compilation.fileDependencies.add(file));
        crawler.stale.forEach(message => compilation.warnings.push(new WebpackError(`ptbr: ${message}`)));
        for (const [file, text] of Object.entries(crawler.files)) {
          compilation.emitAsset(file, new sources.RawSource(text), {minimized: true});
        }

        // The public Sector Blitz leaderboard, at /sector-blitz and /sector-blitz/<sector>.
        const leaderboardFiles = compilation.entrypoints.get('sectorBlitz').getFiles().filter(file => file.endsWith('.js'));
        if (leaderboardFiles.length !== 1) {
          throw new Error('Expected one JavaScript bundle for sectorBlitz');
        }
        const leaderboard = renderLeaderboard(leaderboardFiles[0]);
        leaderboard.dependencies.forEach(file => compilation.fileDependencies.add(file));
        leaderboard.stale.forEach(message => compilation.warnings.push(new WebpackError(`ptbr: ${message}`)));
        for (const [file, page] of Object.entries(leaderboard.pages)) {
          compilation.emitAsset(file, new sources.RawSource(page), {minimized: true});
        }
      });
    });
  }
}

module.exports = (env, argv) => {
  const config = {
    guildId: GUILD_ID,
    lcd: process.env.PTBR_LCD_URL || DEFAULT_LCD,
    // Set, these override what the guild publishes.
    api: (process.env.PTBR_GUILD_API || '').replace(/\/+$/, ''),
    grass: process.env.PTBR_GRASS_URL || '',
    chainWs: process.env.PTBR_CHAIN_WS || '',
    fallback: FALLBACK,
  };

  const plugins = upstream.plugins
    .filter(plugin => plugin.constructor.name !== 'AssetManifestPlugin')
    // Rebuilt on this webpack: upstream's copy comes from its own node_modules.
    .map(plugin => plugin.constructor.name === 'ProvidePlugin'
      ? new webpack.ProvidePlugin(plugin.definitions)
      : plugin);

  return {
    ...upstream,
    context: UPSTREAM_SRC,
    // Both pages start with the overlay's runtime: its guild is where they read from.
    entry: {
      index: [path.join(__dirname, 'ptbr/runtime/index.js'), upstream.entry.index],
      sectorBlitz: [path.join(__dirname, 'ptbr/runtime/index.js'), upstream.entry.sectorBlitz],
    },
    output: {
      ...upstream.output,
      path: path.resolve(__dirname, 'dist'),
      filename: 'js/' + upstream.output.filename,
      chunkFilename: 'js/' + upstream.output.chunkFilename,
      publicPath: '/',
      clean: true,
    },
    module: {
      ...upstream.module,
      rules: [
        {
          test: /\.js$/,
          include: path.join(UPSTREAM_SRC, 'js'),
          exclude: path.join(UPSTREAM_SRC, 'js/ts'),
          enforce: 'pre',
          loader: path.join(__dirname, 'ptbr/loader.cjs'),
        },
        ...upstream.module.rules,
      ],
    },
    plugins: [
      ...plugins,
      new webpack.DefinePlugin({
        __PTBR_CONFIG__: JSON.stringify(config),
      }),
      new PtbrSitePlugin(),
    ],
    performance: {hints: false},
    devServer: {
      port: 5181,
      static: false,
      // As GitHub Pages does: 404.html wherever there is no file.
      historyApiFallback: {index: '/404.html'},
      hot: false,
      liveReload: true,
      client: {overlay: {errors: true, warnings: false}},
    },
  };
};
