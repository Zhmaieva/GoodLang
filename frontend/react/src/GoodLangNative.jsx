import React, {useCallback, useEffect, useRef, useState, useSyncExternalStore} from 'react';
import {ActivityIndicator, BackHandler, Keyboard, KeyboardAvoidingView, Linking, Platform, Pressable, StyleSheet, View} from 'react-native';
import {SafeAreaView, useSafeAreaInsets} from 'react-native-safe-area-context';
import {Body, Button, EmptyState, Icon, IconButton, NativeModalHost, Sheet} from './components/ui';
import PracticeScreen from './screens/PracticeScreen';
import {CatalogueScreen, WordDetails} from './screens/CatalogueScreens';
import RuleScreen from './screens/RuleScreen';
import LanguageScreen from './screens/LanguageScreen';
import {EmailSheet, LegalScreen, PlanScreen, SettingsSheet} from './screens/ProfileScreen';
import {colors as c} from './theme';
import {parseAppLink} from './services/presentation.mjs';
import {storage} from './services/storage.mjs';
import {RULE_LABELS} from './generated/learning.mjs';
const settingsPageTitles = {language: 'Language', plan: 'Current plan', legal: 'Legal', privacy: 'Privacy Policy', terms: 'Terms of Service', licenses: 'Open-source licenses'};
const tabs = [{label: 'Practice', icon: 'create-outline'}, {label: 'Grammar', icon: 'book-outline'}, {label: 'Vocabulary', icon: 'albums-outline'}];
export default function GoodLangNative({controller, api, speech, browser, initialTab = 'Practice'}) {
    const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
    const [tab, setTab] = useState(initialTab), [page, setPage] = useState(null), [modal, setModal] = useState(null),
        [keyboardOpen, setKeyboardOpen] = useState(false), [storageError, setStorageError] = useState(false);
    const emailDraft = useRef(null);
    const insets = useSafeAreaInsets();
    const selectTab = useCallback(next => {
        Keyboard.dismiss(); setPage(null); setModal(null); setTab(next);
        if (next === 'Practice' && (controller.getSnapshot().fixedRule || controller.getSnapshot().fixedWord)) void controller.practiseAll();
    }, [controller]);
    const openModal = type => {
        Keyboard.dismiss();
        if (type === 'email') emailDraft.current = null;
        if (Object.hasOwn(settingsPageTitles, type)) {setModal(null); setPage({type, returnPage: page, returnSettings: ['language','plan','legal'].includes(type)}); return;}
        setModal(typeof type === 'string' ? {type} : type);
    };
    const backFromSettingsPage = () => {Keyboard.dismiss(); setPage(page?.returnPage || null); if (page?.returnEmail) setModal({type: 'email'}); else if (page?.returnSettings) setModal({type: 'settings'});};
    const practise = rule => {
        if (!rule) {selectTab('Practice'); return;}
        Keyboard.dismiss(); setModal(null); setTab('Grammar'); setPage({type: 'rulePractice', id: rule});
        void controller.practiseRule(rule);
    };
    const backToRule = () => {Keyboard.dismiss(); if (page.type === 'wordPractice') {setPage(null); setTab('Vocabulary');} else {setPage({type: 'rule', id: page.id}); setTab('Grammar');}};
    const practiseWord = word => {Keyboard.dismiss(); setModal(null); setTab('Vocabulary'); setPage({type: 'wordPractice', word}); void controller.practiseWord(word);};
    const close = () => {Keyboard.dismiss(); setModal(modal?.type === 'email' && !page ? {type: 'settings'} : null);};
    useEffect(() => {
        const shown = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setKeyboardOpen(true));
        const hidden = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setKeyboardOpen(false));
        const unsubscribe = storage.subscribe(() => setStorageError(Boolean(storage.error)));
        return () => {shown.remove(); hidden.remove(); unsubscribe();};
    }, []);
    useEffect(() => {
        const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
            if (modal) {close(); return true;}
            if (page && Object.hasOwn(settingsPageTitles, page.type)) {backFromSettingsPage(); return true;}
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
            else if (link.profile) {setPage(null); setModal({type: 'settings'});}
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
    const settingsPage = page && Object.hasOwn(settingsPageTitles, page.type);
    const rulePage = page?.type === 'rule';
    const rulePractice = ['rulePractice','wordPractice'].includes(page?.type);
    const feedbackPage = !page && tab === 'Practice' && state.phase === 'feedback' && Boolean(state.assessment);
    const activeModal = state.limit ? {type: 'limit'} : modal;
    return <SafeAreaView edges={['top','left','right']} style={[styles.root, {backgroundColor: rulePage || rulePractice ? c.background : c.surface}]}>
        {!rulePage && !rulePractice && !feedbackPage && <View style={styles.header}>
            {settingsPage ? <><IconButton name="chevron-back-outline" label={page.type === 'language' ? 'Back from language selection' : page.returnEmail ? 'Back to sign-in' : page.returnSettings ? 'Back to Settings' : 'Back to Legal'} onPress={backFromSettingsPage} />
                <Body weight="bold" accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{fontSize: 24, flex: 1}}>{settingsPageTitles[page.type]}</Body></>
                : <Pressable accessibilityRole="button" accessibilityLabel="Go to GoodLang practice" onPress={() => selectTab('Practice')} style={{minHeight: 44, justifyContent: 'center'}}>
                    <Body weight="bold" style={styles.logo}>GoodLang</Body></Pressable>}
            {!page && <Pressable accessibilityRole="button" accessibilityLabel="Profile and settings" onPress={() => openModal('settings')} style={styles.avatar}>
                <Icon name="person-circle-outline" size={30} color="#fff" /></Pressable>}
        </View>}
        {rulePractice && <View style={styles.practiceHeader} testID="practice-header">
            <Pressable accessibilityRole="button" accessibilityLabel={page.type === 'wordPractice' ? 'Back to Vocabulary' : 'Back to rule'} onPress={backToRule} style={styles.practiceBack}>
                <Icon name="chevron-back-outline" size={22} color={c.text} />
                <Body weight="bold" accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}
                    style={{fontSize: 22, lineHeight: 30, flex: 1}}>{page.type === 'wordPractice' ? page.word.word : RULE_LABELS[page.id] || page.id}</Body>
            </Pressable>
        </View>}
        {storageError && <Pressable accessibilityRole="button" onPress={() => storage.retry()} style={{paddingHorizontal: 20, paddingVertical: 8, backgroundColor: '#fbece7'}}>
            <Body ui style={{fontSize: 12, color: c.error}}>Progress hasn’t saved to this device. Tap to retry.</Body></Pressable>}
        <KeyboardAvoidingView style={{flex: 1, backgroundColor: c.background}} enabled={Platform.OS !== 'ios' || Boolean(page) || tab === 'Practice'} behavior={Platform.OS === 'ios' ? 'padding' : 'height'} keyboardVerticalOffset={0}>
            {rulePage ? <RuleScreen id={page.id} state={state} onBack={() => {setPage(null); setTab('Grammar');}} onPractice={() => practise(page.id)} />
                : settingsPage ? <SafeAreaView edges={['bottom']} style={{flex: 1, backgroundColor: c.surface}}>
                    {page.type === 'language' ? <LanguageScreen fullScreen locale={state.locale} onSelect={locale => {backFromSettingsPage(); void controller.setLocale(locale);}} />
                        : page.type === 'plan' ? <PlanScreen state={state} api={api} browser={browser} onRefresh={() => controller.refreshAccount()} onSignIn={() => openModal('email')} />
                            : <LegalScreen key={page.type} document={page.type} onDocument={openModal} />}
                </SafeAreaView>
                    : (rulePractice || tab === 'Practice') ? <PracticeScreen state={state} controller={controller} speech={speech} keyboardOpen={keyboardOpen} />
                        : <CatalogueScreen key={tab} kind={tab} state={state} onRule={id => {Keyboard.dismiss(); setPage({type: 'rule', id});}} onPractise={() => practise()}
                            onWord={word => openModal({type: 'word', word})} />}
        </KeyboardAvoidingView>
        {!keyboardOpen && !settingsPage && <View style={[styles.tabs, {paddingBottom: Math.max(insets.bottom, 4)}, activeModal && {opacity: 0}]}
            pointerEvents={activeModal ? 'none' : 'auto'} accessibilityElementsHidden={Boolean(activeModal)}
            importantForAccessibility={activeModal ? 'no-hide-descendants' : 'auto'} accessibilityRole="tablist">
            {tabs.map(item => {const active = item.label === tab; return <Pressable key={item.label} accessibilityRole="tab"
                accessibilityLabel={item.label} accessibilityState={{selected: active}} onPress={() => selectTab(item.label)} style={styles.tab}>
                <Icon name={item.icon} size={25} color={active ? c.accent : c.muted} /><Body ui weight={active ? 'semibold' : 'regular'} style={{fontSize: 13, lineHeight: 19, color: active ? c.accent : c.muted}}>{item.label}</Body>
            </Pressable>;})}
        </View>}
        <NativeModalHost visible={Boolean(activeModal)} onClose={() => state.limit ? controller.clearLimit() : close()}>
        {activeModal?.type === 'settings' && <SettingsSheet state={state} controller={controller} onModal={openModal} onClose={close} />}
        {activeModal?.type === 'word' && <WordDetails word={modal.word} onClose={close} onPractise={() => practiseWord(modal.word)} />}
        {activeModal?.type === 'email' && <EmailSheet draft={emailDraft.current} onDocument={(document, draft) => {emailDraft.current = draft; Keyboard.dismiss(); setModal(null); setPage({type: document, returnPage: page, returnEmail: true});}} state={state} controller={controller} api={api} onClose={close} />}
        {activeModal?.type === 'limit' && <Sheet title="Time for a short break" onClose={() => controller.clearLimit()} footer={<Button onPress={() => {controller.clearLimit(); openModal('plan');}}>Current plan</Button>}>
            <Body>You’ve reached the free practice limit. Your answer is saved, so you can return to it later.</Body>
        </Sheet>}
        </NativeModalHost>
    </SafeAreaView>;
}
const styles = StyleSheet.create({root: {flex: 1, backgroundColor: c.background}, loading: {flex: 1, justifyContent: 'center', alignItems: 'center', gap: 22},
    header: {height: 56, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, borderBottomWidth: 1, borderColor: c.border, backgroundColor: c.surface, gap: 8},
    practiceHeader: {paddingHorizontal: 16, paddingVertical: 6, backgroundColor: c.background},
    practiceBack: {minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8},
    logo: {fontSize: 29, lineHeight: 40}, avatar: {backgroundColor: c.text, width: 40, height: 40, borderRadius: 22, alignItems: 'center', justifyContent: 'center'},
    tabs: {backgroundColor: c.surface, flexDirection: 'row', borderTopWidth: 1, borderColor: c.border},
    tab: {flex: 1, minHeight: 54, alignItems: 'center', justifyContent: 'center', gap: 3, paddingTop: 6, paddingBottom: 4}});
