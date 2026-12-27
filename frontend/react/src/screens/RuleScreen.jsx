import React from 'react';
import {Pressable, ScrollView, StyleSheet, View} from 'react-native';
import {Body, Button, Icon, NativeRichText, StatusDot} from '../components/ui';
import {colors as c} from '../theme';
import {statusLabel} from '../services/presentation.mjs';
import {rulePage} from './CatalogueScreens';
import {getGrammarVariants} from '../generated/learning.mjs';
function Section({section}) {
    return <View style={{gap: 12}}>{section.title && <Body weight="bold" style={{fontSize: 21, lineHeight: 29}}>{section.title}</Body>}
        {section.html && <NativeRichText runs={section.html} />}
        {section.badges?.map((runs, index) => <View key={index} style={{flexDirection: 'row', gap: 10}}><Body>•</Body><NativeRichText style={{flex: 1}} runs={runs} /></View>)}
        {section.rows && <ScrollView horizontal showsHorizontalScrollIndicator contentContainerStyle={{paddingBottom: 8}}>
            <View style={styles.table}>{section.headers && <View style={[styles.tableRow, {backgroundColor: c.accentSoft}]}>{section.headers.map((header, index) => <View key={index} style={styles.cell}><Body ui weight="semibold" style={{fontSize: 13}}>{header}</Body></View>)}</View>}
                {section.rows.map((row, index) => <View key={index} style={styles.tableRow}>{row.map((runs, column) => <View key={column} style={styles.cell}><NativeRichText runs={runs} style={{fontSize: 16, lineHeight: 24}} /></View>)}</View>)}
            </View></ScrollView>}
        {section.items && <View style={{backgroundColor: c.accentSoft, borderRadius: 16, padding: 17, gap: 14}}>{section.items.map((parts, index) => <View key={index} style={{gap: 4}}>
            {parts.map((runs, part) => <NativeRichText key={part} runs={runs} style={part ? {color: c.muted, fontSize: 15} : {}} />)}</View>)}</View>}
        {section.bullets?.map((runs, index) => <NativeRichText key={index} runs={runs} />)}
        {section.hint && <NativeRichText runs={section.hint} style={{color: c.muted, fontSize: 15}} />}
        {section.note && <View style={{backgroundColor: c.accentSoft, borderRadius: 14, padding: 15, flexDirection: 'row', gap: 10}}><Icon name="bulb-outline" size={20} color={c.accent} />
            <NativeRichText runs={section.note} style={{fontSize: 15, lineHeight: 23, flex: 1}} /></View>}
    </View>;
}
export default function RuleScreen({id, state, onBack, onPractice}) {
    const data = rulePage(id), stats = state.statistics.find(item => item.rule === id);
    const variants = getGrammarVariants(id).map(definition => ({...definition, status: 'not defined', ...stats?.mastery?.variants?.find(part => part.id === definition.id)}));
    const practised = variants.filter(part => part.tested ?? ['learned','recovered','mastered','needs practice','in progress'].includes(part.status)).length;
    if (!data) return <View style={{padding: 24}}><Body>Rule not found.</Body><Button onPress={onBack}>Back to Grammar</Button></View>;
    return <ScrollView contentContainerStyle={styles.page} showsVerticalScrollIndicator={false}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back to Grammar" onPress={onBack} style={styles.back}><Icon name="chevron-back-outline" size={20} color={c.muted} /><Body ui muted style={{fontSize: 16}}>Grammar</Body></Pressable>
        <View style={{gap: 16, marginBottom: 10}}><Body weight="bold" accessibilityRole="header" style={styles.title}>{data.title}</Body>
            <View style={{flexDirection: 'row', gap: 9, alignItems: 'center'}}><StatusDot status={stats?.status} /><Body ui muted style={{fontSize: 14}}>{statusLabel(stats?.status)} · {stats?.level || ''}</Body></View></View>
        {data.sections.map((section, index) => <Section key={`${section.type}:${index}`} section={section} />)}
        {variants.length > 0 && <View style={styles.coverage} testID="rule-practice-coverage">
            <View style={styles.coverageHeading}>
                <Body ui weight="semibold" accessibilityRole="header" style={{fontSize: 14, lineHeight: 22}}>In this rule</Body>
                <Body ui muted style={{fontSize: 13, lineHeight: 22}}>{practised}/{variants.length} practised</Body>
            </View>
            {variants.map(part => <View key={part.id} style={styles.subtopic}>
                <StatusDot status={part.status} />
                <Body ui style={{fontSize: 14, lineHeight: 22, flex: 1}}>{part.en || part.id}</Body>
            </View>)}
        </View>}
        <Button onPress={onPractice} style={{marginTop: 8}}>Practise this rule</Button>
    </ScrollView>;
}
const styles = StyleSheet.create({page: {padding: 22, paddingBottom: 36, gap: 30, width: '100%', maxWidth: 760, alignSelf: 'center'},
    back: {minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 5, marginLeft: -7, marginBottom: -8}, title: {fontSize: 30, lineHeight: 39},
    coverage: {gap: 14}, coverageHeading: {flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 12, rowGap: 4},
    subtopic: {flexDirection: 'row', alignItems: 'center', gap: 10},
    table: {borderWidth: 1, borderColor: c.border, borderRadius: 12, overflow: 'hidden', backgroundColor: c.surface}, tableRow: {flexDirection: 'row', borderBottomWidth: 1, borderColor: c.border},
    cell: {width: 150, padding: 12, justifyContent: 'center', borderRightWidth: 1, borderColor: c.border}});
