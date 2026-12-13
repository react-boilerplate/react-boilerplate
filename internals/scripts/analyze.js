#!/usr/bin/env node

const shelljs = require('shelljs');
const { styleText } = require('node:util');
const animateProgress = require('./helpers/progress');
const addCheckMark = require('./helpers/checkmark');

const progress = animateProgress('Generating stats');

// Generate stats.json file with webpack
shelljs.exec(
  'cross-env NODE_ENV=production webpack --config internals/webpack/webpack.prod.babel.js --json=stats.json',
  addCheckMark.bind(null, callback), // Output a checkmark on completion
);

// Called after webpack has finished generating the stats.json file
function callback() {
  clearInterval(progress);
  process.stdout.write(
    `\n\nOpen ${styleText(
      'magenta',
      'https://webpack.github.io/analyse/',
    )} in your browser and upload the stats.json file!${styleText(
      'blue',
      `\n(Tip: ${styleText('italic', 'CMD + double-click')} the link!)\n\n`,
    )}`,
  );
}
