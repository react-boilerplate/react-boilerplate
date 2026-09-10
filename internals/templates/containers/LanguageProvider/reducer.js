/*
 *
 * LanguageProvider reducer
 *
 */

import { produce } from 'immer';

import { CHANGE_LOCALE } from './constants';
import { DEFAULT_LOCALE } from '../../locales';

export const initialState = {
  locale: DEFAULT_LOCALE,
};

const languageProviderReducer = produce((draft, action) => {
  switch (action.type) {
    case CHANGE_LOCALE:
      draft.locale = action.locale;
      break;
  }
}, initialState);

export default languageProviderReducer;
