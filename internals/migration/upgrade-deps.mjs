#!/usr/bin/env node
/**
 * Generic dependency modernizer.
 *
 * For every dependency that is NOT part of the boilerplate it:
 *   1. swaps packages that are dead/renamed for their successor (REPLACEMENTS)
 *   2. resolves the newest stable version whose peerDependencies and
 *      engines.node fit the target stack (React 19, Node 24, …) – walking
 *      down the version list when `latest` does not fit
 *   3. reports major-version jumps with a changelog link and deprecation notices
 *
 * Used by migrate-to-v5.mjs, and runnable on its own against any project:
 *   node internals/migration/upgrade-deps.mjs /abs/path/to/app [--dry-run] [--json]
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { styleText } from 'node:util';

const require = createRequire(import.meta.url);
const semver = require('semver');

/** Packages whose maintained successor is a different package. */
export const REPLACEMENTS = {
  '@material-ui/core': {
    to: ['@mui/material', '@emotion/react', '@emotion/styled'],
    note: 'Material-UI v4 → MUI; run `npx @mui/codemod@latest v5.0.0/preset-safe app`, then the v6–v9 guides',
    codemod:
      'npx --yes @mui/codemod@latest v5.0.0/preset-safe app --jscodeshift="--extensions=js,jsx"',
  },
  '@material-ui/icons': { to: ['@mui/icons-material'] },
  '@material-ui/lab': { to: ['@mui/lab'] },
  '@material-ui/styles': {
    to: [],
    note: 'makeStyles/withStyles have no React 19 equivalent: rewrite with styled() or the sx prop',
  },
  '@material-ui/pickers': {
    to: ['@mui/x-date-pickers'],
    note: 'API changed completely; see MUI X docs',
  },
  'react-router-redux': {
    to: ['redux-first-history'],
    note: 'already wired in utils/history.js',
  },
  'connected-react-router': {
    to: ['redux-first-history'],
    note: 'already wired in utils/history.js',
  },
  'react-loadable': { to: [], note: 'use React.lazy via utils/loadable.js' },
  'loadable-components': {
    to: [],
    note: 'renamed to @loadable/component; the boilerplate uses React.lazy via utils/loadable.js',
  },
  'react-hot-loader': {
    to: [],
    note: 'react-refresh is configured by the boilerplate',
  },
  '@hot-loader/react-dom': { to: [] },
  recompose: { to: [], note: 'unmaintained; rewrite HOCs as hooks' },
  enzyme: {
    to: [],
    note: 'no React 17+ adapter; rewrite tests with @testing-library/react',
  },
  'enzyme-adapter-react-16': { to: [] },
  'enzyme-to-json': { to: [] },
  'react-test-renderer': {
    to: [],
    note: 'deprecated by React 19; use @testing-library/react',
  },
  'react-testing-library': { to: ['@testing-library/react'] },
  'jest-dom': { to: ['@testing-library/jest-dom'] },
  'node-sass': {
    to: ['sass', 'sass-loader'],
    note: 'node-sass is deprecated; the .scss webpack rule is re-added automatically',
  },
  'react-query': {
    to: ['@tanstack/react-query'],
    note: 'imports change to @tanstack/react-query; run `npx @tanstack/react-query-codemod`',
  },
  'react-table': {
    to: ['@tanstack/react-table'],
    note: 'v8 API is different (headless hooks); manual rewrite',
  },
  'react-apollo': {
    to: ['@apollo/client'],
    note: 'hooks live in @apollo/client',
  },
  'apollo-boost': { to: ['@apollo/client'] },
  'apollo-client': { to: ['@apollo/client'] },
  request: {
    to: [],
    note: 'deprecated; use fetch (built into Node 24 and browsers)',
  },
  'request-promise': { to: [] },
  moment: {
    to: [],
    note: 'moment is in maintenance mode; consider dayjs or date-fns (kept for now, still works)',
    keep: true,
  },
  'babel-polyfill': { to: [] },
  '@babel/polyfill': { to: [] },
  'core-js': {
    to: ['core-js'],
    note: 'only needed with preset-env useBuiltIns',
  },
  'redux-devtools-extension': {
    to: [],
    note: 'Redux Toolkit configureStore enables devtools itself',
  },
  'react-redux-toastr': { to: ['react-toastify'], note: 'API differs' },
  'react-addons-css-transition-group': {
    to: ['react-transition-group'],
    note: 'API differs (CSSTransition)',
  },
  'react-addons-test-utils': { to: [] },
  'react-addons-shallow-compare': { to: [], note: 'use React.memo' },
  'prop-types-extra': { to: [] },
  tslint: { to: [], note: 'use ESLint (eslint.config.js)' },
  'awesome-typescript-loader': { to: ['ts-loader'] },
  'extract-text-webpack-plugin': { to: ['mini-css-extract-plugin'] },
  'uglifyjs-webpack-plugin': {
    to: [],
    note: 'terser-webpack-plugin is built into webpack 5',
  },
  'optimize-css-assets-webpack-plugin': {
    to: ['css-minimizer-webpack-plugin'],
  },
  'babel-preset-es2015': { to: [] },
  'babel-preset-react': { to: [] },
  'babel-preset-stage-0': { to: [] },
  'babel-loader': { to: ['babel-loader'] },
  'redux-immutable': {
    to: [],
    note: 'reducers use immer now; immutable.js state needs a manual rewrite',
  },
  immutable: {
    to: [],
    note: 'kept; immer replaces it in the boilerplate but your own usage still works',
    keep: true,
  },
};

/** Webpack loaders that need a rule re-added to the v5 base config. */
const LOADER_RULES = {
  sass: {
    deps: ['sass', 'sass-loader'],
    rule: `      {
        test: /\\.s[ac]ss$/,
        use: ['style-loader', 'css-loader', 'sass-loader'],
      },\n`,
  },
  less: {
    deps: ['less', 'less-loader'],
    rule: `      {
        test: /\\.less$/,
        use: ['style-loader', 'css-loader', 'less-loader'],
      },\n`,
  },
  stylus: {
    deps: ['stylus', 'stylus-loader'],
    rule: `      {
        test: /\\.styl$/,
        use: ['style-loader', 'css-loader', 'stylus-loader'],
      },\n`,
  },
};

const npmView = (spec, fields = []) => {
  try {
    const out = execFileSync('npm', ['view', spec, ...fields, '--json'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return out.trim() ? JSON.parse(out) : null;
  } catch {
    return null;
  }
};

const isStable = v => semver.valid(v) && !semver.prerelease(v);

/**
 * Does a version's metadata fit the target stack?
 * `stack` = { name: exactVersion } for everything pinned in the target app
 * `nodeVersion` = the Node version the app will run on
 */
function fits(meta, stack, nodeVersion) {
  const reasons = [];
  const peers = meta.peerDependencies || {};
  for (const [peer, range] of Object.entries(peers)) {
    if (!stack[peer]) continue; // peer not in the app; npm will resolve it
    if (meta.peerDependenciesMeta?.[peer]?.optional) continue;
    if (!semver.satisfies(stack[peer], range, { includePrerelease: true })) {
      reasons.push(`peer ${peer}@${range} (app has ${stack[peer]})`);
    }
  }
  const node = meta.engines?.node || meta['engines.node'];
  if (node && !semver.satisfies(nodeVersion, node)) {
    reasons.push(`engines.node ${node}`);
  }
  return { ok: reasons.length === 0, reasons };
}

/**
 * Highest stable version of `name` that fits the stack. Checks `latest` first,
 * then walks down the published versions (newest first, at most `maxProbe`).
 */
export function resolveCompatible(name, stack, nodeVersion, maxProbe = 25) {
  const info = npmView(name, [
    'versions',
    'dist-tags.latest',
    'deprecated',
    'peerDependencies',
    'peerDependenciesMeta',
    'engines.node',
    'repository.url',
    'homepage',
  ]);
  if (!info) return { error: 'not found on the registry' };
  const latest = info['dist-tags.latest'];
  const latestMeta = {
    peerDependencies: info.peerDependencies,
    peerDependenciesMeta: info.peerDependenciesMeta,
    engines: { node: info['engines.node'] },
  };
  const repo = (info['repository.url'] || info.homepage || '')
    .replace(/^git\+/, '')
    .replace(/\.git$/, '')
    .replace(/^git:\/\//, 'https://')
    .replace(/^ssh:\/\/git@/, 'https://')
    .replace(/#.*$/, '');
  const base = { latest, deprecated: info.deprecated || null, repo };
  const check = fits(latestMeta, stack, nodeVersion);
  if (check.ok) return { ...base, version: latest, probed: 0 };

  const versions = (
    Array.isArray(info.versions) ? info.versions : [info.versions]
  )
    .filter(isStable)
    .sort(semver.rcompare)
    .filter(v => v !== latest)
    .slice(0, maxProbe);
  for (const v of versions) {
    const meta = npmView(`${name}@${v}`, [
      'peerDependencies',
      'peerDependenciesMeta',
      'engines.node',
    ]);
    if (!meta) continue;
    const c = fits(
      {
        peerDependencies: meta.peerDependencies,
        peerDependenciesMeta: meta.peerDependenciesMeta,
        engines: { node: meta['engines.node'] },
      },
      stack,
      nodeVersion,
    );
    if (c.ok)
      return {
        ...base,
        version: v,
        probed: versions.indexOf(v) + 1,
        latestBlockedBy: check.reasons,
      };
  }
  return { ...base, version: null, latestBlockedBy: check.reasons };
}

/**
 * Upgrade every dependency of `pkg` that is not in `pinned` (the boilerplate's
 * own dependency map). Mutates and returns `pkg`; returns a report too.
 */
export function upgradeDependencies(
  pkg,
  { pinned, nodeVersion, log = () => {} },
) {
  const report = {
    upgraded: [],
    replaced: [],
    removed: [],
    unresolved: [],
    majors: [],
    deprecated: [],
    notes: [],
    codemods: [],
    loaders: [],
  };
  const sections = ['dependencies', 'devDependencies'];
  sections.forEach(s => {
    pkg[s] = pkg[s] || {};
  });
  const stack = { ...pkg.dependencies, ...pkg.devDependencies };
  for (const [k, v] of Object.entries(stack))
    stack[k] = semver.coerce(v)?.version || v;

  const own = () =>
    sections
      .flatMap(s => Object.keys(pkg[s]).map(n => [s, n]))
      .filter(([, n]) => !pinned[n]);

  // 1. replacements
  for (const [section, name] of own()) {
    const r = REPLACEMENTS[name];
    if (!r || r.keep) {
      if (r?.note) report.notes.push(`${name}: ${r.note}`);
      continue;
    }
    const old = pkg[section][name];
    delete pkg[section][name];
    if (!r.to.includes(name)) report.removed.push(`${name}@${old}`);
    for (const to of r.to) {
      if (!stack[to] && !pkg[section][to]) pkg[section][to] = 'latest';
    }
    report.replaced.push(`${name} → ${r.to.join(' + ') || '(removed)'}`);
    if (r.note) report.notes.push(`${name}: ${r.note}`);
    if (r.codemod) report.codemods.push(r.codemod);
  }

  // 2. loader rules for CSS pre-processors
  for (const [kind, spec] of Object.entries(LOADER_RULES)) {
    const present = spec.deps.some(
      d => pkg.dependencies[d] || pkg.devDependencies[d],
    );
    if (!present) continue;
    spec.deps.forEach(d => {
      if (!pkg.dependencies[d] && !pkg.devDependencies[d])
        pkg.devDependencies[d] = 'latest';
    });
    report.loaders.push(kind);
  }

  // 3. resolve versions – two passes, because a package's acceptable range often
  //    depends on a sibling that is upgraded in the same run (e.g. fontawesome core)
  const originals = Object.fromEntries(own().map(([s, n]) => [n, pkg[s][n]]));
  const results = {};
  for (let pass = 1; pass <= 2; pass += 1) {
    for (const [section, name] of own()) {
      if (pass === 2 && !results[name]?.latestBlockedBy) continue;
      if (pass === 1) log(`  resolving ${name}…`);
      const r = resolveCompatible(name, stack, nodeVersion);
      results[name] = r;
      if (r.error || !r.version) continue;
      pkg[section][name] = r.version;
      stack[name] = r.version;
    }
  }
  for (const [name, r] of Object.entries(results)) {
    const current = originals[name];
    const currentVersion = semver.coerce(current)?.version;
    if (r.error) {
      report.unresolved.push(`${name}@${current}: ${r.error}`);
      continue;
    }
    if (r.deprecated)
      report.deprecated.push(
        `${name}: ${r.deprecated.split('\n')[0].slice(0, 140)}`,
      );
    if (!r.version) {
      // Keeping it would make `npm install` fail for the whole project, so it
      // is taken out and reported; imports of it must be replaced by hand
      sections.forEach(s => delete pkg[s][name]);
      delete stack[name];
      report.unresolved.push(
        `${name}@${current} was REMOVED from package.json: no published version supports the new stack (${r.latestBlockedBy.join('; ')}). Find a maintained replacement for it`,
      );
      continue;
    }
    const blocked =
      r.version !== r.latest
        ? ` (latest ${r.latest} blocked by ${r.latestBlockedBy.join('; ')})`
        : '';
    if (currentVersion && semver.gt(r.version, currentVersion)) {
      const jump = semver.major(r.version) - semver.major(currentVersion);
      report.upgraded.push(
        `${name}: ${currentVersion} → ${r.version}${blocked}`,
      );
      if (jump > 0)
        report.majors.push(
          `${name} ${currentVersion} → ${r.version} (${jump} major${jump > 1 ? 's' : ''})${r.repo ? `  ${r.repo}/releases` : ''}`,
        );
    } else if (currentVersion && semver.lt(r.version, currentVersion)) {
      report.upgraded.push(
        `${name}: ${currentVersion} → ${r.version} (downgraded: newer versions do not fit the stack)`,
      );
    } else if (!currentVersion) {
      report.upgraded.push(`${name}: ${current} → ${r.version}${blocked}`);
    }
  }
  return report;
}

/** Add .scss/.less/.styl rules to the v5 base webpack config if the app uses them. */
export function addLoaderRules(webpackBasePath, kinds) {
  if (!kinds.length || !fs.existsSync(webpackBasePath)) return false;
  let src = fs.readFileSync(webpackBasePath, 'utf8');
  const anchor = '      {\n        test: /\\.(eot|otf|ttf|woff|woff2)$/,';
  if (!src.includes(anchor)) return false;
  let added = false;
  for (const kind of kinds) {
    const { rule } = LOADER_RULES[kind];
    if (src.includes(rule.trim().split('\n')[1])) continue;
    src = src.replace(anchor, `${rule}${anchor}`);
    added = true;
  }
  if (added) fs.writeFileSync(webpackBasePath, src);
  return added;
}

/** Parse the package that npm's ERESOLVE complains about. */
export function conflictingPackage(stderr) {
  const m =
    stderr.match(/peer [^\s]+@"[^"]+" from ([^@\s]+(?:@[^@\s]+)?)@\d/) ||
    stderr.match(
      /Could not resolve dependency:\s*\n\s*(?:peer|dev|peerOptional)? ?([^@\s]+(?:@[^@\s]+)?)@"/,
    );
  return m ? m[1] : null;
}

/** Print a report. */
export function printReport(report, print = console.log) {
  const section = (title, items, color) => {
    if (!items.length) return;
    print(styleText('bold', `\n${title}`));
    items.forEach(i => print(styleText(color, `  ${i}`)));
  };
  section('Replaced packages', report.replaced, 'green');
  section('Upgraded packages', report.upgraded, 'green');
  section(
    'Major-version jumps – read the release notes',
    report.majors,
    'yellow',
  );
  section('Deprecation notices from the registry', report.deprecated, 'yellow');
  section('Could not be resolved automatically', report.unresolved, 'red');
  section('Notes', report.notes, 'blue');
  if (report.loaders.length)
    print(
      styleText(
        'blue',
        `\n  webpack rules re-added for: ${report.loaders.join(', ')}`,
      ),
    );
}

/* ---- standalone CLI ---- */
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) ===
    path.resolve(new URL(import.meta.url).pathname)
) {
  const args = process.argv.slice(2);
  const target = path.resolve(args.find(a => !a.startsWith('--')) || '.');
  const dry = args.includes('--dry-run');
  const pkgPath = path.join(target, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const bp = JSON.parse(
    fs.readFileSync(
      path.resolve(import.meta.dirname, '../../package.json'),
      'utf8',
    ),
  );
  const pinned = { ...bp.dependencies, ...bp.devDependencies };
  const report = upgradeDependencies(pkg, {
    pinned,
    nodeVersion: process.versions.node,
    log: m => process.stderr.write(`${m}\n`),
  });
  if (args.includes('--json'))
    console.log(JSON.stringify({ report, pkg }, null, 2));
  else printReport(report);
  if (!dry) {
    fs.writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`);
    addLoaderRules(
      path.join(target, 'internals/webpack/webpack.base.babel.js'),
      report.loaders,
    );
    console.log(
      styleText('green', `\n ✓ package.json updated – run npm install`),
    );
  }
}
