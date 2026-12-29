import React, {useEffect, useRef, useState} from 'react';
import {Animated, StyleSheet} from 'react-native';
import AppLoading from './AppLoading';

// One deadline covers the native splash and the JS loading screen.
const launchStartedAt = Date.now();
const MINIMUM_LAUNCH_MS = 700;
const FADE_MS = 180;

export default function LaunchSplash({ready, onCovered, startedAt = launchStartedAt}) {
    const [imageReady, setImageReady] = useState(false);
    const [layoutReady, setLayoutReady] = useState(false);
    const [visible, setVisible] = useState(true);
    const [showIndicator, setShowIndicator] = useState(false);
    const opacity = useRef(new Animated.Value(1)).current;
    const covered = imageReady && layoutReady;
    const minimumRemaining = () => Math.max(0, MINIMUM_LAUNCH_MS - (Date.now() - startedAt));

    useEffect(() => {
        const timer = setTimeout(() => setShowIndicator(true), minimumRemaining());
        return () => clearTimeout(timer);
    }, [startedAt]);
    useEffect(() => {
        if (covered) onCovered();
    }, [covered, onCovered]);
    useEffect(() => {
        if (!ready || !covered || !visible) return;
        let cancelled = false;
        let animation;
        const timer = setTimeout(() => {
            animation = Animated.timing(opacity, {toValue: 0, duration: FADE_MS, useNativeDriver: true});
            animation.start(({finished}) => {if (finished && !cancelled) setVisible(false);});
        }, minimumRemaining());
        return () => {cancelled = true; clearTimeout(timer); animation?.stop();};
    }, [ready, covered, visible, opacity, startedAt]);

    return visible ? <Animated.View testID="launch-splash" accessibilityViewIsModal
        style={[StyleSheet.absoluteFill, {opacity}]}>
        <AppLoading onLayout={() => setLayoutReady(true)} onImageLoad={() => setImageReady(true)} showIndicator={showIndicator && !ready} />
    </Animated.View> : null;
}
