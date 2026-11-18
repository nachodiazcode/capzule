'use strict';
// Archivo → Abrir recientes. Guarda las rutas de los audios, MIDI y videos que se abren desde el disco
// (en recent-files.json, dentro del perfil de la app) y sirve de vuelta solo esos archivos a la ventana.
const fs=require('node:fs'),path=require('node:path'),{Readable}=require('node:stream');
const LIMIT=10;
const KINDS=/\.(wav|aiff?|mp3|m4a|flac|ogg|opus|aac|caf|webm|mp4|m4v|mov|mkv|mid|midi)$/i;
const TYPES={wav:'audio/wav',aif:'audio/aiff',aiff:'audio/aiff',mp3:'audio/mpeg',m4a:'audio/mp4',flac:'audio/flac',ogg:'audio/ogg',opus:'audio/ogg',aac:'audio/aac',caf:'audio/x-caf',webm:'video/webm',mp4:'video/mp4',m4v:'video/mp4',mov:'video/quicktime',mkv:'video/x-matroska',mid:'audio/midi',midi:'audio/midi'};

const accepts=file=>typeof file==='string'&&path.isAbsolute(file)&&KINDS.test(file);
const typeOf=file=>TYPES[path.extname(file).slice(1).toLowerCase()]||'';

// Lista guardada en disco → solo entradas válidas, sin repetidos y como mucho LIMIT.
function clean(list){
 const seen=new Set(),out=[];
 for(const entry of Array.isArray(list)?list:[]){
  const file=entry?.path;
  if(!accepts(file)||seen.has(file))continue;
  seen.add(file);out.push({path:file,at:Number(entry.at)||0});
  if(out.length>=LIMIT)break;
 }
 return out;
}

// Los recién abiertos van arriba, en el mismo orden en que se importaron.
function addEntries(list,files,now){
 const fresh=[...new Set(files.filter(accepts))];
 if(!fresh.length)return clean(list);
 return clean([...fresh.map(file=>({path:file,at:now})),...clean(list).filter(entry=>!fresh.includes(entry.path))]);
}

// Nombre del archivo; si dos se llaman igual, se agrega la carpeta que los distingue.
function labels(list){
 const count=new Map();
 for(const entry of list){const name=path.basename(entry.path);count.set(name,(count.get(name)||0)+1)}
 return list.map(entry=>{
  const name=path.basename(entry.path);
  return count.get(name)>1?`${name} — ${path.basename(path.dirname(entry.path))||path.dirname(entry.path)}`:name;
 });
}

function register({ipcMain,app,getWindow,onChange}){
 const store=()=>path.join(app.getPath('userData'),'recent-files.json');
 let list=null;
 const current=()=>{
  if(!list){try{list=clean(JSON.parse(fs.readFileSync(store(),'utf8')))}catch{list=[]}}
  return list;
 };
 const isFile=file=>{try{return fs.statSync(file).isFile()}catch{return false}};
 const update=next=>{
  list=next;
  try{fs.mkdirSync(path.dirname(store()),{recursive:true});fs.writeFileSync(store(),JSON.stringify(list,null,1))}
  catch(error){console.error('Abrir recientes: no se pudo guardar la lista',error)}
  onChange?.();
 };
 const authorized=event=>{const win=getWindow();if(!win||event.sender!==win.webContents||!event.senderFrame?.url.startsWith('capzule://studio/'))throw Error('Origen no autorizado')};

 ipcMain.handle('capzule-recent-add',(event,files)=>{
  authorized(event);
  const ok=(Array.isArray(files)?files:[]).map(String).filter(file=>accepts(file)&&isFile(file));
  if(ok.length)update(addEntries(current(),ok,Date.now()));
  return current().length;
 });

 // capzule://studio/recent-file?path=… : solo entrega archivos que están en la lista.
 function serve(url){
  const file=url.searchParams.get('path')||'';
  if(!current().some(entry=>entry.path===file))return new Response('Not found',{status:404});
  let info=null;try{info=fs.statSync(file)}catch{}
  if(!info?.isFile()){update(current().filter(entry=>entry.path!==file));return new Response('Not found',{status:404})}
  return new Response(Readable.toWeb(fs.createReadStream(file)),{headers:{'Content-Type':typeOf(file)||'application/octet-stream','Content-Length':String(info.size),'X-Last-Modified':String(Math.round(info.mtimeMs))}});
 }

 function menu(open){
  const shown=current().filter(entry=>isFile(entry.path));
  const clear={label:'Borrar menú',enabled:current().length>0,click:()=>update([])};
  if(!shown.length)return [{label:'Sin archivos recientes',enabled:false},{type:'separator'},clear];
  const names=labels(shown);
  return [...shown.map((entry,i)=>({label:names[i],toolTip:entry.path,click:()=>open(entry.path)})),{type:'separator'},clear];
 }

 return {serve,menu,list:current};
}

module.exports=register;
Object.assign(module.exports,{LIMIT,accepts,typeOf,clean,addEntries,labels});
