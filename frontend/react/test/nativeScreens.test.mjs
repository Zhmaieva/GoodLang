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
export const View='View',Text='Text',TextInput='TextInput',Pressable='Pressable',ScrollView='ScrollView',ActivityIndicator='ActivityIndicator',KeyboardAvoidingView='KeyboardAvoidingView',Modal='Modal';
export const imagePrefetches=[];
export function Image(props){return React.createElement('Image',props);}
Image.resolveAssetSource=source=>({uri:source});Image.prefetch=uri=>{imagePrefetches.push(uri);return Promise.resolve(true);};
export const StyleSheet={create:x=>x,absoluteFill:{position:'absolute'}};
export const Platform={OS:'PLATFORM'};export const useWindowDimensions=()=>({width:390,height:844});
const subscribe=()=>({remove(){}});
const appStateListeners=new Set();
export const AppState={currentState:'active',addEventListener:(_name,callback)=>{appStateListeners.add(callback);return {remove(){appStateListeners.delete(callback);}};},emit(state){this.currentState=state;for(const listener of appStateListeners)listener(state);}};
const keyboardListeners=new Map();
export const Keyboard={dismissCount:0,dismiss(){this.dismissCount++;},addListener(name,callback){keyboardListeners.set(name,callback);return {remove(){keyboardListeners.delete(name);}};},emit(name){keyboardListeners.get(name)?.();}},BackHandler={addEventListener:subscribe};
export const Linking={getInitialURL:async()=>null,addEventListener:subscribe,openURL:async()=>{}};
export const Alert={alert(){}};
const motionListeners=new Set();
export const AccessibilityInfo={isReduceMotionEnabled:async()=>MOCK_REDUCED_MOTION,addEventListener:(_name,callback)=>{motionListeners.add(callback);return {remove(){motionListeners.delete(callback);}};},emit(value){for(const listener of motionListeners)listener(value);}};
export const nativeAnimationCalls=[];export const Easing={linear:value=>value};
export const Animated={Value:class {setValue(){} interpolate(){return 0;}},subtract:()=>{nativeAnimationCalls.push({event:'unstable-rounding'});return {interpolate(){return 0;}};},modulo:()=>{nativeAnimationCalls.push({event:'unstable-rounding'});return 0;},View:'AnimatedView',Image:'AnimatedImage',loop:animation=>({start(){nativeAnimationCalls.push({event:'start',config:animation.config});},stop(){nativeAnimationCalls.push({event:'stop'});}}),sequence:()=>({}),timing:(_value,config)=>({config,start(){},stop(){}})};
export function FlatList({data,renderItem,ListHeaderComponent,ListFooterComponent,ListEmptyComponent,...props}){return React.createElement('FlatList',props,ListHeaderComponent,data.length?data.map((item,index)=>React.createElement(React.Fragment,{key:index},renderItem({item,index}))):ListEmptyComponent,ListFooterComponent);}
`;
const speechMock = `
const listeners=new Map();
export const speech={permission:true,requests:0,starts:[],aborts:0,isRecognitionAvailable:()=>true,
async requestPermissionsAsync(){this.requests++;return{granted:this.permission};},
addListener(name,fn){if(!listeners.has(name))listeners.set(name,new Set());listeners.get(name).add(fn);return{remove:()=>listeners.get(name).delete(fn)};},
emit(name,event){for(const fn of [...(listeners.get(name)||[])])fn(event);},
start(options){this.starts.push(options);this.emit('start');},stop(){this.emit('end');},abort(){this.aborts++;this.emit('end');}};
export const requireOptionalNativeModule=()=>MOCK_SPEECH?speech:null;`;
async function renderNative(platform, {reducedMotion = true, speechEnabled = false} = {}) {
    await mkdir(path.join(app, 'node_modules/.cache'), {recursive:true});
    const directory = await mkdtemp(path.join(app, 'node_modules/.cache/goodlang-native-'));
    const outfile = path.join(directory,'screens.cjs');
    await build({stdin:{contents:`export {default} from '${app}/src/GoodLangNative.jsx';export {speech} from 'expo';export {Keyboard as keyboard, AppState as appState, AccessibilityInfo as motion, nativeAnimationCalls, imagePrefetches} from 'react-native';export {default as Frog,preloadFrogAnimation} from '${app}/src/components/FrogEvaluationAnimation.jsx';export {CatalogueScreen} from '${app}/src/screens/CatalogueScreens.jsx';export {default as Feedback} from '${app}/src/components/Feedback.jsx';export {default as RuleScreen} from '${app}/src/screens/RuleScreen.jsx';export {default as LanguageScreen} from '${app}/src/screens/LanguageScreen.jsx';export {Sheet} from '${app}/src/components/ui.jsx';export {EmailSheet,PlanScreen,LegalScreen} from '${app}/src/screens/ProfileScreen.jsx';`,resolveDir:app,loader:'jsx'},outfile,bundle:true,platform:'node',format:'cjs',jsx:'automatic',external:['react','react/jsx-runtime'],loader:{'.png':'dataurl'},
        plugins:[{name:'native-hosts',setup(builder){
            builder.onResolve({filter:/^expo$/},()=>({path:'expo',namespace:'hosts'}));
            builder.onResolve({filter:/^react-native$/},()=>({path:'native',namespace:'hosts'}));
            builder.onResolve({filter:/^react-native-safe-area-context$/},()=>({path:'safe',namespace:'hosts'}));
            builder.onResolve({filter:/^@expo\/vector-icons\/Ionicons$/},()=>({path:'icons',namespace:'hosts'}));
            builder.onResolve({filter:/(?:generated\/learning|services\/storage)\.mjs$/},args=>({path:path.resolve(path.dirname(args.importer),args.path),external:true}));
            builder.onLoad({filter:/.*/,namespace:'hosts'},({path:file})=>({contents:file==='expo'?speechMock.replace('MOCK_SPEECH',String(speechEnabled)):file==='native'?nativeMock.replace('PLATFORM',platform).replace('MOCK_REDUCED_MOTION',String(reducedMotion)):file==='safe'
                ? `export const SafeAreaView='SafeAreaView'; export const useSafeAreaInsets=()=>({top:24,bottom:24,left:0,right:0});`
                : `export default 'Ionicons';`,loader:'js'}));
        }}]});
    const {default:Native,keyboard,CatalogueScreen,Feedback,RuleScreen,LanguageScreen,Sheet,EmailSheet,PlanScreen,LegalScreen,Frog,preloadFrogAnimation,appState,motion,nativeAnimationCalls,imagePrefetches,speech} = createRequire(outfile)(outfile);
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
    return {tree,controller,api,LanguageScreen,Sheet,EmailSheet,PlanScreen,LegalScreen,Frog,preloadFrogAnimation,appState,motion,nativeAnimationCalls,imagePrefetches,speech,keyboard,CatalogueScreen,Feedback,RuleScreen,scrolls,output,nodes,text,press,directory,counts:()=>({generation,checks}),finish:(assessment,quota={})=>finish({assessment,...quota}),cleanup:async()=>{await act(async()=>{tree.unmount();controller.dispose();});await rm(directory,{recursive:true,force:true});}};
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
        await act(async()=>ui.nodes().find(node=>node.props.testID==='translation-input').props.onFocus());
        assert.equal(ui.controller.getSnapshot().hintOpen,false,'Returning to the answer closes the hint');
        const editor=ui.nodes().find(node=>node.type==='ScrollView'&&node.props.testID==='practice-editor');
        assert.ok(editor,'Long prompt, full hint and answer share a scrollable editor');
        assert.equal(editor.props.style.maxHeight,undefined,'The editor has no percentage height cap');
        const translationInput=()=>ui.nodes().find(node=>node.props.testID==='translation-input');
        const translationField=()=>ui.nodes().find(node=>node.props.testID==='translation-field');
        await act(async()=>{editor.props.onLayout({nativeEvent:{layout:{height:200}}});});
        await act(async()=>{translationField().props.onLayout({nativeEvent:{layout:{y:210,height:96}}});});
        assert.equal(ui.scrolls.at(-1).y,110,'The complete answer field scrolls above the fixed footer');
        await act(async()=>{translationInput().props.onContentSizeChange({nativeEvent:{contentSize:{height:172}}});});
        await act(async()=>{translationField().props.onLayout({nativeEvent:{layout:{y:210,height:172}}});});
        assert.equal(ui.scrolls.at(-1).y,186,'Adding lines reveals the growing answer');
        await act(async()=>{translationInput().props.onContentSizeChange({nativeEvent:{contentSize:{height:600}}});});
        const answerStyle=Object.assign({},...translationField().props.style.flat(Infinity));
        assert.equal(answerStyle.height,196,'Long answers fit the measured editor viewport');
        assert.equal(translationInput().props.scrollEnabled,true,'Native text scrolling keeps a long-answer caret visible');
        await act(async()=>{translationField().props.onLayout({nativeEvent:{layout:{y:210,height:196}}});});
        assert.equal(ui.scrolls.at(-1).y,210);
        await act(async()=>{translationField().props.onLayout({nativeEvent:{layout:{y:280,height:196}}});});
        assert.equal(ui.scrolls.at(-1).y,280,'Late layout updates keep the focused answer visible');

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
        assert.match(ui.text(evaluationOverlay),/Checking your answer…/);
        assert.match(ui.text(evaluationOverlay),/Adapting practice to your mistakes…/);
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
        assert.equal(ui.controller.getSnapshot().phase,'checking');assert.equal(ui.counts().generation,1);
        assert.match(ui.output(),/I went to the shop yesterday/);
        await act(async()=>{ui.finish({meaning:'correct',grammar:'correct',word:'untested',feedback:'PRAISE MUST BE HIDDEN',grammarChecks:[{rule:'PAST_SIMPLE',variantId:'irregular',outcome:'correct',fragment:'went'}]});await pending;});
        assert.match(ui.output(),/Accepted/);assert.doesNotMatch(ui.output(),/PRAISE MUST BE HIDDEN/);
        assert.equal(ui.nodes().some(node=>node.props.testID==='frog-evaluation-animation'),false);
        await ui.press(node=>node.props.accessibilityLabel==='Grammar');
        await ui.press(node=>node.props.accessibilityRole==='button'&&ui.text(node).includes('Be from (nationality)'));
        assert.ok(ui.nodes().some(node=>node.props.testID==='rule-parts-BE_FROM_NATIONALITY') || ui.output().includes('Read the rule'));
        assert.equal(ui.nodes().some(node=>node.props.accessibilityLabel==='Back to Grammar'),false,'First tap expands the rule inline');
        await ui.press(node=>ui.text(node)==='Read the rule');
        assert.equal(ui.nodes().filter(node=>node.type==='Modal'&&node.props.visible).length,0,'Rule opens directly as a screen');
        assert.match(ui.output(),/Be from/);assert.ok(ui.nodes().some(node=>node.type==='Pressable'&&node.props.accessibilityLabel==='Back to Grammar'));
        const ruleHeaderStyle=ui.nodes().find(node=>node.props.testID==='rule-header').props.style;
        const general=ui.controller.getSnapshot();
        const originalPractice=ui.api.practice; let releaseGeneration;
        ui.api.practice=params=>params.textToTranslate ? originalPractice(params) : new Promise(resolve=>{releaseGeneration=()=>{ui.api.practice=originalPractice;resolve(originalPractice(params));};});
        await ui.press(node=>node.type==='Pressable'&&ui.text(node)==='Practise this rule');
        await act(async()=>{await new Promise(resolve=>setImmediate(resolve));});
        assert.equal(ui.controller.getSnapshot().phase,'loading');
        const practiceHeader=ui.nodes().find(node=>node.props.testID==='practice-header');
        assert.equal(ui.text(practiceHeader),'Grammar');
        assert.deepEqual(practiceHeader.props.style,ruleHeaderStyle,'Rule and practice share the same navigation header geometry');
        assert.doesNotMatch(ui.text(practiceHeader),/Back to rule|Rule practice/);
        const skeleton=ui.nodes().find(node=>node.props.testID==='sentence-skeleton');
        assert.ok(skeleton);assert.equal(skeleton.props.style.borderWidth,undefined,'Loading has no card border');
        assert.equal(skeleton.findAll(node=>node.type==='AnimatedView')[0].children.length,2,'Only two animated lines');
        const loadingInput=ui.nodes().find(node=>node.props.testID==='translation-input');
        assert.equal(loadingInput.props.editable,false);
        assert.equal(Object.assign({},...ui.nodes().find(node=>node.props.testID==='translation-field').props.style.flat(Infinity)).height,140);
        assert.equal(ui.nodes().find(node=>node.type==='Pressable'&&node.props.testID==='check-answer').props.disabled,true);
        await act(async()=>{releaseGeneration();await new Promise(resolve=>setImmediate(resolve));});
        ui.api.practice=originalPractice;
        assert.equal(ui.controller.getSnapshot().phase,'answer');
        assert.equal(ui.nodes().some(node=>node.props.testID==='sentence-skeleton'),false);
        const readyAnswerStyle=Object.assign({},...ui.nodes().find(node=>node.props.testID==='translation-field').props.style.flat(Infinity));
        assert.equal(readyAnswerStyle.height,undefined,'Answer size returns to its normal behaviour once loaded');
        const ruleId=ui.controller.getSnapshot().fixedRule;
        assert.ok(ruleId);assert.doesNotMatch(ui.output(),/All practice ·/);
        assert.equal(ui.nodes().find(node=>node.props.accessibilityRole==='tab'&&node.props.accessibilityLabel==='Grammar').props.accessibilityState.selected,true);
        await act(async()=>{await ui.controller.continue();});
        assert.equal(ui.controller.getSnapshot().fixedRule,ruleId,'Continue stays within the chosen rule');
        await ui.press(node=>node.props.accessibilityLabel==='Back to Grammar');
        assert.ok(ui.nodes().some(node=>node.props.accessibilityLabel==='Search'));
        assert.equal(ui.nodes().some(node=>node.props.testID==='rule-header'||node.props.testID==='practice-header'),false,'Practice returns directly to the Grammar catalogue');
        await ui.press(node=>node.props.accessibilityLabel==='Practice');assert.match(ui.output(),/Accepted/);
        assert.equal(ui.controller.getSnapshot().fixedRule,null);
        assert.equal(ui.controller.getSnapshot().answer,general.answer);
        assert.deepEqual(ui.controller.getSnapshot().assessment,general.assessment);

        assert.equal(ui.nodes().some(node=>node.props.accessibilityLabel==='Profile and settings'),true,'Feedback retains the main header and profile access');
        assert.ok(ui.nodes().some(node=>node.props.accessibilityLabel==='Go to GoodLang practice'));
        await ui.press(node=>node.props.accessibilityLabel==='Profile and settings');
        assert.match(ui.output(),/Settings/);
        await ui.press(node=>node.props.accessibilityLabel==='Close dialog');
        assert.equal(ui.controller.getSnapshot().phase,'feedback');
        assert.equal(ui.controller.getSnapshot().answer,general.answer);
        assert.deepEqual(ui.controller.getSnapshot().assessment,general.assessment);
        await ui.press(node=>node.props.accessibilityLabel==='Grammar');
        await ui.press(node=>node.props.accessibilityLabel==='Profile and settings');
        const settingsModal=ui.nodes().find(node=>node.type==='Modal'&&node.props.visible);
        assert.equal(settingsModal.props.animationType,'none','Native slide must not move the full-screen dimming layer');
        const backdrop=ui.nodes().find(node=>node.props.testID==='sheet-backdrop');
        const panel=ui.nodes().find(node=>node.props.testID==='sheet-panel');
        assert.ok(backdrop);assert.ok(panel);
        const panelStyle=Object.assign({},...panel.props.style.filter(Boolean));
        assert.equal(panelStyle.paddingHorizontal??0,0,'Settings reaches both screen edges');
        assert.equal(panelStyle.paddingBottom??0,0,'Settings attaches to the bottom edge');
        assert.equal(panelStyle.maxWidth,'100%');
        const surface=ui.nodes().find(node=>node.props.accessibilityViewIsModal);
        const surfaceStyle=Object.assign({},...surface.props.style.filter(Boolean));
        assert.equal(surfaceStyle.borderRadius??0,0,'Settings has no floating bottom corners');
        assert.ok(surfaceStyle.borderTopLeftRadius>0);
        assert.equal(backdrop.parent,panel.parent.parent,'Backdrop stays outside the keyboard-adjusted sheet');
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
        await ui.press(node=>node.props.accessibilityRole==='button'&&ui.text(node).includes('Upgrade plan'));
        assert.match(ui.output(),/\$5.99/);assert.match(ui.output(),/\$39.99/);
        assert.equal(ui.nodes().filter(node=>node.type==='Modal'&&node.props.visible).length,1,'Upgrade plan uses the subscription sheet');
        await ui.press(node=>node.props.accessibilityLabel==='Close dialog');
        await ui.press(node=>node.props.accessibilityRole==='button'&&ui.text(node).startsWith('Email'));
        assert.ok(ui.nodes().some(node=>node.type==='TextInput'&&node.props.testID==='email-address'));
        const sendButton=()=>ui.nodes().find(node=>node.type==='Pressable'&&ui.text(node)==='Send code');
        assert.equal(sendButton().props.disabled,true);
        const emailInput=ui.nodes().find(node=>node.type==='TextInput'&&node.props.testID==='email-address');
        await act(async()=>{emailInput.props.onChangeText('test@example.com');emailInput.props.onFocus();});
        assert.equal(sendButton().props.disabled,false);
        assert.doesNotMatch(ui.output(),/By continuing you agree/);
        assert.equal(ui.nodes().filter(node=>node.type==='Text'&&node.props.accessibilityRole==='link').length,0,'Email entry has no policy links');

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
        assert.equal(ui.counts().generation,prepared+1,'Returning consumes the original prepared task and only prepares the following one');assert.equal(ui.controller.getSnapshot().phase,'answer');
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
        const naturalAnswer='We missed our train because of heavy traffic.';
        const acceptedState={...state,answer:'We missed the train because there were huge traffic jams.',assessment:{
            meaning:'correct',grammar:'correct',feedback:'PRAISE MUST BE HIDDEN',correctAnswer:naturalAnswer,naturalAnswer}};
        await act(async()=>{feedback.update(React.createElement(ui.Feedback,{state:acceptedState,controller:ui.controller}));});
        assert.match(output(),/Accepted/);
        assert.doesNotMatch(output(),/Translation accepted|Your answer/);
        const card=feedback.root.findAll(node=>node.type==='View'&&node.props.testID==='feedback-card')[0];
        assert.equal(card.props.style.flat().some(style=>style?.flex===1),false,'Feedback card follows its content height');
        assert.equal(card.parent.parent.type,'ScrollView','Card scrolls within the available space');
        const acceptedBox=feedback.root.findAll(node=>node.type==='View'&&node.props.testID==='feedback-your-answer')[0];
        assert.ok(acceptedBox.props.style.some(style=>style?.backgroundColor==='#ebf2e1'));
        assert.doesNotMatch(output(),/PRAISE MUST BE HIDDEN/);
        assert.match(output(),/MORE NATURAL/);assert.match(ui.text(feedback.root),/We missed our train because of heavy traffic/);
        for(const candidate of ['', '   ', acceptedState.answer, `  ${acceptedState.answer}  `, acceptedState.answer.replace(/\.$/, ''), acceptedState.answer.toUpperCase(), acceptedState.answer.replaceAll(' ', '  ')]) {
            await act(async()=>feedback.update(React.createElement(ui.Feedback,{state:{...acceptedState,assessment:{...acceptedState.assessment,naturalAnswer:candidate}},controller:ui.controller})));
            assert.doesNotMatch(output(),/MORE NATURAL|PRAISE MUST BE HIDDEN/);
            assert.match(output(),/Accepted/);
        }
        await act(async()=>feedback.update(React.createElement(ui.Feedback,{state:{...acceptedState,answer:'I am already used to cold coffee',assessment:{...acceptedState.assessment,naturalAnswer:'I am already used to cold coffee.'}},controller:ui.controller})));
        assert.doesNotMatch(output(),/MORE NATURAL/);
        assert.match(output(),/Accepted/);
    } finally {if(feedback)await act(async()=>feedback.unmount());await ui.cleanup();}
});

test('Level contains All levels and three choices, filters the catalogue, and resets without changing Weak only', async()=>{
    const ui=await renderNative('ios');let list;
    try {
        const words=[{word:'window',meaning:'вікно',status:'learned',level:'A1'},{word:'nevertheless',meaning:'однак',status:'learned',level:'C1'}];
        const state={...ui.controller.getSnapshot(),words,statistics:words.map((word,index)=>({...word,rule:`RULE_${index}`,ruleName:word.word}))};
        for(const kind of ['Vocabulary','Grammar']) {
            await act(async()=>{list=renderer.create(React.createElement(ui.CatalogueScreen,{kind,state,onRule(){},onPractise(){},onWord(){}}));});
            const button=label=>list.root.findAll(node=>node.type==='Pressable'&&node.props.accessibilityLabel===label)[0];
            const data=()=>list.root.findAll(node=>Array.isArray(node.props.data))[0].props.data;
            assert.equal(button('C1–C2'),undefined);assert.equal(button('All levels'),undefined,'There is no standalone All button');
            await act(async()=>button('Level').props.onPress());
            assert.ok(button('A1–A2'));assert.ok(button('B1–B2'));assert.ok(button('C1–C2'));
            const row=list.root.findAll(node=>node.type==='ScrollView'&&node.props.testID==='catalogue-filter-row')[0];
            assert.equal(row.props.horizontal,true);assert.equal(row.props.contentContainerStyle.flexWrap,'nowrap');
            for(const label of ['Weak only','Level','All levels','A1–A2','B1–B2','C1–C2']) {
                let parent=button(label).parent;
                while(parent&&parent.type!=='ScrollView')parent=parent.parent;
                assert.equal(parent,row,'Level choices stay in the same horizontal row as the controls');
            }
            assert.equal(button('Level').findAll(node=>node.type==='Ionicons')[0].props.name,'chevron-back-outline');
            await act(async()=>button('C1–C2').props.onPress());
            assert.equal(data().length,1);assert.equal(data()[0].level,'C1');
            assert.equal(button('Level').props.accessibilityState.expanded,false);
            await act(async()=>button('Level').props.onPress());
            assert.ok(button('All levels'));
            const previousWeak=button('Weak only').props.accessibilityState.selected;
            await act(async()=>button('All levels').props.onPress());
            assert.equal(button('Weak only').props.accessibilityState.selected,previousWeak);
            assert.equal(button('All levels'),undefined);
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

for(const platform of ['ios','android'])test(`${platform}: frog loads once and uses native looping; background and reduced motion stop it`,async()=>{
    const ui=await renderNative(platform,{reducedMotion:false});let frog;
    try {
        await act(async()=>{frog=renderer.create(React.createElement(ui.Frog));});
        const viewport=frog.root.findAll(node=>node.type==='View'&&node.props.testID==='frog-viewport')[0];
        await act(async()=>{viewport.props.onLayout({nativeEvent:{layout:{width:335,height:174}}});});
        const sprite=()=>frog.root.findAll(node=>node.type==='AnimatedImage')[0];
        assert.ok(sprite());const source=sprite().props.source;
        assert.equal(ui.imagePrefetches.length,1,'Atlas starts loading with the app, before Check answer');
        await ui.preloadFrogAnimation();assert.equal(ui.imagePrefetches.length,1,'Repeated checks reuse the same preload');
        assert.equal(frog.root.findAll(node=>node.type==='Image'&&node.props.testID==='frog-loading-fallback').length,1,'A frog is visible even on a cold first decode');
        assert.equal(ui.nativeAnimationCalls.some(call=>call.event==='unstable-rounding'),false,'Sprite interpolation must not round progress with native modulo');
        assert.deepEqual(ui.nativeAnimationCalls.filter(call=>call.event==='start').map(call=>call.config.duration),[1500,8000],'Dots and cross-fading messages animate before the atlas decodes in separate native loops');
        assert.equal(ui.nativeAnimationCalls[0].config.useNativeDriver,true);
        const captionLoop=ui.nativeAnimationCalls.find(call=>call.event==='start'&&call.config.duration===8000);
        assert.equal(captionLoop.config.useNativeDriver,true);
        assert.equal(captionLoop.config.isInteraction,false);
        const artwork=frog.root.findAll(node=>node.props.testID==='frog-artwork')[0];
        assert.deepEqual(artwork.props.style.transform,[{scale:1.045}]);
        await act(async()=>{sprite().props.onLoad();});
        assert.equal(frog.root.findAll(node=>node.type==='Image'&&node.props.testID==='frog-loading-fallback').length,0,'Decoded animation replaces the fallback');
        const start=ui.nativeAnimationCalls.at(-1);
        assert.equal(start.event,'start');assert.equal(start.config.useNativeDriver,true);
        assert.equal(start.config.isInteraction,false);assert.equal(start.config.toValue,69);
        assert.ok(Math.abs(start.config.duration-69/22*1000)<0.001);
        await act(async()=>{ui.appState.emit('background');});
        assert.equal(ui.nativeAnimationCalls.at(-1).event,'stop');
        await act(async()=>{ui.appState.emit('active');});
        assert.equal(ui.nativeAnimationCalls.at(-1).event,'start');assert.equal(sprite().props.source,source);
        await act(async()=>{ui.motion.emit(true);});
        assert.equal(ui.nativeAnimationCalls.at(-1).event,'stop');
        const dots=frog.root.findAll(node=>node.type==='AnimatedView'&&String(node.props.testID).startsWith('evaluation-dot-'));
        assert.deepEqual(dots.map(node=>node.props.style[1].opacity),[1,0.65,0.35],'Reduce Motion keeps all dots static');
        const checking=frog.root.findAll(node=>node.type==='AnimatedView'&&node.props.testID==='evaluation-message-checking')[0];
        const adapting=frog.root.findAll(node=>node.type==='AnimatedView'&&node.props.testID==='evaluation-message-adapting')[0];
        assert.equal(checking.props.style[1].opacity,1);
        assert.equal(adapting.props.style.opacity,0);
    } finally {if(frog)await act(async()=>frog.unmount());await ui.cleanup();}
});

test('language onboarding keeps its heading, search and selection as a native screen',async()=>{
    const ui=await renderNative('ios');let language,selected;
    try {
        await act(async()=>{language=renderer.create(React.createElement(ui.LanguageScreen,{onboarding:true,onSelect:locale=>{selected=locale;}}));});
        assert.match(JSON.stringify(language.toJSON()),/What's your native language/);
        assert.equal(language.root.findAll(node=>node.type==='Modal').length,0);
        const search=language.root.findAll(node=>node.type==='TextInput')[0];
        await act(async()=>search.props.onChangeText('Polski'));
        const option=language.root.findAll(node=>node.type==='Pressable'&&node.props.accessibilityRole==='radio')[0];
        await act(async()=>option.props.onPress());
        const button=language.root.findAll(node=>node.type==='Pressable'&&ui.text(node)==='Continue')[0];
        await act(async()=>button.props.onPress());assert.equal(selected,'pl-PL');
        await act(async()=>{language.update(React.createElement(ui.LanguageScreen,{locale:'uk-UA',onSelect(){}}));});
        assert.doesNotMatch(JSON.stringify(language.toJSON()),/What's your native language/);
    } finally {if(language)await act(async()=>language.unmount());await ui.cleanup();}
});

for(const platform of ['ios','android'])test(`${platform}: Try again clears the answer and autofocuses the new input`,async()=>{
    const ui=await renderNative(platform);
    try {
        await act(async()=>ui.controller.setAnswer('I go yesterday.'));
        let pending; await act(async()=>{pending=ui.controller.check();});
        await act(async()=>{ui.finish({meaning:'incorrect',grammar:'incorrect',correctAnswer:'I went yesterday.'});await pending;});
        await ui.press(node=>ui.text(node)==='Try again');
        let input=ui.nodes().find(node=>node.props.testID==='translation-input');
        assert.equal(input.props.value,'');assert.equal(input.props.autoFocus,true);
        await act(async()=>input.props.onFocus());
        input=ui.nodes().find(node=>node.props.testID==='translation-input');
        assert.equal(input.props.autoFocus,false,'Retry focus is consumed instead of reopening the keyboard on navigation');
    } finally {await ui.cleanup();}
});

for(const platform of ['ios','android'])test(`${platform}: every bottom sheet attaches to the screen edges`,async()=>{
    const ui=await renderNative(platform);let sheet;
    const flat=style=>Object.assign({},...[style].flat(Infinity).filter(Boolean));
    const verify=root=>{
        const frame=root.findAll(node=>node.type==='AnimatedView'&&node.props.testID==='sheet-panel')[0];
        const frameStyle=flat(frame.props.style);
        assert.equal(frameStyle.width,'100%');assert.equal(frameStyle.maxWidth,'100%');
        assert.equal(frameStyle.paddingHorizontal,0);assert.equal(frameStyle.paddingBottom,0);
        const surface=root.findAll(node=>node.type==='View'&&node.props.accessibilityViewIsModal)[0];
        const style=flat(surface.props.style);
        assert.equal(style.borderRadius??0,0);
        assert.equal(style.borderBottomLeftRadius,0);assert.equal(style.borderBottomRightRadius,0);
        assert.ok(style.borderTopLeftRadius>0);assert.ok(style.borderTopRightRadius>0);
        assert.ok(style.paddingBottom>=24,'Bottom safe area belongs inside the surface');
        const avoiding=root.findAll(node=>node.type==='KeyboardAvoidingView'&&node.props.testID==='sheet-keyboard-avoidance')[0];
        assert.equal(frame.parent,avoiding,'The keyboard lifts the entire panel instead of compressing its contents in place');
        assert.equal(avoiding.props.style.flex,1,'Keyboard avoidance measures the full modal viewport');
        assert.equal(avoiding.props.style.justifyContent,'flex-end');
        assert.equal(avoiding.props.keyboardVerticalOffset,0);
        assert.equal(avoiding.props.behavior,platform==='ios'?'padding':'height');
        const backdrop=root.findAll(node=>node.type==='AnimatedView'&&node.props.testID==='sheet-backdrop')[0];
        assert.equal(backdrop.parent,avoiding.parent,'Backdrop keeps covering the complete screen');
        const scroll=root.findAll(node=>node.type==='ScrollView'&&node.props.testID==='sheet-content')[0];
        assert.equal(scroll.props.style.flexShrink,1,'Long forms can scroll within the keyboard-constrained panel');
        assert.equal(scroll.props.automaticallyAdjustKeyboardInsets,false,'Only the outer container applies keyboard compensation');
    };
    try {
        // All call sites share this component: Settings, sign-in/email/code,
        // Vocabulary details and the practice limit panel.
        for(const variant of ['settings','auth',undefined]) {
            await act(async()=>{sheet=renderer.create(React.createElement(ui.Sheet,{variant,title:'Panel',onClose(){}},'Content'));});
            verify(sheet.root);
            await act(async()=>sheet.unmount());sheet=null;
        }
        await ui.press(node=>node.props.accessibilityLabel==='Profile and settings');
        verify(ui.tree.root);
        await ui.press(node=>node.props.accessibilityRole==='button'&&ui.text(node).startsWith('Email'));
        verify(ui.tree.root);
        const email=ui.nodes().find(node=>node.props.testID==='email-address');
        await act(async()=>{email.props.onFocus();ui.keyboard.emit(platform==='ios'?'keyboardWillShow':'keyboardDidShow');});
        verify(ui.tree.root);
        ui.api.sendCode=async()=>({isSuccess:true});
        await act(async()=>email.props.onChangeText('keyboard@example.com'));
        await ui.press(node=>ui.text(node)==='Send code');
        const code=ui.nodes().find(node=>node.props.testID==='email-code');
        assert.ok(code,'Email code entry uses the same keyboard-safe sheet');
        await act(async()=>{code.props.onFocus();ui.keyboard.emit(platform==='ios'?'keyboardWillChangeFrame':'keyboardDidShow');});
        verify(ui.tree.root);
        await act(async()=>ui.keyboard.emit(platform==='ios'?'keyboardWillHide':'keyboardDidHide'));
        verify(ui.tree.root);
    } finally {if(sheet)await act(async()=>sheet.unmount());await ui.cleanup();}
});

for(const platform of ['ios','android'])test(`${platform}: free-check countdown survives dismissal and catches up after backgrounding`,async t=>{
    let clock=Date.now(),requests=0;
    t.mock.method(Date,'now',()=>clock);
    const ui=await renderNative(platform);
    const limitError=Object.assign(Error('Free translation limit reached.'),{status:429,data:{waitTimeSeconds:3661}});
    ui.api.practice=async()=>{requests++;throw limitError;};
    try {
        await act(async()=>ui.controller.setAnswer('I went to the shop yesterday.'));
        await act(async()=>{await ui.controller.check();});
        const deadline=ui.controller.getSnapshot().freeCheckAvailableAt;
        assert.equal(deadline,clock+3661000);
        assert.match(ui.output(),/Next free check in 01:01:01/);
        const snapshot=ui.controller.getSnapshot();
        await ui.press(node=>node.props.accessibilityLabel==='Close dialog');
        assert.equal(ui.controller.getSnapshot().limit,null);
        assert.equal(ui.controller.getSnapshot().freeCheckAvailableAt,deadline);
        assert.equal(ui.controller.getSnapshot().answer,snapshot.answer);
        assert.equal(ui.controller.getSnapshot().task,snapshot.task);
        const checkButton=()=>ui.nodes().find(node=>node.type==='Pressable'&&node.props.testID==='check-answer');
        assert.equal(ui.text(checkButton()),'Try again in 01:01:01');
        assert.equal(checkButton().props.disabled,true);
        assert.equal(checkButton().props.accessibilityState.disabled,true);
        const secondary=label=>ui.nodes().find(node=>node.type==='Pressable'&&ui.text(node)===label);
        for(const label of ['Show answer','Try another sentence']) {
            assert.equal(secondary(label).props.disabled,true);
            assert.equal(secondary(label).props.accessibilityState.disabled,true);
        }
        const phaseBefore=ui.controller.getSnapshot().phase;
        await act(async()=>{ui.controller.reveal();await ui.controller.another();});
        assert.equal(ui.controller.getSnapshot().phase,phaseBefore);
        assert.equal(ui.controller.getSnapshot().task,snapshot.task);
        assert.doesNotMatch(ui.output(),/Next free check in/,'There is no duplicate countdown above the button');
        const beforeBlockedCheck=requests;
        await act(async()=>ui.controller.check());
        assert.equal(requests,beforeBlockedCheck,'Checking is also guarded in the controller during the limit');
        clock+=1000;
        await act(async()=>{await new Promise(resolve=>setTimeout(resolve,1050));});
        assert.equal(ui.text(checkButton()),'Try again in 01:01:00');
        await act(async()=>ui.appState.emit('background'));
        clock+=60000;
        await act(async()=>ui.appState.emit('active'));
        assert.equal(ui.text(checkButton()),'Try again in 01:00:00');
        const previousRequests=requests;
        clock=deadline;
        await act(async()=>ui.appState.emit('active'));
        assert.equal(ui.text(checkButton()),'Check answer');
        assert.equal(checkButton().props.disabled,false);
        for(const label of ['Show answer','Try another sentence']) assert.equal(secondary(label).props.disabled,false);
        assert.equal(requests,previousRequests,'Countdown never submits the saved answer or polls the API');
    } finally {await ui.cleanup();}
});

test('email code waits for an explicit button press, stays editable after failure, and pins its action outside scrolling content',async()=>{
    const ui=await renderNative('ios');let form,calls=0,closed=0;
    try {
        const props={state:{account:null},draft:{stage:'code',email:'learner@example.com'},api:{},
            controller:{signIn:async()=>{calls++;throw Error('Incorrect code. Try again.');}},onClose(){closed++;},onDocument(){}};
        await act(async()=>{form=renderer.create(React.createElement(ui.EmailSheet,props));});
        const input=()=>form.root.findAll(node=>node.type==='TextInput')[0];
        assert.equal(input().props.autoFocus,true);assert.equal(input().props.placeholder,'••••••');
        assert.equal(input().props.returnKeyType,'default');
        await act(async()=>input().props.onChangeText('123 456'));
        assert.equal(calls,0,'Entering six digits does not verify');assert.equal(input().props.value,'123456');assert.equal(input().props.editable,true);
        assert.equal(input().props.onSubmitEditing,undefined,'Code submission uses the visible button');
        await act(async()=>form.update(React.createElement(ui.EmailSheet,props)));
        assert.equal(calls,0,'Rendering does not verify the code');
        const button=form.root.findAll(node=>node.type==='Pressable'&&ui.text(node)==='Sign in')[0];
        for(let parent=button.parent;parent;parent=parent.parent)assert.notEqual(parent.type,'ScrollView');
        await act(async()=>button.props.onPress());assert.equal(calls,1);
        await act(async()=>input().props.onChangeText('12345'));
        await act(async()=>input().props.onChangeText('123456'));
        assert.equal(calls,1,'Editing the code does not verify');
        await act(async()=>button.props.onPress());assert.equal(calls,2);
        let finish;
        props.controller.signIn=()=>{calls++;return new Promise(resolve=>{finish=resolve;});};
        await act(async()=>input().props.onChangeText('654321'));
        let verification;
        await act(async()=>{verification=button.props.onPress();});
        assert.equal(calls,3);assert.equal(input().props.editable,false);
        await act(async()=>button.props.onPress());
        assert.equal(calls,3,'Duplicate button presses cannot repeat an in-flight verification');
        await act(async()=>{finish({});await verification;});assert.equal(closed,1);
    }finally{if(form)await act(async()=>form.unmount());await ui.cleanup();}
});

for (const choice of ['Accept and continue', 'Reject']) test(`registration requires an explicit policy decision: ${choice}`,async()=>{
    const ui=await renderNative('ios');let form,closed=0;const calls=[];
    try {
        const props={state:{account:null},draft:{stage:'code',email:'new@example.test',code:'123456'},api:{},
            controller:{signIn:async body=>{calls.push(body);return body.termsAccepted?{}:{mustAcceptTerms:true};}},onClose(){closed++;}};
        await act(async()=>{form=renderer.create(React.createElement(ui.EmailSheet,props));});
        const button=label=>form.root.findAll(node=>node.type==='Pressable'&&ui.text(node)===label)[0];
        assert.equal(calls.length,0,'A complete code does not submit itself');
        assert.doesNotMatch(JSON.stringify(form.toJSON()),/Privacy Policy|By continuing you agree/);
        await act(async()=>button('Sign in').props.onPress());
        assert.equal(calls.length,1);assert.equal(calls[0].termsAccepted,undefined);
        assert.match(JSON.stringify(form.toJSON()),/Terms of Use/);assert.match(JSON.stringify(form.toJSON()),/Privacy Policy/);
        assert.equal(form.root.findAll(node=>node.type==='Pressable'&&node.props.accessibilityLabel==='Close dialog').length,0);
        assert.equal(form.root.findAll(node=>node.props.accessibilityRole==='checkbox').length,0);
        await act(async()=>form.root.findAll(node=>node.type==='Modal')[0].props.onRequestClose());
        assert.equal(closed,0,'The decision modal cannot be dismissed without choosing');
        await act(async()=>button(choice).props.onPress());
        assert.equal(closed,1);
        assert.equal(calls.length,choice==='Reject'?1:2);
        if(choice!=='Reject')assert.equal(calls[1].termsAccepted,true);
    } finally {if(form)await act(async()=>form.unmount());await ui.cleanup();}
});

test('plan screen waits for account refresh and offers billing management only when the server supports it',async()=>{
    const ui=await renderNative('ios');let plan,calls=0;
    try {
        const api={managePlan:async()=>{calls++;throw Error('Missing Stripe customer ID');}};
        const screen=state=>React.createElement(ui.PlanScreen,{state,api,onRefresh(){}});
        await act(async()=>{plan=renderer.create(screen({accountRefreshing:true,account:{status:'free'}}));});
        assert.doesNotMatch(JSON.stringify(plan.toJSON()),/Free plan|Subscribe monthly/);
        await act(async()=>plan.update(screen({account:{status:'paid',canManageSubscription:false}})));
        assert.match(JSON.stringify(plan.toJSON()),/Paid access|Contact support/);
        assert.doesNotMatch(JSON.stringify(plan.toJSON()),/Manage subscription|Monthly subscription/);assert.equal(calls,0);
        await act(async()=>plan.update(screen({account:{status:'paid',canManageSubscription:true}})));
        const button=plan.root.findAll(node=>node.type==='Pressable'&&ui.text(node)==='Manage subscription')[0];
        await act(async()=>button.props.onPress());
        assert.equal(calls,1);assert.doesNotMatch(JSON.stringify(plan.toJSON()),/Missing Stripe customer ID/);
        assert.match(JSON.stringify(plan.toJSON()),/couldn’t open billing management/);
    }finally{if(plan)await act(async()=>plan.unmount());await ui.cleanup();}
});

test('iOS buys the selected plan through Apple and retains existing provider management',async()=>{
    const ui=await renderNative('ios');let plan,legal;
    const calls=[];
    const api={appleBilling:true,appleProductDetails:async plan=>{calls.push('product-price');return {displayPrice:plan==='yearly'?'$39.99':'$5.99'};},
        appleSubscribe:async plan=>{calls.push('apple-purchase:'+plan);return {pending:true};},
        appleRestore:async()=>{calls.push('restore');return {restored:true};},
        appleManage:async()=>calls.push('apple-manage'),managePlan:async()=>{calls.push('stripe-manage');return {url:'https://billing.example.test'};},
        subscribe:async()=>assert.fail('iOS must not create Stripe checkout')};
    const screen=account=>React.createElement(ui.PlanScreen,{state:{account},api,onRefresh:async()=>calls.push('refresh'),
        browser:async()=>calls.push('browser')});
    const button=label=>plan.root.findAll(node=>node.type==='Pressable'&&ui.text(node)===label)[0];
    try {
        await act(async()=>{plan=renderer.create(screen({status:'free',email:'member@example.test',promo:{discountedPrice:99}}));});
        assert.match(JSON.stringify(plan.toJSON()),/\$5.99/);assert.match(JSON.stringify(plan.toJSON()),/\$39.99/);assert.doesNotMatch(JSON.stringify(plan.toJSON()),/\$3.99|99.00|Stripe Checkout/);
        assert.equal(button('Subscribe').props.disabled,false);
        await act(async()=>button('Subscribe').props.onPress());assert.ok(calls.includes('apple-purchase:yearly'));
        const monthly=plan.root.findAll(node=>node.type==='Pressable'&&node.props.testID==='subscription-plan-monthly')[0];
        await act(async()=>monthly.props.onPress());
        assert.equal(plan.root.findAll(node=>node.type==='Pressable'&&node.props.testID==='subscription-plan-monthly')[0].props.accessibilityState.checked,true);
        await act(async()=>button('Subscribe').props.onPress());assert.ok(calls.includes('apple-purchase:monthly'));
        assert.doesNotMatch(JSON.stringify(plan.toJSON()),/Restore purchases|Privacy Policy|Stripe Checkout|Free plan/);
        await act(async()=>{legal=renderer.create(React.createElement(ui.LegalScreen,{state:{account:{email:'member@example.test'}},api,onDocument(){}}));});
        await act(async()=>legal.root.findAll(node=>node.type==='Pressable'&&ui.text(node)==='Restore purchases')[0].props.onPress());
        assert.ok(calls.includes('restore'));
        await act(async()=>plan.update(screen({status:'paid',email:'member@example.test',canManageSubscription:true,paymentProvider:'apple'})));
        await act(async()=>button('Manage subscription').props.onPress());assert.ok(calls.includes('apple-manage'));
        await act(async()=>plan.update(screen({status:'paid',email:'member@example.test',canManageSubscription:true,paymentProvider:'stripe'})));
        await act(async()=>button('Manage subscription').props.onPress());assert.ok(calls.includes('stripe-manage'));
    } finally {if(plan)await act(async()=>plan.unmount());if(legal)await act(async()=>legal.unmount());await ui.cleanup();}
});

test('changing email explains each step and confirms the current address before accepting a new one',async()=>{
    const ui=await renderNative('ios');let form,closed=0;const sent=[],verified=[];
    try {
        const props={state:{account:{email:'old@example.com'}},api:{sendCode:async body=>{sent.push(body);}},
            controller:{signIn:async body=>{verified.push(body);return body.emailChangeStep==='current'?{currentEmailVerified:true,changeToken:'change-grant'}:{};}},onClose(){closed++;},onDocument(){}};
        await act(async()=>{form=renderer.create(React.createElement(ui.EmailSheet,props));});
        const output=()=>JSON.stringify(form.toJSON());
        const input=()=>form.root.findAll(node=>node.type==='TextInput')[0];
        assert.match(output(),/Change email/);assert.match(output(),/Step /);assert.match(output(),/Confirm current email/);
        assert.match(output(),/Then you can enter your new address/);assert.doesNotMatch(output(),/Verify email/);
        await act(async()=>input().props.onChangeText('123456'));
        assert.equal(verified.length,0);
        await act(async()=>form.root.findAll(node=>node.type==='Pressable'&&ui.text(node)==='Confirm and continue')[0].props.onPress());
        assert.match(output(),/Enter new email/);assert.match(output(),/Your current email is confirmed/);
        assert.equal(input().props.autoFocus,true);assert.equal(input().props.style.letterSpacing,0);assert.equal(input().props.style.textAlign,'left');
        await act(async()=>input().props.onChangeText('new@example.com'));
        const send=form.root.findAll(node=>node.type==='Pressable'&&ui.text(node)==='Send code to new email')[0];
        await act(async()=>send.props.onPress());
        assert.deepEqual(sent.at(-1),{email:'new@example.com',changeToken:'change-grant'});
        assert.match(output(),/Confirm new email/);assert.match(output(),/Your email will change after confirmation/);
        assert.equal(closed,0);
        await act(async()=>input().props.onChangeText('123456'));
        assert.equal(verified.length,1,'The new email code also waits for a button press');
        await act(async()=>form.root.findAll(node=>node.type==='Pressable'&&ui.text(node)==='Save new email')[0].props.onPress());
        assert.equal(verified.length,2,'The same digits can be verified at distinct confirmation steps');
        assert.equal(verified[0].email,'old@example.com');assert.equal(verified[0].emailChangeStep,'current');
        assert.equal(verified[1].email,'new@example.com');assert.equal(closed,1);
    }finally{if(form)await act(async()=>form.unmount());await ui.cleanup();}
});

for(const platform of ['ios','android'])test(`${platform}: keyboard layout reveals the entire answer before typing and restores the prompt when it fits`,async()=>{
    const ui=await renderNative(platform);
    try {
        const input=()=>ui.nodes().find(node=>node.props.testID==='translation-input');
        const field=()=>ui.nodes().find(node=>node.props.testID==='translation-field');
        await act(async()=>{input().props.onFocus();ui.keyboard.emit(platform==='ios'?'keyboardWillShow':'keyboardDidShow');});
        const sentence=ui.nodes().find(node=>node.type==='Text'&&node.props.accessibilityRole==='header'&&ui.text(node)===ui.controller.getSnapshot().task.textToTranslate);
        assert.equal(Object.assign({},...[sentence.props.style].flat(Infinity)).fontSize,25,'Keyboard keeps the original sentence size');
        const editor=ui.nodes().find(node=>node.type==='ScrollView'&&node.props.testID==='practice-editor');
        await act(async()=>editor.props.onLayout({nativeEvent:{layout:{height:240}}}));
        await act(async()=>field().props.onLayout({nativeEvent:{layout:{y:200,height:96}}}));
        assert.equal(ui.scrolls.at(-1).y,60,'Field is revealed without waiting for the first character');
        const fontSize=()=>{
            const prompt=ui.nodes().find(node=>node.type==='Text'&&node.props.accessibilityRole==='header'&&ui.text(node)===ui.controller.getSnapshot().task.textToTranslate);
            return Object.assign({},...[prompt.props.style].flat(Infinity)).fontSize;
        };
        assert.equal(fontSize(),20,'Long prompts shrink when the full-size prompt leaves too little room for an answer');
        await act(async()=>field().props.onLayout({nativeEvent:{layout:{y:220,height:96}}}));
        assert.equal(ui.scrolls.at(-1).y,80,'Late prompt layout changes also reveal the complete field');
        await act(async()=>field().props.onLayout({nativeEvent:{layout:{y:130,height:96}}}));
        assert.equal(ui.scrolls.at(-1).y,0,'Compact prompt and field return to the top once they fit together');
        assert.equal(fontSize(),20,'The smaller layout does not flip the font size back and forth');
        await act(async()=>editor.props.onLayout({nativeEvent:{layout:{height:400}}}));
        assert.equal(fontSize(),25,'The original font returns when the viewport has enough space');
        await act(async()=>field().props.onLayout({nativeEvent:{layout:{y:180,height:96}}}));
        const fieldStyle=Object.assign({},...field().props.style.flat(Infinity));
        assert.equal(fieldStyle.height,216,'Answer consumes the remaining viewport rather than leaving a blank band above Check answer');
        assert.equal(180+fieldStyle.height,400-4);
        assert.equal(ui.controller.getSnapshot().answer,'');
        await act(async()=>ui.keyboard.emit(platform==='ios'?'keyboardWillHide':'keyboardDidHide'));
        assert.equal(ui.scrolls.at(-1).y,0);
        const restored=ui.nodes().find(node=>node.type==='Text'&&node.props.accessibilityRole==='header'&&ui.text(node)===ui.controller.getSnapshot().task.textToTranslate);
        assert.equal(Object.assign({},...[restored.props.style].flat(Infinity)).fontSize,25);
    }finally{await ui.cleanup();}
});

for(const platform of ['ios','android'])test(`${platform}: hint reading and answer typing are mutually exclusive without losing the draft or assisted status`,async()=>{
    const ui=await renderNative(platform);
    try {
        const original=ui.api.practice;
        const long='Я б не пішов на вечірку, якби був дуже втомлений після довгого робочого дня.';
        ui.api.practice=async params=>{const task=await original(params);return {...task,textToTranslate:long,hint:'Use would + verb with if + Past Simple.',exercise:{...task.exercise,focus:'grammar',rule:'SECOND_CONDITIONAL'}};};
        await act(async()=>ui.controller.practiseRule('SECOND_CONDITIONAL'));
        assert.equal(ui.controller.getSnapshot().task.exercise.focus,'grammar',JSON.stringify(ui.controller.getSnapshot().task));
        assert.ok(ui.controller.getSnapshot().task.hint);
        const input=()=>ui.nodes().find(node=>node.props.testID==='translation-input');
        await act(async()=>{input().props.onChangeText('My unfinished translation');input().props.onFocus();ui.keyboard.emit(platform==='ios'?'keyboardWillShow':'keyboardDidShow');});
        const dismissals=ui.keyboard.dismissCount;
        await ui.press(node=>node.props.accessibilityLabel==='Show hint');
        assert.equal(ui.keyboard.dismissCount,dismissals+1,'Opening a hint requests native keyboard dismissal');
        await act(async()=>ui.keyboard.emit(platform==='ios'?'keyboardWillHide':'keyboardDidHide'));
        assert.equal(ui.controller.getSnapshot().hintOpen,true);
        assert.ok(ui.nodes().some(node=>node.props.testID==='hint-panel'));
        assert.equal(ui.controller.getSnapshot().answer,'My unfinished translation');
        await act(async()=>{input().props.onFocus();ui.keyboard.emit(platform==='ios'?'keyboardWillShow':'keyboardDidShow');});
        assert.equal(ui.controller.getSnapshot().hintOpen,false);
        assert.equal(ui.nodes().some(node=>node.props.testID==='hint-panel'),false);
        assert.equal(ui.controller.getSnapshot().answer,'My unfinished translation');
        assert.equal(ui.controller.getSnapshot().helped,true,'Closing the hint does not erase its use for scoring');
        assert.match(ui.output(),/Show hint/);
    }finally{await ui.cleanup();}
});

for(const platform of ['ios','android'])test(`${platform}: Grammar expands subtopics before explicit reading or practice navigation`,async()=>{
    const ui=await renderNative(platform);let catalogue;const read=[],practised=[];
    try {
        const state={...ui.controller.getSnapshot(),statistics:[
            {rule:'FIRST_CONDITIONAL',ruleName:'1st Conditional',level:'A2',mastery:{variants:[{id:'unless',status:'learned'}]}},
            {rule:'ZERO_CONDITIONAL',ruleName:'Zero Conditional',level:'A2'},
        ]};
        await act(async()=>{catalogue=renderer.create(React.createElement(ui.CatalogueScreen,{kind:'Grammar',state,onRule:id=>read.push(id),onPractiseRule:id=>practised.push(id),onPractise(){},onWord(){}}));});
        const row=label=>catalogue.root.findAll(node=>node.type==='Pressable'&&node.props.accessibilityLabel===label)[0];
        const action=label=>catalogue.root.findAll(node=>node.type==='Pressable'&&ui.text(node)===label)[0];
        await act(async()=>row('1st Conditional, A2').props.onPress());
        assert.equal(row('1st Conditional, A2').props.accessibilityState.expanded,true);
        assert.equal(read.length,0);assert.equal(practised.length,0);
        assert.match(ui.text(catalogue.root),/Unless/);
        await act(async()=>action('Read the rule').props.onPress());assert.deepEqual(read,['FIRST_CONDITIONAL']);
        await act(async()=>action('Practise').props.onPress());assert.deepEqual(practised,['FIRST_CONDITIONAL']);
        await act(async()=>row('Zero Conditional, A2').props.onPress());
        assert.equal(row('1st Conditional, A2').props.accessibilityState.expanded,false);
        assert.equal(row('Zero Conditional, A2').props.accessibilityState.expanded,true);
        await act(async()=>row('Zero Conditional, A2').props.onPress());
        assert.equal(row('Zero Conditional, A2').props.accessibilityState.expanded,false);
        assert.equal(action('Read the rule'),undefined);
    }finally{if(catalogue)await act(async()=>catalogue.unmount());await ui.cleanup();}
});

for(const platform of ['ios','android'])test(`${platform}: vocabulary search ignores hidden definitions and keeps catalogue filters`,async()=>{
    const ui=await renderNative(platform);let catalogue;
    try{
        const state={...ui.controller.getSnapshot(),words:[
            {word:'call off',meaning:'скасовувати',definition:'cancel a planned event',status:'needsPractice',level:'B1'},
            {word:'picnic',meaning:'пікнік',definition:'a meal eaten in a park',status:'needsPractice',level:'A2'},
            {word:'cancel',meaning:'скасовувати',definition:'stop a planned event',status:'needsPractice',level:'A2'},
            {word:'party',meaning:'вечірка',definition:'a social event',status:'learned',level:'A2'},
        ]};
        await act(async()=>{catalogue=renderer.create(React.createElement(ui.CatalogueScreen,{kind:'Vocabulary',state,onWord(){},onPractise(){}}));});
        const action=label=>catalogue.root.findAll(node=>node.type==='Pressable'&&node.props.accessibilityLabel===label)[0];
        const visible=()=>catalogue.root.findAll(node=>Array.isArray(node.props.data))[0].props.data.map(item=>item.word);
        await act(async()=>action('Search').props.onPress());
        const query=async value=>act(async()=>catalogue.root.findAll(node=>node.type==='TextInput'&&node.props.accessibilityLabel==='Search')[0].props.onChangeText(value));
        await query('p');assert.deepEqual(visible(),['picnic']);
        await query('pa');assert.deepEqual(visible(),[]);
        await act(async()=>action('Weak only').props.onPress());assert.deepEqual(visible(),['party']);
        await query('скас');assert.deepEqual(visible(),['call off','cancel']);
        await act(async()=>action('Level').props.onPress());
        await act(async()=>action('A1–A2').props.onPress());assert.deepEqual(visible(),['cancel']);
    }finally{if(catalogue)await act(async()=>catalogue.unmount());await ui.cleanup();}
});

for(const platform of ['ios','android'])test(`${platform}: a required grammar construction has one cue without a duplicate optional hint`,async()=>{
    const ui=await renderNative(platform);
    try{
        await act(async()=>ui.controller.practiseRule('IN_ORDER_TO_SO_THAT'));
        assert.match(ui.output(),/Use |in order to|so that/);
        assert.equal(ui.nodes().some(node=>node.props.accessibilityLabel==='Show hint'),false);
        await act(async()=>ui.controller.revealHint(true));
        assert.equal(ui.nodes().some(node=>node.props.testID==='hint-panel'),false);
        assert.equal(ui.controller.getSnapshot().phase,'answer');
    }finally{await ui.cleanup();}
});

for(const platform of ['ios','android'])test(`${platform}: remaining-check counts stay hidden and the last check offers registration without losing feedback`,async()=>{
    const ui=await renderNative(platform);
    try{
        ui.api.account=async()=>({status:'free',email:null,freeChecksLimit:5,freeChecksRemaining:5,freeCheckAvailableAt:null});
        await act(async()=>ui.controller.refreshAccount());
        assert.doesNotMatch(ui.output(),/\d+ free checks? left/);
        assert.equal(ui.nodes().some(node=>node.props.testID==='free-checks-remaining'),false);
        ui.controller.setAnswer('I went to the shop yesterday.');
        let checking;await act(async()=>{checking=ui.controller.check();await Promise.resolve();});
        await act(async()=>{ui.finish({meaning:'correct',grammar:'correct',word:'untested'}, {freeChecksLimit:5,freeChecksRemaining:0,freeCheckAvailableAt:Date.now()+3600000});await checking;});
        assert.match(ui.output(),/Accepted/);assert.equal(ui.controller.getSnapshot().account.freeChecksRemaining,0);
        await ui.press(node=>node.props.testID==='continue');
        assert.match(ui.output(),/Sign in to unlock 3 more free checks/);
        await ui.press(node=>ui.text(node)==='Sign in to unlock 3 more free checks');
        assert.ok(ui.nodes().some(node=>node.props.testID==='email-address'));
        assert.equal(ui.controller.getSnapshot().phase,'feedback');
        assert.equal(ui.controller.getSnapshot().answer,'I went to the shop yesterday.');
    }finally{await ui.cleanup();}
});


for (const platform of ['ios', 'android']) test(`${platform}: Grammar defaults to weak rules, handles refreshed data and respects manual filter choice`, async () => {
    const ui = await renderNative(platform); let catalogue;
    try {
        const rules = [
            {rule:'FIRST_CONDITIONAL', ruleName:'1st Conditional', level:'A2', status:'needs practice'},
            {rule:'PAST_SIMPLE', ruleName:'Past Simple', level:'A1', status:'learned'},
            {rule:'PRESENT_PERFECT', ruleName:'Present Perfect', level:'B1', status:'needsPractice'},
        ];
        let state = {...ui.controller.getSnapshot(), statistics: []};
        const screen = (key = 'grammar') => React.createElement(ui.CatalogueScreen, {key, kind:'Grammar', state, onRule(){}, onPractise(){}, onWord(){}});
        await act(async () => {catalogue = renderer.create(screen());});
        const toggle = () => catalogue.root.findAll(node => node.type === 'Pressable' && node.props.accessibilityLabel === 'Weak only')[0];
        const visible = () => catalogue.root.findAll(node => Array.isArray(node.props.data))[0].props.data.map(item => item.rule);
        assert.equal(toggle().props.accessibilityState.selected, false);
        state = {...state, statistics: rules}; await act(async () => catalogue.update(screen()));
        assert.equal(toggle().props.accessibilityState.selected, true);
        assert.deepEqual(visible(), ['FIRST_CONDITIONAL', 'PRESENT_PERFECT']);
        await act(async () => toggle().props.onPress());
        assert.equal(visible().length, 3);
        state = {...state, statistics: [...rules]}; await act(async () => catalogue.update(screen()));
        assert.equal(toggle().props.accessibilityState.selected, false, 'A data refresh preserves manual All');
        await act(async () => toggle().props.onPress());
        state = {...state, statistics: rules.map(rule => ({...rule, status:'learned'}))}; await act(async () => catalogue.update(screen()));
        assert.equal(toggle().props.accessibilityState.selected, false);
        assert.equal(visible().length, 3, 'When no weak rules remain, show the full list');
        state = {...state, statistics: rules}; await act(async () => catalogue.update(screen('reopened-grammar')));
        assert.equal(toggle().props.accessibilityState.selected, true);
        assert.deepEqual(visible(), ['FIRST_CONDITIONAL', 'PRESENT_PERFECT']);
    } finally {if (catalogue) await act(async () => catalogue.unmount()); await ui.cleanup();}
});

for(const platform of ['ios','android'])test(`${platform}: Show answer uses a simple reading card and Try it myself retries the same sentence`,async()=>{
    const ui=await renderNative(platform);
    try {
        const task=ui.controller.getSnapshot().task;
        await act(async()=>ui.controller.setAnswer('Unfinished answer'));
        await ui.press(node=>ui.text(node)==='Show answer');
        const card=ui.nodes().find(node=>node.props.testID==='revealed-answer-card');assert.ok(card);
        assert.ok(ui.text(card).includes(task.textToTranslate));assert.ok(ui.text(card).includes(task.exercise.examples[0]));
        assert.equal(ui.text(card).includes('EXAMPLE TRANSLATION'),false);assert.equal(ui.text(card).includes('Your answer'),false);
        const actions=ui.nodes().filter(node=>node.type==='Pressable'&&['Continue','Try it myself'].includes(ui.text(node)));
        assert.deepEqual(actions.map(ui.text),['Continue','Try it myself']);
        const before=ui.counts();await ui.press(node=>node.props.testID==='try-it-myself');
        const input=ui.nodes().find(node=>node.props.testID==='translation-input');assert.equal(input.props.value,'');assert.equal(input.props.autoFocus,true);
        assert.equal(ui.controller.getSnapshot().task.exercise.id,task.exercise.id);assert.equal(ui.controller.getSnapshot().task.textToTranslate,task.textToTranslate);
        assert.equal(ui.controller.getSnapshot().answerRevealed,true);assert.equal(ui.controller.getSnapshot().helped,true);assert.deepEqual(ui.counts(),before,'Retry makes no generation or grading request');
    } finally {await ui.cleanup();}
});


test('Android checkout receives the selected plan and guests can sign in',async()=>{
    const ui=await renderNative('android');let plan,calls=0;
    try {
        await act(async()=>{plan=renderer.create(React.createElement(ui.PlanScreen,{state:{account:{status:'free',email:'qa@example.com',promo:{discountedPrice:123.45}}},api:{subscribe:async body=>{assert.equal(body.plan,'yearly');calls++;return {url:'https://checkout.stripe.com/test'};},appleSubscribe:async()=>assert.fail('Android uses Stripe')},onSignIn(){}}));});
        assert.match(JSON.stringify(plan.toJSON()),/\$5.99/);assert.match(JSON.stringify(plan.toJSON()),/\$39.99/);assert.doesNotMatch(JSON.stringify(plan.toJSON()),/123.45/);
        const yearly=plan.root.findAll(node=>node.type==='Pressable'&&node.props.testID==='subscription-plan-yearly')[0];assert.equal(yearly.props.accessibilityState.checked,true);
        const coming=plan.root.findAll(node=>node.type==='Pressable'&&ui.text(node)==='Subscribe')[0];assert.equal(coming.props.disabled,false);await act(async()=>coming.props.onPress());assert.equal(calls,1);
        let signIns=0;
        await act(async()=>plan.update(React.createElement(ui.PlanScreen,{state:{account:{status:'free',email:null}},api:{subscribe:async body=>{assert.equal(body.plan,'yearly');calls++;return {url:'https://checkout.stripe.com/test'};},appleSubscribe:async()=>assert.fail('Android uses Stripe')},onSignIn:()=>signIns++})));
        const signIn=plan.root.findAll(node=>node.type==='Pressable'&&ui.text(node)==='Sign in or sign up')[0];
        assert.ok(signIn);assert.equal(signIn.props.disabled,false);
        await act(async()=>signIn.props.onPress());assert.equal(signIns,1);assert.equal(calls,1);

    }finally{if(plan)await act(async()=>plan.unmount());await ui.cleanup();}
});

for(const platform of ['ios','android'])test(`${platform}: voice answers stay editable and stop on background, typing and tab changes`,async()=>{
 const ui=await renderNative(platform,{speechEnabled:true});
 try{
  assert.equal(ui.speech.requests,0,'No microphone permission on launch');
  const field=ui.nodes().find(node=>node.props.testID==='translation-field');
  const mic=ui.nodes().find(node=>node.props.testID==='voice-answer');
  const input=ui.nodes().find(node=>node.props.testID==='translation-input');
  assert.ok(field.findAll(node=>node===mic).length,'Microphone is inside the answer field');
  const micStyle=Object.assign({},...mic.props.style.flat(Infinity));
  const inputStyle=Object.assign({},...input.props.style.flat(Infinity));
  assert.equal(micStyle.position,'absolute');
  assert.ok(micStyle.bottom>=0 && micStyle.right>=0);
  assert.ok(inputStyle.paddingRight>=micStyle.right+micStyle.width+12,'Text has room beside the microphone');

  await ui.press(node=>node.props.testID==='voice-answer');assert.equal(ui.speech.requests,1);assert.equal(ui.speech.starts[0].lang,'en-US');assert.equal(ui.counts().checks,0);
  await act(async()=>ui.speech.emit('result',{results:[{transcript:'I went home.'}]}));assert.equal(ui.controller.getSnapshot().answer,'I went home.');
  await act(async()=>ui.nodes().find(node=>node.props.testID==='translation-input').props.onChangeText('My edited answer'));
  assert.ok(ui.speech.aborts>0);await act(async()=>ui.speech.emit('result',{results:[{transcript:'Late result'}]}));assert.equal(ui.controller.getSnapshot().answer,'My edited answer');
  await ui.press(node=>node.props.testID==='voice-answer');await act(async()=>ui.appState.emit('background'));const aborted=ui.speech.aborts;
  await act(async()=>ui.appState.emit('active'));assert.equal(ui.speech.aborts,aborted);
  await ui.press(node=>node.props.testID==='voice-answer');await ui.press(node=>node.props.accessibilityLabel==='Grammar');assert.ok(ui.speech.aborts>aborted);
  await act(async()=>ui.speech.emit('result',{results:[{transcript:'Late navigation result'}]}));assert.equal(ui.controller.getSnapshot().answer,'My edited answer');
 }finally{await ui.cleanup()}
});

for (const platform of ['ios', 'android']) test(`${platform}: catalogue overview typography is consistent between Grammar and Vocabulary`, async () => {
    const ui = await renderNative(platform);
    try {
        const snapshots = [];
        for (const tab of ['Grammar', 'Vocabulary']) {
            await ui.press(node => node.props.accessibilityLabel === tab);
            const overview = ui.nodes().find(node => node.props.testID === 'catalogue-overview');
            const label = ui.nodes().find(node => node.props.testID === 'catalogue-overview-label');
            const flatten = node => Object.assign({}, ...node.props.style.flat(Infinity));
            const valueStyle = flatten(overview), labelStyle = flatten(label);
            assert.equal(ui.text(label), tab === 'Grammar' ? 'Your level:' : 'Your vocabulary:');
            assert.equal(valueStyle.fontSize, 14);
            assert.equal(labelStyle.fontSize, 14);
            assert.equal(labelStyle.lineHeight, valueStyle.lineHeight);
            assert.equal(valueStyle.color, '#767676');
            assert.equal(labelStyle.color, '#767676');
            assert.equal(labelStyle.fontFamily, 'Inter_600SemiBold');
            assert.equal(valueStyle.fontFamily, 'Inter_400Regular');
            snapshots.push({valueStyle, labelStyle});
        }
        assert.deepEqual(snapshots[0], snapshots[1]);
    } finally {await ui.cleanup();}
});

for (const platform of ['ios', 'android']) test(`${platform}: resend email code keeps the address and verification stage`, async () => {
    const ui = await renderNative(platform);
    let form;
    try {
        for (const draft of [
            {stage: 'code', email: 'login@example.com'},
            {stage: 'current', email: 'old@example.com'},
            {stage: 'code', email: 'new@example.com', changeToken: 'change-test-token'},
        ]) {
            const sent = []; let reject = false, finish;
            const props = {state: {account: {email: draft.stage === 'current' || draft.changeToken ? 'old@example.com' : null}},
                draft: {...draft, code: '123456'}, controller: {}, onClose: () => assert.fail('Resending must not close the sheet'),
                api: {sendCode: body => {sent.push(body); return reject ? Promise.reject(new Error('Please try again later.')) : new Promise(resolve => {finish = resolve;});}}};
            await act(async () => {form = renderer.create(React.createElement(ui.EmailSheet, props));});
            const button = () => form.root.findAll(node => node.type === 'Pressable' && node.props.testID === 'resend-email-code')[0];
            let request;
            await act(async () => {request = button().props.onPress();});
            assert.equal(button().props.disabled, true);
            await act(async () => {await button().props.onPress();});
            assert.equal(sent.length, 1, 'Repeated taps do not send extra emails');
            await act(async () => {finish({}); await request;});
            assert.deepEqual(sent[0], {email: draft.email, ...(draft.changeToken && {changeToken: draft.changeToken})});
            const input = () => form.root.findAll(node => node.type === 'TextInput' && node.props.testID === 'email-code')[0];
            assert.equal(input().props.value, '');
            assert.equal(button().props.disabled, false);
            await act(async () => input().props.onChangeText('654321'));
            reject = true;
            await act(async () => {await button().props.onPress();});
            assert.equal(input().props.value, '654321', 'Failed resends preserve the typed code');
            assert.ok(form.root.findAll(node => node.type === 'Text' && ui.text(node) === 'Please try again later.').length);
            await act(async () => form.unmount()); form = null;
        }
    } finally {if (form) await act(async () => form.unmount()); await ui.cleanup();}
});
