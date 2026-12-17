import {getAnswers, inferUserLevel} from "./dataService.js";
import {getGrammarMasteries} from "./grammarService.js";
import {LEVEL_RULES} from "../utils/rules.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const PENALTY_FACTOR = 1.5; // can tweak to 1.3 / 2.0 later

export const LEVEL_MAP_TO = {
    A1: { label: "beginner", percent: 33 },
    A2: { label: "intermediate", percent: 66 },
    B1: { label: "intermediate", percent: 66 },
    B2: { label: "advanced", percent: 100 },
    C1: { label: "advanced", percent: 100 },
};

function computeRuleLearningDurations() {
    const masteries = getGrammarMasteries(getAnswers());
    const durations = [];
    for (const [rule, mastery] of Object.entries(masteries)) {
        const attempts = mastery.history.filter((attempt) => attempt.outcome === "incorrect"
            || (!attempt.assisted && attempt.outcome === "correct"));
        if (!attempts.length) continue;
        const learned = mastery.status === "learned";
        const end = learned ? mastery.learnedAt : Date.now();
        const cycle = attempts.filter((attempt) => attempt.at <= end);
        const first = [...cycle].reverse().find((attempt) => attempt.outcome === "incorrect") ?? cycle[0];
        if (!first) continue;
        const days = Math.max(0, (end - first.at) / DAY_MS);
        durations.push({rule, days: learned ? days : days * PENALTY_FACTOR, learnedAt: end});
    }
    return durations;
}


// 2) Знаходимо медіанний час до "learned" для правил,
//    спочатку дивимося лише на ті, що стали learned за останні N днів,
//    якщо таких немає — беремо весь час.
function medianLearningTimeDays(lastNDays = 30) {
    const durations = computeRuleLearningDurations();
    if (!durations.length) return null;

    const now = Date.now();
    const from = now - lastNDays * DAY_MS;

    let sample = durations.filter(d => d.learnedAt >= from);

    // Якщо за останні N днів немає нових "learned" → використовуємо all-time
    if (!sample.length) {
        sample = durations;
    }

    const values = sample
        .map(d => d.days)
        .filter(n => Number.isFinite(n) && n > 0)
        .sort((a, b) => a - b);

    if (!values.length) return null;

    const mid = Math.floor(values.length / 2);
    if (values.length % 2 === 1) {
        return values[mid];
    } else {
        return (values[mid - 1] + values[mid]) / 2;
    }
}

export function getLearningState() {
    const answers = getAnswers();
    if (!answers.length)
        return {
            medianDays: null,
            nextLevels: null,
            answers: null,
        }

    // 1) Швидкість навчання: медіанний час до "learned" для одного правила
    const medianDays = medianLearningTimeDays(30); // спочатку 30 днів, потім all-time
    if (medianDays == null || !Number.isFinite(medianDays) || medianDays <= 0) {
        // Немає адекватних даних — формально "немає прогресу"
        return {
            medianDays: null,
            nextLevels: null,
            answers: null,
        }
    }

    // 2) Поточний рівень та порядок рівнів
    const levelInfo = inferUserLevel();

    const currentStepLevel = levelInfo?.level || "A1";

    const stepLevelsOrder = Object.keys(LEVEL_RULES || {}); // наприклад ["beginner","intermediate","advanced"]
    if (!stepLevelsOrder.length)
        return {
            medianDays: null,
            nextLevels: null,
            answers: null,
        }

    const nextLevels = [];

    if (currentStepLevel === 'A1') {
        nextLevels.push('A2');
        nextLevels.push('B1');
    } else if (currentStepLevel !== 'B2') {
        nextLevels.push('B2');
    }

    return {
        medianDays: medianDays,
        nextLevels: nextLevels,
        answers: answers,
    }
}

export function rawEstimate() {
    const { answers, medianDays, nextLevels } = getLearningState();

    // Якщо наступного рівня немає — вважай, що ми вже на максимумі
    if ((nextLevels?.length ?? 0) === 0) {
        return { nextLevels: null, days: null };
    }

    let rulesInNextLevel = []
    nextLevels?.forEach(n => {
        rulesInNextLevel = rulesInNextLevel.concat(LEVEL_RULES[n] || [])
    })
    if (!rulesInNextLevel.length) {
        return { nextLevels: null, days: null };
    }

    // 3) Use the same grammar states as analytics and the exercise queue.
    const masteries = getGrammarMasteries(answers);
    const learnedNow = rulesInNextLevel.filter((rule) => masteries[rule]?.status === "learned").length;

    const totalRules = rulesInNextLevel.length;

    // 🎯 Цільова частка вивчених правил на наступному рівні.
    // Це пов'язано з тим, як inferUserLevel використовує learnedShare у score.
    const TARGET_LEARNED_SHARE_FOR_NEXT_LEVEL = 0.6; // 60% правил рівня у статусі "learned"
    const targetLearned = Math.min(
        totalRules,
        Math.ceil(totalRules * TARGET_LEARNED_SHARE_FOR_NEXT_LEVEL)
    );

    const remainingRules = Math.max(0, targetLearned - learnedNow);

    // Уже досягли цілі за кількістю "learned" правил
    if (remainingRules <= 0) {
        return { nextLevels, days: 0 };
    }

    // 4) Прогноз: скільки днів потрібно, якщо кожне нове правило "долернюється"
    // за медіанний час (days/rule)
    const daysNeeded = remainingRules * medianDays;

    // Округляємо вгору — бо "ще трохи" це все одно плюс день :)
    return {nextLevels, days: Math.ceil(daysNeeded) };
}

function pluralDays(n) {
    const i = Math.floor(n);
    const mod10 = i % 10;
    const mod100 = i % 100;

    if (i === 1) return "day";
    return "days";
}

function pluralWeeks(n) {
    const i = Math.floor(n);
    if (i === 1) return "week";
    return "weeks";
}

export function estimateTimeToNextLevelText() {
    const {days, nextLevels} = rawEstimate();
    const nextLevel = nextLevels?.length > 0 ? nextLevels[0] : 'B2';

    // 2) Поточний рівень та порядок рівнів
    const levelInfo = inferUserLevel();

    const totalAttempts = levelInfo.levels.reduce((acc, level) => acc + level.attempts, 0);

    if (totalAttempts < 40) {
        return  { levelNameTo: LEVEL_MAP_TO[nextLevel]?.label, text: "Level assessment — continue practicing" };
    }

    if (levelInfo.level === 'B2')
        return { text: null };

    if (days === null) return { text: "Not enough data to estimate." };
    if (days === Infinity) return { text: "No progress yet to level up." };
    const d = Number(days);

    let text;

    if (d < 0.1) {
        text = "less than a day";
    } else if (d < 1) {
        const fraction = d - Math.floor(d);
        const fmt = fraction < 0.1 ? d.toFixed(0) : d.toFixed(1);
        text = `${fmt} ${pluralDays(fmt)}`;
    } else if (d < 7) {
        const fraction = d - Math.floor(d);
        const fmt = fraction < 0.1 ? d.toFixed(0) : d.toFixed(1);
        text = `${fmt} ${pluralDays(fmt)}`;
    } else if (d === 7) {
        text = "1 week";
    } else if (d % 7 === 0) {
        text = `${d / 7} weeks`;
    }
    else if (d < 60) {
        const fraction = d - Math.floor(d);
        const fmt = fraction < 0.1 ? d.toFixed(0) : d.toFixed(1);
        text = `${fmt} ${pluralDays(fmt)}`;
    } else {
        const weeks = Math.ceil(d / 7);
        text = `${weeks} ${pluralWeeks(weeks)}`;
    }

    return  {
        levelNameTo: LEVEL_MAP_TO[nextLevel].label,
        text: `To ${LEVEL_MAP_TO[nextLevel]?.label} level: ${text}.`
    };
}

