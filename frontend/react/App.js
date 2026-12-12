import React, {useCallback, useEffect, useMemo, useRef, useState} from "react";
import {
    ActivityIndicator,
    BackHandler,
    Keyboard,
    KeyboardAvoidingView,
    Linking,
    Platform,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
} from "react-native";
import {StatusBar} from "expo-status-bar";
import {
    getTrackingPermissionsAsync,
    requestTrackingPermissionsAsync,
} from "expo-tracking-transparency";
import {WebView} from "react-native-webview";
import {SafeAreaProvider, useSafeAreaInsets} from "react-native-safe-area-context";
import bundledWebHtml, {bundledApiBaseUrl} from "./src/generated/webBundle";
import {addNativeContext, getEmbeddedPath, GOODLANG_ORIGIN} from "./src/embeddedApp.mjs";
import {createNativeApiBridge, isLocalApiBaseUrl} from "./src/nativeApiBridge.mjs";
import {embeddedViewportHeights} from "./src/nativeViewport.mjs";

// Keep native loading/error surfaces aligned with frontend/web/src/theme.js.
const APP_BACKGROUND_COLOR = "#f8f9fc";
const APP_TEXT_COLOR = "#20243a";
const APP_MUTED_TEXT_COLOR = "#7d8499";
const APP_DARK_COLOR = "#171b2f";
const LOCAL_API_BASE = __DEV__ && isLocalApiBaseUrl(bundledApiBaseUrl) ? bundledApiBaseUrl : null;

function GoodLangApp() {
    const safeAreaInsets = useSafeAreaInsets();
    const webViewRef = useRef(null);
    const [trackingStatus, setTrackingStatus] = useState(null);
    const [canGoBack, setCanGoBack] = useState(false);
    const [embeddedPage, setEmbeddedPage] = useState({key: 0, path: "/"});
    const [loadError, setLoadError] = useState(null);
    const [practiceScreen, setPracticeScreen] = useState(false);
    const keyboardOpenRef = useRef(false);
    const viewportRef = useRef({height: 0});
    const fullViewportRef = useRef({height: 0});
    const currentPathRef = useRef("/");
    const apiBridge = useMemo(() => createNativeApiBridge({
        apiBaseUrl: LOCAL_API_BASE,
        onResponse: (message) => webViewRef.current?.injectJavaScript(
            `window.__GOODLANG_API_BRIDGE_RESULT__?.(${JSON.stringify(message).replaceAll("<", "\\u003c")}); true;`,
        ),
    }), []);

    useEffect(() => () => apiBridge.cancelAll(), [apiBridge]);

    const reloadEmbeddedApp = useCallback((path = currentPathRef.current) => {
        const nextPath = getEmbeddedPath(path, currentPathRef.current);
        currentPathRef.current = nextPath;
        Keyboard.dismiss();
        keyboardOpenRef.current = false;
        setPracticeScreen(false);
        setCanGoBack(false);
        setLoadError(null);
        apiBridge.cancelAll();
        setEmbeddedPage((page) => ({key: page.key + 1, path: nextPath}));
    }, [apiBridge]);

    const syncEmbeddedViewport = useCallback((layout = viewportRef.current) => {
        viewportRef.current = layout;
        if (!layout.height) return;
        const {visibleHeight, fullHeight} = embeddedViewportHeights({
            visibleHeight: layout.height,
            containerHeight: fullViewportRef.current.height,
            topInset: safeAreaInsets.top,
        });
        webViewRef.current?.injectJavaScript(`
            document.documentElement.style.setProperty("--native-viewport-height", "${visibleHeight}px");
            document.documentElement.style.setProperty("--native-full-viewport-height", "${fullHeight}px");
            true;
        `);
    }, [safeAreaInsets.top]);

    const syncFullEmbeddedViewport = useCallback((layout) => {
        // KeyboardAvoidingView's padding changes its children, not its own full frame.
        fullViewportRef.current = layout;
        syncEmbeddedViewport();
    }, [syncEmbeddedViewport]);

    const handleWebMessage = useCallback((event) => {
        try {
            const message = JSON.parse(event.nativeEvent.data);
            if (apiBridge.handleMessage(message)) return;
            if (message.type === "goodlang:reload") {
                reloadEmbeddedApp(typeof message.path === "string" ? message.path : undefined);
                return;
            }
            if (message.type !== "goodlang:practice-screen" || typeof message.active !== "boolean") return;
            setPracticeScreen(message.active);
            if (!message.active) Keyboard.dismiss();
        } catch {
            // Ignore unrelated messages from embedded content.
        }
    }, [apiBridge, reloadEmbeddedApp]);

    const setEmbeddedKeyboardState = useCallback((keyboardOpen) => {
        keyboardOpenRef.current = keyboardOpen;
        webViewRef.current?.injectJavaScript(`
            document.documentElement.classList.toggle(
                "goodlang-mobile-keyboard-open",
                ${keyboardOpen ? "true" : "false"}
            );
            true;
        `);
    }, []);

    useEffect(() => {
        let active = true;

        async function prepareTracking() {
            try {
                let permission = await getTrackingPermissionsAsync();
                if (permission.status === "undetermined") {
                    permission = await requestTrackingPermissionsAsync();
                }
                if (active) setTrackingStatus(permission.status);
            } catch (error) {
                // Fail closed for Meta tracking while still allowing the app to load.
                if (active) setTrackingStatus("denied");
            }
        }

        prepareTracking();
        return () => {
            active = false;
        };
    }, []);

    useEffect(() => {
        if (Platform.OS !== "android") return undefined;

        const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
            if (!canGoBack) return false;
            webViewRef.current?.goBack();
            return true;
        });
        return () => subscription.remove();
    }, [canGoBack]);

    useEffect(() => {
        const showEvent = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
        const hideEvent = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
        const showSubscription = Keyboard.addListener(showEvent, () => {
            setEmbeddedKeyboardState(true);
        });
        const hideSubscription = Keyboard.addListener(hideEvent, () => {
            setEmbeddedKeyboardState(false);
        });

        return () => {
            showSubscription.remove();
            hideSubscription.remove();
        };
    }, [setEmbeddedKeyboardState]);

    const html = useMemo(
        () => trackingStatus
            ? addNativeContext(bundledWebHtml, {
                isNativeApp: true,
                platform: Platform.OS,
                trackingStatus,
                cookieConsentManagedNatively: true,
                apiBaseUrl: LOCAL_API_BASE,
                safeAreaInsets,
            }, embeddedPage.path)
            : null,
        [
            safeAreaInsets.bottom,
            safeAreaInsets.left,
            safeAreaInsets.right,
            safeAreaInsets.top,
            trackingStatus,
            embeddedPage.path,
        ],
    );

    const handleNavigationRequest = useCallback((request) => {
        const url = request.url || "";
        if (url.startsWith("mailto:") || url.startsWith("tel:")) {
            Linking.openURL(url).catch(() => {});
            return false;
        }
        if (request.navigationType === "reload" && request.isTopFrame !== false
            && getEmbeddedPath(url, null) !== null) {
            reloadEmbeddedApp(url);
            return false;
        }
        return true;
    }, [reloadEmbeddedApp]);

    return (
        <KeyboardAvoidingView style={styles.root} behavior="padding" enabled={practiceScreen && Platform.OS === "ios"}
            onLayout={(event) => syncFullEmbeddedViewport(event.nativeEvent.layout)}>
            <View style={[styles.root, {paddingTop: safeAreaInsets.top, backgroundColor: "#ffffff"}]}>
                <StatusBar hidden={false} style="dark" backgroundColor="#ffffff" />
                <View style={styles.root} onLayout={(event) => syncEmbeddedViewport(event.nativeEvent.layout)}>
                    {!html ? (
                        <View style={styles.centered}>
                            <ActivityIndicator size="large" color={APP_DARK_COLOR} />
                        </View>
                    ) : loadError ? (
                        <View style={styles.centered}>
                            <Text style={styles.errorTitle}>GoodLang could not open</Text>
                            <Text style={styles.errorText}>{loadError}</Text>
                            <TouchableOpacity accessibilityRole="button" style={styles.retryButton} onPress={() => reloadEmbeddedApp()}>
                                <Text style={styles.retryText}>Try again</Text>
                            </TouchableOpacity>
                        </View>
                    ) : (
                        <WebView
                            key={embeddedPage.key}
                            ref={webViewRef}
                            style={styles.webView}
                            source={{html, baseUrl: `${GOODLANG_ORIGIN}/`}}
                            originWhitelist={["*"]}
                            javaScriptEnabled
                            domStorageEnabled
                            sharedCookiesEnabled
                            thirdPartyCookiesEnabled
                            cacheEnabled
                            cacheMode="LOAD_DEFAULT"
                            allowsInlineMediaPlayback
                            setSupportMultipleWindows={false}
                            automaticallyAdjustContentInsets={false}
                            contentInsetAdjustmentBehavior="never"
                            bounces={false}
                            scrollEnabled={!practiceScreen}
                            keyboardDisplayRequiresUserAction
                            hideKeyboardAccessoryView
                            applicationNameForUserAgent="GoodLang/1.0.0"
                            onLoadEnd={() => {
                                setEmbeddedKeyboardState(keyboardOpenRef.current);
                                syncEmbeddedViewport();
                            }}
                            onMessage={handleWebMessage}
                            onShouldStartLoadWithRequest={handleNavigationRequest}
                            onNavigationStateChange={(state) => {
                                currentPathRef.current = getEmbeddedPath(state.url, currentPathRef.current);
                                setCanGoBack(state.canGoBack);
                            }}
                            onError={(event) => setLoadError(event.nativeEvent.description || "Please check your connection and try again.")}
                            onHttpError={(event) => setLoadError(`Server error ${event.nativeEvent.statusCode}. Please try again.`)}
                            onContentProcessDidTerminate={() => reloadEmbeddedApp()}
                        />
                    )}
                </View>
            </View>
        </KeyboardAvoidingView>
    );
}

export default function App() {
    return (
        <SafeAreaProvider style={styles.root}>
            <GoodLangApp />
        </SafeAreaProvider>
    );
}

const styles = StyleSheet.create({
    root: {
        flex: 1,
        backgroundColor: APP_BACKGROUND_COLOR,
    },
    webView: {
        flex: 1,
        backgroundColor: APP_BACKGROUND_COLOR,
    },
    centered: {
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        padding: 32,
        backgroundColor: APP_BACKGROUND_COLOR,
    },
    errorTitle: {
        color: APP_TEXT_COLOR,
        fontSize: 21,
        fontWeight: "700",
        marginBottom: 8,
        textAlign: "center",
    },
    errorText: {
        color: APP_MUTED_TEXT_COLOR,
        fontSize: 15,
        lineHeight: 21,
        marginBottom: 22,
        textAlign: "center",
    },
    retryButton: {
        minWidth: 140,
        borderRadius: 14,
        paddingHorizontal: 22,
        paddingVertical: 13,
        backgroundColor: APP_DARK_COLOR,
    },
    retryText: {
        color: "#ffffff",
        fontSize: 16,
        fontWeight: "700",
        textAlign: "center",
    },
});
