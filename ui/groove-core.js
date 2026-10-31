"use strict";
// Batería Capzule: piezas del kit, lectura de archivos MIDI (.mid), grooves propios y humanizado.
// Puro (sin Web Audio) para probarlo con node --test. Un groove es {id, name, style, beats, hits:[{beat, piece, vel}]}.
(function(root){
const PIECES=[
 {id:'kick',name:'Bombo'},{id:'snare',name:'Caja'},{id:'hhc',name:'Hi-hat cerrado'},{id:'hho',name:'Hi-hat abierto'},
 {id:'tom1',name:'Tom 1'},{id:'tom2',name:'Tom 2'},{id:'tom3',name:'Tom de piso'},{id:'crash',name:'Crash'},{id:'ride',name:'Ride'}
];
// Mapa General MIDI de batería (canal 10). Lo que no está aquí se ignora al importar y se cuenta como «sin asignar».
const GM={35:'kick',36:'kick',37:'snare',38:'snare',39:'snare',40:'snare',42:'hhc',44:'hhc',46:'hho',41:'tom3',43:'tom3',45:'tom2',47:'tom2',48:'tom1',50:'tom1',49:'crash',52:'crash',55:'crash',57:'crash',51:'ride',53:'ride',59:'ride'};

// Lector de MIDI estándar (formatos 0 y 1): notas con tick, nota, fuerza y duración; PPQ y el primer tempo.
function parseMidi(input){
 const bytes=input instanceof Uint8Array?input:new Uint8Array(input);let at=0;
 const str=n=>{let s='';for(let i=0;i<n;i++)s+=String.fromCharCode(bytes[at+i]);at+=n;return s};
 const u32=()=>{const v=(bytes[at]<<24|bytes[at+1]<<16|bytes[at+2]<<8|bytes[at+3])>>>0;at+=4;return v};
 const u16=()=>{const v=bytes[at]<<8|bytes[at+1];at+=2;return v};
 const vlq=()=>{let v=0,b;do{b=bytes[at++];v=(v<<7)|(b&0x7f)}while(b&0x80&&at<bytes.length);return v};
 if(str(4)!=='MThd')throw Error('No es un archivo MIDI');
 const headerLength=u32(),format=u16(),trackCount=u16(),division=u16();at=8+headerLength;
 if(division&0x8000)throw Error('MIDI con tiempo SMPTE no soportado');
 const notes=[];let tempo=500000,name='';
 for(let t=0;t<trackCount&&at<bytes.length;t++){
  if(str(4)!=='MTrk')break;const length=u32(),end=at+length;let tick=0,status=0;const open=new Map();
  while(at<end){
   tick+=vlq();let b=bytes[at];
   if(b===0xff){at++;const type=bytes[at++],len=vlq();if(type===0x51&&len===3&&tempo===500000)tempo=bytes[at]<<16|bytes[at+1]<<8|bytes[at+2];if(type===0x03&&!name){for(let i=0;i<len;i++)name+=String.fromCharCode(bytes[at+i])}at+=len;continue}
   if(b===0xf0||b===0xf7){at++;at+=vlq();continue}
   if(b&0x80){status=b;at++}
   const kind=status&0xf0,d1=bytes[at++],d2=(kind===0xc0||kind===0xd0)?0:bytes[at++];
   if(kind===0x90&&d2>0){open.set(d1,notes.length);notes.push({tick,note:d1,vel:d2,dur:0})}
   else if(kind===0x80||(kind===0x90&&d2===0)){const i=open.get(d1);if(i!==undefined){notes[i].dur=tick-notes[i].tick;open.delete(d1)}}
  }
  at=end;
 }
 notes.sort((a,b)=>a.tick-b.tick);
 return {format,ppq:division,tempo:60000000/tempo,name:name.trim(),notes};
}
// MIDI → groove: tiempos en negras, fuerza 0–1 y la duración redondeada a compases de 4/4.
function midiToGroove(midi,name){
 const hits=[];let unmapped=0;
 for(const n of midi.notes){const piece=GM[n.note];if(!piece){unmapped++;continue}hits.push({beat:n.tick/midi.ppq,piece,vel:Math.round(n.vel/127*100)/100})}
 const last=hits.length?hits.at(-1).beat:0,beats=Math.max(4,Math.ceil((last+0.01)/4)*4);
 return {id:`midi-${Date.now().toString(36)}`,name:name||midi.name||'Groove MIDI',style:'MIDI',bpm:Math.round(midi.tempo),beats,hits,unmapped};
}

// Grooves propios escritos por pieza: cada carácter es una subdivisión del compás. x = golpe fuerte, o = normal, g = fantasma.
function fromSteps(id,name,style,steps,parts){
 const hits=[];let beats=0;
 for(const [piece,pattern] of Object.entries(parts)){
  const bars=pattern.split('|');beats=Math.max(beats,bars.length*4);
  bars.forEach((bar,b)=>{[...bar].forEach((ch,i)=>{const vel={x:1,o:0.78,g:0.35}[ch];if(vel)hits.push({beat:b*4+i*4/steps,piece,vel})})});
 }
 hits.sort((a,b)=>a.beat-b.beat||a.piece.localeCompare(b.piece));
 return {id,name,style,beats,hits};
}
const GROOVES=[
 fromSteps('rock8','Rock en corcheas','Rock',16,{kick:'x.......x.x.....|x.......x.......',snare:'....x.......x...|....x.......x..g',hhc:'x.o.x.o.x.o.x.o.|x.o.x.o.x.o.x.o.',crash:'x...............|................'}),
 fromSteps('rock16','Rock en semicorcheas','Rock',16,{kick:'x.....x.x.......|x.....x.x..x....',snare:'....x.......x...|....x.......x...',hhc:'xooooooooooooooo|xooooooooooooooo'}),
 fromSteps('halftime','Half-time pesado','Rock',16,{kick:'x.......x..x....|x.....x.........',snare:'........x.......|........x.......',hhc:'x.o.x.o.x.o.x.o.|x.o.x.o.x.o.x.o.',crash:'x...............|................'}),
 fromSteps('balada','Balada 6/8 en ride','Balada',12,{kick:'x.....x.....|x.....x.x...',snare:'......x.....|......x.....',ride:'xoox.oxoox.o|xoox.oxoox.o'}),
 fromSteps('shuffle','Shuffle de blues','Blues',12,{kick:'x.....x.....|x.....x....o',snare:'...x.....x..|...x.....x..',hhc:'x.ox.ox.ox.o|x.ox.ox.ox.o'}),
 fromSteps('funk','Funk con fantasmas','Funk',16,{kick:'x..x..x...x..x..|x..x......x.....',snare:'..g.x..g.g..x.g.|..g.x..g.g..x..g',hhc:'xoxoxoxoxoxoxoxo|xoxoxoxoxoxoxoxo',hho:'................|..............x.'}),
 fromSteps('pop','Pop con 4 en el piso','Pop',16,{kick:'x...x...x...x...|x...x...x...x...',snare:'....x.......x...|....x.......x...',hhc:'..x...x...x...x.|..x...x...x...x.',hho:'................|..............x.'}),
 fromSteps('metal','Metal doble bombo','Metal',16,{kick:'xoxoxoxoxoxoxoxo|xoxoxoxoxoxoxoxo',snare:'....x.......x...|....x.......x...',ride:'x...x...x...x...|x...x...x...x...',crash:'x...............|x...............'}),
 fromSteps('punk','Punk rápido','Rock',8,{kick:'x...x...|x...x.x.',snare:'..x...x.|..x...x.',hhc:'xxxxxxxx|xxxxxxxx',crash:'x.......|........'}),
 fromSteps('fill','Fill de toms','Fills',16,{snare:'x.o.............',tom1:'....x.o.........',tom2:'........x.o.....',tom3:'............x.o.',kick:'x...............'})
];

// Humanizar: variación de fuerza (% de la fuerza) y de tiempo (± ms) con semilla fija para que se pueda repetir.
function humanize(hits,{velocity=0,timing=0,bpm=120,seed=1}={}){
 let s=seed>>>0||1;const rnd=()=>{s=(s*16807)%2147483647;return s/2147483647*2-1};
 const beatPerMs=bpm/60000;
 return hits.map(h=>({...h,beat:Math.max(0,h.beat+rnd()*timing*beatPerMs),vel:Math.max(0.05,Math.min(1,h.vel*(1+rnd()*velocity/100*0.4)))}));
}
// Repite el groove para llenar N compases y filtra las piezas apagadas.
function arrange(groove,bars,enabled){
 const total=bars*4,out=[];
 for(let start=0;start<total;start+=groove.beats)for(const h of groove.hits){const beat=start+h.beat;if(beat<total&&(!enabled||enabled[h.piece]!==false))out.push({...h,beat})}
 return out;
}

const api={PIECES,GM,parseMidi,midiToGroove,fromSteps,GROOVES,humanize,arrange};
if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CapzuleGroove=api;
})(typeof self!=='undefined'?self:globalThis);
