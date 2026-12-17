import {performance} from "node:perf_hooks";

// Only operational metadata is logged: never source text, learner answers or account IDs.
export function createAssessmentTiming({now = () => performance.now(),
    report = (value) => console.info("[practice timing]", JSON.stringify(value))} = {}) {
    const started = now();
    const durations = {};
    const details = {};
    let finished = false;
    return {
        async measure(stage, task) {
            const start = now();
            try {return await task();}
            finally {durations[stage] = (durations[stage] || 0) + now() - start;}
        },
        details(value) {
            for (const key of ["path", "model", "effort", "reasoningTokens", "outputTokens"]) {
                if (value[key] !== undefined) details[key] = value[key];
            }
        },
        finish(res) {
            if (finished) return;
            finished = true;
            const ms = Object.fromEntries(Object.entries({...durations, total: now() - started})
                .map(([key, value]) => [key, Math.round(value)]));
            if (!res.headersSent) res.setHeader?.("Server-Timing", Object.entries(ms)
                .map(([key, value]) => `${key};dur=${value}`).join(", "));
            try {report({...details, ms});} catch { /* Diagnostics cannot block feedback. */ }
        },
    };
}

export const measureAssessmentStage = (timing, stage, task) => timing ? timing.measure(stage, task) : task();
