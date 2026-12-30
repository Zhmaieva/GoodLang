import React, {useEffect, useRef, useState} from 'react';
import {ActivityIndicator, Alert, Linking, Platform, Pressable, ScrollView, TextInput, View} from 'react-native';
import {Body, Button, Card, ErrorMessage, Icon, Row, Sheet} from '../components/ui';
import {colors as c, fonts} from '../theme';
import {languages} from '../services/languages.mjs';
import content from '../generated/content.json';
const openExternal = async (url, browser) => {
    const parsed = new URL(url);
    if (!['https:', 'mailto:'].includes(parsed.protocol)) throw new Error('This link could not be opened safely.');
    if (browser && parsed.protocol === 'https:') await browser(url); else await Linking.openURL(url);
};
export function SettingsSheet({state, controller, onModal, onClose}) {
    const account = state.account, language = languages.find(item => item.locale === state.locale)?.name || 'Language';
    return <Sheet variant="settings" title="Settings" onClose={onClose}>
        <Row compact title="Language" value={language} onPress={() => onModal('language')} />
        <Row compact title="Current plan" value={['paid','attention'].includes(account?.status) ? account?.canManageSubscription ? 'Monthly subscription' : 'Paid access' : 'Free plan'} onPress={() => onModal('plan')} />
        <Row compact title={account?.email ? 'Change email' : 'Email'} value={account?.email || 'Sign in'} accent={!account?.email} onPress={() => onModal('email')} />
        <Row compact title="Legal" onPress={() => onModal('legal')} last />
        {state.accountError && <View style={{gap: 10, paddingTop: 12}}>
            <ErrorMessage>{state.accountError}</ErrorMessage>
            <Button secondary onPress={() => controller.refreshAccount()}>Refresh account</Button>
        </View>}
        {!!account?.email && <Pressable accessibilityRole="button" onPress={() => Alert.alert('Log out?', 'Your progress remains saved for this account.', [
            {text: 'Cancel', style: 'cancel'}, {text: 'Log out', onPress: () => controller.signOut().catch(error => Alert.alert('Could not log out', error.message))},
        ])} style={{minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8}}>
            <Icon name="log-out-outline" size={23} color={c.muted} /><Body ui muted style={{fontSize: 14}}>Log out</Body></Pressable>}
    </Sheet>;
}
export function EmailSheet({state, api, controller, onClose, draft, onDocument}) {
    const changing = Boolean(state.account?.email);
    const [stage, setStage] = useState(draft?.stage || (changing ? 'current' : 'email')), [email, setEmail] = useState(draft?.email ?? state.account?.email ?? ''),
        [code, setCode] = useState(draft?.code || ''), [changeToken, setChangeToken] = useState(draft?.changeToken || ''), [busy, setBusy] = useState(false),
        [error, setError] = useState(''), [needsTerms, setNeedsTerms] = useState(draft?.needsTerms || false), [termsAccepted, setTermsAccepted] = useState(draft?.termsAccepted || false);
    const isCode = stage === 'code' || stage === 'current';
    const shouldAutoFocus = isCode || stage === 'newEmail';
    const codeInput = useRef(null), verifying = useRef(false), lastAutomaticCode = useRef(draft?.code || '');
    const [focused, setFocused] = useState(false);
    const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
    useEffect(() => {if (shouldAutoFocus && !busy) codeInput.current?.focus();}, [shouldAutoFocus, busy, stage]);
    useEffect(() => {
        if (!changing || draft) return;
        let active = true;
        setBusy(true);
        api.sendCode({email: state.account.email}).catch(failure => active && setError(failure.message))
            .finally(() => active && setBusy(false));
        return () => {active = false;};
    }, []);
    async function send() {
        if (busy) return;
        setError('');
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {setError('Enter a valid email address.'); return;}
        setBusy(true);
        try {await api.sendCode({email: email.trim(), ...(changeToken && {changeToken})}); lastAutomaticCode.current = ''; setCode(''); setStage('code');}
        catch (failure) {setError(failure.message);} finally {setBusy(false);}
    }
    async function verify() {
        if (busy || verifying.current || code.length !== 6 || (needsTerms && !termsAccepted)) return;
        verifying.current = true;
        setError(''); setBusy(true);
        try {
            const result = await controller.signIn({email: email.trim(), code, termsAccepted, ...(stage === 'current' && {emailChangeStep: 'current'})});
            if (result.currentEmailVerified) {setChangeToken(result.changeToken); setEmail(''); setCode(''); setStage('newEmail');}
            else if (result.mustAcceptTerms) {lastAutomaticCode.current = ''; setNeedsTerms(true);}
            else onClose();
        } catch (failure) {setError(failure.message);} finally {verifying.current = false; setBusy(false);}
    }
    useEffect(() => {
        if (isCode && code.length === 6 && !busy && (!needsTerms || termsAccepted) && lastAutomaticCode.current !== code) {
            lastAutomaticCode.current = code;
            void verify();
        }
    }, [isCode, code, busy, needsTerms, termsAccepted]);
    const readDocument = document => {if (!busy) onDocument(document, {stage, email, code, changeToken, needsTerms, termsAccepted});};
    const changeStep = stage === 'current' ? 1 : stage === 'newEmail' ? 2 : 3;
    const fieldLabel = changing ? stage === 'current' ? 'Code from current email' : isCode ? 'Code from new email' : 'New email address' : isCode ? 'Email code' : 'Email';
    const description = changing
        ? stage === 'current' ? `First, confirm your current email with the 6-digit code sent to:\n${email}\nThen you can enter your new address.`
            : isCode ? `Enter the 6-digit code sent to your new email:\n${email}\nYour email will change after confirmation.`
                : 'Your current email is confirmed. Enter the new address you want to use for GoodLang.'
        : isCode ? `Enter the 6-digit code sent to\n${email}` : "We'll email you a 6-digit code. No password needed.";
    const actionLabel = changing ? stage === 'current' ? 'Confirm and continue' : isCode ? 'Save new email' : 'Send code to new email' : isCode ? 'Sign in' : 'Send code';
    return <Sheet variant="auth" title={changing ? 'Change email' : isCode ? 'Check your email' : 'Sign in to GoodLang'} onClose={onClose} busy={busy} footer={<Button busy={busy} disabled={isCode ? code.length !== 6 || (needsTerms && !termsAccepted) : !validEmail} onPress={isCode ? verify : send}>
            {busy ? 'Please wait…' : actionLabel}</Button>}>
        {changing && <Body ui weight="semibold" style={{fontSize: 12, color: c.accent}}>Step {changeStep} of 3 · {changeStep === 1 ? 'Confirm current email' : changeStep === 2 ? 'Enter new email' : 'Confirm new email'}</Body>}
        <Body ui muted style={{fontSize: 14}}>{description}</Body>
        <Body ui weight="semibold" style={{fontSize: 13, marginTop: 6, marginBottom: -8}}>{fieldLabel}</Body>
        <View style={{borderWidth: 3, borderColor: focused ? '#e5ebdf' : 'transparent', borderRadius: 15, marginHorizontal: -3}}>
        <TextInput ref={codeInput} key={isCode ? 'code' : 'email'} autoFocus={shouldAutoFocus} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} testID={isCode ? 'email-code' : 'email-address'} accessibilityLabel={isCode ? 'Six-digit email code' : 'Email address'}
            value={isCode ? code : email} onChangeText={text => {
                if (!isCode) {setEmail(text); return;}
                const next = text.replace(/\D/g, '').slice(0, 6);
                if (next.length < 6) lastAutomaticCode.current = '';
                setCode(next);
            }}
            placeholder={isCode ? '••••••' : 'name@example.com'} placeholderTextColor={c.muted} keyboardType={isCode ? 'number-pad' : 'email-address'}
            autoCapitalize="none" autoCorrect={false} autoComplete={isCode ? Platform.OS === 'android' ? 'sms-otp' : 'one-time-code' : 'email'}
            textContentType={isCode ? 'oneTimeCode' : 'emailAddress'} maxLength={isCode ? 6 : 254} editable={!busy} returnKeyType={isCode ? 'default' : 'done'}
            onSubmitEditing={isCode ? verify : send} style={{borderWidth: 1, borderColor: focused ? c.accent : c.border, padding: 17, borderRadius: 12, minHeight: 48,
                color: c.text, fontFamily: fonts.ui, fontSize: isCode ? 25 : 16, letterSpacing: isCode ? 7 : 0, textAlign: isCode ? 'center' : 'left'}} /></View>
        {needsTerms && <><Pressable accessibilityRole="checkbox" accessibilityState={{checked: termsAccepted}} onPress={() => setTermsAccepted(!termsAccepted)}
            style={{flexDirection: 'row', gap: 10, alignItems: 'center', minHeight: 44}}>
            <Icon name={termsAccepted ? 'checkbox-outline' : 'square-outline'} color={c.accent} /><Body ui style={{flex: 1, fontSize: 14}}>I accept the Terms of Service and Privacy Policy.</Body></Pressable>
            <Pressable accessibilityRole="link" onPress={() => readDocument('terms')} style={{minHeight: 44, justifyContent: 'center'}}><Body ui style={{fontSize: 14, color: c.accent}}>Read terms and privacy</Body></Pressable></>}
        <ErrorMessage>{error}</ErrorMessage>

        {!changing && !isCode && <Body ui muted style={{fontSize: 12, lineHeight: 19, textAlign: 'center'}}>
            By continuing you agree to the <Body ui muted accessibilityRole="link" onPress={() => readDocument('terms')} style={{fontSize: 12, textDecorationLine: 'underline'}}>Terms</Body> and <Body ui muted accessibilityRole="link" onPress={() => readDocument('privacy')} style={{fontSize: 12, textDecorationLine: 'underline'}}>Privacy Policy</Body>.
        </Body>}
        {stage === 'current' ? <Pressable accessibilityRole="button" disabled={busy} style={{minHeight: 44, justifyContent: 'center'}} onPress={() => {setError(''); setBusy(true); api.sendCode({email}).catch(failure => setError(failure.message)).finally(() => setBusy(false));}}><Body ui style={{fontSize: 14, color: c.accent}}>Resend code</Body></Pressable>
            : isCode && <Pressable accessibilityRole="button" disabled={busy} onPress={() => {setStage(changing ? 'newEmail' : 'email'); setCode(''); setError('');}} style={{minHeight: 44, justifyContent: 'center'}}>
                <Body ui style={{fontSize: 14, color: c.accent}}>Use a different email</Body></Pressable>}
    </Sheet>;
}
function SettingsPage({children, footer}) {
    return <View style={{flex: 1, backgroundColor: c.surface}}>
        <ScrollView contentContainerStyle={{padding: 20, gap: 18, width: '100%', maxWidth: 760, alignSelf: 'center'}} showsVerticalScrollIndicator={false}>{children}</ScrollView>
        {footer && <View style={{padding: 20, borderTopWidth: 1, borderColor: c.border}}>{footer}</View>}
    </View>;
}
export function PlanScreen({state, api, onSignIn, browser, onRefresh, onDocument}) {
    const paid = ['paid','attention'].includes(state.account?.status), canManage = paid && state.account?.canManageSubscription === true, [busy, setBusy] = useState(false), [error, setError] = useState('');
    const apple = Platform.OS === 'ios' && api.appleBilling === true;
    const [product, setProduct] = useState(null), [notice,setNotice] = useState(''), [productAttempt,setProductAttempt] = useState(0);
    useEffect(() => {
        let active = true;
        if (apple && !paid) {
            setError('');
            api.appleProductDetails().then(value => {if (active) setProduct(value);})
                .catch(failure => {if (active) setError(failure.message);});
        }
        return () => {active = false;};
    }, [apple,paid,api,productAttempt]);
    async function manage() {
        setBusy(true); setError('');
        try {
            if (apple && state.account?.paymentProvider === 'apple') await api.appleManage();
            else {const response = await api.managePlan(); if (!response.url) throw new Error('Subscription management is unavailable.'); await openExternal(response.url, browser);}
        }
        catch {setError('We couldn’t open billing management. Try again, or contact goodlang.app@gmail.com for help.');} finally {setBusy(false);}
    }
    const amount = state.account?.promo?.discountedPrice;
    const price = apple ? product?.displayPrice : amount != null && Number.isFinite(Number(amount)) ? `$${Number(amount).toFixed(2)}` : null;
    async function subscribe() {
        if (busy) return;
        setBusy(true); setError('');
        try {
            if (apple) {
                const result = await api.appleSubscribe();
                if (result.pending) setNotice('Awaiting Apple’s approval. Your plan updates after payment is verified.');
                if (!result.cancelled) await onRefresh?.();
                return;
            }
            const result = await api.subscribe({promoCode: state.account?.promo?.promoCode || undefined});
            if (!result.url) throw new Error('Checkout is unavailable. Try again later.');
            await openExternal(result.url, browser); await onRefresh?.();
        } catch (failure) {setError(failure.message);} finally {setBusy(false);}
    }
    async function restore() {
        if (busy) return;
        setBusy(true); setError(''); setNotice('');
        try {
            const result = await api.appleRestore(); await onRefresh?.();
            setNotice(result.restored ? 'Your App Store purchases have been restored.' : 'No active subscription was found for this Apple Account.');
        } catch (failure) {setError(failure.message);} finally {setBusy(false);}
    }
    if (state.accountRefreshing) return <SettingsPage><View testID="plan-loading" style={{padding: 24, gap: 14, alignItems: 'center'}}>
        <ActivityIndicator color={c.accent} /><Body ui muted>Checking your plan…</Body>
    </View></SettingsPage>;
    if (!state.account?.status) return <SettingsPage><Body ui muted>We couldn’t load your plan.</Body><Button secondary onPress={onRefresh}>Try again</Button></SettingsPage>;
    return <SettingsPage footer={<Button busy={busy} disabled={!paid && Boolean(state.account?.email) && !price} onPress={paid ? canManage ? manage : () => openExternal('mailto:goodlang.app@gmail.com?subject=GoodLang%20billing').catch(() => setError('Email goodlang.app@gmail.com for help.')) : state.account?.email ? subscribe : onSignIn}>
        {paid ? canManage ? 'Manage subscription' : 'Contact support' : state.account?.email ? 'Subscribe monthly' : 'Sign in to subscribe'}</Button>}>
        <Card style={{padding: 22, gap: 12, borderColor: paid ? c.accentBorder : c.border, backgroundColor: paid ? c.accentSoft : c.background}}>
            <Icon name={paid ? 'checkmark-circle-outline' : 'card-outline'} size={29} color={c.accent} />
            <Body weight="bold" style={{fontSize: 25}}>{paid ? canManage ? 'Monthly subscription' : 'Paid access' : 'Free plan'}</Body>
            <Body ui muted style={{fontSize: 14}}>{paid ? 'Your paid access is active on this account.' : 'Try translation practice and get feedback on your answers.'}</Body>
        </Card>
        {!paid && <Card style={{padding: 20, gap: 12, borderColor: c.accentBorder}}>
            <Body weight="bold" style={{fontSize: 23}}>Monthly subscription</Body>
            <Body ui style={{fontSize: 20}}>{price ? `${price} / month` : 'Price unavailable'}</Body>
            <Body ui muted>Unlimited practice · Cloud progress saving · Cancel anytime</Body>
            {!price && <Button secondary onPress={apple ? () => setProductAttempt(value => value + 1) : onRefresh}>Refresh price</Button>}
        </Card>}
        <Body ui muted style={{fontSize: 14}}>{paid ? canManage ? state.account?.paymentProvider === 'apple' ? 'Manage renewal and cancellation in your Apple Account subscriptions.' : 'Manage your billing details and subscription in the billing portal.' : 'For questions about billing or cancellation, contact GoodLang support.'
            : apple ? 'Payment is charged to your Apple Account. Your subscription renews monthly unless you cancel at least 24 hours before the current period ends. Manage or cancel in your Apple Account settings.'
                : 'Choose your subscription here. Card details are entered in secure Stripe Checkout. Your plan updates after payment is confirmed.'}</Body>
        {apple && <>
            <Button secondary disabled={busy} onPress={state.account?.email ? restore : onSignIn}>Restore purchases</Button>
            <Row title="Privacy Policy" onPress={() => onDocument?.('privacy')} />
            <Row title="Terms of Service" onPress={() => onDocument?.('terms')} last />
        </>}
        {!!notice && <Body ui muted>{notice}</Body>}
        <ErrorMessage>{error}</ErrorMessage>
    </SettingsPage>;
}
export function LegalScreen({document = 'legal', onDocument}) {
    const [error, setError] = useState('');
    const sections = document === 'privacy' ? content.privacy : document === 'terms' ? content.terms : null;
    return <SettingsPage>
        {sections ? sections.map((section, index) => <View key={index} style={{gap: 10}}><Body weight="bold" style={{fontSize: 20}}>{section.title}</Body>
            {section.paragraphs.map((text, paragraph) => <Body key={paragraph} ui muted selectable style={{fontSize: 14, lineHeight: 23}}>{text}</Body>)}</View>)
            : document === 'licenses' ? (content.licenses || []).map(item => <View key={item.name} style={{gap: 10}}><Body weight="bold" style={{fontSize: 21}}>{item.name}</Body><Body ui selectable muted style={{fontSize: 12, lineHeight: 19}}>{item.text}</Body></View>)
                : <><Row title="Privacy Policy" onPress={() => onDocument('privacy')} /><Row title="Terms of Service" onPress={() => onDocument('terms')} />
                    <Row title="Request data deletion" description="Contact GoodLang by email" onPress={() => openExternal('mailto:goodlang.app@gmail.com?subject=GoodLang%20data%20deletion%20request').catch(failure => setError(failure.message))} />
                    <Row title="Open-source licenses" onPress={() => onDocument('licenses')} last /></>}
        <ErrorMessage>{error}</ErrorMessage>
    </SettingsPage>;
}
