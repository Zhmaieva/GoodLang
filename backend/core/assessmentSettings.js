import "../config/env.js";

export const OPENAI_EVALUATION_MODEL = process.env.OPENAI_EVALUATION_MODEL || "gpt-5.5";
// Interactive feedback should not use the provider's more expensive medium default.
const effort = process.env.OPENAI_EVALUATION_REASONING_EFFORT?.trim().toLowerCase();
export const OPENAI_EVALUATION_REASONING_EFFORT = ["low", "medium", "high"].includes(effort) ? effort : "low";
