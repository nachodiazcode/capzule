'use strict';
const { app, BrowserWindow, protocol, session, Menu, dialog, systemPreferences, screen, shell, ipcMain, desktopCapturer } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const ROOT = path.join(__dirname, '..', '..', 'ui');
const ORIGIN = 'capzule://studio';
const supersonicCheck = process.argv.includes('--supersonic-check');
const smoke = process.argv.includes('--desktop-check') || supersonicCheck;
app.setName('Capsule');
app.setPath('userData',smoke?(process.env.CAPZULE_DESKTOP_CHECK_DATA||path.join(app.getPath('temp'),'capzule-desktop-check')):path.join(app.getPath('appData'),'Capzule Desktop'));
protocol.registerSchemesAsPrivileged([{scheme:'capzule', privileges:{standard:true,secure:true,supportFetchAPI:true,stream:true}}]);
let win, quitting=false, pendingSave=null;
require('./videolyrics-main.cjs')({ipcMain,dialog,getWindow:()=>win});
require('./artisan-main.cjs')({ipcMain,getWindow:()=>win,app});
require('./stems-main.cjs')({ipcMain,getWindow:()=>win,app,dialog});
let rebuildMenu=()=>{};
const recent=require('./recent-main.cjs')({ipcMain,app,getWindow:()=>win,onChange:()=>rebuildMenu()});
const coverCore=require('../models/cover-core.js');
async function findFfmpeg(){
 for(const dir of ['/opt/homebrew/bin','/usr/local/bin','/usr/bin']){try{const bin=path.join(dir,'ffmpeg');await fs.access(bin);return bin}catch{}}
 throw Error('Para procesar este video hace falta FFmpeg (brew install ffmpeg)');
}
function runFfmpeg(ffmpeg,args){
 const {spawn}=require('node:child_process');
 return new Promise((resolve,reject)=>{
  const child=spawn(ffmpeg,args);let text='';
  child.stderr.on('data',d=>{if(text.length<16384)text+=d});
  child.on('error',reject);
  child.on('close',code=>resolve(code===0?'':text||`FFmpeg salió con ${code}`));
 });
}
// Audio de un video o de un archivo de audio Apple (.m4a ALAC/Notas de Voz, .aiff, .caf…) que Chromium no decodifique directo.
ipcMain.handle('capzule-media-audio',async(_event,filePath)=>{
 const source=String(filePath||'');
 if(!path.isAbsolute(source)||!/\.(mp4|m4v|mov|webm|mkv|m4a|aac|caf|aiff?|flac|mp3|wav|ogg|opus)$/i.test(source))throw Error('Ese archivo no es audio ni video compatible');
 await fs.access(source);
 const out=path.join(app.getPath('temp'),`capzule-media-${process.pid}-${Date.now()}.wav`);
 try{
  let ffmpeg='';
  try{ffmpeg=await findFfmpeg()}catch{}
  if(ffmpeg){
   const errors=await runFfmpeg(ffmpeg,['-hide_banner','-loglevel','error','-y','-i',source,'-map','0:a:0','-vn','-ac','2','-c:a','pcm_s16le',out]);
   if(errors){if(/matches no streams|does not contain any stream|Output file .* does not contain/i.test(errors))return {noAudio:true};throw Error(errors.trim().split('\n').pop())}
  }else if(process.platform==='darwin'){
   const afErrors=await runFfmpeg('/usr/bin/afconvert',['-f','WAVE','-d','LEI16',source,out]);
   if(afErrors)throw Error(afErrors.trim().split('\n').pop());
  }else{
   throw Error('Para abrir este formato instala FFmpeg (brew install ffmpeg)');
  }
  return {audio:await fs.readFile(out)};
 }finally{fs.unlink(out).catch(()=>{})}
});
// Convierte un video con códec no soportado por Chromium (.mov HEVC/ProRes, .mkv) a H.264 ligero para vista previa.
ipcMain.handle('capzule-media-transcode',async(_event,filePath)=>{
 const source=String(filePath||'');
 if(!path.isAbsolute(source)||!/\.(mp4|m4v|mov|webm|mkv)$/i.test(source))throw Error('Ese archivo no es un video');
 await fs.access(source);
 const ffmpeg=await findFfmpeg();
 const out=path.join(app.getPath('temp'),`capzule-preview-${process.pid}-${Date.now()}.mp4`);
 const errors=await runFfmpeg(ffmpeg,['-hide_banner','-loglevel','error','-y','-i',source,'-map','0:v:0','-map','0:a?','-vf','scale=trunc(min(iw\\,1280)/2)*2:trunc(ow/a/2)*2,format=yuv420p','-c:v','libx264','-preset','ultrafast','-crf','23','-c:a','aac','-b:a','160k','-movflags','+faststart',out]);
 try{
  if(errors)throw Error(errors.trim().split('\n').pop());
  return {video:await fs.readFile(out)};
 }finally{fs.unlink(out).catch(()=>{})}
});
// Exporta el cover editado en MP4 uniendo los cortes de video de la línea de tiempo con la mezcla o el master final.
ipcMain.handle('capzule-cover-video-export',async(_event,payload)=>{
 const ffmpeg=await findFfmpeg();
 const segments=Array.isArray(payload?.segments)?payload.segments.filter(s=>Number(s?.dur)>0.02):[];
 if(!segments.some(s=>s.kind==='video'))throw Error('No hay tramos de video activos para exportar');
 if(!payload?.audioWav?.byteLength)throw Error('Falta el audio mezclado para el cover');
 let targetPath=typeof payload.targetPath==='string'&&path.isAbsolute(payload.targetPath)?payload.targetPath:'';
 if(!targetPath){
  const defName=videoName(payload.defaultName||'Capsule Cover.mp4').replace(/\.webm$/i,'.mp4');
  const choice=await dialog.showSaveDialog(win,{title:'Exportar Video Cover MP4',defaultPath:path.join(app.getPath('videos'),defName),filters:[{name:'Video MP4 (H.264 + AAC)',extensions:['mp4']}]});
  if(choice.canceled||!choice.filePath)return {canceled:true};
  targetPath=choice.filePath.endsWith('.mp4')?choice.filePath:`${choice.filePath}.mp4`;
 }
 const sources=payload.sources||{};
 for(const seg of segments){
  if(seg.kind!=='video')continue;
  const src=sources[seg.videoId];
  if(!src)throw Error('Falta la fuente de uno de los clips de video');
  if(src.sourcePath){
   try{await fs.access(src.sourcePath)}catch{return {missingVideoId:seg.videoId,targetPath}}
  }
 }
 const tempDir=await fs.mkdtemp(path.join(app.getPath('temp'),`capzule-cover-${process.pid}-`));
 try{
  const audioTmp=path.join(tempDir,'audio.wav');
  await fs.writeFile(audioTmp,Buffer.from(payload.audioWav.buffer||payload.audioWav,payload.audioWav.byteOffset||0,payload.audioWav.byteLength));
  const resolved={};
  for(const [vid,src] of Object.entries(sources)){
   if(src.sourcePath){resolved[vid]=src.sourcePath;continue}
   if(src.bytes?.byteLength){
    const ext=(path.extname(String(src.name||''))||'.mp4').replace(/[^.a-z0-9]/gi,'')||'.mp4';
    const vTmp=path.join(tempDir,`src-${vid.replace(/[^a-z0-9_-]/gi,'')}${ext}`);
    await fs.writeFile(vTmp,Buffer.from(src.bytes.buffer||src.bytes,src.bytes.byteOffset||0,src.bytes.byteLength));
    resolved[vid]=vTmp;
   }
  }
  const cs=coverCore.normalizeCoverSettings(payload.coverSettings||{});
  const W=Math.max(16,Math.round((Number(payload.width)||1920)/2)*2);
  const H=Math.max(16,Math.round((Number(payload.height)||1080)/2)*2);
  const totalSec=Math.max(0.1,Number(payload.totalSeconds)||segments.reduce((s,x)=>s+Number(x.dur||0),0));
  const args=['-hide_banner','-loglevel','error','-y'];
  const chains=[],labels=[];
  segments.forEach((seg,idx)=>{
   const dur=Math.max(0.04,Number(seg.dur)).toFixed(4);
   const outLbl=segments.length===1?'[vcat]':`[v${idx}]`;
   if(seg.kind==='video'){
    args.push('-ss',Math.max(0,Number(seg.sourceStart)||0).toFixed(4),'-t',dur,'-i',resolved[seg.videoId]);
    chains.push(coverCore.buildSegmentVideoFilter(`[${idx}:v:0]`,outLbl,cs,30,{width:W,height:H}));
   }else{
    args.push('-f','lavfi','-t',dur,'-i',`color=c=black:s=${W}x${H}:r=30`);
    chains.push(`[${idx}:v:0]setsar=1,fps=30,format=yuv420p,setpts=PTS-STARTPTS${outLbl}`);
   }
   labels.push(outLbl);
  });
  if(segments.length>1){
   chains.push(`${labels.join('')}concat=n=${segments.length}:v=1:a=0[vcat]`);
  }
  let nextInputIdx=segments.length;
  const audioIdx=nextInputIdx++;
  args.push('-i',audioTmp);

  let curLabel='[vcat]';
  const lookExpr=coverCore.ffmpegLookFilter(cs);
  if(lookExpr){
   chains.push(`${curLabel}${lookExpr}[vgraded]`);
   curLabel='[vgraded]';
  }

  const bundle=payload.overlayBundle;
  if(bundle&&Array.isArray(bundle.frames)&&bundle.frames.length&&Array.isArray(bundle.sequence)&&bundle.sequence.length){
   for(let i=0;i<bundle.frames.length;i++){
    const fBytes=bundle.frames[i];
    await fs.writeFile(path.join(tempDir,`ov-${i}.png`),Buffer.from(fBytes.buffer||fBytes,fBytes.byteOffset||0,fBytes.byteLength));
   }
   const ffLines=['ffconcat version 1.0'];
   for(const item of bundle.sequence){
    const fi=Math.max(0,Math.min(bundle.frames.length-1,Number(item.frameIndex)||0));
    ffLines.push(`file ov-${fi}.png`,`duration ${Math.max(0.02,Number(item.dur)||0.1).toFixed(6)}`);
   }
   const lastFi=Math.max(0,Math.min(bundle.frames.length-1,Number(bundle.sequence.at(-1).frameIndex)||0));
   ffLines.push(`file ov-${lastFi}.png`);
   const ovListPath=path.join(tempDir,'overlays.txt');
   await fs.writeFile(ovListPath,ffLines.join('\n'));
   const ovIdx=nextInputIdx++;
   args.push('-f','concat','-safe','1','-i',ovListPath);
   chains.push(`[${ovIdx}:v:0]fps=30,format=rgba,setpts=PTS-STARTPTS[vov]`);
   chains.push(`${curLabel}[vov]overlay=0:0:eof_action=pass[vcomp]`);
   curLabel='[vcomp]';
  }else if(payload.titleOverlayPng?.byteLength){
   const titlePngPath=path.join(tempDir,'title.png');
   await fs.writeFile(titlePngPath,Buffer.from(payload.titleOverlayPng.buffer||payload.titleOverlayPng,payload.titleOverlayPng.byteOffset||0,payload.titleOverlayPng.byteLength));
   const ovIdx=nextInputIdx++;
   args.push('-loop','1','-t',totalSec.toFixed(4),'-i',titlePngPath);
   const endIntro=Math.min(6.2,totalSec*0.85).toFixed(3);
   const enableExpr=cs.titleTiming==='always'?`between(t,0.15,${Math.max(0.2,totalSec-0.2).toFixed(3)})`:`between(t,0.2,${endIntro})`;
   chains.push(`[${ovIdx}:v:0]format=rgba[vtov]`);
   chains.push(`${curLabel}[vtov]overlay=0:0:enable='${enableExpr}'[vcomp]`);
   curLabel='[vcomp]';
  }

  const fadeChain=[];
  if(cs.fadeIn>0.02){
   fadeChain.push(`fade=t=in:st=0:d=${Math.min(cs.fadeIn,totalSec*0.45).toFixed(3)}`);
  }
  if(cs.fadeOut>0.02&&totalSec>0.25){
   const fd=Math.min(cs.fadeOut,totalSec*0.45);
   fadeChain.push(`fade=t=out:st=${Math.max(0,totalSec-fd).toFixed(3)}:d=${fd.toFixed(3)}`);
  }
  fadeChain.push('format=yuv420p');
  chains.push(`${curLabel}${fadeChain.join(',')}[vout]`);

  args.push('-filter_complex',chains.join(';'),'-map','[vout]','-map',`${audioIdx}:a:0`,'-t',totalSec.toFixed(4),'-c:v','libx264','-preset','veryfast','-crf','18','-pix_fmt','yuv420p','-c:a','aac','-b:a','320k','-movflags','+faststart',targetPath);
  const errors=await runFfmpeg(ffmpeg,args);
  if(errors)throw Error(errors.trim().split('\n').pop());
  return {canceled:false,path:targetPath,fileName:path.basename(targetPath)};
 }finally{
  await fs.rm(tempDir,{recursive:true,force:true}).catch(()=>{});
 }
});
function videoName(name){
 const base=path.basename(String(name||'')).replace(/[^\p{L}\p{N} ._-]+/gu,' ').replace(/\s+/g,' ').trim().slice(0,80);
 const file=base||'Capzule Live Session.mp4';
 return /\.(mp4|webm)$/i.test(file)?file:`${file}.mp4`;
}
ipcMain.handle('capzule-live-permissions',()=>({camera:systemPreferences.getMediaAccessStatus('camera'),microphone:systemPreferences.getMediaAccessStatus('microphone'),screen:systemPreferences.getMediaAccessStatus('screen')}));
const saveWavPaths=new Set();
let lastRecordingDir=null;
function saveWavName(name){
 const raw=String(name||'Grabacion.wav').replace(/[\\/:*?"<>|]/g,' ').replace(/\s+/g,' ').trim().slice(0,80);
 const base=raw.replace(/\.wav$/i,'')||'Grabacion';
 return `${base}.wav`;
}
async function freeWavPath(dir,name,reserved){
 const base=saveWavName(name).replace(/\.wav$/i,'');
 for(let n=1;n<1000;n+=1){
  const filePath=path.join(dir,n===1?`${base}.wav`:`${base} ${n}.wav`);
  if(reserved.has(filePath))continue;
  try{await fs.access(filePath)}catch{reserved.add(filePath);return filePath}
 }
 const filePath=path.join(dir,`${base} ${Date.now()}.wav`);
 reserved.add(filePath);
 return filePath;
}
ipcMain.handle('capzule-save-wav-pick',async(_event,payload)=>{
 const names=(Array.isArray(payload?.names)&&payload.names.length?payload.names:[payload?.name]).map(saveWavName);
 const startDir=lastRecordingDir||app.getPath('music');
 const choice=await dialog.showSaveDialog(win||undefined,{
  title:names.length>1?'Guardar grabaciones':'Guardar grabación',
  defaultPath:path.join(startDir,names[0]),
  filters:[{name:'WAV 24 bits',extensions:['wav']}],
  ...(names.length>1?{message:'Las demás tomas se guardan en esta misma carpeta, cada una con su nombre.'}:{})
 });
 if(choice.canceled||!choice.filePath)return {canceled:true};
 const chosen=choice.filePath.toLowerCase().endsWith('.wav')?choice.filePath:`${choice.filePath}.wav`;
 const dir=path.dirname(chosen);
 lastRecordingDir=dir;
 const reserved=new Set([chosen]);
 saveWavPaths.add(chosen);
 const files=[{name:names[0],path:chosen}];
 for(let i=1;i<names.length;i+=1){
  const filePath=await freeWavPath(dir,names[i],reserved);
  saveWavPaths.add(filePath);
  files.push({name:names[i],path:filePath});
 }
 return {canceled:false,path:chosen,files};
});
ipcMain.handle('capzule-save-wav-write',async(_event,payload)=>{
 const filePath=String(payload?.path||'');
 if(!saveWavPaths.has(filePath))return {canceled:true};
 saveWavPaths.delete(filePath);
 const bytes=payload?.bytes;
 if(!bytes||!bytes.byteLength)return {canceled:true};
 await fs.writeFile(filePath,Buffer.from(bytes));
 return {canceled:false,path:filePath};
});
ipcMain.handle('capzule-live-begin-save',async(_event,payload)=>{
 const name=videoName(payload?.name);
 const choice=await dialog.showSaveDialog(win,{title:'Guardar Live Session',defaultPath:path.join(app.getPath('videos'),name),filters:[{name:'Video',extensions:[name.toLowerCase().endsWith('.webm')?'webm':'mp4']}]});
 if(choice.canceled||!choice.filePath){pendingSave=null;return {canceled:true}}
 pendingSave=choice.filePath;return {canceled:false,path:choice.filePath};
});
ipcMain.handle('capzule-live-autosave',async(_event,payload)=>{
 const dir=path.join(app.getPath('videos'),'Capzule');
 await fs.mkdir(dir,{recursive:true});
 let target=path.join(dir,videoName(payload?.name));
 try{await fs.access(target);const stamp=new Date().toISOString().slice(0,19).replace(/[:T]/g,'-');target=target.replace(/(\.[^.]+)$/,` ${stamp}$1`)}catch{/* el nombre sigue libre */}
 pendingSave=target;return {canceled:false,path:target};
});
// Kits de batería con muestras: viven fuera de la app (son grandes) en ~/Library/Application Support/Capzule Desktop/kits.
const KITS=path.join(app.getPath('appData'),'Capzule Desktop','kits');
const KIT_INFO={NakedDrums:{name:'Naked Drums',credit:'Naked Drums © Wilkinson Audio 2016 · CC BY 4.0 · versión SFZ de kinwie',url:'https://github.com/sfzinstruments/WilkinsonAudio.NakedDrums',
 root:'Wilkinson Audio/Naked Drums/Stereo/Naked Drums.sfz',pieces:{kick:[36],snare:[38],hhc:[42],hho:[49],tom1:[48],tom2:[45],tom3:[41],crash:[55],ride:[51]}}};
const kitMaps=new Map();
async function serveKit(rel){
 const json=data=>new Response(JSON.stringify(data),{headers:{'Content-Type':'application/json'}});
 if(rel==='index.json'){const list=[];for(const [id,info] of Object.entries(KIT_INFO)){let installed=true;try{await fs.access(path.join(KITS,id,info.root))}catch{installed=false}list.push({id,name:info.name,credit:info.credit,url:info.url,installed})}return json(list)}
 const [id,...rest]=rel.split('/'),info=KIT_INFO[id];if(!info)return new Response('Not found',{status:404});
 const dir=path.join(KITS,id),inner=rest.join('/');
 if(inner==='capzule-kit.json'){
  if(!kitMaps.has(id)){
   const sfz=require(path.join(ROOT,'sfz-core.js')),files=new Map();
   const read=p=>{if(!files.has(p))files.set(p,require('node:fs').readFileSync(path.join(dir,p),'utf8'));return files.get(p)};
   const regions=sfz.parse(info.root,read);kitMaps.set(id,{id,name:info.name,credit:info.credit,pieces:sfz.kitMap(regions,info.pieces)});
  }
  return json(kitMaps.get(id));
 }
 const file=path.resolve(dir,inner);
 if(!file.startsWith(dir+path.sep)||!/\.(flac|wav|ogg)$/i.test(file))return new Response('Not found',{status:404});
 try{return new Response(await fs.readFile(file),{headers:{'Content-Type':file.endsWith('.flac')?'audio/flac':file.endsWith('.wav')?'audio/wav':'audio/ogg'}})}catch{return new Response('Not found',{status:404})}
}
const allowed = new Set(['index.html','app.js','styles.css','desktop.css','desktop-extra.css','channel.css','recorder-worklet.js','analysis-core.js','analysis-worker.js','features.js','sidebar.js','channel.js','capa.js','capa-core.js','capa-worklet.js','capa.css','mixer.js','mixer.css','score.js','score-core.js','score.css','rig-core.js','rig.js','rig-ui.js','rig-worklet.js','supersonic-worklet.js','supersonic-dsp.wasm','ds1-worklet.js','ds1-dsp.wasm','capture-core.js','capture-worklet.js','rig.css','pedalboard.css','clips.js','clips.css','timeline.js','channel-skin.js','channel-skin.css','editing.js','editing.css','peq-core.js','peq.js','peq.css','groove-core.js','drumkit.js','drumkit.css','sfz-core.js','videolyrics-core.js','videolyrics.js','videolyrics.css','capzule-ia.js','capzule-ia.css','live-core.js','live.js','live.css','assets/icon.png','assets/fonts/bebas-neue.woff2','assets/fonts/playfair-display.woff2','assets/fonts/oswald.woff2','assets/fonts/outfit.woff2','assets/fonts/ubuntu-bold.ttf','assets/fonts/ubuntu-regular.ttf','assets/fonts/ubuntu-medium.ttf','assets/fonts/ubuntu-light.ttf','breath-core.js','stem-core.js','stems.js','stems.css','media-core.js','media.js','media.css','smart-mix-core.js','smart-mix.js','smart-mix.css','mastering-core.js','mastering.js','mastering.css','cover-core.js','cover.js','cover.css','mobile-ui.js','mobile.css','typography.css','themes.js','themes.css','recent.js']);
function contentType(file){
 if(file.endsWith('.js'))return 'text/javascript';
 if(file.endsWith('.wasm'))return 'application/wasm';
 if(file.endsWith('.css'))return 'text/css';
 if(file.endsWith('.png'))return 'image/png';
 if(file.endsWith('.woff2'))return 'font/woff2';
 if(file.endsWith('.ttf'))return 'font/ttf';
 return 'text/html';
}
app.whenReady().then(async()=>{
 protocol.handle('capzule',async request=>{
  const url=new URL(request.url);const file=decodeURIComponent(url.pathname).replace(/^\//,'') || 'index.html';
  if(url.host==='studio'&&file.startsWith('kits/'))return serveKit(file.slice(5));
  if(url.host==='studio'&&file==='recent-file'&&request.method==='GET')return recent.serve(url);
  if(url.host==='studio'&&file==='live-save'&&request.method==='POST'){
   const target=pendingSave;pendingSave=null;
   if(!target)return new Response('No hay destino',{status:409});
   try{const data=Buffer.from(await request.arrayBuffer());if(!data.length||data.length>1024*1024*1024)return new Response('Video vacío o demasiado grande',{status:400});await fs.writeFile(target,data);return new Response(JSON.stringify({path:target}),{headers:{'Content-Type':'application/json'}})}catch(error){return new Response(error.message,{status:500})}
  }
  // Amp and pedal artwork is restricted to PNG basenames inside the bundled asset directories.
  const ampAsset=/^assets\/amps\/[a-z0-9_-]+\.png$/.test(file);
  const pedalAsset=/^assets\/pedals\/[a-z0-9_-]+\.png$/.test(file);
  if(url.host!=='studio'||(!allowed.has(file)&&!ampAsset&&!pedalAsset))return new Response('Not found',{status:404});
  try{const bytes=await fs.readFile(path.join(ROOT,file));return new Response(bytes,{headers:{'Content-Type':contentType(file),'Content-Security-Policy':"default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self'; worker-src 'self'; connect-src 'self' blob:; object-src 'none'"}})}catch{return new Response('Not found',{status:404})}
 });
 const ses=session.defaultSession;
 ses.setPermissionCheckHandler((contents,permission)=>contents?.getURL().startsWith(ORIGIN) && (permission==='speaker-selection' || permission==='display-capture' || permission==='media'));
 ses.setPermissionRequestHandler(async(contents,permission,callback,details)=>{
  if(!contents.getURL().startsWith(ORIGIN)){callback(false);return}
  if(permission==='speaker-selection'||permission==='display-capture'){callback(true);return}
  if(smoke || permission!=='media' || !details.mediaTypes?.length || details.mediaTypes.some(type=>type!=='audio'&&type!=='video')){callback(false);return}
  let ok=true;
  if(details.mediaTypes.includes('audio')){const status=systemPreferences.getMediaAccessStatus('microphone');ok=ok&&(status==='granted'||await systemPreferences.askForMediaAccess('microphone'))}
  if(details.mediaTypes.includes('video')){const status=systemPreferences.getMediaAccessStatus('camera');ok=ok&&(status==='granted'||await systemPreferences.askForMediaAccess('camera'))}
  callback(ok);
 });
 // macOS 14.2+: Electron entrega el audio del sistema con el tap de Core Audio. El video de pantalla se pide solo para mantener ese tap vivo.
 ses.setDisplayMediaRequestHandler(async(request,callback)=>{
  if(request.securityOrigin!==ORIGIN){callback(null);return}
  try{
   const sources=await desktopCapturer.getSources({types:['screen'],thumbnailSize:{width:1,height:1},fetchWindowIcons:false});
   const screenSource=sources.find(source=>source.display_id)||sources[0];
   if(!screenSource){callback(null);return}
   callback({video:screenSource,audio:request.audioRequested?'loopback':undefined});
  }catch(error){console.error('Live Session no pudo abrir el audio del Mac',error);callback(null)}
 });
 ses.on('will-download',(_event,item)=>item.setSaveDialogOptions({title:'Guardar exportación de Capzule',defaultPath:path.join(app.getPath('documents'),item.getFilename())}));
 ses.webRequest.onBeforeRequest((details,callback)=>callback({cancel:!details.url.startsWith(ORIGIN+'/') && !details.url.startsWith('blob:capzule://studio/') && !details.url.startsWith('devtools:')}));
 const invoke=code=>win?.webContents.executeJavaScript(code,true).catch(e=>dialog.showErrorBox('Capzule',e.message));
 const fsSync=require('node:fs');
 const hdIcon=path.join(__dirname,'..','..','assets','Capzule.iconset','icon_512x512@2x.png');
 const appIconPath=fsSync.existsSync(hdIcon)?hdIcon:path.join(ROOT,'assets','icon.png');
 try{app.setAboutPanelOptions({applicationName:'Capsule',applicationVersion:'V2.5.0',version:'Studio Mastering & Cover Suite',copyright:'Capsule V2.5.0 — Estudio local de grabación, mezcla inteligente, cover y masterización',iconPath:appIconPath})}catch{}
 if(process.platform==='darwin'&&!smoke&&app.dock){try{app.dock.setIcon(appIconPath)}catch{}}
 const openRecent=file=>{if(win?.isMinimized())win.restore();win?.focus();invoke(`openRecentFile(${JSON.stringify(file)})`)};
 rebuildMenu=()=>Menu.setApplicationMenu(Menu.buildFromTemplate([
  {label:'Capsule',submenu:[{role:'about',label:'Acerca de Capsule V2.5.0'},{type:'separator'},{role:'hide',label:'Ocultar Capsule'},{role:'hideOthers',label:'Ocultar otras'},{type:'separator'},{role:'quit',label:'Salir de Capsule',accelerator:'CmdOrCtrl+Q'}]},
  {label:'Archivo',submenu:[{label:'Nueva sesión',accelerator:'CmdOrCtrl+N',click:()=>invoke('newProject()')},{label:'Guardar grabación…',accelerator:'CmdOrCtrl+S',click:()=>invoke('promptSaveRecording()')},{label:'Guardar sesión en este Mac',click:()=>invoke('saveNow().then(()=>status("Sesión guardada en este Mac"))')},{label:'Importar audio, MIDI o video…',accelerator:'CmdOrCtrl+I',click:()=>invoke('document.getElementById("btnImport").click()')},{label:'Abrir recientes',submenu:recent.menu(openRecent)},{label:'Separar canción en pistas…',accelerator:'CmdOrCtrl+Shift+S',click:()=>invoke('separateSong()')},{type:'separator'},{label:'Capzule Cover · Editor de Video…',accelerator:'CmdOrCtrl+Alt+Shift+C',click:()=>invoke('openCapzuleCover()')},{label:'Masterizar mezcla (Apple Music / Vinilo / CD)…',accelerator:'CmdOrCtrl+Alt+Shift+M',click:()=>invoke('openMastering()')},{label:'Exportar video cover MP4…',click:()=>invoke('exportCoverVideo()')},{label:'Exportar mezcla WAV…',accelerator:'CmdOrCtrl+Alt+E',click:()=>invoke('exportMix()')}]},
  {label:'Edición',submenu:[{label:'Deshacer',accelerator:'CmdOrCtrl+Z',click:()=>invoke('undoRedo(false)')},{label:'Rehacer',accelerator:'CmdOrCtrl+Shift+Z',click:()=>invoke('undoRedo(true)')},{label:'Historial',accelerator:'CmdOrCtrl+Alt+Z',click:()=>invoke('toggleHistory()')},{type:'separator'},{label:'Mezcla Inteligente',accelerator:'CmdOrCtrl+Shift+M',click:()=>invoke('runSmartMix()')},{label:'Masterizar mezcla…',click:()=>invoke('openMastering()')},{label:'Capzule Cover · Editor de Video…',click:()=>invoke('openCapzuleCover()')},{type:'separator'},{label:'Duplicar pista',accelerator:'CmdOrCtrl+D',click:()=>invoke('duplicateTrack()')},{label:'Cortar tramo…',click:()=>invoke('armCut()')},{label:'Corte inteligente',accelerator:'CmdOrCtrl+Shift+T',click:()=>invoke('smartCut()')},{label:'Quitar silencios',accelerator:'CmdOrCtrl+Shift+X',click:()=>invoke('stripSilence()')},{label:'Separar respiros',accelerator:'CmdOrCtrl+Shift+B',click:()=>invoke('separateBreaths()')},{type:'separator'},{label:'Optimizar memoria RAM',click:()=>invoke('optimizeSessionMemory()')},{type:'separator'},{role:'cut',label:'Cortar'},{label:'Copiar',accelerator:'CmdOrCtrl+C',click:()=>win?.webContents.executeJavaScript('capzuleCopyOrCompressor()',true).then(r=>{if(r==='native')win.webContents.copy()}).catch(()=>win?.webContents.copy())},{role:'paste',label:'Pegar'},{label:'Seleccionar todo / Amplificadores',accelerator:'CmdOrCtrl+A',click:()=>win?.webContents.executeJavaScript('capzuleSelectAllOrAmps()',true).then(r=>{if(r==='native')win?.webContents.selectAll()}).catch(e=>dialog.showErrorBox('Capsule',e.message))}]},
  {label:'Ver',submenu:[{label:'Tema',submenu:[{label:'Oscuro',click:()=>invoke("applyStudioTheme('oscuro')")},{label:'Claro',click:()=>invoke("applyStudioTheme('claro')")},{label:'Morado',click:()=>invoke("applyStudioTheme('morado')")},{label:'Pro Tools',click:()=>invoke("applyStudioTheme('protools')")},{label:'Logic Pro',click:()=>invoke("applyStudioTheme('logic')")},{label:'Gold',click:()=>invoke("applyStudioTheme('gold')")}]},{type:'separator'},{label:'Live Session',accelerator:'CmdOrCtrl+Shift+L',click:()=>invoke('LiveSession.toggle()')},{label:'Capzule Cover · Editor de Video',accelerator:'CmdOrCtrl+Alt+Shift+C',registerAccelerator:false,click:()=>invoke('openCapzuleCover()')},{label:'Amplificadores',accelerator:'CmdOrCtrl+A',registerAccelerator:false,click:()=>invoke('RigUI.openAmps()')},{label:'Compresor de la pista',accelerator:'CmdOrCtrl+C',registerAccelerator:false,click:()=>invoke('toggleCompressor()')},{label:'EQ Capzule de la pista',accelerator:'CmdOrCtrl+Shift+Q',click:()=>invoke('toggleEqualizer()')},{label:'Batería',accelerator:'CmdOrCtrl+B',click:()=>invoke('toggleDrums()')},{type:'separator'},{label:'Pedalera',accelerator:'CmdOrCtrl+Shift+P',click:()=>invoke('togglePedalboard()')},{label:'Capa · looper de capas',accelerator:'CmdOrCtrl+L',click:()=>invoke('Capa.open()')},{label:'Mezclador',accelerator:'CmdOrCtrl+M',click:()=>invoke('toggleMixer()')},{label:'Partitura',accelerator:'CmdOrCtrl+P',click:()=>invoke('toggleScore()')},{label:'Vista previa del video',accelerator:'CmdOrCtrl+Alt+V',click:()=>invoke('toggleVideoPreview()')},{label:'Efectos',accelerator:'CmdOrCtrl+E',click:()=>invoke('toggleRig()')},{label:'Canal y ecualizador',accelerator:'CmdOrCtrl+Shift+E',click:()=>invoke("openGear('tab-studio-fx',true)")},{label:'Batería',click:()=>invoke("openGear('tab-drums',true)")},{type:'separator'},{label:'Acercar arreglo',click:()=>invoke('zoom(1.25)')},{label:'Alejar arreglo',click:()=>invoke('zoom(0.8)')}]},
  {label:'Audio',submenu:[{label:'Interfaz y entradas…',click:()=>invoke('openDesktopAudio()')}]},
  {label:'ArtisanMusic',submenu:[{label:'Videolyrics…',accelerator:'CmdOrCtrl+Shift+V',click:()=>invoke('CapzuleVideo.toggle()')},{label:'ArtisanMusic…',accelerator:'CmdOrCtrl+Shift+I',click:()=>invoke('CapzuleIA.toggle()')},{label:'Separar canción en pistas…',click:()=>invoke('separateSong()')}]},
  {label:'Ventana',submenu:[{label:'Minimizar',click:()=>win?.minimize()},{role:'togglefullscreen',label:'Pantalla completa'},{role:'zoom',label:'Ampliar ventana'}]},
  {label:'Ayuda',submenu:[{label:'Atajos y uso',click:()=>invoke("document.getElementById('btnHelp').click()")},{label:'Cargar demo',click:()=>invoke('loadDemo()')}]}
 ]));
 rebuildMenu();
 const create=()=>{
  win=new BrowserWindow({width:Math.min(1360,screen.getPrimaryDisplay().workAreaSize.width-32),height:Math.min(880,screen.getPrimaryDisplay().workAreaSize.height-32),minWidth:360,minHeight:480,title:'Capsule V2.5.0',icon:appIconPath,backgroundColor:'#1b1d20',show:!smoke,webPreferences:{preload:path.join(__dirname,'videolyrics-preload.cjs'),nodeIntegration:false,contextIsolation:true,sandbox:true,backgroundThrottling:false}});
  win.webContents.setWindowOpenHandler(({url})=>{if(url==='https://suno.com/create')shell.openExternal(url).catch(e=>dialog.showErrorBox('Capzule IA',e.message));return {action:'deny'}});win.webContents.on('will-navigate',(event,url)=>{if(url!==ORIGIN+'/')event.preventDefault()});
  win.webContents.on('console-message', (_e, level, message, line, sourceId) => {
    console.log(`[renderer:${level}] ${message} (${sourceId}:${line})`);
  });
  win.on('close',event=>{if(quitting||smoke)return;event.preventDefault();win.webContents.executeJavaScript('desktopShutdown()').then(()=>{quitting=true;win.close()}).catch(error=>dialog.showErrorBox('Conserva la ventana abierta',error.message))});
  win.loadURL(ORIGIN+'/');
  if(supersonicCheck)runSupersonicChecks(win);
  else if(smoke)runChecks(win);
 };
 create();app.on('activate',()=>{if(!BrowserWindow.getAllWindows().length){quitting=false;create()}});
});
app.on('window-all-closed',()=>app.quit());
async function runChecks(window){
 const watchdog=setTimeout(()=>{console.error("CAPZULE_DESKTOP_CHECK timeout");app.exit(1)},60000);watchdog.unref();
 try{
  await new Promise((resolve,reject)=>{window.webContents.once('did-finish-load',resolve);window.webContents.once('did-fail-load',(_e,code,desc)=>reject(Error(`${code}: ${desc}`)))});
  const result=await window.webContents.executeJavaScript(`(async()=>{
    await desktopReady;
    if(!document.getElementById('loginOverlay').classList.contains('hidden'))throw Error('Login local visible');
    if(!window.isSecureContext || !navigator.mediaDevices?.getUserMedia || !window.AudioWorkletNode)throw Error('APIs de audio no disponibles');
    const workletContext=new OfflineAudioContext(1,256,48000);await workletContext.audioWorklet.addModule('recorder-worklet.js');
    const node=new AudioWorkletNode(workletContext,'capzule-recorder');node.connect(workletContext.destination);await workletContext.startRendering();
    const ctx=new OfflineAudioContext(2,4800,48000);await rigPrepareProjectAmps(ctx,[project.tracks[0]]);const b=ctx.createBuffer(1,4800,48000);for(let i=0;i<b.length;i++)b.getChannelData(0)[i]=Math.sin(i*2*Math.PI*440/48000)*0.1;
    const strip=buildStrip({ctx,live:false,master:ctx.destination,delayIn:ctx.createGain(),verbIn:ctx.createGain()},project.tracks[0]);
    const source=ctx.createBufferSource();source.buffer=b;source.connect(strip.input);source.start();const rendered=await ctx.startRendering();
    const wav=encodeWav24(rendered);if(wav.size<1000)throw Error('WAV vacío');
    const dry=new Float32Array(48000);for(let i=0;i<dry.length;i++)dry[i]=Math.sin(i*2*Math.PI*440/48000)*0.1;
    const analysis=await measureInWorker(dry,48000);if(!analysis.level || !analysis.spectrum)throw Error('Análisis worker vacío');
    const backupRender=renderTrackDry;renderTrackDry=async()=>({samples:Float32Array.from({length:48000},(_,i)=>Math.sin(i*2*Math.PI*440/48000)*0.1),rate:48000});
    document.getElementById('assistantGoal').value='más brillo';document.getElementById('assistantMode').value='proposal';
    await desktopSmartEq();if(!reportAction)throw Error('No hay propuesta aplicable');const track=project.tracks[0];track.fx.eq[0]=3;reportAction();
    if(!document.getElementById('footerStatusText').textContent.includes('cambió'))throw Error('Se aceptó propuesta caducada');track.fx.eq[0]=0;
    resetHistory();const before=JSON.stringify(track.fx.eq);await desktopSmartEq();reportAction();if(JSON.stringify(track.fx.eq)===before)throw Error('No se aplicó la propuesta');undoRedo(false);if(JSON.stringify(project.tracks[0].fx.eq)!==before)throw Error('Deshacer de propuesta falló');renderTrackDry=backupRender;
    const extra=makeTrack('Control lateral');project.tracks.push(extra);refreshAll();
    const inactiveButton=document.querySelectorAll('.track-header-row')[1].querySelector('[data-act=solo]');inactiveButton.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0}));if(!inactiveButton.isConnected)throw Error('La selección destruyó el control lateral');inactiveButton.click();if(!project.tracks[1].solo)throw Error('No se activó Solo en otra pista');
    project.tracks.pop();ui.selTrack=0;refreshAll();
    const soundBefore=JSON.stringify(selectedTrack().fx);for(const key of ['level','eq','drive','space','assistant']){selectChannelPage(key);if([...document.querySelectorAll('.channel-page')].filter(e=>!e.hidden).length!==1)throw Error('Se mezclaron secciones de sonido')}
    if(JSON.stringify(selectedTrack().fx)!==soundBefore)throw Error('Navegar cambió el sonido');
    resetHistory();const trimBefore=selectedTrack().fx.trim;const trimControl=document.querySelector('[data-channel-param=trim]');trimControl.value=3;trimControl.dispatchEvent(new Event('input'));trimControl.dispatchEvent(new Event('change'));if(selectedTrack().fx.trim!==3)throw Error('Control de ganancia desconectado');undoRedo(false);if(selectedTrack().fx.trim!==trimBefore)throw Error('No se pudo deshacer el nivel');
    selectChannelPage('eq');
    await desktopRoutingCheck();
    if(document.querySelectorAll('#pedalCards .fx-card').length!==6||!document.querySelector('.fx-chorus'))throw Error('Faltan pedales');const chorusRatio=await chorusCheck();if(!(chorusRatio>0.05))throw Error('Chorus sin estéreo');if(document.querySelector('.track-header-row').offsetHeight!==document.querySelector('.track-lane-row').offsetHeight)throw Error('Cabeceras y clips desalineados');
    await saveNow();const restored=await restoreSaved();if(!restored)throw Error('Persistencia falló');
    const capaCtx=new OfflineAudioContext(1,9600,48000);await capaCtx.audioWorklet.addModule('capa-worklet.js');const capaTap=new AudioWorkletNode(capaCtx,'capa-tap',{numberOfInputs:1,numberOfOutputs:1,channelCount:1,channelCountMode:'explicit'});const capaChunks=[];capaTap.port.onmessage=event=>capaChunks.push(event.data);const capaBuffer=capaCtx.createBuffer(1,9600,48000);const capaData=capaBuffer.getChannelData(0);for(let i=0;i<capaData.length;i++)capaData[i]=Math.sin(i/7)*0.5;const capaSource=capaCtx.createBufferSource();capaSource.buffer=capaBuffer;capaSource.connect(capaTap);capaTap.connect(capaCtx.destination);capaSource.start();await capaCtx.startRendering();await new Promise(resolve=>setTimeout(resolve,150));
    const capaFrames=capaChunks.reduce((sum,chunk)=>sum+chunk.data.length,0);if(capaFrames<8192||capaChunks.some((chunk,i)=>i&&chunk.frame!==capaChunks[i-1].frame+capaChunks[i-1].data.length)||Math.abs(capaChunks[1].data[5]-Math.sin((capaChunks[1].frame+5)/7)*0.5)>1e-6)throw Error('CAPA no captura la entrada en orden');
    Capa.setup();if(document.querySelectorAll('#capaSwitches .capa-foot').length!==4||document.querySelectorAll('#capaFaders input').length!==4||!document.getElementById('capaOpen')||!window.CapzuleCapa)throw Error('Falta el pedal CAPA');
    // CAPA de punta a punta con una entrada sintética: clic a 180 BPM, pisotones 40 ms tarde y 30 ms antes.
    const realEnsureInput=ensureInput;let capaResult;
    try{
     ensureInput=async()=>{const e=ensureLive();if(e.input)return true;e.input=e.ctx.createGain();e.inputSplit=e.ctx.createChannelSplitter(2);e.inputChannelCount=2;e.inputLatency=0;e.inputMeter=e.ctx.createAnalyser();e.recNode=e.ctx.createGain();const beat=1/3,clickBuffer=e.ctx.createBuffer(1,Math.round(e.ctx.sampleRate*beat*4),e.ctx.sampleRate),d=clickBuffer.getChannelData(0);for(let b=0;b<4;b++){const from=Math.round(b*beat*e.ctx.sampleRate);for(let i=0;i<4000;i++)d[from+i]=(b?0.25:0.5)*Math.exp(-i/600)*Math.sin(i/5)}e.capaClick=e.ctx.createBufferSource();e.capaClick.buffer=clickBuffer;e.capaClick.loop=true;const merge=e.ctx.createChannelMerger(2);e.capaClick.connect(merge,0,0);merge.connect(e.inputSplit);e.capaT0=e.ctx.currentTime+0.3;e.capaClick.start(e.capaT0);return true};
     const until=async(test,limit)=>{const end=performance.now()+limit;while(!test()){if(performance.now()>end)throw Error('CAPA: tiempo agotado '+JSON.stringify(Capa.state().layers));await new Promise(resolve=>setTimeout(resolve,5))}};
     const at=time=>until(()=>A.ctx.currentTime>=time,8000);const foot=i=>document.querySelectorAll('#capaSwitches .capa-foot')[i];
     const press=(i,holdMs=0)=>new Promise(resolve=>{foot(i).dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0,pointerId:1}));setTimeout(()=>{foot(i).dispatchEvent(new PointerEvent('pointerup',{bubbles:true,button:0,pointerId:1}));resolve()},holdMs)});
     await Capa.open();const bar=4/3,t0=A.capaT0;
     await at(t0+bar+0.04);press(0);await at(t0+3*bar-0.03);press(0);
     await until(()=>Capa.state().layers[0].state==='play',4000);const first=Capa.state();
     if(Math.abs(first.layers[0].seconds-2*bar)>0.004)throw Error('CAPA no corrigió los pisotones: '+first.layers[0].seconds);
     press(1);await until(()=>Capa.state().layers[1].state==='rec',4000);await new Promise(resolve=>setTimeout(resolve,first.grid.bar*600));press(1);
     await until(()=>Capa.state().layers[1].state==='play',8000);const second=Capa.state().layers[1];
     if(second.lenBars!==1||Math.abs(second.seconds-first.grid.bar)>0.001)throw Error('CAPA: capa 2 mal ajustada '+JSON.stringify(second));
     await press(1);if(Capa.state().layers[1].state!=='mute')throw Error('CAPA no muteó');await press(1);if(Capa.state().layers[1].state!=='play')throw Error('CAPA no recuperó');
     await press(1,1150);if(Capa.state().layers[1].state!=='rescue'||Capa.state().layers[0].state!=='play')throw Error('CAPA borró de más');await press(1);if(Capa.state().layers[1].state!=='play')throw Error('CAPA no deshizo el borrado');
     const tracksBefore=project.tracks.length;document.getElementById('capaToSession').click();
     if(project.tracks.length!==tracksBefore+2||!project.tracks.at(-1).clips.length)throw Error('CAPA no llevó las capas a pistas');
     capaResult={firstSeconds:+first.layers[0].seconds.toFixed(4),bpm:+first.grid.bpm.toFixed(2),overdubBars:second.lenBars,tracksAdded:2};
     project.tracks.splice(tracksBefore);refreshAll();document.getElementById('capaDialog').close();A.capaClick.stop();
    }finally{ensureInput=realEnsureInput}
    toggleMixer(true);await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    if(document.querySelectorAll('#mixerStrips .mixer-strip').length!==project.tracks.length+1)throw Error('Mezclador sin una tira por pista');
    resetHistory();const mixTrack=project.tracks[0],mixBefore=mixTrack.volumeDb,mixFader=document.querySelector('#mixerStrips .mixer-fader');mixFader.value='-12';mixFader.dispatchEvent(new Event('input'));mixFader.dispatchEvent(new Event('change'));
    if(mixTrack.volumeDb!==-12||Number(document.querySelector('.track-vol-slider').value)!==-12)throw Error('Mezclador no movió el volumen de la pista');
    document.querySelector('#mixerStrips [data-mix=mute]').click();if(!mixTrack.mute)throw Error('Mezclador no muteó');undoRedo(false);undoRedo(false);if(project.tracks[0].volumeDb!==mixBefore||project.tracks[0].mute)throw Error('Deshacer del mezclador falló');
    const mixerHeight=document.getElementById('desktopMixer').offsetHeight;toggleMixer(false);if(!document.getElementById('desktopMixer').hidden)throw Error('Mezclador no se oculta');
    const tabLines=['e|-----------------|----------------|','B|-----------------|----------------|','G|-------10-8------|-------10-8-----|','D|-----10-----8----|-----10-----8---|','A|---10----------10|---10-----------|','E|-----------------|----------------|'];
    ScoreView.setScore(CapzuleScore.parseAsciiTab(tabLines.join(String.fromCharCode(10))),'prueba');ScoreView.toggle(true);
    const frets=document.querySelectorAll('#scoreSvg .score-fret').length;if(frets!==11||document.querySelectorAll('#scoreSvg .score-measure').length!==2)throw Error('Partitura mal dibujada: '+frets);
    const packed=new Uint8Array(await new Response(new Blob([new TextEncoder().encode('tab')]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());const unpacked=new TextDecoder().decode(await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());if(unpacked!=='tab')throw Error('No se pueden descomprimir archivos .gp/.mxl');
    document.querySelector('#scoreSvg .score-measure text').dispatchEvent(new MouseEvent('click',{bubbles:true}));if(JSON.stringify(ScoreView.state().loop)!=='[0,0]')throw Error('Loop de compás no se activó');
    ScoreView.play();await new Promise(resolve=>setTimeout(resolve,400));const practice=ScoreView.state();if(!practice.playing||!practice.sources)throw Error('La partitura no suena');ScoreView.stop();if(ScoreView.state().sources)throw Error('La partitura no se detuvo');
    ScoreView.toggle(false);localStorage.removeItem('capzule.score');
    // Edición: quitar silencios deja dos partes, el corte inteligente cae en el silencio, ⌘D duplica y el historial salta atrás y adelante.
    resetHistory();const editBuf=new AudioBuffer({length:48000*3,numberOfChannels:1,sampleRate:48000});editBuf.getChannelData(0).forEach((_,i,a)=>{const t=i/48000;a[i]=(t<1||t>2)?Math.sin(i/7)*0.4:0});buffers.set('b-edit-check',editBuf);
    const editTrack=project.tracks[0];editTrack.clips.push({id:'c-edit-check',kind:'audio',bufferId:'b-edit-check',start:40,offset:0,dur:3,gainDb:0,muted:false,name:'Silencio',take:null});commit('toma con silencio');
    ui.sel=new Set(['c-edit-check']);stripSilence();const parts=editTrack.clips.filter(c=>c.bufferId==='b-edit-check');
    if(parts.length!==2||!(parts[0].dur<1.3&&parts[1].offset>1.8))throw Error('Quitar silencios: '+JSON.stringify(parts.map(c=>[c.offset,c.dur])));
    undoRedo(false);const whole=project.tracks[0].clips.find(c=>c.id==='c-edit-check');ui.sel=new Set(['c-edit-check']);ui.playBeat=40+0.88/spb();const cutAt=smartCutPoint(whole,ui.playBeat);
    if(!((cutAt-40)*spb()>=1.0&&(cutAt-40)*spb()<1.15))throw Error('Corte inteligente fuera del silencio: '+(cutAt-40)*spb());
    const tracksBefore=project.tracks.length;const copy=duplicateTrack(0);if(project.tracks.length!==tracksBefore+1||project.tracks[1]!==copy||copy.clips.some(c=>project.tracks[0].clips.some(o=>o.id===c.id)))throw Error('⌘D no duplicó la pista');
    toggleHistory(true);const rows=document.querySelectorAll('#historyPanel .history-row');if(rows.length<3||!document.querySelector('#historyPanel .history-row.current'))throw Error('Historial vacío');
    jumpHistory({kind:'start'});if(project.tracks.length!==tracksBefore||project.tracks[0].clips.some(c=>c.bufferId==='b-edit-check'))throw Error('Historial no volvió al inicio');
    jumpHistory({kind:'undone',index:1});if(!project.tracks[0].clips.some(c=>c.id==='c-edit-check'))throw Error('Historial no rehizo');
    jumpHistory({kind:'start'});toggleHistory(false);buffers.delete('b-edit-check');resetHistory();
    // ⌘C abre el compresor (agrega uno si falta) y lo cierra; con texto en foco es copiar. ⌘⇧Q abre y cierra el ecualizador.
    delete project.tracks[0].fx.rig;ui.selTrack=0;toggleCompressor();if(!document.getElementById('rigDialog').open||RigUI.selectedBlock()?.kind!=='studiocomp')throw Error('⌘C no abrió el compresor');
    toggleCompressor();if(document.getElementById('rigDialog').open)throw Error('⌘C no cerró el compresor');
    const probe=document.createElement('input');document.body.append(probe);probe.focus();if(capzuleCopyOrCompressor()!=='native')throw Error('⌘C no copia en un campo de texto');probe.remove();
    toggleEqualizer();if(!PeqUI.isOpen())throw Error('⌘⇧Q no abrió el EQ Capzule');
    document.querySelector('#peqPanel .peq-preset').value='bombo';document.querySelector('#peqPanel .peq-preset').dispatchEvent(new Event('change'));
    if(PeqUI.state().peq.bands.length!==4||document.querySelector('#peqPanel .peq-graph').clientWidth<200)throw Error('EQ Capzule no cargó el preset del bombo');
    undoRedo(false);if((project.tracks[0].fx.peq?.bands||[]).length)throw Error('⌘Z no deshizo el preset del EQ');
    toggleEqualizer();if(PeqUI.isOpen())throw Error('⌘⇧Q no cerró el EQ Capzule');
    // Sonido real del EQ: +6 dB en 1 kHz sube un tono de 1 kHz unos 6 dB; un corte en 200 Hz casi apaga 50 Hz.
    const eqRender=async(peqData,freq)=>{const c=new OfflineAudioContext(1,24000,48000);const t=makeTrack('EQ');t.fx.peq=peqData;const st=buildStrip({ctx:c,live:false,master:c.destination,delayIn:c.createGain(),verbIn:c.createGain()},t);applyStrip({ctx:c,live:false},st,t);const o=c.createOscillator();o.frequency.value=freq;const g=c.createGain();g.gain.value=0.1;o.connect(g);g.connect(st.input);o.start();const out=(await c.startRendering()).getChannelData(0).slice(12000);return 20*Math.log10(Math.sqrt(out.reduce((x,v)=>x+v*v,0)/out.length))};
    const flat1k=await eqRender(null,1000),boost1k=await eqRender({bands:[{type:'bell',model:'clean',freq:1000,gain:6,q:1}]},1000),flat50=await eqRender(null,50),cut50=await eqRender({bands:[{type:'lowcut',model:'clean',freq:200,slope:24,q:0.707}]},50);
    if(Math.abs(boost1k-flat1k-6)>0.5||!(flat50-cut50>40))throw Error('EQ Capzule no suena como dice: '+JSON.stringify({boost:boost1k-flat1k,cut:flat50-cut50}));
    // Un corte Butterworth de 24 dB/oct queda en −3 dB en su frecuencia y sin joroba por encima.
    const pv=new OfflineAudioContext(1,128,48000),cutBand=CapzulePeq.constrain({type:'lowcut',model:'clean',freq:128,slope:24,q:0.707}),cutNodes=peqBandNodes(pv,cutBand);cutNodes.configure(cutBand,(p,v)=>{p.value=v});
    const probeF=new Float32Array([128,160,200,256,400]),mg=new Float32Array(5),phs=new Float32Array(5),cutDb=[0,0,0,0,0];for(const n of cutNodes.nodes){n.getFrequencyResponse(probeF,mg,phs);mg.forEach((v,i)=>cutDb[i]+=20*Math.log10(v))}
    if(Math.abs(cutDb[0]+3)>0.3||Math.max(...cutDb)>0.05)throw Error('Corte del EQ con joroba: '+cutDb.map(v=>v.toFixed(2)));
    const eqCheck={cutAtF:+cutDb[0].toFixed(2),boost1kDb:+(boost1k-flat1k).toFixed(2),lowcut50Db:+(cut50-flat50).toFixed(1)};
    toggleDrums();if(!DrumUI.isOpen())throw Error('⌘B no abrió la Batería Capzule');
    DrumUI.choose('rock8');const tracksBeforeDrums=project.tracks.length,drumTrack=await DrumUI.addToSession(),drumClip=drumTrack.clips[0],drumBuf=buffers.get(drumClip.bufferId);
    let drumPeak=0;for(const v of drumBuf.getChannelData(0))drumPeak=Math.max(drumPeak,Math.abs(v));
    if(project.tracks.length!==tracksBeforeDrums+1||!(drumPeak>0.05)||drumPeak>1||Math.abs(drumBuf.duration-(DrumUI.state().kit.bars*4*60/project.bpm+2))>0.05)throw Error('La batería no se agregó bien: '+JSON.stringify({peak:drumPeak,dur:drumBuf.duration}));
    undoRedo(false);if(project.tracks.length!==tracksBeforeDrums)throw Error('⌘Z no quitó la batería');
    // Kit grabado (si está instalado en este Mac): carga liviana (solo directos, 2 tomas), alterna tomas y graba sin saturar.
    let sampledCheck='no instalado';const kits=await (await fetch('kits/index.json')).json();
    if(kits.some(k=>k.id==='NakedDrums'&&k.installed)){
     const saved=JSON.stringify(DrumUI.state().kit);Object.assign(DrumUI.state().kit,{kit:'NakedDrums',rr:2,mics:{OH:-60,CR:-60,FR:-60,MS:-60,CH:-60}});
     if(!await DrumUI.ensureKit()||DrumUI.state().samples<20)throw Error('No cargó el kit grabado: '+DrumUI.state().samples);
     const realTrack=await DrumUI.addToSession(),realBuf=buffers.get(realTrack.clips[0].bufferId);let realPeak=0;for(const v of realBuf.getChannelData(0))realPeak=Math.max(realPeak,Math.abs(v));
     if(!(realPeak>0.05&&realPeak<=1))throw Error('Kit grabado fuera de rango: '+realPeak);
     sampledCheck={samples:DrumUI.state().samples,peak:+realPeak.toFixed(3)};undoRedo(false);Object.assign(DrumUI.state().kit,JSON.parse(saved));localStorage.setItem('capzule.drumkit',saved);
    }
    toggleDrums();if(DrumUI.isOpen())throw Error('⌘B no cerró la Batería Capzule');
    const drumCheck={peak:+drumPeak.toFixed(3),seconds:+drumBuf.duration.toFixed(2),sampled:sampledCheck};
    delete project.tracks[0].fx.rig;resetHistory();
    const editCheck={shortcuts:true,silenceParts:parts.length,smartCutSec:+((cutAt-40)*spb()).toFixed(3),duplicated:true,history:rows.length};
    // Rig: audio real por amplificador, gabinete y gate; un IR propio; y la ventana aplicando un preset.
    const rigRender=async(rigData,withNoise)=>{const c=new OfflineAudioContext(2,48000,48000);await rigPrepare(c);const t=makeTrack('Rig');t.fx.rig=rigData;const st=buildStrip({ctx:c,live:false,master:c.destination,delayIn:c.createGain(),verbIn:c.createGain()},t);const b=c.createBuffer(1,48000,48000),d=b.getChannelData(0);let seed=3;for(let i=0;i<48000;i++){seed=(seed*16807)%2147483647;d[i]=i<19200?Math.sin(i*2*Math.PI*196/48000)*0.3*Math.exp(-i/16000):withNoise?(seed/2147483647-0.5)*2e-4:0}const src=c.createBufferSource();src.buffer=b;src.connect(st.input);src.start();const out=(await c.startRendering()).getChannelData(0);const rms=(a,z)=>Math.sqrt(out.slice(a,z).reduce((x,v)=>x+v*v,0)/(z-a));return {peak:out.reduce((m,v)=>Math.max(m,Math.abs(v)),0),tail:rms(38400,48000),finite:out.every(Number.isFinite)}};
    const noGate=CapzuleRig.emptyRig('voice');noGate.racks=[null,null];const withGate=CapzuleRig.emptyRig('voice');withGate.racks=[null,null];withGate.stomps[0]=CapzuleRig.makeBlock('stomp','gate');
    const loud=await rigRender(noGate,true),gated=await rigRender(withGate,true),ballad=await rigRender(CapzuleRig.preset('bajorock'),false);
    if(!loud.finite||!gated.finite||!ballad.finite||ballad.peak<0.05||ballad.peak>1||loud.peak>1)throw Error('Rig: salida fuera de rango '+JSON.stringify({loud,ballad}));
    if(!(gated.tail<loud.tail/10))throw Error('Rig: la puerta de ruido no cierra '+JSON.stringify({loud:loud.tail,gated:gated.tail}));
    const irBuffer=new AudioBuffer({length:2400,numberOfChannels:1,sampleRate:48000});irBuffer.getChannelData(0)[0]=1;irBuffer.getChannelData(0)[300]=-0.4;buffers.set('b-rig-check',irBuffer);
    const irRig=CapzuleRig.emptyRig('guitar');irRig.cab={...irRig.cab,kind:'ir',ir:{bufferId:'b-rig-check',name:'check'}};const irOut=await rigRender(irRig,false);buffers.delete('b-rig-check');if(!(irOut.peak>0.05)||!irOut.finite)throw Error('Rig: el IR no suena');
    const savedRigTrackName=selectedTrack().name;selectedTrack().name='Pista 1';
    delete selectedTrack().fx.rig;openRig();if(document.querySelector('#rigInstruments button.active')?.dataset.instrument!=='voice')throw Error('Efectos no parte en Voz');document.querySelector('#rigInstruments [data-instrument=guitar]').click();const presetSelect=document.getElementById('rigPreset'),ampSelect=document.querySelector('#rigDialog .amp-model-select');ampSelect.value='cali';ampSelect.dispatchEvent(new Event('change'));
    if(selectedTrack().fx.rig?.amp.kind!=='cali'||document.querySelectorAll('#rigChain .rig-node').length!==8||!document.querySelector('#rigStage .rig-knob'))throw Error('Ventana del Rig no aplicó el preset');
    // Secciones por instrumento: la pestaña Voz rearma la cadena sin amplificador, su preset suena y ⌘Z vuelve a la guitarra.
    document.querySelector('#rigInstruments [data-instrument=voice]').click();
    if(selectedTrack().fx.rig?.instrument!=='voice'||document.querySelectorAll('#rigChain .rig-node').length!==6||document.querySelector('#rigChain .slot-amp'))throw Error('La sección Voz no rearmó la cadena');
    presetSelect.value='b:vozrock';presetSelect.dispatchEvent(new Event('change'));if(!document.querySelector('#rigStage .rig-studio')&&!document.querySelector('#rigStage .rig-knob'))throw Error('Voz sin procesadores');
    document.querySelector('#rigChain .slot-stomp:nth-of-type(3)')?.click();
    // La × quita un equipo; en el espacio vacío las tarjetas agregan otro; ⌘Z dentro del panel deshace.
    const firstKind=selectedTrack().fx.rig.stomps[0].kind;document.querySelector('#rigChain .rig-node-remove').click();if(selectedTrack().fx.rig.stomps[0])throw Error('La × no quitó el equipo');
    document.querySelectorAll('#rigChain .slot-stomp')[0].click();const picks=document.querySelectorAll('#rigStage .rig-pick');if(!picks.length)throw Error('El espacio vacío no muestra tarjetas');picks[0].click();
    if(!selectedTrack().fx.rig.stomps[0])throw Error('La tarjeta no agregó el equipo');
    document.getElementById('rigDialog').dispatchEvent(new KeyboardEvent('keydown',{key:'z',metaKey:true,bubbles:true,cancelable:true}));if(selectedTrack().fx.rig.stomps[0])throw Error('⌘Z en Efectos no deshizo');
    undoRedo(false);if(selectedTrack().fx.rig.stomps[0]?.kind!==firstKind)throw Error('Deshacer no devolvió el equipo quitado');
    undoRedo(false);undoRedo(false);if(selectedTrack().fx.rig?.instrument!=='guitar')throw Error('Deshacer no volvió a la guitarra');
    // Compresor de estudio: con umbral bajo y ratio alto el pico baja; sin compensación automática no sube el volumen.
    const dryVoice=CapzuleRig.emptyRig('voice'),compVoice=CapzuleRig.emptyRig('voice');compVoice.stomps[0]=CapzuleRig.makeBlock('stomp','studiocomp',{threshold:-30,ratio:10,attack:1,auto:0});
    const dryOut=await rigRender(dryVoice,false),compOut=await rigRender(compVoice,false);if(!compOut.finite||!(compOut.peak<dryOut.peak*0.6)||compOut.peak<0.01)throw Error('El compresor no comprime: '+JSON.stringify({dry:dryOut.peak,comp:compOut.peak}));
    const fetBass=CapzuleRig.emptyRig('voice');fetBass.stomps[0]=CapzuleRig.makeBlock('stomp','fet',{input:8,output:5,ratio:4});const fetOut=await rigRender(fetBass,false);if(!fetOut.finite||fetOut.peak>1||fetOut.peak<0.01)throw Error('Compresor FET fuera de rango: '+JSON.stringify(fetOut));
    const instrumentPeaks={};for(const p of CapzuleRig.PRESETS.filter(p=>p.instrument)){const r=await rigRender(CapzuleRig.preset(p.id),false);if(!r.finite||r.peak<0.02||r.peak>1)throw Error('Efectos '+p.id+' fuera de rango: '+JSON.stringify(r));instrumentPeaks[p.id]=+r.peak.toFixed(3)}
    selectedTrack().name=savedRigTrackName;document.getElementById('rigDialog').close();delete selectedTrack().fx.rig;refreshAll();
    // Clips: degradado del color de la pista y onda en tono profundo dibujada sobre un audio real.
    const waveBuffer=new AudioBuffer({length:96000,numberOfChannels:1,sampleRate:48000});waveBuffer.getChannelData(0).forEach((_,i,a)=>a[i]=Math.sin(i/9)*0.6*Math.exp(-(i%24000)/9000));buffers.set('b-wave-check',waveBuffer);
    project.tracks[0].clips.push({id:'c-wave-check',kind:'audio',bufferId:'b-wave-check',start:0,offset:0,dur:2,gainDb:0,muted:false,name:'Onda',take:null});refreshAll();await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const waveClip=document.querySelector('[data-clip="c-wave-check"]'),waveCanvas=waveClip?.querySelector('canvas'),wavePixels=waveCanvas?.getContext('2d').getImageData(0,0,waveCanvas.width,waveCanvas.height).data||[];let wavePixelCount=0;for(let i=0;i<wavePixels.length;i+=4)if(wavePixels[i+3]>200)wavePixelCount++;
    const clipGradient=waveClip?.style.background.includes('gradient');project.tracks[0].clips=project.tracks[0].clips.filter(c=>c.id!=='c-wave-check');buffers.delete('b-wave-check');peaksCache.delete('b-wave-check');refreshAll();
    if(!clipGradient||wavePixelCount<200)throw Error('Clip sin degradado u onda: '+wavePixelCount);
    // Grabar: parte de inmediato (sin cuenta previa) y dibuja el clip en vivo mientras graba.
    const realEnsure2=ensureInput,realRecNode=A?.recNode;let recLive;
    try{
     ensureInput=async()=>{const e=ensureLive();if(!e.input){e.input=e.ctx.createGain();e.inputMeter=e.ctx.createAnalyser();const osc=e.ctx.createOscillator();osc.connect(e.input);e.input.connect(e.inputMeter);osc.start()}e.recNode={port:{postMessage(){}},disconnect(){}};return true};
     project.tracks[0].arm=true;await startRecording();const startDelay=T.rec.t0-A.ctx.currentTime;
     await new Promise(resolve=>setTimeout(resolve,500));const live=document.querySelector('.recording-live'),liveWidth=live?parseFloat(live.style.width):0;
     stopTransport(true);T.pendingRec=null;await new Promise(resolve=>setTimeout(resolve,150));
     recLive={startDelay:+startDelay.toFixed(3),liveWidth:Math.round(liveWidth),removed:!document.querySelector('.recording-live')};
     if(startDelay>0.2||liveWidth<6||!recLive.removed)throw Error('Grabación en vivo: '+JSON.stringify(recLive));
    }finally{ensureInput=realEnsure2;project.tracks[0].arm=false;if(A&&realRecNode)A.recNode=realRecNode}
    // Regla: tres modos, la canción llena la vista y el zoom de trackpad cambia la escala.
    const rulerSelect=document.getElementById('rulerMode');if(!rulerSelect)throw Error('Falta el selector de regla');
    for(const mode of ['time','both','bars']){rulerSelect.value=mode;rulerSelect.dispatchEvent(new Event('change'))}
    const viewArea=document.getElementById('timelineScrollArea'),fills=songBeats()*ui.pxPerBeat>=viewArea.clientWidth;const pxBefore=ui.pxPerBeat;
    viewArea.dispatchEvent(new WheelEvent('wheel',{deltaY:40,ctrlKey:true,clientX:viewArea.getBoundingClientRect().left+100,bubbles:true,cancelable:true}));await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const zoomed=ui.pxPerBeat<pxBefore;ui.pxPerBeat=pxBefore;renderLanes();drawRuler();
    if(!fills||!zoomed||rulerTime(75,15)!=='1:15'||rulerTime(3725,5)!=='1:02:05'||rulerTime(1.5,0.5)!=='0:01.5')throw Error('Regla: '+JSON.stringify({fills,zoomed,t:rulerTime(75,15)}));
    // Capsule Mastering 2.1.4: diálogo de audio (.wav/.mp3), Mezcla Inteligente (con ⌘Z) y Masterización (Apple Music / Vinilo / CD).
    if(typeof handleDroppedFiles!=='function'||ensureAudioDropDialog()?.id!=='audioDropChoiceDialog'||!document.getElementById('btnOpenMastering')||typeof runSmartMix!=='function'||typeof openMastering!=='function'||!window.CapzuleSmartMix||!window.CapzuleMastering||typeof CapzuleMedia?.videoSegments!=='function')throw Error('Faltan módulos de Capsule Mastering 2.1.4');
    resetHistory();const smBuf=new AudioBuffer({length:48000,numberOfChannels:1,sampleRate:48000});smBuf.getChannelData(0).forEach((_,i,a)=>{a[i]=Math.sin(i*2*Math.PI*220/48000)*0.18});buffers.set('b-sm-check',smBuf);
    const smTrack=makeTrack('Voz principal');smTrack.clips.push({id:'c-sm-check',kind:'audio',bufferId:'b-sm-check',start:0,offset:0,dur:1,gainDb:0,muted:false,name:'Toma',take:null});project.tracks.push(smTrack);commit('pista prueba mezcla');
    await runSmartMix();if(!document.getElementById('smartMixDialog')?.open||smTrack.fx.driveOn||smTrack.fx.drive!==0||!(smTrack.fx.hpf>=70))throw Error('Mezcla Inteligente falló');document.getElementById('smartMixDialog').close();
    await openMastering();if(!document.getElementById('masteringDialog')?.open)throw Error('Consola de Masterización no abrió');document.getElementById('masteringDialog').close();
    if(typeof openCapzuleCover!=='function'||!window.CapzuleCover||typeof CapzuleMedia?.parseMidiSession!=='function'||typeof CapzuleScore?.parseMidi!=='function')throw Error('Faltan Capzule Cover o MIDI');
    openCapzuleCover();if(!document.getElementById('coverDialog')?.open)throw Error('Capzule Cover no abrió');document.getElementById('coverDialog').close();
    undoRedo(false);undoRedo(false);buffers.delete('b-sm-check');peaksCache.delete('b-sm-check');refreshAll();
    const measured=strip.eq[3].frequency.value;
    return {version:'2.5.0',localLogin:true,secureContext:isSecureContext,audioWorklet:true,offlineWavBytes:wav.size,analysisWorker:true,staleProposalRejected:true,proposalUndo:true,monoRouting:true,sidebarControls:true,channelNavigation:true,channelControlUndo:true,capaCapture:capaFrames,capa:capaResult,mixer:{strips:project.tracks.length+1,height:mixerHeight},score:{frets,scheduledNotes:practice.sources},clips:{wavePixels:wavePixelCount},recording:recLive,ruler:{fills,zoomed},editing:editCheck,eq:eqCheck,drums:drumCheck,smartMix:true,mastering:true,rig:{balladPeak:+ballad.peak.toFixed(3),noiseTailDb:+(20*Math.log10(loud.tail)).toFixed(1),gatedTailDb:+(20*Math.log10(gated.tail+1e-12)).toFixed(1),irPeak:+irOut.peak.toFixed(3),instruments:instrumentPeaks,compressor:{dry:+dryOut.peak.toFixed(3),compressed:+compOut.peak.toFixed(3),fetAll:+fetOut.peak.toFixed(3)}},pedals:5,persistence:restored,parametricFrequency:measured,tracks:project.tracks.length};
  })()`,true);
  const widths=[];window.showInactive();
  for(const width of [1000,1280,1440]){
    window.setContentSize(width,760);await new Promise(resolve=>setTimeout(resolve,180));
    const layout=await window.webContents.executeJavaScript(`new Promise(resolve=>setTimeout(()=>{const pb=document.getElementById('desktopPedalboard');if(pb&&pb.hidden)togglePedalboard();const header=document.querySelector('header.desktop-transport'),r=header.getBoundingClientRect();const ids=['btnRewind','btnStop','btnPlay','btnRecord','btnLoop','btnMetronome','bpmInput','desktopAudio','btnLiveMic','transportMore','masterVolume','btnOpenMastering','btnOpenCoverBar'].filter(id=>{const el=document.getElementById(id);return el&&el.offsetWidth>0});const outside=ids.filter(id=>{const b=document.getElementById(id).getBoundingClientRect();return b.left<r.left||b.right>r.right||b.top<r.top||b.bottom>r.bottom});const logo=header.querySelector('.logo'),brand=header.querySelector('.brand-mark'),logoBox=logo.getBoundingClientRect(),brandBox=brand.getBoundingClientRect();const logoClipped=logoBox.left<r.left||logoBox.right>r.right||logo.scrollWidth>logo.clientWidth+1||brandBox.left<logoBox.left;const pc=document.getElementById('pedalCards');const pedalOverflow=innerWidth>=1280&&Boolean(pc&&pc.offsetWidth>0&&pc.scrollWidth>pc.clientWidth+1);const pedalSubtitleTruncated=[...document.querySelectorAll('#pedalCards .fx-title small')].some(e=>e.offsetWidth>0&&e.scrollWidth>e.clientWidth+1);const row=document.querySelector('.track-header-row'),rowBox=row.getBoundingClientRect();const clipped=[...row.querySelectorAll('button,input,select')].some(e=>{const b=e.getBoundingClientRect();return b.left<rowBox.left||b.right>rowBox.right||b.top<rowBox.top||b.bottom>rowBox.bottom});resolve({width:innerWidth,height:r.height,overflow:header.scrollWidth>header.clientWidth,outside,logoClipped,pedalOverflow,pedalSubtitleTruncated,sidebarClipped:clipped})},60))`);
    if(layout.width!==width||layout.height!==68||layout.overflow||layout.outside.length||layout.logoClipped||layout.pedalOverflow||layout.pedalSubtitleTruncated||layout.sidebarClipped)throw Error('Transporte o pedalera fuera de límites: '+JSON.stringify(layout));widths.push(layout.width);
    const channelLayout=await window.webContents.executeJavaScript(`(()=>{openGear('tab-studio-fx',true);const viewport=document.querySelector('.gear-viewport'),checks=[];for(const key of ['level','eq','drive','space','assistant']){selectChannelPage(key);const page=document.getElementById('channel-'+key);const bounds=viewport.getBoundingClientRect();checks.push({key,overflow:viewport.scrollWidth>viewport.clientWidth+1,outside:[...page.querySelectorAll('input,button,textarea,select')].filter(e=>e.offsetWidth>0).some(e=>{const r=e.getBoundingClientRect();return r.left<bounds.left||r.right>bounds.right})})}selectChannelPage('eq');document.getElementById('gearSection').classList.add('is-closed');return checks})()`);
    if(channelLayout.some(check=>check.overflow||check.outside))throw Error('Panel de sonido fuera de límites: '+JSON.stringify(channelLayout));
  }
  // Verificación de ventanas modales centradas y diseño responsive Tablet (768 px) y Móvil (390 px).
  window.setContentSize(1280,760);await new Promise(resolve=>setTimeout(resolve,140));
  const modalCheck=await window.webContents.executeJavaScript(`(async()=>{openCapzuleCover();const cr=document.getElementById('coverDialog').getBoundingClientRect();const cOk=cr.width>=880&&Math.abs((cr.left+cr.right)/2-innerWidth/2)<20&&Math.abs((cr.top+cr.bottom)/2-innerHeight/2)<20;document.getElementById('coverDialog').close();await openMastering();const mr=document.getElementById('masteringDialog').getBoundingClientRect();const mOk=mr.width>=820&&Math.abs((mr.left+mr.right)/2-innerWidth/2)<20&&Math.abs((mr.top+mr.bottom)/2-innerHeight/2)<20;document.getElementById('masteringDialog').close();return {cOk,mOk,coverWidth:Math.round(cr.width),masterWidth:Math.round(mr.width)}})()`);
  if(!modalCheck.cOk||!modalCheck.mOk)throw Error('Diálogos descentrados o estrechos: '+JSON.stringify(modalCheck));
  for(const rWidth of [768,390]){
    window.setContentSize(rWidth,760);await new Promise(resolve=>setTimeout(resolve,160));
    const resp=await window.webContents.executeJavaScript(`new Promise(resolve=>setTimeout(()=>{openGear('tab-studio-fx',true);selectChannelPage('eq');const h=document.querySelector('header.desktop-transport'),af=document.querySelector('.arrange-frame'),pb=document.getElementById('desktopPedalboard');const sliced=h.scrollHeight>h.clientHeight+3||h.scrollWidth>h.clientWidth+2;const crushed=af.getBoundingClientRect().height<120;const bothDocks=!pb.hidden&&!document.getElementById('gearSection').classList.contains('is-closed');document.getElementById('gearSection').classList.add('is-closed');togglePedalboard();resolve({width:innerWidth,sliced,crushed,bothDocks,switcher:!!document.getElementById('pedalsDockToggle')})},60))`);
    if(resp.width!==rWidth||resp.sliced||resp.crushed||resp.bothDocks||!resp.switcher)throw Error('Fallo responsive en '+rWidth+'px: '+JSON.stringify(resp));
  }
  result.responsiveWidths=[768,390];result.modalCheck=modalCheck;
  result.transportWidths=widths;console.log('CAPZULE_DESKTOP_CHECK',JSON.stringify(result));app.exit(0);
 }catch(error){console.error('CAPZULE_DESKTOP_CHECK_FAILED',error);app.exit(1)}
}

async function runSupersonicChecks(window){
 const watchdog=setTimeout(()=>{console.error('CAPZULE_SUPERSONIC_CHECK timeout');app.exit(1)},30000);watchdog.unref();
 try{
  await new Promise((resolve,reject)=>{window.webContents.once('did-finish-load',resolve);window.webContents.once('did-fail-load',(_e,code,desc)=>reject(Error(`${code}: ${desc}`)))});
  console.log('CAPZULE_SUPERSONIC_CHECK: se simulan fallos de carga y exportación para verificar el respaldo');
  const result=await window.webContents.executeJavaScript(`(async()=>{
   await desktopReady;
   const makeRig=changes=>{const rig=CapzuleRig.emptyRig('guitar');rig.amp=CapzuleRig.makeBlock('amp','supersonic',{reverb:0,...changes});rig.cab.on=false;return rig};
   const render=async(rig,rate=48000)=>{
    const ctx=new OfflineAudioContext(2,rate/2,rate);
    await rigPrepare(ctx);await rigPrepareProjectAmps(ctx,[{fx:{rig}}]);
    const track=makeTrack('Super-Sonic prueba');track.fx.rig=rig;
    const strip=buildStrip({ctx,live:false,master:ctx.destination,delayIn:ctx.createGain(),verbIn:ctx.createGain()},track);
    const block=strip.rigBlocks.find(item=>item.block.kind==='supersonic');
    const cpp=block?.built.input instanceof AudioWorkletNode;
    const buffer=ctx.createBuffer(1,rate/2,rate),data=buffer.getChannelData(0);
    for(let i=0;i<data.length;i++)data[i]=0.1*Math.sin(i*2*Math.PI*196/rate);
    const source=ctx.createBufferSource();source.buffer=buffer;source.connect(strip.input);source.start();
    const rendered=await ctx.startRendering();await new Promise(resolve=>setTimeout(resolve,0));
    if(rigSupersonicFailures.has(ctx))throw rigSupersonicFailures.get(ctx);
    const left=rendered.getChannelData(0),right=rendered.getChannelData(1);
    const rms=data=>Math.sqrt(data.slice(data.length/2).reduce((sum,value)=>sum+value*value,0)/(data.length/2));
    return {cpp,level:rms(left),right:rms(right),peak:left.reduce((m,v)=>Math.max(m,Math.abs(v)),0),finite:left.every(Number.isFinite)&&right.every(Number.isFinite)};
   };
   const vintage=await render(makeRig({})),burn=await render(makeRig({channel:1})),zero=await render(makeRig({vintageVolume:0}));
   const bypassRig=makeRig({});bypassRig.amp.on=false;const bypass=await render(bypassRig);
   const cabinetRig=makeRig({reverb:4});cabinetRig.cab.on=true;const cabinet=await render(cabinetRig);
   const rate441=await render(makeRig({}),44100),rate96=await render(makeRig({}),96000);
   if(!vintage.cpp||!burn.cpp||!cabinet.cpp||bypass.cpp||!vintage.finite||!burn.finite||!cabinet.finite||!rate441.finite||!rate96.finite||
      vintage.peak<0.05||burn.peak<0.05||vintage.peak>1||burn.peak>1||vintage.right<0.02||bypass.level<0.02||
      cabinet.peak<0.02||zero.peak>0.001||Math.abs(vintage.level-burn.level)<0.002)throw Error('Render de amplificador incorrecto: '+JSON.stringify({vintage,burn,zero,bypass,cabinet,rate441,rate96}));

   const savedA=A,savedTracks=project.tracks,savedDrums=project.drums.on,liveCtx=new AudioContext({latencyHint:'interactive'});
   let liveReady=false,liveLevel=0,liveMuted=0,liveFallback=false,exportDifference=0,exportError=false;
   try{
    const liveTrack=makeTrack('Super-Sonic en vivo');liveTrack.fx.rig=makeRig({});project.tracks=[liveTrack];A=null;
    A=buildEngine(liveCtx,true);A.master.disconnect(liveCtx.destination);A.metro.disconnect();
    await rigPrepareSupersonic(liveCtx);await new Promise(resolve=>setTimeout(resolve,0));
    const strip=A.strips.get(liveTrack.id),block=strip.rigBlocks.find(item=>item.block.kind==='supersonic');
    liveReady=strip.rigSignature.includes('·cpp')&&block?.built.input instanceof AudioWorkletNode;
    if(!liveReady)throw Error('El DSP C++ no se activó en vivo');
    const meter=liveCtx.createAnalyser(),silent=liveCtx.createGain(),source=liveCtx.createOscillator(),gain=liveCtx.createGain();
    meter.fftSize=1024;silent.gain.value=0;gain.gain.value=0.1;source.frequency.value=196;
    A.master.connect(meter);meter.connect(silent);silent.connect(liveCtx.destination);source.connect(gain);gain.connect(strip.input);source.start();
    await liveCtx.resume();await new Promise(resolve=>setTimeout(resolve,180));
    const samples=new Float32Array(meter.fftSize),level=()=>{meter.getFloatTimeDomainData(samples);return Math.sqrt(samples.reduce((sum,value)=>sum+value*value,0)/samples.length)};
    liveLevel=level();liveTrack.fx.rig.amp.p.vintageVolume=0;applyStrip(A,strip,liveTrack);await new Promise(resolve=>setTimeout(resolve,180));liveMuted=level();source.stop();
    if(liveLevel<0.02||liveMuted>liveLevel*0.05)throw Error('Los controles no responden en vivo: '+JSON.stringify({liveLevel,liveMuted}));
   }finally{await liveCtx.close();A=savedA;project.tracks=savedTracks}

   const failingCtx=new AudioContext({latencyHint:'interactive'}),compiled=rigSupersonicCompilation;
   try{
    const failingTrack=makeTrack('Super-Sonic sin módulo');failingTrack.fx.rig=makeRig({});project.tracks=[failingTrack];A=null;
    rigSupersonicCompilation=Promise.resolve({});A=buildEngine(failingCtx,true);A.master.disconnect(failingCtx.destination);A.metro.disconnect();
    const deadline=performance.now()+3000;
    while(!rigSupersonicFailures.has(failingCtx)&&performance.now()<deadline)await new Promise(resolve=>setTimeout(resolve,10));
    const strip=A.strips.get(failingTrack.id),block=strip.rigBlocks.find(item=>item.block.kind==='supersonic');
    liveFallback=rigSupersonicFailures.has(failingCtx)&&block?.built.input instanceof GainNode&&document.getElementById('footerStatusText').textContent.includes('modelo anterior');
    if(!liveFallback)throw Error('No se informó el respaldo de audio en vivo');
   }finally{await failingCtx.close();rigSupersonicCompilation=compiled;A=savedA;project.tracks=savedTracks}

   const track=makeTrack('Super-Sonic exportación'),buffer=new AudioBuffer({length:12000,numberOfChannels:1,sampleRate:48000});
   for(let i=0;i<buffer.length;i++)buffer.getChannelData(0)[i]=0.2*Math.sin(i*2*Math.PI*196/48000);
   track.fx.rig=makeRig({});track.clips.push({id:'c-ss-check',kind:'audio',bufferId:'b-ss-check',start:0,offset:0,dur:buffer.duration,gainDb:0,muted:false});
   buffers.set('b-ss-check',buffer);project.tracks=[track];project.drums.on=false;
   try{
    const effected=(await renderMix()).getChannelData(0);track.fx.rig.amp.on=false;
    const dry=(await renderMix()).getChannelData(0);
    for(let i=0;i<buffer.length;i++)exportDifference+=(effected[i]-dry[i])**2;
    exportDifference=Math.sqrt(exportDifference/buffer.length);
    if(!effected.every(Number.isFinite)||exportDifference<0.01)throw Error('La exportación no refleja el amplificador');
    track.fx.rig.amp.on=true;
    const compiled=rigSupersonicCompilation;rigSupersonicCompilation=Promise.resolve({});
    try{await exportMix();exportError=document.getElementById('footerStatusText').textContent.includes('No se pudo exportar')}
    finally{rigSupersonicCompilation=compiled}
    if(!exportError)throw Error('No se informó el error de exportación');
   }finally{project.tracks=savedTracks;project.drums.on=savedDrums;buffers.delete('b-ss-check')}
   return {vintage,burn,bypass,cabinet,rate441,rate96,liveReady,liveLevel,liveMuted,liveFallback,exportDifference,exportError};
  })()`,true);
  console.log('CAPZULE_SUPERSONIC_CHECK',JSON.stringify(result));app.exit(0);
 }catch(error){console.error('CAPZULE_SUPERSONIC_CHECK_FAILED',error);app.exit(1)}
}
