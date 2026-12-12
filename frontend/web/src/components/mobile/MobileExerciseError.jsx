import {Cloud, Refresh} from "../IonicIcons.jsx";

export default function MobileExerciseError({message, onRetry}) {
    return (
        <section className="gl-exercise-error-scroll">
            <div className="gl-exercise-error-card" role="alert">
                <Cloud size={44} className="gl-exercise-error-icon" />
                <h2>Couldn't load the exercise</h2>
                <p>{message || "Check your connection and try again."}</p>
                <button type="button" className="gl-exercise-error-retry" onClick={onRetry}>
                    <Refresh size={19} />
                    <span>Try again</span>
                </button>
            </div>
        </section>
    );
}
