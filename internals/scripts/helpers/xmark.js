const { styleText } = require('node:util');

/**
 * Adds mark cross symbol
 */
function addXMark(callback) {
  process.stdout.write(styleText('red', ' ✘'));
  if (callback) callback();
}

module.exports = addXMark;
