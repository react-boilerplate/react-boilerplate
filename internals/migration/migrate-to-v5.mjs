#!/usr/bin/env node
/**
 * Migrate an app generated from react-boilerplate v3.x / v4.0.0 / dev to v5.
 *
 *   node internals/migration/migrate-to-v5.mjs /abs/path/to/app [--dry-run] [--allow-dirty] [--skip-install]
 *
 * Run it from a react-boilerplate v5 checkout (with node_modules installed):
 * the new toolchain is copied from here into the target app.
 * See docs/general/migrating-to-v5.md for what it does and what stays manual.
 */

import fs from 'node:fs';
import path from 'node:path';
import { execSync, execFileSync } from 'node:child_process';
import { styleText } from 'node:util';
import {
  upgradeDependencies,
  resolveCompatible,
  addLoaderRules,
  conflictingPackage,
  printReport,
} from './upgrade-deps.mjs';

const BOILERPLATE = path.resolve(import.meta.dirname, '..', '..');
const args = process.argv.slice(2);
const flags = new Set(args.filter(a => a.startsWith('--')));
const targetArg = args.find(a => !a.startsWith('--'));
const DRY = flags.has('--dry-run');
// --mui is accepted for backwards compatibility; Material-UI is now detected automatically

if (!targetArg) {
  console.error(
    'Usage: node internals/migration/migrate-to-v5.mjs <target-app> [--dry-run] [--allow-dirty] [--skip-install]',
  );
  process.exit(1);
}
const TARGET = path.resolve(targetArg);

const log = msg => console.log(msg);
const ok = msg => log(styleText('green', ` ✓ ${msg}`));
const info = msg => log(styleText('blue', ` • ${msg}`));
const warnings = [];
const warn = (file, line, msg) => warnings.push({ file, line, msg });
const fail = msg => {
  console.error(styleText('red', ` ✘ ${msg}`));
  process.exit(1);
};

const t = (...p) => path.join(TARGET, ...p);
const b = (...p) => path.join(BOILERPLATE, ...p);
const exists = p => fs.existsSync(p);
const read = p => fs.readFileSync(p, 'utf8');
const write = (p, s) => {
  if (DRY) return;
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, s);
};

/* ------------------------------------------------------------------ */
/* 1. Preflight                                                        */
/* ------------------------------------------------------------------ */
log(
  styleText(
    'bold',
    `\nreact-boilerplate v5 migration${DRY ? ' (dry run)' : ''}`,
  ),
);
log(`target: ${TARGET}\n`);

if (!exists(t('package.json')) || !exists(t('app'))) {
  fail('target must contain package.json and an app/ folder');
}
if (!exists(b('node_modules', '.bin', 'prettier'))) {
  fail('run `npm install` in the react-boilerplate v5 checkout first');
}
try {
  const dirty = execSync('git status --porcelain', { cwd: TARGET })
    .toString()
    .trim();
  if (dirty && !flags.has('--allow-dirty') && !DRY) {
    fail(
      'target git working tree is not clean (commit or stash first, or pass --allow-dirty)',
    );
  }
} catch {
  if (!flags.has('--allow-dirty'))
    fail(
      'target is not a git repository (pass --allow-dirty to proceed anyway)',
    );
}

const targetPkg = JSON.parse(read(t('package.json')));
const allDeps = {
  ...(targetPkg.dependencies || {}),
  ...(targetPkg.devDependencies || {}),
};
let flavour = 'unknown';
if (allDeps['redux-injectors']) flavour = 'dev (4.1-pre)';
else if (exists(t('app/utils/injectReducer.js'))) {
  flavour = read(t('app/utils/injectReducer.js')).includes('useInjectReducer')
    ? 'v4.0.0'
    : 'v3.x';
}
info(`detected boilerplate flavour: ${flavour}`);

/* ------------------------------------------------------------------ */
/* 2. Backup                                                           */
/* ------------------------------------------------------------------ */
const COPY_FROM_BOILERPLATE = [
  'internals/webpack',
  'internals/testing',
  'internals/scripts',
  'internals/generators',
  'server',
  'babel.config.js',
  'vitest.config.mjs',
  'eslint.config.js',
  '.stylelintrc.json',
  '.prettierrc',
  '.prettierignore',
  '.nvmrc',
  '.npmrc',
  '.editorconfig',
  '.husky',
  '.github/workflows/ci.yml',
  'app/utils/injectors',
  'app/utils/history.js',
  'app/utils/loadable.js',
  'app/configureStore.js',
  'app/manifest.json',
];
const DELETE_IN_TARGET = [
  '.eslintrc',
  '.eslintrc.js',
  '.eslintrc.json',
  '.eslintignore',
  '.stylelintrc',
  '.babelrc',
  '.travis.yml',
  'appveyor.yml',
  'package-lock.json',
  'yarn.lock',
  'app/utils/injectReducer.js',
  'app/utils/injectSaga.js',
  'app/utils/reducerInjectors.js',
  'app/utils/sagaInjectors.js',
  'app/utils/checkStore.js',
  'app/utils/constants.js',
  'app/utils/tests/injectReducer.test.js',
  'app/utils/tests/injectSaga.test.js',
  'app/utils/tests/reducerInjectors.test.js',
  'app/utils/tests/sagaInjectors.test.js',
  'app/utils/tests/checkStore.test.js',
  'app/utils/tests/history.test.js',
  'jest.config.js',
  'internals/mocks',
  // example-app templates shipped with the boilerplate (only used by `npm run clean`)
  'internals/templates',
];

const backupDir = t('.v5-migration-backup');
const backup = rel => {
  const src = t(rel);
  if (!exists(src) || DRY) return;
  const dest = path.join(backupDir, rel);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.cpSync(src, dest, { recursive: true });
};
['package.json', ...COPY_FROM_BOILERPLATE, ...DELETE_IN_TARGET].forEach(backup);
if (!DRY) {
  const gitignore = exists(t('.gitignore')) ? read(t('.gitignore')) : '';
  if (!gitignore.includes('.v5-migration-backup')) {
    write(
      t('.gitignore'),
      `${gitignore.replace(/\n?$/, '\n')}.v5-migration-backup/\n`,
    );
  }
}
ok(`backup written to ${path.relative(process.cwd(), backupDir)}`);

/* ------------------------------------------------------------------ */
/* 3. Toolchain copy + deletions                                       */
/* ------------------------------------------------------------------ */
for (const rel of COPY_FROM_BOILERPLATE) {
  if (!exists(b(rel))) continue;
  if (!DRY) {
    fs.rmSync(t(rel), { recursive: true, force: true });
    fs.mkdirSync(path.dirname(t(rel)), { recursive: true });
    fs.cpSync(b(rel), t(rel), { recursive: true });
  }
}
ok(`copied v5 toolchain (${COPY_FROM_BOILERPLATE.length} paths)`);
for (const rel of DELETE_IN_TARGET) {
  if (exists(t(rel)) && !DRY)
    fs.rmSync(t(rel), { recursive: true, force: true });
}
ok('removed superseded config and injector files');
warn(
  'app/configureStore.js',
  1,
  'replaced with the v5 store factory: re-add any custom middleware/enhancers from the backup',
);
warn(
  'server/',
  1,
  'replaced with the v5 Express 5 server: re-add custom API middleware from the backup',
);
warn(
  'internals/webpack/',
  1,
  'replaced with the webpack 5 configs: port any custom loaders/plugins from the backup',
);

/* ------------------------------------------------------------------ */
/* 4. package.json                                                     */
/* ------------------------------------------------------------------ */
const v5Pkg = JSON.parse(read(b('package.json')));
const REMOVED = [
  '@babel/polyfill',
  '@hot-loader/react-dom',
  'react-hot-loader',
  'react-app-polyfill',
  'connected-react-router',
  'intl',
  'ip',
  'chalk',
  'redux-injectors',
  'offline-plugin',
  'error-overlay-webpack-plugin',
  'image-webpack-loader',
  'svg-url-loader',
  'url-loader',
  'file-loader',
  'html-loader',
  'imports-loader',
  'null-loader',
  'add-asset-html-webpack-plugin',
  'babel-core',
  'babel-eslint',
  '@babel/eslint-parser',
  'babel-plugin-dynamic-import-node',
  'babel-plugin-react-intl',
  '@babel/plugin-proposal-class-properties',
  '@babel/plugin-syntax-dynamic-import',
  '@babel/plugin-transform-modules-commonjs',
  '@babel/plugin-transform-react-inline-elements',
  'eslint-config-airbnb',
  'eslint-config-airbnb-base',
  'eslint-import-resolver-webpack',
  'stylelint-config-styled-components',
  'stylelint-processor-styled-components',
  'react-test-renderer',
  'react-testing-library',
  'jest-dom',
  'ngrok',
  'pre-commit',
  'coveralls',
  'webpack-pwa-manifest',
  '@babel/cli',
  '@babel/register',
  'glob',
  'react-helmet',
  'enzyme',
  'enzyme-adapter-react-16',
  'enzyme-to-json',
  'jest-cli',
  'jest',
  'babel-jest',
  'jest-environment-jsdom',
  'jest-watch-typeahead',
  'babel-plugin-lodash',
  'circular-dependency-plugin',
  'workbox-webpack-plugin',
  'babel-plugin-react-transform',
  'react-transform-hmr',
];
const removed = [];
for (const section of ['dependencies', 'devDependencies']) {
  targetPkg[section] = targetPkg[section] || {};
  for (const name of REMOVED) {
    if (targetPkg[section][name]) {
      delete targetPkg[section][name];
      removed.push(name);
    }
  }
}
// pin every boilerplate dependency to its v5 version, in the section v5 uses
for (const section of ['dependencies', 'devDependencies']) {
  const other = section === 'dependencies' ? 'devDependencies' : 'dependencies';
  for (const [name, version] of Object.entries(v5Pkg[section])) {
    delete targetPkg[other][name];
    targetPkg[section][name] = version;
  }
}
// Everything that is not a boilerplate dependency: swap dead packages for their
// successors and resolve the newest version that fits React 19 / Node 24.
const pinned = { ...v5Pkg.dependencies, ...v5Pkg.devDependencies };
const nodeVersion = process.versions.node;
info('resolving your own dependencies against the new stack (npm registry)…');
const depReport = upgradeDependencies(targetPkg, {
  pinned,
  nodeVersion,
  log: m => process.stderr.write(`${styleText('gray', m)}\n`),
});
removed.push(...depReport.removed);
depReport.unresolved.forEach(u => warn('package.json', 1, u));
depReport.notes.forEach(n => warn('package.json', 1, n));
if (!DRY)
  addLoaderRules(
    t('internals/webpack/webpack.base.babel.js'),
    depReport.loaders,
  );
targetPkg.engines = v5Pkg.engines;
targetPkg.browserslist = v5Pkg.browserslist;
// scripts that referenced files v5 no longer ships
[
  'preinstall',
  'npmcheckversion',
  'coveralls',
  'lint:css',
  'lint:js',
  'lint:eslint',
  'lint:eslint:fix',
].forEach(k => delete (targetPkg.scripts || {})[k]);
targetPkg.scripts = { ...(targetPkg.scripts || {}), ...v5Pkg.scripts };
targetPkg['lint-staged'] = v5Pkg['lint-staged'];
delete targetPkg.husky;
delete targetPkg['pre-commit'];
delete targetPkg.resolutions;
delete targetPkg.jest;
// install-script policy for dependencies (npm 11 blocks them unless listed)
if (v5Pkg.allowScripts)
  targetPkg.allowScripts = {
    ...v5Pkg.allowScripts,
    ...(targetPkg.allowScripts || {}),
  };
// patched transitive versions (see `overrides` in the boilerplate package.json)
if (v5Pkg.overrides)
  targetPkg.overrides = { ...(targetPkg.overrides || {}), ...v5Pkg.overrides };
const sortObj = o =>
  Object.fromEntries(Object.entries(o).sort(([x], [y]) => x.localeCompare(y)));
targetPkg.dependencies = sortObj(targetPkg.dependencies);
targetPkg.devDependencies = sortObj(targetPkg.devDependencies);
write(t('package.json'), `${JSON.stringify(targetPkg, null, 2)}\n`);
ok(
  `package.json: pinned ${Object.keys(v5Pkg.dependencies).length + Object.keys(v5Pkg.devDependencies).length} packages, removed ${removed.length}`,
);
printReport(depReport, log);

/* ------------------------------------------------------------------ */
/* 5. Codemods                                                         */
/* ------------------------------------------------------------------ */
const walk = dir => {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '__snapshots__')
        continue;
      out.push(...walk(p));
    } else if (/\.jsx?$/.test(entry.name)) out.push(p);
  }
  return out;
};
const files = walk(t('app'));
const counts = {};
const lineOf = (src, idx) => src.slice(0, idx).split('\n').length;

/** [name, (src, file) => src] */
const codemods = [
  [
    'immer named import',
    s =>
      s.replace(
        /^import produce from 'immer';/gm,
        "import { produce } from 'immer';",
      ),
  ],
  [
    'react-helmet → react-helmet-async',
    s => s.replace(/from 'react-helmet';/g, "from 'react-helmet-async';"),
  ],
  [
    'injector import paths',
    s =>
      s
        .replace(
          /^import injectReducer, \{([^}]*)\} from '(?:utils|\.\.?(?:\/\.\.)*\/utils)\/injectReducer';/gm,
          "import { injectReducer,$1} from 'utils/injectors';",
        )
        .replace(
          /^import injectSaga, \{([^}]*)\} from '(?:utils|\.\.?(?:\/\.\.)*\/utils)\/injectSaga';/gm,
          "import { injectSaga,$1} from 'utils/injectors';",
        )
        .replace(
          /^import injectReducer from '(?:utils|\.\.?(?:\/\.\.)*\/utils)\/injectReducer';/gm,
          "import { injectReducer } from 'utils/injectors';",
        )
        .replace(
          /^import injectSaga from '(?:utils|\.\.?(?:\/\.\.)*\/utils)\/injectSaga';/gm,
          "import { injectSaga } from 'utils/injectors';",
        )
        .replace(
          /from '(?:utils|\.\.?(?:\/\.\.)*\/utils)\/(?:injectReducer|injectSaga|constants)';/g,
          "from 'utils/injectors';",
        )
        .replace(/from 'redux-injectors';/g, "from 'utils/injectors';")
        .replace(/SagaInjectionModes\.DAEMON/g, 'DAEMON')
        .replace(
          /SagaInjectionModes\.RESTART_ON_REMOUNT/g,
          'RESTART_ON_REMOUNT',
        )
        .replace(/SagaInjectionModes\.ONCE_TILL_UNMOUNT/g, 'ONCE_TILL_UNMOUNT')
        .replace(
          /\bSagaInjectionModes\b/g,
          'DAEMON, RESTART_ON_REMOUNT, ONCE_TILL_UNMOUNT',
        ),
  ],
  [
    'connected-react-router → redux-first-history',
    s =>
      s
        .replace(
          /import \{ ConnectedRouter \} from 'connected-react-router(?:\/immutable)?';/g,
          "import { HistoryRouter as Router } from 'redux-first-history/rr6';",
        )
        .replace(
          /<ConnectedRouter history=\{history\}>/g,
          '<Router history={history}>',
        )
        .replace(/<\/ConnectedRouter>/g, '</Router>')
        .replace(
          /import \{ connectRouter \} from 'connected-react-router(?:\/immutable)?';\n/g,
          "import { routerReducer } from 'utils/history';\n",
        )
        .replace(/router: connectRouter\(history\),/g, 'router: routerReducer,')
        // drop the plain history import once nothing references it any more
        .replace(
          /^import history from 'utils\/history';\n(?![\s\S]*\bhistory\b)/m,
          '',
        )
        .replace(
          /from 'connected-react-router';/g,
          "from 'redux-first-history';",
        ),
  ],
  [
    'react-router v5 → v7 JSX',
    s =>
      s
        .replace(/\bSwitch\b(?=[^;]*from 'react-router-dom')/g, 'Routes')
        .replace(/<Switch>/g, '<Routes>')
        .replace(/<\/Switch>/g, '</Routes>')
        .replace(/<Route exact path=/g, '<Route path=')
        .replace(
          /<Route path=(["'{][^>]*?) component=\{(\w+)\} \/>/g,
          '<Route path=$1 element={<$2 />} />',
        )
        .replace(
          /<Route component=\{(\w+)\} \/>/g,
          '<Route path="*" element={<$1 />} />',
        )
        .replace(/\bRedirect\b/g, 'Navigate'),
  ],
  [
    'loadable-components → utils/loadable (React.lazy)',
    s =>
      s.replace(
        /^import (\w+) from '(?:loadable-components|react-loadable|@loadable\/component)';$/gm,
        "import $1 from 'utils/loadable';",
      ),
  ],
  [
    'react-hot-loader removed',
    s =>
      s
        .replace(/^import \{ hot \} from 'react-hot-loader\/root';\n/gm, '')
        .replace(/export default hot\((\w+)\);/g, 'export default $1;'),
  ],
  [
    'polyfills / intl removed',
    s =>
      s
        .replace(/^import 'react-app-polyfill\/[^']+';\n/gm, '')
        .replace(/^import '@babel\/polyfill';\n/gm, '')
        .replace(/^import 'intl';\n/gm, '')
        .replace(/^(?:const|import) .*react-intl\/locale-data.*\n/gm, '')
        .replace(/^addLocaleData\([^)]*\);\n/gm, '')
        .replace(
          /^const \{ addLocaleData \} = require\('react-intl'\);\n/gm,
          '',
        ),
  ],
  [
    'app.js: createRoot, HelmetProvider, router history, service worker',
    (s, file) => {
      if (!/app\.js$/.test(file)) return s;
      s = s.replace(
        /^import ReactDOM from 'react-dom';\n/m,
        "import { createRoot } from 'react-dom/client';\n",
      );
      if (!s.includes('createRoot(MOUNT_NODE)')) {
        s = s.replace(
          /^(const MOUNT_NODE = document\.getElementById\('app'\);)\n/m,
          '$1\nconst root = createRoot(MOUNT_NODE);\n',
        );
      }
      s = s.replace(
        /ReactDOM\.render\(\s*([\s\S]*?),\s*MOUNT_NODE,?\s*\);/g,
        'root.render($1);',
      );
      s = s.replace(
        /^\s*ReactDOM\.unmountComponentAtNode\(MOUNT_NODE\);\n/gm,
        '',
      );
      s = s.replace(
        /^import history from 'utils\/history';\n/m,
        "import { createReduxHistory } from 'utils/history';\n",
      );
      s = s.replace(
        /const store = configureStore\((\w+), history\);/,
        'const store = configureStore($1);\nconst history = createReduxHistory(store);',
      );
      s = s.replace(
        /'!file-loader\?name=\[name\]\.\[ext\]!\.\/images\/favicon\.ico'/g,
        "'./images/favicon.ico'",
      );
      s = s.replace(
        /'file-loader\?name=\.htaccess!\.\/\.htaccess'/g,
        "'./.htaccess'",
      );
      // Intl polyfill branch → plain render
      s = s.replace(
        /\/\/ Chunked polyfill for browsers without Intl support\nif \(!window\.Intl\) \{[\s\S]*?\n\} else \{\n {2}render\(translationMessages\);\n\}\n/,
        'render(translationMessages);\n',
      );
      // offline-plugin runtime → workbox service worker
      s = s.replace(
        /if \(process\.env\.NODE_ENV === 'production'\) \{\n {2}require\('offline-plugin\/runtime'\)\.install\(\);[^\n]*\n\}/,
        "if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) {\n  window.addEventListener('load', () => {\n    navigator.serviceWorker.register('/service-worker.js');\n  });\n}",
      );
      if (
        s.includes('react-helmet-async') === false &&
        files.some(f => read(f).includes('react-helmet'))
      ) {
        s = s.replace(
          /^(import configureStore from '\.\/configureStore';)/m,
          "import { HelmetProvider } from 'react-helmet-async';\n$1",
        );
        s = s.replace(
          /(\n\s*)<App \/>/,
          '$1<HelmetProvider>$1  <App />$1</HelmetProvider>',
        );
      }
      if (!s.includes('manifest.json'))
        s = s.replace(
          /^(import '\.\/\.htaccess';)/m,
          "import './manifest.json';\n$1",
        );
      return s;
    },
  ],
  [
    'LanguageProvider defaultLocale',
    (s, file) => {
      if (
        !/LanguageProvider\/index\.js$/.test(file) ||
        s.includes('defaultLocale=')
      )
        return s;
      s = s.replace(
        /<IntlProvider(\s+)locale=\{([^}]+)\}/,
        '<IntlProvider$1locale={$2}$1defaultLocale={DEFAULT_LOCALE}',
      );
      if (!s.includes('DEFAULT_LOCALE }')) {
        // v3/v4 exported DEFAULT_LOCALE from app/i18n.js, dev/v5 from app/locales.js
        const source = exists(t('app/locales.js')) ? 'locales' : 'i18n';
        s = s.replace(
          /^(import [^\n]+;\n)(?![\s\S]*^import )/m,
          `$1import { DEFAULT_LOCALE } from '../../${source}';\n`,
        );
      }
      return s;
    },
  ],
  [
    'literal message ids',
    s => {
      const m = s.match(/export const scope = '([^']+)';/);
      if (!m) return s;
      return s.replace(
        /`\$\{scope\}\.([^`]+)`/g,
        (_, rest) => `'${m[1]}.${rest}'`,
      );
    },
  ],
  [
    'configureStore(state, history) → configureStore(state)',
    s =>
      s.replace(
        /configureStore\(\s*([^,()]*?),\s*(?:history|memoryHistory|browserHistory|createMemoryHistory\(\)),?\s*\)/g,
        'configureStore($1)',
      ),
  ],
  [
    'tests: RTL cleanup, memory router',
    (s, file) => {
      if (!/\.test\.jsx?$/.test(file)) return s;
      s = s.replace(
        /import \{([^}]*)\bcleanup,?\s*([^}]*)\} from '@testing-library\/react';/g,
        (_, a, c) =>
          `import {${a}${c}} from '@testing-library/react';`
            .replace(/\{\s*,/, '{')
            .replace(/,\s*\}/, ' }'),
      );
      s = s.replace(/^\s*afterEach\(cleanup\);\n/gm, '');
      s = s.replace(
        /from 'react-testing-library'/g,
        "from '@testing-library/react'",
      );
      // jest-dom matchers are registered globally by internals/testing/test-bundler.js
      s = s.replace(/^import 'jest-dom\/extend-expect';\n/gm, '');
      s = s.replace(/^import '@testing-library\/jest-dom[^']*';\n/gm, '');
      s = s.replace(
        /^import \{ browserHistory \} from 'react-router-dom';\n/gm,
        '',
      );
      // react-test-renderer snapshots → RTL
      if (/^import renderer from 'react-test-renderer';/m.test(s)) {
        s = s.replace(
          /^import renderer from 'react-test-renderer';\n/m,
          s.includes("from '@testing-library/react'")
            ? ''
            : "import { render } from '@testing-library/react';\n",
        );
        s = s.replace(
          /renderer\s*\.create\(([\s\S]*?)\)\s*\.toJSON\(\)/g,
          'render($1).container.firstChild',
        );
      }
      if (s.includes('ConnectedRouter')) {
        s = s.replace(
          /import \{ ConnectedRouter \} from 'connected-react-router(?:\/immutable)?';\n/g,
          "import { MemoryRouter } from 'react-router-dom';\n",
        );
        s = s.replace(
          /^import \{ createMemoryHistory \} from 'history';\n/gm,
          '',
        );
        s = s.replace(/^\s*const history = createMemoryHistory\(\);\n/gm, '');
        s = s
          .replace(/<ConnectedRouter history=\{history\}>/g, '<MemoryRouter>')
          .replace(/<\/ConnectedRouter>/g, '</MemoryRouter>');
      }
      return s;
    },
  ],
  [
    'i18n.js / locales.js: CommonJS → ES modules',
    (s, file) => {
      if (!/app\/(i18n|locales)\.js$/.test(file)) return s;
      s = s.replace(
        /^const (\{[^}]+\}|\w+) = require\(('[^']+')\);$/gm,
        'import $1 from $2;',
      );
      const reExported = [];
      s = s.replace(/^exports\.(\w+) = (.+);$/gm, (line, name, value) => {
        if (value !== name) return `export const ${name} = ${value};`;
        reExported.push(name);
        return '';
      });
      // multi-line `exports.x = [` … `];`
      s = s.replace(/^exports\.(\w+) = /gm, 'export const $1 = ');
      if (reExported.length) {
        s = `${s.replace(/\n+$/, '\n')}\nexport { ${reExported.join(', ')} };\n`;
      }
      return s.replace(
        / \*\n \* {3}IMPORTANT: This file is used by the internal build\n \* {3}script `extract-intl`, and must use CommonJS module syntax\n \* {3}You CANNOT use import\/export in this file\.\n/,
        '',
      );
    },
  ],
  [
    'tests: Jest → Vitest (vi.fn, vi.mock, module mocks)',
    (s, file) => {
      if (!/\.test\.jsx?$/.test(file) && !/\/tests\//.test(file)) return s;
      s = s.replace(/\bjest\.(?=[a-zA-Z]+\()/g, 'vi.');
      s = s.replace(/^import 'whatwg-fetch';\n/gm, '');
      // `import * as ns from 'x'` + `ns.fn = vi.fn(impl)` cannot work with ES
      // modules (namespaces are read-only): turn it into a hoisted module mock
      const namespaces = [
        ...s.matchAll(/^import \* as (\w+) from '([^']+)';$/gm),
      ];
      for (const [, ns, source] of namespaces) {
        const assign = new RegExp(
          `^[ \\t]*${ns}\\.(\\w+) = vi\\.fn\\((.*)\\);\\n`,
          'gm',
        );
        const mocked = [...s.matchAll(assign)];
        if (!mocked.length) continue;
        s = s.replace(assign, '');
        const members = mocked
          .map(([, name, impl]) => `  ${name}: vi.fn(${impl}),`)
          .join('\n');
        const block = `vi.mock('${source}', async importOriginal => ({\n  ...(await importOriginal()),\n${members}\n}));\n`;
        const imports = [...s.matchAll(/^import [^;]+;\n/gm)];
        const last = imports[imports.length - 1];
        const at = last.index + last[0].length;
        s = `${s.slice(0, at)}\n${block}${s.slice(at)}`;
      }
      // vi.mock of a JSON/default-export module needs a `default` key
      s = s.replace(
        /vi\.mock\(('[^']+\.json'), \(\) => \(\{\n((?: {2}.*\n)*?)\}\)\);/g,
        (m, source, body) =>
          body.includes('default:')
            ? m
            : `vi.mock(${source}, () => ({\n  default: {\n${body.replace(/^/gm, '  ').replace(/ {2}$/, '')}  },\n}));`,
      );
      return s;
    },
  ],
  [
    'tests: obsolete cases (styled-components 4 prop filtering, React 18 propTypes warning, compose devtools)',
    (s, file) => {
      if (!/\.test\.jsx?$/.test(file)) return s;
      const itBlock = title =>
        new RegExp(
          `\\n  it\\('${title}'[^\\n]*\\n(?:.*\\n)*?  \\}\\);\\n`,
          'g',
        );
      s = s.replace(itBlock('should not adopt an invalid attribute'), '\n');
      s = s.replace(
        itBlock('should throw when no alt attribute is specified'),
        '\n',
      );
      s = s.replace(
        /\ndescribe\('configureStore params'[^\n]*\n(?:.*\n)*?\}\);\n/,
        '\n',
      );
      return s;
    },
  ],
  [
    'example app: invalid CSS value in RepoListItem/Wrapper',
    (s, file) =>
      /RepoListItem\/Wrapper\.js$/.test(file)
        ? s.replace(/^\s*align-items: space-between;\n/m, '')
        : s,
  ],
  [
    'example app: stock files replaced by their v5 versions',
    (s, file) => {
      // Only files that still match what the boilerplate shipped are replaced
      const stock = [
        [
          /components\/List\/index\.js$/,
          /let content = <div \/>;[\s\S]*content = <ComponentToRender \/>;/,
          'app/components/List/index.js',
        ],
        [
          // created a new styled component on every render
          /components\/LoadingIndicator\/Circle\.js$/,
          /const Circle = props => \{\s*const CirclePrimitive = styled\.div`/,
          'app/components/LoadingIndicator/Circle.js',
        ],
        [
          /utils\/tests\/request\.test\.js$/,
          /'\/thisurliscorrect'[\s\S]*\bdone\b/,
          'app/utils/tests/request.test.js',
        ],
        [
          /containers\/App\/tests\/index\.test\.js$/,
          /ShallowRenderer[\s\S]*renderer\.render\(<App \/>\)/,
          'internals/templates/containers/App/tests/index.test.js',
        ],
      ];
      for (const [name, shape, replacement] of stock) {
        if (name.test(file) && shape.test(s)) return read(b(replacement));
      }
      if (/components\/Button\/tests\/index\.test\.js$/.test(file)) {
        // a real click on <a href> makes jsdom attempt a navigation
        s = s.replace(
          /const onClickSpy = (?:jest|vi)\.fn\(\);/,
          'const onClickSpy = vi.fn(event => event.preventDefault());',
        );
      }
      if (/containers\/HomePage\/index\.js$/.test(file)) {
        s = s.replace(
          /(if \(username && username\.trim\(\)\.length > 0\) onSubmitForm\(\);\n)(\s*)\}, \[\]\);/,
          '$1$2  // eslint-disable-next-line react-hooks/exhaustive-deps\n$2}, []);',
        );
      }
      return s;
    },
  ],
  [
    'ToggleOption: injectIntl → useIntl',
    (s, file) => {
      if (!/ToggleOption\/index\.js$/.test(file) || !s.includes('injectIntl'))
        return s;
      return s
        .replace(
          /import \{ injectIntl, intlShape \} from 'react-intl';/,
          "import { useIntl } from 'react-intl';",
        )
        .replace(
          /const ToggleOption = \(\{ value, message, intl \}\) => \(\s*([\s\S]*?)\s*\);/,
          'const ToggleOption = ({ value, message }) => {\n  const intl = useIntl();\n  return (\n    $1\n  );\n};',
        )
        .replace(/^\s*intl: intlShape\.isRequired,\n/m, '')
        .replace(
          /export default injectIntl\(ToggleOption\);/,
          'export default ToggleOption;',
        );
    },
  ],
  [
    'unused React imports (automatic JSX runtime)',
    s => {
      // "React.js" in prose must not count as a React.* member access
      if (/\bReact\.(?!js\b)\w/.test(s)) return s;
      return s
        .replace(
          /^import React, \{([^}]*)\} from 'react';\n/gm,
          "import {$1} from 'react';\n",
        )
        .replace(/^import React from 'react';\n/gm, '');
    },
  ],
];

const MANUAL = [
  [
    /from 'enzyme'|from 'styled-components\/test-utils'/,
    'enzyme has no adapter for React 17+: rewrite this test with @testing-library/react (render, screen, fireEvent)',
  ],
  [
    /from 'redux-immutable'|from 'immutable'|\bfromJS\(|state\.get\(|\.getIn\(|\.toJS\(\)/,
    'immutable.js state: v5 reducers are plain objects updated with immer (see docs/js/immer.md); rewrite the reducer/selectors or keep immutable and adapt reducers.js yourself',
  ],
  [
    /\b(?:it|test)\((?:[^\n]*), (?:\(?done\)?) =>/,
    'Vitest has no `done` callback: return a promise or use async/await',
  ],
  [
    // a mock assigned onto an `import * as ns` namespace
    src => {
      for (const [, ns] of src.matchAll(/^import \* as (\w+) from /gm)) {
        const m = src.match(new RegExp(`^[ \\t]*${ns}\\.\\w+ = `, 'm'));
        if (m) return m;
      }
      return null;
    },
    'assigning onto an imported module does not work with ES modules: use vi.mock() or vi.spyOn()',
  ],
  [
    /\bvi\.mock\([^)]*\brequire\(|\brequire\.requireActual|\bjest\.requireActual/,
    'use `await vi.importActual()` / the importOriginal argument instead of requireActual',
  ],
  [
    /\bvi\.(?:genMockFromModule|enableAutomock|setMock)\b/,
    'this Jest-only API has no Vitest equivalent: see https://vitest.dev/guide/migration',
  ],
  [
    /\bwithRouter\b/,
    'withRouter was removed in react-router 6+: use useNavigate/useLocation/useParams',
  ],
  [/\buseHistory\b/, 'useHistory → useNavigate (react-router 7)'],
  [/\buseRouteMatch\b/, 'useRouteMatch → useMatch / useParams'],
  [
    /props\.(match|history)\b/,
    'route props are gone: use useParams()/useNavigate()',
  ],
  [
    /\binjectIntl\b|\bintlShape\b/,
    'injectIntl/intlShape were removed: use `const intl = useIntl()`',
  ],
  [
    /react-test-renderer|ShallowRenderer|renderer\.create\(/,
    'react-test-renderer is deprecated by React 19: rewrite with @testing-library/react render()',
  ],
  [
    /\bcontextType = ReactReduxContext\b/,
    'class contextType with ReactReduxContext: prefer hooks',
  ],
  [
    /should not adopt an invalid attribute/,
    'styled-components 6 forwards unknown props; delete this test or use transient $props',
  ],
  [
    /spyOn\(console, 'error'\)[\s\S]{0,200}propTypes|no alt attribute/,
    'React 19 no longer runs propTypes: this warning-based test will fail',
  ],
  [
    /history\.push\(/,
    'history.push in sagas/components: dispatch push() from redux-first-history or use useNavigate',
  ],
  [
    /offline-plugin|OfflinePlugin/,
    'offline-plugin is gone: service worker is generated by workbox (see app.js)',
  ],
  [/\.attrs\(\{[^}]*theme/, 'styled-components 6: check .attrs usage of theme'],
];

// v3/v4 kept DEFAULT_LOCALE and appLocales in app/i18n.js; v5 scripts read app/locales.js
if (!exists(t('app/locales.js')) && exists(t('app/i18n.js'))) {
  const i18n = read(t('app/i18n.js'));
  const dl = i18n.match(/^const DEFAULT_LOCALE = ('[^']+');/m);
  const al = i18n.match(/^const appLocales = (\[[\s\S]*?\]);/m);
  if (dl && al) {
    write(
      t('app/locales.js'),
      `export const DEFAULT_LOCALE = ${dl[1]};\n\n// prettier-ignore\nexport const appLocales = ${al[1]};\n`,
    );
    write(
      t('app/i18n.js'),
      i18n
        .replace(
          dl[0],
          "import { DEFAULT_LOCALE, appLocales } from './locales';",
        )
        .replace(`${al[0]}\n`, ''),
    );
    ok('created app/locales.js from app/i18n.js');
  } else {
    warn(
      'app/i18n.js',
      1,
      'could not extract DEFAULT_LOCALE/appLocales: create app/locales.js by hand',
    );
  }
}

for (const file of files) {
  let src = read(file);
  const original = src;
  for (const [name, fn] of codemods) {
    const next = fn(src, file);
    if (next !== src) counts[name] = (counts[name] || 0) + 1;
    src = next;
  }
  // the v5 injectors are copied in by this script; nothing to review there
  const skipManual = /app\/utils\/injectors\//.test(file);
  for (const [re, msg] of skipManual ? [] : MANUAL) {
    const m = typeof re === 'function' ? re(src) : src.match(re);
    if (m) warn(path.relative(TARGET, file), lineOf(src, m.index), msg);
  }
  if (src !== original) write(file, src);
}
Object.entries(counts).forEach(([name, n]) => ok(`${name}: ${n} file(s)`));
if (!Object.keys(counts).length) info('no codemod changed a file');

// stale snapshots will be rewritten by `vitest run -u`
if (!DRY) {
  const snaps = [];
  const findSnaps = dir => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory())
        e.name === '__snapshots__' ? snaps.push(p) : findSnaps(p);
    }
  };
  findSnaps(t('app'));
  snaps.forEach(p => fs.rmSync(p, { recursive: true, force: true }));
  ok(
    `removed ${snaps.length} snapshot folder(s); run \`npx vitest run -u\` to regenerate`,
  );
}

/* ------------------------------------------------------------------ */
/* 6. Install + format                                                 */
/* ------------------------------------------------------------------ */
if (!DRY && !flags.has('--skip-install')) {
  info('npm install (this takes a while)…');
  fs.rmSync(t('node_modules'), { recursive: true, force: true });
  // On a peer conflict, back off only the package npm complains about to the
  // newest version that fits, then retry (never --legacy-peer-deps).
  const backedOff = new Set();
  for (let attempt = 1; attempt <= 8; attempt += 1) {
    try {
      execSync('npm install', {
        cwd: TARGET,
        stdio: ['ignore', 'inherit', 'pipe'],
      });
      break;
    } catch (e) {
      const stderr = e.stderr ? e.stderr.toString() : '';
      const culprit = conflictingPackage(stderr);
      const stack = { ...targetPkg.dependencies, ...targetPkg.devDependencies };
      if (
        !culprit ||
        backedOff.has(culprit) ||
        !stack[culprit] ||
        attempt === 8
      ) {
        process.stderr.write(stderr);
        fail('npm install failed; see the ERESOLVE output above');
      }
      backedOff.add(culprit);
      const r = resolveCompatible(culprit, stack, nodeVersion, 60);
      const section = targetPkg.dependencies[culprit]
        ? 'dependencies'
        : 'devDependencies';
      if (!r.version) {
        // nothing published supports the new stack: take it out so the rest
        // of the project installs, and report it
        delete targetPkg[section][culprit];
        warn(
          'package.json',
          1,
          `${culprit} was REMOVED: no published version supports the new stack. Find a maintained replacement for it`,
        );
        write(t('package.json'), `${JSON.stringify(targetPkg, null, 2)}\n`);
        info(`retrying npm install without ${culprit}…`);
        continue;
      }
      warn(
        'package.json',
        1,
        `${culprit} backed off to ${r.version} to satisfy peer dependencies`,
      );
      targetPkg[section][culprit] = r.version;
      write(t('package.json'), `${JSON.stringify(targetPkg, null, 2)}\n`);
      info(`retrying npm install with ${culprit}@${r.version}…`);
    }
  }
  execFileSync(
    t('node_modules/.bin/prettier'),
    ['--write', 'app', '--log-level', 'warn'],
    { cwd: TARGET, stdio: 'inherit' },
  );
  try {
    execFileSync(t('node_modules/.bin/eslint'), ['--fix', 'app'], {
      cwd: TARGET,
      stdio: 'inherit',
    });
  } catch {
    warn(
      'app/',
      1,
      'eslint --fix reported remaining problems; run `npm run lint`',
    );
  }
  // stylelint 18 validates property values; surface findings instead of
  // letting `npm test` fail on them later
  try {
    execFileSync(
      t('node_modules/.bin/stylelint'),
      ['app/**/*.{js,jsx}', '--quiet'],
      { cwd: TARGET, stdio: 'pipe' },
    );
  } catch (e) {
    const out = `${e.stdout || ''}`;
    const count = (out.match(/✖/g) || []).length;
    warn(
      'app/',
      1,
      `stylelint reports problems in your styled-components CSS (${count || 'some'}); run \`npm run lint:css\``,
    );
  }
  // npm 11 blocks dependency install scripts until each one is approved or
  // denied in package.json; list the undecided ones instead of leaving a
  // warning on every install
  try {
    const pending = execSync('npm install-scripts ls', {
      cwd: TARGET,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .toString()
      .split('\n')
      .filter(line => /^\s+\S+@\d/.test(line))
      .map(line => line.trim().split(' ')[0]);
    if (pending.length)
      warn(
        'package.json',
        1,
        `dependencies with install scripts awaiting your decision: ${pending.join(', ')} (run \`npm install-scripts approve <pkg>\` or \`deny <pkg>\`)`,
      );
  } catch {
    // older npm without the install-scripts command
  }
  for (const cmd of depReport.codemods) {
    info(`running ${cmd}…`);
    try {
      execSync(cmd, { cwd: TARGET, stdio: 'inherit' });
    } catch {
      warn('app/', 1, `codemod failed, run it manually: ${cmd}`);
    }
  }
}

/* ------------------------------------------------------------------ */
/* 7. Report                                                          */
/* ------------------------------------------------------------------ */
log(styleText('bold', '\nManual follow-ups'));
if (!warnings.length) ok('none detected');
warnings.forEach(({ file, line, msg }) =>
  log(styleText('yellow', ` WARN ${file}:${line}  ${msg}`)),
);
if (depReport.replaced.some(r => r.startsWith('@material-ui/'))) {
  log(styleText('bold', '\nMUI: continue with the later majors, in order'));
  log(
    '  npx @mui/codemod@latest --help        # list transforms available for your installed version',
  );
  log('  https://mui.com/material-ui/migration/upgrade-to-v6/');
  log('  https://mui.com/material-ui/migration/upgrade-to-v7/');
  log('  https://mui.com/material-ui/migration/   (v8, v9)');
  log(
    '  makeStyles/withStyles → styled() or the sx prop (no @mui/styles on React 19)',
  );
}
log(styleText('bold', '\nVerify'));
log(
  '  nvm use 24 && npm run lint && npx vitest run -u && npm test && npm run build && npm start',
);
log('  then delete .v5-migration-backup/ once everything is green\n');
