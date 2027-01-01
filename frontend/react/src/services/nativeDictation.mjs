export function nativeRecognitionFactory(native) {
    let closing = Promise.resolve();
    return events => {
        if (!native) throw {code:'unsupported'};
        let listeners = [], started = false, ended = false, disposed = false;
        const listen = (name, callback) => listeners.push(native.addListener(name, callback));
        const detach = () => {listeners.forEach(listener=>listener.remove());listeners=[];};
        return {
            async start() {
                await closing;
                if (disposed || !events.active()) return;
                const permission = await native.requestPermissionsAsync();
                if (disposed || !events.active()) return;
                if (!permission.granted) throw {code:'not-allowed'};
                if (native.isRecognitionAvailable && !native.isRecognitionAvailable()) throw {code:'unsupported'};
                listen('start',events.start);
                listen('result',event=>events.result(event.results?.[0]?.transcript || ''));
                listen('error',event=>events.error(event.error));
                listen('end',()=>{ended=true;events.end();});
                started=true;
                native.start({lang:'en-US',interimResults:true,continuous:false,addsPunctuation:false,recordingOptions:{persist:false}});
            },
            stop(){if(started && !disposed)native.stop();},
            abort(){
                if(disposed)return;
                disposed=true;detach();
                if(started && !ended)closing=new Promise(resolve=>{
                    let listener, timer;
                    const done=()=>{clearTimeout(timer);listener?.remove();resolve();};
                    listener=native.addListener('end',done);timer=setTimeout(done,1000);
                    try{native.abort();}catch{done();}
                });
            },
        };
    };
}
