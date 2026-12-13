/**
 * Test injectors
 */

import { Provider } from 'react-redux';
import { render } from '@testing-library/react';

import configureStore from '../../../configureStore';
import injectReducer, { useInjectReducer } from '../injectReducer';
import getInjectors from '../reducerInjectors';

vi.mock('../reducerInjectors', () => ({ default: vi.fn() }));

// Fixtures
const Component = props => (
  <span data-testid="props">{JSON.stringify(props)}</span>
);
const reducer = s => s;

describe('injectReducer decorator', () => {
  let store;
  let injectors;
  let ComponentWithReducer;

  beforeEach(() => {
    store = configureStore({});
    injectors = {
      injectReducer: vi.fn(),
    };
    getInjectors.mockImplementation(() => injectors);
    ComponentWithReducer = injectReducer({ key: 'test', reducer })(Component);
  });

  it('should inject a given reducer', () => {
    render(
      <Provider store={store}>
        <ComponentWithReducer />
      </Provider>,
    );

    expect(injectors.injectReducer).toHaveBeenCalledTimes(1);
    expect(injectors.injectReducer).toHaveBeenCalledWith('test', reducer);
  });

  it('should set a correct display name', () => {
    expect(ComponentWithReducer.displayName).toBe('withReducer(Component)');
    expect(
      injectReducer({ key: 'test', reducer })(() => null).displayName,
    ).toBe('withReducer(Component)');
  });

  it('should propagate props', () => {
    const props = { testProp: 'test' };
    const { getByTestId } = render(
      <Provider store={store}>
        <ComponentWithReducer {...props} />
      </Provider>,
    );

    expect(JSON.parse(getByTestId('props').textContent)).toEqual(props);
  });
});

describe('useInjectReducer hook', () => {
  let store;
  let injectors;
  let ComponentWithReducer;

  beforeEach(() => {
    injectors = {
      injectReducer: vi.fn(),
    };
    getInjectors.mockImplementation(() => injectors);
    store = configureStore({});
    ComponentWithReducer = () => {
      useInjectReducer({ key: 'test', reducer });
      return null;
    };
  });

  it('should inject a given reducer', () => {
    render(
      <Provider store={store}>
        <ComponentWithReducer />
      </Provider>,
    );

    expect(injectors.injectReducer).toHaveBeenCalledTimes(1);
    expect(injectors.injectReducer).toHaveBeenCalledWith('test', reducer);
  });
});
