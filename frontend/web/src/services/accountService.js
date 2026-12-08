import {callSignUpApi} from "./api.js";
import {emit} from "./events.js";
import {featureToggleService} from "./featureToggleService.js";
import {linkRecoveredSession} from "./sessionOwner.js";

let initPromise = null;

async function initCredentials(recoveredFrom = null) {
    // fast path
    const savedToken = localStorage.getItem("token");
    if (savedToken) return { token: savedToken };

    // if already initializing, wait for it
    if (initPromise) return initPromise;

    // create single in-flight init
    initPromise = (async () => {
        // re-check inside the lock (important)
        const again = localStorage.getItem("token");
        if (again) return { token: again };

        const { token } = await callSignUpApi();
        // A login may complete while the anonymous session is being created.
        const signedInToken = localStorage.getItem("token");
        if (signedInToken) return {token: signedInToken};
        if (recoveredFrom) linkRecoveredSession(recoveredFrom, token);
        localStorage.setItem("token", token);

        //enable localization for new sign-ups only
        featureToggleService.toggle(featureToggleService.FEATURE_NAME.LOCALIZATION, true);

        //emit("onFirstOpen", {});

        return { token };
    })();

    try {
        return await initPromise;
    } finally {
        // allow future re-init attempts if needed
        initPromise = null;
    }
}

export async function getToken() {
    const { token } = await initCredentials();
    return token;
}

export async function recoverInvalidToken(rejectedToken) {
    if (rejectedToken && localStorage.getItem("token") === rejectedToken) {
        let previous;
        try { previous = JSON.parse(localStorage.getItem("goodlang_previous_sessions") || "[]"); }
        catch { previous = []; }
        const sessions = Array.isArray(previous) ? previous.filter((value) => typeof value === "string") : [];
        localStorage.setItem("goodlang_previous_sessions", JSON.stringify([...new Set([...sessions, rejectedToken])].slice(-4)));
        localStorage.removeItem("token");
    }
    // getToken shares an in-flight sign-up across concurrent failed requests.
    // Keep progress, vocabulary, preferences and drafts in the existing store.
    const {token} = await initCredentials(rejectedToken);
    return token;
}

setInterval(() => {
    emit("refreshAccount")
}, 5000);

/* todo:
- overall accuracy redesign (header mode) DONE
- marathon progress bar DONE

- job to change marathon status DONE
- assign rules DONE
- modal on marathon fail (only once on active session) DONE
- modal on marathon completion (only once on active session) DONE

- email on marathon start DONE
- email on marathon fail DONE
- email on marathon completion DONE

- add product to prod
- add product limitation to automatic promo code on prod before releasing marathon
- update ToU for marathons DONE

- trainer redesign
- trainer result redesign

- add a progress bar to the rule page
- add ordering in the rules table
- add email/number input type and enter
 */
