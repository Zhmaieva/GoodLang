import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import renderer, {act} from 'react-test-renderer';
import {build} from 'esbuild';
import {mkdtemp, rm} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const root = fileURLToPath(new URL('../', import.meta.url));
const directory = await mkdtemp(path.join(root, 'node_modules/.cache/launch-splash-'));
const output = path.join(directory, 'launch.cjs');
await build({stdin: {resolveDir: root, loader: 'jsx', contents: `export {default} from './src/components/LaunchSplash'; export {animations} from 'react-native';`},
    outfile: output, bundle: true, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react','react/jsx-runtime'], loader: {'.png':'dataurl'},
    plugins: [{name:'native',setup(builder) {
        builder.onResolve({filter:/^react-native$/},()=>({path:'native',namespace:'mock'}));
        builder.onLoad({filter:/.*/,namespace:'mock'},()=>({loader:'js',contents:`
            export const View='View', Image='Image', ActivityIndicator='ActivityIndicator';
            export const StyleSheet={create:x=>x,absoluteFill:{position:'absolute'}};
            export const animations=[];
            export const Animated={Value:class{},View:'AnimatedView',timing:(_value,config)=>{
                let timer;return {start(callback){animations.push(config);timer=setTimeout(()=>callback({finished:true}),config.duration);},stop(){clearTimeout(timer);}};
            }};
        `}));
    }}]});
const {default:LaunchSplash, animations} = createRequire(output)(output);

async function mount(t, ready) {
    t.mock.timers.enable({apis:['Date','setTimeout'],now:1000});
    animations.length=0;
    let tree, covered=0;
    const props={ready,startedAt:Date.now(),onCovered:()=>covered++};
    await act(async()=>{tree=renderer.create(React.createElement(LaunchSplash,props));});
    t.after(async()=>{await act(async()=>tree.unmount());t.mock.timers.reset();});
    return {tree, props, covered:()=>covered,
        visible:()=>tree.root.findAll(node=>node.props.testID==='launch-splash').length>0,
        cover:async()=>{await act(async()=>tree.root.findByType('View').props.onLayout());assert.equal(covered,0);await act(async()=>tree.root.findByType('Image').props.onLoad());},
        tick:async ms=>{await act(async()=>t.mock.timers.tick(ms));},
        ready:async ready=>{await act(async()=>tree.update(React.createElement(LaunchSplash,{...props,ready})));}};
}

test('Fast launch shares one 700ms deadline, fades with the native driver and never replays',async t=>{
    const ui=await mount(t,true);
    await ui.cover();assert.equal(ui.covered(),1);
    await ui.tick(699);assert.equal(animations.length,0);assert.equal(ui.visible(),true);
    await ui.tick(1);assert.deepEqual(animations,[{toValue:0,duration:180,useNativeDriver:true}]);
    await ui.tick(179);assert.equal(ui.visible(),true);
    await ui.tick(1);assert.equal(ui.visible(),false);
    await ui.ready(false);await ui.ready(true);await ui.tick(2000);
    assert.equal(ui.visible(),false);assert.equal(animations.length,1);
});
test('Slow startup waits for readiness without adding a second minimum delay',async t=>{
    const ui=await mount(t,false);await ui.cover();await ui.tick(2000);
    assert.equal(ui.visible(),true);assert.equal(animations.length,0);
    assert.equal(ui.tree.root.findAllByType('ActivityIndicator').length,1);
    await ui.ready(true);await ui.tick(0);assert.equal(animations.length,1);
    await ui.tick(180);assert.equal(ui.visible(),false);
});
test('Native splash stays until the JS image and layout are ready; pending transitions cancel on unmount',async t=>{
    const ui=await mount(t,true);
    await act(async()=>ui.tree.root.findByType('Image').props.onLoad());
    await ui.tick(100);assert.equal(ui.covered(),0);assert.equal(animations.length,0);
    await act(async()=>ui.tree.root.findByType('View').props.onLayout());assert.equal(ui.covered(),1);
    await act(async()=>ui.tree.unmount());await ui.tick(2000);assert.equal(animations.length,0);
});
test.after(async()=>rm(directory,{recursive:true,force:true}));
