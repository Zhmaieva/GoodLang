import {CAMPAIGN_EXERCISE_VERSION} from "../../../../shared/campaignExercises.mjs";
const DRAFT_PREFIX = "goodlang_campaign_draft_v1:";
const HISTORY_KEY = "goodlang_campaign_practice_v1";
export function readCampaignDraft(id) {
    try {
        const value = JSON.parse(sessionStorage.getItem(DRAFT_PREFIX + id));
        if (value?.version !== CAMPAIGN_EXERCISE_VERSION || typeof value.answer !== "string") return null;
        return {answer: value.answer, assessment: value.assessment && typeof value.assessment === "object" ? value.assessment : null};
    } catch {return null;}
}
export function saveCampaignDraft(id, answer, assessment) {
    try {sessionStorage.setItem(DRAFT_PREFIX + id, JSON.stringify({version: CAMPAIGN_EXERCISE_VERSION, answer, assessment}));} catch { /* Practice remains usable without storage. */ }
}
export function recordCampaignOutcome(id, answer, assessment) {
    try {
        const history = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
        localStorage.setItem(HISTORY_KEY, JSON.stringify([...(Array.isArray(history) ? history : []),
            {id, version: CAMPAIGN_EXERCISE_VERSION, answer, assessment, occurredAt: Date.now()}].slice(-32)));
    } catch { /* Do not interrupt the first exercise if storage is unavailable. */ }
}
