// Display the same inferred CEFR level on every platform; accuracy alone cannot promote it.
export const GRAMMAR_LEVEL_LABELS = Object.freeze({
    A1: 'Beginner', A2: 'Beginner', B1: 'Intermediate', B2: 'Intermediate', C1: 'Advanced', C2: 'Advanced',
});
export function grammarLevelSummary(inferred = {}, overall = {}) {
    const value = String(inferred?.level || '').toUpperCase();
    const cefrLevel = Object.hasOwn(GRAMMAR_LEVEL_LABELS, value) ? value : null;
    const attemptsLeft = Math.max(0, Math.ceil(Number(overall?.attemptsLeft) || 0));
    const isAssessing = attemptsLeft > 0 || !cefrLevel;
    return {cefrLevel, label: isAssessing ? 'Still assessing' : GRAMMAR_LEVEL_LABELS[cefrLevel], attemptsLeft, isAssessing};
}
