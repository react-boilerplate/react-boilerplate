import invariant from 'invariant';

const isFunction = value => typeof value === 'function';
const isObject = value => value !== null && typeof value === 'object';

/**
 * Validate the shape of redux store
 */
export default function checkStore(store) {
  const shape = {
    dispatch: isFunction,
    subscribe: isFunction,
    getState: isFunction,
    replaceReducer: isFunction,
    runSaga: isFunction,
    injectedReducers: isObject,
    injectedSagas: isObject,
  };
  invariant(
    isObject(store) && Object.keys(shape).every(key => shape[key](store[key])),
    '(app/utils...) injectors: Expected a valid redux store',
  );
}
