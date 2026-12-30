import {useEffect, useRef} from 'react';
import {frogAnimation, frogFrameAt, frogFrames} from '../../../../resources/animations/frog-eating/frames.js';
import './frog-evaluation.css';

export default function FrogEvaluationAnimation({active}) {
    const imageRef = useRef(null);
    const dotsRef = useRef(null);
    const messagesRef = useRef(null);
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
            dotsRef.current?.setAttribute('data-paused', document.hidden ? 'true' : 'false');
            messagesRef.current?.setAttribute('data-paused', document.hidden ? 'true' : 'false');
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
    return <div className="gl-frog-evaluation" role="status" aria-label="Checking your answer. Adapting practice to your mistakes.">
        <div className="gl-frog-evaluation-visual" style={{aspectRatio: `${frogAnimation.width} / ${frogAnimation.height}`}}>
            <svg className="gl-frog-evaluation-viewport" aria-hidden="true" focusable="false"
                viewBox={`0 0 ${frogAnimation.width} ${frogAnimation.height}`}>
                <image ref={imageRef} href={frogFrames[0]} width={frogAnimation.sourceWidth} height={frogAnimation.sourceHeight}
                    transform={`translate(${frogAnimation.imageLeft + (frogAnimation.sourceWidth - frogAnimation.sourceHeight) / 2} ${frogAnimation.imageTop + (frogAnimation.sourceWidth + frogAnimation.sourceHeight) / 2}) rotate(-90)`} />
            </svg>
            <div className="gl-frog-evaluation-caption">
                <div className="gl-frog-evaluation-badge" aria-hidden="true">
                    <span ref={dotsRef} className="gl-frog-evaluation-dots" aria-hidden="true"><i /><i /><i /></span>
                    <span ref={messagesRef} className="gl-frog-evaluation-messages">
                        <strong>Checking your answer…</strong>
                        <strong>Adapting practice to your mistakes…</strong>
                    </span>
                </div>
            </div>
        </div>
    </div>;
}
