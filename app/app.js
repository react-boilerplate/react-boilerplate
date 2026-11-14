/**
 * app.js
 *
 * This is the entry file for the application, only setup and boilerplate
 * code.
 */

import { createRoot } from 'react-dom/client';
import PropTypes from 'prop-types';
import { Provider } from 'react-redux';
import { HistoryRouter as Router } from 'redux-first-history/rr6';
import { HelmetProvider } from 'react-helmet-async';
import FontFaceObserver from 'fontfaceobserver';
import { createReduxHistory } from 'utils/history';
import 'sanitize.css/sanitize.css';

// Import root app
import App from 'containers/App';

// Import Language Provider
import LanguageProvider from 'containers/LanguageProvider';

// Load the favicon, the manifest.json file and the .htaccess file
import './images/favicon.ico';
import './images/icon-512x512.png';
import './manifest.json';
import './.htaccess';

import configureStore from './configureStore';

// Import i18n messages
import { translationMessages } from './i18n';

// Observe loading of Open Sans (to remove open sans, remove the <link> tag in
// the index.html file and this observer)
const openSansObserver = new FontFaceObserver('Open Sans', {});

// When Open Sans is loaded, add a font-family using Open Sans to the body
openSansObserver.load().then(() => {
  document.body.classList.add('fontLoaded');
});

// Create redux store with history
const initialState = {};
const store = configureStore(initialState);
const history = createReduxHistory(store);
const MOUNT_NODE = document.getElementById('app');
const root = createRoot(MOUNT_NODE);

const ConnectedApp = props => (
  <Provider store={store}>
    <LanguageProvider messages={props.messages}>
      <Router history={history}>
        <HelmetProvider>
          <App />
        </HelmetProvider>
      </Router>
    </LanguageProvider>
  </Provider>
);

ConnectedApp.propTypes = {
  messages: PropTypes.object,
};

const render = messages => {
  root.render(<ConnectedApp messages={messages} />);
};

if (module.hot) {
  // Hot reloadable translation json files
  // modules.hot.accept does not accept dynamic dependencies,
  // have to be constants at compile-time
  module.hot.accept(['./i18n'], () => {
    render(translationMessages);
  });
}

render(translationMessages);

// Register the service worker (emitted by internals/webpack/ServiceWorkerPlugin) last,
// since it's not the most important operation and if main code fails,
// we do not want it installed
if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    // Offline support is an enhancement: ignore browsers or contexts
    // (private windows, embedded webviews) that refuse the registration
    navigator.serviceWorker.register('/service-worker.js').catch(() => {});
  });
}
