import React, {useEffect, useSyncExternalStore} from 'react';
import {AppState, Text, View} from 'react-native';
import {StatusBar} from 'expo-status-bar';
import {useFonts} from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import {openBrowserAsync} from 'expo-web-browser';
import Ionicons from '@expo/vector-icons/Ionicons';
import {SafeAreaProvider} from 'react-native-safe-area-context';
import GoodLangNative from './src/GoodLangNative';
import LaunchSplash from './src/components/LaunchSplash';
import {api, appController, subscriptionAnalytics, applePurchases} from './src/services/nativeEnvironment';
import {storage} from './src/services/storage.mjs';
import {colors} from './src/theme';
import {analytics} from './src/services/nativeAnalytics';
void SplashScreen.preventAutoHideAsync().catch(() => {});
// The native screen hands off to the matching JS image; only JS fades out.
SplashScreen.setOptions({fade: false});
const hideNativeSplash = () => {void SplashScreen.hideAsync().catch(() => {});};
const bundledFonts = {
    ...Ionicons.font,
    SourceSerif4_400Regular: require('@expo-google-fonts/source-serif-4/400Regular/SourceSerif4_400Regular.ttf'),
    SourceSerif4_500Medium: require('@expo-google-fonts/source-serif-4/500Medium/SourceSerif4_500Medium.ttf'),
    SourceSerif4_600SemiBold: require('@expo-google-fonts/source-serif-4/600SemiBold/SourceSerif4_600SemiBold.ttf'),
    SourceSerif4_700Bold: require('@expo-google-fonts/source-serif-4/700Bold/SourceSerif4_700Bold.ttf'),
    Inter_400Regular: require('@expo-google-fonts/inter/400Regular/Inter_400Regular.ttf'),
    Inter_500Medium: require('@expo-google-fonts/inter/500Medium/Inter_500Medium.ttf'),
    Inter_600SemiBold: require('@expo-google-fonts/inter/600SemiBold/Inter_600SemiBold.ttf'),
    Inter_700Bold: require('@expo-google-fonts/inter/700Bold/Inter_700Bold.ttf'),
};
export default function App() {
    const [fontsLoaded, fontError] = useFonts(bundledFonts);
    const state = useSyncExternalStore(appController.subscribe, appController.getSnapshot, appController.getSnapshot);
    const launchReady = Boolean(fontError || (fontsLoaded && (state.ready || state.bootError)));
    useEffect(() => {
        void appController.boot();
        const listener = AppState.addEventListener('change', next => {
            if (next === 'active') {
                void analytics.refresh().then(() => subscriptionAnalytics.refresh());
                void applePurchases.resume();
            }
            if (next === 'active' && appController.getSnapshot().ready) void appController.refreshAccount();
            else void storage.flush().catch(() => {});
        });
        return () => listener.remove();
    }, []);
    useEffect(() => {
        if (fontsLoaded || fontError) void SplashScreen.hideAsync().catch(() => {})
            .then(() => analytics.start()).then(() => subscriptionAnalytics.refresh());
    }, [fontsLoaded, fontError]);
    useEffect(() => {if (state.ready && state.account?.email) void applePurchases.resume();}, [state.ready,state.account?.email]);
    return <SafeAreaProvider><StatusBar style="dark" />
        <View style={{flex: 1, backgroundColor: colors.surface}}>
            {fontsLoaded ? <GoodLangNative controller={appController} api={api} browser={openBrowserAsync} />
                : fontError ? <View style={{flex: 1, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center'}}>
                        <Text style={{padding: 30, color: colors.text}}>GoodLang could not load its fonts. Please restart the app.</Text></View>
                    : null}
            <LaunchSplash ready={launchReady} onCovered={hideNativeSplash} />
        </View></SafeAreaProvider>;
}
