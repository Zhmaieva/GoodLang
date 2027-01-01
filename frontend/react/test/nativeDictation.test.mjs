import {test} from 'node:test';import assert from 'node:assert/strict';
import {nativeRecognitionFactory} from '../src/services/nativeDictation.mjs';
function native(permission=Promise.resolve({granted:true})){
 const listeners=new Map(),calls=[];return{calls,requestPermissionsAsync:()=>permission,isRecognitionAvailable:()=>true,
 addListener(name,fn){if(!listeners.has(name))listeners.set(name,new Set());listeners.get(name).add(fn);return{remove:()=>listeners.get(name).delete(fn)};},
 emit(name,event){for(const fn of [...(listeners.get(name)||[])])fn(event);},start(options){calls.push(options);},stop(){calls.push('stop');},abort(){calls.push('abort');this.emit('end');}};
}
const events=()=>({active:()=>true,start(){},result(){},error(){},end(){}});
test('native speech requests permission only on start and never persists audio',async()=>{
 const n=native(),adapter=nativeRecognitionFactory(n)(events());assert.deepEqual(n.calls,[]);await adapter.start();
 assert.equal(n.calls[0].lang,'en-US');assert.equal(n.calls[0].recordingOptions.persist,false);assert.equal(n.calls[0].continuous,false);adapter.abort();
});
test('denied or cancelled permission cannot start the microphone',async()=>{
 const denied=native(Promise.resolve({granted:false}));await assert.rejects(nativeRecognitionFactory(denied)(events()).start(),error=>error.code==='not-allowed');assert.deepEqual(denied.calls,[]);
 let grant;const n=native(new Promise(resolve=>grant=resolve));const adapter=nativeRecognitionFactory(n)(events());const pending=adapter.start();await Promise.resolve();adapter.abort();grant({granted:true});await pending;assert.deepEqual(n.calls,[]);
});
test('old native listeners detach and the module is optional in Expo Go',async()=>{
 assert.throws(()=>nativeRecognitionFactory(null)(events()),error=>error.code==='unsupported');
 const n=native();let results=0;const e=events();e.result=()=>results++;const adapter=nativeRecognitionFactory(n)(e);await adapter.start();n.emit('result',{results:[{transcript:'Hello'}]});adapter.abort();n.emit('result',{results:[{transcript:'late'}]});assert.equal(results,1);
});
