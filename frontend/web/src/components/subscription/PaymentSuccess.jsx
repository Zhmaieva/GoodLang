import {useEffect, useState} from "react";
import {Link, useNavigate} from "react-router-dom";
import AppShell from "../AppShell.jsx";
import {Check, DeviceMobile, Refresh} from "../IonicIcons.jsx";
import {callAccountInfoApi} from "../../services/api.js";
import {setPaymentIntent} from "../../services/dataService.js";
import {syncPrevAccountInfoToLS} from "../../services/marathonService.js";
import {trackMetaEvent} from "../../services/gaService.js";
import "./payment-return.css";

const benefits = ["Unlimited translation checks", "Cloud progress sync", "Practice across your devices"];

export default function PaymentSuccess() {
    const navigate = useNavigate();
    const [returnType] = useState(() => {
        const params = new URLSearchParams(window.location.search);
        return params.get("type") === "marathon" ? "marathon" : params.has("session_id") ? "native" : "subscription";
    });
    const [phase, setPhase] = useState(returnType === "native" ? "native" : "checking");
    const [refresh, setRefresh] = useState(0);
    const isMarathon = returnType === "marathon";

    useEffect(() => {
        try {
            if (isMarathon) syncPrevAccountInfoToLS();
            setPaymentIntent(false);
            localStorage.removeItem("paymentIntentType");
        } catch { /* Storage restrictions cannot prevent returning to practice. */ }
    }, [isMarathon]);

    useEffect(() => {
        // Hosted native Checkout returns to a browser without the app's credentials.
        // The app refreshes its own account when reopened; the URL alone confirms nothing.
        if (returnType === "native") return;
        let cancelled = false, timer;
        setPhase("checking");
        async function confirm(attempt = 0) {
            try {
                const account = await callAccountInfoApi();
                if (cancelled) return;
                const active = isMarathon ? account?.isInMarathon === true : account?.status === "paid";
                if (active) {
                    setPhase("ready");
                    try {
                        if (!localStorage.getItem("purchase")) {
                            localStorage.setItem("purchase", "true");
                            trackMetaEvent("Purchase");
                        }
                    } catch { /* Confirmation does not depend on analytics. */ }
                } else if (attempt < 3) timer = setTimeout(() => confirm(attempt + 1), 1500);
                else setPhase("pending");
            } catch {
                if (!cancelled) setPhase("error");
            }
        }
        void confirm();
        return () => {cancelled = true; clearTimeout(timer);};
    }, [returnType, isMarathon, refresh]);

    const ready = phase === "ready", native = phase === "native";
    const title = native ? "Continue in GoodLang" : ready ? "You’re all set" : phase === "checking"
        ? "Confirming your access" : phase === "error" ? "Let’s check your access" : "Almost there";
    const description = native ? "Return to the app to refresh your subscription and keep practising."
        : ready ? isMarathon ? "Your marathon is ready. Let’s get started." : "Your monthly subscription is active. Pick up where you left off."
            : phase === "checking" ? "We’re refreshing your account. This may take a moment."
                : phase === "error" ? "We couldn’t refresh your account. Check again to see your subscription status."
                    : "Your access hasn’t updated yet. Check again in a moment, or return to practice.";

    return <AppShell noPadding>
        <div className="payment-return">
            <header className="payment-return-header"><Link className="payment-return-brand" to="/trainer">GoodLang</Link></header>
            <main className="payment-return-main">
                <section className="payment-return-card" aria-labelledby="payment-return-title">
                    {!ready && <div className={`payment-return-icon${phase === "checking" ? " is-checking" : ""}`} aria-hidden="true">
                        {native ? <DeviceMobile size={28} /> : <Refresh size={28} />}
                    </div>}
                    <div className="payment-return-status" role="status" aria-live="polite" aria-atomic="true">
                        <h1 id="payment-return-title">{title}</h1>
                        <p>{description}</p>
                    </div>
                    {ready && <ul className="payment-return-benefits">{(isMarathon
                        ? ["Your personal practice plan", "Cloud progress sync", "Practice across your devices"] : benefits).map(text =>
                        <li key={text}><Check size={18} /><span>{text}</span></li>)}</ul>}
                    <div className="payment-return-actions">
                        {native ? <a className="payment-return-primary" href="goodlang://trainer">Open GoodLang</a>
                            : <button className="payment-return-primary" type="button" onClick={() => navigate("/trainer")}>
                                {ready ? isMarathon ? "Go to marathon" : "Continue practising" : "Back to practice"}
                            </button>}
                        {["pending", "error"].includes(phase) && <button className="payment-return-secondary" type="button" onClick={() => setRefresh(value => value + 1)}>Check again</button>}
                        {native && <Link className="payment-return-link" to="/trainer">Continue on the web</Link>}
                    </div>
                </section>
            </main>
        </div>
    </AppShell>;
}
