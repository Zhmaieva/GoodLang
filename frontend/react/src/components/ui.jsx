import React, {createContext, useContext, useEffect, useMemo, useRef, useState} from 'react';
import {AccessibilityInfo, ActivityIndicator, Animated, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {colors as c, fonts} from '../theme';
import {statusColor, statusLabel} from '../services/presentation.mjs';
export function Body({children, style, weight = 'regular', ui = false, muted = false, ...props}) {
    const family = ui ? ({regular: fonts.ui, medium: fonts.uiMedium, semibold: fonts.uiSemibold, bold: fonts.uiBold}[weight] || fonts.ui) : fonts[weight];
    return <Text {...props} style={[s.body, {fontFamily: family, color: muted ? c.muted : c.text}, style]}>{children}</Text>;
}
export function Icon({name, size = 24, color = c.text, ...props}) {return <Ionicons accessible={false} importantForAccessibility="no" name={name} size={size} color={color} {...props} />;}
export function IconButton({name, label, onPress, color, size = 24, style, ...props}) {
    return <Pressable {...props} accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={6}
        style={({pressed}) => [s.iconButton, pressed && {backgroundColor: c.accentSoft}, style]}><Icon name={name} size={size} color={color} /></Pressable>;
}
export function BackHeader({label, accessibilityLabel, onPress, testID}) {
    return <View style={s.backHeader} testID={testID}>
        <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} onPress={onPress}
            style={({pressed}) => [s.backHeaderButton, pressed && {backgroundColor: c.accentSoft}]}>
            <Icon name="chevron-back-outline" size={22} color={c.text} />
            <Body weight="bold" numberOfLines={1} ellipsizeMode="tail" style={s.backHeaderLabel}>{label}</Body>
        </Pressable>
    </View>;
}
export function Button({children, onPress, secondary = false, disabled = false, busy = false, style, testID}) {
    return <Pressable testID={testID} accessibilityRole="button" accessibilityState={{disabled: disabled || busy, busy}}
        disabled={disabled || busy} onPress={onPress} style={({pressed}) => [s.button, secondary && s.secondary,
            pressed && {opacity: 0.8}, disabled && {backgroundColor: c.disabled, borderColor: c.disabled}, style]}>
        {busy && <ActivityIndicator size="small" color={secondary ? c.muted : "#fff"} />}
        <Body weight="bold" style={[s.buttonLabel, {color: disabled ? c.muted : secondary ? c.text : '#fff'}]}>{children}</Body>
    </Pressable>;
}
export function Card({children, style, ...props}) {return <View {...props} style={[s.card, style]}>{children}</View>;}
export function Divider() {return <View style={s.divider} />;}
export function StatusDot({status, size = 9}) {return <View accessible accessibilityLabel={statusLabel(status)} style={{width: size, height: size, borderRadius: size / 2, backgroundColor: statusColor(status), flexShrink: 0}} />;}
export function Row({icon, title, description, value, onPress, accent = false, last = false, compact = false, valueAction = false}) {
    const stacked = useWindowDimensions().width < 430 && !compact;
    return <Pressable accessibilityRole="button" onPress={onPress} style={({pressed}) => [s.row, compact && {minHeight: 50, paddingHorizontal: 0, paddingVertical: 14, gap: 6}, !last && s.rowBorder, pressed && {backgroundColor: c.background}]}>
        {icon && <Icon name={icon} />}
        <View style={{flex: 1, gap: 5}}><Body ui weight="semibold" style={{fontSize: compact ? 15 : 16, lineHeight: 23}}>{title}</Body>
            {!!description && <Body ui muted style={{fontSize: 13, lineHeight: 20}}>{description}</Body>}
            {!!value && stacked && <Body ui style={{fontSize: 14, color: accent ? c.accent : c.text}}>{value}</Body>}</View>
        {!!value && !stacked && (valueAction ? <View testID="settings-sign-in-action" style={{minHeight: 44, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 12, backgroundColor: c.text, justifyContent: 'center', alignItems: 'center', flexShrink: 0}}>
            <Body ui weight="semibold" style={{color: '#fff', fontSize: 14, lineHeight: 24}}>{value}</Body>
        </View> : <Body ui numberOfLines={1} ellipsizeMode="middle" style={{color: accent ? c.accent : c.muted, fontSize: 14, maxWidth: '43%', textAlign: 'right'}}>{value}</Body>)}
        {!valueAction && <Icon name="chevron-forward-outline" size={19} color={c.muted} />}
    </Pressable>;
}
export function EmptyState({icon = 'search-outline', title, description, action, onAction}) {
    return <Card style={s.empty}><Icon name={icon} size={34} color="#9ba090" /><Body weight="bold" style={{fontSize: 22, textAlign: 'center'}}>{title}</Body>
        <Body muted style={{textAlign: 'center', fontSize: 17}}>{description}</Body>{action && <Button onPress={onAction} style={{marginTop: 8}}>{action}</Button>}</Card>;
}
export function ErrorMessage({children}) {return children ? <Body ui accessibilityRole="alert" accessibilityLiveRegion="polite" style={s.error}>{children}</Body> : null;}
const ModalHostContext = createContext(null);
export function NativeModalHost({visible, onClose, children}) {
    const [dismissible, setDismissible] = useState(true);
    const host = useMemo(() => ({setDismissible}), []);
    return <Modal visible={visible} transparent animationType="none" statusBarTranslucent onRequestClose={() => dismissible && onClose()}>
        <ModalHostContext.Provider value={host}>{children}</ModalHostContext.Provider>
    </Modal>;
}
export function Sheet({title, onClose, children, footer, busy = false, dismissible = true, back, testID, variant}) {
    const insets = useSafeAreaInsets();
    const rounded = variant === 'auth' || variant === 'settings' || variant === 'subscription';
    const hosted = useContext(ModalHostContext);
    const entrance = useRef(new Animated.Value(0)).current;
    useEffect(() => {
        let active = true, animation;
        AccessibilityInfo.isReduceMotionEnabled().then(reduced => {
            if (!active) return;
            if (reduced) entrance.setValue(1);
            else {
                animation = Animated.timing(entrance, {toValue: 1, duration: 220, useNativeDriver: true});
                animation.start();
            }
        });
        return () => {active = false; animation?.stop();};
    }, [entrance]);

    const canDismiss = dismissible && !busy;
    useEffect(() => {hosted?.setDismissible(canDismiss); return () => hosted?.setDismissible(true);}, [hosted, canDismiss]);
    const panel = <View style={s.backdrop} testID={testID}>
        <Animated.View testID="sheet-backdrop" pointerEvents="none" style={[StyleSheet.absoluteFill, {backgroundColor: '#1c1c1a55', opacity: entrance}]} />
        <Pressable accessible={false} importantForAccessibility="no" disabled={!canDismiss} onPress={onClose} style={StyleSheet.absoluteFill} />
        <KeyboardAvoidingView testID="sheet-keyboard-avoidance" behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            keyboardVerticalOffset={0} style={s.sheetKeyboard} pointerEvents="box-none">
            <Animated.View testID="sheet-panel" style={[s.sheetFrame, {paddingTop: insets.top + 12, opacity: entrance,
                transform: [{translateY: entrance.interpolate({inputRange: [0, 1], outputRange: [36, 0]})}]}]} pointerEvents="box-none">
                <View accessibilityViewIsModal onAccessibilityEscape={() => canDismiss && onClose()} style={[s.sheet, {paddingBottom: Math.max(insets.bottom, 16)}]}>
                    {rounded && <View accessible={false} style={{width: 32, height: 4, borderRadius: 2, backgroundColor: '#d1d2ce', alignSelf: 'center', marginTop: 8, marginBottom: 8}} />}
                    <View style={[s.sheetHeading, rounded && {borderBottomWidth: 0, paddingLeft: 18, paddingRight: 18, paddingTop: 12, paddingBottom: 4}, back && {paddingLeft: 10}]}>
                        {back && <IconButton name="chevron-back-outline" label="Back" onPress={back} />}
                        <Body weight="bold" accessibilityRole="header" numberOfLines={back ? 1 : undefined}
                            adjustsFontSizeToFit={Boolean(back)} minimumFontScale={0.7} style={[s.sheetTitle, variant === 'subscription' && {fontSize: 28, lineHeight: 38}]}>{title}</Body>
                        {dismissible && <IconButton name="close-outline" label="Close dialog" onPress={() => canDismiss && onClose()} disabled={busy} style={rounded && variant !== 'subscription' && {backgroundColor: c.background}} />}
                    </View>
                    <ScrollView testID="sheet-content" style={{flexShrink: 1}} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets={false}
                        contentInsetAdjustmentBehavior="never" contentContainerStyle={[s.sheetContent, rounded && {paddingHorizontal: 18, paddingTop: 4, gap: 14}, variant === 'settings' && {paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8, gap: 0}, variant === 'subscription' && {paddingTop: 24, paddingBottom: 4}]} showsVerticalScrollIndicator={false}>{children}</ScrollView>
                    {footer && <View testID="sheet-footer" style={[s.sheetFooter, variant === 'auth' && {borderTopWidth: 0, paddingTop: 10}, variant === 'subscription' && {borderTopWidth: 0, paddingTop: 24, paddingHorizontal: 18, gap: 14}]}>{footer}</View>}
                </View>
            </Animated.View>
        </KeyboardAvoidingView>
        </View>;
    return hosted ? panel : <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={() => canDismiss && onClose()}>{panel}</Modal>;
}
export function SearchField({value, onChangeText, placeholder = 'Search', style}) {
    return <View style={[s.search, style]}><Icon name="search-outline" size={21} color={c.muted} />
        <TextInput accessibilityLabel={placeholder} placeholder={placeholder} placeholderTextColor={c.muted} value={value}
            onChangeText={onChangeText} autoCapitalize="none" autoCorrect={false} returnKeyType="search" style={s.searchInput} />
        {!!value && <IconButton name="close-outline" label="Clear search" size={19} onPress={() => onChangeText('')} />}</View>;
}
export function Skeleton({variant = 'sentence'}) {
    const price = variant === 'price';
    const opacity = useRef(new Animated.Value(0.5)).current;
    useEffect(() => {
        let alive = true, animation;
        const start = reduce => {animation?.stop(); if (!alive || reduce) {opacity.setValue(0.75); return;}
            animation = Animated.loop(Animated.sequence([Animated.timing(opacity, {toValue: 1, duration: 750, useNativeDriver: true}),
                Animated.timing(opacity, {toValue: 0.45, duration: 750, useNativeDriver: true})])); animation.start();};
        AccessibilityInfo.isReduceMotionEnabled().then(start);
        const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', start);
        return () => {alive = false; animation?.stop(); subscription.remove();};
    }, [opacity]);
    return <View testID={price ? 'price-skeleton' : 'sentence-skeleton'} accessible accessibilityLabel={price ? 'Loading price' : 'Loading a sentence'} accessibilityLiveRegion="polite" accessibilityState={{busy: true}} style={{paddingVertical: price ? 2 : 8}}>
        <Animated.View style={{opacity, gap: 12}}>
            <View style={[s.skeletonLine, price ? {width: 148, maxWidth: '100%', height: 40, borderRadius: 8} : {width: '94%'}]} />
            {!price && <View style={[s.skeletonLine, {width: '66%'}]} />}
        </Animated.View>
    </View>;

}
export function NativeRichText({runs = [], style}) {
    return <Body selectable style={style}>{runs.map((run, index) => <Text key={index} style={{
        ...(run.bold && {fontFamily: fonts.bold}), ...(run.italic && {fontStyle: 'italic'}),
        ...(run.code && {fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', fontSize: 15}),
        ...(run.strike && {textDecorationLine: 'line-through'})}}>{run.text}</Text>)}</Body>;
}
export const s = StyleSheet.create({
    backHeader: {width: '100%', maxWidth: 760, alignSelf: 'center', height: 56, flexShrink: 0, paddingHorizontal: 16, justifyContent: 'center', backgroundColor: c.background},
    backHeaderButton: {minHeight: 44, minWidth: 44, maxWidth: '100%', alignSelf: 'flex-start', paddingHorizontal: 0, borderRadius: 12, flexDirection: 'row', alignItems: 'center', gap: 8},
    backHeaderLabel: {fontSize: 22, lineHeight: 30, flexShrink: 1},
    body: {fontSize: 17, lineHeight: 26, color: c.text}, iconButton: {minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22},
    button: {minHeight: 52, borderRadius: 14, backgroundColor: c.text, borderWidth: 1, borderColor: c.text, paddingVertical: 12, paddingHorizontal: 20,
        alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8}, buttonLabel: {fontSize: 18, lineHeight: 26, textAlign: 'center'},
    secondary: {backgroundColor: c.surface, borderColor: c.border}, card: {backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, borderRadius: 20, overflow: 'hidden'},
    divider: {height: 1, backgroundColor: c.border}, row: {minHeight: 80, paddingVertical: 17, paddingHorizontal: 14, flexDirection: 'row', gap: 13, alignItems: 'center'},
    rowBorder: {borderBottomWidth: 1, borderColor: c.border}, empty: {paddingVertical: 44, paddingHorizontal: 24, alignItems: 'center', gap: 16},
    error: {color: c.error, fontSize: 14, lineHeight: 21, paddingVertical: 8}, backdrop: {flex: 1, justifyContent: 'flex-start'},
    // Android height avoidance shrinks this viewport; its parent must keep its top anchored.
    sheetKeyboard: {flex: 1, justifyContent: 'flex-end'},
    sheetFrame: {width: '100%', maxHeight: '94%', maxWidth: '100%', paddingHorizontal: 0, paddingBottom: 0, alignSelf: 'center', justifyContent: 'flex-end'},
    sheet: {backgroundColor: c.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, borderBottomLeftRadius: 0, borderBottomRightRadius: 0, flexShrink: 1, overflow: 'hidden'},
    sheetHeading: {paddingLeft: 22, paddingRight: 10, paddingVertical: 12, flexDirection: 'row', gap: 4, alignItems: 'center', borderBottomWidth: 1, borderColor: c.border},
    sheetTitle: {fontSize: 23, lineHeight: 31, flex: 1, textAlign: 'left'}, sheetContent: {padding: 22, gap: 18}, sheetFooter: {paddingHorizontal: 22, paddingTop: 16, borderTopWidth: 1, borderColor: c.border, gap: 10},
    search: {minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, borderRadius: 14, paddingLeft: 14, paddingRight: 5},
    searchInput: {flex: 1, fontFamily: fonts.regular, fontSize: 17, color: c.text, paddingVertical: 12, minHeight: 48},
    skeletonLine: {height: 17, backgroundColor: '#e9ebe6', borderRadius: 15},
});
