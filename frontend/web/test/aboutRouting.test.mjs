import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';
import {build} from 'esbuild';
const require = createRequire(import.meta.url);
const {default: puppeteer} = await import(require.resolve('../../../backend/node_modules/puppeteer/lib/esm/puppeteer/puppeteer.js'));
const root = fileURLToPath(new URL('../', import.meta.url));

test('About survives direct entry with and without a trailing slash, with and without JavaScript', async () => {
    const server = await createServer({root, server: {host: '127.0.0.1', port: 0}, clearScreen: false});
    let browser;
    try {
        await server.listen();
        const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
        const response = await fetch(`${origin}/about?source=test`, {redirect: 'manual'});
        assert.equal(response.status, 308);
        assert.equal(response.headers.get('location'), '/about/?source=test');
        browser = await puppeteer.launch({headless: true, args: ['--no-sandbox']});
        for (const javascript of [true, false]) {
            const page = await browser.newPage();
            await page.setJavaScriptEnabled(javascript);
            for (const width of [320, 1280]) {
                await page.setViewport({width, height: 800});
                for (const path of ['/about', '/about/']) {
                    const errors = [];
                    const onError = error => errors.push(error.message);
                    page.on('pageerror', onError);
                    await page.goto(origin + path, {waitUntil: 'networkidle0'});
                    assert.equal(new URL(page.url()).pathname, '/about/');
                    assert.equal(await page.title(), 'How GoodLang Works — Personalised English Practice');
                    assert.equal(await page.$eval('h1', element => element.textContent), 'English practice that learns from your mistakes');
                    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
                    assert.equal(await page.$eval('link[rel="canonical"]', element => element.href), 'https://goodlang.app/about/');
                    assert.equal(await page.$('script[src*="src/main"]'), null, 'Static entry must not boot the trainer over About');
                    assert.deepEqual(errors, []);
                    page.off('pageerror', onError);
                }
            }
            await page.close();
        }
    } finally {
        await browser?.close();
        await server.close();
    }
});

test('React fallback renders the same About content on client-side navigation', async () => {
    const bundle = await build({stdin: {resolveDir: root, loader: 'jsx', contents: `
        import React from 'react'; import {createRoot} from 'react-dom/client';
        import {MemoryRouter, Routes, Route, useNavigate} from 'react-router-dom';
        import About from './src/components/pages/AboutPage.jsx';
        import Metadata from './src/components/SearchMetadata.jsx';
        function Harness(){const go=useNavigate();return <><Metadata/><button onClick={()=>go('/about')}>About</button><Routes><Route path='/about' element={<About/>}/></Routes></>}
        createRoot(document.getElementById('root')).render(<MemoryRouter><Harness/></MemoryRouter>);
    `}, bundle: true, write: false, format: 'iife', jsx: 'automatic', loader: {'.html': 'text', '.woff2': 'dataurl', '.css': 'empty'}});
    const browser = await puppeteer.launch({headless: true, args: ['--no-sandbox']});
    try {
        const page = await browser.newPage();
        await page.setContent('<head><meta name="robots" content="noindex,follow"></head><body><div id="root"></div></body>');
        await page.addScriptTag({content: bundle.outputFiles[0].text});
        await page.waitForSelector('button'); await page.click('button');
        await page.waitForSelector('h1');
        assert.equal(await page.$eval('h1', element => element.textContent), 'English practice that learns from your mistakes');
        assert.equal(await page.title(), 'How GoodLang Works — Personalised English Practice');
        assert.equal(await page.$eval('meta[name="robots"]', element => element.content), 'index,follow');
        assert.equal(await page.$eval('link[rel="canonical"]', element => element.href), 'https://goodlang.app/about/');
    } finally {await browser.close()}
});
