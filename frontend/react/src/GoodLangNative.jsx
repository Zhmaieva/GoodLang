import React, {useCallback, useEffect, useState, useSyncExternalStore} from 'react';
import {ActivityIndicator, BackHandler, Keyboard, KeyboardAvoidingView, Linking, Platform, Pressable, StyleSheet, View} from 'react-native';
import {SafeAreaView, useSafeAreaInsets} from 'react-native-safe-area-context';
import {Body, Button, EmptyState, Icon, IconButton, NativeModalHost, Row, Sheet} from './components/ui';
import PracticeScreen from './screens/PracticeScreen';
import {CatalogueScreen, QuickRule, WordDetails} from './screens/CatalogueScreens';
import RuleScreen from './screens/RuleScreen';
import LanguageScreen from './screens/LanguageScreen';
import {EmailSheet, LegalSheet, PlanSheet, ProfileScreen} from './screens/ProfileScreen';
import {colors as c} from './theme';
import {parseAppLink} from './services/presentation.mjs';
import {storage} from './services/storage.mjs';
import {languages} from './services/languages.mjs';
import {RULE_LABELS} from './generated/learning.mjs';
const tabs = [{label: 'Practice', icon: 'create-outline'}, {label: 'Grammar', icon: 'book-outline'}, {label: 'Vocabulary', icon: 'albums-outline'}];
export default function GoodLangNative({controller, api, speech, browser, initialTab = 'Practice'}) {
    const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
    const [tab, setTab] = useState(initialTab), [page, setPage] = useState(null), [modal, setModal] = useState(null),
        [keyboardOpen, setKeyboardOpen] = useState(false), [storageError, setStorageError] = useState(false);
    const insets = useSafeAreaInsets();
    const selectTab = useCallback(next => {
        Keyboard.dismiss(); setPage(null); setModal(null); setTab(next);
        if (next === 'Practice' && controller.getSnapshot().fixedRule) void controller.practiseAll();
    }, [controller]);
    const openModal = type => {
        Keyboard.dismiss();
        if (type === 'language') {setModal(null); setPage({type: 'language', returnPage: page}); return;}
        setModal(typeof type === 'string' ? {type} : type);
    };
    const backFromLanguage = () => {Keyboard.dismiss(); setPage(page?.returnPage || null);};
    const practise = rule => {
        if (!rule) {selectTab('Practice'); return;}
        Keyboard.dismiss(); setModal(null); setTab('Grammar'); setPage({type: 'rulePractice', id: rule});
        void controller.practiseRule(rule);
    };
    const backToRule = () => {Keyboard.dismiss(); setPage({type: 'rule', id: page.id}); setTab('Grammar');};
    const close = () => {Keyboard.dismiss(); setModal(null);};
    useEffect(() => {
        const shown = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setKeyboardOpen(true));
        const hidden = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setKeyboardOpen(false));
        const unsubscribe = storage.subscribe(() => setStorageError(Boolean(storage.error)));
        return () => {shown.remove(); hidden.remove(); unsubscribe();};
    }, []);
    useEffect(() => {
        const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
            if (modal) {close(); return true;}
            if (page) {Keyboard.dismiss(); setPage(page.type === 'rulePractice' ? {type: 'rule', id: page.id} : page.type === 'language' ? page.returnPage || null : null); return true;}
            if (tab !== 'Practice') {selectTab('Practice'); return true;}
            return false;
        });
        return () => subscription.remove();
    }, [modal, page, tab, selectTab]);
    useEffect(() => {
        if (!state.ready) return;
        const receive = async url => {
            const link = parseAppLink(url); if (!link) return;
            if (link.tab) selectTab(link.tab);
            else if (link.profile) {setPage({type: 'profile'}); setModal(null);}
            else if (link.rule) {setTab('Grammar'); setPage({type: 'rule', id: link.rule}); setModal(null);}
            else if (link.campaign && await controller.openCampaign(link.campaign)) selectTab('Practice');
        };
        Linking.getInitialURL().then(url => url && receive(url)).catch(() => {});
        const subscription = Linking.addEventListener('url', ({url}) => {void receive(url);});
        return () => subscription.remove();
    }, [state.ready, controller, selectTab]);
    useEffect(() => {if (state.phase === 'feedback') Keyboard.dismiss();}, [state.phase]);
    useEffect(() => () => {void speech?.stop();}, [speech, state.task?.exercise?.id]);
    if (!state.ready) return <SafeAreaView style={styles.root}>{state.bootError ? <View style={{padding: 22, flex: 1, justifyContent: 'center'}}>
        <EmptyState icon="cloud-offline-outline" title="GoodLang could not connect" description={state.bootError} action="Try again" onAction={() => controller.boot()} />
    </View> : <View style={styles.loading}><Body weight="bold" style={{fontSize: 30}}>GoodLang</Body><ActivityIndicator color={c.accent} /></View>}</SafeAreaView>;
    if (!state.locale) return <SafeAreaView style={styles.root}><KeyboardAvoidingView style={{flex: 1}} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <LanguageScreen onboarding onSelect={locale => controller.setLocale(locale)} /></KeyboardAvoidingView></SafeAreaView>;
    const rulePage = page?.type === 'rule';
    const rulePractice = page?.type === 'rulePractice';
    const feedbackPage = !page && tab === 'Practice' && state.phase === 'feedback' && Boolean(state.assessment);
    const activeModal = state.limit ? {type: 'limit'} : modal;
    return <SafeAreaView edges={['top','left','right']} style={[styles.root, {backgroundColor: rulePage ? c.background : c.surface}]}>
        {!rulePage && !rulePractice && !feedbackPage && <View style={styles.header}>
            {page?.type === 'language' ? <><IconButton name="chevron-back-outline" label="Back from language selection" onPress={backFromLanguage} /><Body weight="bold" style={{fontSize: 24, flex: 1}}>Language</Body></>
                : page?.type === 'profile' ? <><IconButton name="chevron-back-outline" label="Back" onPress={() => setPage(null)} /><Body weight="bold" style={{fontSize: 24, flex: 1}}>Account</Body></>
                : <Pressable accessibilityRole="button" accessibilityLabel="Go to GoodLang practice" onPress={() => selectTab('Practice')} style={{minHeight: 44, justifyContent: 'center'}}>
                    <Body weight="bold" style={styles.logo}>GoodLang</Body></Pressable>}
            {!page && <Pressable accessibilityRole="button" accessibilityLabel="Profile and settings" onPress={() => openModal('settings')} style={styles.avatar}>
                <Icon name="person-circle-outline" size={30} color="#fff" /></Pressable>}
        </View>}
        {rulePractice && <View style={{paddingHorizontal: 20, paddingTop: 4, paddingBottom: 8, backgroundColor: c.background}}>
            <Pressable accessibilityRole="button" accessibilityLabel="Back to rule" onPress={backToRule} style={{flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: 5}}>
                <Icon name="chevron-back-outline" size={20} color={c.muted} /><Body ui muted style={{fontSize: 15}}>Back to rule</Body>
            </Pressable>
            <Body weight="bold" accessibilityRole="header" style={{fontSize: 23, lineHeight: 30}}>{RULE_LABELS[page.id] || page.id}</Body>
            <Body ui muted style={{fontSize: 13, lineHeight: 21}}>Rule practice</Body>
        </View>}
        {storageError && <Pressable accessibilityRole="button" onPress={() => storage.retry()} style={{paddingHorizontal: 20, paddingVertical: 8, backgroundColor: '#fbece7'}}>
            <Body ui style={{fontSize: 12, color: c.error}}>Progress hasn’t saved to this device. Tap to retry.</Body></Pressable>}
        <KeyboardAvoidingView style={{flex: 1, backgroundColor: c.background}} enabled={Platform.OS !== 'ios' || Boolean(page) || tab === 'Practice'} behavior={Platform.OS === 'ios' ? 'padding' : 'height'} keyboardVerticalOffset={0}>
            {rulePage ? <RuleScreen id={page.id} state={state} onBack={() => {setPage(null); setTab('Grammar');}} onPractice={() => practise(page.id)} />
                : page?.type === 'language' ? <SafeAreaView edges={['bottom']} style={{flex: 1, backgroundColor: c.surface}}>
                    <LanguageScreen fullScreen locale={state.locale} onSelect={locale => {backFromLanguage(); void controller.setLocale(locale);}} />
                </SafeAreaView>
                : page?.type === 'profile' ? <ProfileScreen state={state} controller={controller} onModal={openModal} />
                    : (rulePractice || tab === 'Practice') ? <PracticeScreen state={state} controller={controller} speech={speech} keyboardOpen={keyboardOpen} />
                        : <CatalogueScreen key={tab} kind={tab} state={state} onRule={id => openModal({type: 'quickRule', id})} onPractise={() => practise()}
                            onWord={word => openModal({type: 'word', word})} />}
        </KeyboardAvoidingView>
        {!keyboardOpen && page?.type !== 'language' && <View style={[styles.tabs, {paddingBottom: Math.max(insets.bottom, 4)}]} accessibilityRole="tablist">
            {tabs.map(item => {const active = !page?.type?.startsWith('profile') && item.label === tab; return <Pressable key={item.label} accessibilityRole="tab"
                accessibilityLabel={item.label} accessibilityState={{selected: active}} onPress={() => selectTab(item.label)} style={[styles.tab, active && {borderTopColor: c.accent}]}>
                <Icon name={item.icon} size={25} color={active ? c.accent : c.muted} /><Body ui weight={active ? 'semibold' : 'regular'} style={{fontSize: 13, lineHeight: 19, color: active ? c.accent : c.muted}}>{item.label}</Body>
            </Pressable>;})}
        </View>}
        <NativeModalHost visible={Boolean(activeModal)} onClose={() => state.limit ? controller.clearLimit() : close()}>
        {activeModal?.type === 'settings' && <Sheet variant="settings" title="Settings" onClose={close}>
            <Row compact title="Translation language" value={languages.find(item => item.locale === state.locale)?.name} onPress={() => openModal('language')} />
            <Row compact title="Account and subscription" onPress={() => {close(); setPage({type: 'profile'});}} />
            <Row compact title="Open-source licenses" onPress={() => openModal('licenses')} last />
        </Sheet>}
        {activeModal?.type === 'quickRule' && <QuickRule id={modal.id} state={state} onClose={close} onFull={() => {setPage({type: 'rule', id: modal.id}); close();}}
            onPractice={() => practise(modal.id)} />}
        {activeModal?.type === 'word' && <WordDetails word={modal.word} onClose={close} onPractise={() => practise()} />}
        {activeModal?.type === 'email' && <EmailSheet state={state} controller={controller} api={api} onClose={close} />}
        {activeModal?.type === 'plan' && <PlanSheet state={state} api={api} browser={browser} onClose={close} onSignIn={() => openModal('email')} />}
        {['legal','privacy','terms','licenses'].includes(activeModal?.type) && <LegalSheet document={activeModal.type} onClose={close}
            onDocument={openModal} onBack={activeModal.type === 'legal' ? null : () => openModal('legal')} />}
        {activeModal?.type === 'limit' && <Sheet title="Time for a short break" onClose={() => controller.clearLimit()} footer={<Button onPress={() => {controller.clearLimit(); openModal('plan');}}>Current plan</Button>}>
            <Body>You’ve reached the free practice limit. Your answer is saved, so you can return to it later.</Body>
        </Sheet>}
        </NativeModalHost>
    </SafeAreaView>;
}
const styles = StyleSheet.create({root: {flex: 1, backgroundColor: c.background}, loading: {flex: 1, justifyContent: 'center', alignItems: 'center', gap: 22},
    header: {height: 56, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, borderBottomWidth: 1, borderColor: c.border, backgroundColor: c.surface, gap: 8},
    logo: {fontSize: 29, lineHeight: 40}, avatar: {backgroundColor: c.text, width: 40, height: 40, borderRadius: 22, alignItems: 'center', justifyContent: 'center'},
    tabs: {backgroundColor: c.surface, flexDirection: 'row', borderTopWidth: 1, borderColor: c.border},
    tab: {flex: 1, minHeight: 54, alignItems: 'center', justifyContent: 'center', gap: 2, borderTopWidth: 2, borderTopColor: 'transparent', marginTop: -1, paddingTop: 4}});
