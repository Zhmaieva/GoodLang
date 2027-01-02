import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import Constants from 'expo-constants';
import {Platform} from 'react-native';
import {isReleaseApiAllowed, resolveApiTarget} from './apiTarget.mjs';
import {storage} from './storage.mjs';
import {createApiClient} from './api.mjs';
import {createAppController} from '../state/appController.mjs';
import {analytics} from './nativeAnalytics';
import {createSubscriptionAnalytics} from './subscriptionAnalytics.mjs';
import {createApplePurchases} from './applePurchases.mjs';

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
export const subscriptionAnalytics = createSubscriptionAnalytics({store: AsyncStorage, prefix: `goodlang.meta:${apiBaseUrl}`,
    getOwner: async () => (await session.get())?.owner, checkoutStatus: api.checkoutStatus, analytics,
    warn: message => console.warn(message)});
const subscribe = api.subscribe, account = api.account;
api.recordCampaignEntry = id => subscriptionAnalytics.recordEntry(id);
api.subscribe = async body => {
    const campaignSentenceId = await subscriptionAnalytics.campaign();
    const result = await subscribe({...body, ...(campaignSentenceId && {campaignSentenceId})});
    if (result.sessionId) await subscriptionAnalytics.remember(result.sessionId);
    return result;
};
api.account = async () => {const result = await account(); void subscriptionAnalytics.refresh(); return result;};
export const appController = createAppController({api, session, persistence});
export const applePurchases = createApplePurchases({
    enabled: Platform.OS === 'ios' && Constants.executionEnvironment !== 'storeClient',
    loadStore: () => require('expo-iap'), credentials: () => session.get(),
    api:{product:api.appleProduct,intent:api.appleIntent,verify:api.appleVerify},
    onVerified: () => appController.refreshAccount(),
    rememberReceipt: async receipt => {await subscriptionAnalytics.rememberApplePurchase(receipt); void subscriptionAnalytics.refresh();},
    warn: message => console.warn(message),
});
api.appleBilling = Platform.OS === 'ios';
api.appleProductDetails = plan => applePurchases.product(plan);
api.appleSubscribe = async plan => applePurchases.buy(await subscriptionAnalytics.campaign(), plan);
api.appleRestore = () => applePurchases.restore();
api.appleManage = () => applePurchases.manage();
