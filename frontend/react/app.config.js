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
    config.extra = {...config.extra, autoLocalApi: !base && process.env.GOODLANG_LOCAL !== '0', apiBaseUrl: (base || config.extra.apiBaseUrl).replace(/\/$/, '')};
    return config;
};
