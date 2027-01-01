// Match regional browser variants to the source language, without geolocation.
export function previewStartIndex(locales, savedLocale, browserLocales = []) {
    const language = value => String(value || '').trim().replaceAll('_', '-').toLowerCase().split('-')[0];
    const match = value => locales.findIndex(locale => language(locale) === language(value));
    if (savedLocale) return Math.max(0, match(savedLocale));
    for (const locale of browserLocales) {
        const index = match(locale);
        if (index >= 0) return index;
    }
    return 0;
}
export function initializeAboutLanguagePreview(root) {
    const preview = root?.querySelector('.gl-about-language-preview');
    if (!preview) return;
    const slides = [...preview.querySelectorAll('[data-locale]')];
    let savedLocale;
    try {savedLocale = localStorage.getItem('localization');} catch { /* Browser preferences still work without storage. */ }
    const browserLocales = typeof navigator === 'undefined' ? [] : navigator.languages?.length ? navigator.languages : [navigator.language];
    const index = previewStartIndex(slides.map(slide => slide.dataset.locale), savedLocale, browserLocales);
    preview.style.setProperty('--language-start-index', index);
    slides.forEach((slide, i) => slide.classList.toggle('is-first', i === index));
    preview.dataset.languageReady = 'true';
}
