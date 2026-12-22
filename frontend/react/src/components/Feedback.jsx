import React from 'react';
import {ScrollView, StyleSheet, Text, View} from 'react-native';
import {Body, Button, Card, Divider, IconButton} from './ui';
import {colors as c, fonts} from '../theme';
import {feedbackPresentation, highlightedRuns} from '../services/presentation.mjs';
function Label({children}) {return <Body ui muted style={styles.label}>{children}</Body>;}
export default function Feedback({state, controller, speech}) {
    const {assessment, task, answer} = state;
    const {accepted, notes, feedback, title} = feedbackPresentation(assessment, task.exercise);
    const natural = assessment.naturalAnswer && assessment.naturalAnswer !== assessment.correctAnswer && assessment.naturalAnswer !== answer;
    return <Card style={{flex: 1}} testID="answer-feedback"><ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {!!task.exercise.context && <Body muted>{task.exercise.context}</Body>}
        <View style={styles.block}><Label>Original</Label><Body selectable muted style={styles.sentence}>{task.textToTranslate}</Body></View>
        {!assessment.revealed && <View style={styles.block}><Label>Your answer</Label><Body selectable style={styles.sentence}>
            {highlightedRuns(answer, notes).map((run, index) => <Text key={index} style={run.kind && {color: run.kind === 'grammar' ? c.error : c.vocabulary,
                textDecorationLine: 'underline', textDecorationStyle: run.kind === 'grammar' ? 'solid' : 'dotted'}}>{run.text}</Text>)}</Body></View>}
        {!!assessment.correctAnswer && <View style={styles.block}><Label>{assessment.revealed ? 'Example translation' : 'Correct'}</Label>
            <Body selectable weight="bold" style={styles.sentence}>{assessment.correctAnswer}</Body></View>}
        {natural && <View style={styles.block}><View style={{flexDirection: 'row', alignItems: 'center', gap: 12}}><Label>More natural</Label>
            {speech && <IconButton name="volume-medium-outline" size={20} label="Listen to a more natural translation" onPress={() => {
                speech.stop(); speech.speak(assessment.naturalAnswer, {language: 'en-US', rate: 0.9});
            }} />}</View><Body selectable weight="bold" style={styles.sentence}>{assessment.naturalAnswer}</Body></View>}
        {!assessment.revealed && <Body ui muted accessibilityRole="header" accessibilityLiveRegion="polite" style={{fontSize: 15}}>{title}</Body>}
        {(notes.length > 0 || feedback) && <><Divider />{notes.map((note, index) => <View key={index} style={{gap: 8}}>
            <View style={[styles.category, {borderColor: note.kind === 'grammar' ? c.error : c.vocabulary,
                backgroundColor: note.kind === 'grammar' ? c.error : '#fff'}]}>
                <Body ui weight="semibold" style={{fontSize: 12, color: note.kind === 'grammar' ? '#fff' : c.vocabulary}}>{note.kind === 'grammar' ? '{ }  Grammar' : 'Aa  Vocabulary'}</Body>
            </View>
            <Body ui style={styles.note}>{!!note.fragment && <Text style={{color: c.muted, textDecorationLine: 'line-through'}}>{note.fragment}</Text>}
                {note.fragment && note.correction ? '  →  ' : ''}<Text style={{fontFamily: fonts.uiSemibold}}>{note.correction}</Text>
                {note.explanation ? `${note.fragment || note.correction ? ' — ' : ''}${note.explanation}` : ''}</Body></View>)}
            {!!feedback && <Body ui muted style={styles.note}>{feedback}</Body>}</>}
        {!accepted && assessment.queuedPhrasalVerb && <Body ui muted style={styles.note}>The phrasal verb “{task.exercise.target?.word}” was added to Vocabulary → Needs practice.</Body>}
    </ScrollView><View style={styles.actions}>{!accepted && !assessment.revealed && <Button secondary onPress={() => controller.retry()} style={{flex: 1, paddingHorizontal: 10}}>Try again</Button>}
        <Button testID="continue" onPress={() => controller.continue()} style={{flex: 1, paddingHorizontal: 10}}>Continue</Button></View></Card>;
}
const styles = StyleSheet.create({content: {padding: 22, gap: 25, paddingBottom: 28}, block: {gap: 13},
    label: {alignSelf: 'flex-start', borderWidth: 1, borderColor: c.border, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 3, fontSize: 12, lineHeight: 20},
    sentence: {fontSize: 22, lineHeight: 32}, category: {alignSelf: 'flex-start', paddingHorizontal: 12, paddingVertical: 3, borderWidth: 1, borderRadius: 20},
    note: {fontSize: 14, lineHeight: 23}, actions: {flexDirection: 'row', gap: 12, padding: 18, borderTopWidth: 1, borderColor: c.border}});
