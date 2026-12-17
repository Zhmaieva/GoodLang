import { ChartBar } from "../IonicIcons.jsx";
import usePracticeProgress from "./usePracticeProgress.js";
import { mobileCopy as t } from "./mobileCopy.js";

export default function PracticeProgress({ banner = false }) {
    const { attemptsLeft, accuracy } = usePracticeProgress();
    const remaining = Math.max(0, Number(attemptsLeft) || 0);
    if (banner) return <div className="gl-progress-banner"><ChartBar size="control" aria-hidden="true" /><span>{remaining > 0
        ? t(`Ще ${remaining} відповідей — і визначимо ваш рівень.`, `${remaining} more answers to assess your level.`)
        : t(`Ваш прогрес · ${Math.round(accuracy || 0)}%`, `Your progress · ${Math.round(accuracy || 0)}%`)}</span></div>;
    if (remaining === 0) return null;
    return <div className="gl-practice-progress">
        <div><span>{t("Визначаємо ваш рівень", "Finding your level")}</span><strong>{t(`${8 - remaining} із 7`, `${8 - remaining} of 7`)}</strong></div>
        {remaining > 0 && <div className="gl-progress-segments" aria-label={t(`Завершено ${7 - remaining} із 7`, `${7 - remaining} of 7 completed`)}>{Array.from({ length: 7 }, (_, index) => <span key={index} className={index < 7 - remaining ? "is-complete" : ""} />)}</div>}
    </div>;
}
