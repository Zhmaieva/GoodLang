import Constants from 'expo-constants';
import {Platform} from 'react-native';
import {createMetaAnalytics} from './metaAnalytics.mjs';

export const analytics = createMetaAnalytics({
    enabled: Platform.OS === 'ios' && Constants.executionEnvironment !== 'storeClient'
        && Constants.expoConfig?.extra?.metaAnalyticsEnabled === true,
    loadSdk: () => require('react-native-fbsdk-next'),
    permissions: {
        get: () => require('expo-tracking-transparency').getTrackingPermissionsAsync(),
        request: () => require('expo-tracking-transparency').requestTrackingPermissionsAsync(),
    },
    warn: message => console.warn(message),
});
