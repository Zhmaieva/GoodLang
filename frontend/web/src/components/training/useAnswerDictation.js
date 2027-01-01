import {useEffect, useRef, useState} from 'react';
import {createAnswerDictation} from '../../../../resources/answerDictation.mjs';
import {browserRecognitionSupported, createBrowserRecognition} from '../../services/answerDictation.js';
export default function useAnswerDictation({answer, setAnswer, resetKey, disabled}) {
    const latest = useRef({answer,setAnswer}); latest.current = {answer,setAnswer};
    const [state,setState] = useState({phase:'idle',error:''});
    const controller = useRef(null);
    if (!controller.current) controller.current = createAnswerDictation({createRecognition:createBrowserRecognition,
        getText:()=>latest.current.answer,onText:text=>latest.current.setAnswer(text),onState:setState});
    useEffect(()=>{controller.current.cancel();return()=>controller.current.cancel();},[resetKey,disabled]);
    useEffect(()=>{const stop=()=>{if(document.hidden)controller.current.cancel();};document.addEventListener('visibilitychange',stop);window.addEventListener('pagehide',controller.current.cancel);return()=>{document.removeEventListener('visibilitychange',stop);window.removeEventListener('pagehide',controller.current.cancel);};},[]);
    const busy = state.phase !== 'idle';
    return {...state,busy,supported:browserRecognitionSupported(),toggle:()=>busy?controller.current.stop():controller.current.start(),
        cancel:controller.current.cancel,edit:text=>{controller.current.cancel();latest.current.setAnswer(text);}};
}
