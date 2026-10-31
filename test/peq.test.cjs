const {test}=require('node:test');const assert=require('node:assert/strict');
const peq=require('../src/models/peq-core.js');
test('each model keeps a band inside the limits of the hardware it imitates',()=>{
 const classic=peq.constrain({type:'bell',model:'classic',freq:1000,gain:30,q:5});
 assert.equal(classic.freq,700,'classic bells only have stepped frequencies');assert.equal(classic.gain,16);assert.equal(classic.q,0.7);
 assert.equal(peq.constrain({type:'notch',model:'classic',freq:500}).type,'bell','classic has no notch');
 const brit=peq.constrain({type:'bell',model:'brit',freq:20,gain:-40,q:9});assert.equal(brit.freq,30);assert.equal(brit.gain,-15);assert.equal(brit.q,2.5);
 assert.equal(peq.constrain({type:'bell',model:'master',freq:1000,gain:3.3}).gain,3.5,'mastering gain steps of 0.5 dB');
 assert.equal(peq.constrain({type:'lowcut',model:'clean',freq:80,gain:6}).gain,0,'cuts have no gain');
 assert.equal(peq.constrain({type:'lowcut',model:'clean',freq:80,slope:30}).slope,24);
});
test('british bells narrow as gain rises (proportional Q)',()=>{
 const flat=peq.constrain({type:'bell',model:'brit',freq:1000,gain:2,q:1}),big=peq.constrain({type:'bell',model:'brit',freq:1000,gain:12,q:1});
 assert.ok(peq.effectiveQ(big)>peq.effectiveQ(flat));assert.equal(peq.effectiveQ(peq.constrain({type:'bell',model:'clean',freq:1000,gain:12,q:1})),1);
});
test('cut slopes become Butterworth biquad stages',()=>{
 assert.deepEqual(peq.cutStages(12).map(q=>+q.toFixed(4)),[0.7071]);
 assert.deepEqual(peq.cutStages(24).map(q=>+q.toFixed(4)),[0.5412,1.3066]);
 assert.equal(peq.cutStages(96).length,8);
});
test('frequencies show their musical note',()=>{
 assert.equal(peq.noteName(440),'A4');assert.equal(peq.noteName(261.63),'C4');assert.equal(peq.noteName(59.2),'A#1');assert.equal(peq.fmtFreq(3789.3),'3.79 kHz');assert.equal(peq.fmtFreq(59.2),'59.2 Hz');
});
test('normalize caps bands, keeps ids and only rebuilds on structural changes',()=>{
 const n=peq.normalize({bands:Array.from({length:30},(_,i)=>({type:'bell',freq:100*(i+1),gain:1}))});assert.equal(n.bands.length,peq.MAX_BANDS);assert.ok(n.bands.every(b=>b.id));
 const a=peq.normalize({bands:[peq.makeBand('x',1000,3)]}),b=structuredClone(a);b.bands[0].gain=-6;b.bands[0].freq=2000;
 assert.equal(peq.structure(a),peq.structure(b));b.bands[0].type='notch';assert.notEqual(peq.structure(a),peq.structure(b));
 assert.equal(peq.structure({...a,on:false}),'off');
});
test('presets load inside their models; the kick follows the live-mix recipe',()=>{
 for(const p of peq.PRESETS){const bands=peq.presetBands(p.id);assert.ok(bands.length>=3,p.id);for(const b of bands)assert.deepEqual(peq.constrain(b),b)}
 const kick=peq.presetBands('bombo');assert.equal(kick[0].type,'lowcut');assert.ok(kick.some(b=>b.freq>=180&&b.freq<=200&&b.gain<0));assert.ok(kick.some(b=>b.freq===800&&b.gain>0));
});
