import {build} from 'esbuild';
import {parseDocument} from 'htmlparser2';
import {readFile, writeFile, mkdir} from 'node:fs/promises';
import {fileURLToPath, pathToFileURL} from 'node:url';
import path from 'node:path';
const app = fileURLToPath(new URL('../', import.meta.url));
const root = path.resolve(app, '../..');
const web = path.join(root, 'frontend/web/src');
const output = path.join(app, 'src/generated');
await mkdir(output, {recursive: true});
const entry = `
export * from '${web}/services/translationPractice.js';
export * from '${web}/services/dataService.js';
export * from '${web}/services/vocabularyService.js';
export * from '${web}/services/vocabularyMetadata.js';
export * from '${web}/services/grammarService.js';
export * from '${web}/services/phrasalVerbPractice.js';
export * from '${web}/utils/rules.js';
export * from '${web}/utils/grammarHintPolicy.js';
export * from '${web}/utils/catalogueLevels.js';
export * from '${root}/shared/grammarVariants.mjs';
export * from '${root}/shared/grammarMastery.mjs';
export * from '${root}/shared/sentenceFormatting.mjs';
export * from '${root}/shared/vocabularyLevels.mjs';
export * from '${root}/shared/initialTranslationTask.mjs';
export * from '${root}/shared/campaignExercises.mjs';
export {default as phrasalVerbs} from '${root}/shared/phrasalVerbs.json' with {type:'json'};
`;
await build({stdin: {contents: entry, resolveDir: app, sourcefile: 'native-learning-entry.mjs'},
    outfile: path.join(output, 'learning.mjs'), bundle: true, format: 'esm', platform: 'neutral', target: 'es2022',
    banner: {js: '// Generated pure learning logic. Run npm run generate; no browser rendering is bundled.\nimport {storage as localStorage} from "../services/storage.mjs";'},
    plugins: [{name: 'native-learning-adapters', setup(builder) {
        builder.onResolve({filter: /^\.\/api\.js$/}, () => ({path: '../services/learningPlatform.mjs', external: true}));
        builder.onLoad({filter: /vocabularyService\.js$/}, async ({path: file}) => ({contents: (await readFile(file, 'utf8'))
            .replace('typeof window !== "undefined" && !!window.localStorage', 'true')
            .replaceAll('window.localStorage', 'localStorage'), loader: 'js'}));
    }}]});
// Convert trusted bundled teaching HTML to native Text runs at build time.
// The device never parses HTML or loads a browser.
export function runs(html = '') {
    const result = [];
    function visit(node, style = {}) {
        if (node.type === 'text') {if (node.data) result.push({text: node.data, ...style}); return;}
        const tag = node.name;
        if (['script', 'style', 'iframe'].includes(tag)) return;
        if (tag === 'br') {result.push({text: '\n'}); return;}
        const next = {...style, ...(['b','strong','th'].includes(tag) && {bold: true}),
            ...(['em','i'].includes(tag) && {italic: true}), ...(['code','pre'].includes(tag) && {code: true}),
            ...(['s','del'].includes(tag) && {strike: true})};
        if (tag === 'li') result.push({text: '• '});
        for (const child of node.children || []) visit(child, next);
        if (['p','div','li','ul','ol','h1','h2','h3','pre','tr'].includes(tag)) result.push({text: '\n'});
    }
    for (const node of parseDocument(String(html)).children) visit(node);
    while (result.length && result.at(-1).text === '\n') result.pop();
    return result;
}
const pages = await import(pathToFileURL(path.join(web, 'services/rulePages.js')));
const legal = await import(pathToFileURL(path.join(web, 'legal/legalDocuments.js')));
const rules = Object.values(pages).filter(value => value?.id && Array.isArray(value.sections)).map(page => ({
    id: page.id, title: page.title, sections: page.sections.filter(section => section.type !== 'trainer').map(section => ({
        ...section, ...(section.html && {html: runs(section.html)}), ...(section.hint && {hint: runs(section.hint)}),
        ...(section.note && {note: runs(section.note)}), ...(section.badges && {badges: section.badges.map(runs)}),
        ...(section.bullets && {bullets: section.bullets.map(runs)}),
        ...(section.rows && {rows: section.rows.map(row => row.map(runs))}),
        ...(section.items && {items: section.items.map(item => (Array.isArray(item) ? item : [item]).map(runs))}),
    }))}));
const licenses = [];
for (const [name, file] of [['Source Serif 4','@expo-google-fonts/source-serif-4/LICENSE_FONT'],['Inter','@expo-google-fonts/inter/LICENSE_FONT'],['Ionicons','@expo/vector-icons/LICENSE']]) {
    licenses.push({name, text: await readFile(path.join(app, 'node_modules', file), 'utf8')});
}
await writeFile(path.join(output, 'content.json'), JSON.stringify({rules, privacy: legal.PRIVACY_POLICY_SECTIONS, terms: legal.TERMS_OF_SERVICE_SECTIONS, licenses}));
console.log(`Generated native learning logic and ${rules.length} rule explanations.`);
