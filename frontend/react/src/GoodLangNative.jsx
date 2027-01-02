import {REGISTRATION_CHECKS_LABEL} from '../../resources/freePracticeQuota.mjs';
import React, {useCallback, useEffect, useState, useSyncExternalStore} from 'react';
import {BackHandler, Image, Keyboard, KeyboardAvoidingView, Linking, Platform, Pressable, StyleSheet, View} from 'react-native';
import {SafeAreaView, useSafeAreaInsets} from 'react-native-safe-area-context';
import {BackHeader, Body, Button, EmptyState, Icon, IconButton, NativeModalHost, Sheet} from './components/ui';
import FreeCheckCountdown from './components/FreeCheckCountdown';
import PracticeScreen from './screens/PracticeScreen';
import AppLoading from './components/AppLoading';
import {preloadFrogAnimation} from './components/FrogEvaluationAnimation';
import {CatalogueScreen, WordDetails} from './screens/CatalogueScreens';
import RuleScreen from './screens/RuleScreen';
import LanguageScreen from './screens/LanguageScreen';
import {EmailSheet, LegalScreen, PlanScreen, SettingsSheet} from './screens/ProfileScreen';
import {colors as c} from './theme';
import {parseAppLink} from './services/presentation.mjs';
import {storage} from './services/storage.mjs';
const settingsPageTitles = {language: 'Language', legal: 'Legal', privacy: 'Privacy Policy', terms: 'Terms of Service', licenses: 'Open-source licenses'};
const tabs = [{label: 'Practice', icon: 'create-outline'}, {label: 'Grammar', icon: 'book-outline'}, {label: 'Vocabulary', icon: 'albums-outline'}];
export default function GoodLangNative({controller, api, browser, initialTab = 'Practice'}) {
    const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
    const [tab, setTab] = useState(initialTab), [page, setPage] = useState(null), [modal, setModal] = useState(null),
        [keyboardOpen, setKeyboardOpen] = useState(false), [storageError, setStorageError] = useState(false);
    const insets = useSafeAreaInsets();
    useEffect(() => {void preloadFrogAnimation();}, []);
    const selectTab = useCallback(next => {
        Keyboard.dismiss(); setPage(null); setModal(null); setTab(next);
        if (next === 'Vocabulary') void controller.refreshVocabularyLevels({newVisit: true});
        if (next === 'Practice' && (controller.getSnapshot().fixedRule || controller.getSnapshot().fixedWord)) void controller.practiseAll();
    }, [controller]);
    const openModal = type => {
        Keyboard.dismiss();
        if (type === 'plan') {setModal({type, returnModal: modal?.type === 'settings' ? modal : null}); return;}
        if (Object.hasOwn(settingsPageTitles, type)) {setModal(null); setPage({type, returnPage: page, returnSettings: ['language','legal'].includes(type)}); return;}
        setModal(typeof type === 'string' ? {type} : type);
    };
    const backFromSettingsPage = () => {Keyboard.dismiss(); setPage(page?.returnPage || null); if (page?.returnSettings) setModal({type: 'settings'});};
    const practise = rule => {
        if (!rule) {selectTab('Practice'); return;}
        Keyboard.dismiss(); setModal(null); setTab('Grammar'); setPage({type: 'rulePractice', id: rule});
        void controller.practiseRule(rule);
    };
    const backFromPractice = () => {Keyboard.dismiss(); setPage(null); setTab(page.type === 'wordPractice' ? 'Vocabulary' : 'Grammar');};
    const practiseWord = word => {Keyboard.dismiss(); setModal(null); setTab('Vocabulary'); setPage({type: 'wordPractice', word}); void controller.practiseWord(word);};
    const close = () => {Keyboard.dismiss(); setModal(modal?.returnModal || (modal?.type === 'email' && !page ? {type: 'settings'} : null));};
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
            if (page) {Keyboard.dismiss(); setPage(null); return true;}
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
            else if (link.campaign && await controller.openCampaign(link.campaign)) {
                await api.recordCampaignEntry?.(link.campaign); selectTab('Practice');
            }
        };
        Linking.getInitialURL().then(url => url && receive(url)).catch(() => {});
        const subscription = Linking.addEventListener('url', ({url}) => {void receive(url);});
        return () => subscription.remove();
    }, [state.ready, controller, selectTab, api]);
    useEffect(() => {if (state.phase === 'feedback') Keyboard.dismiss();}, [state.phase]);
    if (!state.ready) return <SafeAreaView style={styles.root}>{state.bootError ? <View style={{padding: 22, flex: 1, justifyContent: 'center'}}>
        <EmptyState icon="cloud-offline-outline" title="GoodLang could not connect" description={state.bootError} action="Try again" onAction={() => controller.boot()} />
    </View> : <AppLoading />}</SafeAreaView>;
    if (!state.locale) return <SafeAreaView style={[styles.root, {backgroundColor: c.surface}]}><KeyboardAvoidingView style={{flex: 1}} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <LanguageScreen onboarding onSelect={locale => controller.setLocale(locale)} /></KeyboardAvoidingView></SafeAreaView>;
    const settingsPage = page && Object.hasOwn(settingsPageTitles, page.type);
    const rulePage = page?.type === 'rule';
    const rulePractice = ['rulePractice','wordPractice'].includes(page?.type);
    const activeModal = state.limit ? {type: 'limit'} : modal;
    return <SafeAreaView edges={['top','left','right']} style={[styles.root, {backgroundColor: rulePage || rulePractice ? c.background : c.surface}]}>
        {!rulePage && !rulePractice && <View style={styles.header}>
            {settingsPage ? <><IconButton name="chevron-back-outline" label={page.type === 'language' ? 'Back from language selection' : page.returnSettings ? 'Back to Settings' : 'Back to Legal'} onPress={backFromSettingsPage} />
                <Body weight="bold" accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{fontSize: 24, flex: 1}}>{settingsPageTitles[page.type]}</Body></>
                : <Pressable accessibilityRole="button" accessibilityLabel="Go to GoodLang practice" onPress={() => selectTab('Practice')} style={styles.brand}>
                    <Body weight="bold" style={styles.logo}>GoodLang</Body>
                    <Image source={require('../assets/froggo.png')} style={styles.headerFrog} resizeMode="contain" accessible={false} />
                </Pressable>}
            {!page && <Pressable accessibilityRole="button" accessibilityLabel="Profile and settings" onPress={() => openModal('settings')} style={styles.avatar}>
                <Icon name="person-circle-outline" size={30} color="#fff" /></Pressable>}
        </View>}
        {rulePractice && <BackHeader testID="practice-header"
            label={page.type === 'wordPractice' ? page.word.word : 'Grammar'}
            accessibilityLabel={page.type === 'wordPractice' ? 'Back to Vocabulary' : 'Back to Grammar'} onPress={backFromPractice} />}
        {storageError && <Pressable accessibilityRole="button" onPress={() => storage.retry()} style={{paddingHorizontal: 20, paddingVertical: 8, backgroundColor: '#fbece7'}}>
            <Body ui style={{fontSize: 12, color: c.error}}>Progress hasn’t saved to this device. Tap to retry.</Body></Pressable>}
        <KeyboardAvoidingView style={{flex: 1, backgroundColor: c.background}} enabled={Platform.OS !== 'ios' || Boolean(page) || tab === 'Practice'} behavior={Platform.OS === 'ios' ? 'padding' : 'height'} keyboardVerticalOffset={0}>
            {rulePage ? <RuleScreen id={page.id} state={state} onBack={() => {setPage(null); setTab('Grammar');}} onPractice={() => practise(page.id)} />
                : settingsPage ? <SafeAreaView edges={['bottom']} style={{flex: 1, backgroundColor: c.surface}}>
                    {page.type === 'language' ? <LanguageScreen locale={state.locale} onSelect={locale => {Keyboard.dismiss(); setPage(page?.returnPage || null); setModal(null); void controller.setLocale(locale);}} />
                        : <LegalScreen key={page.type} document={page.type} onDocument={openModal} state={state} api={api}
                            onRefresh={() => controller.refreshAccount()} onSignIn={() => openModal('email')} />}
                </SafeAreaView>
                    : (rulePractice || tab === 'Practice') ? <PracticeScreen onSignIn={() => {controller.clearLimit(); openModal('email');}} rulePractice={page?.type === 'rulePractice'} state={state} controller={controller} keyboardOpen={keyboardOpen} />
                        : <CatalogueScreen key={tab} kind={tab} state={state} onRule={id => {Keyboard.dismiss(); setPage({type: 'rule', id});}} onPractise={() => practise()} onPractiseRule={id => practise(id)}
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
        {activeModal?.type === 'plan' && <PlanScreen state={state} api={api} browser={browser} initialPlan={activeModal.selectedPlan} onClose={close}
            onRefresh={() => controller.refreshAccount()} onSignIn={selectedPlan => setModal({type: 'email', returnModal: {...modal, selectedPlan}})} />}
        {activeModal?.type === 'word' && <WordDetails word={modal.word} onClose={close} onPractise={() => practiseWord(modal.word)} />}
        {activeModal?.type === 'email' && <EmailSheet state={state} controller={controller} api={api} onClose={close} />}
        {activeModal?.type === 'limit' && <Sheet title="Time for a short break" onClose={() => controller.clearLimit()} footer={<>{!state.account?.email && <Button onPress={() => {controller.clearLimit(); openModal('email');}}>{REGISTRATION_CHECKS_LABEL}</Button>}
            <Button secondary={!state.account?.email} onPress={() => {controller.clearLimit(); openModal('plan');}}>{state.account?.status === 'free' ? 'Upgrade plan' : 'Current plan'}</Button></>}>
            <Body>You’ve reached the free practice limit. Your answer is saved, so you can return to it later.</Body>
            <FreeCheckCountdown availableAt={state.freeCheckAvailableAt} />
        </Sheet>}
        </NativeModalHost>
    </SafeAreaView>;
}
const styles = StyleSheet.create({root: {flex: 1, backgroundColor: c.background}, loading: {flex: 1, justifyContent: 'center', alignItems: 'center', gap: 22},
    header: {height: 56, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, borderBottomWidth: 1, borderColor: c.border, backgroundColor: c.surface, gap: 8},
    brand: {minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8},
    headerFrog: {width: 32, height: 32},
    logo: {fontSize: 26, lineHeight: 40}, avatar: {backgroundColor: c.text, width: 40, height: 40, borderRadius: 22, alignItems: 'center', justifyContent: 'center'},
    tabs: {backgroundColor: c.surface, flexDirection: 'row', borderTopWidth: 1, borderColor: c.border},
    tab: {flex: 1, minHeight: 54, alignItems: 'center', justifyContent: 'center', gap: 3, paddingTop: 6, paddingBottom: 4}});
