import {Microphone, StopCircle} from '../IonicIcons.jsx';

export default function VoiceAnswerButton({voice, disabled, beforeStart}) {
    if (!voice.supported) return null;
    const label = voice.busy ? 'Stop voice input' : 'Speak your answer in English';
    const Icon = voice.busy ? StopCircle : Microphone;
    return <button type="button" className={`gl-voice-answer${voice.busy ? ' is-listening' : ''}`}
        disabled={disabled || voice.phase === 'stopping'} aria-label={label} title={label} aria-pressed={voice.busy}
        onPointerDown={event => event.preventDefault()} onClick={() => {beforeStart?.(); voice.toggle();}}>
        <Icon size={22} />
    </button>;
}
