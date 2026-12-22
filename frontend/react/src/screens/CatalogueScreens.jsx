import React, {useMemo, useState} from 'react';
import {FlatList, Platform, Pressable, ScrollView, StyleSheet, View} from 'react-native';
import {Body, Button, Card, EmptyState, Icon, IconButton, NativeRichText, SearchField, Sheet, StatusDot} from '../components/ui';
import {colors as c} from '../theme';
import {getGrammarVariant, getGrammarVariants, inferUserLevel, matchesCatalogueLevel} from '../generated/learning.mjs';
import content from '../generated/content.json';
const bands = [['all','All'],['beginner','A1–A2'],['intermediate','B1–B2'],['advanced','C1–C2']];
const rulePage = id => content.rules.find(rule => rule.id === id);
function Filters({band, setBand, weak, setWeak, query, setQuery, search}) {
    return <View style={{gap: 14, marginBottom: 18}}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap: 8, alignItems: 'center', paddingVertical: 4}}>
            {bands.map(([value, label]) => <Pressable key={value} accessibilityRole="button" accessibilityState={{selected: band === value}} hitSlop={4}
                onPress={() => setBand(value)} style={[styles.chip, styles.catalogueChip, band === value && styles.activeChip]}>
                <Body ui weight="semibold" style={{fontSize: 14, color: band === value ? '#fff' : c.text}}>{label}</Body>
            </Pressable>)}
            <View style={{width: 1, height: 20, backgroundColor: c.border, marginHorizontal: 2}} />
            <Pressable accessibilityRole="button" accessibilityLabel="Weak only" accessibilityState={{selected: weak}} hitSlop={4} onPress={() => setWeak(!weak)}
                style={[styles.chip, styles.catalogueChip, weak && {backgroundColor: c.accentSoft, borderColor: c.accent}]}>
                <View style={{width: 6, height: 6, borderRadius: 3, backgroundColor: c.progress}} />
                <Body ui weight="semibold" style={{fontSize: 14}}>Weak only</Body>
            </Pressable>
        </ScrollView>
        {search && <SearchField value={query} onChangeText={setQuery} placeholder="Search" />}
    </View>;

}
export function CatalogueScreen({kind, state, onRule, onPractise, onWord}) {
    const grammar = kind === 'Grammar';
    const [band, setBand] = useState('all'), [weakChoice, setWeak] = useState(null), [query, setQuery] = useState(''), [search, setSearch] = useState(false);
    const hasWeakWords = state.words.some(item => ['needs practice','needsPractice'].includes(item.displayStatus || item.status));
    const weak = grammar ? (weakChoice ?? false) : hasWeakWords && (weakChoice ?? true);
    const list = useMemo(() => (grammar ? state.statistics : state.words).filter(item => matchesCatalogueLevel(item.level, band)
        && (!weak || ['needs practice','needsPractice'].includes(item.status))
        && `${item.ruleName || item.word} ${item.definition || ''} ${item.meaning || ''}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())),
        [grammar, state.statistics, state.words, band, weak, query]);
    const level = grammar ? ({A1:'Beginner', A2:'Beginner', B1:'Intermediate', B2:'Intermediate', C1:'Advanced', C2:'Advanced'}[inferUserLevel().level] || 'Beginner') : state.vocabularyLevel;
    const filtered = Boolean(query.trim() || weak || band !== 'all');
    const clear = () => {setBand('all'); setWeak(false); setQuery('');};
    return <FlatList key={kind} data={list} keyExtractor={item => grammar ? item.rule : item.senseId || `${item.word}:${item.definition}`}
        contentContainerStyle={styles.catalogue} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'} contentInsetAdjustmentBehavior="never"
        ListHeaderComponent={<>
            <View style={{flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 8}}>
                <Body weight="bold" accessibilityRole="header" style={{fontSize: 30, lineHeight: 40, flex: 1}}>{kind}</Body>
                <IconButton name={search ? 'close-outline' : 'search-outline'} label={search ? 'Close search' : 'Search'}
                    onPress={() => {setSearch(!search); if (search) setQuery('');}}
                    style={{borderWidth: 1, borderColor: c.border, backgroundColor: c.surface}} />
            </View>
            <Body ui muted style={{fontSize: 14, lineHeight: 22, marginBottom: 14}}>
                {grammar
                    ? state.attemptsLeft > 0 ? `Level: still assessing · ${state.attemptsLeft} sentences left for evaluation` : `Level: ${level}`
                    : `Level: ${level === 'Still assessing' ? 'still assessing' : level} · ${state.words.length} ${state.words.length === 1 ? 'word' : 'words'}`}
            </Body>
            <Filters {...{band, setBand, weak, setWeak, query, setQuery, search}} /></>}
        ListEmptyComponent={<EmptyState icon={filtered ? 'search-outline' : 'albums-outline'} title={filtered ? `No ${grammar ? 'rules' : 'words'} found` : 'Your vocabulary starts here'}
            description={filtered ? 'Try another search or adjust your filters.' : 'Words you use correctly or need to practise will appear here.'}
            action={filtered ? 'Clear filters' : 'Start practising'} onAction={filtered ? clear : onPractise} />}
        renderItem={({item, index}) => <Pressable accessibilityRole="button" accessibilityLabel={grammar ? `${item.ruleName}, ${item.level}` : `${item.word}, ${item.meaning}`}
            onPress={() => grammar ? onRule(item.rule) : onWord(item)}
            style={({pressed}) => [styles.listRow, !grammar && {minHeight: 54, paddingVertical: 14, gap: 12}, index === 0 && styles.firstRow, index === list.length - 1 && styles.lastRow, pressed && {backgroundColor: c.accentSoft}]}>
            <StatusDot status={item.status} />
            {grammar ? <Body weight="semibold" style={{flex: 1, fontSize: 18}}>{item.ruleName}</Body>
                : <View style={{flex: 1, flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', columnGap: 12, rowGap: 2}}>
                    <Body weight="medium" style={{fontSize: 18, flexShrink: 1}}>{item.word}</Body>
                    <Body ui muted style={{fontSize: 14, lineHeight: 23, flexShrink: 1}}>{item.meaning || item.definition}</Body>
                </View>}
            <Icon name="chevron-forward-outline" size={19} color={c.muted} /></Pressable>}
        ListFooterComponent={list.length ? <Body ui muted style={{fontSize: 12, textAlign: 'center', marginTop: 16}}>
            {grammar ? 'Your progress is shown by the colored dots.' : 'Your vocabulary grows as you practise.'}</Body> : null} />;
}
export function QuickRule({id, state, onClose, onFull, onPractice}) {
    const [expanded, setExpanded] = useState(false);
    const data = rulePage(id), stats = state.statistics.find(item => item.rule === id);
    const variants = stats?.mastery?.variants || getGrammarVariants(id).map(part => ({...part, status: 'not defined'}));
    const meaning = data?.sections.find(section => section.type === 'meaning');
    const examples = data?.sections.find(section => section.type === 'examples');
    return <Sheet title={data?.title || stats?.ruleName || id} onClose={onClose} footer={<>
        <Button onPress={onFull}>Full explanation</Button><Button secondary onPress={onPractice}>Practise this rule</Button></>}>
        {meaning?.html && <NativeRichText runs={meaning.html} />}
        {examples && <View style={{backgroundColor: c.accentSoft, padding: 16, borderRadius: 15, gap: 7}}>
            {examples.items.slice(0, 2).map((parts, index) => <NativeRichText key={index} runs={parts[0]} />)}</View>}
        <Pressable accessibilityRole="button" accessibilityState={{expanded}} style={{flexDirection: 'row', gap: 9, alignItems: 'center', minHeight: 44}} onPress={() => setExpanded(!expanded)}>
            <Icon name={expanded ? 'chevron-up-outline' : 'chevron-down-outline'} size={18} /><Body ui style={{fontSize: 14}}>Tested: {variants.filter(part => part.status !== 'not defined').length} of {variants.length}</Body></Pressable>
        {expanded && <View style={{gap: 14}}>{variants.map(part => <View key={part.id} style={{flexDirection: 'row', gap: 10, alignItems: 'center'}}>
            <StatusDot status={part.status} /><Body style={{flex: 1, fontSize: 16}}>{part.en || getGrammarVariant(id, part.id)?.en || part.id}</Body></View>)}</View>}
    </Sheet>;
}
export function WordDetails({word, onClose, onPractise}) {
    return <Sheet title={word.word} onClose={onClose} footer={<Button onPress={onPractise}>Back to practice</Button>}>
        <Body style={{fontSize: 22}}>{word.meaning}</Body>
        {word.definition && word.definition !== word.meaning && <Body muted>{word.definition}</Body>}
        {!!word.level && <Body ui muted style={{fontSize: 13}}>CEFR · {word.level}</Body>}
        {word.example && <View style={{backgroundColor: c.accentSoft, padding: 16, borderRadius: 15}}><Body>{word.example}</Body></View>}
        <View style={{flexDirection: 'row', alignItems: 'center', gap: 10}}><StatusDot status={word.status} /><Body ui muted style={{fontSize: 14}}>{word.attempts || 0} checks · {word.correctCount || 0} correct</Body></View>
    </Sheet>;
}
const styles = StyleSheet.create({catalogue: {padding: 20, paddingTop: 26, paddingBottom: 35, width: '100%', maxWidth: 800, alignSelf: 'center'},
    catalogueChip: {minHeight: 36, paddingHorizontal: 15, paddingVertical: 5},
    chip: {minHeight: 43, borderWidth: 1, borderColor: c.border, borderRadius: 24, paddingHorizontal: 17, paddingVertical: 8,
        alignItems: 'center', justifyContent: 'center', backgroundColor: c.surface, flexDirection: 'row', gap: 9}, activeChip: {backgroundColor: c.text, borderColor: c.text},
    listRow: {backgroundColor: c.surface, paddingHorizontal: 17, paddingVertical: 20, minHeight: 76, flexDirection: 'row', gap: 12, alignItems: 'center', borderWidth: 1, borderTopWidth: 0, borderColor: c.border},
    firstRow: {borderTopLeftRadius: 19, borderTopRightRadius: 19, borderTopWidth: 1}, lastRow: {borderBottomLeftRadius: 19, borderBottomRightRadius: 19}});
export {rulePage};
