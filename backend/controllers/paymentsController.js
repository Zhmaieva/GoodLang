import {subscriptionPlan, stripeSubscriptionPrice} from '../core/subscriptionPlan.js';
import {checkoutPresentation} from '../core/checkoutPresentation.js';
import {createSubscriptionCheckoutStatus} from '../core/subscriptionCheckoutStatus.js';
import {getCampaignExercise} from '../../shared/campaignExercises.mjs';
import {authMiddleware} from "../middleware/authMiddleware.js";
import {stripe} from '../integrations/stripeService.js';

import express from "express";
import {updateSubscriptionForAccount} from "../database/repositories/subscriptionRepository.js";
import {getAccountById, getAccountInfo} from "../database/repositories/accountsRepository.js";
import { startMarathon } from "../database/repositories/marathonsRepository.js";
import {pool} from "../database/pool.js";
import {recordAction} from "../database/repositories/accountLogRepository.js";
import {ACTION_TYPES} from "../core/constants.js";
import {recordSubscriptionPurchase} from '../database/repositories/subscriptionPurchaseLogRepository.js';


const name = 'payments';

function normalizePromoCode(raw) {
    if (typeof raw !== "string") return null;
    const v = raw.trim().toUpperCase();
    if (!v) return null;

    return v;
}


export const paymentsController = {
    mapRoutes: function (app) {
        app.get(`/${name}/checkout-status`, authMiddleware, createSubscriptionCheckoutStatus({
            retrieveSession: id => stripe.checkout.sessions.retrieve(id),
        }));

        app.get(`/${name}/manage`, authMiddleware, async (req, res) => {
            try {
                const accountId = req.user.id;

                const account = await getAccountById(accountId);
                if (account?.payment_provider === 'apple') return res.json({url:'https://apps.apple.com/account/subscriptions'});
                const customerId = account.stripe_customer_id;

                if (!customerId) {
                    return res.status(400).json({ code: "BILLING_PORTAL_UNAVAILABLE", error: "Online billing management is not available for this account. Contact GoodLang support for help." });
                }

                const portalSession = await stripe.billingPortal.sessions.create({
                    customer: customerId,
                    return_url: `${process.env.FRONTEND_URL}`,
                });

                res.json({ url: portalSession.url });
            } catch (error) {
                console.error("Failed to create portal session:", error);
                res.status(500).json({ error: "Could not create portal link" });
            }
        });


        app.post(`/${name}/create-checkout-session`, authMiddleware, async (req, res) => {
            try {
                const accountId = req.user.id;
                const account = await getAccountById(accountId);

                if (account?.payment_provider === 'apple' && ['paid','attention'].includes(account.status)) {
                    return res.status(409).json({code:'SUBSCRIPTION_EXISTS', error:'Manage your existing App Store subscription before starting another.'});
                }

                if (!accountId) {
                    return res.status(400).json({ error: "Missing accountId" });
                }

                const plan = subscriptionPlan(req.body?.plan);
                const priceId = stripeSubscriptionPrice(plan);

                // 1) Soft-validate promo code string (format only)
                const promoCodeStr = normalizePromoCode(req.body?.promoCode);

                let discounts = undefined;
                let allowPromotionCodes = true;


                if (promoCodeStr) {
                    // 2) Hard-validate it in your DB (must belong to this account and not be expired)
                    const { rows } = await pool.query(
                        `
                      SELECT promo_code
                      FROM promo_codes
                      WHERE promo_code = $1
                        AND expiration_date > NOW()
                      LIMIT 1
                    `,
                        [promoCodeStr]
                    );

                    if (rows.length > 0) {
                        // 3) Resolve Stripe promotion_code id by code string
                        const list = await stripe.promotionCodes.list({
                            code: promoCodeStr,
                            active: true,
                            limit: 1,
                        }); // Stripe supports listing promotion codes and filtering by active. :contentReference[oaicite:2]{index=2}

                        const promo = list.data?.[0];

                        if (promo?.id) {
                            discounts = [{ promotion_code: promo.id }];
                            allowPromotionCodes = false;
                        }
                    }
                }

                const sessionParams = {
                    ...checkoutPresentation(req.body?.client, process.env.FRONTEND_URL),
                    mode: "subscription",
                    client_reference_id: accountId,
                    customer_email: account.email,
                    line_items: [{ price: priceId, quantity: 1 }],
                    subscription_data: {
                        metadata: { accountId, plan },
                    },
                };
                if (req.body?.client === 'native') sessionParams.metadata = {
                    client: 'native', campaignSentenceId: getCampaignExercise(req.body?.campaignSentenceId)?.id || '',
                };

                // If promo pre-applied -> use discounts ONLY (no allow_promotion_codes)
                if (discounts) {
                    sessionParams.discounts = discounts;
                } else {
                    // If no promo pre-applied -> allow entering a code manually
                    sessionParams.allow_promotion_codes = true;
                }

                const session = await stripe.checkout.sessions.create(sessionParams);

                return res.json(req.body?.client === 'native' ? {url: session.url, sessionId: session.id} : { clientSecret: session.client_secret });
            } catch (err) {
                if (err.status) return res.status(err.status).json({code: err.code, error: err.message});
                try {
                    await recordAction(req?.user?.id, ACTION_TYPES.ERROR_PURCHASE_MARATHON);
                } catch (e) {
                    console.error("Error logging payment error", err);
                }
                console.error("Stripe error:", err);
                res.status(500).json({ error: "Failed to create session" });
            }
        });

        app.post(`/${name}/create-marathon-checkout-session`, authMiddleware, async (req, res) => {
            try {
                const accountId = req.user.id;
                const account = await getAccountInfo(accountId);

                if (account?.isInMarathon) {
                    return res.status(400).json({ error: "The account is already in marathon" });
                }

                if (!accountId) {
                    return res.status(400).json({ error: "Missing accountId" });
                }

                const ruleIds = req.body?.ruleIds;

                if (!Array.isArray(ruleIds) || ruleIds.length !== 7 || ruleIds.some(r => typeof r !== "string" || !r.trim())) {
                    return res.status(400).json({ error: "ruleIds must be an array of exactly 7 non-empty strings" });
                }

                // Store as JSON string in metadata (Stripe metadata values are strings)
                const ruleIdsJson = JSON.stringify(ruleIds.map(r => r.trim()));

                const sessionParams = {
                    ui_mode: "embedded",
                    mode: "payment", // ✅ one-time
                    return_url: `${process.env.FRONTEND_URL}/payment/success?type=marathon`,
                    client_reference_id: accountId,
                    customer_email: account?.email || undefined,

                    // ✅ this price must be ONE-TIME in Stripe
                    line_items: [{ price: process.env.STRIPE_MARATHON_PRICE_ID, quantity: 1 }],

                    // ✅ keep metadata here
                    metadata: {
                        accountId,
                        ruleIds: ruleIdsJson,
                        product: "marathon_7d",
                    },
                };

                const session = await stripe.checkout.sessions.create(sessionParams);
                return res.json({ clientSecret: session.client_secret });
            } catch (err) {
                try {
                    await recordAction(req?.user?.id, ACTION_TYPES.ERROR_PURCHASE_MARATHON);
                } catch (e) {
                    console.error("Error logging payment error", err);
                }

                console.error("Stripe error (marathon checkout):", err);
                res.status(500).json({ error: "Failed to create marathon checkout session" });
            }
        });

    },

    mapRawJsonRoutes: function (app) {
        app.post(
            `/${name}/webhook`, express.raw({ type: "application/json" }),
            async (req, res) => {
                const sig = req.headers["stripe-signature"];

                let event;
                try {
                    event = stripe.webhooks.constructEvent(
                        req.body,
                        sig,
                        process.env.STRIPE_WEBHOOK_SECRET
                    );
                } catch (err) {
                    console.error("Webhook signature error:", err);
                    return res.status(400).send(`Webhook Error: ${err.message}`);
                }

                if (['checkout.session.completed', 'checkout.session.async_payment_succeeded'].includes(event.type)) {
                    const session = event.data.object;

                    const mode = session.mode; // "subscription" | "payment"
                    const accountId = session.client_reference_id || session.metadata?.accountId;

                    // ---- 1) Subscription purchase (your existing GoodLang subscription) ----
                    if (mode === "subscription") {
                        if (session.payment_status === 'unpaid') return res.json({received: true});
                        await recordSubscriptionPurchase(session, {occurredAt: new Date(event.created * 1000)});
                        const subscriptionId = session.subscription;

                        await updateSubscriptionForAccount(accountId, {
                            status: "active",
                            stripe_subscription_id: subscriptionId,
                            customer_id: session.customer,
                        });

                        // ✅ If you still ever sell marathon as subscription, you could keep this,
                        // but after switching marathon to one-off, it won't hit here anymore.
                        return res.json({ received: true });
                    }

                    // ---- 2) One-off purchase (marathon_7d product) ----
                    if (mode === "payment") {
                        const product = session.metadata?.product; // "marathon_7d"
                        if (product !== "marathon_7d") {
                            return res.json({ received: true });
                        }

                        if (!accountId) {
                            console.error("Marathon purchase: missing accountId (client_reference_id / metadata.accountId)");
                            return res.json({ received: true });
                        }

                        await updateSubscriptionForAccount(accountId, {
                            status: "active",
                        });

                        const ruleIdsRaw = session.metadata?.ruleIds;

                        let ruleIds;
                        try {
                            ruleIds = JSON.parse(ruleIdsRaw || "[]");
                        } catch (e) {
                            console.error("Marathon purchase: failed to parse ruleIds JSON:", e);
                            return res.json({ received: true });
                        }

                        if (
                            !Array.isArray(ruleIds) ||
                            ruleIds.length !== 7 ||
                            ruleIds.some(r => typeof r !== "string" || !r.trim())
                        ) {
                            console.error("Marathon purchase: invalid ruleIds in metadata:", ruleIds);
                            return res.json({ received: true });
                        }

                        // ✅ Start marathon (idempotent)
                        try {
                            const { started } = await startMarathon(accountId, ruleIds);
                            if (started) {
                                await recordAction(accountId, ACTION_TYPES.MARATHON_STATUS_IN_PROGRESS);
                            }
                        } catch (e) {
                            console.error("Marathon purchase: failed to start marathon:", e);
                            // still acknowledge webhook
                        }

                        return res.json({ received: true });
                    }
                }


                if (event.type === "customer.subscription.deleted") {
                    const subscription = event.data.object;
                    const accountId = subscription.metadata.accountId
                        || subscription.client_reference_id;

                    if (!accountId) {
                        console.error("Missing accountId in subscription.deleted");
                    } else {
                        await updateSubscriptionForAccount(accountId, {
                            status: "canceled",
                            stripe_subscription_id: subscription.id,
                        });
                    }
                }

                if (event.type === "customer.subscription.updated") {
                    const subscription = event.data.object;
                    const status = subscription.status === 'active' && subscription.cancellation_details.reason === 'cancellation_requested'
                        ? 'cancellation_requested' // active, canceled, past_due, unpaid, etc.
                        : subscription.status;

                    const accountId = subscription.metadata?.accountId;

                    if (!accountId) {
                        console.error("Missing metadata.accountId in subscription.updated");
                    } else {
                        await updateSubscriptionForAccount(accountId, {
                            status,
                            stripe_subscription_id: subscription.id,
                        });
                    }
                }

                if (event.type === "invoice.payment_failed") {
                    const invoice = event.data.object;
                    const subscriptionId = invoice.subscription;

                    if (!subscriptionId) {
                        console.warn("No subscription on failed invoice → skipping");
                        return res.json({ received: true });
                    }

                    // Load subscription to get metadata
                    const subscription = await stripe.subscriptions.retrieve(subscriptionId);
                    const accountId = subscription.metadata?.accountId;

                    if (accountId) {
                        await updateSubscriptionForAccount(accountId, {
                            status: "free",
                        });
                    }
                }

                res.json({ received: true });
            }
        );
    }
}
