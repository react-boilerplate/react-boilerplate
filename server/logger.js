/* eslint-disable no-console */

const os = require('os');
const { styleText } = require('node:util');

const divider = styleText('gray', '\n-----------------------------------');

/**
 * First non-internal IPv4 address of this machine (for the LAN URL)
 */
function lanAddress() {
  const interfaces = Object.values(os.networkInterfaces()).flat();
  const match = interfaces.find(i => i && i.family === 'IPv4' && !i.internal);
  return match ? match.address : '127.0.0.1';
}

/**
 * Logger middleware, you can customize it to make messages more personal
 */
const logger = {
  // Called whenever there's an error on the server we want to print
  error: err => {
    console.error(styleText('red', String(err)));
  },

  // Called when express.js app starts on given port w/o errors
  appStarted: (port, host, tunnelStarted) => {
    console.log(`Server started ! ${styleText('green', '✓')}`);

    // If the tunnel started, log that and the URL it's available at
    if (tunnelStarted) {
      console.log(`Tunnel initialised ${styleText('green', '✓')}`);
    }

    console.log(`
${styleText('bold', 'Access URLs:')}${divider}
Localhost: ${styleText('magenta', `http://${host}:${port}`)}
      LAN: ${
        styleText('magenta', `http://${lanAddress()}:${port}`) +
        (tunnelStarted
          ? `\n    Proxy: ${styleText('magenta', tunnelStarted)}`
          : '')
      }${divider}
${styleText('blue', `Press ${styleText('italic', 'CTRL-C')} to stop`)}
    `);
  },
};

module.exports = logger;
