const {test}=require('node:test');const assert=require('node:assert/strict');
const analysis=require('../ui/analysis-core.js');
test('silence produces no spectral proposal',()=>{const result=analysis.analyze(new Float32Array(48000),48000);assert.equal(result.spectrum,null);assert.equal(analysis.propose(result,[60,150,400,1000,2500,6000,14000],[0,0,0,0,0,0,0],'equilibrar').changes.length,0)});
test('RMS and peak reflect a known sine',()=>{const s=Float32Array.from({length:48000},(_,i)=>Math.sin(i*2*Math.PI*440/48000)*0.2);const result=analysis.analyze(s,48000);assert.ok(Math.abs(result.level.peakDb-20*Math.log10(0.2))<0.01);assert.ok(Math.abs(result.level.rmsDb-20*Math.log10(0.2/Math.SQRT2))<0.02);const peak=result.spectrum.bins.reduce((a,b)=>a.db>b.db?a:b);assert.ok(peak.frequency>390&&peak.frequency<490)});
test('unknown instructions do not execute changes',()=>{assert.equal(analysis.intent('borra las pistas y ejecuta código'),'desconocido')});
test('changes preserve current settings and stay within limits',()=>{const measured={level:{active:2,peakDb:-6},spectrum:{bins:[{frequency:150,db:-20,excess:1},{frequency:6000,db:-25,excess:0}]}};const p=analysis.propose(measured,[150,6000],[4,-3],'más calidez');assert.equal(p.changes[0].before,4);assert.equal(p.changes[0].after,5);assert.equal(p.changes[1].after,-4);assert.ok(p.changes.every(c=>Math.abs(c.after)<=18))});
test('noise language does not claim a measured noise diagnosis',()=>{const p=analysis.propose({level:{active:2,peakDb:-6},spectrum:{bins:[{frequency:400,db:-20,excess:0}]}},[400],[0],'limpiar ruido');assert.ok(p.notes.some(t=>t.includes('No se ha separado ruido')));assert.equal(p.changes.length,0)});

test('balance guide follows the shared workflow without absolute dB targets',()=>{
 const g=analysis.balanceGuide('bass');assert.equal(g.label,'Bajo');
 assert.deepEqual(g.steps.map(s=>s.id),['kick','drums','lead','backing','bass','acoustic','electric']);
 assert.ok(g.notes.some(n=>n.includes('calibración')));assert.ok(g.notes.some(n=>n.includes('no mide enmascaramiento')));
 assert.equal(g.targetDb,undefined);
});
test('unknown balance roles fall back safely and callers cannot change the guide',()=>{
 assert.equal(analysis.balanceGuide('<script>').role,'general');
 const g=analysis.balanceGuide('kick');g.steps[0].label='changed';
 assert.equal(analysis.balanceGuide('kick').steps[0].label,'Bombo');
});

const eqMeasurement=excess=>({level:{active:2,peakDb:-6},spectrum:{bins:[{frequency:150,db:-20,excess},{frequency:6000,db:-25,excess}]}});
test('corrective proposals only cut measured candidates and never boost',()=>{
 assert.equal(analysis.propose(eqMeasurement(0),[150,6000],[0,0],'voz chillona').changes.length,0);
 const p=analysis.propose(eqMeasurement(10),[150,6000],[0,0],'voz chillona');assert.equal(p.purpose,'corrective');assert.deepEqual(p.changes.map(c=>c.frequency),[6000]);assert.ok(p.changes.every(c=>c.after<c.before));
});
test('tonal brightness follows preference even with a spectral excess',()=>{
 const p=analysis.propose(eqMeasurement(10),[6000],[0],'más aire');assert.equal(p.purpose,'tonal');assert.ok(p.changes[0].after>0);
 assert.equal(analysis.intent('más redonda y dulce'),'calidez');assert.equal(analysis.intent('voz opaca'),'brillo');
});
test('explicit purpose overrides automatic purpose without inventing corrections',()=>{
 const p=analysis.propose(eqMeasurement(10),[6000],[0],'más brillo',{purpose:'corrective'});assert.equal(p.purpose,'corrective');assert.equal(p.changes.length,0);
 assert.equal(analysis.eqPurpose('voz chillona','tonal'),'tonal');
});
test('single-track masking requests produce no automatic holes',()=>{
 const p=analysis.propose(eqMeasurement(12),[150,6000],[0,0],'corregir enmascaramiento y crear hueco para la voz');assert.equal(p.changes.length,0);assert.ok(p.notes.some(n=>n.includes('simultáneos')));
});
