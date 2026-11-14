/* eslint-disable */
// Fails fast, with a readable message, when the active Node.js is older than
// `engines.node` in package.json. Deliberately written in ES5 so that it also
// runs (and explains itself) on very old Node versions.
var required = require('../../package.json').engines.node;
var minimum = (required.match(/\d+(\.\d+){0,2}/) || ['0'])[0].split('.');
var current = process.versions.node.split('.');

function older() {
  for (var i = 0; i < 3; i += 1) {
    var have = parseInt(current[i] || '0', 10);
    var need = parseInt(minimum[i] || '0', 10);
    if (have !== need) return have < need;
  }
  return false;
}

if (older()) {
  console.error(
    '\n  This project needs Node.js ' + required + ', but you are running v' +
      process.versions.node + '.\n\n' +
      '  With nvm:   nvm install && nvm use      (reads .nvmrc)\n' +
      '  To make it your default:   nvm alias default ' + minimum[0] + '\n'
  );
  process.exit(1);
}
