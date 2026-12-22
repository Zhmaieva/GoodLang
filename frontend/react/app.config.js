const os = require('node:os');
const app = require('./app.json');
module.exports = () => {
    const config = {...app.expo};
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
    const allowLocalHttpApi = base === 'http://192.168.18.9:3000';
    config.extra = {...config.extra, autoLocalApi: false, apiBaseUrl: base, allowLocalHttpApi};
    config.plugins = [...(config.plugins || []), ['./plugins/withLocalApi', {enabled: allowLocalHttpApi}]];
    if (allowLocalHttpApi) {
        config.ios = {...config.ios, infoPlist: {...config.ios.infoPlist,
            NSLocalNetworkUsageDescription: 'GoodLang connects to the local development server on your Wi-Fi network.',
            NSAppTransportSecurity: {...config.ios.infoPlist?.NSAppTransportSecurity,
                NSExceptionDomains: {...config.ios.infoPlist?.NSAppTransportSecurity?.NSExceptionDomains,
                    '192.168.18.9': {NSExceptionAllowsInsecureHTTPLoads: true}},
            },
        }};
    }
    return config;
};
