import {useEffect, useRef} from 'react';
import {frogAnimation, frogFrameAt, frogFrames} from '../../../../resources/animations/frog-eating/frames.js';
import './frog-evaluation.css';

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
                imageRef.current.setAttribute('href', frogFrames[frame]);
                currentFrame = frame;
            }
            request = requestAnimationFrame(tick);
        };
        const update = () => {
            cancelAnimationFrame(request);
            currentFrame = 0;
            if (imageRef.current) imageRef.current.setAttribute('href', frogFrames[0]);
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
    return <div className="gl-frog-evaluation" role="status" aria-label="Checking your translation">
        <svg className="gl-frog-evaluation-viewport" aria-hidden="true" focusable="false"
            viewBox={`0 0 ${frogAnimation.width} ${frogAnimation.height}`}>
            <image ref={imageRef} href={frogFrames[0]} width={frogAnimation.sourceWidth} height={frogAnimation.sourceHeight}
                transform={`translate(${frogAnimation.imageLeft + (frogAnimation.sourceWidth - frogAnimation.sourceHeight) / 2} ${frogAnimation.imageTop + (frogAnimation.sourceWidth + frogAnimation.sourceHeight) / 2}) rotate(-90)`} />
        </svg>
    </div>;
}
