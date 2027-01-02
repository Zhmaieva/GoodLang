import React from 'react';
import {Pressable, View} from 'react-native';
import {Body, Icon} from './ui';
import {colors as c} from '../theme';
import {SUBSCRIPTION_PLANS, DEFAULT_SUBSCRIPTION_PLAN} from '../../../resources/subscriptionPlans.mjs';

export default function SubscriptionPlans({heading = 'Choose your plan', selected = DEFAULT_SUBSCRIPTION_PLAN, onChange = () => {}, disabled = false, products = {}}) {
    return <View style={{gap: 12}} testID="subscription-plans">
        <Body ui weight="semibold" style={{fontSize: 16}}>{heading}</Body>
        <View accessibilityRole="radiogroup" style={{gap: 12}}>{SUBSCRIPTION_PLANS.map(plan => <Pressable key={plan.id} testID={`subscription-plan-${plan.id}`} accessibilityRole="radio"
            accessibilityLabel={`${plan.label}, ${products[plan.id]?.displayPrice || plan.price} ${products[plan.id]?.currency || 'USD'} per ${plan.period}`} accessibilityState={{checked: selected === plan.id}} disabled={disabled} onPress={() => onChange(plan.id)}
            style={{padding: 16, borderWidth: 1, borderRadius: 16, borderColor: selected === plan.id ? c.accent : c.border, backgroundColor: selected === plan.id ? c.accentSoft : c.surface, flexDirection: 'row', gap: 12}}>
            <Icon name={selected === plan.id ? 'radio-button-on-outline' : 'radio-button-off-outline'} color={selected === plan.id ? c.accent : c.muted} size={20} />
            <View style={{flex: 1, gap: 8}}>
                <View style={{flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap'}}><Body ui weight="semibold" style={{fontSize: 15}}>{plan.label}</Body>
                    {!!plan.badge && <Body ui weight="semibold" style={{fontSize: 11, color: c.accent, backgroundColor: c.surface, borderRadius: 12, paddingVertical: 3, paddingHorizontal: 8}}>{plan.badge}</Body>}</View>
                <View style={{flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', gap: 6}}><Body ui weight="bold" style={{fontSize: 28, lineHeight: 36}}>{products[plan.id]?.displayPrice || plan.price}</Body><Body ui muted style={{fontSize: 14}}>/ {plan.period}</Body></View>
            </View>
        </Pressable>)}</View>
    </View>;
}
