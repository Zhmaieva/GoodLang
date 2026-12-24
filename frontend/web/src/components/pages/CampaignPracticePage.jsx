import {useEffect, useRef, useState} from "react";
import {Link, useLocation, useNavigate, useParams} from "react-router-dom";
import {CAMPAIGN_EXERCISES, getCampaignExercise} from "../../../../../shared/campaignExercises.mjs";
import AppShell from "../AppShell.jsx";
import SiteHeader from "../SiteHeader.jsx";
import TaskCard from "../training/TaskCard.jsx";
import FrogEvaluationAnimation from "../animation/FrogEvaluationAnimation.jsx";
import {withMinimumEvaluationDuration} from '../../../../resources/animations/minimumEvaluationDuration.mjs';
import MobileAnswerFeedback from "../mobile/MobileAnswerFeedback.jsx";
import useMobileLayout from "../mobile/useMobileLayout.js";
import useExerciseViewport from "../mobile/useExerciseViewport.js";
import {callCampaignPracticeApi} from "../../services/api.js";
import {readCampaignDraft, recordCampaignOutcome, saveCampaignDraft} from "../../services/campaignPractice.js";
import {trackMetaCustomEvent} from "../../services/gaService.js";
import {localizationService} from "../../localization/localizationService.js";
import "./campaign-practice.css";

function CampaignExercise({task, theme}) {
    const navigate = useNavigate();
    const location = useLocation();
    const mobile = useMobileLayout();
    useExerciseViewport(mobile);
    const [draft] = useState(() => readCampaignDraft(task.id));
    const [answer, setAnswer] = useState(draft?.answer || "");
    const [assessment, setAssessment] = useState(draft?.assessment || null);
    const [checking, setChecking] = useState(false);
    const [error, setError] = useState("");
    const textareaRef = useRef(null);
    const requestRef = useRef(null);
    const viewedRef = useRef(false);
    const track = (event, details = {}) => trackMetaCustomEvent(event, {exercise_id: task.id, ...details});
    useEffect(() => {
        if (!viewedRef.current) {viewedRef.current = true; trackMetaCustomEvent("CampaignExerciseViewed", {exercise_id: task.id});}
        return () => requestRef.current?.abort();
    }, [task.id]);
    useEffect(() => {saveCampaignDraft(task.id, answer, assessment);}, [task.id, answer, assessment]);
    const check = async () => {
        if (!answer.trim() || requestRef.current) return;
        if (answer.length >= 200) {setError("Please keep your translation under 200 characters."); return;}
        const controller = new AbortController();
        requestRef.current = controller;
        setChecking(true); setError("");
        try {
            const result = await withMinimumEvaluationDuration(() => callCampaignPracticeApi({id: task.id, answer}, {signal: controller.signal}));
            if (controller.signal.aborted) return;
            setAssessment(result);
            recordCampaignOutcome(task.id, answer, result);
            track("CampaignExerciseAnswered", {meaning: result.meaning, grammar: result.grammar});
        } catch (failure) {
            if (!controller.signal.aborted) setError(failure.message || "Couldn't check the answer. Please try again.");
        } finally {
            if (!controller.signal.aborted) {requestRef.current = null; setChecking(false);}
        }
    };
    const reveal = () => {
        const result = {revealed: true, correctAnswer: task.examples[0], feedback: task.feedback};
        setAssessment(result); recordCampaignOutcome(task.id, answer, result); track("CampaignExerciseRevealed");
    };
    const continuePractice = () => {
        // The ad's language only becomes the default for new learners; existing preferences stay intact.
        if (!localizationService.isLocaleDefined()) localizationService.setLocale(task.locale);
        localStorage.setItem("gl_has_opened", "1");
        track("CampaignExerciseContinued");
        navigate(`/trainer${location.search}`);
    };
    const another = () => {
        const next = CAMPAIGN_EXERCISES[(CAMPAIGN_EXERCISES.findIndex((item) => item.id === task.id) + 1) % CAMPAIGN_EXERCISES.length];
        navigate(`/try/${next.id}${location.search}`);
    };
    const retry = () => {
        setAssessment(null); setError("");
        requestAnimationFrame(() => textareaRef.current?.focus({preventScroll: true}));
    };
    const accepted = !assessment?.revealed && assessment?.meaning === "correct" && assessment?.grammar !== "incorrect";
    const status = assessment?.revealed ? "Example translation" : assessment?.meaning === "uncertain"
        ? "Needs another check" : assessment?.meaning === "incorrect" || assessment?.grammar === "incorrect"
            ? "A few things to fix" : "Translation accepted";
    return <AppShell theme={theme} noPadding>
        <div className="gl-practice-layout gl-campaign-layout">
            <SiteHeader theme={theme} />
            <div className="gl-practice-shell gl-campaign-shell">
                <main className="gl-practice-main gl-campaign-main">
                    <div className="gl-campaign-content"><section id="trainer" className="gl-evaluation-host" aria-busy={checking}>
                        {error && <p className="gl-campaign-error" role="alert">{error}</p>}
                        <FrogEvaluationAnimation active={checking} />
                        {assessment ? <div className="gl-campaign-result">
                            <h1 className="gl-answer-accessible-summary">{status}</h1>
                            <MobileAnswerFeedback source={task.source} answer={answer} revealed={assessment.revealed} accepted={accepted}
                                correctAnswer={assessment.correctAnswer} naturalAnswer={assessment.naturalAnswer}
                                feedback={accepted ? "" : assessment.feedback} onContinue={continuePractice} onRetry={retry} />
                        </div> : <TaskCard theme={theme} taskText={task.source} exerciseFocus="campaign" hint={task.hint}
                            answer={answer} setAnswer={setAnswer} textareaRef={textareaRef} isInputDisabled={checking}
                            onKeyDown={(event) => {if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {event.preventDefault(); void check();}}}
                            loading={false} actionDisabled={checking} mainBtnText="Check answer" onMainButtonClick={check}
                            onShowExample={checking ? undefined : reveal} onReplaceExercise={checking ? undefined : another}
                            onHint={() => track("CampaignExerciseHintOpened")} />}
                    </section></div>
                </main>
            </div>
        </div>
    </AppShell>;
}

export default function CampaignPracticePage({theme}) {
    const {exerciseId} = useParams();
    const task = getCampaignExercise(exerciseId);
    if (!task) return <AppShell theme={theme}><main className="gl-campaign-unavailable">
        <h1>This exercise isn't available</h1><p>Try a short everyday translation instead.</p>
        <Link to="/try/phone-battery">Try an exercise</Link>
    </main></AppShell>;
    return <CampaignExercise key={task.id} task={task} theme={theme} />;
}
