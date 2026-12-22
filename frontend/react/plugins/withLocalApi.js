const {AndroidConfig, withAndroidManifest} = require('expo/config-plugins');

module.exports = (config, {enabled = false} = {}) => withAndroidManifest(config, config => {
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(config.modResults);
    application.$['android:usesCleartextTraffic'] = enabled ? 'true' : 'false';
    return config;
});
