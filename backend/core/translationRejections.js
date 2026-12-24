export async function recordTranslationRejection(entry) {
    if (process.env.LOG_TRANSLATION_REJECTIONS !== "true") return;
    console.log("Rejected translation:", {createdAt: new Date().toISOString(), ...entry});
}
