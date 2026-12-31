import {hasDistinctNaturalAnswer} from '../../../resources/naturalAnswer.mjs';
import React from 'react';
import {ScrollView, StyleSheet, Text, View} from 'react-native';
import {Body, Button, Card, Divider, Icon} from './ui';
import {colors as c, fonts} from '../theme';
import {feedbackPresentation, highlightedRuns} from '../services/presentation.mjs';
function CorrectedText({text, answer, notes}) {
    const knownWords = new Set(answer.toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu) || []);
    const corrections = notes.filter(note => note.correction).map(note => ({...note, fragment: note.correction}));
    const runs = corrections.length ? highlightedRuns(text, corrections) : (text.match(/[\p{L}\p{N}]+|[^\p{L}\p{N}]+/gu) || []).map(part => ({
        text: part, kind: /[\p{L}\p{N}]/u.test(part) && !knownWords.has(part.toLocaleLowerCase()),
    }));
    return <Body selectable style={styles.correctSentence}>{runs.map((run, index) => <Text key={index} style={run.kind && {fontFamily: fonts.bold}}>{run.text}</Text>)}</Body>;
}
export default function Feedback({state, controller, onRetry}) {
    const {assessment, task, answer} = state;
    if (assessment.revealed) return <View style={{flex: 1}} testID="answer-feedback">
        <ScrollView style={{flex: 1}} showsVerticalScrollIndicator={false}>
            <Card style={[styles.content, styles.revealedCard]} testID="revealed-answer-card">
                {!!task.exercise.context && <Body ui muted style={styles.original}>{task.exercise.context}</Body>}
                <Body ui selectable muted style={styles.revealedOriginal}>{task.textToTranslate}</Body>
                <Body selectable weight="bold" style={styles.revealedSentence}>{assessment.correctAnswer}</Body>
            </Card>
        </ScrollView>
        <View style={[styles.actions, styles.revealedActions]}>
            <Button testID="continue" onPress={() => controller.continue()}>Continue</Button>
            <Button testID="try-it-myself" secondary onPress={onRetry || (() => controller.retry())}>Try it myself</Button>
        </View>
    </View>;
    const {accepted, notes, feedback, title} = feedbackPresentation(assessment, task.exercise);
    const naturalAnswer = assessment.naturalAnswer?.trim();
    const natural = accepted ? hasDistinctNaturalAnswer(naturalAnswer, answer)
        : hasDistinctNaturalAnswer(naturalAnswer, answer, assessment.correctAnswer);
    return <View style={{flex: 1}} testID="answer-feedback">
        <ScrollView style={{flex: 1}} showsVerticalScrollIndicator={false}><Card style={styles.content} testID="feedback-card">
            {!!task.exercise.context && <Body ui muted style={styles.original}>{task.exercise.context}</Body>}
            <Body ui selectable muted style={styles.original}>{task.textToTranslate}</Body>
            {!assessment.revealed && <View style={[styles.answerBox, accepted && styles.acceptedBox]} testID="feedback-your-answer">
                {accepted ? <View style={styles.acceptedHeading} accessibilityRole="header" accessibilityLiveRegion="polite">
                    <Icon name="checkmark-outline" size={18} color={c.accent} />
                    <Body ui weight="semibold" style={[styles.answerLabel, {color: c.accent}]}>Accepted</Body>
                </View> : <Body ui muted weight="semibold" style={styles.answerLabel}>Your answer</Body>}
                <Body selectable style={styles.sentence}>{highlightedRuns(answer, notes).map((run, index) => <Text key={index} style={run.kind && {
                    textDecorationColor: run.kind === 'grammar' ? c.error : c.vocabulary,
                    textDecorationLine: 'underline', textDecorationStyle: run.kind === 'grammar' ? 'wavy' : 'dotted',
                }}>{run.text}</Text>)}</Body>
            </View>}
            {!accepted && !!assessment.correctAnswer && <View style={styles.block}>
                <Body ui weight="semibold" style={styles.correctLabel}>{assessment.revealed ? 'EXAMPLE TRANSLATION' : 'CORRECT'}</Body>
                <CorrectedText text={assessment.correctAnswer} answer={answer} notes={notes} />
            </View>}
            {natural && <View style={styles.block}>
                <View style={{flexDirection: 'row', alignItems: 'center', gap: 8}}>
                    <Body ui weight="semibold" style={styles.correctLabel}>MORE NATURAL</Body>
                </View>
                <CorrectedText text={naturalAnswer} answer={answer} notes={[]} />
            </View>}
            {!assessment.revealed && (!accepted && assessment.meaning === 'uncertain') && <Body ui muted accessibilityRole="header" accessibilityLiveRegion="polite" style={{fontSize: 15}}>{title}</Body>}
            {(notes.length > 0 || feedback) && <><Divider />{notes.map((note, index) => <View key={index} style={styles.noteRow}>
                <View style={[styles.category, {borderColor: note.kind === 'grammar' ? c.error : c.vocabulary}]}>
                    <Body ui weight="semibold" style={{fontSize: 10, lineHeight: 16, color: note.kind === 'grammar' ? c.error : c.vocabulary}}>{note.kind === 'grammar' ? '{ }  Grammar' : 'Aa  Vocabulary'}</Body>
                </View>
                <Body ui style={[styles.note, {flexGrow: 1, flexShrink: 1, flexBasis: 140}]}>{!!note.fragment && <Text style={{fontFamily: fonts.uiSemibold}}>{note.fragment}</Text>}
                    {note.fragment && note.correction ? ' → ' : ''}<Text style={{fontFamily: fonts.uiSemibold}}>{note.correction}</Text>
                    {note.explanation ? `${note.fragment || note.correction ? ' — ' : ''}${note.explanation}` : ''}</Body>
            </View>)}{!!feedback && <Body ui muted style={styles.note}>{feedback}</Body>}</>}
        </Card></ScrollView>
        <View style={styles.actions}>{!accepted && !assessment.revealed && <Button secondary onPress={onRetry || (() => controller.retry())} style={{flex: 1, paddingHorizontal: 10}}>Try again</Button>}
            <Button testID="continue" onPress={() => controller.continue()} style={{flex: 1, paddingHorizontal: 10}}>Continue</Button>
        </View>
    </View>;
}
const styles = StyleSheet.create({content: {padding: 18, gap: 16, paddingBottom: 22}, original: {fontSize: 14, lineHeight: 21},
    revealedCard: {borderRadius: 16, padding: 20, gap: 16},
    revealedOriginal: {fontSize: 16, lineHeight: 24},
    revealedSentence: {fontSize: 24, lineHeight: 33},
    revealedActions: {flexDirection: 'column'},
    answerBox: {padding: 15, borderRadius: 9, backgroundColor: '#f1f2ee', gap: 10}, answerLabel: {fontSize: 12, lineHeight: 18},
    acceptedBox: {backgroundColor: c.accentSoft}, acceptedHeading: {flexDirection: 'row', alignItems: 'center', gap: 8},
    block: {gap: 8, paddingHorizontal: 3}, correctLabel: {color: c.accent, fontSize: 10, lineHeight: 16, letterSpacing: 0.8},
    sentence: {fontSize: 22, lineHeight: 30}, correctSentence: {fontSize: 18, lineHeight: 26},
    category: {alignSelf: 'flex-start', paddingHorizontal: 7, paddingVertical: 2, borderWidth: 1, borderRadius: 20},
    noteRow: {flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', columnGap: 10, rowGap: 6},
    note: {fontSize: 13, lineHeight: 20, color: '#50504d'},
    actions: {flexDirection: 'row', gap: 12, paddingTop: 12}});
