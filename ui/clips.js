/* Clips al estilo Cubase con toques de Capzule: relleno plano del color de la pista con un leve degradado y la onda
   en un tono profundo del mismo color, casi a todo el alto; el audio estéreo se ve en dos carriles (L arriba, R abajo). */
const levelCache=new Map();
const MAX_CANVAS_PX=8192;
// Un bitmap de toda la canción estirado en pantalla se ve borroso. Esto recorta el tramo visible y lo pinta a resolución real.
function sharpSlice(fullW,anchorLeft,viewLeft,viewW,ratio){
 const maxPx=7680,dpr=ratio>0?ratio:1;
 fullW=Math.max(4,Math.floor(Number(fullW)||0));
 if(fullW*dpr<=maxPx)return {origin:0,sliceW:fullW,paintRatio:dpr,pad:fullW};
 const view=Math.max(0,Number(viewW)||0),anchor=Number(anchorLeft)||0,left=Number(viewLeft)||0;
 let pad=Math.max(320,view);
 const maxSlice=Math.max(view+8,Math.floor(maxPx/dpr));
 if(view+2*pad>maxSlice)pad=Math.max(48,Math.floor((maxSlice-view)/2));
 const origin=Math.max(0,Math.floor(left-pad-anchor));
 const end=Math.min(fullW,Math.max(origin+4,Math.ceil(left+view+pad-anchor)));
 const sliceW=Math.max(4,end-origin);
 let paintRatio=dpr;
 if(sliceW*paintRatio>maxPx)paintRatio=maxPx/sliceW;
 return {origin,sliceW,paintRatio,pad};
}
function sliceCoversView(slice,anchorLeft,fullW,viewLeft,viewW){
 if(!slice||!(slice.sliceW>0))return false;
 fullW=Math.max(0,Number(fullW)||0);
 const origin=slice.origin||0;
 if(origin<=0.5&&origin+slice.sliceW>=fullW-1)return true;
 const view=Math.max(0,Number(viewW)||0);
 const pad=slice.pad>0?slice.pad:Math.max(0,(slice.sliceW-view)/2);
 const margin=Math.max(32,Math.min(Math.max(48,view*0.3),pad*0.45));
 const left=(Number(anchorLeft)||0)+origin,right=left+slice.sliceW,v0=Number(viewLeft)||0,v1=v0+view;
 return (origin<=0.5||v0>=left+margin)&&(origin+slice.sliceW>=fullW-1||v1<=right-margin);
}
function arrangeView(){
 const area=$('timelineScrollArea');
 return {left:area?area.scrollLeft||0:0,width:area?area.clientWidth||0:0};
}
// Pico y RMS por bloque de PEAK_STEP muestras, para cada canal.
function levelsOf(bufferId,channel){
 const buffer=buffers.get(bufferId);if(!buffer||channel>=buffer.numberOfChannels)return null;
 const key=bufferId+':'+channel,count=Math.ceil(buffer.length/PEAK_STEP),cached=levelCache.get(key);
 if(cached&&cached.peak.length===count)return cached;
 const data=buffer.getChannelData(channel),peak=new Float32Array(count),rms=new Float32Array(count);
 for(let p=0;p<count;p++){let m=0,sum=0;const end=Math.min(data.length,(p+1)*PEAK_STEP);for(let i=p*PEAK_STEP;i<end;i++){const v=data[i];sum+=v*v;if(v>m)m=v;else if(-v>m)m=-v}peak[p]=m;rms[p]=Math.sqrt(sum/Math.max(1,end-p*PEAK_STEP))}
 if(levelCache.size>=64){const oldest=levelCache.keys().next().value;if(oldest)levelCache.delete(oldest)}
 const out={peak,rms};levelCache.set(key,out);return out;
}
function clipShade(hex,amount){
 const n=parseInt(hex.slice(1),16),mix=c=>Math.round(amount>=0?c+(255-c)*amount:c*(1+amount));
 return `rgb(${mix((n>>16)&255)}, ${mix((n>>8)&255)}, ${mix(n&255)})`;
}
function formatClipDisplayTitle(track,clip){
 const badges=[];
 if(clip.take)badges.push(`Toma ${clip.take.number}${clip.muted?' (apagada)':''}`);
 else if(clip.muted)badges.push('(silenciada)');
 else if(clip.cameraAudioMuted)badges.push('(solo imagen)');
 if(clip.gainDb)badges.push(fmtDb(clip.gainDb));
 let baseName=clip.take?'':String(clip.name||'').trim();
 if(baseName){
  const legacyTrackTake=baseName.match(/^Pista\s+\d+\s+(\d+)$/i);
  if(legacyTrackTake){
   baseName=`${track.name} · Toma ${legacyTrackTake[1]}`;
  }else{
   const sameTrackTake=baseName.match(/^(.+?)\s+(\d+)$/);
   if(sameTrackTake&&sameTrackTake[1].trim().toLowerCase()===String(track.name||'').trim().toLowerCase()){
    baseName=`${track.name} · Toma ${sameTrackTake[2]}`;
   }
  }
 }
 return [baseName,...badges].filter(Boolean).join(' · ');
}
const baseClipElement=clipElement;
clipElement=function(track,trackIndex,clip){
 const el=baseClipElement(track,trackIndex,clip),color=clip.muted?'#5a5f66':track.color;
 el.style.background=`radial-gradient(120% 90% at 15% 0%, ${clipShade(color,0.42)} 0%, transparent 55%), linear-gradient(180deg, ${clipShade(color,0.34)} 0%, ${clipShade(color,0.14)} 22%, ${color} 52%, ${clipShade(color,-0.18)} 86%, ${clipShade(color,-0.05)} 100%)`;
 el.style.color=clipShade(color,-0.58);
 el.style.setProperty('--clip-edge',clipShade(color,-0.35));
 el.style.setProperty('--clip-aura',`color-mix(in srgb, ${color} 32%, transparent)`);
 const canvas=el.querySelector('canvas');canvas.dataset.deep=clipShade(color,-0.62);canvas.dataset.edge=clipShade(color,-0.76);
 const tb=el.querySelector('.clip-title-bar');if(tb)tb.textContent=formatClipDisplayTitle(track,clip);
 return el;
};
drawWave=function(canvas,clip,widthPx,ink){
 const width=Math.max(4,Math.floor(widthPx)),height=Math.max(8,ROW-22),ratio=window.devicePixelRatio||1;
 const view=arrangeView(),anchor=(clip.start||0)*(ui?.pxPerBeat||1);
 const slice=sharpSlice(width,anchor,view.left,view.width,ratio);
 const deep=canvas.dataset.deep||ink,edge=canvas.dataset.edge||ink;
 const buffer=clip.kind==='audio'?buffers.get(clip.bufferId):null;
 const wPx=Math.max(4,Math.round(slice.sliceW*slice.paintRatio)),hPx=Math.max(4,Math.round(height*slice.paintRatio));
 const sig=`${clip.bufferId||clip.kind}:${buffer?.length||0}:${clip.gainDb||0}:${clip.offset||0}:${clip.dur||0}:${width}:${slice.origin}:${slice.sliceW}:${wPx}:${height}:${deep}:${edge}:${clip.muted}:${clip.notes?.length||0}`;
 canvas._slice=slice;
 canvas.style.left=`${slice.origin}px`;canvas.style.width=`${slice.sliceW}px`;canvas.style.height=`${height}px`;
 if(canvas._waveSig===sig&&canvas.width===wPx&&canvas.height===hPx)return;
 if(canvas.width!==wPx||canvas.height!==hPx){canvas.width=wPx;canvas.height=hPx;}
 const pen=canvas.getContext('2d');
 pen.setTransform(slice.paintRatio,0,0,slice.paintRatio,0,0);
 pen.clearRect(0,0,slice.sliceW,height);
 if(clip.kind!=='audio'){
  pen.fillStyle='rgba(0,0,0,0.18)';pen.fillRect(0,height/2-0.5,slice.sliceW,1);
  const pxBeat=width/Math.max(0.001,clip.length||1);pen.fillStyle=deep;
  for(const note of clip.notes||[]){
   const beat=note.beat-(clip.noteOffset||0);if(beat<0||beat>=clip.length)continue;
   const x=beat*pxBeat-slice.origin,w=Math.max(2,note.dur*pxBeat-1);
   if(x+w<0||x>slice.sliceW)continue;
   const y=height-6-((Math.log2(note.freq/70)/3.5)*(height-12));
   pen.fillRect(x,clamp(y,2,height-4),w,3);
  }
  canvas._waveSig=sig;
  return;
 }
 if(!buffer)return;
 const cols=Math.min(slice.sliceW,Math.max(4,Math.round(wPx/slice.paintRatio))),colW=slice.sliceW/cols;
 const lanes=Math.min(2,buffer.numberOfChannels),laneH=height/lanes,g=dbToGain(clip.gainDb||0);
 const sliceDur=clip.dur*(slice.sliceW/width),secondsPerCol=sliceDur/cols,t0=(clip.offset||0)+(slice.origin/width)*clip.dur;
 for(let lane=0;lane<lanes;lane++){
  const levels=levelsOf(clip.bufferId,lane);if(!levels)continue;
  const mid=laneH*lane+laneH/2,half=laneH*0.47,peak=new Float32Array(cols),body=new Float32Array(cols);
  for(let x=0;x<cols;x++){
   const p0=Math.floor(((t0+x*secondsPerCol)*buffer.sampleRate)/PEAK_STEP),p1=Math.max(p0+1,Math.floor(((t0+(x+1)*secondsPerCol)*buffer.sampleRate)/PEAK_STEP));
   let m=0,r=0,n=0;for(let p=p0;p<p1&&p<levels.peak.length;p++){if(levels.peak[p]>m)m=levels.peak[p];r+=levels.rms[p]*levels.rms[p];n++}
   peak[x]=Math.max(0.5,Math.min(1,m*g)*half);body[x]=Math.min(peak[x],Math.min(1,Math.sqrt(r/Math.max(1,n))*g*1.4)*half);
  }
  const shape=values=>{pen.beginPath();pen.moveTo(0,mid-values[0]);for(let x=1;x<cols;x++)pen.lineTo((x+0.5)*colW,mid-values[x]);for(let x=cols-1;x>=0;x--)pen.lineTo((x+0.5)*colW,mid+values[x]);pen.closePath()};
  pen.fillStyle=edge;pen.globalAlpha=0.55;pen.fillRect(0,mid-0.5,slice.sliceW,1);
  shape(peak);pen.globalAlpha=0.62;pen.fillStyle=deep;pen.fill();
  shape(body);pen.globalAlpha=0.95;pen.fillStyle=deep;pen.fill();pen.lineWidth=0.75;pen.strokeStyle=edge;pen.globalAlpha=0.5;pen.stroke();pen.globalAlpha=1;
  if(lanes>1&&lane===0){pen.fillStyle='rgba(0,0,0,0.12)';pen.fillRect(0,laneH-0.5,slice.sliceW,1)}
 }
 canvas._waveSig=sig;
};
function refreshVisibleWaves(){
 const view=arrangeView();
 for(const track of project.tracks){
  for(const clip of track.clips){
   const cached=clipDomMap.get(clip.id);
   if(!cached?.canvas||!cached.el?.isConnected)continue;
   const widthPx=Math.max(6,clipBeats(clip)*ui.pxPerBeat),fullW=Math.max(4,Math.floor(widthPx));
   const anchor=clip.start*ui.pxPerBeat;
   if(anchor+fullW<view.left-480||anchor>view.left+view.width+480)continue;
   if(sliceCoversView(cached.canvas._slice,anchor,fullW,view.left,view.width))continue;
   drawWave(cached.canvas,clip,widthPx,cached.el.style.color);
  }
 }
}
// Pistas: cada cabecera y su carril reciben el color de la pista como variable CSS (--track-color).
function paintTrackColors(){
 document.querySelectorAll('#trackHeadersList .track-header-row').forEach((row,i)=>{const t=project.tracks[i];if(t)row.style.setProperty('--track-color',t.color)});
 document.querySelectorAll('.track-lane-row').forEach((row,i)=>{const t=project.tracks[i];if(t)row.style.setProperty('--track-color',t.color)});
}
const baseRenderTracks=renderTracks;
renderTracks=function(){baseRenderTracks();paintTrackColors()};

const clipDomMap=new Map();
function pruneClipDomMap(activeClipIds){for(const cid of clipDomMap.keys()){if(!activeClipIds.has(cid))clipDomMap.delete(cid)}}

renderLanes=function(){
 const lanes=$('trackLanesList');if(!lanes)return;
 const width=songBeats()*ui.pxPerBeat;
 const grid=$('timelineGrid');
 if(grid){grid.style.minWidth=`${width}px`;grid.style.setProperty('--beat',`${ui.pxPerBeat}px`)}
 const totalClips=project.tracks.reduce((sum,track)=>sum+track.clips.length,0);
 const emptyBanner=$('arrangeEmpty');
 if(emptyBanner)emptyBanner.classList.toggle('hidden',totalClips>0);

 const activeClipIds=new Set();
 const existingLanes=Array.from(lanes.children).filter(el=>el.classList.contains('track-lane-row'));

 project.tracks.forEach((track,index)=>{
  let lane=existingLanes[index];
  if(!lane){
   lane=document.createElement('div');
   lane.className=`track-lane-row${index===ui.selTrack?' selected':''}`;
   lane.addEventListener('pointerdown',event=>{
    if(event.target.closest('.audio-clip, .mobile-track-rail')||event.button!==0)return;
    const curIndex=clamp(Number(lane.dataset.track??index)||0,0,project.tracks.length-1);
    if(typeof window.__capzuleMobileLanePointerDown==='function'&&window.__capzuleMobileLanePointerDown(event,lane,curIndex))return;
    if(typeof selectTrack==='function')selectTrack(curIndex);
    else{ui.selTrack=curIndex;renderTracks();renderRack()}
    ui.sel.clear();
    seek(snap(event.offsetX/ui.pxPerBeat,event.shiftKey));
    renderLanes();
   });
   lane.addEventListener('dragover',event=>{event.preventDefault();lane.classList.add('drop')});
   lane.addEventListener('dragleave',()=>lane.classList.remove('drop'));
   lane.addEventListener('drop',event=>{
    event.preventDefault();
    lane.classList.remove('drop');
    const files=[...event.dataTransfer.files].filter(file=>file.type.startsWith('audio/')||file.type.startsWith('video/')||/\.(wav|aiff?|mp3|m4a|aac|caf|opus|flac|ogg|webm|mp4|m4v|mov|mkv|mid|midi)$/i.test(file.name));
    if(!files.length)return;
    const dropBeat=snap(event.offsetX/ui.pxPerBeat,event.shiftKey);
    if(typeof handleDroppedFiles==='function')handleDroppedFiles(files,index,dropBeat);
    else importFiles(files,index,dropBeat);
   });
   lanes.appendChild(lane);
  }
  lane.dataset.track=String(index);
  lane.dataset.trackId=track.id;
  const isSelected=index===ui.selTrack;
  if(lane.classList.contains('selected')!==isSelected)lane.classList.toggle('selected',isSelected);
  if(lane.style.width!==`${width}px`)lane.style.width=`${width}px`;
  lane.style.setProperty('--track-color',track.color);

  const ordered=[...track.clips].sort((a,b)=>(a.muted===b.muted?0:a.muted?-1:1));
  const laneClipIds=new Set(ordered.map(c=>c.id));

  Array.from(lane.querySelectorAll('.audio-clip:not(.recording-live)')).forEach(el=>{
   if(!laneClipIds.has(el.dataset.clip))el.remove();
  });

  for(const clip of ordered){
   activeClipIds.add(clip.id);
   let cached=clipDomMap.get(clip.id);
   const widthPx=Math.max(6,clipBeats(clip)*ui.pxPerBeat);
   const leftPx=clip.start*ui.pxPerBeat;
   const isSel=ui.sel.has(clip.id);

   if(!cached||!cached.el.isConnected||cached.trackId!==track.id){
    const el=clipElement(track,index,clip);
    lane.appendChild(el);
    const canvas=el.querySelector('canvas');
    clipDomMap.set(clip.id,{el,canvas,trackId:track.id});
    if(canvas)drawWave(canvas,clip,widthPx,el.style.color);
   }else{
    const el=cached.el;
    if(el.parentElement!==lane)lane.appendChild(el);
    const leftStr=`${leftPx}px`,widthStr=`${widthPx}px`;
    if(el.style.left!==leftStr)el.style.left=leftStr;
    if(el.style.width!==widthStr)el.style.width=widthStr;
    if(el.classList.contains('selected')!==isSel)el.classList.toggle('selected',isSel);
    const isMuted=Boolean(clip.muted);
    if(el.classList.contains('muted')!==isMuted)el.classList.toggle('muted',isMuted);

    const newTitle=formatClipDisplayTitle(track,clip);
    const titleEl=el.querySelector('.clip-title-bar');
    if(titleEl&&titleEl.textContent!==newTitle)titleEl.textContent=newTitle;

    if(cached.canvas){
     drawWave(cached.canvas,clip,widthPx,el.style.color);
    }
   }
  }
 });

 while(lanes.children.length>project.tracks.length){
  lanes.removeChild(lanes.lastChild);
 }
 pruneClipDomMap(activeClipIds);
 paintCycleShade();
 paintPlayhead();
 if(typeof paintSongEnd==='function')paintSongEnd();
};
// Grabación en vivo: mientras grabas, un clip crece en cada pista armada con la onda que entra por la interfaz.
// Optimizado con buffers tipados planos, límite de textura GPU y refresco a ~20 FPS para grabar 2+ pistas sin calentar la RAM.
const liveRec={raf:0,lastAt:0,tracks:new Map()};
function liveRecPushPeak(item,beat,val){
 if(item.len>=item.beats.length){
  const nextCap=item.beats.length*2;
  const nb=new Float32Array(nextCap),nv=new Float32Array(nextCap);
  nb.set(item.beats);nv.set(item.vals);
  item.beats=nb;item.vals=nv;
 }
 item.beats[item.len]=beat;
 item.vals[item.len]=val;
 item.len++;
}
function liveRecStop(){
 cancelAnimationFrame(liveRec.raf);
 liveRec.raf=0;liveRec.lastAt=0;
 for(const item of liveRec.tracks.values()){try{item.el?.remove()}catch{}}
 document.querySelectorAll('.audio-clip.recording-live').forEach(el=>el.remove());
 liveRec.tracks.clear();
}
function liveRecFrame(now=0){
 const rec=T.rec;
 if(!T.recording||!rec||!A){liveRecStop();return}
 liveRec.raf=requestAnimationFrame(liveRecFrame);
 if(now&&now-liveRec.lastAt<48)return;
 liveRec.lastAt=now||performance.now();
 const targets=rec.targets||(rec.trackId?[{id:rec.trackId}]:[]);
 const curPass=(rec.passes&&rec.passes.length)?rec.passes[rec.passes.length-1]:{time:rec.t0,beat:rec.beat};
 const px=ui.pxPerBeat,secPerBeat=spb(),elapsed=(A.ctx.currentTime-curPass.time)/secPerBeat;
 const height=ROW-22,ratio=window.devicePixelRatio||1,mid=height/2,half=height*0.47;
 const laneRows=$('trackLanesList')?.children;
 for(const target of targets){
  const index=project.tracks.findIndex(t=>t.id===target.id);
  if(index<0)continue;
  const lane=laneRows?laneRows[index]:document.querySelectorAll('.track-lane-row')[index],track=project.tracks[index];
  if(!lane||!track)continue;
  let item=liveRec.tracks.get(target.id);
  if(!item||!item.el||!item.el.isConnected){
   item?.el?.remove();const el=document.createElement('div');el.className='audio-clip recording-live';
   const color=track.color;
   el.style.background=`radial-gradient(120% 90% at 15% 0%, ${clipShade(color,0.42)} 0%, transparent 55%), linear-gradient(180deg, ${clipShade(color,0.34)} 0%, ${clipShade(color,0.14)} 22%, ${color} 52%, ${clipShade(color,-0.18)} 86%, ${clipShade(color,-0.05)} 100%)`;
   el.style.setProperty('--clip-edge',clipShade(color,-0.35));
   el.style.setProperty('--clip-aura',`color-mix(in srgb, ${color} 32%, transparent)`);
   el.innerHTML=`<div class="clip-title-bar">● Grabando · ${escapeHtml(track.name)}</div><canvas class="clip-waveform-canvas"></canvas>`;
   lane.append(el);
   item={el,titleEl:el.querySelector('.clip-title-bar'),canvas:el.querySelector('canvas'),pen:null,beats:new Float32Array(2048),vals:new Float32Array(2048),len:0,drawn:0,width:0,px:0,ratio:0,passTime:curPass.time,lastSec:'',ink:clipShade(color,-0.58),trackId:target.id};
   liveRec.tracks.set(target.id,item);
  }
  if(item.passTime!==curPass.time){item.len=0;item.drawn=0;item.width=0;item.passTime=curPass.time;item.lastSec='';}
  const leftStr=`${curPass.beat*px}px`;
  if(item.el.style.left!==leftStr)item.el.style.left=leftStr;
  if(elapsed<0){if(item.el.style.width!=='6px')item.el.style.width='6px';continue}
  const ch=typeof selectedInputChannel==='function'?selectedInputChannel(track):(track.inputChannel||0);
  let pVal=A._inputPeakByCh?.get(ch);
  if(pVal===undefined){
   const an=(typeof getChannelMeter==='function'?getChannelMeter(A,ch):A.channelMeters?.get(ch))||(ch===0?A.inputMeter:null)||A.inputMeter;
   pVal=an?peakOfAnalyser(an):0;
  }
  liveRecPushPeak(item,elapsed,pVal);
  const width=Math.max(6,elapsed*px);item.el.style.width=`${width}px`;
  const secStr=(elapsed*secPerBeat).toFixed(1);
  if(item.lastSec!==secStr&&item.titleEl){item.lastSec=secStr;item.titleEl.textContent=`● Grabando · ${secStr} s`;}
  if(width>item.width||item.px!==px||item.ratio!==ratio){
   item.width=Math.max(1024,Math.ceil(width/1024)*1024);item.px=px;item.ratio=ratio;
   const c=item.canvas,wPx=Math.min(MAX_CANVAS_PX,Math.max(4,Math.round(item.width*ratio))),hPx=Math.max(4,Math.round(height*ratio));
   c.width=wPx;c.height=hPx;c.style.width=`${item.width}px`;c.style.height=`${height}px`;
   item.pen=c.getContext('2d');item.pen.setTransform(wPx/item.width,0,0,ratio,0,0);item.drawn=0;
   item.pen.fillStyle='rgba(0,0,0,0.18)';item.pen.fillRect(0,mid-0.5,item.width,1);
  }
  const pen=item.pen;
  if(pen){
   pen.fillStyle=item.ink;
   for(let i=Math.max(1,item.drawn);i<item.len;i++){
    const b0=item.beats[i-1],b1=item.beats[i],p=item.vals[i],len=Math.max(0.5,Math.min(1,p)*half);
    pen.fillRect(b0*px,mid-len,Math.max(1,(b1-b0)*px+0.5),len*2);
   }
   item.drawn=item.len;
  }
 }
}
(()=>{
 const startLiveRec=()=>{if(T.recording&&!liveRec.raf){for(const it of liveRec.tracks.values()){it.len=0;it.drawn=0}liveRec.raf=requestAnimationFrame(liveRecFrame)}};
 const origStartRec=startRecording;
 startRecording=async function(...args){const res=await origStartRec(...args);startLiveRec();return res};
 const origFinishRec=finishRecording;
 finishRecording=function(...args){const res=origFinishRec(...args);liveRecStop();return res};
 const origStopTransport=stopTransport;
 stopTransport=function(...args){const res=origStopTransport(...args);if(!T.recording)liveRecStop();return res};
})();

// Menú de clic derecho: un solo estilo con iconos de línea, en clips y en el espacio vacío de las pistas.
const MENU_ICONS=[
 [/^Dividir/,'<path d="M5 3.5a1.8 1.8 0 1 1-2.6 2.4A1.8 1.8 0 0 1 5 3.5Zm0 9a1.8 1.8 0 1 0-2.6-2.4A1.8 1.8 0 0 0 5 12.5ZM4.6 5.9 13.5 12M4.6 10.1 13.5 4"/>'],
 [/^Corte inteligente/,'<path d="M5 3.5a1.8 1.8 0 1 1-2.6 2.4A1.8 1.8 0 0 1 5 3.5Zm0 9a1.8 1.8 0 1 0-2.6-2.4A1.8 1.8 0 0 0 5 12.5ZM4.6 5.9 13.5 12M4.6 10.1 13.5 4"/><path d="M12 1.5v2M11 2.5h2"/>'],
 [/^Quitar silencios/,'<path d="M1.5 8h2M12.5 8h2M5 5v6M7.5 3v10M10 6v4"/>'],
 [/^Duplicar/,'<rect x="5.5" y="5.5" width="8" height="8" rx="1.5"/><path d="M10.5 3.5v-.5A1.5 1.5 0 0 0 9 1.5H3A1.5 1.5 0 0 0 1.5 3v6A1.5 1.5 0 0 0 3 10.5h.5M9.5 8v3M8 9.5h3"/>'],
 [/^Historial/,'<circle cx="8.5" cy="8" r="5.5"/><path d="M8.5 5v3l2 1.5M1.5 8h2l-1-1.5"/>'],
 [/^Repetir/,'<rect x="5.5" y="5.5" width="8" height="8" rx="1.5"/><path d="M10.5 3.5v-.5A1.5 1.5 0 0 0 9 1.5H3A1.5 1.5 0 0 0 1.5 3v6A1.5 1.5 0 0 0 3 10.5h.5"/>'],
 [/^(Silenciar|Activar)/,'<path d="M2 6h2.5L8 3v10l-3.5-3H2Z"/><path d="m11 6 3.5 4M14.5 6 11 10"/>'],
 [/^Normalizar/,'<path d="M2 13V9M5.5 13V5M9 13V7M12.5 13V3M1.5 2.5h13"/>'],
 [/^Ganancia/,'<circle cx="8" cy="8" r="5.5"/><path d="M8 8 10.8 5.2"/>'],
 [/^Renombrar/,'<path d="M10.5 2.5 13.5 5.5 6 13H3v-3Z"/>'],
 [/^Borrar/,'<path d="M2.5 4h11M6 4V2.5h4V4M4 4l.7 9.5h6.6L12 4"/>'],
 [/^Seleccionar/,'<rect x="2" y="2" width="12" height="12" rx="2" stroke-dasharray="2.5 2"/>'],
 [/^Nueva pista/,'<path d="M8 3v10M3 8h10"/>'],
 [/^Acercar/,'<circle cx="7" cy="7" r="4.5"/><path d="m10.5 10.5 3.5 3.5M5 7h4M7 5v4"/>'],
 [/^Alejar/,'<circle cx="7" cy="7" r="4.5"/><path d="m10.5 10.5 3.5 3.5M5 7h4"/>'],
 [/^Efectos/,'<path d="M3 13V3M8 13V3M13 13V3"/><circle cx="3" cy="10" r="1.6"/><circle cx="8" cy="5.5" r="1.6"/><circle cx="13" cy="9" r="1.6"/>'],
 [/^Mezcla inteligente/,'<path d="M8 1.5v3M8 11.5v3M1.5 8h3M11.5 8h3M3.8 3.8l2 2M10.2 10.2l2 2M12.2 3.8l-2 2M5.8 10.2l-2 2"/><circle cx="8" cy="8" r="2.2"/>'],
 [/^Masterizar/,'<circle cx="8" cy="8" r="6"/><circle cx="8" cy="8" r="2"/><path d="M8 2v2M8 12v2"/>'],
 [/^Capzule Cover/,'<rect x="1.5" y="3" width="13" height="10" rx="1.5"/><path d="m6.5 5.8 4.2 2.2-4.2 2.2Z"/>'],
 [/^Toma/,'<circle cx="8" cy="8" r="2"/>']
];
showMenu=function(x,y,items){
 const menu=$('contextMenu');menu.innerHTML='';
 for(const item of items){
  if(item==='-'){menu.append(Object.assign(document.createElement('div'),{className:'menu-sep'}));continue}
  const row=document.createElement('button');row.type='button';row.disabled=!!item.disabled;
  row.className=`menu-item${item.checked?' checked':''}${item.danger?' danger':''}`;
  const icon=MENU_ICONS.find(([test])=>test.test(item.label))?.[1]||'';
  row.innerHTML=`<svg viewBox="0 0 16 16" aria-hidden="true">${item.checked?'<path d="m3.5 8.5 3 3 6-7"/>':icon}</svg><span>${escapeHtml(item.label)}</span><kbd>${escapeHtml(item.keys||'')}</kbd>`;
  row.addEventListener('click',()=>{hideMenu();item.run()});menu.append(row);
 }
 menu.classList.remove('hidden');
 const rect=menu.getBoundingClientRect();
 menu.style.left=`${Math.min(x,window.innerWidth-rect.width-8)}px`;menu.style.top=`${Math.min(y,window.innerHeight-rect.height-8)}px`;
 menu.querySelector('.menu-item:not(:disabled)')?.focus({preventScroll:true});
};
function laneMenu(event){
 if(event.defaultPrevented||event.target.closest('.audio-clip'))return;
 event.preventDefault();
 const row=event.target.closest('.track-lane-row'),index=[...document.querySelectorAll('.track-lane-row')].indexOf(row);
 if(index>=0&&ui.selTrack!==index){if(typeof selectTrack==='function')selectTrack(index);else{ui.selTrack=index;renderTracks();renderLanes();renderRack()}}
 const selected=ui.sel.size;
 showMenu(event.clientX,event.clientY,[
  {label:'Dividir en el cabezal',keys:'⌘T',disabled:!selected,run:()=>splitAt(T.playing?currentBeat():ui.playBeat)},
  {label:'Repetir selección',keys:'⌘R',disabled:!selected,run:repeatSelection},
  {label:'Corte inteligente',keys:'⇧⌘T',run:()=>smartCut()},
  {label:'Quitar silencios',keys:'⇧⌘X',run:()=>stripSilence()},
  {label:'Separar respiros',keys:'⇧⌘B',run:()=>separateBreaths()},
  {label:'Seleccionar todo',keys:'⌘A',run:()=>{ui.sel=new Set(project.tracks.flatMap(t=>t.clips.map(c=>c.id)));renderLanes()}},
  '-',
  {label:'Nueva pista',keys:'⌥⌘N',run:addTrack},
  {label:'Duplicar pista',keys:'⌘D',disabled:index<0,run:()=>duplicateTrack(index)},
  {label:'Historial',keys:'⌥⌘Z',run:()=>toggleHistory(true)},
  {label:'Efectos de la pista',keys:'⌘E',disabled:index<0,run:openRig},
  {label:'Mezcla inteligente…',keys:'⇧⌘M',run:()=>typeof runSmartMix==='function'&&runSmartMix()},
  {label:'Masterizar…',keys:'⌥⇧⌘M',run:()=>typeof openMastering==='function'&&openMastering()},
  {label:'Capzule Cover…',keys:'⌥⇧⌘C',run:()=>typeof openCapzuleCover==='function'&&openCapzuleCover()},
  '-',
  {label:'Acercar',run:()=>$('btnZoomIn').click()},
  {label:'Alejar',run:()=>$('btnZoomOut').click()},
  ...(selected?['-',{label:selected>1?`Borrar ${selected} tomas`:'Borrar toma',keys:'⌫',danger:true,run:deleteSelection}]:[])
 ]);
}
$('timelineScrollArea')?.addEventListener('contextmenu',laneMenu);
$('contextMenu').addEventListener('keydown',event=>{
 const rows=[...$('contextMenu').querySelectorAll('.menu-item:not(:disabled)')],at=rows.indexOf(document.activeElement);
 if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();event.stopPropagation();rows[(at+(event.key==='ArrowDown'?1:rows.length-1))%rows.length]?.focus()}
 else if(event.key==='Escape'){event.stopPropagation();hideMenu()}
});
