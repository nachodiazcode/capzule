'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),{spawn}=require('node:child_process');
const Core=require('../models/videolyrics-core.js');
function run(binary,args,onProcess,onProgress){return new Promise((resolve,reject)=>{const child=spawn(binary,args,{stdio:['ignore','pipe','pipe']});onProcess?.(child);let out='',err='';child.stdout.on('data',d=>{out+=d;onProgress?.(String(d))});child.stderr.on('data',d=>{err=(err+d).slice(-5000)});child.once('error',reject);child.once('close',code=>code===0?resolve(out):reject(Error(err||'Exportación cancelada')))});}
module.exports=function register({ipcMain,dialog,getWindow}){
 let job=null;
 const authorized=e=>{const win=getWindow();if(!win||e.sender!==win.webContents||!e.senderFrame?.url.startsWith('capzule://studio/'))throw Error('Origen no autorizado');return win};
 ipcMain.handle('capzule-video-cancel',e=>{authorized(e);if(job){job.cancelled=true;job.process?.kill('SIGTERM')}return true});
 ipcMain.handle('capzule-video-export',async(e,payload)=>{
  const win=authorized(e);if(job)throw Error('Ya hay una exportación en curso');
  Core.duration(payload?.duration);const cues=Core.validate(payload?.cues,payload.duration),segments=Core.segments(cues,payload.duration);
  const allowed=[[1920,1080],[1080,1920],[1080,1080],[640,360]];if(!allowed.some(([w,h])=>payload.width===w&&payload.height===h))throw Error('Resolución inválida');
  const audio=Buffer.from(payload.audio||[]);if(!audio.length||audio.length>160*1024*1024)throw Error('Audio vacío o demasiado grande');
  if(!Array.isArray(payload.frames)||payload.frames.length!==segments.length)throw Error('Fotogramas incompletos');
  let bytes=0;const frames=payload.frames.map(value=>{if(typeof value!=='string'||!value.startsWith('data:image/png;base64,'))throw Error('Fotograma inválido');const b=Buffer.from(value.slice(22),'base64');bytes+=b.length;if(bytes>120*1024*1024||b.length<24||b.subarray(0,8).toString('hex')!=='89504e470d0a1a0a'||b.readUInt32BE(16)!==payload.width||b.readUInt32BE(20)!==payload.height)throw Error('Tamaño de fotograma inválido');return b});
  const j={cancelled:false,process:null};job=j;let dir=null;
  try{
   let ffmpeg,ffprobe;for(const prefix of ['/opt/homebrew/bin','/usr/local/bin']){try{await fs.access(path.join(prefix,'ffmpeg'));await fs.access(path.join(prefix,'ffprobe'));ffmpeg=path.join(prefix,'ffmpeg');ffprobe=path.join(prefix,'ffprobe');break}catch{}}
   if(!ffmpeg)throw Error('Se necesita FFmpeg y FFprobe instalados para exportar MP4');
   dir=await fs.mkdtemp(path.join(os.tmpdir(),'capzule-video-'));const input=path.join(dir,'audio.bin');await fs.writeFile(input,audio);
   const metadata=JSON.parse(await run(ffprobe,['-v','error','-show_entries','format=duration:stream=codec_type','-of','json',input],p=>j.process=p));const real=Number(metadata.format?.duration);Core.duration(real);if(!metadata.streams?.some(s=>s.codec_type==='audio')||Math.abs(real-payload.duration)>.25)throw Error('La duración del archivo no coincide con el proyecto de video');
   if(j.cancelled)throw Error('Exportación cancelada');
   const title=String(payload.title||'Capzule Videolyrics').replace(/[\\/:\x00-\x1f]/g,'').slice(0,70);
   const choice=await dialog.showSaveDialog(win,{title:'Exportar videolyrics',defaultPath:title+'.mp4',filters:[{name:'Video MP4',extensions:['mp4']}]});if(choice.canceled||!choice.filePath)return {cancelled:true};
   for(let i=0;i<frames.length;i++){if(j.cancelled)throw Error('Exportación cancelada');await fs.writeFile(path.join(dir,`frame-${i}.png`),frames[i])}
   const lines=['ffconcat version 1.0'];segments.forEach((s,i)=>lines.push(`file frame-${i}.png`,`duration ${(s.end-s.start).toFixed(6)}`));lines.push(`file frame-${frames.length-1}.png`);await fs.writeFile(path.join(dir,'frames.txt'),lines.join('\n'));
   const output=path.join(dir,'result.mp4');await run(ffmpeg,['-y','-v','error','-f','concat','-safe','1','-i',path.join(dir,'frames.txt'),'-i',input,'-map','0:v:0','-map','1:a:0','-t',String(payload.duration),'-r','30','-c:v','libx264','-preset','veryfast','-pix_fmt','yuv420p','-c:a','aac','-b:a','192k','-movflags','+faststart','-progress','pipe:1',output],p=>{j.process=p;if(j.cancelled)p.kill('SIGTERM')},data=>{const matches=[...data.matchAll(/out_time_us=(\d+)/g)];if(matches.length&&!e.sender.isDestroyed())e.sender.send('capzule-video-progress',{fraction:Math.min(1,Number(matches.at(-1)[1])/1e6/payload.duration)})});
   if(j.cancelled)throw Error('Exportación cancelada');await fs.copyFile(output,choice.filePath);return {path:choice.filePath};
  }finally{if(dir)await fs.rm(dir,{recursive:true,force:true});job=null}
 });
};
