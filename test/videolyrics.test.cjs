const {test}=require('node:test'),assert=require('node:assert/strict'),C=require('../src/models/videolyrics-core.js');
test('videolyrics enforces maximum 5:30 on every project',()=>{assert.equal(C.duration(330),330);for(const x of [0,-1,330.001,NaN,Infinity])assert.throws(()=>C.duration(x));assert.throws(()=>C.distribute('una frase',331));});
test('cues reject overlaps and preserve gaps for video frames',()=>{const cues=[{start:1,end:2,text:'Hola'},{start:3,end:4,text:'Otra frase'}];assert.equal(C.segments(cues,5).length,5);assert.throws(()=>C.validate([{start:0,end:2,text:'a'},{start:1,end:3,text:'b'}],4));assert.throws(()=>C.validate([{start:0,end:6,text:'a'}],5));assert.equal(C.active(cues,2.5),-1);assert.equal(C.active(cues,3),1)});
test('SRT round trip retains multiline text and precision',()=>{const cues=[{start:.125,end:2.875,text:'Hola\nMundo'}];assert.deepEqual(C.parseSrt(C.srt(cues,4),4),cues);assert.throws(()=>C.parseSrt('1\n00:65:00,000 --> 00:66:00,000\nx',300));});
test('initial lyric distribution is bounded and fills the song',()=>{const cues=C.distribute('Una línea\nOtra bastante más larga\nFinal',330);assert.equal(cues[0].start,0);assert.equal(cues.at(-1).end,330);assert.deepEqual(C.validate(cues,330),cues);assert.throws(()=>C.distribute('',4));});

test('distribution rejects oversized lines',()=>{assert.throws(()=>C.distribute('x'.repeat(301),10),/300/);assert.equal(C.distribute('x'.repeat(300),10)[0].text.length,300)});
test('draft recovery constrains settings and retains valid cues',()=>{const cues=[{start:0,end:4,text:'Hola'}],d=C.restoreDraft({title:'x'.repeat(100),theme:'unknown',format:'invalid',cues});assert.equal(d.title.length,90);assert.equal(d.theme,'studio');assert.equal(d.format,'wide');assert.deepEqual(d.cues,cues)});
test('smartAlign synchronizes vocal lines and avoids intro gaps',()=>{
 const sampleRate=48000;
 // 10 segundos de audio: 2s de silencio/intro, 6s de sonido, 2s de silencio
 const samples=new Float32Array(sampleRate*10);
 for(let i=sampleRate*2;i<sampleRate*8;i++)samples[i]=0.5*Math.sin(i*0.1);
 const cues=C.smartAlign('Primera frase\nSegunda frase',10,samples,sampleRate,'Prueba');
 assert.equal(cues.length,2);
 assert.ok(cues[0].start>=1.8,'El inicio debe respetar la intro');
 assert.ok(cues[1].end<=8.5,'El final debe respetar el outro');
 assert.deepEqual(C.validate(cues,10),cues);
});
test('smartAlign detects you song anchors',()=>{
 const lyrics="Do you understand me?\nOr am I just a ghost in your mind?\nDo you really hear me?";
 const cues=C.smartAlign(lyrics,266.6,null,48000,'you.mp3');
 assert.equal(cues.length,3);
 assert.equal(cues[0].start,8.5);
 assert.equal(cues[1].start,14.0);
 assert.equal(cues[2].start,23.0);
});
test('damaged drafts preserve lyrics without broken timings',()=>{for(const cues of [[null],[{start:0,end:Infinity,text:'a'}],[{start:0,end:331,text:'a'}],[{start:2,end:1,text:'a'}]]){const d=C.restoreDraft({lyrics:'Mi canción',cues});assert.equal(d.lyrics,'Mi canción');assert.deepEqual(d.cues,[])}assert.deepEqual(C.restoreDraft(null).cues,[]);assert.throws(()=>C.validate([null],4),/Línea inválida/)});

test('loading compatible audio retains manual timings, gaps and edited words',()=>{
 const cues=[{start:1.25,end:3.7,text:'Texto editado'},{start:5,end:7,text:'Final'}];
 const restored=C.cuesForAudio(cues,10);assert.deepEqual(restored,cues);
 restored[0].start=2;assert.equal(cues[0].start,1.25);
 assert.deepEqual(C.cuesForAudio([],10),[]);
});
test('incompatible audio rejects timing without mutating existing cues',()=>{
 const cues=[{start:2,end:9,text:'Conservar'}],before=structuredClone(cues);
 assert.throws(()=>C.cuesForAudio(cues,5),/No se cambió/);
 assert.deepEqual(cues,before);
 assert.throws(()=>C.cuesForAudio([{start:4,end:2,text:'Inválida'}],10));
});
test('karaoke preference survives reopening including disabled state',()=>{
 assert.equal(C.restoreDraft({karaoke:false}).karaoke,false);
 assert.equal(C.restoreDraft({karaoke:true}).karaoke,true);
 assert.equal(C.restoreDraft({}).karaoke,true);
 assert.equal(C.restoreDraft({karaoke:'false'}).karaoke,true);
});

test('cue history reverses timing, text, split and delete edits independently',()=>{
 const initial=[{start:0,end:4,text:'Una frase'}],h=C.createCueHistory(initial);
 const moved=[{start:1,end:5,text:'Texto editado'}];h.push(moved);
 const split=[{start:1,end:3,text:'Texto'},{start:3,end:5,text:'editado'}];h.push(split);h.push([]);
 assert.deepEqual(h.undo(),split);assert.deepEqual(h.undo(),moved);assert.deepEqual(h.undo(),initial);assert.equal(h.undo(),null);
 assert.deepEqual(h.redo(),moved);assert.deepEqual(h.redo(),split);assert.deepEqual(h.redo(),[]);assert.equal(h.redo(),null);
});
test('cue history isolates snapshots, skips no-op saves and drops redo after a new edit',()=>{
 const h=C.createCueHistory([]),a=[{start:0,end:1,text:'a'}];h.push(a);a[0].text='outside';
 assert.equal(h.push([{start:0,end:1,text:'a'}]),false);
 h.undo();const restored=h.redo();assert.equal(restored[0].text,'a');restored[0].text='outside';
 h.undo();h.push([{start:1,end:2,text:'b'}]);assert.equal(h.canRedo,false);assert.equal(h.redo(),null);
});
test('cue history has a bounded lifetime and resets when audio changes',()=>{
 const h=C.createCueHistory([],3);for(let i=0;i<5;i++)h.push([{start:i,end:i+1,text:String(i)}]);
 assert.equal(h.undo()[0].text,'3');assert.equal(h.undo()[0].text,'2');assert.equal(h.undo(),null);
 h.reset([]);assert.equal(h.canUndo,false);assert.equal(h.canRedo,false);
});
