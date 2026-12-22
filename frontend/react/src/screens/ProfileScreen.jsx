import React, {useEffect, useState} from 'react';
import {Alert, Linking, Platform, Pressable, ScrollView, TextInput, View} from 'react-native';
import {Body, Button, Card, Divider, ErrorMessage, Icon, Row, Sheet} from '../components/ui';
import {colors as c, fonts} from '../theme';
import {languages} from '../services/languages.mjs';
import content from '../generated/content.json';
const openExternal = async (url, browser) => {
    const parsed = new URL(url);
    if (!['https:', 'mailto:'].includes(parsed.protocol)) throw new Error('This link could not be opened safely.');
    if (browser && parsed.protocol === 'https:') await browser(url); else await Linking.openURL(url);
};
export function ProfileScreen({state, controller, onModal}) {
    const account = state.account, language = languages.find(item => item.locale === state.locale)?.name || 'Language';
    return <ScrollView contentContainerStyle={{padding: 20, gap: 18, paddingBottom: 36, width: '100%', maxWidth: 760, alignSelf: 'center'}}>
        <Card><View style={{padding: 24, gap: 8}}><Body weight="bold" accessibilityRole="header" style={{fontSize: 29, lineHeight: 38}}>My profile</Body>
            <Body muted style={{fontSize: 16}}>{account?.email || 'Not signed in'}</Body></View><Divider />
            <View style={{paddingHorizontal: 10}}>
                <Row icon="globe-outline" title="Language" description="Choose your practice language pair" value={`${language} → English`} onPress={() => onModal('language')} />
                <Row icon="card-outline" title="Current plan" description="Manage subscription & billing" value={['paid','attention'].includes(account?.status) ? 'Monthly subscription' : 'Free plan'} onPress={() => onModal('plan')} />
                <Row icon="mail-outline" title="Email" description={account?.email ? 'Change the email you use for sign-in' : 'Sign in to sync your account'} value={account?.email || 'Sign in'} accent={!account?.email} onPress={() => onModal('email')} />
                <Row icon="lock-closed-outline" title="Legal" description="Privacy, terms, and user data deletion" onPress={() => onModal('legal')} last />
            </View></Card>
        <ErrorMessage>{state.accountError}</ErrorMessage>
        {state.accountError && <Button secondary onPress={() => controller.refreshAccount()}>Refresh account</Button>}
        {!!account?.email && <Pressable accessibilityRole="button" onPress={() => Alert.alert('Log out?', 'Your progress remains saved for this account.', [
            {text: 'Cancel', style: 'cancel'}, {text: 'Log out', onPress: () => controller.signOut().catch(error => Alert.alert('Could not log out', error.message))},
        ])} style={{minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10}}>
            <Icon name="log-out-outline" size={23} color={c.muted} /><Body ui muted style={{fontSize: 14}}>Log out</Body></Pressable>}
    </ScrollView>;
}
export function EmailSheet({state, api, controller, onClose}) {
    const changing = Boolean(state.account?.email);
    const [stage, setStage] = useState(changing ? 'current' : 'email'), [email, setEmail] = useState(state.account?.email || ''),
        [code, setCode] = useState(''), [changeToken, setChangeToken] = useState(''), [busy, setBusy] = useState(false),
        [error, setError] = useState(''), [legalDocument, setLegalDocument] = useState(null), [needsTerms, setNeedsTerms] = useState(false), [termsAccepted, setTermsAccepted] = useState(false);
    const isCode = stage === 'code' || stage === 'current';
    const [focused, setFocused] = useState(false);
    const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
    useEffect(() => {
        if (!changing) return;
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
    async function verify() {
        if (busy || code.length !== 6) return;
        setError(''); setBusy(true);
        try {
            const result = await controller.signIn({email: email.trim(), code, termsAccepted, ...(stage === 'current' && {emailChangeStep: 'current'})});
            if (result.currentEmailVerified) {setChangeToken(result.changeToken); setEmail(''); setCode(''); setStage('newEmail');}
            else if (result.mustAcceptTerms) setNeedsTerms(true);
            else onClose();
        } catch (failure) {setError(failure.message);} finally {setBusy(false);}
    }
    if (legalDocument) return <Sheet title={legalDocument === 'terms' ? 'Terms of Service' : 'Privacy Policy'} onClose={onClose} back={() => setLegalDocument(null)}
        footer={<Button secondary onPress={() => setLegalDocument(null)}>Back to sign-in</Button>}>
        {content[legalDocument].map((section, index) => <View key={index} style={{gap: 10}}><Body weight="bold" style={{fontSize: 20}}>{section.title}</Body>
            {section.paragraphs.map((text, paragraph) => <Body key={paragraph} ui muted selectable style={{fontSize: 14, lineHeight: 23}}>{text}</Body>)}</View>)}
        <Button secondary onPress={() => setLegalDocument(legalDocument === 'terms' ? 'privacy' : 'terms')}>{legalDocument === 'terms' ? 'Privacy Policy' : 'Terms of Service'}</Button>
    </Sheet>;
    return <Sheet variant="auth" title={isCode ? 'Check your email' : changing ? 'New email' : 'Sign in to GoodLang'} onClose={onClose} busy={busy}>
        <Body ui muted style={{fontSize: 14}}>{isCode ? `Enter the 6-digit code sent to\n${email}` : "We'll email you a 6-digit code. No password needed."}</Body>
        <Body ui weight="semibold" style={{fontSize: 13, marginTop: 6, marginBottom: -8}}>{isCode ? 'Email code' : 'Email'}</Body>
        <View style={{borderWidth: 3, borderColor: focused ? '#e5ebdf' : 'transparent', borderRadius: 15, marginHorizontal: -3}}>
        <TextInput onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} testID={isCode ? 'email-code' : 'email-address'} accessibilityLabel={isCode ? 'Six-digit email code' : 'Email address'}
            value={isCode ? code : email} onChangeText={text => isCode ? setCode(text.replace(/\D/g, '').slice(0, 6)) : setEmail(text)}
            placeholder={isCode ? '000000' : 'name@example.com'} placeholderTextColor={c.muted} keyboardType={isCode ? 'number-pad' : 'email-address'}
            autoCapitalize="none" autoCorrect={false} autoComplete={isCode ? Platform.OS === 'android' ? 'sms-otp' : 'one-time-code' : 'email'}
            textContentType={isCode ? 'oneTimeCode' : 'emailAddress'} maxLength={isCode ? 6 : 254} editable={!busy} returnKeyType="done"
            onSubmitEditing={isCode ? verify : send} style={{borderWidth: 1, borderColor: focused ? c.accent : c.border, padding: 17, borderRadius: 12, minHeight: 48,
                color: c.text, fontFamily: fonts.ui, fontSize: isCode ? 25 : 16, ...(isCode && {letterSpacing: 7, textAlign: 'center'})}} /></View>
        {needsTerms && <><Pressable accessibilityRole="checkbox" accessibilityState={{checked: termsAccepted}} onPress={() => setTermsAccepted(!termsAccepted)}
            style={{flexDirection: 'row', gap: 10, alignItems: 'center', minHeight: 44}}>
            <Icon name={termsAccepted ? 'checkbox-outline' : 'square-outline'} color={c.accent} /><Body ui style={{flex: 1, fontSize: 14}}>I accept the Terms of Service and Privacy Policy.</Body></Pressable>
            <Pressable accessibilityRole="link" onPress={() => setLegalDocument('terms')} style={{minHeight: 44, justifyContent: 'center'}}><Body ui style={{fontSize: 14, color: c.accent}}>Read terms and privacy</Body></Pressable></>}
        <ErrorMessage>{error}</ErrorMessage>
        <Button busy={busy} disabled={isCode ? code.length !== 6 || (needsTerms && !termsAccepted) : !validEmail} onPress={isCode ? verify : send}>
            {busy ? 'Please wait…' : isCode ? stage === 'current' ? 'Verify email' : changing ? 'Change email' : 'Sign in' : 'Send code'}</Button>
        {!changing && !isCode && <Body ui muted style={{fontSize: 12, lineHeight: 19, textAlign: 'center'}}>
            By continuing you agree to the <Body ui muted accessibilityRole="link" onPress={() => setLegalDocument('terms')} style={{fontSize: 12, textDecorationLine: 'underline'}}>Terms</Body> and <Body ui muted accessibilityRole="link" onPress={() => setLegalDocument('privacy')} style={{fontSize: 12, textDecorationLine: 'underline'}}>Privacy Policy</Body>.
        </Body>}
        {stage === 'current' ? <Button secondary disabled={busy} onPress={() => {setError(''); setBusy(true); api.sendCode({email}).catch(failure => setError(failure.message)).finally(() => setBusy(false));}}>Resend code</Button>
            : isCode && <Pressable accessibilityRole="button" disabled={busy} onPress={() => {setStage(changing ? 'newEmail' : 'email'); setCode(''); setError('');}} style={{minHeight: 44, justifyContent: 'center'}}>
                <Body ui style={{fontSize: 14, color: c.accent}}>Use a different email</Body></Pressable>}
    </Sheet>;
}
export function PlanSheet({state, api, onClose, onSignIn, browser}) {
    const paid = ['paid','attention'].includes(state.account?.status), [busy, setBusy] = useState(false), [error, setError] = useState('');
    async function manage() {
        setBusy(true); setError('');
        try {const response = await api.managePlan(); if (!response.url) throw new Error('Subscription management is unavailable.'); await openExternal(response.url, browser);}
        catch (failure) {setError(failure.message);} finally {setBusy(false);}
    }
    return <Sheet title="Current plan" onClose={onClose} busy={busy} footer={<Button busy={busy} onPress={paid ? manage : state.account?.email
        ? () => openExternal('https://goodlang.app/profile', browser).catch(failure => setError(failure.message)) : onSignIn}>
        {paid ? 'Manage subscription' : state.account?.email ? 'View subscription options' : 'Sign in'}</Button>}>
        <Card style={{padding: 22, gap: 12, borderColor: paid ? c.accentBorder : c.border, backgroundColor: paid ? c.accentSoft : c.background}}>
            <Icon name={paid ? 'checkmark-circle-outline' : 'card-outline'} size={29} color={c.accent} />
            <Body weight="bold" style={{fontSize: 25}}>{paid ? 'Monthly subscription' : 'Free plan'}</Body>
            <Body ui muted style={{fontSize: 14}}>{paid ? 'Your subscription is connected to this account.' : 'Try translation practice and get feedback on your answers.'}</Body>
        </Card><Body ui muted style={{fontSize: 14}}>{paid ? 'Manage your billing details and subscription in the secure billing portal.'
            : 'Sign in with your GoodLang email to use your existing subscription. Subscription options open on the GoodLang website.'}</Body>
        <ErrorMessage>{error}</ErrorMessage>
    </Sheet>;
}
export function LegalSheet({document = 'legal', onClose, onDocument, onBack}) {
    const [error, setError] = useState('');
    const sections = document === 'privacy' ? content.privacy : document === 'terms' ? content.terms : null;
    return <Sheet title={document === 'privacy' ? 'Privacy Policy' : document === 'terms' ? 'Terms of Service' : document === 'licenses' ? 'Open-source licenses' : 'Legal'} onClose={onClose} back={onBack}>
        {sections ? sections.map((section, index) => <View key={index} style={{gap: 10}}><Body weight="bold" style={{fontSize: 20}}>{section.title}</Body>
            {section.paragraphs.map((text, paragraph) => <Body key={paragraph} ui muted selectable style={{fontSize: 14, lineHeight: 23}}>{text}</Body>)}</View>)
            : document === 'licenses' ? (content.licenses || []).map(item => <View key={item.name} style={{gap: 10}}><Body weight="bold" style={{fontSize: 21}}>{item.name}</Body><Body ui selectable muted style={{fontSize: 12, lineHeight: 19}}>{item.text}</Body></View>)
                : <><Row title="Privacy Policy" onPress={() => onDocument('privacy')} /><Row title="Terms of Service" onPress={() => onDocument('terms')} />
                    <Row title="Request data deletion" description="Contact GoodLang by email" onPress={() => openExternal('mailto:goodlang.app@gmail.com?subject=GoodLang%20data%20deletion%20request').catch(failure => setError(failure.message))} />
                    <Row title="Open-source licenses" onPress={() => onDocument('licenses')} last /></>}
        <ErrorMessage>{error}</ErrorMessage>
    </Sheet>;
}
