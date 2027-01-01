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
            for (const width of [320, 390, 768, 1280, 1440]) {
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
                    const content = await page.$eval('main', element => element.innerText);
                    for (const phrase of ['native language', 'previous answers and mistakes', 'more than one correct translation', 'Grammar', 'Vocabulary', 'free answer checks', '$5.99', '$39.99', 'desktop and mobile browsers', 'iOS & Android']) {
                        assert.ok(content.includes(phrase), `Public SEO information remains visible: ${phrase}`);
                    }
                    assert.equal(await page.$$eval('h1', nodes => nodes.length), 1);
                    assert.equal(await page.$eval('.gl-about-example-answer p', node => node.textContent), "I'm already on my way.");
                    assert.ok(!content.includes('Prices in USD. New purchases are coming soon.'));
                    const edges = await page.evaluate(() => {
                        const header = document.querySelector('.gl-about-header-inner').getBoundingClientRect();
                        const content = document.querySelector('.gl-about-hero').getBoundingClientRect();
                        return {left: Math.abs(header.left - content.left), right: Math.abs(header.right - content.right)};
                    });
                    assert.ok(edges.left < 1 && edges.right < 1, `Content aligns with both header edges: ${JSON.stringify(edges)}`);

                    const steps = await page.$$eval('.gl-about-steps > li', nodes => nodes.map(node => {
                        const rect = node.getBoundingClientRect();return {left: rect.left, top: rect.top, right: rect.right};
                    }));
                    assert.equal(steps.length, 3);
                    assert.ok(steps.every(rect => rect.left >= 0 && rect.right <= width));
                    assert.ok(width <= 680 ? steps[0].top < steps[1].top && steps[1].top < steps[2].top : steps[0].left < steps[1].left && steps[1].left < steps[2].left, 'Steps follow the viewport layout');
                    assert.equal(await page.$$eval('a.cta', nodes => nodes.every(node => new URL(node.href).pathname === '/trainer')), true);

                    const frames = await page.evaluate(() => {
                        const slides = [...document.querySelectorAll('.gl-about-language-slide')];
                        const animations = slides.flatMap(el => el.getAnimations());
                        const answer = document.querySelector('.gl-about-example-answer');
                        const snapshots = slides.map((_, index) => {
                            animations.forEach(animation => {animation.pause(); animation.currentTime = index * 4000 + 1000;});
                            const rect = answer.getBoundingClientRect();
                            return {visible: slides.map((slide, i) => Number(getComputedStyle(slide).opacity) > .99 ? i : -1).filter(i => i >= 0), top: rect.top, height: rect.height, englishAnimations: answer.getAnimations({subtree: true}).length};
                        });
                        return snapshots;
                    });
                    for (let index = 0; index < frames.length; index++) {
                        assert.deepEqual(frames[index].visible, [index], 'Source languages rotate in order');
                        assert.equal(frames[index].top, frames[0].top, 'English answer stays in place');
                        assert.equal(frames[index].height, frames[0].height);
                        assert.equal(frames[index].englishAnimations, 0, 'English translation has no animation');
                    }
                    if (width === 390) {
                        await page.emulateMediaFeatures([{name: 'prefers-reduced-motion', value: 'reduce'}]);
                        // Reload to discard animations manually paused for timeline sampling.
                        await page.reload({waitUntil: 'networkidle0'});
                        await page.waitForFunction(() => [...document.querySelectorAll('.gl-about-language-slide')].every(el => getComputedStyle(el).animationName === 'none'));
                        assert.equal(await page.$$eval('.gl-about-language-slide', els => els.flatMap(el => el.getAnimations()).length), 0);
                        await page.emulateMediaFeatures([{name: 'prefers-reduced-motion', value: 'no-preference'}]);
                    }
                    assert.deepEqual(errors, []);
                    page.off('pageerror', onError);
                }
            }
            await page.close();
        }
        for (const sample of [
            {saved: 'es-ES', browser: 'ko-KR', expected: 'es-ES'},
            {saved: null, browser: 'ko-KR', expected: 'ko-KR'},
            {saved: null, browser: 'pt-BR', expected: 'pt-PT'},
            {saved: 'unknown', browser: 'ko-KR', expected: 'uk-UA'},
            {saved: null, browser: 'en-US', expected: 'uk-UA'},
        ]) {
            const page = await browser.newPage();
            await page.evaluateOnNewDocument(({saved,browser}) => {
                Object.defineProperty(navigator,'languages',{get:()=>[browser]});
                localStorage.removeItem('localization');
                if (saved) localStorage.setItem('localization',saved);
            },sample);
            await page.goto(origin+'/about/',{waitUntil:'networkidle0'});
            assert.equal(await page.$eval('.gl-about-language-slide.is-first',el=>el.dataset.locale),sample.expected);
            await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
            await page.reload({waitUntil:'networkidle0'});
            const visible = await page.$$eval('.gl-about-language-slide',els=>els.filter(el=>getComputedStyle(el).opacity==='1').map(el=>el.dataset.locale));
            assert.deepEqual(visible,[sample.expected],'Reduced motion retains the preferred language');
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
