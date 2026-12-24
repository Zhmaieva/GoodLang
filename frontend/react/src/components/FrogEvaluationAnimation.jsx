import React, {useEffect, useState} from 'react';
import {AccessibilityInfo, AppState, Image, StyleSheet, View} from 'react-native';
import {frogAnimation, frogFrameAt, frogFrames} from '../../../resources/animations/frog-eating/frames';

export default function FrogEvaluationAnimation() {
    const [frame, setFrame] = useState(0), [width, setWidth] = useState(0);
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
    const scale = width / frogAnimation.width;
    return <View testID="frog-evaluation-animation" accessible accessibilityLabel="Checking your translation"
        accessibilityLiveRegion="polite" style={styles.viewport}
        onLayout={({nativeEvent}) => setWidth(nativeEvent.layout.width)}>
        {width > 0 && <Image source={frogFrames[reducedMotion ? 0 : frame]} accessible={false} fadeDuration={0} resizeMethod="resize"
            style={{position: 'absolute', width: frogAnimation.sourceWidth * scale, height: frogAnimation.sourceHeight * scale,
                left: frogAnimation.imageLeft * scale, top: frogAnimation.imageTop * scale, transform: [{rotate: '-90deg'}]}} />}
    </View>;
}
const styles = StyleSheet.create({viewport: {width: '100%', aspectRatio: frogAnimation.width / frogAnimation.height,
    overflow: 'hidden', flexShrink: 0}});
