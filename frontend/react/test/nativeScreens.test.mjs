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
export const StyleSheet={create:x=>x,absoluteFill:{position:'absolute'}};
export const Platform={OS:'PLATFORM'};export const useWindowDimensions=()=>({width:390,height:844});
const subscribe=()=>({remove(){}});
const keyboardListeners=new Map();
export const Keyboard={dismiss(){},addListener(name,callback){keyboardListeners.set(name,callback);return {remove(){keyboardListeners.delete(name);}};},emit(name){keyboardListeners.get(name)?.();}},BackHandler={addEventListener:subscribe};
export const Linking={getInitialURL:async()=>null,addEventListener:subscribe,openURL:async()=>{}};
export const Alert={alert(){}};
export const AccessibilityInfo={isReduceMotionEnabled:async()=>true,addEventListener:subscribe};
export const Animated={Value:class {setValue(){}},View:'AnimatedView',loop:()=>({start(){},stop(){}}),sequence:()=>({}),timing:()=>({})};
export function FlatList({data,renderItem,ListHeaderComponent,ListFooterComponent,ListEmptyComponent,...props}){return React.createElement('FlatList',props,ListHeaderComponent,data.length?data.map((item,index)=>React.createElement(React.Fragment,{key:index},renderItem({item,index}))):ListEmptyComponent,ListFooterComponent);}
`;
async function renderNative(platform) {
    await mkdir(path.join(app, 'node_modules/.cache'), {recursive:true});
    const directory = await mkdtemp(path.join(app, 'node_modules/.cache/goodlang-native-'));
    const outfile = path.join(directory,'screens.cjs');
    await build({stdin:{contents:`export {default} from '${app}/src/GoodLangNative.jsx';export {Keyboard as keyboard} from 'react-native';`,resolveDir:app,loader:'jsx'},outfile,bundle:true,platform:'node',format:'cjs',jsx:'automatic',external:['react','react/jsx-runtime'],
        plugins:[{name:'native-hosts',setup(builder){
            builder.onResolve({filter:/^react-native$/},()=>({path:'native',namespace:'hosts'}));
            builder.onResolve({filter:/^react-native-safe-area-context$/},()=>({path:'safe',namespace:'hosts'}));
            builder.onResolve({filter:/^@expo\/vector-icons\/Ionicons$/},()=>({path:'icons',namespace:'hosts'}));
            builder.onResolve({filter:/(?:generated\/learning|services\/storage)\.mjs$/},args=>({path:path.resolve(path.dirname(args.importer),args.path),external:true}));
            builder.onLoad({filter:/.*/,namespace:'hosts'},({path:file})=>({contents:file==='native'?nativeMock.replace('PLATFORM',platform):file==='safe'
                ? `export const SafeAreaView='SafeAreaView'; export const useSafeAreaInsets=()=>({top:24,bottom:24,left:0,right:0});`
                : `export default 'Ionicons';`,loader:'js'}));
        }}]});
    const {default:Native,keyboard} = createRequire(outfile)(outfile);
    await storage.hydrate({read:async()=>JSON.stringify({localization:'uk-UA'}),write:async()=>{}});
    let generation=0, checks=0, finish;
    const api={token:async()=> 'test',account:async()=>({status:'free',email:null}),practice:async params=>{
        if(params.textToTranslate){checks++;return new Promise(resolve=>{finish=resolve;});}
        generation++;return {...createInitialTranslationTask({locale:'uk-UA',id:'prepared-'+generation}),exercise:{...params.practice,id:'prepared-'+generation,examples:['This is the next sentence.']}};
    }};
    const controller=createAppController({api,session:{get:async()=>({owner:'qa'})},persistence:{open:async()=>{}}});
    await controller.boot(); await new Promise(resolve=>setImmediate(resolve));
    let tree; await act(async()=>{tree=renderer.create(React.createElement(Native,{controller,api}));});
    const nodes = () => tree.root.findAll(node=>typeof node.type==='string');
    const text = node => typeof node==='string'?node:(node.children||[]).map(text).join('');
    const output = () => JSON.stringify(tree.toJSON());
    const press = async predicate => {const node=nodes().find(node=>node.type==='Pressable'&&predicate(node));assert.ok(node,'Native action exists');await act(async()=>{await node.props.onPress();});};
    return {tree,controller,api,keyboard,output,nodes,text,press,directory,counts:()=>({generation,checks}),finish:assessment=>finish({assessment}),cleanup:async()=>{await act(async()=>{tree.unmount();controller.dispose();});await rm(directory,{recursive:true,force:true});}};
}
for(const platform of ['ios','android'])test(`${platform}: native tabs preserve pending checks and feedback; rule and profile navigation work`,async()=>{
    const ui=await renderNative(platform);
    try{
        const input=ui.nodes().find(node=>node.type==='TextInput'&&node.props.testID==='translation-input');assert.ok(input);
        assert.equal(ui.nodes().find(node=>node.type==='KeyboardAvoidingView').props.behavior,platform==='ios'?'padding':'height');
        await act(async()=>{input.props.onChangeText('I went to the shop yesterday.');});
        await act(async()=>{input.props.onFocus();ui.keyboard.emit(platform==='ios'?'keyboardWillShow':'keyboardDidShow');});
        const avoiding=ui.nodes().find(node=>node.type==='KeyboardAvoidingView');
        assert.equal(avoiding.props.keyboardVerticalOffset,platform==='ios'?24:0);
        assert.equal(ui.nodes().filter(node=>node.props.accessibilityRole==='tab').length,0);
        const checkButton=ui.nodes().find(node=>node.props.testID==='check-answer');
        assert.ok(checkButton);let ancestor=checkButton.parent;
        while(ancestor){assert.notEqual(ancestor.type,'ScrollView','Check answer stays outside the scrolling prompt');ancestor=ancestor.parent;}
        await act(async()=>{ui.keyboard.emit(platform==='ios'?'keyboardWillHide':'keyboardDidHide');});
        assert.equal(ui.controller.getSnapshot().answer,'I went to the shop yesterday.');

        let pending;
        await act(async()=>{pending=ui.controller.check();await Promise.resolve();});
        assert.equal(ui.counts().checks,1);
        await ui.press(node=>node.props.accessibilityLabel==='Grammar');
        await ui.press(node=>node.props.accessibilityLabel==='Vocabulary');
        assert.match(ui.output(),/Your vocabulary starts here/);
        await ui.press(node=>node.props.accessibilityLabel==='Practice');
        assert.equal(ui.controller.getSnapshot().phase,'checking');assert.equal(ui.counts().generation,0);
        assert.match(ui.output(),/I went to the shop yesterday/);
        await act(async()=>{ui.finish({meaning:'correct',grammar:'correct',word:'untested',feedback:'PRAISE MUST BE HIDDEN',grammarChecks:[{rule:'PAST_SIMPLE',variantId:'irregular',outcome:'correct',fragment:'went'}]});await pending;});
        assert.match(ui.output(),/Translation accepted/);assert.doesNotMatch(ui.output(),/PRAISE MUST BE HIDDEN/);
        await ui.press(node=>node.props.accessibilityLabel==='Grammar');
        await ui.press(node=>node.props.accessibilityRole==='button'&&ui.text(node).includes('Be from (nationality)'));
        assert.match(ui.output(),/Full explanation/);
        await ui.press(node=>node.props.accessibilityRole==='button'&&ui.text(node)==='Full explanation');
        assert.match(ui.output(),/Be from/);assert.ok(ui.nodes().some(node=>node.type==='Pressable'&&node.props.accessibilityLabel==='Back to Grammar'));
        await ui.press(node=>node.props.accessibilityLabel==='Back to Grammar');
        await ui.press(node=>node.props.accessibilityLabel==='Practice');assert.match(ui.output(),/Translation accepted/);
        await ui.press(node=>node.props.accessibilityLabel==='Profile and settings');
        await ui.press(node=>node.props.accessibilityRole==='button'&&ui.text(node).includes('Account and subscription'));
        assert.match(ui.output(),/My profile/);
        await ui.press(node=>node.props.accessibilityRole==='button'&&ui.text(node).includes('Current plan'));
        assert.match(ui.output(),/Free plan/);assert.equal(ui.nodes().filter(node=>node.type==='Modal'&&node.props.visible).length,1);await ui.press(node=>node.props.accessibilityLabel==='Close dialog');
        await ui.press(node=>node.props.accessibilityRole==='button'&&ui.text(node).startsWith('Email'));
        assert.ok(ui.nodes().some(node=>node.type==='TextInput'&&node.props.testID==='email-address'));
        await ui.press(node=>node.props.accessibilityLabel==='Close dialog');
        await ui.press(node=>node.props.accessibilityLabel==='Practice');
        const prepared=ui.counts().generation;await ui.press(node=>node.props.testID==='continue');
        assert.equal(ui.counts().generation,prepared);assert.equal(ui.controller.getSnapshot().phase,'answer');
        assert.doesNotMatch(ui.output(),/WebView|iframe/);
    }finally{await ui.cleanup();}
});
