# Migrating an existing app to react-boilerplate v5

v5 brings every dependency of the boilerplate to its current major (React 19,
react-router 7, Redux Toolkit 2 / redux 5, react-intl 10, styled-components 6,
immer 11, webpack 5, Babel 7.29, Jest 30, ESLint 9 flat config, Prettier 3,
stylelint 17, Express 5) on the current Node LTS. This guide, together with the
script in `internals/migration/migrate-to-v5.mjs`, upgrades an app that was
generated from **any** earlier flavour of the boilerplate:

| Flavour                  | How to recognise it                                                                                       |
| ------------------------ | --------------------------------------------------------------------------------------------------------- |
| **v3.x**                 | `app/utils/injectReducer.js` exports a HOC only; containers use `compose(withReducer, withSaga, connect)` |
| **v4.0.0** (`master`)    | `app/utils/injectReducer.js` also exports `useInjectReducer`                                              |
| **dev** (unreleased 4.1) | `redux-injectors` in `package.json`, `react-helmet-async`, `react-hot-loader`                             |

All three converge on the same v5 target, so the same script handles them.

## Requirements

- Node **24** (current LTS) and npm **11**. `nvm install 24 && nvm use 24`.
- A clean git working tree in the target app (the script refuses to run on a dirty tree; it also
  writes a full backup to `.v5-migration-backup/`).
- A checkout of react-boilerplate **v5** (this repository) with `npm install` done, because the
  script copies the new toolchain from it.

## Running the script

```bash
# from the react-boilerplate v5 checkout
node internals/migration/migrate-to-v5.mjs /absolute/path/to/your-app            # standard app
node internals/migration/migrate-to-v5.mjs /absolute/path/to/your-app --mui      # app that uses Material-UI v4
node internals/migration/migrate-to-v5.mjs /absolute/path/to/your-app --dry-run  # report only, change nothing
```

What it does, in order:

1. **Preflight**: verifies `package.json` + `app/` exist, the git tree is clean, and detects the flavour.
2. **Backup**: copies everything it will overwrite or delete to `<app>/.v5-migration-backup/`.
3. **Toolchain copy** from the boilerplate: `internals/{webpack,testing,scripts,generators,mocks}`,
   `server/`, `babel.config.js`, `jest.config.js`, `eslint.config.js`, `.stylelintrc.json`,
   `.prettierrc`, `.prettierignore`, `.nvmrc`, `.npmrc`, `.editorconfig`, `.husky/`,
   `.github/workflows/ci.yml`, `app/utils/injectors/`, `app/utils/history.js`,
   `app/utils/loadable.js`, `app/configureStore.js`, `app/manifest.json`.
   Deletes the superseded files: `.eslintrc*`, `.stylelintrc`, `.babelrc`, `.travis.yml`,
   `appveyor.yml`, the old `app/utils/{injectReducer,injectSaga,reducerInjectors,sagaInjectors,checkStore,constants}.js`.
4. **package.json**: sets `engines`, `browserslist`, `scripts`, `lint-staged`; removes `husky`,
   `pre-commit`, `resolutions`; pins every boilerplate dependency to the v5 version; removes the
   packages v5 dropped; leaves your own dependencies untouched (and lists them so you can
   `npm outdated` them yourself). With `--mui` it swaps `@material-ui/*` for `@mui/*` + Emotion.
5. **Codemods** over `app/**/*.{js,jsx}` (idempotent; each prints how many files it touched) —
   see the table below. Anything it cannot rewrite safely is printed as a **WARN** with `file:line`.
6. `npm install`, then `prettier --write` and `eslint --fix` over `app/`.
7. With `--mui`: runs `npx @mui/codemod@latest v5.0.0/preset-safe app` and prints the follow-up
   codemods for v6 → v9.

Then run the verification commands at the end of this page and work through the WARN list.

## Breaking changes and how they are handled

| Area               | Before (v3/v4/dev)                                                                                    | After (v5)                                                                                                                               | Script                                                                                                           |
| ------------------ | ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Node               | 8 – 14                                                                                                | ≥ 24                                                                                                                                     | `engines`, `.nvmrc`                                                                                              |
| JSX                | `import React from 'react'` everywhere                                                                | automatic runtime; `React` import only when `React.x` is used                                                                            | removes unused `React` imports                                                                                   |
| Render             | `ReactDOM.render(<App/>, MOUNT_NODE)`                                                                 | `createRoot(MOUNT_NODE).render(<App/>)`                                                                                                  | codemod in `app/app.js`                                                                                          |
| Polyfills          | `react-app-polyfill`, `@babel/polyfill`, `intl` + `window.Intl` branch                                | none (browserslist `defaults`)                                                                                                           | removes imports and the `Intl` branch                                                                            |
| Router sync        | `connected-react-router` (`ConnectedRouter`, `connectRouter`, `routerMiddleware(history)`)            | `redux-first-history` (`HistoryRouter` from `redux-first-history/rr6`, `routerReducer`, `routerMiddleware` from `utils/history`)         | codemod in `app.js`, `reducers.js`; `push/replace/go*` imports are renamed                                       |
| react-router       | v5: `Switch`, `Route exact component={X}`, `Redirect`, `withRouter`, `useHistory`                     | v7: `Routes`, `Route element={<X/>}`, `Navigate`, hooks (`useNavigate`, `useParams`, `useLocation`)                                      | `Switch`/`Route`/`Redirect` rewritten; `withRouter`, `useHistory`, `useRouteMatch` → WARN                        |
| Store              | `createStore` + `compose` + devtools compose                                                          | `@reduxjs/toolkit` `configureStore` with saga + router middleware; `store.runSaga`, `store.injectedReducers`, `store.injectedSagas` kept | `configureStore.js` replaced (custom middleware must be re-added; the old file is in the backup)                 |
| Injectors          | `utils/injectReducer`, `utils/injectSaga`, `utils/constants` or `redux-injectors`                     | `utils/injectors` (`injectReducer`, `injectSaga`, `useInjectReducer`, `useInjectSaga`, `DAEMON`, …)                                      | import paths rewritten; HOC and hook forms both still work                                                       |
| immer              | `import produce from 'immer'`                                                                         | `import { produce } from 'immer'`                                                                                                        | codemod                                                                                                          |
| Helmet             | `react-helmet` `<Helmet>`                                                                             | `react-helmet-async` + `<HelmetProvider>` around `<App/>`                                                                                | import rename; provider inserted in `app.js`                                                                     |
| react-intl         | v2: `addLocaleData`, `react-intl/locale-data/*`, `injectIntl`/`intlShape`, template-literal ids       | v10: no locale data, `useIntl()`, `defaultLocale` on `IntlProvider`, **string-literal ids** (`@formatjs/cli` extracts them)              | locale-data lines removed; ids rewritten from the file's `scope` const; `injectIntl`/`intlShape` → WARN          |
| Message extraction | `babel-plugin-react-intl`                                                                             | `@formatjs/cli extract --format simple`                                                                                                  | new `internals/scripts/extract-intl.js`                                                                          |
| styled-components  | v4 filters unknown props from DOM elements                                                            | v6 forwards every prop; use transient `$props` or `shouldForwardProp`; `.attrs` and `as` unchanged                                       | tests asserting "does not adopt an invalid attribute" removed from the boilerplate; review your own              |
| prop-types         | runtime warnings                                                                                      | React 19 ignores `propTypes` at runtime; ESLint `react/prop-types` still enforces them                                                   | tests that spy on the warning → WARN                                                                             |
| Tests              | `react-test-renderer`, `cleanup` from RTL                                                             | `@testing-library/react` 16 only (auto-cleanup); lazy routes need `await waitFor(...)`                                                   | `cleanup` removed; `react-test-renderer` → WARN                                                                  |
| Hot reload         | `react-hot-loader` (`hot(App)`, `/patch`, `/babel`)                                                   | `react-refresh` + `@pmmmwh/react-refresh-webpack-plugin`                                                                                 | `hot()` wrapper and imports removed                                                                              |
| PWA                | `offline-plugin` + `webpack-pwa-manifest`                                                             | `workbox-webpack-plugin` `GenerateSW` + static `app/manifest.json`                                                                       | runtime install block replaced by `navigator.serviceWorker.register`                                             |
| Assets             | `file-loader`/`url-loader`/`svg-url-loader`/`image-webpack-loader`, `!file-loader?…!` import prefixes | webpack 5 asset modules                                                                                                                  | import prefixes stripped; add `image-minimizer-webpack-plugin` + `sharp` yourself if you need image optimisation |
| Lint               | ESLint 5 + airbnb `.eslintrc.js`, stylelint processor                                                 | ESLint 9 flat `eslint.config.js` (recommended sets + the same rule block), stylelint 17 + `postcss-styled-syntax`                        | files replaced; move any custom rules into `eslint.config.js`                                                    |
| Server             | Express 4, `app.get('*')`, `chalk`, `ip`, `ngrok`                                                     | Express 5 (`'/{*splat}'`, regex routes), `util.styleText`, `os.networkInterfaces`, `@ngrok/ngrok` (needs `NGROK_AUTHTOKEN`)              | `server/` replaced; re-add your API middleware from the backup                                                   |
| Git hooks          | `pre-commit` package or husky 3                                                                       | husky 9 (`.husky/pre-commit`) + lint-staged 17                                                                                           | files replaced                                                                                                   |
| CI                 | Travis / AppVeyor                                                                                     | GitHub Actions (`.github/workflows/ci.yml`)                                                                                              | files replaced                                                                                                   |

### Things the script cannot do for you (it prints them as WARN)

- `withRouter(...)`, `useHistory()`, `useRouteMatch()` → use `useNavigate`, `useLocation`, `useParams`.
- Route props (`props.match`, `props.history`) → hooks.
- `injectIntl` / `intlShape` → `const intl = useIntl();`.
- `history.push` called from sagas → `yield put(push('/path'))` with `push` from `redux-first-history`.
- Class components using `contextType = ReactReduxContext` other than the injectors.
- Custom middleware / enhancers you had in `configureStore.js` → add them to the `middleware` callback.
- Custom Express middleware in `server/` → copy from `.v5-migration-backup/server/`.
- Custom webpack loaders/plugins in `internals/webpack/*` → port them to the new configs.
- Snapshot tests: Jest 30 changed the snapshot format and `FormattedMessage` no longer wraps text in a `<span>`. Run `npx jest -u` once and review the diff.

## Material-UI v4 → MUI v9

`@material-ui/core` (v4) has not been maintained since 2021. With `--mui` the script:

1. Removes `@material-ui/core`, `@material-ui/icons`, `@material-ui/lab`, `@material-ui/styles`.
2. Adds `@mui/material`, `@emotion/react`, `@emotion/styled` (plus `@mui/icons-material` / `@mui/lab`
   when the v4 equivalents were present), resolving the latest versions from npm at run time.
3. After `npm install`, runs the official codemod that does the bulk of the v4 → v5 work:

   ```bash
   npx @mui/codemod@latest v5.0.0/preset-safe app
   ```

4. Prints the remaining manual steps:
   - `makeStyles` / `withStyles` / `createStyles` come from the removed `@mui/styles` package. Rewrite them with
     `styled()` from `@mui/material/styles` or the `sx` prop. (Temporary bridge: `npm i @mui/styles`, React 18 only — not an option on React 19.)
   - `createMuiTheme` → `createTheme`; `ThemeProvider` from `@mui/material/styles`; `adaptV4Theme` is gone.
   - Then step through each later major with its codemods and guide, in order. Run
     `npx @mui/codemod@latest --help` to list the transforms that exist for your installed version:
     - v6: https://mui.com/material-ui/migration/upgrade-to-v6/ (`Grid` → `Grid2` props, `styled` theme typing, removed `Hidden`)
     - v7: https://mui.com/material-ui/migration/upgrade-to-v7/ (`Grid2` renamed back to `Grid`, lab components moved)
     - v8 and v9: https://mui.com/material-ui/migration/ (follow the "Upgrade to v8" / "Upgrade to v9" pages)
   - Because the boilerplate uses styled-components, keep MUI on Emotion (its default). Mixing the two engines is
     supported; do not install `@mui/styled-engine-sc` unless you are prepared to configure the `styled-engine` alias in
     `internals/webpack/webpack.base.babel.js` and `jest.config.js`.

## Verifying the migrated app

```bash
nvm use 24
npm install                # must succeed without --legacy-peer-deps
npm run lint
npx jest -u                # accept the Jest 30 / react-intl snapshot format once, then review `git diff`
npm test                   # lint + tests + coverage thresholds
npm run build
npm start                  # dev server with react-refresh at http://localhost:3000
npm run start:prod
npm run generate           # component / container / language generators
npm run extract-intl
```

Delete `.v5-migration-backup/` once everything is green.
