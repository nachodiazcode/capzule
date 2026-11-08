const {test}=require('node:test');const assert=require('node:assert/strict');
const groove=require('../src/models/groove-core.js');
// MIDI mínimo: formato 0, 480 PPQ, tempo 100 BPM, bombo en 0, caja en 1 negra, nota 99 (sin asignar).
function smallMidi(){
 const vlq=n=>{const out=[n&0x7f];while(n>>=7)out.unshift((n&0x7f)|0x80);return out};
 const ev=[...vlq(0),0xff,0x51,3,0x09,0x27,0xc0,...vlq(0),0x99,36,120,...vlq(240),0x89,36,0,...vlq(240),0x99,38,96,...vlq(0),0x99,99,80,...vlq(240),0x89,38,0,...vlq(0),0x89,99,0,...vlq(0),0xff,0x2f,0];
 const head=[0x4d,0x54,0x68,0x64,0,0,0,6,0,0,0,1,0x01,0xe0],len=ev.length;
 return new Uint8Array([...head,0x4d,0x54,0x72,0x6b,len>>>24,(len>>16)&255,(len>>8)&255,len&255,...ev]);
}
test('reads a standard MIDI drum file and maps General MIDI notes to kit pieces',()=>{
 const midi=groove.parseMidi(smallMidi());assert.equal(midi.ppq,480);assert.equal(Math.round(midi.tempo),100);assert.equal(midi.notes.length,3);
 const g=groove.midiToGroove(midi,'Prueba');assert.deepEqual(g.hits.map(h=>[h.beat,h.piece]),[[0,'kick'],[1,'snare']]);assert.equal(g.unmapped,1);assert.equal(g.beats,4);
 assert.ok(Math.abs(g.hits[0].vel-120/127)<0.01);
 assert.throws(()=>groove.parseMidi(new Uint8Array([1,2,3,4,0,0,0,6])),/MIDI/);
});
test('demo grooves are cleared ready for new user rhythms, and fromSteps builds valid grooves',()=>{
 assert.equal(groove.GROOVES.length, 0, 'Demo grooves should be cleared');
 const sample=groove.fromSteps('rock8','Rock','Rock',16,{kick:'x.......x.x.....|x.......x.......',snare:'....x.......x...|....x.......x..g',hhc:'x.o.x.o.x.o.x.o.|x.o.x.o.x.o.x.o.'});
 const ids=new Set(groove.PIECES.map(p=>p.id));
 assert.ok(sample.hits.length);
 for(const h of sample.hits){assert.ok(ids.has(h.piece));assert.ok(h.beat>=0&&h.beat<sample.beats);assert.ok(h.vel>0&&h.vel<=1)}
 assert.deepEqual(sample.hits.filter(h=>h.piece==='snare'&&h.vel>0.5).map(h=>h.beat).slice(0,2),[1,3]);
});
test('humanize is repeatable, bounded and arrange repeats and filters pieces',()=>{
 const g=groove.fromSteps('sample','Sample','Rock',16,{kick:'x.......x.......|x.......x.......',snare:'....x.......x...|....x.......x...'});
 const a=groove.humanize(g.hits,{velocity:50,timing:10,bpm:120,seed:7}),b=groove.humanize(g.hits,{velocity:50,timing:10,bpm:120,seed:7});
 assert.deepEqual(a,b);for(let i=0;i<a.length;i++){assert.ok(Math.abs(a[i].beat-g.hits[i].beat)<=10*120/60000+1e-9);assert.ok(a[i].vel<=1&&a[i].vel>=0.05)}
 assert.deepEqual(groove.humanize(g.hits,{}),g.hits.map(h=>({...h})));
 const four=groove.arrange(g,4,{crash:false});assert.equal(four.filter(h=>h.piece==='snare').length,g.hits.filter(h=>h.piece==='snare').length*2);assert.ok(!four.some(h=>h.piece==='crash'));assert.ok(four.every(h=>h.beat<16));
});
test('keyboard drum map contains all requested keys (h, k, o, i, l, u, y, t, e) and maps to valid pieces',()=>{
 const pieceIds=new Set(groove.PIECES.map(p=>p.id));
 const expectedKeys=['h','k','o','i','l','u','y','t','e'];
 for(const key of expectedKeys){
  assert.ok(groove.KEY_MAP[key],`Key '${key}' should be mapped`);
  assert.ok(pieceIds.has(groove.KEY_MAP[key]),`Key '${key}' mapped to invalid piece '${groove.KEY_MAP[key]}'`);
 }
 assert.equal(groove.KEY_MAP.k,'kick');
 assert.equal(groove.KEY_MAP.h,'hhc');
 assert.equal(groove.KEY_MAP.o,'hho');
 assert.equal(groove.KEY_MAP.l,'snare');
 assert.equal(groove.KEY_MAP.i,'ride');
 assert.equal(groove.KEY_MAP.u,'tom1');
 assert.equal(groove.KEY_MAP.y,'crash');
 assert.equal(groove.KEY_MAP.t,'tom2');
 assert.equal(groove.KEY_MAP.e,'snare');
 assert.equal(groove.KEY_MAP.c,'clap');
 assert.equal(groove.KEY_MAP.v,'cowbell');
 assert.equal(groove.KEY_MAP.g,'tamb');
});
