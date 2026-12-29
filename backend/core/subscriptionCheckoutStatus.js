import {getCampaignExercise} from '../../shared/campaignExercises.mjs';

// Stripe charge amounts use two decimal places except these currencies.
// ISK and UGX retain two-decimal API representations for compatibility.
const zeroDecimal = new Set(['bif','clp','djf','gnf','jpy','kmf','krw','mga','pyg','rwf','vnd','vuv','xaf','xof','xpf']);
export function getSubscriptionCheckoutPurchase(session) {
    if (session?.mode !== 'subscription' || session.status !== 'complete' || session.payment_status !== 'paid'
        || !session.subscription || !/^cs_[A-Za-z0-9_]{1,250}$/.test(session.id || '')
        || !Number.isSafeInteger(session.amount_total) || session.amount_total <= 0
        || !/^[a-z]{3}$/.test(session.currency || '')) return null;
    return {id: session.id, amount: session.amount_total / (zeroDecimal.has(session.currency) ? 1 : 100),
        currency: session.currency.toUpperCase(), sentenceId: getCampaignExercise(session.metadata?.campaignSentenceId)?.id || null};
}
export function createSubscriptionCheckoutStatus({retrieveSession}) {
    return async (req, res) => {
        const id = req.query?.session_id;
        if (typeof id !== 'string' || !/^cs_[A-Za-z0-9_]{1,250}$/.test(id)) {
            return res.status(400).json({code: 'INVALID_CHECKOUT_SESSION', error: 'Invalid checkout session.'});
        }
        try {
            const session = await retrieveSession(id);
            if (!req.user?.id || String(session.client_reference_id) !== String(req.user.id)
                || session.mode !== 'subscription' || session.metadata?.client !== 'native') {
                return res.status(404).json({code: 'CHECKOUT_NOT_FOUND', error: 'Checkout session not found.'});
            }
            res.set?.('Cache-Control', 'no-store');
            if (session.status === 'expired') return res.json({status: 'expired'});
            if (session.status !== 'complete' || session.payment_status === 'unpaid') return res.json({status: 'pending'});
            if (session.payment_status === 'no_payment_required' || session.amount_total === 0) return res.json({status: 'no_payment'});
            const purchase = getSubscriptionCheckoutPurchase(session);
            return res.json(purchase ? {status: 'paid', purchase} : {status: 'pending'});
        } catch (error) {
            return res.status(error.code === 'resource_missing' ? 404 : 502).json({
                ...(error.code === 'resource_missing' && {code: 'CHECKOUT_NOT_FOUND'}),
                error: 'Could not verify checkout. Try again later.',
            });
        }
    };
}
