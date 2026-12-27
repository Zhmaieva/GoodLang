import test from 'node:test';
import assert from 'node:assert/strict';
import {checkoutPresentation} from '../core/checkoutPresentation.js';
test('native checkout uses a hosted session while web keeps embedded checkout',()=>{
 const mobile=checkoutPresentation('native','https://goodlang.app');
 assert.equal(mobile.ui_mode,'hosted');assert.equal(mobile.return_url,undefined);
 assert.equal(mobile.success_url,'https://goodlang.app/payment/success?session_id={CHECKOUT_SESSION_ID}');
 assert.equal(mobile.cancel_url,'https://goodlang.app/');
 assert.deepEqual(checkoutPresentation(undefined,'https://goodlang.app'),{ui_mode:'embedded',return_url:'https://goodlang.app/payment/success'});
});
