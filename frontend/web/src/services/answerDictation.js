export function browserRecognitionSupported() {
    return typeof window !== 'undefined' && window.isSecureContext !== false && Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}
export function createBrowserRecognition(events) {
    if (!browserRecognitionSupported()) throw {code: 'unsupported'};
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    const recognition = new Recognition();
    recognition.lang = 'en-US'; recognition.continuous = false; recognition.interimResults = true; recognition.maxAlternatives = 1;
    recognition.onstart = events.start;
    recognition.onresult = event => events.result(Array.from(event.results).map(result => result[0]?.transcript || '').join(' '));
    recognition.onerror = event => events.error(event.error);
    recognition.onend = events.end;
    return {start: () => recognition.start(), stop: () => recognition.stop(), abort: () => {
        recognition.onstart = recognition.onresult = recognition.onerror = recognition.onend = null;
        recognition.abort();
    }};
}
