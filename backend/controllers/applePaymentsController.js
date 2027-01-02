import {authMiddleware} from '../middleware/authMiddleware.js';
import {appleProductId, appleProductIds, appleBillingError} from '../core/appleSubscription.js';
import {getAppleStoreGateway} from '../integrations/appleStoreService.js';
import {applyAppleSubscription, createApplePurchaseIntent} from '../database/repositories/appleSubscriptionRepository.js';
import {USD_MONTHLY_SUBSCRIPTION_PRICE, USD_YEARLY_SUBSCRIPTION_PRICE} from '../../shared/subscriptionPricing.mjs';

const signedInput = value => {
    if (typeof value !== 'string' || value.length > 50000 || value.split('.').length !== 3) {
        throw appleBillingError('APPLE_SIGNED_DATA_REQUIRED', 'A signed App Store transaction is required.');
    }
    return value;
};
const sendError = (res, error) => res.status(error.status || 502).json({code: error.code || 'APPLE_VERIFICATION_UNAVAILABLE',
    error: error.status ? error.message : 'App Store verification is temporarily unavailable. Please try again.'});
export const applePaymentsController = {
    mapRoutes(app) {
        app.get('/payments/apple/product', authMiddleware, (_req, res) => {
            // StoreKit retrieves the price directly from Apple; verification credentials
            // are needed when creating/verifying a purchase, not for the public catalog.
            res.json({productId: appleProductId(), billingPeriod: 'month', usdPrice:USD_MONTHLY_SUBSCRIPTION_PRICE,
                restoreProductIds: appleProductIds(),
                products: [
                    {plan: 'monthly', productId: appleProductId('monthly'), billingPeriod: 'month', usdPrice: USD_MONTHLY_SUBSCRIPTION_PRICE},
                    {plan: 'yearly', productId: appleProductId('yearly'), billingPeriod: 'year', usdPrice: USD_YEARLY_SUBSCRIPTION_PRICE},
                ]});
        });
        app.post('/payments/apple/intent', authMiddleware, async (req,res) => {
            try {
                const productId = appleProductId(req.body?.plan);
                getAppleStoreGateway();
                res.json(await createApplePurchaseIntent(req.user.id, productId, req.body?.campaignSentenceId));
            } catch (error) {sendError(res,error);}
        });
        app.post('/payments/apple/verify', authMiddleware, async (req,res) => {
            try {
                const gateway = getAppleStoreGateway();
                const tx = await gateway.verify(signedInput(req.body?.signedTransactionInfo));
                const result = await applyAppleSubscription(await gateway.current(tx), {expectedAccountId:req.user.id,purchaseTransaction:tx});
                res.json({verified:true,...result});
            } catch (error) {sendError(res,error);}
        });
        // Authentication is Apple's signature, not a GoodLang account token.
        app.post('/payments/apple/notifications', async (req,res) => {
            try {
                const gateway = getAppleStoreGateway();
                const notification = await gateway.notification(signedInput(req.body?.signedPayload));
                if (notification.notificationType === 'TEST') return res.json({received:true});
                if (notification.data?.signedTransactionInfo) {
                    const tx = await gateway.verify(notification.data.signedTransactionInfo);
                    await applyAppleSubscription(await gateway.current(tx), {purchaseTransaction:tx});
                }
                res.json({received:true});
            } catch (error) {sendError(res,error);}
        });
    },
};
