const {test}=require('node:test');const assert=require('node:assert/strict');
const rig=require('../src/models/rig-core.js');
test('every preset survives normalize unchanged and uses the chain of its instrument',()=>{
 for(const p of rig.PRESETS){
  const r=rig.preset(p.id),inst=rig.INSTRUMENTS[r.instrument];assert.equal(r.instrument,p.instrument||'guitar',p.id);assert.deepEqual(rig.normalize(r),{...r,preset:r.preset});
  if(inst.amp){assert.ok(rig.gearFor(rig.AMPS,r.instrument).includes(r.amp.kind)&&rig.gearFor(rig.CABS,r.instrument).includes(r.cab.kind),p.id)}else{assert.equal(r.amp,null,p.id);assert.equal(r.cab,null,p.id)}
  for(const b of r.stomps.filter(Boolean))assert.ok(inst.stomps.includes(b.kind),`${p.id}: ${b.kind}`);
  for(const b of r.racks.filter(Boolean))assert.ok(inst.racks.includes(b.kind),`${p.id}: ${b.kind}`);
 }
});
test('each instrument has its own section, presets and an EQ',()=>{
 for(const [key,inst] of Object.entries(rig.INSTRUMENTS)){
  assert.ok(rig.PRESETS.filter(p=>(p.instrument||'guitar')===key).length>=3,key);assert.ok(inst.stomps.includes('eq4'),key+' sin EQ');
  const empty=rig.emptyRig(key);assert.equal(empty.instrument,key);assert.equal(!!empty.amp,inst.amp);
 }
 assert.deepEqual(rig.gearFor(rig.AMPS,'bass').sort(),['fuzzbass','modernbass','tube300','vintagebass']);
 assert.ok(!rig.gearFor(rig.AMPS,'guitar').includes('tube300'));assert.ok(rig.gearFor(rig.CABS,'bass').includes('ir'));
});
test('normalize keeps gear inside its instrument',()=>{
 const voice=rig.normalize({instrument:'voice',stomps:[{kind:'od'},{kind:'tubecomp',p:{peak:20}}],amp:{kind:'brit100'},cab:{kind:'v412'},racks:[{kind:'room'}]});
 assert.equal(voice.stomps[0],null,'no distortion pedal in the voice section');assert.equal(voice.stomps[1].p.peak,10);assert.equal(voice.amp,null);assert.equal(voice.cab,null);assert.equal(voice.racks[0].kind,'room');
 const bass=rig.normalize({instrument:'bass',amp:{kind:'brit100'},cab:{kind:'v412'}});assert.equal(bass.amp.kind,'tube300');assert.equal(bass.cab.kind,'b810');
 assert.equal(rig.normalize({instrument:'kazoo'}).instrument,'guitar');
});
test('compressor makeup estimate matches the Web Audio rule',()=>{
 assert.equal(rig.compMakeupDb(0,4),0);assert.ok(Math.abs(rig.compMakeupDb(-20,4)-9)<1e-9);
});
test('presets keep the values from their tone recipes',()=>{
 const balada=rig.preset('balada91');assert.equal(balada.amp.kind,'brit100');assert.equal(balada.amp.p.gain,7.8);assert.equal(balada.racks[0].p.decay,4300);assert.equal(balada.racks[0].p.mix,15);assert.equal(balada.stomps[0].p.threshold,-60.8);
 const thrash=rig.preset('thrash88');assert.equal(thrash.amp.p.gain,9.5);assert.equal(thrash.amp.p.middle,1);assert.ok(thrash.stomps[1].p.b800<0&&thrash.stomps[1].p.b100>0);
});
test('normalize drops unknown gear and clamps values',()=>{
 const r=rig.normalize({stomps:[{kind:'laser',p:{}},{kind:'od',p:{drive:99,tone:'x'}}],amp:{kind:'nope'},cab:{kind:'v412',p:{mic:-3}},racks:[{kind:'od'}]});
 assert.equal(r.stomps[0],null);assert.equal(r.stomps[1].p.drive,10);assert.equal(r.stomps[1].p.tone,5);assert.equal(r.amp.kind,'crunch');assert.equal(r.cab.p.mic,0);assert.equal(r.racks[0],null,'a pedal cannot sit in a rack slot');
});
test('structure changes only with models, power or IR',()=>{
 const a=rig.preset('crunch'),b=JSON.parse(JSON.stringify(a));b.amp.p.gain=9;assert.equal(rig.structure(a),rig.structure(b));
 b.amp.kind='modern';assert.notEqual(rig.structure(a),rig.structure(b));b.amp.kind='crunch';b.cab.on=false;assert.notEqual(rig.structure(a),rig.structure(b));
 assert.equal(rig.structure({...a,on:false}),'off');
});
test('saturation curves are bounded, monotonic and normalized',()=>{
 for(const hard of [0.6,1.4,3]){const c=rig.curve(hard,0.14);assert.ok(Math.abs(c.at(-1)-1)<1e-6);for(let i=1;i<c.length;i++)assert.ok(c[i]>=c[i-1]);assert.ok(c.every(v=>Math.abs(v)<=1.0001))}
});
test('knobs map to musical ranges',()=>{
 assert.equal(rig.knobDb(5),0);assert.equal(rig.knobDb(10),12);assert.equal(rig.knobDb(0,9),-9);
 const m=rig.AMPS.brit100;assert.equal(rig.ampGainDb(m,0),m.gain[0]);assert.equal(rig.ampGainDb(m,10),m.gain[1]);
 const cab=rig.CABS.v412;assert.equal(rig.micCutoff(cab,0),cab.lpCenter);assert.ok(Math.abs(rig.micCutoff(cab,1)-cab.lpEdge)<1e-6);assert.ok(rig.micCutoff(cab,0.5)<cab.lpCenter);
});
test('reverb impulse decays about 60 dB over its decay time',()=>{
 const [left]=rig.impulse(48000,1000),rms=(a,b)=>Math.sqrt(left.slice(a,b).reduce((s,v)=>s+v*v,0)/(b-a));
 const early=rms(2400,7200),late=rms(45600,48000);assert.ok(20*Math.log10(late/early)<-45,String(20*Math.log10(late/early)));
});
test('compressor curve: untouched below threshold, 1/ratio above, smooth knee',()=>{
 assert.equal(rig.compCurve(-30,-18,4,6),-30);assert.equal(rig.compCurve(-18,-18,4,6),-18);
 const a=rig.compCurve(-6,-18,4,6),b=rig.compCurve(0,-18,4,6);assert.ok(Math.abs((b-a)-6/4)<1e-9,'slope above the knee is 1/ratio');
 assert.ok(Math.abs(rig.compCurve(-12,-18,4,0)-(-16.5))<1e-9,'hard knee: 6 dB over threshold becomes 1.5 dB');
 let prev=-Infinity;for(let x=-60;x<=0;x+=0.25){const y=rig.compCurve(x,-24,6,12);assert.ok(y>=prev-1e-9&&y<=x+1e-9);prev=y}
 for(const st of rig.COMP_STYLES){const block=rig.makeBlock('stomp','studiocomp',st.p);for(const knob of rig.GEAR.studiocomp.knobs)assert.ok(block.p[knob.name]>=knob.min&&block.p[knob.name]<=knob.max,st.id+' '+knob.name)}
 for(const inst of Object.values(rig.INSTRUMENTS))assert.ok(inst.stomps.includes('studiocomp'));
});
test('FET compressor maps its knobs like the classic hardware',()=>{
 assert.equal(rig.fetOutputDb(5),0);assert.equal(rig.fetInputDb(0),0);assert.ok(Math.abs(rig.fetAttack(1)-0.0008)<1e-12&&Math.abs(rig.fetAttack(7)-0.00002)<1e-12);
 assert.ok(Math.abs(rig.fetRelease(1)-1.1)<1e-9&&Math.abs(rig.fetRelease(7)-0.05)<1e-9);assert.ok(rig.FET_RATIOS.at(-1).all);
 const b=rig.normalize({instrument:'bass',stomps:[{kind:'fet',p:{ratio:9,meter:-1}}]}).stomps[0];assert.equal(b.p.ratio,4);assert.equal(b.p.meter,0);
});
test('optical leveler maps its front panel and keeps its hidden switches in range',()=>{
 assert.equal(rig.optoGainDb(40),0);assert.equal(rig.optoPeakDb(0),0);assert.equal(rig.OPTO_FINISHES.length,3);
 const b=rig.normalize({instrument:'voice',stomps:[{kind:'opto',p:{mode:3,meter:7,finish:-2,peak:150}}]}).stomps[0];
 assert.equal(b.p.mode,1);assert.equal(b.p.meter,2);assert.equal(b.p.finish,0);assert.equal(b.p.peak,100);
 assert.equal(rig.preset('vozoptica').stomps[1].kind,'opto');
});

test('VOX models retain tremolo controls and presets survive save normalization',()=>{
 for(const kind of ['voxac30','voxtb']){const b=rig.makeBlock('amp',kind,{tremDepth:150,tremSpeed:99});const r=rig.normalize({...rig.emptyRig('guitar'),amp:b});assert.equal(r.amp.p.tremDepth,100);assert.equal(r.amp.p.tremSpeed,10);assert.ok(rig.knobsOf(r.amp).some(k=>k.label==='Tone Cut'))}
 for(const id of ['beatclean','beatjangle','beatcrunch']){const r=rig.preset(id);assert.equal(r.cab.kind,'vox212');assert.equal(rig.normalize(r).amp.kind,r.amp.kind)}
});
test('VOX Tone Cut decreases cutoff; Top Boost bass and treble interact',()=>{
 const base={bass:5,treble:5,presence:0},a=rig.voxTone(base),b=rig.voxTone({...base,presence:10});assert.equal(a.cutHz,14000);assert.ok(Math.abs(b.cutHz-1800)<1e-8);
 assert.ok(rig.voxTone({...base,treble:10}).bass<a.bass);assert.ok(rig.voxTone({...base,bass:10}).treble<a.treble);
});
