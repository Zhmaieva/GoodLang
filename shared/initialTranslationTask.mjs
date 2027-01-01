// A small, reviewed calibration exercise is bundled with both clients and server.
// Bump whenever its meaning, examples, target or evidence changes.
export const INITIAL_TRANSLATION_VERSION = 2;
const LEGACY_SOURCES = Object.freeze({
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
const LEGACY_EXAMPLES = Object.freeze(["I went to the shop yesterday.", "I went to the store yesterday."]);
const SOURCES = Object.freeze({
    "uk-UA": "Я ніколи не був у Лондоні.",
    "ru-RU": "Я никогда не был в Лондоне.",
    "pl-PL": "Nigdy nie byłem w Londynie.",
    "de-DE": "Ich war noch nie in London.",
    "fr-FR": "Je ne suis jamais allé à Londres.",
    "es-ES": "Nunca he estado en Londres.",
    "it-IT": "Non sono mai stato a Londra.",
    "pt-PT": "Nunca estive em Londres.",
    "nl-NL": "Ik ben nog nooit in Londen geweest.",
    "sv-SE": "Jag har aldrig varit i London.",
    "no-NO": "Jeg har aldri vært i London.",
    "da-DK": "Jeg har aldrig været i London.",
    "fi-FI": "En ole koskaan käynyt Lontoossa.",
    "cs-CZ": "Nikdy jsem nebyl v Londýně.",
    "sk-SK": "Nikdy som nebol v Londýne.",
    "hu-HU": "Még soha nem jártam Londonban.",
    "ro-RO": "Nu am fost niciodată la Londra.",
    "bg-BG": "Никога не съм бил в Лондон.",
    "el-GR": "Δεν έχω πάει ποτέ στο Λονδίνο.",
    "tr-TR": "Hiç Londra'da bulunmadım.",
    "zh-CN": "我从未去过伦敦。",
    "ja-JP": "ロンドンに行ったことがありません。",
    "ko-KR": "런던에 가 본 적이 없어요.",
    "th-TH": "ฉันไม่เคยไปลอนดอน",
    "vi-VN": "Tôi chưa bao giờ đến London.",
    "id-ID": "Saya belum pernah ke London.",
    "ms-MY": "Saya tidak pernah ke London.",
    "he-IL": "מעולם לא הייתי בלונדון.",
    "ar-SA": "لم أزر لندن قط.",
});
const EXAMPLES = Object.freeze(["I have never been to London.", "I've never been to London."]);
function canonicalLocale(locale) {
    try {return Intl.getCanonicalLocales(locale || "uk-UA")[0];} catch {return null;}
}
export function createInitialTranslationTask({locale, id, skip, version = INITIAL_TRANSLATION_VERSION} = {}) {
    locale = canonicalLocale(locale);
    if (![1, INITIAL_TRANSLATION_VERSION].includes(version)) return null;
    const legacy = version === 1;
    const source = (legacy ? LEGACY_SOURCES : SOURCES)[locale];
    if (!source || typeof id !== "string" || !id) return null;
    const rule = legacy ? "PAST_SIMPLE" : "PRESENT_PERFECT";
    const variantId = legacy ? "irregular" : "negative";
    const level = legacy ? "A2" : "B1";
    return {taskType: 0, textToTranslate: source, textToTranslateOriginal: source,
        rules: [rule], hint: legacy ? "Past Simple: go → went." : "Present Perfect: have/has + never + past participle.", allowed: true, waitTimeSeconds: 0,
        ...(skip !== undefined && {skip}),
        exercise: {id, focus: "grammar", rule, variantId, target: null,
            generationLevel: level, level, reason: "new", context: "", examples: [...(legacy ? LEGACY_EXAMPLES : EXAMPLES)],
            initialVersion: version}};
}

// Browser examples are never proof: only this exact server-owned pair and target are trusted.
export function getVerifiedInitialTranslationSample({exercise, source, locale} = {}) {
    if (![1, INITIAL_TRANSLATION_VERSION].includes(exercise?.initialVersion) || exercise.focus !== "grammar"
        || (exercise.context || "") !== "" || typeof source !== "string") return null;
    const task = createInitialTranslationTask({locale, id: exercise.id, version: exercise.initialVersion});
    if (!task || task.textToTranslate !== source.trim() || exercise.rule !== task.exercise.rule
        || exercise.variantId !== task.exercise.variantId || exercise.generationLevel !== task.exercise.generationLevel) return null;
    return {rules: task.rules, variantId: task.exercise.variantId, text: task.textToTranslate, en: task.exercise.examples,
        hint: task.hint, context: "", exampleEvidence: task.exercise.examples.map(example => ({
            grammarChecks: [{rule: task.exercise.rule, variantId: task.exercise.variantId, outcome: "correct",
                fragment: exercise.initialVersion === 1 ? "went" : example.split(" to London")[0]}], usedWords: [],
        }))};
}
