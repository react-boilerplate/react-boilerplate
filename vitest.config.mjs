import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vitest/config';

const root = import.meta.dirname;
const appDir = path.join(root, 'app');

/**
 * Mirrors webpack's `resolve.modules: ['node_modules', 'app']`: a bare import
 * such as `containers/App` or `utils/request` resolves to `app/…` unless a
 * package with that name is installed.
 */
function appModules() {
  const topLevel = new Set(
    fs.readdirSync(appDir).map(name => name.replace(/\.[^.]+$/, '')),
  );
  return {
    name: 'app-modules',
    enforce: 'pre',
    async resolveId(source, importer, options) {
      if (/^[./]|^[a-zA-Z]:|^\0|^node:/.test(source)) return null;
      const first = source.split('/')[0];
      if (!topLevel.has(first)) return null;
      if (fs.existsSync(path.join(root, 'node_modules', first))) return null;
      return this.resolve(path.join(appDir, source), importer, {
        ...options,
        skipSelf: true,
      });
    },
  };
}

export default defineConfig({
  plugins: [appModules()],
  // The app keeps JSX in plain .js files
  oxc: {
    include: /\.(m?js|jsx)$/,
    exclude: /node_modules/,
    lang: 'jsx',
    jsx: { runtime: 'automatic' },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    // One jsdom per worker instead of one per file, still isolated per file
    pool: 'vmThreads',
    include: ['{app,internals/templates}/**/tests/**/*.test.{js,jsx}'],
    exclude: ['**/node_modules/**', '.v5-migration-backup/**'],
    setupFiles: ['./internals/testing/test-bundler.js'],
    restoreMocks: true,
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'lcov'],
      include: ['app/**/*.{js,jsx}'],
      exclude: [
        'app/**/*.test.{js,jsx}',
        'app/**/tests/**',
        'app/*/RbGenerated*/*.{js,jsx}',
        'app/app.js',
        'app/global-styles.js',
        'app/*/*/Loadable.{js,jsx}',
      ],
      thresholds: {
        statements: 98,
        branches: 91,
        functions: 98,
        lines: 98,
      },
    },
  },
});
