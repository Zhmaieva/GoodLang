// Tracked work for a long-running backend. Jobs never reject into a request.
// Keys preserve write order; retries are opt-in for idempotent operations only.
export function createBackgroundTasks({report = (label, error) => console.error(`${label}:`, error.message),
    retryDelay = attempt => Math.min(1000, 100 * 2 ** attempt)} = {}) {
    const pending = new Set();
    const tails = new Map();
    function run(label, task, {key, retries = 0} = {}) {
        const previous = key && tails.get(key);
        const job = (async () => {
            if (previous) await previous;
            await new Promise(resolve => setImmediate(resolve));
            for (let attempt = 0; ; attempt++) {
                try {return {ok: true, value: await task()};}
                catch (error) {
                    if (attempt < retries) {
                        await new Promise(resolve => setTimeout(resolve, retryDelay(attempt)));
                        continue;
                    }
                    try {report(label, error);} catch { /* Reporting cannot reject a completed request. */ }
                    return {ok: false};
                }
            }
        })();
        pending.add(job);
        if (key) tails.set(key, job);
        void job.then(() => {
            pending.delete(job);
            if (key && tails.get(key) === job) tails.delete(key);
        });
        return job;
    }
    async function drain() {
        // Jobs may enqueue additional cache writes while they finish.
        while (pending.size) await Promise.all([...pending]);
    }
    return {run, drain, get size() {return pending.size;}};
}
export const backgroundTasks = createBackgroundTasks();
