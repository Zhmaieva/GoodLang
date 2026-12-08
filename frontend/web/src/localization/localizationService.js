// Interface labels are English; this service keeps the learner's translation language.
const UI_LABELS = {hint: "Hint", showHint: "Show hint", hideHint: "Hide hint"};

export default class LocalizationService {

    resolveLocale = (value) => {
        const requested = String(value ?? "").trim().replaceAll("_", "-").toLowerCase();
        if (!requested) return null;

        const exact = this.BASE_LOCALES.find(({locale}) => locale.toLowerCase() === requested);
        if (exact) return exact.locale;

        const language = requested.split("-")[0];
        return this.BASE_LOCALES.find(({locale}) => locale.toLowerCase().split("-")[0] === language)?.locale
            ?? null;
    };

    setLocale = (locale) => {
        const resolved = this.resolveLocale(locale);
        if (resolved) localStorage.setItem("localization", resolved);
    };

    getLocale = () => {
        return this.resolveLocale(localStorage.getItem("localization"));
    };

    isLocaleDefined = () => {
        return !!this.getLocale();
    };

    getBrowserLocale = () => {
        if (typeof navigator === "undefined") return null;

        const requestedLocales = Array.isArray(navigator.languages) && navigator.languages.length > 0
            ? navigator.languages
            : [navigator.language];

        for (const requestedLocale of requestedLocales) {
            const resolved = this.resolveLocale(requestedLocale);
            if (resolved) return resolved;
        }

        return null;
    };

    BASE_LOCALES = [
        { locale: "uk-UA", name: "Ukrainian" },
        { locale: "ru-RU", name: "Russian" },
        { locale: "pl-PL", name: "Polish" },
        { locale: "de-DE", name: "German" },
        { locale: "fr-FR", name: "French" },
        { locale: "es-ES", name: "Spanish" },
        { locale: "it-IT", name: "Italian" },
        { locale: "pt-PT", name: "Portuguese" },
        { locale: "nl-NL", name: "Dutch" },

        { locale: "sv-SE", name: "Swedish" },
        { locale: "no-NO", name: "Norwegian" },
        { locale: "da-DK", name: "Danish" },
        { locale: "fi-FI", name: "Finnish" },
        { locale: "cs-CZ", name: "Czech" },
        { locale: "sk-SK", name: "Slovak" },
        { locale: "hu-HU", name: "Hungarian" },
        { locale: "ro-RO", name: "Romanian" },
        { locale: "bg-BG", name: "Bulgarian" },
        { locale: "el-GR", name: "Greek" },
        { locale: "tr-TR", name: "Turkish" },

        { locale: "zh-CN", name: "Chinese (Simplified)" },
        { locale: "ja-JP", name: "Japanese" },
        { locale: "ko-KR", name: "Korean" },
        { locale: "th-TH", name: "Thai" },
        { locale: "vi-VN", name: "Vietnamese" },
        { locale: "id-ID", name: "Indonesian" },
        { locale: "ms-MY", name: "Malay" },
        { locale: "he-IL", name: "Hebrew" },
        { locale: "ar-SA", name: "Arabic" },
    ];

    getAvailableLocales = () => {
        const browserLocale = this.getBrowserLocale();
        const locales = [...this.BASE_LOCALES];
        const recommended = browserLocale
            ? locales.find(({ locale }) => locale === browserLocale)
            : null;

        const rest = locales
            .filter(l => !recommended || l.locale !== recommended.locale)
            .sort((a, b) => a.name.localeCompare(b.name));

        if (!recommended) return rest;

        return [recommended, ...rest];
    };

    localize = (key) => UI_LABELS[key] || key;
}

export const localizationService = new LocalizationService();
