const fs = require('fs');
const path = require('path');
const js = require('@eslint/js');
const globals = require('globals');
const react = require('eslint-plugin-react');
const reactHooks = require('eslint-plugin-react-hooks');
const jsxA11y = require('eslint-plugin-jsx-a11y');
const importPlugin = require('eslint-plugin-import');
const reduxSaga = require('eslint-plugin-redux-saga');
const prettierRecommended = require('eslint-plugin-prettier/recommended');

const prettierOptions = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, '.prettierrc'), 'utf8'),
);

module.exports = [
  {
    // Disable directives become unused once `npm run clean` swaps the example app for the templates
    linterOptions: { reportUnusedDisableDirectives: 'off' },
  },
  {
    ignores: [
      'build/**',
      'coverage/**',
      'node_modules/**',
      '.v5-migration-backup/**',
      'stats.json',
      'internals/scripts/**',
      'internals/generators/**/*.hbs',
      'app/translations/**',
    ],
  },
  js.configs.recommended,
  react.configs.flat.recommended,
  react.configs.flat['jsx-runtime'],
  jsxA11y.flatConfigs.recommended,
  importPlugin.flatConfigs.recommended,
  {
    files: ['**/*.{js,jsx,mjs}'],
    plugins: { 'react-hooks': reactHooks, 'redux-saga': reduxSaga },
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: { ...globals.browser, ...globals.node, ...globals.vitest },
    },
    settings: {
      react: { version: require('react/package.json').version },
      'import/resolver': {
        node: {
          moduleDirectory: ['node_modules', 'app'],
          extensions: ['.js', '.jsx', '.react.js'],
        },
      },
    },
    rules: {
      'prettier/prettier': ['error', prettierOptions],
      'arrow-body-style': [2, 'as-needed'],
      'class-methods-use-this': 0,
      'import/imports-first': 0,
      'import/newline-after-import': 0,
      // Replaces circular-dependency-plugin: cycles are reported at lint time
      'import/no-cycle': 2,
      'import/no-dynamic-require': 0,
      'import/no-named-as-default': 0,
      // the node resolver cannot read package `exports` maps
      'import/no-unresolved': [2, { ignore: ['^vitest/'] }],
      'import/no-webpack-loader-syntax': 0,
      'import/prefer-default-export': 0,
      'import/no-extraneous-dependencies': [
        2,
        {
          devDependencies: [
            '**/*.test.{js,jsx}',
            '**/tests/**',
            'internals/**',
            'server/**',
            '*.config.{js,mjs}',
          ],
        },
      ],
      'jsx-a11y/aria-props': 2,
      'jsx-a11y/heading-has-content': 0,
      'jsx-a11y/label-has-associated-control': [
        2,
        {
          // NOTE: If this error triggers, either disable it or add
          // your custom components, labels and attributes via these options
          // See https://github.com/jsx-eslint/eslint-plugin-jsx-a11y/blob/main/docs/rules/label-has-associated-control.md
          controlComponents: ['Input'],
        },
      ],
      'jsx-a11y/label-has-for': 0,
      'jsx-a11y/mouse-events-have-key-events': 2,
      'jsx-a11y/role-has-required-aria-props': 2,
      'jsx-a11y/role-supports-aria-props': 2,
      'max-len': 0,
      'newline-per-chained-call': 0,
      'no-confusing-arrow': 0,
      'no-console': 1,
      'no-unused-vars': 2,
      'no-use-before-define': 0,
      'prefer-template': 2,
      'react/destructuring-assignment': 0,
      'react/display-name': 0,
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      'react/jsx-closing-tag-location': 0,
      'react/forbid-prop-types': 0,
      'react/jsx-first-prop-new-line': [2, 'multiline'],
      'react/jsx-filename-extension': 0,
      'react/jsx-props-no-spreading': 0,
      'react/jsx-no-target-blank': 0,
      'react/jsx-uses-vars': 2,
      'react/prop-types': 2,
      'react/react-in-jsx-scope': 0,
      'react/require-default-props': 0,
      'react/require-extension': 0,
      'react/self-closing-comp': 0,
      'react/sort-comp': 0,
      'redux-saga/no-yield-in-race': 2,
      'redux-saga/yield-effects': 2,
      'require-yield': 0,
    },
  },
  {
    files: [
      'internals/{scripts,generators,webpack,mocks}/**/*.js',
      'server/**/*.js',
      '*.config.js',
    ],
    languageOptions: { sourceType: 'commonjs' },
  },
  prettierRecommended,
  {
    // Command line tools print to the terminal on purpose
    files: ['internals/**/*.{js,mjs}', 'server/**/*.js'],
    rules: { 'no-console': 0 },
  },
];
