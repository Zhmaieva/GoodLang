import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import LocalizationService from '../src/localization/localizationService.js';
import {previewStartIndex} from '../src/components/pages/aboutLanguagePreview.mjs';
const html=await readFile(new URL('../about/index.html',import.meta.url),'utf8');
const locales=[...html.matchAll(/class="gl-about-language-slide" data-locale="([^"]+)"/g)].map(match=>match[1]);
test('About contains a source sentence for every supported GoodLang language',()=>{
 assert.deepEqual(locales,new LocalizationService().BASE_LOCALES.map(item=>item.locale));
 assert.equal(locales.length,27);
 assert.equal([...html.matchAll(/class="gl-about-example-source" lang="[^"]+">[^<]+<\/p>/g)].length,27);
});
test('saved GoodLang locale wins, with regional browser matching and standard fallback',()=>{
 const index=locale=>locales.indexOf(locale);
 assert.equal(previewStartIndex(locales,'es-ES',['ko-KR']),index('es-ES'));
 assert.equal(previewStartIndex(locales,null,['ko-KR']),index('ko-KR'));
 assert.equal(previewStartIndex(locales,null,['en-US','pt-BR']),index('pt-PT'));
 assert.equal(previewStartIndex(locales,'PT_br',['ko-KR']),index('pt-PT'));
 assert.equal(previewStartIndex(locales,'unknown',['ko-KR']),0);
 assert.equal(previewStartIndex(locales,null,['en-US']),0);
 assert.equal(previewStartIndex(locales,null,[]),0);
});
