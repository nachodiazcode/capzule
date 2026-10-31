const {test}=require('node:test');const assert=require('node:assert/strict');const zlib=require('node:zlib');
const score=require('../src/models/score-core.js');
const inflate=async data=>new Uint8Array(zlib.inflateRawSync(data));
// ZIP mínimo (deflate) para probar el lector sin archivos externos.
function zip(files){
 const parts=[],central=[];let offset=0;
 for(const [name,text] of Object.entries(files)){
  const nameBytes=Buffer.from(name),data=zlib.deflateRawSync(Buffer.from(text)),local=Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50,0);local.writeUInt16LE(8,8);local.writeUInt32LE(data.length,18);local.writeUInt32LE(Buffer.byteLength(text),22);local.writeUInt16LE(nameBytes.length,26);
  const head=Buffer.alloc(46);head.writeUInt32LE(0x02014b50,0);head.writeUInt16LE(8,10);head.writeUInt32LE(data.length,20);head.writeUInt32LE(Buffer.byteLength(text),24);head.writeUInt16LE(nameBytes.length,28);head.writeUInt32LE(offset,42);
  parts.push(local,nameBytes,data);central.push(head,nameBytes);offset+=30+nameBytes.length+data.length;
 }
 const dir=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(Object.keys(files).length,8);end.writeUInt16LE(Object.keys(files).length,10);end.writeUInt32LE(dir.length,12);end.writeUInt32LE(offset,16);
 return new Uint8Array(Buffer.concat([...parts,dir,end]));
}
const tuningXml='<staff-details><staff-lines>6</staff-lines>'+[['E',2],['A',2],['D',3],['G',3],['B',3],['E',4]].map(([s,o],i)=>`<staff-tuning line="${i+1}"><tuning-step>${s}</tuning-step><tuning-octave>${o}</tuning-octave></staff-tuning>`).join('')+'</staff-details>';
const note=(step,oct,dur,{string,fret,chord,staff}={})=>`<note>${chord?'<chord/>':''}<pitch><step>${step}</step><octave>${oct}</octave></pitch><duration>${dur}</duration>${staff?`<staff>${staff}</staff>`:''}${string?`<notations><technical><string>${string}</string><fret>${fret}</fret></technical></notations>`:''}</note>`;

test('MusicXML tab keeps string, fret and timing; the standard staff copy is ignored',()=>{
 const xml=`<?xml version="1.0"?><!DOCTYPE score-partwise><score-partwise><work><work-title>Riff</work-title></work><part-list><score-part id="P1"><part-name>Guitarra</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>2</divisions><time><beats>4</beats><beat-type>4</beat-type></time>${tuningXml}</attributes><direction><sound tempo="140"/></direction>
 <note><rest/><duration>1</duration></note>${note('G',3,1,{string:5,fret:10})}${note('D',4,1,{string:4,fret:10})}${note('F',4,1,{string:3,fret:10,chord:true})}<backup><duration>3</duration></backup>${note('G',3,1,{staff:1})}<forward><duration>7</duration></forward></measure></part></score-partwise>`;
 const s=score.parseMusicXML(xml);
 assert.equal(s.title,'Riff');assert.equal(s.measures[0].tempo,140);assert.equal(s.measures[0].length,4);
 const ev=s.tracks[0].events;assert.equal(ev.length,2);
 assert.deepEqual([ev[0].beat,ev[0].notes[0].s,ev[0].notes[0].f,ev[0].notes[0].m],[0.5,5,10,55]);
 assert.equal(ev[1].beat,1);assert.deepEqual(ev[1].notes.map(n=>[n.s,n.f]),[[3,10],[4,10]]);
});
test('MusicXML without tab gets a playable fingering',()=>{
 const xml=`<score-partwise><part-list><score-part id="P1"/></part-list><part id="P1"><measure><attributes><divisions>1</divisions></attributes>${note('E',2,1)}${note('C',4,1)}${note('E',4,1,{chord:true})}${note('G',4,1,{chord:true})}<note><rest/><duration>1</duration></note></measure></part></score-partwise>`;
 const ev=score.parseMusicXML(xml).tracks[0].events;
 assert.deepEqual(ev[0].notes.map(n=>[n.s,n.f]),[[6,0]]);
 assert.equal(new Set(ev[1].notes.map(n=>n.s)).size,3);for(const n of ev[1].notes)assert.equal(score.STANDARD[6][6-n.s]+n.f,n.m);
});
const gpif=`<GPIF><Score><Title>Saga</Title></Score><MasterTrack><Automations><Automation><Type>Tempo</Type><Bar>0</Bar><Value>90 2</Value></Automation></Automations></MasterTrack>
<Tracks><Track id="0"><Name>Lead</Name><Staves><Staff><Properties><Property name="Tuning"><Pitches>40 45 50 55 59 64</Pitches></Property></Properties></Staff></Staves></Track></Tracks>
<MasterBars><MasterBar><Time>3/4</Time><Bars>0</Bars></MasterBar></MasterBars><Bars><Bar id="0"><Voices>0 -1 -1 -1</Voices></Bar></Bars><Voices><Voice id="0"><Beats>0 1 2</Beats></Voice></Voices>
<Beats><Beat id="0"><Rhythm ref="r0"/></Beat><Beat id="1"><Rhythm ref="r0"/><Notes>0 1</Notes></Beat><Beat id="2"><Rhythm ref="r1"/><Notes>2</Notes></Beat></Beats>
<Notes><Note id="0"><Properties><Property name="String"><String>1</String></Property><Property name="Fret"><Fret>10</Fret></Property></Properties></Note><Note id="1"><Properties><Property name="String"><String>2</String></Property><Property name="Fret"><Fret>12</Fret></Property></Properties></Note><Note id="2"><Tie origin="false" destination="true"/><Properties><Property name="String"><String>5</String></Property><Property name="Fret"><Fret>8</Fret></Property></Properties></Note></Notes>
<Rhythms><Rhythm id="r0"><NoteValue>Eighth</NoteValue></Rhythm><Rhythm id="r1"><NoteValue>Quarter</NoteValue><AugmentationDot count="1"/></Rhythm></Rhythms></GPIF>`;
test('Guitar Pro 7/8 inside a ZIP',async()=>{
 const s=await score.parseFile('saga.gp',zip({'VERSION':'7.0','Content/score.gpif':gpif}),inflate);
 assert.equal(s.title,'Saga');assert.equal(s.measures[0].tempo,90);assert.equal(s.measures[0].length,3);
 const ev=s.tracks[0].events;assert.equal(ev.length,2);
 assert.deepEqual([ev[0].beat,ev[0].dur],[0.5,0.5]);assert.deepEqual(ev[0].notes.map(n=>[n.s,n.f,n.m]),[[4,12,62],[5,10,55]]);
 assert.deepEqual([ev[1].beat,ev[1].dur,ev[1].notes[0].s,ev[1].notes[0].m,!!ev[1].notes[0].tie],[1,1.5,1,72,true]);
});
test('compressed MusicXML (.mxl) uses its container',async()=>{
 const xml=`<score-partwise><part-list><score-part id="P1"/></part-list><part id="P1"><measure><attributes><divisions>1</divisions></attributes>${note('A',2,4)}</measure></part></score-partwise>`;
 const s=await score.parseFile('x.mxl',zip({'META-INF/container.xml':'<container><rootfiles><rootfile full-path="song.xml"/></rootfiles></container>','song.xml':xml}),inflate);
 assert.deepEqual(s.tracks[0].events[0].notes[0],{s:5,f:0,m:45});
});
test('text tab: bars of 4 beats, columns as rhythm',()=>{
 const s=score.parseAsciiTab(`Riff del video
e|-----------------|----------------|
B|-----------------|----------------|
G|-------10-8------|-------10-8-----|
D|-----10-----8----|-----10-----8---|
A|---10----------10|---10-----------|
E|-----------------|----------------|`);
 assert.equal(s.measures.length,2);const ev=s.tracks[0].events;
 assert.deepEqual(ev[0].notes[0],{s:5,f:10,m:55});assert.equal(ev[0].beat,0.75);
 assert.equal(ev.filter(e=>e.beat<4).length,6);assert.ok(ev.every(e=>Number.isInteger(e.beat*4)));
 assert.deepEqual(ev.find(e=>e.beat>=4).notes[0],{s:5,f:10,m:55});
});
test('text tab honours drop D labels',()=>{
 const s=score.parseAsciiTab('e|-------|\nB|-------|\nG|-------|\nD|-------|\nA|-------|\nD|-0-----|');
 assert.equal(s.tracks[0].tuning[0],38);assert.equal(s.tracks[0].events[0].notes[0].m,38);
});
test('timeline follows tempo changes',()=>{
 const t=score.timeline({measures:[{start:0,length:4,tempo:120},{start:4,length:4,tempo:60}]});
 assert.equal(t.sec(4),2);assert.equal(t.sec(6),4);assert.equal(t.beat(5),7);assert.equal(t.end,8);assert.equal(t.measureAt(5.5),1);
});
test('old Guitar Pro formats explain what to export',async()=>{await assert.rejects(score.parseFile('song.gp5',new Uint8Array([1,2,3])),/Exporta como \.gp/)});
test('text without tab is rejected clearly',()=>assert.throws(()=>score.parseAsciiTab('hola mundo'),/No encontré líneas de tablatura/));
