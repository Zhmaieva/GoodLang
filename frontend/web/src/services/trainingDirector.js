import {LEVEL_RULES} from "../utils/rules.js";
import {getOverallAccuracy, inferUserLevel} from "./dataService"; // adjust path
import {getLearningState, LEVEL_MAP_TO} from "./insightsService.js";
import {logInfo} from "./logger.js";
import {marathonService, readAccountInfoFromLS} from "./marathonService.js";
import {getCalibrationSettings} from "./translationPractice.js";

const CEFR_ORDER = Object.keys(LEVEL_RULES);

const LS_LEVEL_KEY = "training_level"; // pick any key name you like

export function getSavedTrainingLevel() {
    const v = String(localStorage.getItem(LS_LEVEL_KEY) || "").trim();
    const allowed = new Set(["managed", "beginner", "intermediate", "advanced"]);
    return allowed.has(v) ? v : null;
}

export function saveTrainingLevel(level) {
    localStorage.setItem(LS_LEVEL_KEY, String(level));
}

const LS_TASK_MODE_KEY = "task_mode"; // "translations" | "gaps" | "combined"

export async function getSavedTaskMode() {
    if (await marathonService.isMarathonView(true))
        return "translations";

    const v = String(localStorage.getItem(LS_TASK_MODE_KEY) || "").trim();
    const allowed = new Set(["translations", "gaps", "combined"]);
    return allowed.has(v) ? v : null;
}

export function getSavedTaskModeSync() {
    if (marathonService.isMarathonViewSync())
        return "translations";

    const v = String(localStorage.getItem(LS_TASK_MODE_KEY) || "").trim();
    const allowed = new Set(["translations", "gaps", "combined"]);
    return allowed.has(v) ? v : null;
}

export function saveTaskMode(mode) {
    localStorage.setItem(LS_TASK_MODE_KEY, String(mode));
}


/**
 * Main function to get user's training level
 */
export function getProgress() {
    const leveStats = inferUserLevel();

    const { answers, medianDays, nextLevels } = getLearningState();

    const next = (nextLevels?.length ?? 0) > 0 ? nextLevels : ['B2'];

    const currentLevelStat = leveStats?.levels.find(x => x.level === leveStats.level)
    const recommendedLevel = (currentLevelStat?.eligible ?? false) ? next : [leveStats.level];

    let combinedAccuracy = 0;
    recommendedLevel.forEach(n => {
        const level = leveStats.levels.find(l => l.level === n)
        combinedAccuracy += level?.attempts > 0 ? (level?.accuracy ?? 0) : 0;
    })
    combinedAccuracy = combinedAccuracy / recommendedLevel.length;


    return {
        levelNameTo: LEVEL_MAP_TO[recommendedLevel[0].toUpperCase()].label,
        nextLevel: recommendedLevel[0],
        accuracy: combinedAccuracy
    }
}

/**
 * Main function to get user's training level
 */
export function getTrainingLevel() {
    const overall = getOverallAccuracy();

    // --- CALIBRATION MODE ---
    if (overall.attemptsLeft > 0) {
        return {
            isCalibration: true,
            level: getCalibrationSettings().level,
        };
    }

    const allStats = inferUserLevel();
    logInfo(allStats);
    // --- NORMAL MODE: enough data (≥40 scores) ---
    // Randomize level order, then pick the first level with accuracy < 75 as `next`.
    // If all are >= 80, default to "B2".
    const shuffled = [...CEFR_ORDER].sort(() => Math.random() - 0.5);

    const current =
        shuffled.find(lvl => {
            const levelData = allStats.levels.find(l => l.level === lvl);
            const levelIndex = allStats.levels.indexOf(levelData);
            const currentLevelIndex = allStats.levels.indexOf(allStats.levels.find(l => l.level === allStats.level));
            const levelTooHigh = levelIndex - currentLevelIndex > 1;

            return (levelData?.accuracy ?? 0) < 80 && !levelTooHigh;
        }) || "B2";

    logInfo('current managed level: ', current);
    return {
        isCalibration: false,
        level: current
    };
}
