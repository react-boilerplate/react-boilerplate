/* eslint consistent-return:0 import/order:0 */

const express = require('express');
const logger = require('./logger');

const argv = require('./argv');
const port = require('./port');
const setup = require('./middlewares/frontendMiddleware');
const isDev = process.env.NODE_ENV !== 'production';
// Tunnelling requires an ngrok account: set NGROK_AUTHTOKEN in your environment
const ngrok =
  (isDev && process.env.ENABLE_TUNNEL) || argv.tunnel
    ? require('@ngrok/ngrok')
    : false;
const fs = require('fs');
const { resolve, join } = require('path');
const app = express();
const outputPath = resolve(process.cwd(), 'build');

// If you need a backend, e.g. an API, add your custom backend-specific middleware here
// app.use('/api', myApi);

// Serve the pre-gzipped bundles produced by compression-webpack-plugin
// whenever one exists next to the requested script (production builds only)
if (!isDev) {
  app.get(/\.js$/, (req, res, next) => {
    if (fs.existsSync(join(outputPath, `${req.path}.gz`))) {
      req.url = `${req.url}.gz`;
      res.set('Content-Encoding', 'gzip');
      res.type('js');
    }
    next();
  });
}

// In production we need to pass these values in instead of relying on webpack
setup(app, {
  outputPath,
  publicPath: '/',
});

// get the intended host and port number, use localhost and port 3000 if not provided
const customHost = argv.host || process.env.HOST;
const host = customHost || null; // Let http.Server use its default IPv6/4 host
const prettyHost = customHost || 'localhost';

// Start your app.
app.listen(port, host, async err => {
  if (err) {
    return logger.error(err.message);
  }

  // Connect to ngrok in dev mode
  if (ngrok) {
    let url;
    try {
      const listener = await ngrok.forward({
        addr: port,
        authtoken_from_env: true,
      });
      url = listener.url();
    } catch (e) {
      return logger.error(e);
    }
    logger.appStarted(port, prettyHost, url);
  } else {
    logger.appStarted(port, prettyHost);
  }
});
