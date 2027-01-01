import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createAnswerDictation} from '../../resources/answerDictation.mjs';
function fixture(text='') {
    const sessions=[],states=[];
    const controller=createAnswerDictation({getText:()=>text,onText:value=>text=value,onState:value=>states.push(value),createRecognition:events=>{
        const session={events,aborts:0,stops:0};sessions.push(session);
        return{start(){events.start();},stop(){session.stops++;},abort(){session.aborts++;}};
    }});
    return{controller,sessions,states,text:()=>text};
}
test('dictation appends once, replaces interim results, and retains the editable transcript',()=>{
    const f=fixture('Yesterday');f.controller.start();const s=f.sessions[0];s.events.result('I went');s.events.result('I went home.');
    assert.equal(f.text(),'Yesterday I went home.');f.controller.stop();assert.equal(s.stops,1);s.events.result('I went home yesterday.');s.events.end();
    assert.equal(f.text(),'Yesterday I went home yesterday.');assert.equal(f.states.at(-1).phase,'idle');
});
test('cancelled and replaced sessions cannot overwrite a new answer',()=>{
    const f=fixture();f.controller.start();const old=f.sessions[0];old.events.result('First');f.controller.cancel();f.controller.start();
    old.events.result('Late answer');old.events.error('network');old.events.end();assert.equal(f.text(),'First');
    f.sessions[1].events.result('second');assert.equal(f.text(),'First second');f.controller.cancel();
});
test('permission errors retain typed text and starting twice never opens two microphones',()=>{
    const f=fixture('Typed');f.controller.start();f.controller.start();assert.equal(f.sessions.length,1);
    f.sessions[0].events.error('not-allowed');assert.equal(f.text(),'Typed');assert.match(f.states.at(-1).error,/Allow microphone/);
});
test('recognition respects the answer limit and ignores all subsequent callbacks',()=>{
    const f=fixture();f.controller.start();f.sessions[0].events.result('x'.repeat(250));assert.equal(f.text().length,199);
    assert.match(f.states.at(-1).error,/limit/);f.sessions[0].events.result('late');assert.equal(f.text().length,199);
});
test('stop while permission is pending invalidates the session',()=>{
    let events,aborts=0;const states=[];const controller=createAnswerDictation({getText:()=>'',onText:()=>assert.fail('stale result'),onState:s=>states.push(s),createRecognition:e=>{events=e;return{start(){},stop(){assert.fail('Not started yet');},abort(){aborts++;}};}});
    controller.start();controller.stop();assert.equal(events.active(),false);events.start();events.result('late');assert.equal(aborts,1);assert.equal(states.at(-1).phase,'idle');
});
