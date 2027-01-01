export const DICTATION_LIMIT = 199;
export const dictationError = code => ({
    'not-allowed': 'Allow microphone and speech recognition access to use voice input.',
    'service-not-allowed': 'Speech recognition is unavailable. You can still type your answer.',
    'audio-capture': 'No microphone is available. You can still type your answer.',
    'no-speech': 'No speech detected. Try again and speak English.',
    network: 'Speech recognition could not connect. Try again or type your answer.',
    unsupported: 'Voice input is unavailable here. You can still type your answer.',
}[code] || 'Voice input stopped. Try again or type your answer.');

// One sentence per session. Keep partial text, but ignore all callbacks from
// cancelled sessions so navigation, typing and checking cannot be overwritten.
export function createAnswerDictation({createRecognition, getText, onText, onState, timeout = 30000}) {
    let run = null;
    const publish = (phase, error = '') => onState({phase, error});
    const cancel = () => {
        const previous = run; run = null;
        if (previous) {clearTimeout(previous.timer);clearTimeout(previous.stopTimer);try{previous.recognition?.abort();}catch{ /* Already ended. */ }}
        publish('idle');
    };
    const start = () => {
        if (run) return;
        const session = {base: String(getText() || '').trimEnd()};
        if(session.base.length >= DICTATION_LIMIT){publish('idle','Answer limit reached. Edit the text before dictating more.');return;}
        run = session;
        const active = () => run === session;
        const end = error => {
            if (!active()) return;
            run = null; clearTimeout(session.timer);clearTimeout(session.stopTimer);
            try{session.recognition?.abort();}catch{ /* Already ended. */ }
            publish('idle', error || '');
        };
        publish('starting');
        try {
            session.recognition = createRecognition({
                active,
                start: () => {if (active()) {session.started=true;publish('listening');}},
                result: transcript => {
                    if (!active() || !transcript?.trim()) return;
                    const text = [session.base, transcript.trim()].filter(Boolean).join(' ');
                    onText(text.slice(0, DICTATION_LIMIT));
                    if (text.length >= DICTATION_LIMIT) end('Answer limit reached. You can edit the text before checking.');
                },
                error: code => {if (code !== 'aborted') end(dictationError(code)); else end();},
                end: () => end(),
            });
            session.end=end;
            session.timer = setTimeout(() => {if (active()) stop();}, timeout);
            Promise.resolve(session.recognition.start()).catch(error => end(dictationError(error?.code || error?.error)));
        } catch (error) {end(dictationError(error?.code || error?.error));}
    };
    const stop = () => {
        if (!run) return;
        if (!run.started) {cancel();return;}
        const session=run;clearTimeout(session.timer);
        publish('stopping');session.stopTimer=setTimeout(()=>session.end(),2000);
        try{session.recognition?.stop();}catch{session.end();}
    };
    return {start, stop, cancel};
}
