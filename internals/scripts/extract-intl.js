/* eslint-disable no-restricted-syntax */
/**
 * This script extracts the internationalization messages from all components
 * (via @formatjs/cli) and packages them in the translation json files in the
 * translations folder. Existing translations are preserved; new message ids
 * receive their defaultMessage for the default locale and '' otherwise.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const animateProgress = require('./helpers/progress');
const addCheckmark = require('./helpers/checkmark');

const { appLocales, DEFAULT_LOCALE } = require('../../app/locales');

// Glob to match all js files except test files
const FILES_TO_PARSE = 'app/**/!(*.test).{js,jsx}';

const newLine = () => process.stdout.write('\n');

// Progress Logger
let progress;
const task = message => {
  progress = animateProgress(message);
  process.stdout.write(message);

  return error => {
    if (error) {
      process.stderr.write(error);
    }
    clearTimeout(progress);
    return addCheckmark(() => newLine());
  };
};

// Store existing translations into memory
const oldLocaleMappings = {};
const localeMappings = {};
for (const locale of appLocales) {
  oldLocaleMappings[locale] = {};
  localeMappings[locale] = {};
  const translationFileName = `app/translations/${locale}.json`;
  try {
    oldLocaleMappings[locale] = JSON.parse(
      fs.readFileSync(translationFileName, 'utf8'),
    );
  } catch (error) {
    if (error.code !== 'ENOENT') {
      process.stderr.write(
        `There was an error loading this translation file: ${translationFileName}
        \n${error}`,
      );
    }
  }
}

const extractDone = task('Run extraction on all files');
const extractedFile = path.join(os.tmpdir(), `rb-messages-${process.pid}.json`);
execFileSync(
  path.join(process.cwd(), 'node_modules', '.bin', 'formatjs'),
  ['extract', FILES_TO_PARSE, '--format', 'simple', '--out-file', extractedFile],
  { stdio: ['ignore', 'ignore', 'inherit'] },
);
const messages = JSON.parse(fs.readFileSync(extractedFile, 'utf8'));
fs.unlinkSync(extractedFile);
extractDone();

for (const [id, defaultMessage] of Object.entries(messages)) {
  for (const locale of appLocales) {
    const oldLocaleMapping = oldLocaleMappings[locale][id];
    const newMsg = locale === DEFAULT_LOCALE ? defaultMessage : '';
    localeMappings[locale][id] = oldLocaleMapping || newMsg;
  }
}

fs.mkdirSync('app/translations', { recursive: true });
for (const locale of appLocales) {
  const translationFileName = `app/translations/${locale}.json`;
  const localeTaskDone = task(
    `Writing translation messages for ${locale} to: ${translationFileName}`,
  );
  const sorted = {};
  Object.keys(localeMappings[locale])
    .sort()
    .forEach(key => {
      sorted[key] = localeMappings[locale][key];
    });
  try {
    fs.writeFileSync(translationFileName, `${JSON.stringify(sorted, null, 2)}\n`);
    localeTaskDone();
  } catch (error) {
    localeTaskDone(
      `There was an error saving this translation file: ${translationFileName}
      \n${error}`,
    );
  }
}
process.exit();
