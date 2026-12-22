import React, {useMemo, useState} from 'react';
import {Pressable, ScrollView, StyleSheet, View} from 'react-native';
import {Body, Button, Icon, IconButton, SearchField} from '../components/ui';
import {colors as c} from '../theme';
import {languages, resolveLocale} from '../services/languages.mjs';
export default function LanguageScreen({locale, onSelect, onClose, onboarding = false, fullScreen = false}) {
    const preferred = resolveLocale(Intl.DateTimeFormat().resolvedOptions().locale);
    const [selected, setSelected] = useState(locale || preferred || 'uk-UA'), [query, setQuery] = useState('');
    const suggested = [...new Set([preferred, 'uk-UA', 'pl-PL'].filter(Boolean))].map(id => languages.find(item => item.locale === id));
    const options = useMemo(() => languages.filter(item => `${item.name} ${item.nativeName} ${item.locale}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
        .sort((a,b) => a.name.localeCompare(b.name)), [query]);
    const row = (item, bordered = false) => <Pressable key={item.locale} accessibilityRole="radio" accessibilityState={{checked: selected === item.locale}}
        onPress={() => setSelected(item.locale)} style={[styles.option, bordered && styles.bordered, selected === item.locale && styles.selected]}>
        <Body style={{flex: 1, fontSize: 18}}>{item.nativeName}<Body muted style={{fontSize: 15}}> · {item.name}</Body></Body>
        {selected === item.locale && <View style={styles.check}><Icon name="checkmark-outline" size={17} color="#fff" /></View>}</Pressable>;
    return <View style={[styles.page, fullScreen && styles.fullPage]}>
        <View style={[styles.panel, !onboarding && {borderWidth: 0}, fullScreen && styles.fullPanel]}>{!fullScreen && <View style={styles.heading}>
            <Body weight="bold" accessibilityRole="header" style={styles.title}>{onboarding ? "What's your native language?" : 'Language'}</Body>
            {onClose && <IconButton name="close-outline" label="Close language selection" onPress={onClose} />}</View>}
            <Body ui muted style={{fontSize: 14, lineHeight: 22, marginBottom: 20}}>You'll translate sentences from it into English.</Body>
            <SearchField value={query} onChangeText={setQuery} placeholder="Search language..." />
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} style={{marginTop: 18}} contentContainerStyle={{gap: 10, paddingBottom: 20}}>
                {!query.trim() && <><Body ui muted weight="semibold" style={styles.eyebrow}>SUGGESTED</Body>{suggested.map(item => row(item, true))}</>}
                <Body ui muted weight="semibold" style={[styles.eyebrow, {marginTop: 14}]}>{query.trim() ? 'SEARCH RESULTS' : 'ALL LANGUAGES'}</Body>
                {options.map(item => row(item))}{!options.length && <Body muted>No languages found. Try another search.</Body>}
            </ScrollView>
            <Button onPress={() => onSelect(selected)} style={{marginTop: 12}}>Continue</Button>
        </View>
    </View>;
}
const styles = StyleSheet.create({page: {flex: 1, padding: 20, width: '100%', maxWidth: 680, alignSelf: 'center'},
    fullPage: {maxWidth: undefined, backgroundColor: c.surface}, fullPanel: {borderRadius: 0, padding: 0},
    panel: {flex: 1, backgroundColor: c.surface, borderRadius: 22, borderWidth: 1, borderColor: c.border, padding: 22},
    heading: {flexDirection: 'row', gap: 6, alignItems: 'center', marginBottom: 12}, title: {fontSize: 28, lineHeight: 36, flex: 1},
    eyebrow: {fontSize: 11, letterSpacing: 1.4, lineHeight: 18}, option: {minHeight: 55, paddingVertical: 13, paddingHorizontal: 13, flexDirection: 'row', alignItems: 'center', gap: 8,
        borderBottomWidth: 1, borderColor: c.border, borderRadius: 8}, bordered: {borderWidth: 1, borderRadius: 13},
    selected: {backgroundColor: c.accentSoft, borderColor: c.accentBorder, borderWidth: 1, borderRadius: 13},
    check: {width: 25, height: 25, backgroundColor: c.accent, borderRadius: 15, alignItems: 'center', justifyContent: 'center'}});
