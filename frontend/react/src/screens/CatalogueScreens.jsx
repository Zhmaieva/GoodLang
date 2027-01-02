import {vocabularyProgressLabel} from '../../../resources/vocabularyProgress.mjs';
import {matchesVocabularySearch} from '../../../resources/vocabularySearch.mjs';
import React, {useMemo, useRef, useState} from 'react';
import {FlatList, Platform, Pressable, ScrollView, StyleSheet, View} from 'react-native';
import {Body, Button, Card, EmptyState, Icon, IconButton, NativeRichText, SearchField, Sheet, StatusDot} from '../components/ui';
import {colors as c} from '../theme';
import {getGrammarVariants, getGrammarLevelSummary, matchesCatalogueLevel} from '../generated/learning.mjs';
import content from '../generated/content.json';
const bands = [['all','All levels'],['beginner','A1–A2'],['intermediate','B1–B2'],['advanced','C1–C2']];
const rulePage = id => content.rules.find(rule => rule.id === id);
function Filters({band, setBand, weak, setWeak, query, setQuery, search}) {
    const [levelsOpen, setLevelsOpen] = useState(false);
    const filtersRef = useRef(null), levelOffset = useRef(0);
    const selectedLevel = bands.find(([value]) => value === band)?.[1];
    return <View style={{gap: 14, marginBottom: 18}}>
        <ScrollView ref={filtersRef} testID="catalogue-filter-row" horizontal showsHorizontalScrollIndicator={false}
            onContentSizeChange={() => filtersRef.current?.scrollTo({x: levelsOpen ? levelOffset.current : 0, animated: true})}
            contentContainerStyle={{flexDirection: 'row', flexWrap: 'nowrap', gap: 8, alignItems: 'center', paddingVertical: 4}}>
            <Pressable accessibilityRole="button" accessibilityLabel="Weak only" accessibilityState={{selected: weak}} hitSlop={4} onPress={() => setWeak(!weak)}
                style={[styles.chip, styles.catalogueChip, weak && {backgroundColor: c.accentSoft, borderColor: c.accent}]}>
                <View style={{width: 6, height: 6, borderRadius: 3, backgroundColor: c.progress}} />
                <Body ui weight="semibold" style={{fontSize: 14}}>Weak only</Body>
            </Pressable>
            <View style={{width: 1, height: 20, backgroundColor: c.border, marginHorizontal: 2}} />
            <Pressable accessibilityRole="button" accessibilityLabel="Level" accessibilityState={{expanded: levelsOpen, selected: band !== 'all'}} hitSlop={4}
                onLayout={({nativeEvent}) => {levelOffset.current = nativeEvent.layout.x;}}
                onPress={() => setLevelsOpen(!levelsOpen)} style={[styles.chip, styles.catalogueChip, band !== 'all' && styles.activeChip]}>
                <Body ui weight="semibold" style={{fontSize: 14, color: band !== 'all' ? '#fff' : c.text}}>{band === 'all' ? 'Level' : `Level: ${selectedLevel}`}</Body>
                <Icon name={levelsOpen ? 'chevron-back-outline' : 'chevron-forward-outline'} size={15} color={band !== 'all' ? '#fff' : c.text} />
            </Pressable>
            {levelsOpen && bands.map(([value, label]) => <Pressable key={value} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{selected: band === value}} hitSlop={4}
                onPress={() => {setBand(value); setLevelsOpen(false);}} style={[styles.chip, styles.catalogueChip, band === value && styles.activeChip]}>
                <Body ui weight="semibold" style={{fontSize: 14, color: band === value ? '#fff' : c.text}}>{label}</Body>
            </Pressable>)}
        </ScrollView>
        {search && <SearchField value={query} onChangeText={setQuery} placeholder="Search" />}
    </View>;

}
export function CatalogueScreen({kind, state, onRule, onPractise, onPractiseRule, onWord}) {
    const grammar = kind === 'Grammar';
    const [expandedRule, setExpandedRule] = useState(null);
    const [band, setBand] = useState('all'), [weakChoice, setWeak] = useState(null), [query, setQuery] = useState(''), [search, setSearch] = useState(false);
    const hasWeakItems = (grammar ? state.statistics : state.words)
        .some(item => ['needs practice','needsPractice'].includes(item.displayStatus || item.status));
    const weak = hasWeakItems && (weakChoice ?? true);
    const list = useMemo(() => (grammar ? state.statistics : state.words).filter(item => matchesCatalogueLevel(item.level, band)
        && (!weak || ['needs practice','needsPractice'].includes(item.status))
        && (grammar ? `${item.ruleName} ${item.definition || ''} ${item.meaning || ''}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())
            : matchesVocabularySearch(item.word, item.meaning || item.definition, query))),
        [grammar, state.statistics, state.words, band, weak, query]);
    const grammarEstimate = grammar ? getGrammarLevelSummary() : null;
    const level = grammarEstimate?.label;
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
            <Body ui muted style={styles.overview} testID="catalogue-overview">
                <Body ui weight="semibold" style={styles.overviewLabel} testID="catalogue-overview-label">{grammar ? 'Your level:' : 'Your vocabulary:'}</Body>{' '}
                {grammar
                    ? grammarEstimate.attemptsLeft > 0 ? `Still assessing · ${grammarEstimate.attemptsLeft} ${grammarEstimate.attemptsLeft === 1 ? 'sentence' : 'sentences'} left for evaluation` : level
                    : vocabularyProgressLabel(state.words)}
            </Body>
            <Filters {...{band, weak, query, search}} setBand={value => {setExpandedRule(null); setBand(value);}} setWeak={value => {setExpandedRule(null); setWeak(value);}} setQuery={value => {setExpandedRule(null); setQuery(value);}} /></>}
        ListEmptyComponent={<EmptyState icon={filtered ? 'search-outline' : 'albums-outline'} title={filtered ? `No ${grammar ? 'rules' : 'words'} found` : 'Your vocabulary starts here'}
            description={filtered ? 'Try another search or adjust your filters.' : 'Words you use correctly or need to practise will appear here.'}
            action={filtered ? 'Clear filters' : 'Start practising'} onAction={filtered ? clear : onPractise} />}
        renderItem={({item, index}) => {
            const expanded = grammar && expandedRule === item.rule;
            const variants = grammar ? getGrammarVariants(item.rule).map(part => ({...part, status: 'not defined', ...item.mastery?.variants?.find(saved => saved.id === part.id)})) : [];
            return <View style={[styles.rowGroup, index === 0 && styles.firstRow, index === list.length - 1 && styles.lastRow, expanded && styles.expandedRule]}>
                <Pressable accessibilityRole="button" accessibilityLabel={grammar ? `${item.ruleName}, ${item.level}` : `${item.word}, ${item.meaning}`}
                    accessibilityState={grammar ? {expanded} : undefined}
                    onPress={() => grammar ? setExpandedRule(expanded ? null : item.rule) : onWord(item)}
                    style={({pressed}) => [styles.listRow, grammar && styles.grammarRow, index === 0 && styles.firstRowContent, index === list.length - 1 && !expanded && styles.lastRowContent, !grammar && {minHeight: 54, paddingVertical: 14, gap: 12}, pressed && {backgroundColor: c.accentSoft}]}>
                    <StatusDot status={item.status} />
                    {grammar ? <Body weight="bold" style={{flex: 1, fontSize: 18, lineHeight: 24}}>{item.ruleName}</Body>
                        : <View style={{flex: 1, flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', columnGap: 12, rowGap: 2}}>
                            <Body weight="medium" style={{fontSize: 18, flexShrink: 1}}>{item.word}</Body>
                            <Body ui muted style={{fontSize: 14, lineHeight: 23, flexShrink: 1}}>{item.meaning || item.definition}</Body>
                        </View>}
                    <Icon name={grammar ? expanded ? 'chevron-up-outline' : 'chevron-down-outline' : 'chevron-forward-outline'} size={19} color={grammar ? c.text : c.muted} />
                </Pressable>
                {expanded && <View style={styles.ruleParts} testID={`rule-parts-${item.rule}`}>
                    <View style={styles.ruleVariants}>
                        {variants.map(part => <View key={part.id} style={styles.ruleVariant}>
                            <StatusDot status={part.status} /><Body style={styles.ruleVariantText}>{part.en}</Body>
                        </View>)}
                    </View>
                    <View style={styles.ruleActions}>
                        <Button secondary onPress={() => onRule(item.rule)} style={styles.ruleAction}><Body weight="bold" style={styles.ruleActionText}>Read the rule</Body></Button>
                        {onPractiseRule && <Button onPress={() => onPractiseRule(item.rule)} style={styles.ruleAction}><Body weight="bold" style={[styles.ruleActionText, {color: c.surface}]}>Practise</Body></Button>}
                    </View>
                </View>}
            </View>;
        }}
        ListFooterComponent={list.length ? <Body ui muted style={{fontSize: 12, textAlign: 'center', marginTop: 16}}>
            {grammar ? 'Your progress is shown by the colored dots.' : 'Your vocabulary grows as you practise.'}</Body> : null} />;
}
export function WordDetails({word, onClose, onPractise}) {
    return <Sheet title={word.word} onClose={onClose} footer={<Button onPress={onPractise}>Practise this word</Button>}>
        <Body style={{fontSize: 22}}>{word.meaning}</Body>
        {word.definition && word.definition !== word.meaning && <Body muted>{word.definition}</Body>}
        {!!word.level && <Body ui muted style={{fontSize: 13}}>CEFR · {word.level}</Body>}
        {word.example && <View style={{backgroundColor: c.accentSoft, padding: 16, borderRadius: 15}}><Body>{word.example}</Body></View>}
        <View style={{flexDirection: 'row', alignItems: 'center', gap: 10}}><StatusDot status={word.status} /><Body ui muted style={{fontSize: 14}}>{word.attempts || 0} checks · {word.correctCount || 0} correct</Body></View>
    </Sheet>;
}
const styles = StyleSheet.create({catalogue: {padding: 20, paddingTop: 26, paddingBottom: 35, width: '100%', maxWidth: 800, alignSelf: 'center'},
    overview: {fontSize: 14, lineHeight: 22, marginBottom: 14},
    overviewLabel: {fontSize: 14, lineHeight: 22, color: c.muted},
    catalogueChip: {minHeight: 36, paddingHorizontal: 15, paddingVertical: 5},
    chip: {minHeight: 43, borderWidth: 1, borderColor: c.border, borderRadius: 24, paddingHorizontal: 17, paddingVertical: 8,
        alignItems: 'center', justifyContent: 'center', backgroundColor: c.surface, flexDirection: 'row', gap: 9}, activeChip: {backgroundColor: c.text, borderColor: c.text},
    rowGroup: {borderWidth: 1, borderTopWidth: 0, borderColor: c.border, backgroundColor: c.surface},
    expandedRule: {backgroundColor: '#f1f3ed'},
    grammarRow: {minHeight: 66, paddingHorizontal: 16, paddingVertical: 18},
    ruleParts: {marginHorizontal: 16, paddingTop: 14, paddingBottom: 16, borderTopWidth: 1, borderTopColor: c.border},
    ruleVariants: {gap: 12, marginBottom: 20},
    ruleVariant: {flexDirection: 'row', alignItems: 'center', gap: 8},
    ruleVariantText: {flex: 1, fontSize: 16, lineHeight: 23},
    ruleActions: {flexDirection: 'row', alignItems: 'stretch', gap: 8},
    ruleAction: {flex: 1, minWidth: 0, minHeight: 44, paddingHorizontal: 8, paddingVertical: 10, borderRadius: 12},
    ruleActionText: {fontSize: 16, lineHeight: 22},
    listRow: {backgroundColor: 'transparent', paddingHorizontal: 17, paddingVertical: 20, minHeight: 76, flexDirection: 'row', gap: 12, alignItems: 'center'},
    firstRowContent: {borderTopLeftRadius: 18, borderTopRightRadius: 18}, lastRowContent: {borderBottomLeftRadius: 18, borderBottomRightRadius: 18},
    firstRow: {borderTopLeftRadius: 19, borderTopRightRadius: 19, borderTopWidth: 1}, lastRow: {borderBottomLeftRadius: 19, borderBottomRightRadius: 19}});
export {rulePage};
