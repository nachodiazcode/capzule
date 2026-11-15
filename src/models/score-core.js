"use strict";
// Partituras: MusicXML, Guitar Pro 7/8 (.gp, zip con score.gpif) y tablatura en texto → un mismo modelo.
// Modelo: {title, measures:[{start,length,beats,beatType,tempo}], tracks:[{name,tuning(grave→aguda, MIDI),events:[{beat,dur,notes:[{s,f,m,tie}]}]}]}
// Tiempos en negras desde el inicio. Cuerda s=1 es la más aguda (la línea de arriba en la tab).
(function(root){
const STANDARD={4:[28,33,38,43],5:[23,28,33,38,43],6:[40,45,50,55,59,64],7:[35,40,45,50,55,59,64],8:[30,35,40,45,50,55,59,64]};
const STEP={C:0,D:2,E:4,F:5,G:7,A:9,B:11};
const round=(v,step=1/96)=>Math.round(v/step)*step;

// XML mínimo: elementos, atributos y texto. Suficiente para MusicXML y GPIF.
function parseXml(text){
 const rootNode={name:'#root',attrs:{},children:[],text:''},stack=[rootNode];let i=0;
 const decode=s=>s.replace(/&(#x[0-9a-f]+|#\d+|lt|gt|amp|quot|apos);/gi,(_,e)=>e[0]==='#'?String.fromCodePoint(e[1].toLowerCase()==='x'?parseInt(e.slice(2),16):parseInt(e.slice(1),10)):{lt:'<',gt:'>',amp:'&',quot:'"',apos:"'"}[e.toLowerCase()]);
 while(i<text.length){
  const lt=text.indexOf('<',i);
  if(lt<0){stack.at(-1).text+=decode(text.slice(i));break}
  if(lt>i)stack.at(-1).text+=decode(text.slice(i,lt));
  if(text.startsWith('<!--',lt)){i=text.indexOf('-->',lt)+3;if(i<3)break;continue}
  if(text.startsWith('<![CDATA[',lt)){const end=text.indexOf(']]>',lt);stack.at(-1).text+=text.slice(lt+9,end);i=end+3;continue}
  if(text[lt+1]==='?'||text[lt+1]==='!'){i=text.indexOf('>',lt)+1;if(!i)break;continue}
  const gt=text.indexOf('>',lt);if(gt<0)break;
  const raw=text.slice(lt+1,gt);i=gt+1;
  if(raw[0]==='/'){if(stack.length>1)stack.pop();continue}
  const selfClosing=raw.endsWith('/'),body=selfClosing?raw.slice(0,-1):raw,name=body.match(/^[^\s/>]+/)[0],attrs={};
  for(const m of body.slice(name.length).matchAll(/([^\s=]+)\s*=\s*("([^"]*)"|'([^']*)')/g))attrs[m[1]]=decode(m[3]??m[4]);
  const node={name,attrs,children:[],text:''};stack.at(-1).children.push(node);if(!selfClosing)stack.push(node);
 }
 return rootNode;
}
const kids=(node,name)=>node?node.children.filter(c=>c.name===name):[];
const kid=(node,name)=>node?.children.find(c=>c.name===name);
const txt=(node,...path)=>{let n=node;for(const p of path)n=kid(n,p);return n?n.text.trim():''};
function deep(node,name,out=[]){for(const c of node.children){if(c.name===name)out.push(c);deep(c,name,out)}return out}

// ZIP (store y deflate). inflateRaw: async (Uint8Array) → Uint8Array.
async function readZip(bytes,inflateRaw){
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);let eocd=-1;
 for(let p=bytes.length-22;p>=Math.max(0,bytes.length-65557);p--)if(v.getUint32(p,true)===0x06054b50){eocd=p;break}
 if(eocd<0)throw Error('El archivo no es un ZIP válido');
 const count=v.getUint16(eocd+10,true),files=new Map();let p=v.getUint32(eocd+16,true);
 for(let k=0;k<count;k++){
  if(v.getUint32(p,true)!==0x02014b50)throw Error('Directorio ZIP dañado');
  const method=v.getUint16(p+10,true),size=v.getUint32(p+20,true),nameLen=v.getUint16(p+28,true),extra=v.getUint16(p+30,true),comment=v.getUint16(p+32,true),local=v.getUint32(p+42,true);
  const name=new TextDecoder().decode(bytes.subarray(p+46,p+46+nameLen));p+=46+nameLen+extra+comment;
  const start=local+30+v.getUint16(local+26,true)+v.getUint16(local+28,true),data=bytes.subarray(start,start+size);
  if(method===0)files.set(name,data);else if(method===8)files.set(name,await inflateRaw(data));
 }
 return files;
}

// Cuerda y traste cuando la partitura solo trae alturas: la posición más baja posible, sin repetir cuerda en un acorde.
function assignStrings(midis,tuning){
 const used=new Set(),n=tuning.length;
 return midis.slice().sort((a,b)=>b-a).map(m=>{
  let best=null;
  for(let i=n-1;i>=0;i--){const fret=m-tuning[i];if(fret<0||fret>24||used.has(i))continue;if(!best||fret<best.f)best={i,f:fret}}
  if(!best)return null;used.add(best.i);return {s:n-best.i,f:best.f,m};
 }).filter(Boolean);
}
function finish(score){
 score.tracks=score.tracks.filter(t=>t.events.length);
 for(const t of score.tracks){t.events.sort((a,b)=>a.beat-b.beat);t.events.forEach(e=>e.notes.sort((a,b)=>a.s-b.s))}
 if(!score.measures.length)score.measures=[{start:0,length:4,beats:4,beatType:4,tempo:120}];
 let tempo=score.measures[0].tempo||120;for(const m of score.measures){m.tempo=m.tempo||tempo;tempo=m.tempo}
 if(!score.tracks.length)throw Error('No encontré notas en el archivo');
 return score;
}
function groupNotes(list){
 const byBeat=new Map();
 for(const n of list){const key=round(n.beat).toFixed(4);let e=byBeat.get(key);if(!e){e={beat:round(n.beat),dur:n.dur,notes:[]};byBeat.set(key,e)}e.dur=Math.max(e.dur,n.dur);
  if(!e.notes.some(x=>x.m===n.m&&x.s===n.s))e.notes.push({s:n.s,f:n.f,m:n.m,...(n.tie?{tie:true}:{})})}
 return [...byBeat.values()];
}

function parseMusicXML(text){
 const doc=parseXml(text),score=kid(doc,'score-partwise');
 if(!score)throw Error(kid(doc,'score-timewise')?'MusicXML «timewise» no está soportado; exporta como «partwise».':'No es un archivo MusicXML');
 const names=new Map(deep(kid(score,'part-list')||{children:[]},'score-part').map(p=>[p.attrs.id,txt(p,'part-name')||p.attrs.id]));
 const result={title:txt(score,'work','work-title')||txt(score,'movement-title')||'Partitura',measures:[],tracks:[]};
 kids(score,'part').forEach((part,index)=>{
  let divisions=1,beats=4,beatType=4,tuning=null,start=0;const raw=[];
  for(const measure of kids(part,'measure')){
   let t=0,max=0,last=0,tempo=0;
   for(const el of measure.children){
    if(el.name==='attributes'){
     divisions=Number(txt(el,'divisions'))||divisions;const time=kid(el,'time');if(time){beats=Number(txt(time,'beats'))||beats;beatType=Number(txt(time,'beat-type'))||beatType}
     const sd=deep(el,'staff-details').find(d=>kids(d,'staff-tuning').length);
     if(sd){const lines=kids(sd,'staff-tuning').map(st=>({line:Number(st.attrs.line),m:(Number(txt(st,'tuning-octave'))+1)*12+STEP[txt(st,'tuning-step')]+(Number(txt(st,'tuning-alter'))||0)}));tuning=lines.sort((a,b)=>a.line-b.line).map(l=>l.m)}
    }else if(el.name==='backup')t-=Number(txt(el,'duration'))||0;
    else if(el.name==='forward'){t+=Number(txt(el,'duration'))||0;max=Math.max(max,t)}
    else if(el.name==='direction'||el.name==='sound'){const s=el.name==='sound'?el:deep(el,'sound')[0];if(s?.attrs.tempo)tempo=Number(s.attrs.tempo)}
    else if(el.name==='note'){
     if(kid(el,'grace'))continue;
     const dur=Number(txt(el,'duration'))||0,chord=!!kid(el,'chord'),onset=chord?last:t;
     if(!chord){last=t;t+=dur;max=Math.max(max,t)}
     const pitch=kid(el,'pitch');if(kid(el,'rest')||!pitch)continue;
     const m=(Number(txt(pitch,'octave'))+1)*12+STEP[txt(pitch,'step')]+(Number(txt(pitch,'alter'))||0);
     const tech=deep(el,'technical')[0],tie=kids(el,'tie').some(x=>x.attrs.type==='stop');
     raw.push({beat:start+onset/divisions,dur:dur/divisions,m,s:tech?Number(txt(tech,'string'))||0:0,f:tech?Number(txt(tech,'fret')):NaN,tie});
    }
   }
   const length=max>0?max/divisions:beats*4/beatType;
   if(index===0)result.measures.push({start,length,beats,beatType,tempo});
   start+=length;
  }
  tuning=tuning||STANDARD[6];
  // Sin cuerda/traste (solo pentagrama): se calcula una digitación.
  // Pentagrama + tab en la misma parte: la tab ya trae la digitación, el pentagrama solo duplicaría las notas.
  const hasTab=raw.some(n=>n.s>0&&Number.isFinite(n.f));
  const notes=[],pending=new Map();
  for(const n of hasTab?raw.filter(n=>n.s>0&&Number.isFinite(n.f)):raw){if(n.s>0&&Number.isFinite(n.f))notes.push(n);else{const k=round(n.beat).toFixed(4);if(!pending.has(k))pending.set(k,[]);pending.get(k).push(n)}}
  for(const group of pending.values())for(const a of assignStrings(group.map(n=>n.m),tuning)){const src=group.find(n=>n.m===a.m);notes.push({...src,s:a.s,f:a.f})}
  result.tracks.push({name:names.get(part.attrs.id)||`Pista ${index+1}`,tuning,events:groupNotes(notes)});
 });
 return finish(result);
}

const NOTE_VALUE={Whole:4,Half:2,Quarter:1,Eighth:0.5,'16th':0.25,'32nd':0.125,'64th':0.0625,'128th':0.03125};
function parseGpif(text){
 const doc=parseXml(text),gp=kid(doc,'GPIF');if(!gp)throw Error('No encontré la partitura dentro del archivo Guitar Pro');
 const byId=(section,item)=>new Map(kids(kid(gp,section),item).map(n=>[n.attrs.id,n]));
 const tracks=kids(kid(gp,'Tracks'),'Track'),bars=byId('Bars','Bar'),voices=byId('Voices','Voice'),beats=byId('Beats','Beat'),notes=byId('Notes','Note'),rhythms=byId('Rhythms','Rhythm');
 const prop=(node,name)=>deep(node,'Property').find(p=>p.attrs.name===name);
 const tempos=new Map(deep(kid(gp,'MasterTrack')||{children:[]},'Automation').filter(a=>txt(a,'Type')==='Tempo').map(a=>[Number(txt(a,'Bar')),Number(txt(a,'Value').split(/\s+/)[0])]));
 const result={title:txt(gp,'Score','Title')||'Partitura',measures:[],tracks:tracks.map(t=>{const p=prop(t,'Tuning');return {name:txt(t,'Name')||'Guitarra',tuning:p?txt(p,'Pitches').split(/\s+/).map(Number):null,events:[]}})};
 const rhythmLength=ref=>{const r=rhythms.get(ref);if(!r)return 1;let d=NOTE_VALUE[txt(r,'NoteValue')]??1;const dots=Number(kid(r,'AugmentationDot')?.attrs.count)||0;if(dots===1)d*=1.5;else if(dots>=2)d*=1.75;const tup=kid(r,'PrimaryTuplet');if(tup)d*=Number(tup.attrs.den)/Number(tup.attrs.num);return d};
 let start=0;
 kids(kid(gp,'MasterBars'),'MasterBar').forEach((mb,barIndex)=>{
  const [beatsN,beatType]=(txt(mb,'Time')||'4/4').split('/').map(Number),length=beatsN*4/beatType;
  result.measures.push({start,length,beats:beatsN,beatType,tempo:tempos.get(barIndex)||0});
  txt(mb,'Bars').split(/\s+/).forEach((barId,ti)=>{
   const track=result.tracks[ti],bar=bars.get(barId);if(!track?.tuning||!bar)return;
   const n=track.tuning.length;
   for(const voiceId of txt(bar,'Voices').split(/\s+/)){
    const voice=voices.get(voiceId);if(!voice)continue;let t=0;
    for(const beatId of txt(voice,'Beats').split(/\s+/)){
     const beat=beats.get(beatId);if(!beat)continue;const dur=rhythmLength(kid(beat,'Rhythm')?.attrs.ref);
     if(!kid(beat,'GraceNotes')){
      const list=txt(beat,'Notes').split(/\s+/).filter(Boolean).map(id=>notes.get(id)).filter(Boolean).map(note=>{
       const string=Number(txt(prop(note,'String')||{children:[]},'String')),fret=Number(txt(prop(note,'Fret')||{children:[]},'Fret'));
       if(!Number.isFinite(string)||!Number.isFinite(fret)||string<0||string>=n)return null;
       return {beat:start+t,dur,s:n-string,f:fret,m:track.tuning[string]+fret,tie:kid(note,'Tie')?.attrs.destination==='true'};
      }).filter(Boolean);
      if(list.length)track.events.push(...groupNotes(list));
      t+=dur;
     }
    }
   }
  });
  start+=length;
 });
 result.tracks=result.tracks.filter(t=>t.tuning);
 for(const t of result.tracks)t.events=groupNotes(t.events.flatMap(e=>e.notes.map(n=>({...n,beat:e.beat,dur:e.dur}))));
 return finish(result);
}

// Tab en texto: no trae ritmo, así que cada compás (entre |) dura 4 negras y la posición de cada columna marca el tiempo.
const TAB_LINE=/^\s*([A-Ga-g][#b]?)?\s*[|:]?\s*(?=[^\n]*-)([-0-9|hpbrx\/\\~^().<>sSvt*=:]{4,})\s*$/;
function pitchClass(label){const base=STEP[label[0].toUpperCase()];return (base+(label[1]==='#'?1:label[1]==='b'?-1:0)+12)%12}
function parseAsciiTab(text){
 const lines=text.replace(/\r/g,'').split('\n'),blocks=[];let block=[];
 for(const line of lines){const m=line.match(TAB_LINE);if(m)block.push({label:m[1]||'',body:line.slice(line.indexOf(m[2]))});else if(block.length){blocks.push(block);block=[]}}
 if(block.length)blocks.push(block);
 const usable=blocks.filter(b=>b.length>=4&&b.length<=8);
 if(!usable.length)throw Error('No encontré líneas de tablatura (por ejemplo e|---10---8---|)');
 const count=usable[0].length,tuning=STANDARD[count].slice();
 // Afinaciones alternativas por las letras (p. ej. D en drop D): la nota más cercana a la estándar.
 usable[0].forEach((row,i)=>{if(!row.label)return;const idx=count-1-i,std=tuning[idx],pc=pitchClass(row.label);let best=null;for(let m=std-6;m<=std+6;m++)if(m%12===pc&&(best===null||Math.abs(m-std)<Math.abs(best-std)))best=m;tuning[idx]=best??std});
 const notes=[];let barStart=0;
 for(const rows of usable.filter(b=>b.length===count)){
  const width=Math.max(...rows.map(r=>r.body.length)),bodies=rows.map(r=>r.body.padEnd(width,'-'));
  let bars=[];for(let c=0;c<width;c++)if(bodies.some(b=>b[c]==='|'))bars.push(c);
  if(!bars.length||bars[0]>1)bars.unshift(-1);if(bars.at(-1)<width-2)bars.push(width);
  if(bars.length===2&&width>24){bars=[];for(let c=-1;c<width;c+=16)bars.push(c);bars.push(width)}
  for(let k=0;k+1<bars.length;k++){
   const from=bars[k]+1,to=bars[k+1];if(to-from<2)continue;
   rows.forEach((_,ri)=>{const b=bodies[ri];for(let c=from;c<to;c++){if(!/\d/.test(b[c])||/\d/.test(b[c-1]||''))continue;let e=c;while(/\d/.test(b[e+1]||'')&&e+1<to)e++;const f=Number(b.slice(c,e+1));const s=ri+1;notes.push({beat:barStart+round((c-from)/(to-from)*4,0.25),s,f,m:tuning[count-s]+f,dur:0.25})}});
   barStart+=4;
  }
 }
 const events=groupNotes(notes).sort((a,b)=>a.beat-b.beat);
 events.forEach((e,i)=>{e.dur=Math.max(0.25,Math.min(2,(events[i+1]?.beat??e.beat+1)-e.beat))});
 const measures=[];for(let s=0;s<Math.max(4,barStart);s+=4)measures.push({start:s,length:4,beats:4,beatType:4,tempo:0});
 return finish({title:'Tablatura pegada',measures,tracks:[{name:'Guitarra',tuning,events}]});
}

// MIDI estándar (.mid / .midi, MThd) → pistas de tablatura (6 cuerdas guitarra o 4 cuerdas bajo).
function parseMidi(bytes,fallbackTitle='Partitura MIDI'){
 if(bytes.length<18||bytes[0]!==0x4d||bytes[1]!==0x54||bytes[2]!==0x68||bytes[3]!==0x64)throw Error('No es un archivo MIDI estándar');
 const dv=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 const hdrLen=dv.getUint32(4,false),format=dv.getUint16(8,false),nTracks=dv.getUint16(10,false),rawDiv=dv.getInt16(12,false),tpq=rawDiv>0?rawDiv:480;
 let pos=8+hdrLen,bpm=0,beatsN=4,beatType=4;const dec=new TextDecoder('utf-8'),rawTracks=[];
 for(let t=0;t<nTracks&&pos+8<=bytes.length;t++){
  while(pos+8<=bytes.length&&!(bytes[pos]===0x4d&&bytes[pos+1]===0x54&&bytes[pos+2]===0x72&&bytes[pos+3]===0x6b))pos+=8+dv.getUint32(pos+4,false);
  if(pos+8>bytes.length)break;
  const end=Math.min(bytes.length,pos+8+dv.getUint32(pos+4,false));let p=pos+8;pos=end;
  const rv=()=>{let v=0;for(let k=0;k<4&&p<end;k++){const b=bytes[p++];v=(v<<7)|(b&0x7f);if(!(b&0x80))break}return v};
  let tick=0,run=0,name='',prog=-1;const open=new Map(),notes=[];
  const close=(ch,m,at)=>{const k=(ch<<8)|m,st=open.get(k);if(!st?.length)return;const s=st.shift();notes.push({ch,m,beat:s/tpq,dur:Math.max(0.125,(at-s)/tpq)})};
  while(p<end){
   tick+=rv();if(p>=end)break;let st=bytes[p];if(st<0x80){if(!run){p++;continue}st=run}else{p++;if(st<0xf0)run=st}
   if(st===0xff){const mt=bytes[p++],ln=rv(),sl=bytes.subarray(p,Math.min(end,p+ln));p=Math.min(end,p+ln);if(mt===0x03&&!name)name=dec.decode(sl).replace(/\0+/g,'').trim();else if(mt===0x51&&sl.length===3&&!bpm){const mp=(sl[0]<<16)|(sl[1]<<8)|sl[2];if(mp>0)bpm=Math.round(60000000/mp)}else if(mt===0x58&&sl.length>=2){beatsN=sl[0]||4;beatType=2**(sl[1]||2)||4}else if(mt===0x2f)break;continue}
   if(st===0xf0||st===0xf7){p=Math.min(end,p+rv());continue}if(st>=0xf1)continue;
   const kind=st&0xf0,ch=st&0x0f,d1=p<end?bytes[p++]:0,d2=(kind===0xc0||kind===0xd0)?0:(p<end?bytes[p++]:0);
   if(kind===0x90&&d2>0){const k=(ch<<8)|d1;if(!open.has(k))open.set(k,[]);open.get(k).push(tick)}
   else if(kind===0x80||(kind===0x90&&d2===0))close(ch,d1,tick);
   else if(kind===0xc0&&prog<0)prog=d1;
  }
  for(const [k,st] of open)while(st.length)close((k>>8)&0x0f,k&0xff,tick+Math.round(tpq*0.5));
  rawTracks.push({name,prog,notes});
 }
 const srcTracks=format===0&&rawTracks.length===1?[...new Set(rawTracks[0].notes.map(n=>n.ch))].map(ch=>({name:ch===9?'Batería':`Canal ${ch+1}`,prog:rawTracks[0].prog,notes:rawTracks[0].notes.filter(n=>n.ch===ch)})):rawTracks;
 const melodic=srcTracks.filter(t=>t.notes.some(n=>n.ch!==9));
 const chosen=melodic.length?melodic:srcTracks.filter(t=>t.notes.length);
 let maxBeat=0;
 const outTracks=chosen.map((t,idx)=>{
  const list=t.notes.filter(n=>melodic.length?n.ch!==9:true);
  const minM=Math.min(...list.map(n=>n.m));
  const isBass=(t.prog>=32&&t.prog<=39)||/bajo|contrabajo|bass/i.test(t.name)||(minM<38&&minM>=24);
  const tuning=(isBass?STANDARD[4]:STANDARD[6]).slice();
  const lo=tuning[0],hi=tuning.at(-1)+24;
  const byBeat=new Map();
  for(const n of list){
   let m=n.m;while(m<lo)m+=12;while(m>hi)m-=12;
   maxBeat=Math.max(maxBeat,n.beat+n.dur);
   const k=round(n.beat).toFixed(4);if(!byBeat.has(k))byBeat.set(k,[]);byBeat.get(k).push({...n,m});
  }
  const assigned=[];
  for(const grp of byBeat.values())for(const a of assignStrings(grp.map(x=>x.m),tuning)){const src=grp.find(x=>x.m===a.m);assigned.push({beat:src.beat,dur:src.dur,s:a.s,f:a.f,m:a.m})}
  return {name:t.name||(isBass?'Bajo':`Guitarra ${idx+1}`),tuning,events:groupNotes(assigned)};
 });
 const barLen=beatsN*4/beatType,measures=[];
 for(let s=0;s<Math.max(barLen,Math.ceil(maxBeat/barLen)*barLen);s+=barLen)measures.push({start:s,length:barLen,beats:beatsN,beatType,tempo:s===0?(bpm||120):0});
 const title=(rawTracks[0]?.name?rawTracks[0].name.replace(/\s*\(Conductor\)\s*$/i,'').trim():'')||fallbackTitle.replace(/\.[^.]+$/,'');
 return finish({title,measures,tracks:outTracks});
}

async function parseFile(name,bytes,inflateRaw){
 const lower=name.toLowerCase(),isZip=bytes[0]===0x50&&bytes[1]===0x4b;
 if(bytes[0]===0x4d&&bytes[1]===0x54&&bytes[2]===0x68&&bytes[3]===0x64)return parseMidi(bytes,name);
 if(isZip){
  const files=await readZip(bytes,inflateRaw),decode=b=>new TextDecoder().decode(b);
  const gpif=[...files.keys()].find(k=>k.toLowerCase().endsWith('score.gpif'));if(gpif)return parseGpif(decode(files.get(gpif)));
  const container=files.get('META-INF/container.xml');let main=container&&deep(parseXml(decode(container)),'rootfile')[0]?.attrs['full-path'];
  main=main||[...files.keys()].find(k=>/\.(xml|musicxml)$/i.test(k)&&!k.startsWith('META-INF'));
  if(main&&files.has(main))return parseMusicXML(decode(files.get(main)));
  throw Error('El ZIP no contiene una partitura reconocible');
 }
 if(/\.(gp[345x]?)$/.test(lower)&&!lower.endsWith('.gp'))throw Error('Guitar Pro 3–6 (.gp3, .gp4, .gp5, .gpx) no está soportado. Exporta como .gp (Guitar Pro 7/8) o MusicXML.');
 const text=new TextDecoder().decode(bytes);
 if(/<score-(partwise|timewise)/.test(text))return parseMusicXML(text);
 if(/<GPIF/.test(text))return parseGpif(text);
 return parseAsciiTab(text);
}

// Tiempo real según el tempo de cada compás (negras por minuto) y la velocidad de práctica.
function timeline(score){
 const ms=score.measures,secStart=[];let acc=0;
 for(const m of ms){secStart.push(acc);acc+=m.length*60/m.tempo}
 const idx=beat=>{let lo=0,hi=ms.length-1;while(lo<hi){const mid=(lo+hi+1)>>1;if(ms[mid].start<=beat)lo=mid;else hi=mid-1}return lo};
 return {
  end:ms.at(-1).start+ms.at(-1).length,
  measureAt:idx,
  sec:beat=>{const i=idx(beat);return secStart[i]+(beat-ms[i].start)*60/ms[i].tempo},
  beat:sec=>{let i=0;while(i+1<ms.length&&secStart[i+1]<=sec)i++;return ms[i].start+(sec-secStart[i])*ms[i].tempo/60},
 };
}

const api={parseXml,readZip,parseMusicXML,parseGpif,parseAsciiTab,parseMidi,parseFile,assignStrings,timeline,STANDARD};
if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CapzuleScore=api;
})(typeof self!=='undefined'?self:globalThis);
