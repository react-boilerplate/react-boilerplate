const { styleText } = require('node:util');

/**
 * Adds mark check symbol
 */
function addCheckMark(callback) {
  process.stdout.write(styleText('green', ' ✓'));
  if (callback) callback();
}

module.exports = addCheckMark;
