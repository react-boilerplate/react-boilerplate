import { render } from '@testing-library/react';
import { Provider } from 'react-redux';
import { IntlProvider } from 'react-intl';
import { MemoryRouter } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';

import configureStore from '../../../configureStore';
import { translationMessages } from '../../../i18n';
import App from '../index';

describe('<App />', () => {
  it('should render and match the snapshot', () => {
    const { container } = render(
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
    expect(container.firstChild).toMatchSnapshot();
  });
});
