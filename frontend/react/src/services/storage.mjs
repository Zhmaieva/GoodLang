// A synchronous, hydrated view of native storage for the shared learning engine.
// Persistence is serialized so a slow older write cannot replace newer progress.
export function createStorage() {
    let values = {}, writer = null, pending = Promise.resolve(), error = null;
    const listeners = new Set();
    const notify = () => listeners.forEach(listener => listener());
    let writing = false, dirty = false;
    function persist() {
        if (!writer) return;
        dirty = true;
        if (writing) return;
        writing = true;
        const write = writer;
        pending = Promise.resolve().then(async () => {
            while (dirty) {dirty = false; await write(JSON.stringify(values));}
            error = null;
        }).catch(failure => {dirty = true; error = failure; notify();}).finally(() => {
            writing = false;
            if (dirty && !error) persist();
        });
    }
    return {
        getItem: key => Object.hasOwn(values, key) ? values[key] : null,
        setItem(key, value) {const next = String(value); if (values[key] === next) return; values = {...values, [key]: next}; persist(); notify();},
        removeItem(key) {if (!Object.hasOwn(values, key)) return; const next = {...values}; delete next[key]; values = next; persist(); notify();},
        subscribe(listener) {listeners.add(listener); return () => listeners.delete(listener);},
        async hydrate({read, write}) {
            await pending;
            const raw = await read();
            let parsed = {};
            try {parsed = raw ? JSON.parse(raw) : {};} catch {throw new Error('Saved progress could not be read. Please restart the app.');}
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Saved progress is not valid.');
            values = Object.fromEntries(Object.entries(parsed).filter(([, value]) => typeof value === 'string'));
            writer = write; error = null; notify();
        },
        async flush() {
            while (true) {
                const write = pending;
                await write;
                if (error) throw error;
                if (write === pending) return;
            }
        },
        retry() {persist();},
        get error() {return error;},
        snapshot: () => ({...values}),
    };
}
export const storage = createStorage();
