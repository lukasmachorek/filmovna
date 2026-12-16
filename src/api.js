// Klient Filmovny pro aplikaci: heslo a relace leží v Klíčence (SecureStore).
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { createClient } from './klient';

export { FilmovnaError, PRIKLAD_ADRESY, VYCHOZI_ADRESA, normalizujAdresu } from './klient';

const web = Platform.OS === 'web';

// Na webu (jen náhled při vývoji) SecureStore není – stačí localStorage.
export const storage = web ? {
  get: async k => globalThis.localStorage?.getItem(k) ?? null,
  set: async (k, v) => globalThis.localStorage?.setItem(k, v),
  remove: async k => globalThis.localStorage?.removeItem(k),
} : {
  get: k => SecureStore.getItemAsync(k),
  set: (k, v) => SecureStore.setItemAsync(k, v, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK }),
  remove: k => SecureStore.deleteItemAsync(k),
};

// Na webu jdou požadavky přes proxy vývojového serveru (metro.config.js), prohlížeč by jinak narazil na CORS.
export const api = createClient({ storage, sameOrigin: web });
