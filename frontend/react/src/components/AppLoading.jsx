import React from 'react';
import {ActivityIndicator, Image, StyleSheet, View} from 'react-native';
import {colors} from '../theme';

export default function AppLoading({onLayout, onImageLoad, showIndicator = true}) {
    return <View style={styles.screen} onLayout={onLayout}>
        <Image source={require('../../assets/froggo.png')} resizeMode="contain" style={styles.frog} accessible={false} onLoad={onImageLoad} onError={onImageLoad} />
        {showIndicator && <ActivityIndicator style={styles.indicator} color={colors.accent} accessibilityLabel="Loading GoodLang" />}
    </View>;
}
const styles = StyleSheet.create({
    screen: {flex: 1, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center'},
    indicator: {position: 'absolute', top: '50%', marginTop: 124},
    frog: {width: 200, height: 200},
});
