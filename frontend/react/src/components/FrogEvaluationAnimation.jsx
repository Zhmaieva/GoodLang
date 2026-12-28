import React, {useEffect, useMemo, useRef, useState} from 'react';
import {AccessibilityInfo, Animated, AppState, Easing, StyleSheet, View} from 'react-native';
import atlas from '../../assets/animations/frog-atlas.json';
import sprite from '../../assets/animations/frog-atlas.png';
import {frogSpriteTimeline} from '../services/frogSprite.mjs';
const timeline = frogSpriteTimeline(atlas);

export default function FrogEvaluationAnimation() {
    const progress = useRef(new Animated.Value(0)).current;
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
    const scale = Math.min(width / atlas.frameWidth, height / atlas.frameHeight);
    const transform = useMemo(() => [
        {translateX: progress.interpolate({inputRange: timeline.inputRange, outputRange: timeline.x.map(x => x * scale)})},
        {translateY: progress.interpolate({inputRange: timeline.inputRange, outputRange: timeline.y.map(y => y * scale)})},
    ], [progress, scale]);
    return <View testID="frog-evaluation-animation" accessible accessibilityLabel="Checking your translation"
        accessibilityLiveRegion="polite" accessibilityState={{busy: true}} style={styles.overlay}
        onStartShouldSetResponder={() => true}>
        <View testID="frog-viewport" style={styles.viewport} onLayout={({nativeEvent}) => setViewport(nativeEvent.layout)}>
            {scale > 0 && <View style={{position: 'absolute', overflow: 'hidden',
                width: atlas.frameWidth * scale, height: atlas.frameHeight * scale,
                left: (width - atlas.frameWidth * scale) / 2, top: (height - atlas.frameHeight * scale) / 2}}>
                <Animated.Image testID="frog-sprite" source={sprite} accessible={false} fadeDuration={0} resizeMode="stretch" resizeMethod="scale"
                    onLoad={() => setImageReady(true)}
                    style={{position: 'absolute', width: atlas.width * scale, height: atlas.height * scale, transform}} />
            </View>}
        </View>
    </View>;
}
const styles = StyleSheet.create({
    overlay: {position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 10,
        justifyContent: 'center', alignItems: 'center', paddingVertical: 16,
        backgroundColor: 'rgba(247, 247, 245, 0.88)', overflow: 'hidden'},
    viewport: {width: '100%', aspectRatio: atlas.frameWidth / atlas.frameHeight, overflow: 'hidden', flexShrink: 1, minHeight: 0},
});
