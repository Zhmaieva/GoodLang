import IonicText from "../IonicText.jsx";
import { useState } from "react";
import MobileAnswerFeedback from "./MobileAnswerFeedback.jsx";
import MobileRuleSheet from "./MobileRuleSheet.jsx";

export default function MobileFeedback({ isCorrect, sourceSentence, answer, userAnswer, naturalAnswer, explanation, vocabularyFeedback, pending, disabled, grammarRule, onContinue, onRetry }) {
    const [ruleOpen, setRuleOpen] = useState(false);
    return <>
        <MobileAnswerFeedback source={sourceSentence} answer={userAnswer}
            correctAnswer={!isCorrect ? answer : ""} naturalAnswer={naturalAnswer} accepted={isCorrect && !vocabularyFeedback}
            feedback={!isCorrect || vocabularyFeedback ? explanation : null}
            notice={vocabularyFeedback} pending={pending} disabled={disabled}
            onContinue={onContinue} onRetry={onRetry}>
            {!isCorrect && grammarRule && <button type="button" className="gl-text-button" disabled={disabled || pending} onClick={() => setRuleOpen(true)}>Read the rule <IonicText>{"→"}</IonicText></button>}
        </MobileAnswerFeedback>
        {ruleOpen && <MobileRuleSheet rule={grammarRule} returnToAnswer onClose={() => setRuleOpen(false)} />}
    </>;
}
