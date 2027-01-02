import SubscriptionPlans from "../components/SubscriptionPlans.jsx";
import {subscriptionLabel, DEFAULT_SUBSCRIPTION_PLAN} from "../../../resources/subscriptionPlans.mjs";
import React, {useEffect, useRef, useState} from 'react';
import {ActivityIndicator, Alert, Keyboard, Linking, Platform, Pressable, ScrollView, TextInput, View} from 'react-native';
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
        <Row compact title={account?.status === 'free' ? 'Upgrade plan' : 'Current plan'} value={['paid','attention'].includes(account?.status) ? subscriptionLabel(account) : 'Free plan'} onPress={() => onModal('plan')} />
        <Row compact title={account?.email ? 'Change email' : 'Email'} value={account?.email || 'Sign in'} valueAction={!account?.email} onPress={() => onModal('email')} />
        <Row compact title="Legal" onPress={() => onModal('legal')} last />
        {state.accountError && <View style={{gap: 10, paddingTop: 12}}>
            <ErrorMessage>{state.accountError}</ErrorMessage>
            <Button secondary onPress={() => controller.refreshAccount()}>Refresh account</Button>
        </View>}
        {!!account?.email && <Button testID="settings-log-out" onPress={() => Alert.alert('Log out?', 'Your progress remains saved for this account.', [
            {text: 'Cancel', style: 'cancel'}, {text: 'Log out', onPress: () => controller.signOut().catch(error => Alert.alert('Could not log out', error.message))},
        ])} style={{marginTop: 16}}>Log out</Button>}
    </Sheet>;
}
function RegistrationTermsSheet({busy, error, onAccept, onReject}) {
    return <Sheet variant="auth" title="Terms of Use and Privacy Policy" dismissible={false} busy={busy}
        footer={<><ErrorMessage>{error}</ErrorMessage>
            <Button busy={busy} onPress={onAccept}>Accept and continue</Button>
            <Button secondary disabled={busy} onPress={onReject}>Reject</Button></>}>
        {[['Terms of Use', content.terms], ['Privacy Policy', content.privacy]].map(([title, sections]) => <View key={title} style={{gap: 16}}>
            <Body weight="bold" accessibilityRole="header" style={{fontSize: 23}}>{title}</Body>
            {sections.map((section, index) => <View key={index} style={{gap: 10}}>
                <Body weight="bold" style={{fontSize: 19}}>{section.title}</Body>
                {section.paragraphs.map((text, paragraph) => <Body key={paragraph} ui muted selectable style={{fontSize: 14, lineHeight: 23}}>{text}</Body>)}
            </View>)}
        </View>)}
    </Sheet>;
}
export function EmailSheet({state, api, controller, onClose, draft}) {
    const changing = Boolean(state.account?.email);
    const [stage, setStage] = useState(draft?.stage || (changing ? 'current' : 'email')), [email, setEmail] = useState(draft?.email ?? state.account?.email ?? ''),
        [code, setCode] = useState(draft?.code || ''), [changeToken, setChangeToken] = useState(draft?.changeToken || ''), [busy, setBusy] = useState(false),
        [error, setError] = useState(''), [needsTerms, setNeedsTerms] = useState(false);
    const isCode = stage === 'code' || stage === 'current';
    const shouldAutoFocus = isCode || stage === 'newEmail';
    const codeInput = useRef(null), verifying = useRef(false), resending = useRef(false);
    const [focused, setFocused] = useState(false);
    const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
    useEffect(() => {if (shouldAutoFocus && !busy && !needsTerms) codeInput.current?.focus();}, [shouldAutoFocus, busy, needsTerms, stage]);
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
        try {await api.sendCode({email: email.trim(), ...(changeToken && {changeToken})}); setCode(''); setStage('code');}
        catch (failure) {setError(failure.message);} finally {setBusy(false);}
    }
    async function resend() {
        if (busy || resending.current) return;
        resending.current = true;
        setError(''); setBusy(true);
        try {
            await api.sendCode({email: email.trim(), ...(changeToken && {changeToken})});
            setCode('');
        } catch (failure) {setError(failure.message);}
        finally {resending.current = false; setBusy(false);}
    }
    async function verify(acceptTerms = false) {
        if (busy || verifying.current || code.length !== 6) return;
        verifying.current = true;
        setError(''); setBusy(true);
        try {
            const result = await controller.signIn({email: email.trim(), code, ...(acceptTerms && {termsAccepted: true}), ...(stage === 'current' && {emailChangeStep: 'current'})});
            if (result.currentEmailVerified) {setChangeToken(result.changeToken); setEmail(''); setCode(''); setStage('newEmail');}
            else if (result.mustAcceptTerms) {Keyboard.dismiss(); setNeedsTerms(true);}
            else onClose();
        } catch (failure) {setError(failure.message);} finally {verifying.current = false; setBusy(false);}
    }
    if (needsTerms) return <RegistrationTermsSheet busy={busy} error={error} onAccept={() => verify(true)} onReject={() => {
        if (busy) return;
        setNeedsTerms(false); setEmail(''); setCode(''); setError(''); onClose();
    }} />;
    const changeStep = stage === 'current' ? 1 : stage === 'newEmail' ? 2 : 3;
    const fieldLabel = changing ? stage === 'current' ? 'Code from current email' : isCode ? 'Code from new email' : 'New email address' : isCode ? 'Email code' : 'Email';
    const description = changing
        ? stage === 'current' ? `First, confirm your current email with the 6-digit code sent to:\n${email}\nThen you can enter your new address.`
            : isCode ? `Enter the 6-digit code sent to your new email:\n${email}\nYour email will change after confirmation.`
                : 'Your current email is confirmed. Enter the new address you want to use for GoodLang.'
        : isCode ? `Enter the 6-digit code sent to\n${email}` : "We'll email you a 6-digit code. No password needed.";
    const actionLabel = changing ? stage === 'current' ? 'Confirm and continue' : isCode ? 'Save new email' : 'Send code to new email' : isCode ? 'Sign in' : 'Send code';
    return <Sheet variant="auth" title={changing ? 'Change email' : isCode ? 'Check your email' : 'Sign in to GoodLang'} onClose={onClose} busy={busy} footer={<Button busy={busy} disabled={isCode ? code.length !== 6 : !validEmail} onPress={isCode ? () => verify() : send}>
            {busy ? 'Please wait…' : actionLabel}</Button>}>
        {changing && <Body ui weight="semibold" style={{fontSize: 12, color: c.accent}}>Step {changeStep} of 3 · {changeStep === 1 ? 'Confirm current email' : changeStep === 2 ? 'Enter new email' : 'Confirm new email'}</Body>}
        <Body ui muted style={{fontSize: 14}}>{description}</Body>
        <Body ui weight="semibold" style={{fontSize: 13, marginTop: 6, marginBottom: -8}}>{fieldLabel}</Body>
        <View style={{borderWidth: 3, borderColor: focused ? '#e5ebdf' : 'transparent', borderRadius: 15, marginHorizontal: -3}}>
        <TextInput ref={codeInput} key={isCode ? 'code' : 'email'} autoFocus={shouldAutoFocus} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} testID={isCode ? 'email-code' : 'email-address'} accessibilityLabel={isCode ? 'Six-digit email code' : 'Email address'}
            value={isCode ? code : email} onChangeText={text => {
                if (!isCode) {setEmail(text); return;}
                setCode(text.replace(/\D/g, '').slice(0, 6));
            }}
            placeholder={isCode ? '••••••' : 'name@example.com'} placeholderTextColor={c.muted} keyboardType={isCode ? 'number-pad' : 'email-address'}
            autoCapitalize="none" autoCorrect={false} autoComplete={isCode ? Platform.OS === 'android' ? 'sms-otp' : 'one-time-code' : 'email'}
            textContentType={isCode ? 'oneTimeCode' : 'emailAddress'} maxLength={isCode ? 6 : 254} editable={!busy} returnKeyType={isCode ? 'default' : 'done'}
            onSubmitEditing={isCode ? undefined : send} style={{borderWidth: 1, borderColor: focused ? c.accent : c.border, padding: 17, borderRadius: 12, minHeight: 48,
                color: c.text, fontFamily: fonts.ui, fontSize: isCode ? 25 : 16, letterSpacing: isCode ? 7 : 0, textAlign: isCode ? 'center' : 'left'}} /></View>
        <ErrorMessage>{error}</ErrorMessage>

        {isCode && <Pressable testID="resend-email-code" accessibilityRole="button" accessibilityState={{disabled: busy}} disabled={busy}
            style={{minHeight: 44, justifyContent: 'center'}} onPress={resend}>
            <Body ui style={{fontSize: 14, color: c.accent}}>Resend code</Body>
        </Pressable>}
    </Sheet>;
}
function SettingsPage({children, footer}) {
    return <View style={{flex: 1, backgroundColor: c.surface}}>
        <ScrollView contentContainerStyle={{padding: 20, gap: 18, width: '100%', maxWidth: 760, alignSelf: 'center'}} showsVerticalScrollIndicator={false}>{children}</ScrollView>
        {footer && <View style={{padding: 20, borderTopWidth: 1, borderColor: c.border}}>{footer}</View>}
    </View>;
}
function SubscriptionBenefits({items}) {
    return <View style={{gap: 12}}>{items.map(item => <View key={item} style={{flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 30}}>
        <View style={{width: 26, height: 26, borderRadius: 13, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center'}}>
            <Icon name="checkmark-outline" size={19} color={c.accent} />
        </View>
        <Body ui style={{fontSize: 16, lineHeight: 24, flex: 1}}>{item}</Body>
    </View>)}</View>;
}
export function PlanScreen({state, api, onSignIn, browser, onRefresh, initialPlan = DEFAULT_SUBSCRIPTION_PLAN, onClose = () => {}}) {
    const paid = ['paid','attention'].includes(state.account?.status), canManage = paid && state.account?.canManageSubscription === true, [busy, setBusy] = useState(false), [error, setError] = useState('');
    const apple = Platform.OS === 'ios' && api.appleBilling === true;
    const [notice,setNotice] = useState('');
    const [selectedPlan, setSelectedPlan] = useState(initialPlan);
    const [products, setProducts] = useState({});
    useEffect(() => {
        if (!apple || !api.appleProductDetails || paid) return;
        let active = true;
        for (const plan of ['monthly', 'yearly']) {
            api.appleProductDetails(plan).then(product => {
                if (active) setProducts(current => ({...current, [plan]: product}));
            }).catch(() => {}); // Purchase retries catalog loading and shows any error.
        }
        return () => {active = false;};
    }, [apple, api, paid]);
    async function subscribe() {
        if (busy) return;
        if (!state.account?.email) {onSignIn(selectedPlan); return;}
        setBusy(true); setError(''); setNotice('');
        try {
            if (Platform.OS === 'ios') {
                if (!apple) throw new Error('App Store subscriptions require an installed iOS build.');
                const result = await api.appleSubscribe(selectedPlan);
                if (result.pending) setNotice('Your purchase is awaiting App Store approval.');
                if (result.verified) {await onRefresh?.(); onClose();}
            } else {
                const result = await api.subscribe({plan: selectedPlan});
                if (!result.url) throw new Error('Checkout is temporarily unavailable.');
                await openExternal(result.url, browser);
                await onRefresh?.();
            }
        } catch (failure) {setError(failure.message || 'Could not start your subscription. Please try again.');}
        finally {setBusy(false);}
    }
    const planTitle = paid ? 'Current plan' : 'Upgrade plan';
    async function manage() {
        if (busy) return;
        setBusy(true); setError(''); setNotice('');
        try {
            if (apple && state.account?.paymentProvider === 'apple') await api.appleManage();
            else {const response = await api.managePlan(); if (!response.url) throw new Error('Subscription management is unavailable.'); await openExternal(response.url, browser);}
        }
        catch {setError('We couldn’t open billing management. Try again, or contact goodlang.app@gmail.com for help.');} finally {setBusy(false);}
    }
    if (state.accountRefreshing && paid) return <Sheet variant="subscription" title={planTitle} onClose={onClose} busy={busy}><View testID="plan-loading" style={{padding: 24, gap: 14, alignItems: 'center'}}>
        <ActivityIndicator color={c.accent} /><Body ui muted>Checking your plan…</Body>
    </View></Sheet>;
    return <Sheet variant="subscription" title={planTitle} onClose={onClose} busy={busy} footer={<>
        <Button busy={busy} onPress={paid ? canManage ? manage : () => openExternal('mailto:goodlang.app@gmail.com?subject=GoodLang%20billing').catch(() => setError('Email goodlang.app@gmail.com for help.')) : subscribe}>
            {paid ? canManage ? 'Manage subscription' : 'Contact support' : 'Subscribe'}
        </Button>
        {!paid && !state.account?.email && <Button secondary style={{borderColor: c.text}} disabled={busy} onPress={() => onSignIn(selectedPlan)}>Sign in or sign up</Button>}
    </>}>
        {paid && <Body ui muted style={{fontSize: 15}}>{subscriptionLabel(state.account)}</Body>}
        <SubscriptionPlans heading={paid ? 'Available plans' : 'Choose your plan'} selected={selectedPlan} onChange={setSelectedPlan} disabled={busy} products={products} />
        <SubscriptionBenefits items={paid
            ? ['Unlimited tasks', 'Cloud progress sync', 'Access from all devices', 'Priority support']
            : ['Unlimited practice', 'Cloud progress saving', 'Priority support', 'Cancel anytime']} />
        {!!notice && <Body ui muted>{notice}</Body>}
        <ErrorMessage>{error}</ErrorMessage>
    </Sheet>;
}
export function LegalScreen({document = 'legal', onDocument, state, api, onSignIn, onRefresh}) {
    const [error, setError] = useState(''), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false);
    async function restore() {
        if (busy) return;
        if (!state?.account?.email) {onSignIn?.(); return;}
        setBusy(true); setError(''); setNotice('');
        try {
            const result = await api.appleRestore(); await onRefresh?.();
            setNotice(result.restored ? 'Your App Store purchases have been restored.' : 'No active subscription was found for this Apple Account.');
        } catch (failure) {setError(failure.message);} finally {setBusy(false);}
    }
    const sections = document === 'privacy' ? content.privacy : document === 'terms' ? content.terms : null;
    return <SettingsPage>
        {sections ? sections.map((section, index) => <View key={index} style={{gap: 10}}><Body weight="bold" style={{fontSize: 20}}>{section.title}</Body>
            {section.paragraphs.map((text, paragraph) => <Body key={paragraph} ui muted selectable style={{fontSize: 14, lineHeight: 23}}>{text}</Body>)}</View>)
            : document === 'licenses' ? (content.licenses || []).map(item => <View key={item.name} style={{gap: 10}}><Body weight="bold" style={{fontSize: 21}}>{item.name}</Body><Body ui selectable muted style={{fontSize: 12, lineHeight: 19}}>{item.text}</Body></View>)
                : <><Row title="Privacy Policy" onPress={() => onDocument('privacy')} /><Row title="Terms of Service" onPress={() => onDocument('terms')} />
                    <Row title="Request data deletion" description="Contact GoodLang by email" onPress={() => openExternal('mailto:goodlang.app@gmail.com?subject=GoodLang%20data%20deletion%20request').catch(failure => setError(failure.message))} />
                    <Row title="Open-source licenses" onPress={() => onDocument('licenses')} last />
                    {Platform.OS === 'ios' && api?.appleBilling && <Button secondary busy={busy} onPress={restore}>Restore purchases</Button>}</>}
        {!!notice && <Body ui muted>{notice}</Body>}
        <ErrorMessage>{error}</ErrorMessage>
    </SettingsPage>;
}
