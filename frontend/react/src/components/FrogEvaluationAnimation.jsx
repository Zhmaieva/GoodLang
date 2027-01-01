import React, {useEffect, useMemo, useRef, useState} from 'react';
import {AccessibilityInfo, Animated, AppState, Easing, Image, StyleSheet, View} from 'react-native';
import atlas from '../../assets/animations/frog-atlas.json';
import sprite from '../../assets/animations/frog-atlas.png';
import {frogSpriteTimeline} from '../services/frogSprite.mjs';
import {Body} from './ui';
import {colors as c} from '../theme';
const timeline = frogSpriteTimeline(atlas);
let preload;
export function preloadFrogAnimation() {
    if (!preload) {
        const source = Image.resolveAssetSource(sprite);
        preload = source?.uri ? Image.prefetch(source.uri).catch(() => {preload = null; return false;}) : Promise.resolve(false);
    }
    return preload;
}

export default function FrogEvaluationAnimation() {
    const progress = useRef(new Animated.Value(0)).current;
    // The timeline itself holds each cell. Do not round progress with native
    // modulo: iOS uses float precision there and double precision in subtraction,
    // making the result wobble either side of an integer between display ticks.
    const dotProgress = useRef(new Animated.Value(0)).current;
    const captionProgress = useRef(new Animated.Value(0)).current;
    const [{width, height}, setViewport] = useState({width: 0, height: 0});
    const [imageReady, setImageReady] = useState(false);
    const [reducedMotion, setReducedMotion] = useState(true);
    const [foreground, setForeground] = useState(AppState.currentState === 'active');
    useEffect(() => {
        let mounted = true;
        AccessibilityInfo.isReduceMotionEnabled().then(value => {if (mounted) setReducedMotion(value);});
        const motion = AccessibilityInfo.addEventListener('reduceMotionChanged', setReducedMotion);
        const appState = AppState.addEventListener('change', state => setForeground(state === 'active'));
        return () => {mounted = false; motion.remove(); appState.remove();};
    }, []);
    useEffect(() => {
        progress.setValue(0);
        if (!imageReady || reducedMotion || !foreground) return;
        const animation = Animated.loop(Animated.timing(progress, {
            toValue: atlas.frames.length, duration: timeline.duration,
            easing: Easing.linear, useNativeDriver: true, isInteraction: false,
        }));
        animation.start();
        return () => animation.stop();
    }, [progress, imageReady, reducedMotion, foreground]);
    useEffect(() => {
        dotProgress.setValue(0);
        if (reducedMotion || !foreground) return;
        const animation = Animated.loop(Animated.timing(dotProgress, {
            toValue: 3, duration: 1500, easing: Easing.linear, useNativeDriver: true, isInteraction: false,
        }));
        animation.start();
        return () => animation.stop();
    }, [dotProgress, reducedMotion, foreground]);
    useEffect(() => {
        captionProgress.setValue(0);
        if (reducedMotion || !foreground) return;
        const animation = Animated.loop(Animated.timing(captionProgress, {
            toValue: 1, duration: 8000, easing: Easing.linear, useNativeDriver: true, isInteraction: false,
        }));
        animation.start();
        return () => animation.stop();
    }, [captionProgress, reducedMotion, foreground]);
    const captionOpacities = useMemo(() => [
        [1, 1, 0, 0, 1], [0, 0, 1, 1, 0],
    ].map(outputRange => captionProgress.interpolate({inputRange: [0, .4375, .5, .9375, 1], outputRange})), [captionProgress]);
    const dotOpacities = useMemo(() => [
        [1, 0.35, 0.35, 1], [0.35, 1, 0.35, 0.35], [0.35, 0.35, 1, 0.35],
    ].map(outputRange => dotProgress.interpolate({inputRange: [0, 1, 2, 3], outputRange})), [dotProgress]);
    const scale = Math.min(width / atlas.frameWidth, height / atlas.frameHeight);
    const transform = useMemo(() => [
        {translateX: progress.interpolate({inputRange: timeline.inputRange, outputRange: timeline.x.map(x => x * scale), extrapolate: 'clamp'})},
        {translateY: progress.interpolate({inputRange: timeline.inputRange, outputRange: timeline.y.map(y => y * scale), extrapolate: 'clamp'})},
    ], [progress, scale]);
    return <View testID="frog-evaluation-animation" accessible accessibilityLabel="Checking your answer. Adapting practice to your mistakes."
        accessibilityLiveRegion="polite" accessibilityState={{busy: true}} style={styles.overlay}
        onStartShouldSetResponder={() => true}>
        <View testID="frog-viewport" style={styles.viewport} onLayout={({nativeEvent}) => setViewport(nativeEvent.layout)}>
            {!imageReady && <Image testID="frog-loading-fallback" source={require('../../assets/froggo.png')} accessible={false}
                resizeMode="contain" fadeDuration={0} style={styles.fallback} />}
            {scale > 0 && <View testID="frog-artwork" style={{position: 'absolute', overflow: 'hidden', transform: [{scale: 1.045}],
                width: atlas.frameWidth * scale, height: atlas.frameHeight * scale,
                left: (width - atlas.frameWidth * scale) / 2, top: (height - atlas.frameHeight * scale) / 2}}>
                <Animated.Image testID="frog-sprite" source={sprite} accessible={false} fadeDuration={0} resizeMode="stretch" resizeMethod="scale"
                    onLoad={() => setImageReady(true)}
                    style={{position: 'absolute', width: atlas.width * scale, height: atlas.height * scale, transform}} />
            </View>}
            <View style={styles.caption}>
                <View style={styles.badge}>
                    <View style={styles.dots} accessible={false}>
                        {dotOpacities.map((opacity, index) => <Animated.View key={index} testID={`evaluation-dot-${index}`}
                            style={[styles.dot, {opacity: reducedMotion || !foreground ? [1, 0.65, 0.35][index] : opacity}]} />)}
                    </View>
                    <View style={styles.messages}>
                        <Animated.View testID="evaluation-message-checking" style={[styles.messageOverlay, {opacity: reducedMotion || !foreground ? 1 : captionOpacities[0]}]}>
                            <Body ui weight="semibold" style={styles.title}>Checking your answer…</Body>
                        </Animated.View>
                        <Animated.View testID="evaluation-message-adapting" style={{opacity: reducedMotion || !foreground ? 0 : captionOpacities[1]}}>
                            <Body ui weight="semibold" style={styles.title}>Adapting practice to your mistakes…</Body>
                        </Animated.View>
                    </View>
                </View>
            </View>
        </View>
    </View>;
}
const styles = StyleSheet.create({
    overlay: {position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 10,
        justifyContent: 'center', alignItems: 'center', paddingVertical: 16,
        backgroundColor: 'rgba(247, 247, 245, 0.88)', overflow: 'visible'},
    caption: {position: 'absolute', top: '102.25%', left: 0, right: 0, alignItems: 'center', paddingHorizontal: 20, marginTop: 8},
    badge: {flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, maxWidth: '100%',
        minHeight: 48, paddingVertical: 12, paddingHorizontal: 20, borderRadius: 999, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface},
    dots: {flexDirection: 'row', gap: 4, flexShrink: 0},
    dot: {width: 6, height: 6, borderRadius: 3, backgroundColor: '#89a67b'},
    title: {fontSize: 15, lineHeight: 22, textAlign: 'center', flexShrink: 1},
    messages: {position: 'relative', flexShrink: 1},
    messageOverlay: {position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, justifyContent: 'center'},
    // Align the cached logo with the idle frog in the first atlas cell.
    fallback: {position: 'absolute', left: '45.9%', top: '5.7%', width: '52.3%', aspectRatio: 1},
    viewport: {width: '100%', aspectRatio: atlas.frameWidth / atlas.frameHeight, flexShrink: 1, minHeight: 0},
});
