/* Clips al estilo Cubase con toques de Capzule: relleno plano del color de la pista con un leve degradado y la onda
   en un tono profundo del mismo color, casi a todo el alto; el audio estéreo se ve en dos carriles (L arriba, R abajo). */
const levelCache=new Map();
// Pico y RMS por bloque de PEAK_STEP muestras, para cada canal.
function levelsOf(bufferId,channel){
 const key=bufferId+':'+channel;if(levelCache.has(key))return levelCache.get(key);
 const buffer=buffers.get(bufferId);if(!buffer||channel>=buffer.numberOfChannels)return null;
 const data=buffer.getChannelData(channel),count=Math.ceil(data.length/PEAK_STEP),peak=new Float32Array(count),rms=new Float32Array(count);
 for(let p=0;p<count;p++){let m=0,sum=0;const end=Math.min(data.length,(p+1)*PEAK_STEP);for(let i=p*PEAK_STEP;i<end;i++){const v=data[i];sum+=v*v;if(v>m)m=v;else if(-v>m)m=-v}peak[p]=m;rms[p]=Math.sqrt(sum/Math.max(1,end-p*PEAK_STEP))}
 const out={peak,rms};levelCache.set(key,out);return out;
}
function clipShade(hex,amount){
 const n=parseInt(hex.slice(1),16),mix=c=>Math.round(amount>=0?c+(255-c)*amount:c*(1+amount));
 return `rgb(${mix((n>>16)&255)}, ${mix((n>>8)&255)}, ${mix(n&255)})`;
}
const baseClipElement=clipElement;
clipElement=function(track,trackIndex,clip){
 const el=baseClipElement(track,trackIndex,clip),color=clip.muted?'#5a5f66':track.color;
 el.style.background=`radial-gradient(120% 90% at 15% 0%, ${clipShade(color,0.42)} 0%, transparent 55%), linear-gradient(180deg, ${clipShade(color,0.34)} 0%, ${clipShade(color,0.14)} 22%, ${color} 52%, ${clipShade(color,-0.18)} 86%, ${clipShade(color,-0.05)} 100%)`;
 el.style.color=clipShade(color,-0.58);
 el.style.setProperty('--clip-edge',clipShade(color,-0.35));
 el.style.setProperty('--clip-aura',`color-mix(in srgb, ${color} 32%, transparent)`);
 const canvas=el.querySelector('canvas');canvas.dataset.deep=clipShade(color,-0.62);canvas.dataset.edge=clipShade(color,-0.76);
 return el;
};
drawWave=function(canvas,clip,widthPx,ink){
 const width=Math.max(4,Math.floor(widthPx)),height=ROW-22,ratio=window.devicePixelRatio||1;
 canvas.width=width*ratio;canvas.height=height*ratio;canvas.style.width=`${width}px`;canvas.style.height=`${height}px`;
 const pen=canvas.getContext('2d');pen.scale(ratio,ratio);
 const deep=canvas.dataset.deep||ink,edge=canvas.dataset.edge||ink;
 if(clip.kind!=='audio'){
  pen.fillStyle='rgba(0,0,0,0.18)';pen.fillRect(0,height/2-0.5,width,1);
  const pxBeat=width/clip.length;pen.fillStyle=deep;
  for(const note of clip.notes){const beat=note.beat-(clip.noteOffset||0);if(beat<0||beat>=clip.length)continue;const y=height-6-((Math.log2(note.freq/70)/3.5)*(height-12));pen.fillRect(beat*pxBeat,clamp(y,2,height-4),Math.max(2,note.dur*pxBeat-1),3)}
  return;
 }
 const buffer=buffers.get(clip.bufferId);if(!buffer)return;
 const lanes=Math.min(2,buffer.numberOfChannels),laneH=height/lanes,g=dbToGain(clip.gainDb||0),secondsPerPx=clip.dur/width;
 for(let lane=0;lane<lanes;lane++){
  const levels=levelsOf(clip.bufferId,lane);if(!levels)continue;
  const mid=laneH*lane+laneH/2,half=laneH*0.47,peak=new Float32Array(width),body=new Float32Array(width);
  for(let x=0;x<width;x++){
   const p0=Math.floor(((clip.offset+x*secondsPerPx)*buffer.sampleRate)/PEAK_STEP),p1=Math.max(p0+1,Math.floor(((clip.offset+(x+1)*secondsPerPx)*buffer.sampleRate)/PEAK_STEP));
   let m=0,r=0,n=0;for(let p=p0;p<p1&&p<levels.peak.length;p++){if(levels.peak[p]>m)m=levels.peak[p];r+=levels.rms[p]*levels.rms[p];n++}
   peak[x]=Math.max(0.5,Math.min(1,m*g)*half);body[x]=Math.min(peak[x],Math.min(1,Math.sqrt(r/Math.max(1,n))*g*1.4)*half);
  }
  const shape=values=>{pen.beginPath();pen.moveTo(0,mid-values[0]);for(let x=1;x<width;x++)pen.lineTo(x+0.5,mid-values[x]);for(let x=width-1;x>=0;x--)pen.lineTo(x+0.5,mid+values[x]);pen.closePath()};
  pen.fillStyle=edge;pen.globalAlpha=0.55;pen.fillRect(0,mid-0.5,width,1);
  shape(peak);pen.globalAlpha=0.62;pen.fillStyle=deep;pen.fill();
  shape(body);pen.globalAlpha=0.95;pen.fillStyle=deep;pen.fill();pen.lineWidth=0.75;pen.strokeStyle=edge;pen.globalAlpha=0.5;pen.stroke();pen.globalAlpha=1;
  if(lanes>1&&lane===0){pen.fillStyle='rgba(0,0,0,0.12)';pen.fillRect(0,laneH-0.5,width,1)}
 }
};
// Pistas: cada cabecera y su carril reciben el color de la pista como variable CSS (--track-color).
function paintTrackColors(){
 document.querySelectorAll('#trackHeadersList .track-header-row').forEach((row,i)=>{const t=project.tracks[i];if(t)row.style.setProperty('--track-color',t.color)});
 document.querySelectorAll('.track-lane-row').forEach((row,i)=>{const t=project.tracks[i];if(t)row.style.setProperty('--track-color',t.color)});
}
const baseRenderTracks=renderTracks,baseRenderLanes=renderLanes;
renderTracks=function(){baseRenderTracks();paintTrackColors()};
renderLanes=function(){baseRenderLanes();paintTrackColors()};
// Grabación en vivo: mientras grabas, un clip rojo crece en la pista armada con la onda que entra por la interfaz.
const liveRec={el:null,canvas:null,pen:null,peaks:[],drawn:0,raf:0,trackId:null,width:0};
function liveRecStop(){cancelAnimationFrame(liveRec.raf);liveRec.raf=0;liveRec.el?.remove();Object.assign(liveRec,{el:null,canvas:null,pen:null,peaks:[],drawn:0,trackId:null,width:0})}
function liveRecFrame(){
 const rec=T.rec;
 if(!T.recording||!rec||!A){liveRecStop();return}
 liveRec.raf=requestAnimationFrame(liveRecFrame);
 const index=project.tracks.findIndex(t=>t.id===rec.trackId),lane=document.querySelectorAll('.track-lane-row')[index],track=project.tracks[index];
 if(!lane||!track)return;
 if(!liveRec.el||!liveRec.el.isConnected||liveRec.trackId!==rec.trackId){
  liveRec.el?.remove();const el=document.createElement('div');el.className='audio-clip recording-live';
  const color=track.color;
  el.style.background=`radial-gradient(120% 90% at 15% 0%, ${clipShade(color,0.42)} 0%, transparent 55%), linear-gradient(180deg, ${clipShade(color,0.34)} 0%, ${clipShade(color,0.14)} 22%, ${color} 52%, ${clipShade(color,-0.18)} 86%, ${clipShade(color,-0.05)} 100%)`;
  el.style.setProperty('--clip-edge',clipShade(color,-0.35));
  el.style.setProperty('--clip-aura',`color-mix(in srgb, ${color} 32%, transparent)`);
  el.innerHTML='<div class="clip-title-bar">● Grabando</div><canvas class="clip-waveform-canvas"></canvas>';lane.append(el);
  Object.assign(liveRec,{el,canvas:el.querySelector('canvas'),trackId:rec.trackId,width:0,drawn:0});
 }
 const elapsed=(A.ctx.currentTime-rec.t0)/spb(),px=ui.pxPerBeat;
 liveRec.el.style.left=`${rec.beat*px}px`;
 if(elapsed<0){liveRec.el.style.width='6px';return}
 if(A.inputMeter)liveRec.peaks.push([elapsed,peakOfAnalyser(A.inputMeter)]);
 const width=Math.max(6,elapsed*px);liveRec.el.style.width=`${width}px`;
 liveRec.el.querySelector('.clip-title-bar').textContent=`● Grabando · ${(elapsed*spb()).toFixed(1)} s`;
 // El lienzo crece en bloques de 512 px; al crecer se redibuja entero, si no solo los picos nuevos.
 const height=ROW-22,ratio=window.devicePixelRatio||1,mid=height/2,half=height*0.47;
 if(width>liveRec.width){liveRec.width=Math.ceil(width/512)*512;const c=liveRec.canvas;c.width=liveRec.width*ratio;c.height=height*ratio;c.style.width=`${liveRec.width}px`;c.style.height=`${height}px`;liveRec.pen=c.getContext('2d');liveRec.pen.scale(ratio,ratio);liveRec.drawn=0;liveRec.pen.fillStyle='rgba(0,0,0,0.18)';liveRec.pen.fillRect(0,mid-0.5,liveRec.width,1)}
 const pen=liveRec.pen;pen.fillStyle=clipShade(track.color,-0.58);
 for(let i=Math.max(1,liveRec.drawn);i<liveRec.peaks.length;i++){const [b0]=liveRec.peaks[i-1],[b1,p]=liveRec.peaks[i],len=Math.max(0.5,Math.min(1,p)*half);pen.fillRect(b0*px,mid-len,Math.max(1,(b1-b0)*px+0.5),len*2)}
 liveRec.drawn=liveRec.peaks.length;
}
setInterval(()=>{if(T.recording&&!liveRec.raf){liveRec.peaks=[];liveRec.raf=requestAnimationFrame(liveRecFrame)}else if(!T.recording&&liveRec.el)liveRecStop()},60);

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
 if(index>=0&&ui.selTrack!==index){ui.selTrack=index;renderTracks();renderLanes();renderRack()}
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
