import React, {useCallback, useEffect, useRef, useState} from 'react';
import {Keyboard, Pressable, ScrollView, StyleSheet, TextInput, View} from 'react-native';
import {Body, Button, EmptyState, ErrorMessage, Icon, IconButton, Skeleton} from '../components/ui';
import Feedback from '../components/Feedback';
import FrogEvaluationAnimation from '../components/FrogEvaluationAnimation';
import {colors as c, fonts} from '../theme';
import {getGrammarHintPolicy, isPhrasalVerbExercise} from '../generated/learning.mjs';
export default function PracticeScreen({state, controller, speech, keyboardOpen = false}) {
    const [focused, setFocused] = useState(false), [editorHeight, setEditorHeight] = useState(0), [textHeight, setTextHeight] = useState(0);
    const editorRef = useRef(null), inputFrame = useRef(null), scrollOffset = useRef(0);
    // Fit the field inside the editor. Its native scrolling keeps the caret visible
    // when an answer is taller than the space above the fixed Check answer button.
    const compactHeight = Math.max(72, Math.min(Math.max(96, textHeight), editorHeight ? editorHeight - 4 : 260, 260));
    const keepAnswerVisible = useCallback(() => {
        if (!keyboardOpen || !focused || !editorHeight || !inputFrame.current) return;
        const {y, height} = inputFrame.current;
        const offset = scrollOffset.current;
        const next = Math.max(0, y + height + 4 > offset + editorHeight ? y + height + 4 - editorHeight : y < offset ? y : offset);
        if (next !== offset) {
            scrollOffset.current = next;
            editorRef.current?.scrollTo({y: next, animated: false});
        }
    }, [keyboardOpen, focused, editorHeight]);
    useEffect(() => {keepAnswerVisible();}, [keepAnswerVisible, textHeight]);
    const {task, phase} = state, loading = ['idle','loading'].includes(phase), checking = phase === 'checking';
    const exercise = task?.exercise;
    const policy = exercise?.focus === 'grammar' ? getGrammarHintPolicy(exercise.rule, {variantId: exercise.variantId, examples: exercise.examples}) : null;
    const phrasal = isPhrasalVerbExercise(exercise);
    const hasHint = task?.hint && (exercise?.focus === 'grammar' || exercise?.focus === 'campaign');
    return <View style={styles.screen}>
        {state.phase === 'feedback' && state.assessment ? <><ErrorMessage>{state.error}</ErrorMessage><Feedback state={state} controller={controller} speech={speech} /></>
            : phase === 'error' && !task ? <ScrollView contentContainerStyle={{paddingTop: 24}}><EmptyState icon="cloud-offline-outline" title="Let’s try that again"
                description={state.error} action="Try again" onAction={() => controller.retryLoading()} /></ScrollView>
                : <View style={styles.content}>
                    <ScrollView ref={editorRef} testID="practice-editor" keyboardShouldPersistTaps="handled" style={styles.editor}
                        accessibilityElementsHidden={checking} importantForAccessibility={checking ? 'no-hide-descendants' : 'auto'}
                        contentContainerStyle={styles.editorContent} automaticallyAdjustKeyboardInsets={false} automaticallyAdjustContentInsets={false} contentInsetAdjustmentBehavior="never"
                        onLayout={({nativeEvent}) => setEditorHeight(nativeEvent.layout.height)}
                        onScroll={({nativeEvent}) => {scrollOffset.current = nativeEvent.contentOffset.y;}} scrollEventThrottle={16}>
                    <View style={styles.prompt}>
                        {loading ? <Skeleton /> : <>
                            {!!exercise?.context && <Body muted style={{fontSize: 14}}>{exercise.context}</Body>}
                            <Body selectable weight="bold" accessibilityRole="header" style={styles.sentence}>{task?.textToTranslate}</Body>
                            {(policy?.required || phrasal) && <Body ui style={styles.instruction}>Use <Body ui weight="semibold" style={styles.instruction}>
                                {phrasal ? 'a phrasal verb' : policy.construction}</Body></Body>}
                            {hasHint && (state.hintOpen ? <View style={styles.hint} testID="hint-panel"><Icon name="bulb-outline" size={20} color={c.accent} />
                                <Body ui style={{flex: 1, fontSize: 14, lineHeight: 22}}>{task.hint}</Body>
                                <IconButton name="close-outline" size={20} label="Hide hint" color={c.muted} onPress={() => controller.revealHint(false)} style={{minWidth: 28, minHeight: 30}} />
                            </View> : <Pressable accessibilityRole="button" accessibilityLabel="Show hint" accessibilityState={{expanded: false}} onPress={() => controller.revealHint(true)} style={styles.hintTrigger}>
                                <Icon name="bulb-outline" size={19} color={c.accent} /><Body ui weight="semibold" style={styles.hintTitle}>Show hint</Body>
                                <Icon name="chevron-down-outline" size={19} color={c.accent} /></Pressable>)}
                        </>}
                    </View>
                    <TextInput testID="translation-input" accessibilityLabel="Your English translation" multiline scrollEnabled textAlignVertical="top"
                        onContentSizeChange={({nativeEvent}) => setTextHeight(nativeEvent.contentSize.height)}
                        onSelectionChange={keepAnswerVisible}
                        onLayout={({nativeEvent}) => {
                            const previous = inputFrame.current;
                            inputFrame.current = nativeEvent.layout;
                            // Expanding a hint should not force it back offscreen. Reveal the
                            // field when it grows; selection and viewport changes also reveal it.
                            if (!previous || previous.height !== nativeEvent.layout.height) keepAnswerVisible();
                        }}
                        value={state.answer} onChangeText={answer => controller.setAnswer(answer)} editable={!loading && !checking} maxLength={199}
                        placeholder="Translate into English..." placeholderTextColor={c.muted} autoCorrect={false} spellCheck={false} autoCapitalize="sentences"
                        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
                        style={[styles.answer, keyboardOpen && [styles.compactAnswer, {height: compactHeight}], loading && styles.loadingAnswer, focused && {borderColor: c.accent}]} />
                    <ErrorMessage>{state.error}</ErrorMessage>
                    </ScrollView>
                    <View style={styles.footer} accessibilityElementsHidden={checking} importantForAccessibility={checking ? 'no-hide-descendants' : 'auto'}>
                    <Button testID="check-answer" onPress={() => {Keyboard.dismiss(); void controller.check();}} disabled={loading} busy={checking}>
                        {checking ? 'Checking…' : 'Check answer'}</Button>
                    {!loading && !checking && !keyboardOpen && <View style={styles.secondary}>
                        <Pressable accessibilityRole="button" onPress={() => controller.reveal()} style={styles.secondaryButton}><Body ui weight="semibold" muted style={styles.secondaryText}>Show answer</Body></Pressable>
                        <Body muted>·</Body><Pressable accessibilityRole="button" onPress={() => controller.another()} style={styles.secondaryButton}>
                            <Body ui weight="semibold" muted style={styles.secondaryText}>Try another sentence</Body></Pressable>
                    </View>}
                    </View>
                    {checking && <FrogEvaluationAnimation />}
                </View>}
    </View>;
}
const styles = StyleSheet.create({screen: {flex: 1, width: '100%', maxWidth: 740, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 16, paddingBottom: 16},
    content: {position: 'relative', flex: 1, minHeight: 0, gap: 12}, editor: {flex: 1, minHeight: 0}, editorContent: {flexGrow: 1, gap: 16, paddingBottom: 4},
    footer: {flexShrink: 0, gap: 8}, prompt: {paddingTop: 8, paddingBottom: 8, gap: 18}, sentence: {fontSize: 25, lineHeight: 34},
    loadingAnswer: {flex: 0, height: 140, minHeight: 140, maxHeight: 140},
    compactAnswer: {flex: 0, minHeight: 72},
    answer: {minHeight: 120, maxHeight: 260, flex: 1, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, borderRadius: 18,
        padding: 16, fontFamily: fonts.medium, fontSize: 18, lineHeight: 28, color: c.text},
    instruction: {fontSize: 14, lineHeight: 22, color: c.text},
    hintTitle: {color: c.accent, fontSize: 14, lineHeight: 22, flexShrink: 1}, hintTrigger: {flexDirection: 'row', gap: 8, backgroundColor: 'transparent', borderWidth: 1, borderColor: c.accent, alignSelf: 'flex-start', alignItems: 'center', paddingHorizontal: 14, minHeight: 44, borderRadius: 24},
    hint: {backgroundColor: c.accentSoft, flexDirection: 'row', padding: 14, gap: 10, borderRadius: 13},
    secondary: {flexDirection: 'row', flexWrap: 'wrap', gap: 7, justifyContent: 'center', alignItems: 'center'}, secondaryButton: {minHeight: 44, justifyContent: 'center', paddingHorizontal: 3},
    secondaryText: {fontSize: 13, lineHeight: 21}, scope: {flexDirection: 'row', gap: 5, alignItems: 'center', minHeight: 38, marginTop: -8, marginBottom: 4}});
