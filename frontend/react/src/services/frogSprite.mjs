// Repeated input boundaries make the native driver jump directly between
// complete sprite cells. Never leave a linear transition between cells: iOS
// interpolates display ticks, including on 120Hz screens. Repeated slots retain
// the source animation's pauses; the loop resets to the first cell.
export function frogSpriteTimeline(atlas) {
    const inputRange = [], x = [], y = [];
    const add = (time, slot) => {
        inputRange.push(time);
        x.push(-(slot % atlas.columns * (atlas.frameWidth + atlas.gutter * 2) + atlas.gutter));
        y.push(-(Math.floor(slot / atlas.columns) * (atlas.frameHeight + atlas.gutter * 2) + atlas.gutter));
    };
    atlas.frames.forEach((slot, index) => {add(index, slot); add(index + 1, slot);});
    return {inputRange, x, y, duration: atlas.frames.length / atlas.fps * 1000};
}
