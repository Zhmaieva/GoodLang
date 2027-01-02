import SubscriptionPlans from "../subscription/SubscriptionPlans.jsx";
import { Check } from "../IonicIcons.jsx";
import MobileSheet from "./MobileSheet.jsx";
import { mobileCopy as t } from "./mobileCopy.js";
import "./mobile-account-flows.css";

export function SubscriptionBenefits({ items }) {
    return <ul className="gl-subscription-benefits">{items.map(([uk, en]) => <li key={en}>
        <span aria-hidden="true"><Check size="inline" /></span>{t(uk, en)}
    </li>)}</ul>;
}

export function MobileCheckoutSheet({ title, containerId, onClose, dismissible }) {
    return <MobileSheet title={title || t("Оплата", "Checkout")} onClose={onClose} dismissible={dismissible} className="gl-checkout-sheet">
        <div id={containerId} className="gl-mobile-checkout" style={{ display: "none" }} />
    </MobileSheet>;
}

export default function MobileSubscriptionSheet({ title, account, loading, checkoutError, onSignIn, onClose,
    selectedPlan, onPlanChange, onSubscribe, isPaying, isLimitReached, timeLeft, improvePct, hasEnoughEval }) {

    return <MobileSheet title={isPaying ? t("Оплата", "Checkout") : title || t("Більше практики", "More practice")}
        className={isPaying ? "gl-checkout-sheet" : "gl-subscription-sheet"} onClose={onClose} dismissible={!loading}
        footer={!isPaying && <div className="gl-flow-actions">
            {checkoutError && <p className="gl-flow-error" role="alert">{t("Не вдалося відкрити оплату. Спробуйте пізніше.", "Couldn't open checkout. Please try again later.")}</p>}
            <button type="button" className="gl-primary" disabled={loading} onClick={onSubscribe}>
                {loading ? "Loading…" : "Subscribe"}
            </button>
            <button type="button" className="gl-primary gl-flow-secondary" disabled={loading} onClick={onSignIn}>
                {account?.email ? t("Увійти в інший акаунт", "Use another account") : isLimitReached ? "Sign in to unlock 3 more free checks" : t("Уже маєте акаунт? Увійти", "Already have an account? Sign in")}
            </button>
        </div>}>
        <div hidden={isPaying}>
            {isLimitReached && timeLeft > 0 && <p className="gl-subscription-wait" role="status">
                {t("Наступне завдання через", "Your next task is available in")} {Math.floor(timeLeft / 60)}:{String(timeLeft % 60).padStart(2, "0")}
            </p>}
            <SubscriptionPlans selected={selectedPlan} onChange={onPlanChange} disabled={loading} />
            {hasEnoughEval && improvePct > 0 && <p className="gl-flow-description">{t("Прогноз покращення з підпискою:", "Estimated improvement with a subscription:")} {improvePct}%</p>}
            <SubscriptionBenefits items={[
                ["Необмежена практика", "Unlimited practice"],
                ["Збереження прогресу в хмарі", "Cloud progress saving"],
                ["Пріоритетна підтримка", "Priority support"],
                ["Скасування будь-коли", "Cancel anytime"],
            ]} />
        </div>
        <div id="embedded-checkout-container" className="gl-mobile-checkout" style={{ display: "none" }} />
    </MobileSheet>;
}
