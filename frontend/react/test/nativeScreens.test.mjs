import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import renderer, {act} from 'react-test-renderer';
import {build} from 'esbuild';
import {mkdir, mkdtemp, writeFile, rm} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {storage} from '../src/services/storage.mjs';
import {createAppController} from '../src/state/appController.mjs';
import {createInitialTranslationTask} from '../src/generated/learning.mjs';
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const app = fileURLToPath(new URL('../', import.meta.url));
const nativeMock = `import React from 'react';
export const View='View',Text='Text',TextInput='TextInput',Pressable='Pressable',ScrollView='ScrollView',ActivityIndicator='ActivityIndicator',KeyboardAvoidingView='KeyboardAvoidingView',Modal='Modal',Image='Image';
export const StyleSheet={create:x=>x,absoluteFill:{position:'absolute'}};
export const Platform={OS:'PLATFORM'};export const useWindowDimensions=()=>({width:390,height:844});
const subscribe=()=>({remove(){}});
export const AppState={currentState:'active',addEventListener:subscribe};
const keyboardListeners=new Map();
export const Keyboard={dismiss(){},addListener(name,callback){keyboardListeners.set(name,callback);return {remove(){keyboardListeners.delete(name);}};},emit(name){keyboardListeners.get(name)?.();}},BackHandler={addEventListener:subscribe};
export const Linking={getInitialURL:async()=>null,addEventListener:subscribe,openURL:async()=>{}};
export const Alert={alert(){}};
export const AccessibilityInfo={isReduceMotionEnabled:async()=>true,addEventListener:subscribe};
export const Animated={Value:class {setValue(){} interpolate(){return 0;}},View:'AnimatedView',loop:()=>({start(){},stop(){}}),sequence:()=>({}),timing:()=>({})};
export function FlatList({data,renderItem,ListHeaderComponent,ListFooterComponent,ListEmptyComponent,...props}){return React.createElement('FlatList',props,ListHeaderComponent,data.length?data.map((item,index)=>React.createElement(React.Fragment,{key:index},renderItem({item,index}))):ListEmptyComponent,ListFooterComponent);}
`;
async function renderNative(platform) {
    await mkdir(path.join(app, 'node_modules/.cache'), {recursive:true});
    const directory = await mkdtemp(path.join(app, 'node_modules/.cache/goodlang-native-'));
    const outfile = path.join(directory,'screens.cjs');
    await build({stdin:{contents:`export {default} from '${app}/src/GoodLangNative.jsx';export {Keyboard as keyboard} from 'react-native';export {CatalogueScreen} from '${app}/src/screens/CatalogueScreens.jsx';export {default as Feedback} from '${app}/src/components/Feedback.jsx';export {default as RuleScreen} from '${app}/src/screens/RuleScreen.jsx';`,resolveDir:app,loader:'jsx'},outfile,bundle:true,platform:'node',format:'cjs',jsx:'automatic',external:['react','react/jsx-runtime'],loader:{'.png':'dataurl'},
        plugins:[{name:'native-hosts',setup(builder){
            builder.onResolve({filter:/^react-native$/},()=>({path:'native',namespace:'hosts'}));
            builder.onResolve({filter:/^react-native-safe-area-context$/},()=>({path:'safe',namespace:'hosts'}));
            builder.onResolve({filter:/^@expo\/vector-icons\/Ionicons$/},()=>({path:'icons',namespace:'hosts'}));
            builder.onResolve({filter:/(?:generated\/learning|services\/storage)\.mjs$/},args=>({path:path.resolve(path.dirname(args.importer),args.path),external:true}));
            builder.onLoad({filter:/.*/,namespace:'hosts'},({path:file})=>({contents:file==='native'?nativeMock.replace('PLATFORM',platform):file==='safe'
                ? `export const SafeAreaView='SafeAreaView'; export const useSafeAreaInsets=()=>({top:24,bottom:24,left:0,right:0});`
                : `export default 'Ionicons';`,loader:'js'}));
        }}]});
    const {default:Native,keyboard,CatalogueScreen,Feedback,RuleScreen} = createRequire(outfile)(outfile);
    await storage.hydrate({read:async()=>JSON.stringify({localization:'uk-UA'}),write:async()=>{}});
    let generation=0, checks=0, finish;
    const api={token:async()=> 'test',account:async()=>({status:'free',email:null}),practice:async params=>{
        if(params.textToTranslate){checks++;return new Promise(resolve=>{finish=resolve;});}
        generation++;return {...createInitialTranslationTask({locale:'uk-UA',id:'prepared-'+generation}),exercise:{...params.practice,id:'prepared-'+generation,examples:['This is the next sentence.']}};
    }};
    const controller=createAppController({api,session:{get:async()=>({owner:'qa'})},persistence:{open:async()=>{}}});
    await controller.boot(); await new Promise(resolve=>setImmediate(resolve));
    const scrolls=[];
    let tree; await act(async()=>{tree=renderer.create(React.createElement(Native,{controller,api}),{createNodeMock:node=>node.props.testID==='practice-editor'?{scrollTo:options=>scrolls.push(options)}:null});});
    const nodes = () => tree.root.findAll(node=>typeof node.type==='string');
    const text = node => typeof node==='string'?node:(node.children||[]).map(text).join('');
    const output = () => JSON.stringify(tree.toJSON());
    const press = async predicate => {const node=nodes().find(node=>node.type==='Pressable'&&predicate(node));assert.ok(node,'Native action exists');await act(async()=>{await node.props.onPress();});};
    return {tree,controller,api,keyboard,CatalogueScreen,Feedback,RuleScreen,scrolls,output,nodes,text,press,directory,counts:()=>({generation,checks}),finish:assessment=>finish({assessment}),cleanup:async()=>{await act(async()=>{tree.unmount();controller.dispose();});await rm(directory,{recursive:true,force:true});}};
}
for(const platform of ['ios','android'])test(`${platform}: native tabs preserve pending checks and feedback; rule and profile navigation work`,async()=>{
    const ui=await renderNative(platform);
    try{
        const input=ui.nodes().find(node=>node.type==='TextInput'&&node.props.testID==='translation-input');assert.ok(input);
        assert.equal(ui.nodes().some(node=>node.props.testID==='frog-evaluation-animation'),false);
        assert.equal(ui.nodes().find(node=>node.type==='KeyboardAvoidingView').props.behavior,platform==='ios'?'padding':'height');
        await act(async()=>{input.props.onChangeText('I went to the shop yesterday.');});
        await act(async()=>{input.props.onFocus();ui.keyboard.emit(platform==='ios'?'keyboardWillShow':'keyboardDidShow');});
        const avoiding=ui.nodes().find(node=>node.type==='KeyboardAvoidingView');
        assert.equal(avoiding.props.keyboardVerticalOffset,0,'The layout already includes the header and top safe area');
        assert.equal(ui.nodes().filter(node=>node.props.accessibilityRole==='tab').length,0);
        await ui.press(node=>node.props.accessibilityLabel==='Show hint');
        const hint=ui.nodes().find(node=>node.props.testID==='hint-panel');assert.ok(hint);
        assert.match(ui.text(hint),/Past Simple: go/);
        const editor=ui.nodes().find(node=>node.type==='ScrollView'&&node.props.contentContainerStyle?.flexGrow===1);
        assert.ok(editor,'Long prompt, full hint and answer share a scrollable editor');
        assert.equal(editor.props.style.maxHeight,undefined,'The editor has no percentage height cap');
        const translationInput=()=>ui.nodes().find(node=>node.props.testID==='translation-input');
        await act(async()=>{editor.props.onLayout({nativeEvent:{layout:{height:200}}});});
        await act(async()=>{translationInput().props.onLayout({nativeEvent:{layout:{y:210,height:96}}});});
        assert.equal(ui.scrolls.at(-1).y,110,'The complete answer field scrolls above the fixed footer');
        await act(async()=>{translationInput().props.onContentSizeChange({nativeEvent:{contentSize:{height:172}}});});
        await act(async()=>{translationInput().props.onLayout({nativeEvent:{layout:{y:210,height:172}}});});
        assert.equal(ui.scrolls.at(-1).y,186,'Adding lines reveals the growing answer');
        await act(async()=>{translationInput().props.onContentSizeChange({nativeEvent:{contentSize:{height:600}}});});
        const answerStyle=Object.assign({},...translationInput().props.style.flat(Infinity));
        assert.equal(answerStyle.height,196,'Long answers fit the measured editor viewport');
        assert.equal(translationInput().props.scrollEnabled,true,'Native text scrolling keeps a long-answer caret visible');
        await act(async()=>{translationInput().props.onLayout({nativeEvent:{layout:{y:210,height:196}}});});
        assert.equal(ui.scrolls.at(-1).y,210);
        // Opening a larger hint must leave it available to read rather than
        // immediately scrolling it out of view again.
        const scrollCount=ui.scrolls.length;
        await act(async()=>{translationInput().props.onLayout({nativeEvent:{layout:{y:280,height:196}}});});
        assert.equal(ui.scrolls.length,scrollCount);
        await act(async()=>{translationInput().props.onSelectionChange();});
        assert.equal(ui.scrolls.at(-1).y,280,'Returning to typing reveals the answer after reading a hint');

        assert.equal(ui.controller.getSnapshot().answer,'I went to the shop yesterday.');
        const checkButton=ui.nodes().find(node=>node.props.testID==='check-answer');
        assert.ok(checkButton);let ancestor=checkButton.parent;
        while(ancestor){assert.notEqual(ancestor.type,'ScrollView','Check answer stays outside the scrolling prompt');ancestor=ancestor.parent;}
        await act(async()=>{ui.keyboard.emit(platform==='ios'?'keyboardWillHide':'keyboardDidHide');});
        assert.equal(ui.controller.getSnapshot().answer,'I went to the shop yesterday.');

        let pending;
        await act(async()=>{pending=ui.controller.check();await Promise.resolve();});
        assert.equal(ui.counts().checks,1);
        const evaluationOverlay=ui.nodes().find(node=>node.props.testID==='frog-evaluation-animation');
        assert.ok(evaluationOverlay);
        assert.equal(evaluationOverlay.props.style.position,'absolute','The frog overlays the trainer without moving its content');
        assert.equal(evaluationOverlay.props.style.bottom,0);
        assert.equal(ui.nodes().find(node=>node.props.testID==='practice-editor').props.accessibilityElementsHidden,true);
        await ui.press(node=>node.props.accessibilityLabel==='Grammar');
        for (const catalogue of ['Grammar','Vocabulary']) {
            await ui.press(node=>node.props.accessibilityLabel===catalogue);
            await ui.press(node=>node.props.accessibilityLabel==='Search');
            await act(async()=>{ui.keyboard.emit(platform==='ios'?'keyboardWillShow':'keyboardDidShow');});
            const list=ui.nodes().find(node=>node.type==='FlatList');
            assert.equal(list.props.automaticallyAdjustKeyboardInsets,platform==='ios');
            assert.equal(list.props.contentInsetAdjustmentBehavior,'never');
            assert.equal(ui.nodes().find(node=>node.type==='KeyboardAvoidingView').props.enabled,platform!=='ios','Only one keyboard adjustment handles the catalogue');
            await act(async()=>{ui.keyboard.emit(platform==='ios'?'keyboardWillHide':'keyboardDidHide');});
        }
        assert.match(ui.output(),/Your vocabulary starts here/);
        await ui.press(node=>node.props.accessibilityLabel==='Practice');
        assert.equal(ui.controller.getSnapshot().phase,'checking');assert.equal(ui.counts().generation,0);
        assert.match(ui.output(),/I went to the shop yesterday/);
        await act(async()=>{ui.finish({meaning:'correct',grammar:'correct',word:'untested',feedback:'PRAISE MUST BE HIDDEN',grammarChecks:[{rule:'PAST_SIMPLE',variantId:'irregular',outcome:'correct',fragment:'went'}]});await pending;});
        assert.match(ui.output(),/Translation accepted/);assert.doesNotMatch(ui.output(),/PRAISE MUST BE HIDDEN/);
        assert.equal(ui.nodes().some(node=>node.props.testID==='frog-evaluation-animation'),false);
        await ui.press(node=>node.props.accessibilityLabel==='Grammar');
        await ui.press(node=>node.props.accessibilityRole==='button'&&ui.text(node).includes('Be from (nationality)'));
        assert.equal(ui.nodes().filter(node=>node.type==='Modal'&&node.props.visible).length,0,'Rule opens directly as a screen');
        assert.match(ui.output(),/Be from/);assert.ok(ui.nodes().some(node=>node.type==='Pressable'&&node.props.accessibilityLabel==='Back to Grammar'));
        const general=ui.controller.getSnapshot();
        const originalPractice=ui.api.practice; let releaseGeneration;
        ui.api.practice=params=>params.textToTranslate ? originalPractice(params) : new Promise(resolve=>{releaseGeneration=()=>resolve(originalPractice(params));});
        await ui.press(node=>node.type==='Pressable'&&ui.text(node)==='Practise this rule');
        await act(async()=>{await new Promise(resolve=>setImmediate(resolve));});
        assert.equal(ui.controller.getSnapshot().phase,'loading');
        const practiceHeader=ui.nodes().find(node=>node.props.testID==='practice-header');
        assert.match(ui.text(practiceHeader),/Be from/);
        assert.doesNotMatch(ui.text(practiceHeader),/Back to rule|Rule practice/);
        const skeleton=ui.nodes().find(node=>node.props.testID==='sentence-skeleton');
        assert.ok(skeleton);assert.equal(skeleton.props.style.borderWidth,undefined,'Loading has no card border');
        assert.equal(skeleton.findAll(node=>node.type==='AnimatedView')[0].children.length,2,'Only two animated lines');
        const loadingInput=ui.nodes().find(node=>node.props.testID==='translation-input');
        assert.equal(loadingInput.props.editable,false);
        assert.equal(Object.assign({},...loadingInput.props.style.flat(Infinity)).height,140);
        assert.equal(ui.nodes().find(node=>node.type==='Pressable'&&node.props.testID==='check-answer').props.disabled,true);
        await act(async()=>{releaseGeneration();await new Promise(resolve=>setImmediate(resolve));});
        ui.api.practice=originalPractice;
        assert.equal(ui.controller.getSnapshot().phase,'answer');
        assert.equal(ui.nodes().some(node=>node.props.testID==='sentence-skeleton'),false);
        const readyAnswerStyle=Object.assign({},...ui.nodes().find(node=>node.props.testID==='translation-input').props.style.flat(Infinity));
        assert.equal(readyAnswerStyle.height,undefined,'Answer size returns to its normal behaviour once loaded');
        const ruleId=ui.controller.getSnapshot().fixedRule;
        assert.ok(ruleId);assert.doesNotMatch(ui.output(),/All practice ·/);
        assert.equal(ui.nodes().find(node=>node.props.accessibilityRole==='tab'&&node.props.accessibilityLabel==='Grammar').props.accessibilityState.selected,true);
        await act(async()=>{await ui.controller.continue();});
        assert.equal(ui.controller.getSnapshot().fixedRule,ruleId,'Continue stays within the chosen rule');
        await ui.press(node=>node.props.accessibilityLabel==='Back to rule');
        assert.ok(ui.nodes().some(node=>node.props.accessibilityLabel==='Back to Grammar'));
        await ui.press(node=>node.props.accessibilityLabel==='Back to Grammar');
        await ui.press(node=>node.props.accessibilityLabel==='Practice');assert.match(ui.output(),/Translation accepted/);
        assert.equal(ui.controller.getSnapshot().fixedRule,null);
        assert.equal(ui.controller.getSnapshot().answer,general.answer);
        assert.deepEqual(ui.controller.getSnapshot().assessment,general.assessment);

        assert.equal(ui.nodes().some(node=>node.props.accessibilityLabel==='Profile and settings'),false,'Feedback uses the full height without the main header');
        await ui.press(node=>node.props.accessibilityLabel==='Grammar');
        await ui.press(node=>node.props.accessibilityLabel==='Profile and settings');
        const settingsModal=ui.nodes().find(node=>node.type==='Modal'&&node.props.visible);
        assert.equal(settingsModal.props.animationType,'none','Native slide must not move the full-screen dimming layer');
        const backdrop=ui.nodes().find(node=>node.props.testID==='sheet-backdrop');
        const panel=ui.nodes().find(node=>node.props.testID==='sheet-panel');
        assert.ok(backdrop);assert.ok(panel);
        assert.equal(backdrop.parent,panel.parent,'Backdrop and moving panel are separate layers');
        assert.equal(backdrop.props.style[1].transform,undefined,'The backdrop fades without sliding');

        assert.match(ui.output(),/Settings/);
        assert.doesNotMatch(ui.output(),/My profile|Account and subscription|Open-source licenses/);
        await ui.press(node=>node.props.accessibilityRole==='button'&&ui.text(node).startsWith('Language'));
        assert.ok(ui.nodes().some(node=>node.props.accessibilityLabel==='Back from language selection'));
        assert.equal(ui.nodes().filter(node=>node.type==='Modal'&&node.props.visible).length,0,'Language is a screen, not a popup');
        assert.equal(ui.nodes().filter(node=>node.props.accessibilityRole==='tab').length,0);
        assert.ok(ui.nodes().some(node=>node.props.accessibilityRole==='radio'));
        await ui.press(node=>node.props.accessibilityLabel==='Back from language selection');
        assert.match(ui.output(),/Settings/);
        await ui.press(node=>node.props.accessibilityRole==='button'&&ui.text(node).includes('Current plan'));
        assert.match(ui.output(),/Free plan/);
        assert.equal(ui.nodes().filter(node=>node.type==='Modal'&&node.props.visible).length,0,'Current plan is a screen');
        assert.equal(ui.nodes().filter(node=>node.props.accessibilityRole==='tab').length,0);
        await ui.press(node=>node.props.accessibilityLabel==='Back to Settings');
        await ui.press(node=>node.props.accessibilityRole==='button'&&ui.text(node).startsWith('Email'));
        assert.ok(ui.nodes().some(node=>node.type==='TextInput'&&node.props.testID==='email-address'));
        const sendButton=()=>ui.nodes().find(node=>node.type==='Pressable'&&ui.text(node)==='Send code');
        assert.equal(sendButton().props.disabled,true);
        const emailInput=ui.nodes().find(node=>node.type==='TextInput'&&node.props.testID==='email-address');
        await act(async()=>{emailInput.props.onChangeText('test@example.com');emailInput.props.onFocus();});
        assert.equal(sendButton().props.disabled,false);
        assert.match(ui.output(),/By continuing you agree/);
        const termsLink=ui.nodes().find(node=>node.type==='Text'&&node.props.accessibilityRole==='link'&&ui.text(node)==='Terms');
        await act(async()=>termsLink.props.onPress());
        assert.equal(ui.nodes().filter(node=>node.type==='Modal'&&node.props.visible).length,0,'Terms from sign-in use a real screen');
        await ui.press(node=>node.props.accessibilityLabel==='Back to sign-in');
        assert.equal(ui.nodes().find(node=>node.type==='TextInput'&&node.props.testID==='email-address').props.value,'test@example.com','Reading terms preserves the sign-in draft');


        await ui.press(node=>node.props.accessibilityLabel==='Close dialog');
        assert.match(ui.output(),/Settings/);
        await ui.press(node=>node.props.accessibilityRole==='button'&&ui.text(node)==='Legal');
        assert.equal(ui.nodes().filter(node=>node.type==='Modal'&&node.props.visible).length,0,'Legal is a screen');
        await ui.press(node=>node.props.accessibilityRole==='button'&&ui.text(node)==='Privacy Policy');
        assert.match(ui.output(),/Personal Data/);
        assert.equal(ui.nodes().filter(node=>node.type==='Modal'&&node.props.visible).length,0);
        await ui.press(node=>node.props.accessibilityLabel==='Back to Legal');
        await ui.press(node=>node.props.accessibilityRole==='button'&&ui.text(node)==='Terms of Service');
        assert.equal(ui.nodes().filter(node=>node.type==='Modal'&&node.props.visible).length,0);
        await ui.press(node=>node.props.accessibilityLabel==='Back to Legal');
        await ui.press(node=>node.props.accessibilityRole==='button'&&ui.text(node)==='Open-source licenses');
        assert.match(ui.output(),/Source Serif 4/);
        assert.equal(ui.nodes().filter(node=>node.type==='Modal'&&node.props.visible).length,0,'Licenses is a screen');
        await ui.press(node=>node.props.accessibilityLabel==='Back to Legal');
        await ui.press(node=>node.props.accessibilityLabel==='Back to Settings');
        assert.match(ui.output(),/Settings/);
        await ui.press(node=>node.props.accessibilityLabel==='Close dialog');
        await ui.press(node=>node.props.accessibilityLabel==='Practice');
        const prepared=ui.counts().generation;await ui.press(node=>node.props.testID==='continue');
        assert.equal(ui.counts().generation,prepared+1,'Changing practice context discards its pending prefetch');assert.equal(ui.controller.getSnapshot().phase,'answer');
        assert.doesNotMatch(ui.output(),/WebView|iframe/);
    }finally{await ui.cleanup();}
});

test('Vocabulary defaults to weak words, shows all when none remain, and respects manual All',async()=>{
    const ui=await renderNative('ios');let list;
    try{
        const words=[{word:'window',meaning:'вікно',status:'learned',level:'A1'},{word:'kettle',meaning:'чайник',status:'needsPractice',level:'A2'}];
        let state={...ui.controller.getSnapshot(),words};
        const screen=(kind='Vocabulary')=>React.createElement(ui.CatalogueScreen,{key:kind,kind,state,onRule(){},onPractise(){},onWord(){}});
        await act(async()=>{list=renderer.create(screen());});
        const toggle=()=>list.root.findAll(node=>node.type==='Pressable'&&node.props.accessibilityLabel==='Weak only')[0];
        const visible=()=>list.root.findAll(node=>Array.isArray(node.props.data))[0].props.data.map(item=>item.word);
        assert.equal(toggle().props.accessibilityState.selected,true);assert.deepEqual(visible(),['kettle']);
        state={...state,words:words.map(word=>({...word,status:'learned'}))};await act(async()=>{list.update(screen());});
        assert.equal(toggle().props.accessibilityState.selected,false);assert.equal(visible().length,2);
        state={...state,words};await act(async()=>{list.update(screen());});
        await act(async()=>{toggle().props.onPress();});assert.equal(visible().length,2);
        state={...state,words:[...words]};await act(async()=>{list.update(screen());});assert.equal(toggle().props.accessibilityState.selected,false);
        await act(async()=>{list.update(screen('Grammar'));});assert.equal(toggle().props.accessibilityState.selected,false);
    }finally{if(list)await act(async()=>list.unmount());await ui.cleanup();}
});

test('Feedback groups corrections beside outlined categories, pins actions, and suppresses accepted-answer commentary',async()=>{
    const ui=await renderNative('ios');let feedback;
    try {
        const state={...ui.controller.getSnapshot(),answer:'We lost the train because there was huge traffic jams.',assessment:{
            meaning:'incorrect',grammar:'incorrect',correctAnswer:'We missed the train because there were huge traffic jams.',
            naturalAnswer:'We missed our train because of heavy traffic.',
            grammarChecks:[{outcome:'incorrect',fragment:'was',correction:'were',explanation:'Jams is plural.'}],
            otherWords:[{kind:'word_fit',fragment:'lost',correction:'missed',explanation:'You miss a train.'}],
        }};
        await act(async()=>{feedback=renderer.create(React.createElement(ui.Feedback,{state,controller:ui.controller}));});
        const output=()=>JSON.stringify(feedback.toJSON());
        assert.match(output(),/CORRECT/);assert.match(output(),/MORE NATURAL/);
        assert.match(output(),/Jams is plural/);assert.match(output(),/You miss a train/);
        assert.equal(feedback.root.findAll(node=>node.props.testID==='feedback-your-answer').length,1);
        const button=feedback.root.findAll(node=>node.type==='Pressable'&&node.props.testID==='continue')[0];
        for(let node=button.parent;node;node=node.parent)assert.notEqual(node.type,'ScrollView','Actions stay outside scrolling feedback');
        await act(async()=>{feedback.update(React.createElement(ui.Feedback,{state:{...state,assessment:{meaning:'correct',grammar:'correct',feedback:'PRAISE MUST BE HIDDEN',naturalAnswer:'OPTIONAL SUGGESTION MUST BE HIDDEN'}},controller:ui.controller}));});
        assert.match(output(),/Translation accepted/);
        assert.doesNotMatch(output(),/PRAISE MUST BE HIDDEN|OPTIONAL SUGGESTION MUST BE HIDDEN|MORE NATURAL/);
    } finally {if(feedback)await act(async()=>feedback.unmount());await ui.cleanup();}
});

test('Level reveals three choices, filters the catalogue, and All resets it', async()=>{
    const ui=await renderNative('ios');let list;
    try {
        const words=[{word:'window',meaning:'вікно',status:'learned',level:'A1'},{word:'nevertheless',meaning:'однак',status:'learned',level:'C1'}];
        const state={...ui.controller.getSnapshot(),words,statistics:words.map((word,index)=>({...word,rule:`RULE_${index}`,ruleName:word.word}))};
        for(const kind of ['Vocabulary','Grammar']) {
            await act(async()=>{list=renderer.create(React.createElement(ui.CatalogueScreen,{kind,state,onRule(){},onPractise(){},onWord(){}}));});
            const button=label=>list.root.findAll(node=>node.type==='Pressable'&&node.props.accessibilityLabel===label)[0];
            const data=()=>list.root.findAll(node=>Array.isArray(node.props.data))[0].props.data;
            assert.equal(button('C1–C2'),undefined);
            await act(async()=>button('Level').props.onPress());
            assert.ok(button('A1–A2'));assert.ok(button('B1–B2'));assert.ok(button('C1–C2'));
            await act(async()=>button('C1–C2').props.onPress());
            assert.equal(data().length,1);assert.equal(data()[0].level,'C1');
            assert.equal(button('Level').props.accessibilityState.expanded,false);
            await act(async()=>button('All levels').props.onPress());
            assert.equal(data().length,2);
            await act(async()=>list.unmount());list=null;
        }
    } finally {if(list)await act(async()=>list.unmount());await ui.cleanup();}
});

test('rule coverage shows every subtopic immediately and counts practised rather than mastered',async()=>{
    const ui=await renderNative('ios');let rule;
    try {
        let state={...ui.controller.getSnapshot(),statistics:[]};
        const screen=()=>React.createElement(ui.RuleScreen,{id:'FIRST_CONDITIONAL',state,onBack(){},onPractice(){}});
        await act(async()=>{rule=renderer.create(screen());});
        const coverage=()=>rule.root.findAll(node=>node.type==='View'&&node.props.testID==='rule-practice-coverage')[0];
        assert.match(ui.text(coverage()),/In this rule.*0\/3 practised/);
        assert.match(ui.text(coverage()),/Real future condition/);assert.match(ui.text(coverage()),/Negative first conditional/);assert.match(ui.text(coverage()),/Unless/);
        assert.equal(coverage().findAll(node=>node.type==='Pressable').length,0,'The list has no accordion');
        state={...state,statistics:[{rule:'FIRST_CONDITIONAL',mastery:{variants:[
            {id:'positive',status:'learned',tested:true},{id:'negative',status:'needs practice',tested:true},{id:'unless',status:'not defined',tested:false}
        ]}}]};
        await act(async()=>{rule.update(screen());});
        assert.match(ui.text(coverage()),/2\/3 practised/);
        const dots=coverage().findAll(node=>node.type==='View'&&node.props.accessible);
        assert.deepEqual(dots.map(node=>node.props.style.backgroundColor),['#597942','#c04834','#c9ccc3']);
    } finally {if(rule)await act(async()=>rule.unmount());await ui.cleanup();}
});
