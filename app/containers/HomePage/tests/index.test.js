/**
 * Test the HomePage
 */

import { render, fireEvent } from '@testing-library/react';
import { IntlProvider } from 'react-intl';
import { Provider } from 'react-redux';

import * as appActions from 'containers/App/actions';
import { HelmetProvider } from 'react-helmet-async';
import configureStore from '../../../configureStore';
import HomePage from '../index';
import { initialState } from '../reducer';
import { changeUsername } from '../actions';

// loadRepos is mocked so that we can spy on it but also so that it doesn't trigger a network request
vi.mock('containers/App/actions', async importOriginal => ({
  ...(await importOriginal()),
  loadRepos: vi.fn(),
}));

const renderHomePage = store =>
  render(
    <Provider store={store}>
      <IntlProvider locale="en">
        <HelmetProvider>
          <HomePage />
        </HelmetProvider>
      </IntlProvider>
    </Provider>,
  );

describe('<HomePage />', () => {
  let store;

  beforeEach(() => {
    store = configureStore({});
    appActions.loadRepos.mockImplementation(() => ({ type: '' }));
  });

  it('should render and match the snapshot', () => {
    const {
      container: { firstChild },
    } = renderHomePage(store);
    expect(firstChild).toMatchSnapshot();
  });

  it("shouldn't fetch repos on mount (if username is empty)", () => {
    renderHomePage(store);
    expect(initialState.username).toBe('');
    expect(appActions.loadRepos).not.toHaveBeenCalled();
  });

  it("shouldn't fetch repos if the form is submitted when the username is empty", () => {
    const { container } = renderHomePage(store);

    const form = container.querySelector('form');
    fireEvent.submit(form);

    expect(appActions.loadRepos).not.toHaveBeenCalled();
  });

  it("should fetch repos if the form is submitted when the username isn't empty", () => {
    const { container } = renderHomePage(store);

    store.dispatch(changeUsername('julienben'));

    const input = container.querySelector('input');
    fireEvent.change(input, { target: { value: 'julienben' } });
    expect(appActions.loadRepos).not.toHaveBeenCalled();

    const form = container.querySelector('form');
    fireEvent.submit(form);
    expect(appActions.loadRepos).toHaveBeenCalled();
  });
});
