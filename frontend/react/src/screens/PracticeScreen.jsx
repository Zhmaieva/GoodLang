import React, {useState} from 'react';
import {Keyboard, Pressable, ScrollView, StyleSheet, TextInput, View} from 'react-native';
import {Body, Button, EmptyState, ErrorMessage, Icon, IconButton, Skeleton} from '../components/ui';
import Feedback from '../components/Feedback';
import {colors as c, fonts} from '../theme';
import {getGrammarHintPolicy, isPhrasalVerbExercise, RULE_LABELS} from '../generated/learning.mjs';
export default function PracticeScreen({state, controller, speech, keyboardOpen = false}) {
    const [focused, setFocused] = useState(false);
    const {task, phase} = state, loading = ['idle','loading'].includes(phase), checking = phase === 'checking';
    const exercise = task?.exercise;
    const policy = exercise?.focus === 'grammar' ? getGrammarHintPolicy(exercise.rule, {variantId: exercise.variantId, examples: exercise.examples}) : null;
    const phrasal = isPhrasalVerbExercise(exercise);
    const hasHint = task?.hint && (exercise?.focus === 'grammar' || exercise?.focus === 'campaign');
    return <View style={styles.screen}>
        {state.fixedRule && <Pressable accessibilityRole="button" onPress={() => controller.practiseAll()} style={styles.scope}>
            <Icon name="chevron-back-outline" size={17} color={c.muted} /><Body ui muted style={{fontSize: 13}}>All practice · {RULE_LABELS[state.fixedRule]}</Body></Pressable>}
        {state.phase === 'feedback' && state.assessment ? <><ErrorMessage>{state.error}</ErrorMessage><Feedback state={state} controller={controller} speech={speech} /></>
            : phase === 'error' && !task ? <ScrollView contentContainerStyle={{paddingTop: 24}}><EmptyState icon="cloud-offline-outline" title="Let’s try that again"
                description={state.error} action="Try again" onAction={() => controller.retryLoading()} /></ScrollView>
                : <View style={styles.content}>
                    <View style={styles.editor}>
                    <ScrollView keyboardShouldPersistTaps="handled" style={[styles.promptScroll, keyboardOpen && {maxHeight: '45%'}]} contentContainerStyle={styles.prompt} automaticallyAdjustKeyboardInsets={false}>
                        {loading ? <Skeleton /> : <>
                            {!!exercise?.context && <Body muted style={{fontSize: 14}}>{exercise.context}</Body>}
                            <Body selectable weight="bold" accessibilityRole="header" style={styles.sentence}>{task?.textToTranslate}</Body>
                            {(policy?.required || phrasal) && <View style={styles.required}><Icon name="bulb-outline" size={19} color={c.accent} />
                                <Body ui weight="semibold" style={styles.hintTitle}>{phrasal ? 'Use a phrasal verb' : `Use ${policy.construction}`}</Body></View>}
                            {hasHint && (state.hintOpen ? <View style={styles.hint} testID="hint-panel"><Icon name="bulb-outline" size={20} color={c.accent} />
                                <Body ui style={{flex: 1, fontSize: 14, lineHeight: 22}}>{task.hint}</Body>
                                <IconButton name="close-outline" size={20} label="Hide hint" color={c.muted} onPress={() => controller.revealHint(false)} style={{minWidth: 28, minHeight: 30}} />
                            </View> : <Pressable accessibilityRole="button" accessibilityLabel="Show hint" accessibilityState={{expanded: false}} onPress={() => controller.revealHint(true)} style={styles.hintTrigger}>
                                <Icon name="bulb-outline" size={19} color={c.accent} /><Body ui weight="semibold" style={styles.hintTitle}>Show hint</Body></Pressable>)}
                        </>}
                    </ScrollView>
                    <TextInput testID="translation-input" accessibilityLabel="Your English translation" multiline textAlignVertical="top"
                        value={state.answer} onChangeText={answer => controller.setAnswer(answer)} editable={!loading && !checking} maxLength={199}
                        placeholder="Translate into English..." placeholderTextColor={c.muted} autoCorrect={false} spellCheck={false} autoCapitalize="sentences"
                        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
                        style={[styles.answer, keyboardOpen && styles.compactAnswer, focused && {borderColor: c.accent}]} />
                    <ErrorMessage>{state.error}</ErrorMessage>
                    </View>
                    <View style={styles.footer}>
                    <Button testID="check-answer" onPress={() => {Keyboard.dismiss(); void controller.check();}} disabled={loading} busy={checking}>
                        {checking ? 'Checking…' : 'Check answer'}</Button>
                    {!loading && !checking && !keyboardOpen && <View style={styles.secondary}>
                        <Pressable accessibilityRole="button" onPress={() => controller.reveal()} style={styles.secondaryButton}><Body ui weight="semibold" muted style={styles.secondaryText}>Show answer</Body></Pressable>
                        <Body muted>·</Body><Pressable accessibilityRole="button" onPress={() => controller.another()} style={styles.secondaryButton}>
                            <Body ui weight="semibold" muted style={styles.secondaryText}>Try another sentence</Body></Pressable>
                    </View>}
                    </View>
                </View>}
    </View>;
}
const styles = StyleSheet.create({screen: {flex: 1, width: '100%', maxWidth: 740, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 16, paddingBottom: 16},
    content: {flex: 1, minHeight: 0, gap: 12}, editor: {flex: 1, minHeight: 0, gap: 16},
    footer: {flexShrink: 0, gap: 8}, promptScroll: {flexGrow: 0, flexShrink: 1, maxHeight: '55%'}, prompt: {paddingTop: 8, paddingBottom: 8, gap: 18}, sentence: {fontSize: 25, lineHeight: 34},
    compactAnswer: {minHeight: 72},
    answer: {minHeight: 120, maxHeight: 260, flex: 1, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, borderRadius: 18,
        padding: 16, fontFamily: fonts.medium, fontSize: 18, lineHeight: 28, color: c.text},
    required: {flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', maxWidth: '100%', paddingHorizontal: 13, paddingVertical: 9, backgroundColor: c.accentSoft, borderRadius: 13},
    hintTitle: {color: c.accent, fontSize: 14, lineHeight: 22, flexShrink: 1}, hintTrigger: {flexDirection: 'row', gap: 8, backgroundColor: c.accentSoft, alignSelf: 'flex-start', alignItems: 'center', paddingHorizontal: 14, minHeight: 42, borderRadius: 24},
    hint: {backgroundColor: c.accentSoft, flexDirection: 'row', padding: 14, gap: 10, borderRadius: 13},
    secondary: {flexDirection: 'row', flexWrap: 'wrap', gap: 7, justifyContent: 'center', alignItems: 'center'}, secondaryButton: {minHeight: 44, justifyContent: 'center', paddingHorizontal: 3},
    secondaryText: {fontSize: 13, lineHeight: 21}, scope: {flexDirection: 'row', gap: 5, alignItems: 'center', minHeight: 38, marginTop: -8, marginBottom: 4}});
