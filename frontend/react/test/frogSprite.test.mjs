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
    assert.ok(timeline.inputRange.every((value,i)=>!i||value>timeline.inputRange[i-1]));
    assert.equal(timeline.x.at(-1),timeline.x[0]);assert.equal(timeline.y.at(-1),timeline.y[0]);
});
