/* Edición: compresor (⌘C), ecualizador (⌘⇧Q), duplicar pista (⌘D), corte inteligente (⇧⌘T), quitar silencios (⇧⌘X), separar respiros (⇧⌘B), panel de historial (⌥⌘Z)
   y paneles inferiores que se agrandan o achican arrastrando su borde superior. */

// Duplicar pista: misma configuración y tomas (comparten el audio), numeración limpia consecutiva, justo debajo de la original.
function duplicateTrack(index=ui.selTrack){
 const source=project.tracks[index];if(!source){status('Elige una pista para duplicar',true);return null}
 const copy=structuredClone(source);
 const base=String(source.name||'Pista').replace(/(\s*\(copia(?:\s*\d+)?\))+$/i,'').replace(/\s+\d+$/,'').trim()||'Pista';
 const taken=new Set(project.tracks.map(t=>String(t.name||'').trim().toLowerCase()));
 let num=2;while(taken.has(`${base} ${num}`.toLowerCase()))num++;
 copy.id=nextId('t');copy.name=`${base} ${num}`;copy.arm=false;copy.monitor=false;copy.solo=false;
 copy.color=COLORS[(COLORS.indexOf(source.color)+1+COLORS.length)%COLORS.length]||source.color;
 copy.clips=copy.clips.map(clip=>({...clip,id:nextId('c')}));
 project.tracks.splice(index+1,0,copy);ui.selTrack=index+1;ui.sel=new Set();
 if(A)syncEngine(A);commit('duplicar pista');refreshAll();
 requestAnimationFrame(()=>{const hl=$('trackHeadersList'),tl=$('timelineScrollArea'),row=hl?.querySelectorAll('.track-header-row')[index+1];if(row&&hl){row.scrollIntoView({block:'nearest'});if(tl)tl.scrollTop=hl.scrollTop;}});
 status(`Pista duplicada: ${copy.name}`);
 return copy;
}

// Nivel RMS en ventanas de 10 ms de un tramo de buffer (todos los canales).
function windowLevels(buffer,fromSec,toSec,windowSec=0.01){
 const rate=buffer.sampleRate,size=Math.max(1,Math.round(windowSec*rate)),start=Math.max(0,Math.floor(fromSec*rate)),end=Math.min(buffer.length,Math.ceil(toSec*rate));
 const channels=[...Array(buffer.numberOfChannels).keys()].map(c=>buffer.getChannelData(c)),out=[];
 for(let at=start;at<end;at+=size){let sum=0,n=0;for(const data of channels)for(let i=at;i<Math.min(end,at+size);i++){sum+=data[i]*data[i];n++}out.push(20*Math.log10(Math.sqrt(sum/Math.max(1,n))+1e-9))}
 return {levels:out,start:start/rate,step:size/rate};
}

// Corte inteligente: busca el punto más silencioso a ±250 ms del cabezal y corta en el cruce por cero más cercano.
function smartCutPoint(clip,beat){
 const buffer=buffers.get(clip.bufferId);if(!buffer||clip.kind!=='audio')return beat;
 const atSec=clip.offset+(beat-clip.start)*spb(),from=Math.max(clip.offset+0.02,atSec-0.25),to=Math.min(clip.offset+clip.dur-0.02,atSec+0.25);
 if(to-from<0.03)return beat;
 const {levels,start,step}=windowLevels(buffer,from,to);let best=0;
 // Empata por cercanía: entre ventanas casi igual de silenciosas gana la más próxima al cabezal.
 levels.forEach((db,i)=>{const t=start+(i+0.5)*step,score=db+Math.abs(t-atSec)*8,bestT=start+(best+0.5)*step;if(score<levels[best]+Math.abs(bestT-atSec)*8)best=i});
 const data=buffer.getChannelData(0),rate=buffer.sampleRate,center=Math.round((start+(best+0.5)*step)*rate);
 const flips=i=>i>0&&i+1<data.length&&Math.sign(data[i])!==Math.sign(data[i+1]);
 let cut=center;for(let d=0;d<rate*0.005;d++){if(flips(center+d)){cut=center+d;break}if(flips(center-d)){cut=center-d;break}}
 return clip.start+(cut/rate-clip.offset)/spb();
}
function smartCut(){
 const beat=T.playing?currentBeat():ui.playBeat,track=selectedTrack();
 const target=selectedClips().find(({clip})=>beat>clip.start&&beat<clipEnd(clip))||(track&&{track,clip:track.clips.find(c=>!c.muted&&beat>c.start&&beat<clipEnd(c))});
 if(!target?.clip){status('Pon el cabezal sobre una toma para el corte inteligente (⇧⌘T)');return}
 const at=smartCutPoint(target.clip,beat);ui.sel=new Set([target.clip.id]);splitAt(at);
 const moved=Math.round(Math.abs(at-beat)*spb()*1000);status(moved>3?`Corte inteligente: movido ${moved} ms al silencio más cercano`:'Corte inteligente: cortado en el cabezal');
}

// Quitar silencios («cortar aires»): deja solo las partes con sonido, con un margen para no cortar respiraciones ni colas.
const SILENCE={threshold:-45,relative:-40,minGap:0.35,pre:0.03,post:0.12,minKeep:0.06};
function soundRegions(buffer,offset,dur,opt=SILENCE){
 const {levels,start,step}=windowLevels(buffer,offset,offset+dur),peak=Math.max(...levels),limit=Math.max(opt.threshold,peak+opt.relative);
 const regions=[];let open=null;
 levels.forEach((db,i)=>{const t=start+i*step;if(db>limit){if(!open)open={from:t,to:t+step};else open.to=t+step}else if(open&&t-open.to>=opt.minGap){regions.push(open);open=null}});
 if(open)regions.push(open);
 return regions.map(r=>({from:Math.max(offset,r.from-opt.pre),to:Math.min(offset+dur,r.to+opt.post)})).filter(r=>r.to-r.from>=opt.minKeep)
  .reduce((list,r)=>{const last=list.at(-1);if(last&&r.from<=last.to)last.to=Math.max(last.to,r.to);else list.push(r);return list},[]);
}
function stripSilence(){
 let targets=selectedClips().filter(({clip})=>clip.kind==='audio');
 if(!targets.length){const track=selectedTrack();targets=(track?.clips||[]).filter(c=>c.kind==='audio').map(clip=>({track,clip}))}
 if(!targets.length){status('Selecciona tomas de audio para quitar silencios (⇧⌘X)');return}
 let removed=0,seconds=0;const keep=[];
 for(const {track,clip} of targets){
  const buffer=buffers.get(clip.bufferId);if(!buffer)continue;
  const regions=soundRegions(buffer,clip.offset,clip.dur);
  const kept=regions.reduce((s,r)=>s+r.to-r.from,0);if(regions.length===1&&clip.dur-kept<0.05)continue;
  seconds+=clip.dur-kept;removed++;
  const pieces=regions.map(r=>({...structuredClone(clip),id:nextId('c'),offset:r.from,dur:r.to-r.from,start:clip.start+(r.from-clip.offset)/spb()}));
  track.clips.splice(track.clips.indexOf(clip),1,...pieces);keep.push(...pieces.map(p=>p.id));
 }
 if(!removed){status('No encontré silencios largos que quitar');return}
 ui.sel=new Set(keep);commit('quitar silencios');renderLanes();reschedule();
 status(`Silencios quitados: ${seconds.toFixed(1)} s en ${removed} ${removed===1?'toma':'tomas'}. ⌘Z para deshacer.`);
}

// Mezcla un tramo del buffer para analizarlo. Los tiempos de los respiros vuelven al buffer completo.
function breathSlice(buffer,offset,dur){
 const rate=buffer.sampleRate,start=Math.max(0,Math.floor(offset*rate)),end=Math.min(buffer.length,Math.ceil((offset+dur)*rate));
 const out=new Float32Array(Math.max(0,end-start)),channels=buffer.numberOfChannels;
 for(let c=0;c<channels;c++){const data=buffer.getChannelData(c);for(let i=start;i<end;i++)out[i-start]+=data[i]}
 if(channels>1)for(let i=0;i<out.length;i++)out[i]/=channels;
 return {samples:out,origin:start/rate};
}
function clipPiece(clip,from,to){
 return {...structuredClone(clip),id:nextId('c'),offset:from,dur:to-from,start:clip.start+(from-clip.offset)/spb()};
}
// Los respiros se van a una pista sin compresor. La voz queda con el hueco, en el mismo tiempo.
function separateBreaths(){
 let targets=selectedClips().filter(({clip})=>clip.kind==='audio');
 if(!targets.length){const track=selectedTrack();targets=(track?.clips||[]).filter(c=>c.kind==='audio').map(clip=>({track,clip}))}
 if(!targets.length||typeof CapzuleBreath==='undefined'){status('Selecciona una toma de voz para separar los respiros (⇧⌘B)',true);return}
 const jobs=[];
 for(const {track,clip} of targets){
  const buffer=buffers.get(clip.bufferId);if(!buffer)continue;
  const slice=breathSlice(buffer,clip.offset,clip.dur);
  const breaths=CapzuleBreath.findBreaths(slice.samples,buffer.sampleRate).map(b=>({from:b.from+slice.origin,to:b.to+slice.origin})).filter(b=>b.to-b.from>=0.07);
  if(breaths.length)jobs.push({track,clip,breaths});
 }
 if(!jobs.length){status('No encontré respiros. Hace falta un soplido más bajo que el canto, con un silencio al lado.');return}
 const byTrack=new Map();
 for(const job of jobs){const list=byTrack.get(job.track)||[];list.push(job);byTrack.set(job.track,list)}
 let count=0;
 const indexes=[...byTrack.keys()].map(track=>project.tracks.indexOf(track)).filter(i=>i>=0).sort((a,b)=>b-a);
 for(const index of indexes){
  const track=project.tracks[index],moves=byTrack.get(track);
  let dest=project.tracks[index+1];
  if(!dest||dest.name!=='Respiros'){dest=makeTrack('Respiros');dest.arm=false;dest.monitor=false;project.tracks.splice(index+1,0,dest)}
  for(const {clip,breaths} of moves){
   const end=clip.offset+clip.dur;let cursor=clip.offset;const keep=[];
   for(const breath of breaths){
    const from=Math.max(clip.offset,breath.from),to=Math.min(end,breath.to);if(to-from<0.07)continue;
    if(from-cursor>=0.02)keep.push(clipPiece(clip,cursor,from));
    dest.clips.push({...clipPiece(clip,from,to),name:'Respiro'});
    cursor=to;count++;
   }
   if(end-cursor>=0.02)keep.push(clipPiece(clip,cursor,end));
   const at=track.clips.indexOf(clip);if(at>=0)track.clips.splice(at,1,...keep);
  }
 }
 ui.sel=new Set();commit('separar respiros');if(A)syncEngine(A);refreshAll();
 status(`Respiros separados: ${count}. Quedaron en la pista Respiros, sin el compresor de la voz. ⌘Z para deshacer.`);
}

// Historial: lista de cambios; un clic vuelve a ese punto (deshace o rehace los pasos necesarios).
function historyItems(){
 const done=undoHistory.undo.map((step,i)=>({label:step.label,kind:'done',index:i}));
 const pending=[...undoHistory.redo].reverse().map((step,i)=>({label:step.label,kind:'undone',index:i}));
 return [{label:'Inicio de la sesión',kind:'start'},...done,...pending];
}
function jumpHistory(item){
 const quiet=status;status=()=>{};
 try{
  if(item.kind==='start')while(undoHistory.undo.length)undoRedo(false);
  else if(item.kind==='done')for(let n=undoHistory.undo.length-1-item.index;n>0;n--)undoRedo(false);
  else for(let n=item.index+1;n>0;n--)undoRedo(true);
 }finally{status=quiet}
 refreshAll();renderHistory();status(item.kind==='start'?'Historial: inicio de la sesión':`Historial: ${item.label}`);
}
function renderHistory(){
 const panel=$('historyPanel');if(!panel||panel.hidden)return;
 const list=panel.querySelector('.history-list'),items=historyItems(),current=undoHistory.undo.length;
 list.replaceChildren(...items.map((item,i)=>{
  const row=document.createElement('button');row.type='button';row.role='option';
  const here=i===current;row.className=`history-row ${item.kind}${here?' current':''}`;row.setAttribute('aria-selected',String(here));
  row.innerHTML=`<i aria-hidden="true"></i><span>${escapeHtml(item.label.charAt(0).toUpperCase()+item.label.slice(1))}</span>${here?'<kbd>actual</kbd>':''}`;
  row.onclick=()=>jumpHistory(item);return row;
 }));
 panel.querySelector('.history-count').textContent=`${current} ${current===1?'cambio':'cambios'}${undoHistory.redo.length?` · ${undoHistory.redo.length} para rehacer`:''}`;
 list.querySelector('.current')?.scrollIntoView({block:'nearest'});
}
function toggleHistory(force){
 let panel=$('historyPanel');
 if(!panel){
  panel=document.createElement('section');panel.id='historyPanel';panel.hidden=true;panel.setAttribute('aria-label','Historial');
  panel.innerHTML='<header class="history-head"><strong>HISTORIAL</strong><span class="history-count"></span><button type="button" class="history-close" aria-label="Cerrar historial">×</button></header><div class="history-list" role="listbox" aria-label="Cambios de la sesión"></div><footer class="history-foot"><button type="button" data-step="undo">↶ Deshacer <kbd>⌘Z</kbd></button><button type="button" data-step="redo">Rehacer <kbd>⇧⌘Z</kbd> ↷</button></footer>';
  document.body.append(panel);
  panel.querySelector('.history-close').onclick=()=>toggleHistory(false);
  panel.querySelector('[data-step=undo]').onclick=()=>{undoRedo(false);renderHistory()};
  panel.querySelector('[data-step=redo]').onclick=()=>{undoRedo(true);renderHistory()};
  makeFloating(panel,panel.querySelector('.history-head'),'capzule.historyPanel');
 }
 panel.hidden=force===undefined?!panel.hidden:!force;renderHistory();
}
// Mantiene el panel al día con cada cambio, deshacer o rehacer.
const editBaseCommit=commit;commit=function(label){editBaseCommit(label);renderHistory()};
const editBaseUndoRedo=undoRedo;undoRedo=function(redo){editBaseUndoRedo(redo);renderHistory()};
const editBaseResetHistory=resetHistory;resetHistory=function(){editBaseResetHistory();renderHistory()};

// Paneles flotantes: arrastre desde el encabezado; recuerda la posición dentro de la ventana visible.
function makeFloating(panel,handle,key){
 const fit=()=>{if(!panel||panel.hidden)return;if(panel.style.left)panel.style.left=`${clamp(parseFloat(panel.style.left)||0,6,Math.max(6,innerWidth-120))}px`;if(panel.style.top)panel.style.top=`${clamp(parseFloat(panel.style.top)||0,6,Math.max(6,innerHeight-60))}px`};
 try{const p=JSON.parse(localStorage.getItem(key));if(p){panel.style.left=`${clamp(p.x,6,Math.max(6,innerWidth-120))}px`;panel.style.top=`${clamp(p.y,6,Math.max(6,innerHeight-60))}px`}}catch{}
 window.addEventListener('resize',fit);
 handle.addEventListener('pointerdown',event=>{
  if(event.button!==0||event.target.closest('button,select,input,label'))return;
  const x0=event.clientX-panel.offsetLeft,y0=event.clientY-panel.offsetTop;handle.setPointerCapture(event.pointerId);
  const move=e=>{panel.style.left=`${clamp(e.clientX-x0,4,Math.max(4,innerWidth-80))}px`;panel.style.top=`${clamp(e.clientY-y0,4,Math.max(4,innerHeight-44))}px`};
  const up=()=>{handle.removeEventListener('pointermove',move);try{localStorage.setItem(key,JSON.stringify({x:panel.offsetLeft,y:panel.offsetTop}))}catch{}};
  handle.addEventListener('pointermove',move);handle.addEventListener('pointerup',up,{once:true});
 });
}

// Paneles inferiores: una manija en el borde superior para cambiar su alto; doble clic vuelve al tamaño original.
const DOCK_PANELS=[['gearSection',220,720],['desktopPedalboard',180,520],['desktopMixer',236,480],['desktopScore',150,560]];
// El mezclador pasó de ~296/342 px a 252. Una sola vez, un alto guardado más grande vuelve al tamaño nuevo.
function compactMixerDock(){
 try{
  if(localStorage.getItem('capzule.mixerDockCompact')==='1')return;
  const key='capzule.dock.desktopMixer',prev=Number(localStorage.getItem(key));
  if(prev>252)localStorage.setItem(key,'252');
  localStorage.setItem('capzule.mixerDockCompact','1');
 }catch{}
}
function setupDockResize(){
 compactMixerDock();
 for(const [id,min,max] of DOCK_PANELS){
  const panel=$(id);if(!panel||panel.querySelector(':scope > .dock-grip'))continue;
  const key=`capzule.dock.${id}`,apply=h=>{if(h)panel.style.setProperty('--dock-h',`${clamp(h,min,Math.min(max,innerHeight-220))}px`);else panel.style.removeProperty('--dock-h')};
  try{apply(Number(localStorage.getItem(key))||0)}catch{}
  const grip=document.createElement('div');grip.className='dock-grip';grip.title='Arrastra para cambiar el alto · doble clic: tamaño original';grip.setAttribute('aria-hidden','true');panel.prepend(grip);
  grip.addEventListener('pointerdown',event=>{
   event.preventDefault();grip.setPointerCapture(event.pointerId);document.body.classList.add('dock-resizing');
   const y0=event.clientY,h0=panel.getBoundingClientRect().height;
   const move=e=>{apply(h0+(y0-e.clientY));window.dispatchEvent(new Event('resize'))};
   const up=()=>{grip.removeEventListener('pointermove',move);document.body.classList.remove('dock-resizing');try{localStorage.setItem(key,String(Math.round(panel.getBoundingClientRect().height)))}catch{}};
   grip.addEventListener('pointermove',move);grip.addEventListener('pointerup',up,{once:true});
  });
  grip.addEventListener('dblclick',()=>{apply(0);try{localStorage.removeItem(key)}catch{}window.dispatchEvent(new Event('resize'))});
 }
}

// Clic derecho en la cabecera de una pista.
function trackHeaderMenu(event){
 const row=event.target.closest('#trackHeadersList .track-header-row');if(!row)return;
 event.preventDefault();const index=[...document.querySelectorAll('#trackHeadersList .track-header-row')].indexOf(row);
 if(index<0)return;if(ui.selTrack!==index){if(typeof selectTrack==='function')selectTrack(index);else{ui.selTrack=index;renderTracks();renderLanes();renderRack()}}
 showMenu(event.clientX,event.clientY,[
  {label:'Duplicar pista',keys:'⌘D',run:()=>duplicateTrack(index)},
  {label:'Quitar silencios de la pista',keys:'⇧⌘X',run:()=>{ui.sel=new Set();stripSilence()}},
  {label:'Separar respiros',keys:'⇧⌘B',run:()=>{ui.sel=new Set();separateBreaths()}},
  {label:'Efectos de la pista',keys:'⌘E',run:openRig},
  '-',
  {label:'Mezcla inteligente…',keys:'⇧⌘M',run:()=>{if(typeof runSmartMix==='function')runSmartMix()}},
  {label:'Masterizar mezcla…',keys:'⌥⇧⌘M',run:()=>{if(typeof openMastering==='function')openMastering()}},
  '-',
  {label:'Borrar pista',danger:true,run:()=>deleteTrack(index)}
 ]);
}

// ⌘C compresor y ⌘⇧Q ecualizador: abren y cierran. ⌘C sigue copiando si estás escribiendo o hay texto seleccionado.
const COMPRESSOR_KINDS=['studiocomp','fet','opto','tubecomp','buscomp','comp'];
function toggleCompressor(){
 const dialog=$('rigDialog');
 if(dialog?.open&&COMPRESSOR_KINDS.includes(RigUI.selectedBlock()?.kind)){dialog.close();return}
 if(RigUI.focusKind(COMPRESSOR_KINDS,'studiocomp','Efectos: agregar compresor'))status('Compresor de la pista · ⌘C para cerrar');
}
function toggleEqualizer(){
 const gear=$('gearSection'),page=$('channel-eq');
 if(!gear.classList.contains('is-closed')&&page&&!page.hidden&&document.querySelector('.gear-tab-btn[data-tab="tab-studio-fx"]')?.classList.contains('active')){gear.classList.add('is-closed');return}
 openGear('tab-studio-fx',true);selectChannelPage('eq');status('Ecualizador de la pista · ⌘⇧Q para cerrar');
}
// ⌘B: abre y cierra la batería (secuenciador) en el panel inferior.
function toggleDrums(){
 const gear=$('gearSection'),tab=document.querySelector('.gear-tab-btn[data-tab="tab-drums"]');
 if(!gear.classList.contains('is-closed')&&tab?.classList.contains('active')){gear.classList.add('is-closed');return}
 openGear('tab-drums',true);status('Batería · ⌘B para cerrar');
}
function textContext(){
 const el=document.activeElement;
 if(el?.isContentEditable||el?.matches?.('textarea,input:not([type=range]):not([type=checkbox]):not([type=radio]):not([type=button])'))return true;
 return !!window.getSelection()?.toString();
}
// Lo llama el menú de la app: devuelve 'native' cuando corresponde copiar de verdad.
function capzuleCopyOrCompressor(){if(textContext())return 'native';toggleCompressor();return 'done'}

// El menú de una toma suma el corte inteligente y quitar silencios justo después de «Dividir».
const editBaseClipMenu=clipMenu;
clipMenu=function(event,track,clip){
 const original=showMenu;
 showMenu=(x,y,items)=>{showMenu=original;const at=items.findIndex(item=>item.label?.startsWith('Dividir'));items.splice(at+1,0,{label:'Corte inteligente',keys:'⇧⌘T',run:smartCut},{label:'Quitar silencios',keys:'⇧⌘X',run:stripSilence},{label:'Separar respiros',keys:'⇧⌘B',run:separateBreaths});original(x,y,items)};
 try{editBaseClipMenu(event,track,clip)}finally{showMenu=original}
};

document.addEventListener('keydown',event=>{
 if(event.target.closest?.('input,textarea,select,[contenteditable]'))return;
 const cmd=event.metaKey||event.ctrlKey,key=event.key.toLowerCase();if(!cmd)return;
 if(key==='a'&&!event.shiftKey&&!event.altKey){event.preventDefault();event.stopImmediatePropagation();RigUI.openAmps()}
 else if(key==='c'&&!event.shiftKey&&!event.altKey&&!textContext()){event.preventDefault();event.stopImmediatePropagation();toggleCompressor()}
 else if(key==='b'&&!event.shiftKey&&!event.altKey){event.preventDefault();event.stopImmediatePropagation();toggleDrums()}
 else if(key==='q'&&event.shiftKey&&!event.altKey){event.preventDefault();event.stopImmediatePropagation();toggleEqualizer()}
 else if(key==='d'&&!event.shiftKey&&!event.altKey){event.preventDefault();event.stopImmediatePropagation();duplicateTrack()}
 else if(key==='t'&&event.shiftKey){event.preventDefault();event.stopImmediatePropagation();smartCut()}
 else if(key==='x'&&event.shiftKey){event.preventDefault();event.stopImmediatePropagation();stripSilence()}
 else if(key==='b'&&event.shiftKey){event.preventDefault();event.stopImmediatePropagation();separateBreaths()}
 else if(key==='m'&&event.shiftKey&&event.altKey){event.preventDefault();event.stopImmediatePropagation();if(typeof openMastering==='function')openMastering()}
 else if(key==='m'&&event.shiftKey&&!event.altKey){event.preventDefault();event.stopImmediatePropagation();if(typeof runSmartMix==='function')runSmartMix()}
 else if(key==='z'&&event.altKey){event.preventDefault();event.stopImmediatePropagation();toggleHistory()}
},true);
document.addEventListener('contextmenu',trackHeaderMenu);
setupDockResize();

// Navegación fluida de secciones: un solo panel acoplado inferior abierto a la vez y barra rápida de 1 toque en el pie.
function initStudioSectionSwitcher(){
 if(window.__capzuleStudioSwitcherReady)return;
 window.__capzuleStudioSwitcherReady=true;
 let dockSwitching=false;
 const baseOpenGear=typeof openGear==='function'?openGear:null;
 const baseTogglePedalboard=typeof togglePedalboard==='function'?togglePedalboard:null;
 const baseToggleMixer=typeof toggleMixer==='function'?toggleMixer:null;
 const baseScoreToggle=typeof ScoreView!=='undefined'&&ScoreView?.toggle?ScoreView.toggle.bind(ScoreView):null;

 function syncStudioSectionBar(){
  const setBtn=(id,on)=>{const b=$(id);if(!b)return;b.classList.toggle('active',!!on);b.setAttribute('aria-pressed',String(!!on))};
  setBtn('pedalsDockToggle',!$('desktopPedalboard')?.hidden);
  setBtn('soundDockToggle',!$('gearSection')?.classList.contains('is-closed'));
  setBtn('mixerToggle',!!($('desktopMixer')&&!$('desktopMixer').hidden));
  setBtn('scoreToggle',!!($('desktopScore')&&!$('desktopScore').hidden));
  setBtn('peqDockToggle',typeof PeqUI!=='undefined'&&PeqUI.isOpen());
  setBtn('rigDockToggle',!!$('rigDialog')?.open);
  setBtn('drumsDockToggle',typeof DrumUI!=='undefined'&&DrumUI.isOpen());
 }

 function closeOtherDocks(keepId){
  if(dockSwitching)return;
  dockSwitching=true;
  let changed=false;
  try{
   if(keepId!=='gearSection'&&$('gearSection')&&!$('gearSection').classList.contains('is-closed')){$('gearSection').classList.add('is-closed');changed=true}
   if(keepId!=='desktopPedalboard'&&$('desktopPedalboard')&&!$('desktopPedalboard').hidden){
    $('desktopPedalboard').hidden=true;changed=true;
    try{localStorage.setItem('capzule.pedalsHidden','true')}catch{}
   }
   if(keepId!=='desktopMixer'&&$('desktopMixer')&&!$('desktopMixer').hidden&&baseToggleMixer){baseToggleMixer(false);changed=true}
   if(keepId!=='desktopScore'&&$('desktopScore')&&!$('desktopScore').hidden&&baseScoreToggle){baseScoreToggle(false);changed=true}
  }finally{
   dockSwitching=false;
   syncStudioSectionBar();
   if(changed)window.dispatchEvent(new Event('resize'));
  }
 }

 if(baseOpenGear){
  openGear=function(tab,forceOpen){
   const res=baseOpenGear(tab,forceOpen);
   if(!$('gearSection')?.classList.contains('is-closed'))closeOtherDocks('gearSection');
   else syncStudioSectionBar();
   return res;
  };
 }
 if(baseTogglePedalboard){
  togglePedalboard=function(){
   const res=baseTogglePedalboard();
   if(!$('desktopPedalboard')?.hidden)closeOtherDocks('desktopPedalboard');
   else syncStudioSectionBar();
   return res;
  };
  if($('pedalHide'))$('pedalHide').onclick=()=>togglePedalboard();
 }
 if(baseToggleMixer){
  toggleMixer=function(force){
   const res=baseToggleMixer(force);
   if(!$('desktopMixer')?.hidden)closeOtherDocks('desktopMixer');
   else syncStudioSectionBar();
   return res;
  };
  if($('mixerToggle'))$('mixerToggle').onclick=()=>toggleMixer();
 }
 if(baseScoreToggle){
  ScoreView.toggle=function(force){
   const res=baseScoreToggle(force);
   if(!$('desktopScore')?.hidden)closeOtherDocks('desktopScore');
   else syncStudioSectionBar();
   return res;
  };
  toggleScore=function(){ScoreView.toggle()};
  if($('scoreToggle'))$('scoreToggle').onclick=()=>ScoreView.toggle();
 }
 if(typeof PeqUI!=='undefined'&&PeqUI?.toggle){
  const basePeqToggle=PeqUI.toggle.bind(PeqUI);
  PeqUI.toggle=function(force){const res=basePeqToggle(force);syncStudioSectionBar();return res};
 }
 if(typeof DrumUI!=='undefined'&&DrumUI?.toggle){
  const baseDrumToggle=DrumUI.toggle.bind(DrumUI);
  DrumUI.toggle=function(force){const res=baseDrumToggle(force);syncStudioSectionBar();return res};
 }

 const right=document.querySelector('.console-footer .footer-right');
 if(right&&!$('pedalsDockToggle')){
  const mixerBtn=$('mixerToggle'),scoreBtn=$('scoreToggle');
  if(mixerBtn)mixerBtn.classList.add('studio-sec-btn');
  if(scoreBtn)scoreBtn.classList.add('studio-sec-btn');
  const mk=(id,label,keys,title,cls,fn)=>{
   const b=document.createElement('button');b.type='button';b.id=id;b.className=`studio-sec-btn${cls?' '+cls:''}`;
   b.setAttribute('aria-pressed','false');b.title=title;
   b.innerHTML=`<span>${label}</span>${keys?`<kbd>${keys}</kbd>`:''}`;
   b.onclick=fn;return b;
  };
  const pedalsBtn=mk('pedalsDockToggle','Pedalera','⌘⇧P','Mostrar u ocultar la pedalera · ⌘⇧P','',()=>togglePedalboard());
  const soundBtn=mk('soundDockToggle','Sonido','⌘⇧E','Canal, nivel y ecualizador de la pista · ⌘⇧E','',()=>{
   const open=!$('gearSection')?.classList.contains('is-closed');
   if(open){$('gearSection').classList.add('is-closed');syncStudioSectionBar();window.dispatchEvent(new Event('resize'))}
   else openGear('tab-studio-fx',true);
  });
  const sep=document.createElement('span');sep.className='studio-sec-sep';sep.setAttribute('aria-hidden','true');
  const peqBtn=mk('peqDockToggle','EQ Pro','⌘⇧Q','Abrir o cerrar EQ Capzule · ⌘⇧Q','studio-sec-win',()=>{if(typeof PeqUI!=='undefined')PeqUI.toggle()});
  const rigBtn=mk('rigDockToggle','Efectos','⌘E','Amplificadores, compresores y pedales · ⌘E','studio-sec-win',()=>{if(typeof toggleRig==='function')toggleRig();syncStudioSectionBar()});
  const drumsBtn=mk('drumsDockToggle','Batería','⌘B','Estudio de batería · ⌘B','studio-sec-win',()=>{if(typeof DrumUI!=='undefined')DrumUI.toggle()});
  right.prepend(pedalsBtn,soundBtn);
  if(mixerBtn&&scoreBtn)right.insertBefore(mixerBtn,scoreBtn);
  right.append(sep,peqBtn,rigBtn,drumsBtn);
 }

 const obs=new MutationObserver(syncStudioSectionBar);
 for(const id of ['gearSection','desktopPedalboard','desktopMixer','desktopScore','rigDialog']){
  const el=$(id);if(el)obs.observe(el,{attributes:true,attributeFilter:['class','hidden','open']});
 }

 if(!$('gearSection')?.classList.contains('is-closed'))closeOtherDocks('gearSection');
 else if($('desktopMixer')&&!$('desktopMixer').hidden)closeOtherDocks('desktopMixer');
 else if($('desktopScore')&&!$('desktopScore').hidden)closeOtherDocks('desktopScore');
 else if($('desktopPedalboard')&&!$('desktopPedalboard').hidden)closeOtherDocks('desktopPedalboard');
 else syncStudioSectionBar();
 setupDockResize();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initStudioSectionSwitcher,{once:true});
else setTimeout(initStudioSectionSwitcher,0);

/* NAV FIT: la barra superior nunca recorta ni pierde controles.
   Si algo no cabe, aplica niveles .nf1….nf8 (clips.css) que compactan por prioridad:
   versión → conmutador del reloj → Interfaz → Cover → logo compacto → transporte → master → MASTERIZAR. */
function initNavFit(){
 const hdr=document.querySelector('header.desktop-transport');
 if(!hdr||hdr.__navFit)return;hdr.__navFit=true;
 const MAX=8;
 const logo=hdr.querySelector('.logo');
 if(logo&&!logo.getAttribute('aria-label'))logo.setAttribute('aria-label',logo.title||'Capsule');
 const modules=()=>[...hdr.children].filter(e=>e.id!=='transportOptions'&&e.offsetWidth>0);
 const overflows=()=>{
  if(hdr.scrollWidth>hdr.clientWidth+1)return true;
  const hr=hdr.getBoundingClientRect();
  const boxes=[];
  for(const m of modules()){
   const r=m.getBoundingClientRect();
   if(r.left<hr.left-0.5||r.right>hr.right+0.5)return true;
   if(m.scrollWidth>m.clientWidth+1)return true;
   for(const b of boxes)if(r.left<b.right-1&&b.left<r.right-1&&r.top<b.bottom-1&&b.top<r.bottom-1)return true;
   boxes.push(r);
  }
  const clock=document.getElementById('transportClock');
  if(clock&&clock.offsetWidth>0&&clock.scrollWidth>clock.clientWidth+1)return true;
  for(const b of hdr.querySelectorAll('.transport-utilities > button, .logo'))if(b.offsetWidth>0&&b.scrollWidth>b.clientWidth+1)return true;
  return false;
 };
 const apply=n=>{for(let i=1;i<=MAX;i++)hdr.classList.toggle('nf'+i,i<=n);hdr.dataset.fit=String(n)};
 const fit=()=>{let n=0;apply(0);while(n<MAX&&overflows()){n++;apply(n)}return n};
 let timer=0;
 const schedule=()=>{clearTimeout(timer);timer=setTimeout(fit,16)};
 if(typeof ResizeObserver==='function'){let lastW=-1;new ResizeObserver(entries=>{const w=Math.round(entries[0].contentRect.width);if(w!==lastW){lastW=w;schedule()}}).observe(hdr)}
 addEventListener('resize',schedule);
 const clock=document.getElementById('transportClock');
 if(clock)new MutationObserver(schedule).observe(clock,{attributes:true,attributeFilter:['data-mode']});
 document.fonts?.ready?.then(schedule);
 window.__navFit=fit;
 fit();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initNavFit,{once:true});
else setTimeout(initNavFit,0);
