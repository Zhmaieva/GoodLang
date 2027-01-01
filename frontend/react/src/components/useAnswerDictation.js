import {useEffect,useRef,useState} from 'react';
import {AppState} from 'react-native';
import {requireOptionalNativeModule} from 'expo';
import {createAnswerDictation} from '../../../resources/answerDictation.mjs';
import {nativeRecognitionFactory} from '../services/nativeDictation.mjs';
// Optional lookup keeps Expo Go and older builds usable without this module.
const native = requireOptionalNativeModule('ExpoSpeechRecognition');
const createRecognition = nativeRecognitionFactory(native);
export default function useAnswerDictation({answer,setAnswer,resetKey,disabled}) {
    const latest=useRef({answer,setAnswer});latest.current={answer,setAnswer};
    const[state,setState]=useState({phase:'idle',error:''});const controller=useRef(null);
    if(!controller.current)controller.current=createAnswerDictation({createRecognition,getText:()=>latest.current.answer,onText:text=>latest.current.setAnswer(text),onState:setState});
    useEffect(()=>{controller.current.cancel();return()=>controller.current.cancel();},[resetKey,disabled]);
    useEffect(()=>{const listener=AppState.addEventListener('change',next=>{if(next==='background')controller.current.cancel();});return()=>listener.remove();},[]);
    const busy=state.phase!=='idle';
    return{...state,busy,supported:Boolean(native),toggle:()=>busy?controller.current.stop():controller.current.start(),cancel:controller.current.cancel,
        edit:text=>{controller.current.cancel();latest.current.setAnswer(text);}};
}
