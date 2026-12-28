// Piecewise-constant offsets let the native animation driver step through a
// single decoded texture. Repeated slots retain the source animation's pauses.
export function frogSpriteTimeline(atlas) {
    const inputRange = [], x = [], y = [];
    const add = (time, slot) => {
        inputRange.push(time);
        x.push(-(slot % atlas.columns * (atlas.frameWidth + atlas.gutter * 2) + atlas.gutter));
        y.push(-(Math.floor(slot / atlas.columns) * (atlas.frameHeight + atlas.gutter * 2) + atlas.gutter));
    };
    atlas.frames.forEach((slot, index) => {add(index, slot); add(index + 0.999, slot);});
    add(atlas.frames.length, atlas.frames[0]);
    return {inputRange, x, y, duration: atlas.frames.length / atlas.fps * 1000};
}
