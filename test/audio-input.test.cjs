const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const source=fs.readFileSync(require('node:path').join(__dirname,'../src/controllers/audio-input.js'),'utf8');
function setup({opened=false,fail=false,count=2}={}){
 const track={id:'guitar',name:'Guitarra',monitor:false,inputChannel:1,arm:false,mute:false};
 const calls={resume:0,open:0,route:0,stop:0};const node=()=>({connect(){},disconnect(){},gain:{value:1},port:{}});
 const e={ctx:{state:'suspended',async resume(){calls.resume++;this.state='running'},createMediaStreamSource:node,createChannelSplitter:node,createGain:node,createAnalyser:node,audioWorklet:{async addModule(){}}},input:opened?node():null,inputChannelCount:count};
 const stream={getTracks:()=>[{stop(){calls.stop++}}],getAudioTracks:()=>[{label:'USB',getSettings:()=>({channelCount:count})}]};
 const context={A:e,ensureLive:()=>e,project:{tracks:[track]},selectedTrack:()=>track,selectedInputChannel:t=>t.inputChannel,desktopAudio:{},navigator:{mediaDevices:{async getUserMedia(){calls.open++;if(fail)throw Error('USB desconectada');return stream}}},AudioWorkletNode:function(){return node()},routeInput(){calls.route++},status(message){calls.status=message},$:()=>({classList:{add(){},toggle(){}}}),takeRecorded(){},syncEngine(){calls.route++},commit(){},renderTracks(){},renderRack(){},syncTransportUi(){}};
 vm.runInNewContext(source+';globalThis.api={ensureInput,desktopToggleMonitor};',context);
 return {api:context.api,e,track,calls};
}
test('E resumes an already opened input and routes monitoring without arming',async()=>{
 const {api,e,track,calls}=setup({opened:true});await api.desktopToggleMonitor();assert.equal(e.ctx.state,'running');assert.equal(calls.resume,1);assert.equal(calls.open,0);assert.equal(track.monitor,true);assert.equal(track.arm,false);assert.ok(calls.route>0);
 await api.desktopToggleMonitor();assert.equal(track.monitor,false);assert.equal(calls.open,0);
});
test('first monitoring activation opens USB and resumes audio',async()=>{
 const {api,track,calls}=setup();await api.desktopToggleMonitor();assert.equal(track.monitor,true);assert.equal(calls.open,1);assert.equal(calls.resume,1);
});
test('unavailable channel and input errors do not leave E enabled',async()=>{
 const missing=setup({opened:true,count:1});await missing.api.desktopToggleMonitor();assert.equal(missing.track.monitor,false);assert.match(missing.calls.status,/Entrada 2/);
 const failed=setup({fail:true});await failed.api.desktopToggleMonitor();assert.equal(failed.track.monitor,false);assert.match(failed.calls.status,/USB desconectada/);
});
test('concurrent input requests share the same stream',async()=>{
 const {api,track,calls}=setup();const out=await Promise.all([api.ensureInput(track),api.ensureInput(track)]);assert.deepEqual(out,[true,true]);assert.equal(calls.open,1);
});
test('generated app wires both monitoring controls and removes old drum presets',()=>{
 const path=require('node:path'),app=fs.readFileSync(path.join(__dirname,'../ui/app.js'),'utf8'),html=fs.readFileSync(path.join(__dirname,'../ui/index.html'),'utf8');
 assert.match(app,/await desktopToggleMonitor\(track\);return;/);assert.match(app,/addEventListener\("click", \(\) => desktopToggleMonitor\(\)\)/);
 assert.match(app,/let project = newProjectData\(\);/);assert.match(app,/const clamp =/);assert.match(app,/const DRUM_PRESETS = \{\};/);assert.doesNotMatch(app,/structuredClone\(DRUM_PRESETS.reptilia\)/);
 const select=html.match(/<select[^>]*id="drumPatternSelect"[^>]*>([\s\S]*?)<\/select>/)[1];assert.doesNotMatch(select,/reptilia|joropo|huayno|funk|ballad/);
});
