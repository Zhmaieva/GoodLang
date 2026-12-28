import React, {useEffect, useState} from 'react';
import {AppState} from 'react-native';
import {Body} from './ui';

const remaining = deadline => Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
export const formatCountdownTime = seconds => [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(value => String(value).padStart(2, '0')).join(':');

export function useFreeCheckCountdown(availableAt) {
    const valid = Number.isFinite(availableAt) && availableAt > 0;
    const [, setTick] = useState(0);
    useEffect(() => {
        if (!valid) return;
        let timer;
        const update = () => {
            setTick(value => value + 1);
            if (!remaining(availableAt)) clearInterval(timer);
        };
        if (remaining(availableAt)) timer = setInterval(update, 1000);
        const subscription = AppState.addEventListener('change', update);
        return () => {clearInterval(timer); subscription.remove();};
    }, [availableAt, valid]);
    return valid ? remaining(availableAt) : 0;
}

export default function FreeCheckCountdown({availableAt}) {
    const seconds = useFreeCheckCountdown(availableAt);
    if (!Number.isFinite(availableAt) || availableAt <= 0) return null;
    return <Body ui muted testID="free-check-countdown" style={{fontSize: 14, lineHeight: 22}}>
        {seconds > 0 ? `Next free check in ${formatCountdownTime(seconds)}` : 'Your next free check is available. You can try again.'}
    </Body>;
}
