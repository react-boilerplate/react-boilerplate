// Runs before the jsdom test environment is set up (jest `setupFiles`).
const { TextEncoder, TextDecoder } = require('node:util');

Object.assign(globalThis, { TextEncoder, TextDecoder });
require('whatwg-fetch');
