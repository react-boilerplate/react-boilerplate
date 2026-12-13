import { render, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { IntlProvider } from 'react-intl';
import { MemoryRouter } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';

import configureStore from '../../../configureStore';
import { translationMessages } from '../../../i18n';
import App from '../index';

const renderApp = () =>
  render(
    <Provider store={configureStore({})}>
      <IntlProvider locale="en" messages={translationMessages.en}>
        <MemoryRouter>
          <HelmetProvider>
            <App />
          </HelmetProvider>
        </MemoryRouter>
      </IntlProvider>
    </Provider>,
  );

describe('<App />', () => {
  it('should render the lazily loaded home page and match the snapshot', async () => {
    const { container } = renderApp();
    // Routes are code-split (React.lazy); wait until the page chunk resolved
    await waitFor(() =>
      expect(container.querySelector('article')).not.toBeNull(),
    );
    expect(container.firstChild).toMatchSnapshot();
  });
});
