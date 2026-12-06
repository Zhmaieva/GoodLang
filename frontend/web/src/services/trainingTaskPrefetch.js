import {clearCachedTrainingTask, prefetchTrainingTask} from "./trainingTaskCache.js";

// Keep one upcoming task separate from the task currently being answered.
export function createTrainingTaskPrefetch() {
    let slot = null;

    function clear() {
        if (slot) clearCachedTrainingTask(slot.key);
        slot = null;
    }

    // Navigation releases this component's claim while keeping paid generation available on return.
    function suspend() {
        slot = null;
    }

    function start({cacheKey, afterId, difficulty, load}) {
        if (!cacheKey || !afterId || typeof load !== "function") return Promise.resolve(null);
        const key = `${cacheKey}|next-after:${encodeURIComponent(afterId)}`;
        if (slot?.key === key) return slot.promise;
        clear();
        slot = {key, cacheKey, difficulty};
        slot.promise = prefetchTrainingTask(key, load).catch(() => null);
        return slot.promise;
    }

    async function consume(cacheKey) {
        const next = slot;
        if (!next) return null;
        if (next.cacheKey !== cacheKey) {
            clear();
            return null;
        }
        try {
            const task = await next.promise;
            // Commit the prepared exercise; new learning priorities affect the following one.
            return slot === next && task?.allowed !== false ? task : null;
        } finally {
            if (slot === next) clear();
        }
    }

    return {start, consume, clear, suspend,
        plannedDifficulty: (cacheKey) => slot?.cacheKey === cacheKey ? slot.difficulty : null};
}
