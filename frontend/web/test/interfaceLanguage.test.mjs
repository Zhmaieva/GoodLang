import assert from "node:assert/strict";
import test from "node:test";
import {mobileCopy} from "../src/components/mobile/mobileCopy.js";
import {localizationService} from "../src/localization/localizationService.js";

function withStorage(run) {
    const previous = globalThis.localStorage;
    const values = new Map();
    globalThis.localStorage = {getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, String(value))};
    try {run(values);} finally {
        if (previous === undefined) delete globalThis.localStorage;
        else globalThis.localStorage = previous;
    }
}

test("interface copy is English for every saved translation language", () => {
    withStorage(() => {
        for (const {locale} of localizationService.BASE_LOCALES) {
            localizationService.setLocale(locale);
            assert.equal(mobileCopy("Практика", "Practice"), "Practice");
            assert.equal(mobileCopy("Словник", "Vocabulary"), "Vocabulary");
            assert.equal(mobileCopy("Вибір рівня", "Choose difficulty"), "Choose difficulty");
            assert.equal(localizationService.localize("showHint"), "Show hint");
            assert.equal(localizationService.localize("hideHint"), "Hide hint");
            assert.equal(localizationService.getLocale(), locale);
        }
    });
});

test("dynamic UI labels retain their English values", () => {
    assert.equal(mobileCopy(`Перевірено: ${2} із ${3}`, `Tested: ${2} of ${3}`), "Tested: 2 of 3");
    assert.equal(mobileCopy(...["Правильно", "Correct"]), "Correct");
});

test("selecting or normalizing the source language keeps its original locale code", () => {
    withStorage((values) => {
        localizationService.setLocale("uk_UA");
        assert.equal(localizationService.getLocale(), "uk-UA");
        assert.equal(values.get("localization"), "uk-UA");
        localizationService.setLocale("ru");
        assert.equal(localizationService.getLocale(), "ru-RU");
        localizationService.setLocale("unsupported");
        assert.equal(localizationService.getLocale(), "ru-RU");
    });
});

test("language picker names are English while all translation languages remain available", () => {
    withStorage(() => {
        const options = localizationService.getAvailableLocales();
        assert.equal(options.length, 27);
        assert.ok(options.every(({locale}) => !["ar-SA", "he-IL"].includes(locale)));
        assert.equal(options.find(({locale}) => locale === "uk-UA").name, "Ukrainian");
        assert.equal(options.find(({locale}) => locale === "ru-RU").name, "Russian");
        assert.equal(options.find(({locale}) => locale === "de-DE").name, "German");
        assert.ok(options.every(({name}) => /^[A-Za-z ()]+$/.test(name)));
    });
});
