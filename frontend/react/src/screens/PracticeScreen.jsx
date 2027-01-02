import useAnswerDictation from "../components/useAnswerDictation";
import {canUnlockRegistrationChecks, REGISTRATION_CHECKS_LABEL} from '../../../resources/freePracticeQuota.mjs';
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {Keyboard, Pressable, ScrollView, StyleSheet, TextInput, useWindowDimensions, View} from 'react-native';
import {Body, Button, EmptyState, ErrorMessage, Icon, IconButton, Skeleton} from '../components/ui';
import {formatCountdownTime, useFreeCheckCountdown} from '../components/FreeCheckCountdown';
import Feedback from '../components/Feedback';
import FrogEvaluationAnimation from '../components/FrogEvaluationAnimation';
import {colors as c, fonts} from '../theme';
import {getGrammarHintPolicy, isPhrasalVerbExercise} from '../generated/learning.mjs';
export default function PracticeScreen({state, controller, rulePractice = false, onSignIn, keyboardOpen = false}) {
    const [focusOnRetry, setFocusOnRetry] = useState(false);
    const [normalAnswerFrame, setNormalAnswerFrame] = useState(null);
    const {width, fontScale} = useWindowDimensions();
    const [focused, setFocused] = useState(false), [editorHeight, setEditorHeight] = useState(0), [textHeight, setTextHeight] = useState(0), [answerTop, setAnswerTop] = useState(null);
    const editorRef = useRef(null), inputFrame = useRef(null), scrollOffset = useRef(0);
    // Fit the field inside the editor. Its native scrolling keeps the caret visible
    // when an answer is taller than the space above the fixed Check answer button.
    const availableAnswerHeight = answerTop !== null && editorHeight ? Math.max(0, editorHeight - answerTop - 4) : 0;
    const compactHeight = Math.max(72, Math.min(Math.max(96, textHeight, availableAnswerHeight), editorHeight ? editorHeight - 4 : 260));
    const keepAnswerVisible = useCallback(() => {
        if (!keyboardOpen || !focused || !editorHeight || !inputFrame.current) return;
        const {y, height} = inputFrame.current;
        const offset = scrollOffset.current;
        const next = y + height + 4 <= editorHeight ? 0
            : Math.max(0, y + height + 4 > offset + editorHeight ? y + height + 4 - editorHeight : y < offset ? y : offset);
        if (next !== offset) {
            scrollOffset.current = next;
            editorRef.current?.scrollTo({y: next, animated: false});
        }
    }, [keyboardOpen, focused, editorHeight]);
    useEffect(() => {keepAnswerVisible();}, [keepAnswerVisible, textHeight]);
    const {task, phase} = state, loading = ['idle','loading'].includes(phase), checking = phase === 'checking';
    const secondsUntilFreeCheck = useFreeCheckCountdown(state.freeCheckAvailableAt);
    const limited = secondsUntilFreeCheck > 0;
    const voice = useAnswerDictation({answer:state.answer,setAnswer:answer=>controller.setAnswer(answer),resetKey:task?.exercise?.id || task?.textToTranslate,disabled:loading || checking || limited || phase==='feedback'});
    useEffect(() => {
        if (state.freeCheckAvailableAt > 0 && secondsUntilFreeCheck === 0 && state.freeCheckAvailableAt <= Date.now()) void controller.refreshAccount();
    }, [state.freeCheckAvailableAt, secondsUntilFreeCheck, controller]);
    const registrationBonus = canUnlockRegistrationChecks(state.account);
    const exercise = task?.exercise;
    const promptLayoutKey = `${exercise?.id}:${state.hintOpen}:${width}:${fontScale || 1}`;
    // Decide from the last full-size layout, not the smaller layout produced by
    // shrinking. This prevents alternating font sizes as the available space changes.
    const compactSentence = keyboardOpen && editorHeight > 0 && normalAnswerFrame?.key === promptLayoutKey
        && normalAnswerFrame.y + 96 + 4 > editorHeight;
    useEffect(() => {
        if (!keyboardOpen) {
            scrollOffset.current = 0;
            editorRef.current?.scrollTo({y: 0, animated: false});
        }
    }, [keyboardOpen, exercise?.id]);
    const policy = exercise?.focus === 'grammar' ? getGrammarHintPolicy(exercise.rule, {variantId: exercise.variantId, examples: exercise.examples}) : null;
    const phrasal = isPhrasalVerbExercise(exercise);
    const hasHint = task?.hint && !policy?.required && (exercise?.focus === 'grammar' || exercise?.focus === 'campaign');
    return <View style={[styles.screen, rulePractice && {paddingTop: 8}, keyboardOpen && styles.compactScreen]}>
        {state.phase === 'feedback' && state.assessment ? <><ErrorMessage>{state.error}</ErrorMessage><Feedback state={state} controller={controller} onRetry={() => {setFocusOnRetry(true); controller.retry();}} /></>
            : phase === 'error' && !task ? <ScrollView contentContainerStyle={{paddingTop: 24}}><EmptyState icon="cloud-offline-outline" title="Let’s try that again"
                description={state.error} action="Try again" onAction={() => controller.retryLoading()} /></ScrollView>
                : <View style={styles.content}>
                    <ScrollView ref={editorRef} testID="practice-editor" keyboardShouldPersistTaps="handled" style={styles.editor}
                        accessibilityElementsHidden={checking} importantForAccessibility={checking ? 'no-hide-descendants' : 'auto'}
                        contentContainerStyle={[styles.editorContent, keyboardOpen && {gap: 12}]} automaticallyAdjustKeyboardInsets={false} automaticallyAdjustContentInsets={false} contentInsetAdjustmentBehavior="never"
                        onLayout={({nativeEvent}) => setEditorHeight(nativeEvent.layout.height)}
                        onScroll={({nativeEvent}) => {scrollOffset.current = nativeEvent.contentOffset.y;}} scrollEventThrottle={16}>
                    <View style={[styles.prompt, rulePractice && {paddingTop: 0}, keyboardOpen && styles.compactPrompt]}>
                        {loading ? <Skeleton /> : <>
                            {!!exercise?.context && <View style={styles.context}>
                                <Icon name="chatbubble-outline" size={16} color="#7b806f" style={{marginTop: 2}} />
                                <Body ui style={styles.contextText}>{exercise.context}</Body>
                            </View>}
                            <Body selectable weight="bold" accessibilityRole="header" style={[styles.sentence, compactSentence && styles.compactSentence]}>{task?.textToTranslate}</Body>
                            {(policy?.required || phrasal) && <View style={styles.instructionHint}>
                                <Icon name="bulb-outline" size={19} color={c.accent} />
                                <Body ui weight="semibold" style={styles.instruction}>Use {phrasal ? 'a phrasal verb' : policy.construction}</Body>
                            </View>}
                            {hasHint && (state.hintOpen ? <View style={styles.hint} testID="hint-panel"><Icon name="bulb-outline" size={20} color={c.accent} />
                                <Body ui style={{flex: 1, fontSize: 14, lineHeight: 22}}>{task.hint}</Body>
                                <IconButton name="close-outline" size={20} label="Hide hint" color={c.muted} onPress={() => controller.revealHint(false)} style={{minWidth: 28, minHeight: 30}} />
                            </View> : <Pressable accessibilityRole="button" accessibilityLabel="Show hint" accessibilityState={{expanded: false}} onPress={() => {setFocused(false); Keyboard.dismiss(); controller.revealHint(true);}} style={styles.hintTrigger}>
                                <Icon name="bulb-outline" size={19} color={c.accent} /><Body ui weight="semibold" style={styles.hintTitle}>Show hint</Body>
                                <Icon name="chevron-down-outline" size={19} color={c.accent} /></Pressable>)}
                        </>}
                    </View>
                    <View testID="translation-field" style={[styles.answerFrame, keyboardOpen && [styles.compactAnswer, {height: compactHeight}], loading && styles.loadingAnswer]}
                        onLayout={({nativeEvent}) => {
                            const previous = inputFrame.current;
                            inputFrame.current = nativeEvent.layout;
                            setAnswerTop(nativeEvent.layout.y);
                            if (keyboardOpen && !compactSentence) {
                                const y = nativeEvent.layout.y;
                                setNormalAnswerFrame(previous => previous?.key === promptLayoutKey && previous.y === y ? previous : {key: promptLayoutKey, y});
                            }
                            // Expanding a hint should not force it back offscreen. Reveal the
                            // field when it grows; selection and viewport changes also reveal it.
                            if (!previous || previous.height !== nativeEvent.layout.height
                                || (previous.y !== nativeEvent.layout.y && !state.hintOpen)) keepAnswerVisible();
                        }}
                    >
                    <TextInput testID="translation-input" accessibilityLabel="Your English translation" autoFocus={focusOnRetry} multiline scrollEnabled textAlignVertical="top"
                        onContentSizeChange={({nativeEvent}) => setTextHeight(nativeEvent.contentSize.height)}
                        onSelectionChange={keepAnswerVisible}
                        value={state.answer} onChangeText={voice.edit} editable={!loading && !checking} maxLength={199}
                        placeholder="Translate into English..." placeholderTextColor={c.muted} autoCorrect={false} spellCheck={false} autoCapitalize="sentences"
                        onFocus={() => {setFocused(true); setFocusOnRetry(false); if (state.hintOpen) controller.revealHint(false);}} onBlur={() => setFocused(false)}
                        style={[styles.answer, voice.supported && !loading && styles.answerWithVoice, focused && {borderColor: c.accent}]} />
                    {voice.supported && !loading && <Pressable testID="voice-answer" accessibilityRole="button" accessibilityLabel={voice.busy ? 'Stop voice input' : 'Speak your answer in English'}
                        accessibilityState={{disabled:checking || limited || voice.phase==='stopping',selected:voice.busy}} disabled={checking || limited || voice.phase==='stopping'}
                        onPress={()=>{Keyboard.dismiss();setFocused(false);voice.toggle();}} style={[styles.voiceButton,voice.busy && {borderColor:c.accent}]}>
                        <Icon name={voice.busy?'stop-circle-outline':'mic-outline'} size={22} color={c.accent}/>
                    </Pressable>}
                    </View>
                    <ErrorMessage>{voice.error}</ErrorMessage>
                    <ErrorMessage>{state.error}</ErrorMessage>
                    </ScrollView>
                    <View style={styles.footer} accessibilityElementsHidden={checking} importantForAccessibility={checking ? 'no-hide-descendants' : 'auto'}>
                    <Button testID="check-answer" onPress={() => {voice.cancel(); Keyboard.dismiss(); void controller.check();}} disabled={loading || limited} busy={checking}>
                        {checking ? 'Checking…' : limited ? `Try again in ${formatCountdownTime(secondsUntilFreeCheck)}` : 'Check answer'}</Button>
                    {!loading && !checking && registrationBonus && onSignIn && <Pressable accessibilityRole="button" onPress={onSignIn} style={{minHeight: 44, justifyContent: 'center', alignItems: 'center'}}>
                        <Body ui weight="semibold" style={{fontSize: 13, lineHeight: 20, color: c.accent}}>{REGISTRATION_CHECKS_LABEL}</Body></Pressable>}
                    {!loading && !checking && !keyboardOpen && <View style={styles.secondary}>
                        <Pressable accessibilityRole="button" disabled={limited} accessibilityState={{disabled: limited}} onPress={() => {voice.cancel();controller.reveal();}} style={[styles.secondaryButton, limited && {opacity: 0.4}]}><Body ui weight="semibold" muted style={styles.secondaryText}>Show answer</Body></Pressable>
                        <Body muted>·</Body><Pressable accessibilityRole="button" disabled={limited} accessibilityState={{disabled: limited}} onPress={() => {voice.cancel();controller.another();}} style={[styles.secondaryButton, limited && {opacity: 0.4}]}>
                            <Body ui weight="semibold" muted style={styles.secondaryText}>Try another sentence</Body></Pressable>
                    </View>}
                    </View>
                    {checking && <FrogEvaluationAnimation />}
                </View>}
    </View>;
}
const styles = StyleSheet.create({voiceButton:{position:'absolute',right:12,bottom:12,width:44,height:44,borderWidth:1,borderColor:'transparent',borderRadius:22,backgroundColor:c.accentSoft,alignItems:'center',justifyContent:'center'},screen: {flex: 1, width: '100%', maxWidth: 740, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 16, paddingBottom: 16},
    compactSentence: {fontSize: 20, lineHeight: 28},
    compactScreen: {paddingTop: 8, paddingBottom: 8}, compactPrompt: {paddingTop: 0, paddingBottom: 4, gap: 12},
    content: {position: 'relative', flex: 1, minHeight: 0, gap: 12}, editor: {flex: 1, minHeight: 0}, editorContent: {flexGrow: 1, gap: 16, paddingBottom: 4},
    context: {flexDirection: 'row', alignItems: 'flex-start', gap: 8},
    contextText: {flex: 1, minWidth: 0, fontSize: 14, lineHeight: 21, color: '#7b806f'},
    footer: {flexShrink: 0, gap: 8}, prompt: {paddingTop: 8, paddingBottom: 8, gap: 18}, sentence: {fontSize: 25, lineHeight: 34},
    loadingAnswer: {flex: 0, height: 140, minHeight: 140, maxHeight: 140},
    compactAnswer: {flex: 0, minHeight: 72, maxHeight: undefined},
    answerFrame: {position: 'relative', minHeight: 120, maxHeight: 260, flex: 1},
    answerWithVoice: {paddingRight: 72},
    answer: {minHeight: 0, flex: 1, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, borderRadius: 18,
        padding: 16, fontFamily: fonts.medium, fontSize: 18, lineHeight: 28, color: c.text},
    instructionHint: {flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', maxWidth: '100%', gap: 8,
        backgroundColor: c.accentSoft, borderRadius: 24, minHeight: 40, paddingHorizontal: 14, paddingVertical: 8},
    instruction: {fontSize: 14, lineHeight: 22, color: c.accent, flexShrink: 1},
    hintTitle: {color: c.accent, fontSize: 14, lineHeight: 22, flexShrink: 1}, hintTrigger: {flexDirection: 'row', gap: 8, backgroundColor: 'transparent', borderWidth: 1, borderColor: c.accent, alignSelf: 'flex-start', alignItems: 'center', paddingHorizontal: 14, minHeight: 44, borderRadius: 24},
    hint: {backgroundColor: c.accentSoft, flexDirection: 'row', padding: 14, gap: 10, borderRadius: 13},
    secondary: {flexDirection: 'row', flexWrap: 'wrap', gap: 7, justifyContent: 'center', alignItems: 'center'}, secondaryButton: {minHeight: 44, justifyContent: 'center', paddingHorizontal: 3},
    secondaryText: {fontSize: 13, lineHeight: 21}, scope: {flexDirection: 'row', gap: 5, alignItems: 'center', minHeight: 38, marginTop: -8, marginBottom: 4}});
