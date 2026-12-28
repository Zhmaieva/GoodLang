import {useEffect, useState} from "react";

export default function useFreeCheckCountdown(availableAt) {
    const [, setTick] = useState(0);
    const remaining = () => Number.isFinite(availableAt) ? Math.max(0, Math.ceil((availableAt - Date.now()) / 1000)) : 0;
    useEffect(() => {
        if (!availableAt) return;
        let timer;
        const update = () => {
            setTick(value => value + 1);
            if (availableAt <= Date.now()) clearInterval(timer);
        };
        if (availableAt > Date.now()) timer = setInterval(update, 1000);
        window.addEventListener("focus", update);
        document.addEventListener("visibilitychange", update);
        return () => {clearInterval(timer); window.removeEventListener("focus", update); document.removeEventListener("visibilitychange", update);};
    }, [availableAt]);
    return remaining();
}
