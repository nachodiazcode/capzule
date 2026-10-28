"use strict";
// Lector de SFZ (con las extensiones de ARIA que usan los kits gratuitos): #include, #define con reemplazo por el nombre
// más largo, encabezados <control>/<global>/<master>/<group>/<region> con herencia, y default_path.
// Devuelve regiones planas {sample, key, lovel, hivel, seq, seqLength, volume, group, offBy, origin}. Puro: lee archivos
// con la función que se le pase, así sirve en Node (al preparar el kit) y en las pruebas.
(function(root){
const join=(...parts)=>{const out=[];for(const part of parts.join('/').split('/')){if(!part||part==='.')continue;if(part==='..'&&out.length&&out.at(-1)!=='..')out.pop();else out.push(part)}return out.join('/')};
const dirname=p=>p.includes('/')?p.slice(0,p.lastIndexOf('/')):'';

// Expande #include y #define en orden (las variables se pueden redefinir a mitad de archivo, como $POS o $RR).
// Los #include se resuelven desde la carpeta del .sfz raíz. Cada línea recuerda de qué archivo incluido «de primer nivel» vino.
function preprocess(rootPath,readFile){
 const defines=new Map(),lines=[],base=dirname(rootPath);let names=[];
 const substitute=text=>{
  if(!text.includes('$'))return text;let out='';
  for(let i=0;i<text.length;i++){
   if(text[i]!=='$'){out+=text[i];continue}
   const rest=text.slice(i+1),name=names.find(n=>rest.startsWith(n));
   if(name){out+=defines.get(name);i+=name.length}else out+='$';
  }
  return out;
 };
 const walk=(path,origin,depth)=>{
  if(depth>20)throw Error('Demasiados #include anidados en '+path);
  const text=readFile(path).replace(/\/\*[\s\S]*?\*\//g,'');
  for(let raw of text.split(/\r?\n/)){
   const line=raw.replace(/\/\/.*$/,'').trim();if(!line)continue;
   const inc=line.match(/^#include\s+"([^"]+)"\s*(.*)$/);
   if(inc){walk(join(base,substitute(inc[1])),origin??inc[1],depth+1);if(inc[2])lines.push({text:substitute(inc[2]),origin});continue}
   // Una línea puede traer varios #define seguidos («#define $V31L 1   #define $V31H 43»).
   if(line.startsWith('#define')){
    for(const part of line.split(/(?=#define\s)/)){const def=part.trim().match(/^#define\s+\$(\S+)\s+(.*)$/);if(def)defines.set(def[1],substitute(def[2]).trim())}
    names=[...defines.keys()].sort((a,b)=>b.length-a.length);continue;
   }
   lines.push({text:substitute(line),origin});
  }
 };
 walk(rootPath,null,0);
 return lines;
}
// Opcodes de una línea: el valor llega hasta el siguiente «nombre=» (sample= puede tener espacios).
function opcodes(text){
 const out={},re=/([A-Za-z][A-Za-z0-9_]*)=/g,found=[];let m;
 while((m=re.exec(text)))found.push({name:m[1],at:m.index,start:re.lastIndex});
 found.forEach((f,i)=>{out[f.name]=text.slice(f.start,i+1<found.length?found[i+1].at:text.length).trim()});
 return out;
}
const NOTE={c:0,d:2,e:4,f:5,g:7,a:9,b:11};
function noteNumber(v){
 if(v==null)return null;if(/^-?\d+$/.test(v))return Number(v);
 const m=String(v).toLowerCase().match(/^([a-g])(#|b)?(-?\d)$/);if(!m)return null;
 return NOTE[m[1]]+(m[2]==='#'?1:m[2]==='b'?-1:0)+(Number(m[3])+1)*12;
}
function parse(rootPath,readFile){
 const levels={control:{},global:{},master:{},group:{}};let current=null;const regions=[];
 const finish=()=>{if(!current)return;regions.push(current);current=null};
 for(const {text,origin} of preprocess(rootPath,readFile)){
  let rest=text;
  while(rest){
   const header=rest.match(/^<(\w+)>\s*/);
   if(header){
    const h=header[1];rest=rest.slice(header[0].length);finish();
    if(h==='control'){levels.control={}}else if(h==='global'){levels.global={};levels.master={};levels.group={}}else if(h==='master'){levels.master={};levels.group={}}else if(h==='group'){levels.group={}}
    else if(h==='region'){current={__origin:origin,...levels.global,...levels.master,...levels.group}}
    levels.__open=h;continue;
   }
   const next=rest.search(/<\w+>/),chunk=next<0?rest:rest.slice(0,next);rest=next<0?'':rest.slice(next);
   const ops=opcodes(chunk),open=levels.__open;
   if(open==='region'&&current)Object.assign(current,ops);else if(open&&levels[open])Object.assign(levels[open],ops);
  }
 }
 finish();
 const defaultPath=levels.control.default_path||'';
 return regions.filter(r=>r.sample).map(r=>{
  const key=noteNumber(r.key),lo=noteNumber(r.lokey)??key,hi=noteNumber(r.hikey)??key;
  return {sample:join(dirname(rootPath),defaultPath,r.sample.replace(/\\/g,'/')),lokey:lo,hikey:hi,lovel:Number(r.lovel??1),hivel:Number(r.hivel??127),
   seq:Number(r.seq_position??1),seqLength:Number(r.seq_length??1),volume:Number(r.volume??0)+Number(r.master_volume??0)+Number(r.group_volume??0),
   veltrack:Number(r.amp_veltrack??100),group:r.group??null,offBy:r.off_by??null,label:r.master_label||r.group_label||'',origin:r.__origin||'',
   locc4:r.locc4!=null?Number(r.locc4):null,hicc4:r.hicc4!=null?Number(r.hicc4):null};
 });
}

// Mapa compacto para la Batería Capzule: por pieza y por micrófono, las capas de fuerza y tomas (round robin) de sus notas.
// El micrófono sale del archivo incluido de primer nivel (…/stereo/OH_Snare.txt → OH). Las rutas quedan relativas al kit.
function kitMap(regions,pieces,micOf=origin=>(origin.match(/(?:^|\/)([A-Z]{2})_[^/]*$/)||[])[1]||'DI'){
 const out={};
 for(const [piece,keys] of Object.entries(pieces)){
  out[piece]={};
  for(const r of regions){
   if(r.sample.includes('*')||!keys.some(k=>k>=r.lokey&&k<=r.hikey))continue;
   const mic=micOf(r.origin);(out[piece][mic]||=[]).push({lo:r.lovel,hi:r.hivel,seq:r.seq,of:r.seqLength,file:r.sample,db:r.volume,vt:r.veltrack});
  }
 }
 return out;
}
const api={preprocess,opcodes,noteNumber,parse,join,kitMap};
if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CapzuleSfz=api;
})(typeof self!=='undefined'?self:globalThis);
