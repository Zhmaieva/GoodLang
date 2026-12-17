// A small, reviewed calibration exercise is bundled with both clients and server.
// Bump whenever its meaning, examples, target or evidence changes.
export const INITIAL_TRANSLATION_VERSION = 1;
const SOURCES = Object.freeze({
    "uk-UA": "Вчора я пішов у магазин.",
    "ru-RU": "Вчера я пошёл в магазин.",
    "pl-PL": "Wczoraj poszedłem do sklepu.",
    "de-DE": "Gestern bin ich in den Laden gegangen.",
    "fr-FR": "Hier, je suis allé au magasin.",
    "es-ES": "Ayer fui a la tienda.",
    "it-IT": "Ieri sono andato al negozio.",
    "pt-PT": "Ontem fui à loja.",
    "nl-NL": "Gisteren ging ik naar de winkel.",
    "sv-SE": "Igår gick jag till affären.",
    "no-NO": "I går dro jeg til butikken.",
    "da-DK": "I går gik jeg i butikken.",
    "fi-FI": "Menin eilen kauppaan.",
    "cs-CZ": "Včera jsem šel do obchodu.",
    "sk-SK": "Včera som išiel do obchodu.",
    "hu-HU": "Tegnap elmentem a boltba.",
    "ro-RO": "Ieri am mers la magazin.",
    "bg-BG": "Вчера отидох до магазина.",
    "el-GR": "Χθες πήγα στο μαγαζί.",
    "tr-TR": "Dün dükkâna gittim.",
    "zh-CN": "我昨天去了商店。",
    "ja-JP": "昨日、お店に行きました。",
    "ko-KR": "어제 가게에 갔어요.",
    "th-TH": "เมื่อวานฉันไปร้านค้า",
    "vi-VN": "Hôm qua tôi đã đến cửa hàng.",
    "id-ID": "Kemarin saya pergi ke toko.",
    "ms-MY": "Semalam saya pergi ke kedai.",
    "he-IL": "אתמול הלכתי לחנות.",
    "ar-SA": "ذهبت إلى المتجر أمس.",
});
const EXAMPLES = Object.freeze(["I went to the shop yesterday.", "I went to the store yesterday."]);
function canonicalLocale(locale) {
    try {return Intl.getCanonicalLocales(locale || "uk-UA")[0];} catch {return null;}
}
export function createInitialTranslationTask({locale, id, skip} = {}) {
    locale = canonicalLocale(locale);
    if (!SOURCES[locale] || typeof id !== "string" || !id) return null;
    return {taskType: 0, textToTranslate: SOURCES[locale], textToTranslateOriginal: SOURCES[locale],
        rules: ["PAST_SIMPLE"], hint: "Past Simple: go → went.", allowed: true, waitTimeSeconds: 0,
        ...(skip !== undefined && {skip}),
        exercise: {id, focus: "grammar", rule: "PAST_SIMPLE", variantId: "irregular", target: null,
            generationLevel: "A2", level: "A2", reason: "new", context: "", examples: [...EXAMPLES],
            initialVersion: INITIAL_TRANSLATION_VERSION}};
}

// Browser examples are never proof: only this exact server-owned pair and target are trusted.
export function getVerifiedInitialTranslationSample({exercise, source, locale} = {}) {
    if (exercise?.initialVersion !== INITIAL_TRANSLATION_VERSION || exercise.focus !== "grammar"
        || exercise.rule !== "PAST_SIMPLE" || exercise.variantId !== "irregular"
        || exercise.generationLevel !== "A2" || (exercise.context || "") !== "" || typeof source !== "string") return null;
    const task = createInitialTranslationTask({locale, id: exercise.id});
    if (!task || task.textToTranslate !== source.trim()) return null;
    return {rules: task.rules, variantId: "irregular", text: task.textToTranslate, en: [...EXAMPLES],
        hint: task.hint, context: "", exampleEvidence: EXAMPLES.map(() => ({
            grammarChecks: [{rule: "PAST_SIMPLE", variantId: "irregular", outcome: "correct", fragment: "went"}], usedWords: [],
        }))};
}
