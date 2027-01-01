const os = require('node:os');
module.exports = ({config: baseConfig} = {}) => {
    // Use Expo's current config so EAS changes (including project linking) are retained.
    const config = {...(baseConfig || require('./app.json').expo)};
    let base = process.env.EXPO_PUBLIC_API_BASE_URL || process.env.GOODLANG_API_BASE_URL;
    if (!base && process.env.GOODLANG_LOCAL === '1') {
        const interfaces = os.networkInterfaces();
        for (const name of [...new Set(['en0','en1','eth0','wlan0',...Object.keys(interfaces)])]) {
            if (/^(utun|tun|tap|lo)/.test(name)) continue;
            const entry = (interfaces[name] || []).find(item => !item.internal && item.family === 'IPv4'
                && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(item.address));
            if (entry) {base = `http://${entry.address}:3000`; break;}
        }
        if (!base) throw new Error('Connect to Wi-Fi or set GOODLANG_API_BASE_URL for the local backend.');
    }
    base = (base || config.extra.apiBaseUrl).replace(/\/$/, '');
    const allowLocalHttpApi = base === 'http://192.168.0.15:3000';
    config.extra = {...config.extra, autoLocalApi: false, apiBaseUrl: base, allowLocalHttpApi};
    config.plugins = [...(config.plugins || []),
        ['expo-build-properties', {ios: {enableSceneSupport: true}}],
        ['expo-speech-recognition', {microphonePermission: 'Allow GoodLang to use your microphone to dictate English answers.',
            speechRecognitionPermission: 'Allow GoodLang to turn your spoken English answers into text.'}],
        'expo-iap', ['./plugins/withLocalApi', {enabled: allowLocalHttpApi}]];
    const metaAppId = (process.env.GOODLANG_META_APP_ID || '1806840787342154').trim();
    const metaClientToken = (process.env.GOODLANG_META_CLIENT_TOKEN || '').trim();
    const metaEnabled = process.env.GOODLANG_META_ENABLED !== '0' && Boolean(metaClientToken);
    if (process.env.GOODLANG_META_ENABLED === '1' && !metaClientToken) {
        throw new Error('GOODLANG_META_ENABLED=1 requires GOODLANG_META_CLIENT_TOKEN before building.');
    }
    config.extra.metaAnalyticsEnabled = metaEnabled;
    if (metaEnabled) {
        if (!/^\d+$/.test(metaAppId)) throw new Error('GOODLANG_META_APP_ID must be a numeric Meta App ID.');
        const permission = 'Allow GoodLang to use app activity to measure advertising performance across apps and websites.';
        config.plugins.push(['expo-tracking-transparency', {userTrackingPermission: permission}],
            ['react-native-fbsdk-next', {
                appID: metaAppId, clientToken: metaClientToken, displayName: 'GoodLang', scheme: `fb${metaAppId}`,
                isAutoInitEnabled: false, autoLogAppEventsEnabled: false, advertiserIDCollectionEnabled: false,
                iosUserTrackingPermission: permission,
            }]);
    }
    if (allowLocalHttpApi) {
        config.ios = {...config.ios, infoPlist: {...config.ios.infoPlist,
            NSLocalNetworkUsageDescription: 'GoodLang connects to the local development server on your Wi-Fi network.',
            NSAppTransportSecurity: {...config.ios.infoPlist?.NSAppTransportSecurity,
                NSExceptionDomains: {...config.ios.infoPlist?.NSAppTransportSecurity?.NSExceptionDomains,
                    '192.168.0.15': {NSExceptionAllowsInsecureHTTPLoads: true}},
            },
        }};
    }
    return config;
};
