import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, readdir, stat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {frogSpriteTimeline} from '../src/services/frogSprite.mjs';
const atlas = JSON.parse(await readFile(new URL('../assets/animations/frog-atlas.json', import.meta.url), 'utf8'));
test('atlas retains every source frame and pause in a single bounded texture', async () => {
    const source = new URL('../../resources/animations/frog-eating/', import.meta.url);
    const files = (await readdir(source)).filter(name => /^PNG_\d+\.png$/.test(name)).sort();
    const hashes = new Map(), expected = [];
    for (const name of files) {
        const hash = createHash('sha256').update(await readFile(new URL(name, source))).digest('hex');
        if (!hashes.has(hash)) hashes.set(hash, hashes.size);
        expected.push(hashes.get(hash));
    }
    assert.deepEqual(atlas.frames, expected);
    assert.equal(atlas.fps,22);
    assert.ok(atlas.width <= 4096 && atlas.height <= 4096);
    const png=await readFile(new URL('../assets/animations/frog-atlas.png',import.meta.url));
    assert.equal(png.readUInt32BE(16),atlas.width);assert.equal(png.readUInt32BE(20),atlas.height);
    assert.ok((await stat(new URL('../assets/animations/frog-atlas.png',import.meta.url))).size<1024*1024);
});
test('native timeline holds each frame and returns exactly to the first frame', () => {
    const timeline = frogSpriteTimeline(atlas);
    assert.equal(timeline.duration,69/22*1000);
    for(let i=0;i<atlas.frames.length;i++) {
        assert.equal(timeline.x[i*2],timeline.x[i*2+1]);assert.equal(timeline.y[i*2],timeline.y[i*2+1]);
        const left=-timeline.x[i*2],top=-timeline.y[i*2];
        assert.ok(left>=0&&top>=0&&left+atlas.frameWidth<=atlas.width&&top+atlas.frameHeight<=atlas.height);
    }
    assert.ok(timeline.inputRange.every((value,i)=>!i||value>=timeline.inputRange[i-1]));
    assert.equal(timeline.x.at(-1),timeline.x[0]);assert.equal(timeline.y.at(-1),timeline.y[0]);
});

// Model the native iOS range lookup: the first right endpoint >= progress.
// A sprite must never interpolate between two cells, even for one display tick.
function nativeOffset(progress, inputRange, outputRange) {
    let index = 0;
    while (index < inputRange.length - 2 && inputRange[index + 1] < progress) index++;
    const from = inputRange[index], to = inputRange[index + 1];
    return outputRange[index] + (progress - from) / (to - from) * (outputRange[index + 1] - outputRange[index]);
}
function expectedOffset(slot) {
    return [-(slot % atlas.columns * (atlas.frameWidth + atlas.gutter * 2) + atlas.gutter),
        -(Math.floor(slot / atlas.columns) * (atlas.frameHeight + atlas.gutter * 2) + atlas.gutter)];
}
test('native iOS interpolation can never show an in-between sprite cell at a frame boundary', () => {
    const {inputRange, x, y} = frogSpriteTimeline(atlas);
    for (let frame = 0; frame < atlas.frames.length; frame++) {
        for (const fraction of [.001, .5, .999, .9995, .999999]) {
            const progress = frame + fraction;
            assert.deepEqual([nativeOffset(progress, inputRange, x), nativeOffset(progress, inputRange, y)], expectedOffset(atlas.frames[frame]), `frame ${frame}, fraction ${fraction}`);
        }
    }
});
test('60Hz and 120Hz display sampling stays on complete frames through the loop seam', () => {
    const {inputRange, x, y, duration} = frogSpriteTimeline(atlas);
    for (const rate of [60, 120]) for (const phase of [0, .001, .5]) {
        for (let tick = 0; tick < rate * duration / 1000 * 3; tick++) {
            const progress = ((tick + phase) / rate * atlas.fps) % atlas.frames.length;
            const index = Math.max(0, Math.ceil(progress) - 1);
            assert.deepEqual([nativeOffset(progress, inputRange, x), nativeOffset(progress, inputRange, y)], expectedOffset(atlas.frames[index]), `${rate}Hz tick ${tick}`);
        }
    }
});

// RCTModuloAnimatedNode uses fmodf (float), but subtraction retains double
// precision. Feeding that almost-integer into a step timeline selects the
// previous cell on some ticks and the next cell on others.
test('direct progress avoids iOS mixed-precision frame reversals', () => {
    const {inputRange, x, y} = frogSpriteTimeline(atlas);
    const f = Math.fround;
    for (const rate of [60, 120]) {
        let previousDirect = 0, previousRounded = 0, oldReversals = 0;
        for (let tick = 0; tick / rate * atlas.fps < atlas.frames.length; tick++) {
            const progress = tick / rate * atlas.fps;
            const modulo = f(f(f(progress) % 1) + 1) % 1;
            const rounded = Math.max(0, Math.ceil(progress - modulo) - 1);
            const direct = Math.max(0, Math.ceil(progress) - 1);
            if (rounded < previousRounded) oldReversals++;
            assert.ok(direct >= previousDirect);
            assert.deepEqual([nativeOffset(progress,inputRange,x),nativeOffset(progress,inputRange,y)],expectedOffset(atlas.frames[direct]));
            previousDirect = direct; previousRounded = rounded;
        }
        assert.ok(oldReversals > 0, `${rate}Hz reproduces the previous iOS jitter`);
    }
});
