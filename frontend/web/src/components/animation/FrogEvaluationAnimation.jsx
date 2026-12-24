import {useEffect, useRef} from 'react';
import {frogAnimation, frogFrameAt, frogFrames} from '../../../../resources/animations/frog-eating/frames.js';

export default function FrogEvaluationAnimation({active}) {
    const imageRef = useRef(null);
    useEffect(() => {
        // Warm the browser cache before the learner submits their answer.
        for (const source of frogFrames) {
            const image = new Image();
            image.decoding = 'async';
            image.src = source;
        }
    }, []);
    useEffect(() => {
        if (!active) return;
        const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
        let request, currentFrame = 0;
        let startedAt = performance.now();
        const tick = () => {
            const frame = frogFrameAt(performance.now() - startedAt);
            if (frame !== currentFrame && imageRef.current) {
                imageRef.current.src = frogFrames[frame];
                currentFrame = frame;
            }
            request = requestAnimationFrame(tick);
        };
        const update = () => {
            cancelAnimationFrame(request);
            currentFrame = 0;
            if (imageRef.current) imageRef.current.src = frogFrames[0];
            if (!motion.matches && !document.hidden) {
                startedAt = performance.now();
                request = requestAnimationFrame(tick);
            }
        };
        motion.addEventListener('change', update);
        document.addEventListener('visibilitychange', update);
        update();
        return () => {
            cancelAnimationFrame(request);
            motion.removeEventListener('change', update);
            document.removeEventListener('visibilitychange', update);
        };
    }, [active]);
    if (!active) return null;
    return <div className="gl-frog-evaluation" role="status" aria-label="Checking your translation"
        style={{position: 'relative', width: '100%', aspectRatio: `${frogAnimation.width} / ${frogAnimation.height}`,
            overflow: 'hidden', flexShrink: 0, pointerEvents: 'none'}}>
        <img ref={imageRef} src={frogFrames[0]} alt="" aria-hidden="true" draggable={false}
            style={{position: 'absolute', display: 'block', maxWidth: 'none',
                width: `${frogAnimation.sourceWidth / frogAnimation.width * 100}%`, height: 'auto',
                left: `${frogAnimation.imageLeft / frogAnimation.width * 100}%`,
                top: `${frogAnimation.imageTop / frogAnimation.height * 100}%`, transform: 'rotate(-90deg)'}} />
    </div>;
}
