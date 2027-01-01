// Multiple dialogs can overlap during navigation. Restore the original inline
// overflow only after every owner releases its lock, regardless of close order.
const locks = new WeakMap();
export function lockBodyScroll(body = document.body) {
    let state = locks.get(body);
    if (!state) {
        state = {owners: new Set(), value: body.style.getPropertyValue('overflow'), priority: body.style.getPropertyPriority('overflow')};
        locks.set(body, state);
    }
    const owner = Symbol('dialog');
    state.owners.add(owner);
    body.style.setProperty('overflow', 'hidden');
    return () => {
        if (!state.owners.delete(owner) || state.owners.size) return;
        if (state.value) body.style.setProperty('overflow', state.value, state.priority);
        else body.style.removeProperty('overflow');
        locks.delete(body);
    };
}
