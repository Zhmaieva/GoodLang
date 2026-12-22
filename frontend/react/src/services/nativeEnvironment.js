import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import Constants from 'expo-constants';
import {Platform} from 'react-native';
import {isReleaseApiAllowed, resolveApiTarget} from './apiTarget.mjs';
import {storage} from './storage.mjs';
import {createApiClient} from './api.mjs';
import {createAppController} from '../state/appController.mjs';

const config = Constants.expoConfig;
export const apiBaseUrl = resolveApiTarget({development: __DEV__, configured: config?.extra?.apiBaseUrl,
    autoLocal: config?.extra?.autoLocalApi ?? (!config?.extra?.apiBaseUrl || config.extra.apiBaseUrl === 'https://api.goodlang.app'),
    hostUri: config?.hostUri, platform: Platform.OS});
if (!__DEV__ && !isReleaseApiAllowed(apiBaseUrl, config?.extra?.allowLocalHttpApi)) throw new Error('Release builds require an HTTPS API or the configured local test server.');
const sessionKey = `goodlang.session.${Array.from(apiBaseUrl, character => character.charCodeAt(0).toString(16)).join('')}`;
let cached = null, loaded = false;
export const session = {
    async get() {
        if (!loaded) {
            const raw = await SecureStore.getItemAsync(sessionKey);
            try {cached = raw ? JSON.parse(raw) : null;} catch {throw new Error('Your saved session could not be read. Please restart the app.');}
            if (cached && (typeof cached.token !== 'string' || typeof cached.owner !== 'string')) throw new Error('Your saved session could not be read. Please restart the app.');
            loaded = true;
        }
        return cached;
    },
    async set(value) {
        await SecureStore.setItemAsync(sessionKey, JSON.stringify(value), {keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY});
        cached = value; loaded = true;
    },
    async clear() {await SecureStore.deleteItemAsync(sessionKey); cached = null; loaded = true;},
};
const persistence = {
    async open(owner, seed = null) {
        const key = `goodlang.native.state.v1:${apiBaseUrl}:${owner}`;
        await storage.hydrate({read: async () => {const saved = await AsyncStorage.getItem(key); if (saved || !seed) return saved;
                const migrated = JSON.stringify(seed); await AsyncStorage.setItem(key, migrated); return migrated;},
            write: snapshot => AsyncStorage.setItem(key, snapshot)});
    },
};
export const api = createApiClient({baseUrl: apiBaseUrl, session});
export const appController = createAppController({api, session, persistence});
