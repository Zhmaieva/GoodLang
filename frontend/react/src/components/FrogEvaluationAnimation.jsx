import React, {useEffect, useState} from 'react';
import {AccessibilityInfo, AppState, Image, StyleSheet, View} from 'react-native';
import {frogAnimation, frogFrameAt, frogFrames} from '../../../resources/animations/frog-eating/frames';

export default function FrogEvaluationAnimation() {
    const [frame, setFrame] = useState(0), [{width, height}, setViewport] = useState({width: 0, height: 0});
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
        if (reducedMotion || !foreground) return;
        let request, currentFrame = 0;
        const startedAt = performance.now();
        const tick = () => {
            const nextFrame = frogFrameAt(performance.now() - startedAt);
            if (nextFrame !== currentFrame) {setFrame(nextFrame); currentFrame = nextFrame;}
            request = requestAnimationFrame(tick);
        };
        request = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(request);
    }, [reducedMotion, foreground]);
    const scale = Math.min(width / frogAnimation.width, height / frogAnimation.height);
    return <View testID="frog-evaluation-animation" accessible accessibilityLabel="Checking your translation"
        accessibilityLiveRegion="polite" accessibilityState={{busy: true}} style={styles.overlay}
        onStartShouldSetResponder={() => true}>
        <View style={styles.viewport} onLayout={({nativeEvent}) => setViewport(nativeEvent.layout)}>
            {scale > 0 && <Image source={frogFrames[reducedMotion ? 0 : frame]} accessible={false} fadeDuration={0} resizeMethod="resize"
                style={{position: 'absolute', width: frogAnimation.sourceWidth * scale, height: frogAnimation.sourceHeight * scale,
                    left: frogAnimation.imageLeft * scale + (width - frogAnimation.width * scale) / 2,
                    top: frogAnimation.imageTop * scale + (height - frogAnimation.height * scale) / 2, transform: [{rotate: '-90deg'}]}} />}
        </View>
    </View>;
}
const styles = StyleSheet.create({
    overlay: {position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 10,
        justifyContent: 'center', alignItems: 'center', paddingVertical: 16,
        backgroundColor: 'rgba(247, 247, 245, 0.88)', borderRadius: 18, overflow: 'hidden'},
    viewport: {width: '100%', aspectRatio: frogAnimation.width / frogAnimation.height, overflow: 'hidden', flexShrink: 1, minHeight: 0},
});
