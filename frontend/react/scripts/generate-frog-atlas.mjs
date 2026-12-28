import {createHash} from 'node:crypto';
import {mkdir, readFile, readdir, writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
const {PNG} = createRequire(import.meta.url)('pngjs');
const input = new URL('../../resources/animations/frog-eating/', import.meta.url);
const output = new URL('../assets/animations/', import.meta.url);
// Same upright crop as the original Image rotation/offset, sized for phone screens.
const frameWidth = 560, frameHeight = 290, columns = 7, gutter = 1;
const files = (await readdir(input)).filter(name => /^PNG_\d+\.png$/.test(name)).sort();
const unique = [], frames = [], hashes = new Map();
for (const name of files) {
    const bytes = await readFile(new URL(name, input));
    const hash = createHash('sha256').update(bytes).digest('hex');
    if (!hashes.has(hash)) {hashes.set(hash, unique.length); unique.push(PNG.sync.read(bytes));}
    frames.push(hashes.get(hash));
}
const rows = Math.ceil(unique.length / columns), strideX = frameWidth + gutter * 2, strideY = frameHeight + gutter * 2;
const atlas = new PNG({width: columns * strideX, height: rows * strideY});
atlas.data.fill(0);
for (let slot = 0; slot < unique.length; slot++) {
    const source = unique[slot];
    if (source.width !== 1640 || source.height !== 2360) throw Error('Unexpected source dimensions');
    const left = slot % columns * strideX + gutter, top = Math.floor(slot / columns) * strideY + gutter;
    for (let y = 0; y < frameHeight; y++) for (let x = 0; x < frameWidth; x++) {
        const sx = 1639 - (165 + (y + 0.5) * 1146 / frameHeight - 0.5);
        const sy = 45 + (x + 0.5) * 2215 / frameWidth - 0.5;
        const x0 = Math.floor(sx), y0 = Math.floor(sy), dx = sx - x0, dy = sy - y0;
        const pixel = [0, 0, 0, 0];
        for (let oy = 0; oy < 2; oy++) for (let ox = 0; ox < 2; ox++) {
            const weight = (ox ? dx : 1 - dx) * (oy ? dy : 1 - dy);
            const index = ((y0 + oy) * source.width + x0 + ox) * 4;
            const alpha = source.data[index + 3] * weight;
            pixel[3] += alpha;
            for (let channel = 0; channel < 3; channel++) pixel[channel] += source.data[index + channel] * alpha;
        }
        const index = ((top + y) * atlas.width + left + x) * 4;
        for (let channel = 0; channel < 3; channel++) atlas.data[index + channel] = pixel[3] ? Math.round(pixel[channel] / pixel[3]) : 0;
        atlas.data[index + 3] = Math.round(pixel[3]);
    }
}
const metadata = {fps: 22, frameWidth, frameHeight, columns, rows, gutter, width: atlas.width, height: atlas.height, frames};
await mkdir(output, {recursive: true});
await writeFile(new URL('frog-atlas.png', output), PNG.sync.write(atlas));
await writeFile(new URL('frog-atlas.json', output), JSON.stringify(metadata, null, 2) + '\n');
console.log(`${files.length} frames, ${unique.length} unique images → ${atlas.width}×${atlas.height} atlas (${fileURLToPath(output)})`);
