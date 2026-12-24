export const MINIMUM_EVALUATION_DURATION_MS = 1000;

export async function withMinimumEvaluationDuration(operation) {
    const minimumDuration = new Promise(resolve => setTimeout(resolve, MINIMUM_EVALUATION_DURATION_MS));
    try {
        return await operation();
    } finally {
        await minimumDuration;
    }
}
