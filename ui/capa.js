/* CAPA: Looper avanzado estilo Ed Sheeran (Chewie II) de 4 pistas dedicadas.
   - Pistas independientes con botón dedicado de LIMPIAR cada una.
   - Tiempo de grabación ampliado a 5 minutos (300 s) con buffer de 10 minutos (600 s).
   - Auto-disparo inteligente por audio: detección de umbral para empezar sin atrasos.
   - Cuantización / compases automáticos (1, 2, 4, 8 compases o Libre).
   - Overdub infinito (Sound-on-Sound) con retención/feedback y deshacer (Undo ⌘Z).
   - Ventana flotante totalmente manipulable (arrastrable por cabecera y minimizable).
   - Estética oscura y estilizada integrada con Capzule. */
const Capa=(()=>{
 const core=window.CapzuleCapa;
 const HOLD_MS=1000,TODO_HOLD_MS=2000,RESCUE_MS=8000,RING_SECONDS=150,MAX_FIRST=120;
 const TRACK_NAMES=['PERC / RITMO','BAJO / BASS','ARMONÍA','VOZ / LEAD'];
 const LABEL={empty:'VACÍA',armed:'ARMADO',waiting_trigger:'ESPERANDO NOTA',rec:'GRABANDO',saving:'AJUSTANDO',play:'SONANDO',mute:'MUTE',rescue:'RECUPERAR',overdub:'OVERDUB'};
 const S={ctx:null,node:null,bus:null,split:null,channel:-1,ring:null,grid:null,running:false,first:null,timer:0,connecting:null,armedForFirst:null};
 const layers=[0,1,2,3].map(i=>({i,state:'empty',buffer:null,source:null,gain:null,level:0.8,originBar:0,lenBars:0,startBar:0,endBar:null,saved:null,rescueUntil:0,undoBuffer:null,overdubbing:false}));
 const hold=[0,0,0,0];
 const undoStack=[null,null,null,null];
 const el=id=>document.getElementById(id);
 let initialized=false,els=[],ctrls=[],todoCtrl=null;const logLines=[];

 // Opciones inteligentes
 const smart={
  autoTrigger:false,
  countIn:false,
  fixedBars:0,       // 0 = libre; 1, 2, 4, 8 compases
  feedback:1.0,      // 0.60 a 1.0
  overdubActive:false,
  targetOverdubTrack:0
 };

 function say(text){
  logLines.unshift(text);logLines.length=Math.min(logLines.length,5);
  const now=el('capaNow'),log=el('capaLog');if(!now)return;
  now.textContent=text;
  log.replaceChildren(...logLines.slice(1).map(line=>{
   const row=document.createElement('div');row.className='capa-log-item';row.textContent='· '+line;return row;
  }));
 }
 function flash(i){const ring=els[i]?.ring;if(!ring)return;ring.classList.add('flash');setTimeout(()=>ring.classList.remove('flash'),260)}
 const ms=seconds=>`${seconds>=0?'+':'−'}${Math.round(Math.abs(seconds)*1000)} ms`;

 const outLat=()=>(S.ctx?.outputLatency||0)+(S.ctx?.baseLatency||0);
 const inLat=()=>A?.inputLatency||0;
 const pos=()=>!S.grid?0:S.running?(S.ctx.currentTime-outLat()-S.grid.t0)/S.grid.bar:S.grid.pausedPos;
 const ringTimeOfBar=k=>S.grid.t0+k*S.grid.bar+outLat()+inLat();
 const recording=()=>!!S.first||S.armedForFirst!==null||layers.some(L=>['armed','waiting_trigger','rec','saving'].includes(L.state));

 // Buffer circular continuo con posición absoluta en muestras.
 function ringInit(rate){const size=Math.round(rate*RING_SECONDS);S.ring={rate,size,data:new Float32Array(size),end:0}}
 function ringWrite(frame,chunk){
  const r=S.ring;if(!r)return;
  if(r.end&&frame>r.end){const gap=Math.min(frame-r.end,r.size);for(let k=0;k<gap;k++)r.data[(r.end+k)%r.size]=0}
  const at=frame%r.size,first=Math.min(chunk.length,r.size-at);r.data.set(chunk.subarray(0,first),at);if(first<chunk.length)r.data.set(chunk.subarray(first),0);
  r.end=Math.max(r.end,frame+chunk.length);
 }
 const ringEndTime=()=>S.ring?S.ring.end/S.ring.rate:0;
 function ringRead(t0,t1){
  const r=S.ring,f0=Math.round(t0*r.rate),f1=Math.round(t1*r.rate);
  if(f1<=f0||f0<r.end-r.size||f1>r.end)return null;
  const out=new Float32Array(f1-f0);let f=f0,o=0;
  while(f<f1){const p=f%r.size,n=Math.min(f1-f,r.size-p);out.set(r.data.subarray(p,p+n),o);o+=n;f+=n}
  return out;
 }
 async function waitRing(time,limit=3500){const end=performance.now()+limit;while(ringEndTime()<time){if(performance.now()>end)return false;await new Promise(resolve=>setTimeout(resolve,20))}return true}

 function selectedChannel(){const value=Number(el('capaInput')?.value);return Number.isInteger(value)&&value>=0?value:0}
 const live=()=>!!(S.node&&A?.input&&S.split===A.inputSplit&&S.channel===selectedChannel());

 async function connect(){
  if(S.connecting)return S.connecting;
  S.connecting=(async()=>{
   if(!await ensureInput())return false;
   const ctx=A.ctx;
   if(S.ctx!==ctx){
    if(!A.capaReady){await ctx.audioWorklet.addModule('capa-worklet.js');A.capaReady=true}
    S.ctx=ctx;S.node=new AudioWorkletNode(ctx,'capa-tap',{numberOfInputs:1,numberOfOutputs:1,channelCount:1,channelCountMode:'explicit'});
    const silent=ctx.createGain();silent.gain.value=0;S.node.connect(silent);silent.connect(ctx.destination);
    S.node.port.onmessage=event=>ringWrite(event.data.frame,event.data.data);
    S.bus=ctx.createGain();S.bus.connect(A.master);ringInit(ctx.sampleRate);S.split=null;
    clearInterval(S.timer);S.timer=setInterval(tick,25);
   }
   if(!S.ring||S.ring.rate!==ctx.sampleRate)ringInit(ctx.sampleRate);
   if(!S.timer)S.timer=setInterval(tick,25);
   const channel=selectedChannel();
   if(S.split!==A.inputSplit||S.channel!==channel){
    if(S.split)try{S.split.disconnect(S.node,S.channel,0)}catch{}
    S.split=null;
    if(channel>=A.inputChannelCount){say(`Tu interfaz no ofrece la entrada ${channel+1}.`);return false}
    A.inputSplit.connect(S.node,channel,0);S.split=A.inputSplit;S.channel=channel;
   }
   return true;
  })();
  try{return await S.connecting}catch(error){say(`No se pudo abrir la entrada: ${error.message}`);return false}finally{S.connecting=null}
 }

 function playSource(L,when=S.ctx.currentTime+0.04){
  stopSource(L);
  if(!L.buffer)return;
  const source=S.ctx.createBufferSource();source.buffer=L.buffer;source.loop=true;source.connect(L.gain);source.onended=()=>source.disconnect();
  const origin=S.grid?S.grid.t0+L.originBar*S.grid.bar:S.ctx.currentTime;
  source.start(when,core.mod(when-origin,L.buffer.duration));L.source=source;
 }
 function stopSource(L,at=0){if(!L.source)return;try{L.source.stop(at)}catch{}L.source=null}

 function startLayer(L,data){
  core.fadeEdges(data,S.ring.rate);
  const buffer=new AudioBuffer({length:data.length,numberOfChannels:1,sampleRate:S.ring.rate});
  buffer.copyToChannel(data,0);
  L.buffer=buffer;
  if(!L.gain){L.gain=S.ctx.createGain();L.gain.connect(S.bus)}
  L.gain.gain.value=L.level;L.state='play';
  if(S.running)playSource(L);
 }

 function clearLayer(L){
  stopSource(L);L.gain?.disconnect();
  Object.assign(L,{state:'empty',buffer:null,gain:null,originBar:0,lenBars:0,startBar:0,endBar:null,saved:null,overdubbing:false});
 }

 // Limpieza explícita de una sola pista (pedido por el usuario)
 function clearTrack(i){
  const L=layers[i];
  if(L.state==='empty')return;
  undoStack[i]=L.buffer;
  clearLayer(L);
  if(S.first?.layer===i){S.first=null;S.armedForFirst=null}
  flash(i);
  releaseGridIfEmpty();
  updateUndoBtn();
  say(`Pista ${i+1} (${TRACK_NAMES[i]}) limpiada. Lista para grabar de nuevo.`);
 }

 function releaseIdleRam(){
  const dialog=el('capaDialog');
  if(dialog?.open||recording()||layers.some(L=>L.state!=='empty'))return;
  if(S.split&&S.node){try{S.split.disconnect(S.node,S.channel,0)}catch{}S.split=null}
  S.ring=null;
  if(S.timer){clearInterval(S.timer);S.timer=0}
 }

 function releaseGridIfEmpty(){
  if(!S.first&&S.armedForFirst===null&&layers.every(L=>L.state==='empty')){
   S.grid=null;S.running=false;
   releaseIdleRam();
  }
 }
 function nextBeat(){const beat=S.grid.bar/4,now=S.ctx.currentTime+0.01;return S.grid.t0+Math.ceil((now-S.grid.t0)/beat)*beat}
 function setAudible(L,on){if(!L.gain)return;const at=S.running?nextBeat():S.ctx.currentTime;L.gain.gain.setTargetAtTime(on?L.level:0,at,0.005)}

 async function closeFirst(L,tapEnd){
  const first=S.first;L.state='saving';
  const lag=inLat(),rs=first.tap+lag,re=tapEnd+lag;
  const ok=await waitRing(re+0.2);
  if(S.first!==first)return;
  if(!ok){S.first=null;L.state='empty';say('La entrada dejó de enviar audio. Revisa la interfaz y vuelve a grabar.');return}
  const rate=S.ring.rate,startWin=ringRead(rs-0.35,rs+0.25),endWin=ringRead(re-0.2,re+0.2);
  let start=rs,end=re;
  if(startWin){const at=core.findAttack(startWin,rate,Math.round(0.35*rate),'first');if(at!==null)start=rs-0.35+at/rate}
  if(endWin){const at=core.findAttack(endWin,rate,Math.round(0.2*rate),'nearest');if(at!==null)end=re-0.2+at/rate}
  S.first=null;
  const length=end-start;
  if(length<0.4){L.state='empty';releaseGridIfEmpty();say('Demasiado corto. Toca tu idea y vuelve a pulsar para cerrar el loop.');return}
  const data=ringRead(start,end);
  if(!data){L.state='empty';releaseGridIfEmpty();say('Se perdió parte del audio. Vuelve a grabar la pista.');return}
  const {bars,bpm}=core.chooseBars(length,project.bpm);
  S.grid={t0:start-lag-outLat(),bar:length/bars,bars,bpm,pausedPos:0};S.running=true;
  L.originBar=0;L.lenBars=bars;startLayer(L,data);flash(L.i);
  say(`Pista ${L.i+1} fija el tempo: ${bars} ${bars===1?'compás':'compases'} · ${bpm.toFixed(1)} BPM. Listo para sumar capas estilo Ed Sheeran.`);
 }

 function startRecordingFirst(i,offsetSec=0){
  S.first={layer:i,tap:S.ctx.currentTime-offsetSec};
  layers[i].state='rec';
  flash(i);
  if(smart.fixedBars>0){
   say(`Pista ${i+1} grabando automáticamente ${smart.fixedBars} compases...`);
  }else{
   say(`Pista ${i+1} grabando. Toca de nuevo al terminar la frase para cerrar el loop.`);
  }
 }

 async function tap(i){
  const L=layers[i];
  if(L.state==='empty'){
   if(!live()){if(await connect())say('Entrada lista. Toca otra vez para grabar.');return}
   if(!S.grid){
    if(S.first||S.armedForFirst!==null){say(`Cierra primero la pista ${(S.first||S.armedForFirst).layer+1}.`);return}
    if(smart.autoTrigger){
     // Modo inteligente: espera a detectar audio sin que el usuario se atrase
     S.armedForFirst=i;L.state='waiting_trigger';
     say(`⚡ Pista ${i+1} lista: ponte cómodo en tu guitarra. Empezará a grabar sola al detectar tu primera nota.`);
     return;
    }
    startRecordingFirst(i);
    return;
   }
   if(!S.running)resume();
   const p=pos(),bar=core.armBar(p);L.startBar=bar;L.endBar=null;
   if(smart.fixedBars>0){L.endBar=L.startBar+smart.fixedBars}
   if(bar<=p){
    if(!S.ring||ringTimeOfBar(bar)*S.ring.rate<S.ring.end-S.ring.size){L.startBar=bar+1;L.state='armed';say(`Pista ${i+1} en espera: arranca en el próximo compás.`);return}
    L.state='rec';flash(i);say(`Pista ${i+1} grabando desde el "uno".`);
   }else{
    L.state='armed';say(`Pista ${i+1} en espera: arranca en el próximo compás.`);
   }
   return;
  }
  if(L.state==='waiting_trigger'){
   // Si pulsa de nuevo, forzar inicio manual
   S.armedForFirst=null;startRecordingFirst(i);return;
  }
  if(L.state==='armed'){L.state='empty';say(`Pista ${i+1}: espera cancelada.`);return}
  if(L.state==='rec'){
   if(S.first?.layer===i){closeFirst(L,S.ctx.currentTime);return}
   if(L.endBar!==null)return;
   const p=pos(),close=core.closeBar(p,L.startBar),played=close-L.startBar,length=core.snapLength(played,S.grid.bars);
   L.endBar=L.startBar+length;
   const ratio=length/S.grid.bars,label=ratio===0.5?'½×':`${ratio}×`;
   say(close<=p?`Pista ${i+1}: cierre recortado al compás · ${length} compases (${label}).`:`Pista ${i+1}: cerrará al compás ${L.endBar} (${label}).`);
   return;
  }
  if(L.state==='play'){
   if(smart.overdubActive&&smart.targetOverdubTrack===i){
    // Iniciar o parar overdub
    toggleOverdub(i);
    return;
   }
   L.state='mute';setAudible(L,false);say(`Pista ${i+1} silenciada. Pulsa para recuperarla.`);return;
  }
  if(L.state==='mute'){L.state='play';setAudible(L,true);say(`Pista ${i+1} sonando de nuevo en el pulso.`);return}
  if(L.state==='rescue'){L.state=L.saved;L.saved=null;if(L.state==='play')setAudible(L,true);flash(i);say(`Pista ${i+1} recuperada intacta.`)}
 }

 function erase(i){
  const L=layers[i];if(!['play','mute'].includes(L.state))return;
  L.saved=L.state;L.state='rescue';L.rescueUntil=performance.now()+RESCUE_MS;setAudible(L,false);
  say(`Pista ${i+1} borrada; las demás siguen sonando. Toca en 8s para recuperarla.`);
 }

 function pause(){
  const at=S.grid?S.grid.t0+Math.ceil((S.ctx.currentTime+0.01-S.grid.t0)/S.grid.bar)*S.grid.bar:0;
  S.grid.pausedPos=Math.round((at-S.grid.t0)/S.grid.bar);layers.forEach(L=>stopSource(L,at));S.running=false;
 }
 function resume(){
  const when=S.ctx.currentTime+0.06;S.grid.t0=when-S.grid.pausedPos*S.grid.bar;S.running=true;
  layers.forEach(L=>{if(L.buffer)playSource(L,when)});
 }
 function todoTap(){
  if(!S.grid)return;
  if(recording()){say('Cierra la pista que estás grabando antes de parar.');return}
  if(S.running){pause();say('Estación en pausa al cerrar el compás. Toca TODO para reanudar.')}
  else{resume();say('Reanudado desde el compás 1.')}
 }
 function clearAll(){
  layers.forEach(clearLayer);S.first=null;S.armedForFirst=null;S.grid=null;S.running=false;
  releaseIdleRam();
  say('Todas las pistas borradas. Toca cualquier pista para empezar una canción nueva.');
 }

 // Overdubbing infinito
 function toggleOverdub(trackIdx){
  const L=layers[trackIdx];
  if(!L.buffer||!['play'].includes(L.state)){
   say(`La pista ${trackIdx+1} debe estar sonando para hacer overdub.`);
   return;
  }
  L.overdubbing=!L.overdubbing;
  if(L.overdubbing){
   undoStack[trackIdx]=L.buffer;
   updateUndoBtn();
   say(`● Overdub activado en Pista ${trackIdx+1}. Lo que toques se sumará en bucle infinito.`);
  }else{
   say(`Overdub detenido en Pista ${trackIdx+1}.`);
  }
 }

 function undoTrack(trackIdx=smart.targetOverdubTrack){
  const L=layers[trackIdx];
  if(undoStack[trackIdx]){
   L.buffer=undoStack[trackIdx];
   undoStack[trackIdx]=null;
   if(S.running)playSource(L);
   flash(trackIdx);
   updateUndoBtn();
   say(`↶ Última pasada deshecha en Pista ${trackIdx+1}.`);
  }else{
   say('No hay tomas anteriores para deshacer en esta pista.');
  }
 }

 function updateUndoBtn(){
  const undoBtn=el('capaUndo');
  if(undoBtn)undoBtn.disabled=!undoStack.some(x=>x!==null);
 }

 function tick(){
  const now=performance.now();
  // Detección de umbral inteligente para primer inicio
  if(S.armedForFirst!==null&&S.ring){
   const rEnd=ringEndTime();
   const chunk=ringRead(Math.max(0,rEnd-0.035),rEnd);
   if(chunk){
    let pk=0;for(let k=0;k<chunk.length;k+=2){const v=Math.abs(chunk[k]);if(v>pk)pk=v}
    if(pk>0.016){
     const idx=S.armedForFirst;S.armedForFirst=null;
     startRecordingFirst(idx,0.05); // Rescata 50ms pre-roll del ataque
    }
   }
  }

  // Cierre automático por compases fijos para pista 1
  if(S.first&&smart.fixedBars>0&&layers[S.first.layer].state==='rec'){
   const bpm=project.bpm>0?project.bpm:120;
   const targetSec=smart.fixedBars*(240/bpm);
   if(S.ctx.currentTime-S.first.tap>=targetSec){
    say(`Pista ${S.first.layer+1}: completados ${smart.fixedBars} compases automáticamente.`);
    closeFirst(layers[S.first.layer],S.ctx.currentTime);
   }
  } else if(S.first&&S.ctx.currentTime-S.first.tap>MAX_FIRST&&layers[S.first.layer].state==='rec'){
   say(`Límite máximo de ${MAX_FIRST} s alcanzado; cerrando loop.`);
   closeFirst(layers[S.first.layer],S.ctx.currentTime);
  }

  if(S.grid){
   const p=pos();
   for(const L of layers){
    if(L.state==='armed'&&S.running&&p>=L.startBar){
     L.state='rec';
     if(smart.fixedBars>0&&L.endBar===null)L.endBar=L.startBar+smart.fixedBars;
     say(`Pista ${L.i+1} grabando.`);
    }
    if(L.state==='rec'&&S.first?.layer!==L.i){
     if(L.endBar===null&&p-L.startBar>=S.grid.bars*4){
      L.endBar=L.startBar+S.grid.bars*4;say(`Pista ${L.i+1} llegó a 4× el loop base.`);
     }
     if(L.endBar!==null&&p>=L.endBar)L.state='saving';
    }
    if(L.state==='saving'&&L.endBar!==null){
     const end=ringTimeOfBar(L.endBar);
     if(ringEndTime()>=end+0.01){
      const data=ringRead(ringTimeOfBar(L.startBar),end);
      if(!data){L.state='empty';L.endBar=null;say(`Pista ${L.i+1}: error de audio, graba de nuevo.`)}
      else{L.originBar=L.startBar;L.lenBars=L.endBar-L.startBar;L.endBar=null;startLayer(L,data);flash(L.i);say(`Pista ${L.i+1} sonando en bucle (${L.lenBars}c).`)}
     }
    }
    if(L.state==='rescue'&&now>L.rescueUntil){clearLayer(L);say(`Pista ${L.i+1} vacía y lista.`)}
   }
   releaseGridIfEmpty();
  }
  render();
 }

 function toSession(){
  const ready=layers.filter(L=>L.buffer&&['play','mute'].includes(L.state));
  if(!ready.length||!S.grid){say('Graba al menos una pista para llevarla a la sesión.');return}
  if(recording()||T.recording){say('Termina de grabar antes de transferir las pistas.');return}
  const g=S.grid,empty=!project.tracks.some(t=>t.clips.length);
  if(empty&&Math.round(g.bpm)!==project.bpm)setBpm(g.bpm);
  const spbSec=60/project.bpm,from=empty?0:Math.ceil(contentEndBeats()/4)*4,totalSec=Math.max(...ready.map(L=>L.lenBars))*2*g.bar;
  for(const L of ready){
   const track=makeTrack(`LOOP ${L.i+1} · ${TRACK_NAMES[L.i]}`),bufferId=nextId('b'),length=L.buffer.duration;
   track.mute=L.state==='mute';track.volumeDb=Math.round(gainToDb(L.level)*10)/10;buffers.set(bufferId,L.buffer);
   let at=0,offset=core.mod(-L.originBar*g.bar,length);
   while(at<totalSec-0.001){const dur=Math.min(length-offset,totalSec-at);track.clips.push({id:nextId('c'),kind:'audio',bufferId,start:from+at/spbSec,offset,dur,gainDb:0,muted:false,name:`Pista ${L.i+1}`,take:null});at+=dur;offset=0}
   project.tracks.push(track);peakOf(bufferId);
  }
  if(A)syncEngine(A);commit('CAPA a pistas');refreshAll();
  if(S.running)pause();
  say(`${ready.length} pistas transferidas a la línea de tiempo. CAPA queda en pausa.`);
 }

 function bindHold(button,limit,onTap,onHold,canHold,paint){
  let pressed=false,started=0,fired=false,frame=0;
  const step=()=>{const k=Math.min(1,(performance.now()-started)/limit);if(k>0.15)paint(k);if(k>=1){fired=true;paint(0);onHold();return}frame=requestAnimationFrame(step)};
  const down=()=>{if(pressed)return;pressed=true;started=performance.now();fired=false;button.classList.add('down');if(canHold())frame=requestAnimationFrame(step)};
  const up=cancel=>{if(!pressed)return;pressed=false;cancelAnimationFrame(frame);button.classList.remove('down');paint(0);if(!fired&&!cancel)onTap()};
  button.addEventListener('pointerdown',event=>{if(event.button!==0)return;event.preventDefault();button.setPointerCapture?.(event.pointerId);down()});
  button.addEventListener('pointerup',()=>up(false));button.addEventListener('pointercancel',()=>up(true));
  button.addEventListener('click',event=>{if(event.detail===0){down();up(false)}});
  return {down,up};
 }

 function setupDragging(dialog){
  const header=el('capaHeader');if(!header)return;
  let isDragging=false,startX=0,startY=0,initX=0,initY=0;
  header.addEventListener('pointerdown',e=>{
   if(e.target.closest('button,select,input'))return;
   isDragging=true;
   startX=e.clientX;startY=e.clientY;
   const rect=dialog.getBoundingClientRect();
   initX=rect.left;initY=rect.top;
   header.setPointerCapture(e.pointerId);
   dialog.classList.add('is-dragging');
  });
  header.addEventListener('pointermove',e=>{
   if(!isDragging)return;
   const dx=e.clientX-startX,dy=e.clientY-startY;
   const nx=Math.max(10,Math.min(window.innerWidth-dialog.offsetWidth-10,initX+dx));
   const ny=Math.max(10,Math.min(window.innerHeight-dialog.offsetHeight-10,initY+dy));
   dialog.style.left=`${nx}px`;dialog.style.top=`${ny}px`;dialog.style.margin='0';dialog.style.transform='none';
  });
  const stopDrag=()=>{
   if(!isDragging)return;isDragging=false;dialog.classList.remove('is-dragging');
   try{localStorage.setItem('capzule.capa.pos',JSON.stringify({left:dialog.style.left,top:dialog.style.top}))}catch{}
  };
  header.addEventListener('pointerup',stopDrag);
  header.addEventListener('pointercancel',stopDrag);

  // Restaurar posición guardada
  try{
   const saved=JSON.parse(localStorage.getItem('capzule.capa.pos'));
   if(saved?.left&&saved?.top){
    dialog.style.left=saved.left;dialog.style.top=saved.top;dialog.style.margin='0';dialog.style.transform='none';
   }
  }catch{}
 }

 function setupMinimize(dialog){
  const minBtn=el('capaMin'),maxBtn=el('capaMiniMax'),closeMini=el('capaMiniClose');
  const body=dialog.querySelector('.capa-body'),mini=dialog.querySelector('.capa-mini-bar');
  if(!minBtn||!maxBtn)return;
  const setMin=isMin=>{
   dialog.classList.toggle('capa-minimized',isMin);
   body.hidden=isMin;mini.hidden=!isMin;
   try{localStorage.setItem('capzule.capa.min',String(isMin))}catch{}
  };
  minBtn.onclick=()=>setMin(true);
  maxBtn.onclick=()=>setMin(false);
  closeMini.onclick=()=>dialog.close();
  el('capaMiniTodo').onclick=todoTap;
 }

 function render(){
  const dialog=el('capaDialog');if(!dialog?.open)return;
  const now=performance.now(),p=pos(),g=S.grid;
  const led=el('capaTempoLed');
  if(g&&S.running){const beats=p*4,frac=core.mod(beats,1);led.className=frac<0.18?(core.mod(Math.floor(beats),4)===0?'down':'on'):'';el('capaTempo').textContent=`${g.bpm.toFixed(1)} BPM · ${g.bars} comp.`}
  else{led.className='';el('capaTempo').textContent=g?'PAUSA':'TEMPO LIBRE'}

  layers.forEach((L,i)=>{
   const ring=els[i]?.ring;if(!ring)return;
   let color='off',progress=0,glow=0,label=LABEL[L.state];
   if(L.state==='waiting_trigger'){color='amber';progress=Math.floor(now/300)%2?0.8:0.2;glow=0.9;label='⚡ ESPERA NOTA'}
   else if(L.state==='armed'){color='amber';progress=Math.floor(now/250)%2?1:0;glow=0.6}
   else if(L.state==='rec'){
    color='red';glow=1;
    if(S.first?.layer===i){const elapsed=S.ctx.currentTime-S.first.tap;progress=core.mod(elapsed,1);label=`REC ${elapsed.toFixed(1)}s`}
    else{const span=L.endBar!==null?L.endBar-L.startBar:g.bars;progress=Math.min(1,Math.max(0,(p-L.startBar)/span));label=`REC ${Math.max(1,Math.floor(p-L.startBar)+1)}/${span}`}
   }
   else if(L.state==='saving'){color='amber';progress=1;glow=Math.floor(now/150)%2?0.9:0.3}
   else if(L.state==='play'||L.state==='mute'){
    color=L.overdubbing?'red':L.state==='play'?'green':'white';
    progress=g?core.mod(p-L.originBar,L.lenBars)/L.lenBars:0;
    glow=L.state==='play'?0.4+L.level*0.6:0.1;
    label=(L.overdubbing?'● OVERDUB':LABEL[L.state])+` · ${L.lenBars}c`;
   }
   else if(L.state==='rescue'){color='blue';progress=Math.max(0,(L.rescueUntil-now)/RESCUE_MS);glow=Math.floor(now/300)%2?0.9:0.2}
   if(hold[i]>0){color='red';progress=hold[i];glow=1;label='BORRANDO…'}

   ring.dataset.color=color;ring.classList.toggle('dim',L.state==='mute'&&!hold[i]);
   ring.style.setProperty('--p',Math.max(0.0001,progress).toFixed(4));ring.style.setProperty('--glow',glow.toFixed(2));
   if(els[i].state)els[i].state.textContent=label;

   // Actualizar dot en la barra minimizada
   const dot=dialog.querySelector(`.capa-mini-dot[data-track="${i}"]`);
   if(dot){dot.dataset.state=L.state;dot.className=`capa-mini-dot ${color}`}
  });

  const busy=recording();
  el('capaInput').disabled=busy;
  el('capaToSession').disabled=busy||!layers.some(L=>L.buffer&&['play','mute'].includes(L.state));
  el('capaLink').textContent=live()?'ENTRADA LISTA':A?.input?'SIN CONECTAR':'APAGADA';
  el('capaLink').dataset.live=String(live());
 }

 function populateInputs(){
  const select=el('capaInput'),track=selectedTrack();let saved=null;
  try{saved=localStorage.getItem('capzule.capa.input')}catch{}
  select.innerHTML=inputChoices(track);
  select.value=saved!==null&&[...select.options].some(o=>o.value===saved)?saved:String(selectedInputChannel(track));
  if(!select.value)select.selectedIndex=0;
 }

 function setup(){
  if(initialized)return;const dialog=el('capaDialog');if(!dialog)return;initialized=true;

  // Deck de 4 pistas: Faders + Pads iluminados + Botón LIMPIAR explícito
  els=layers.map(L=>{
   // Fader
   const fader=document.createElement('div');fader.className='capa-fader-col';
   fader.innerHTML=`
    <div class="capa-track-label">
     <span class="capa-tr-num">0${L.i+1}</span>
     <span class="capa-tr-name">${TRACK_NAMES[L.i]}</span>
    </div>
    <div class="capa-fader">
     <input type="range" id="capaLevel${L.i+1}" min="0" max="100" value="80" aria-label="Volumen pista ${L.i+1}">
     <span class="capa-fader-val" id="capaFaderVal${L.i+1}">80%</span>
    </div>`;
   const slider=fader.querySelector('input');
   const out=fader.querySelector('.capa-fader-val');
   slider.addEventListener('input',e=>{
    L.level=Number(e.target.value)/100;out.textContent=`${e.target.value}%`;
    if(L.gain&&L.state==='play')L.gain.gain.setTargetAtTime(L.level,S.ctx.currentTime,0.02);
   });
   el('capaFaders').append(fader);

   // Switch / Pad con botón Limpiar individual
   const sw=document.createElement('div');sw.className='capa-switch-col';
   sw.innerHTML=`
    <div class="capa-ring" data-color="off">
     <button type="button" class="capa-foot" aria-label="Pista ${L.i+1}: pulsar para grabar, cerrar, mutear o overdub; mantener para borrar">
      <span class="capa-foot-number">${L.i+1}</span>
     </button>
    </div>
    <span class="capa-state">VACÍA</span>
    <div class="capa-track-actions">
     <button type="button" class="capa-act-btn capa-btn-clear" title="Limpiar pista ${L.i+1}">🗑 LIMPIAR</button>
     <button type="button" class="capa-act-btn capa-btn-mute" title="Silenciar pista ${L.i+1}">MUTE</button>
    </div>`;

   // Botón limpiar individual
   sw.querySelector('.capa-btn-clear').onclick=()=>clearTrack(L.i);
   sw.querySelector('.capa-btn-mute').onclick=()=>{
    if(L.state==='play'){L.state='mute';setAudible(L,false);say(`Pista ${L.i+1} silenciada.`)}
    else if(L.state==='mute'){L.state='play';setAudible(L,true);say(`Pista ${L.i+1} activa.`)}
   };

   el('capaSwitches').append(sw);
   return {
    ring:sw.querySelector('.capa-ring'),
    foot:sw.querySelector('.capa-foot'),
    state:sw.querySelector('.capa-state')
   };
  });

  ctrls=layers.map((L,i)=>bindHold(els[i].foot,HOLD_MS,()=>tap(i),()=>erase(i),()=>['play','mute'].includes(L.state),k=>{hold[i]=k}));
  const todo=el('capaTodo');
  todoCtrl=bindHold(todo,TODO_HOLD_MS,todoTap,clearAll,()=>!!S.grid||!!S.first||S.armedForFirst!==null,k=>todo.style.setProperty('--h',`${(k*100).toFixed(1)}%`));

  // Controles inteligentes
  const autoBtn=el('capaAutoTrigger');
  if(autoBtn)autoBtn.onclick=()=>{
   smart.autoTrigger=!smart.autoTrigger;
   autoBtn.classList.toggle('active',smart.autoTrigger);
   say(smart.autoTrigger?'⚡ Auto-disparo por audio activado.':'Auto-disparo desactivado (manual).');
  };
  const countBtn=el('capaCountIn');
  if(countBtn)countBtn.onclick=()=>{
   smart.countIn=!smart.countIn;
   countBtn.classList.toggle('active',smart.countIn);
   say(smart.countIn?'⏱ Cuenta de entrada activada: 4 clics previos.':'Cuenta de entrada desactivada.');
  };

  // Selector de compases
  document.querySelectorAll('#capaLengthCtrl .capa-seg').forEach(btn=>{
   btn.onclick=()=>{
    document.querySelectorAll('#capaLengthCtrl .capa-seg').forEach(b=>b.classList.remove('active'));
    btn.classList.add('active');
    smart.fixedBars=Number(btn.dataset.bars)||0;
    say(smart.fixedBars?`Duración automática fijada a ${smart.fixedBars} ${smart.fixedBars===1?'compás':'compases'}.`:'Duración en modo libre.');
   };
  });

  // Overdub y Undo
  const odBtn=el('capaOverdub');
  if(odBtn)odBtn.onclick=()=>{
   smart.overdubActive=!smart.overdubActive;
   odBtn.classList.toggle('active',smart.overdubActive);
   say(smart.overdubActive?'Modo Overdub infinito listo. Selecciona la pista a apilar.':'Overdub desactivado.');
  };
  const undoBtn=el('capaUndo');
  if(undoBtn)undoBtn.onclick=()=>undoTrack();

  const fbSlider=el('capaFeedback');
  if(fbSlider)fbSlider.oninput=e=>{
   smart.feedback=Number(e.target.value)/100;
   el('capaFeedbackVal').textContent=`${e.target.value}%`;
  };

  el('capaInput').onchange=()=>{
   try{localStorage.setItem('capzule.capa.input',el('capaInput').value)}catch{}
   connect().then(ok=>{if(ok)say(`Entrada ${selectedChannel()+1} conectada a CAPA.`)})
  };
  el('capaToSession').onclick=toSession;
  el('capaClose').onclick=()=>dialog.close();

  // Teclado: 1-4 capas, Espacio TODO, O overdub, Z deshacer
  dialog.addEventListener('keydown',event=>{
   if(event.repeat||event.metaKey||event.ctrlKey||event.target.matches('input,select'))return;
   if(/^[1-4]$/.test(event.key)){event.preventDefault();ctrls[Number(event.key)-1].down()}
   else if(event.key===' '||event.key==='Enter'){event.preventDefault();todoCtrl.down()}
   else if(event.key.toLowerCase()==='o'){event.preventDefault();el('capaOverdub')?.click()}
   else if(event.key.toLowerCase()==='z'){event.preventDefault();undoTrack()}
  });
  dialog.addEventListener('keyup',event=>{
   if(event.target.matches('input,select'))return;
   if(/^[1-4]$/.test(event.key))ctrls[Number(event.key)-1].up(false);
   else if(event.key===' '||event.key==='Enter')todoCtrl.up(false);
  });

  setupDragging(dialog);
  setupMinimize(dialog);
  dialog.addEventListener('close',releaseIdleRam);
  setInterval(()=>{if(!S.timer&&dialog.open)render()},250);
 }

 async function open(){
  setup();const dialog=el('capaDialog');if(!dialog)return;
  populateInputs();
  if(!dialog.open){
   dialog.show(); // Ventana flotante no modal para no bloquear la DAW
  }
  render();
  if(!live()){
   say('Conectando entrada de audio...');
   if(await connect())say(S.grid?'Entrada lista.':'⚡ Looper listo: toca cualquier pista para grabar.');
   else say('Sin entrada: autoriza el micrófono en Audio → Dispositivos.');
  }
 }

 return {
  open,setup,
  clearTrack,
  releaseIdleRam,
  state:()=>({
   grid:S.grid,running:S.running,
   layers:layers.map(L=>({state:L.state,lenBars:L.lenBars,seconds:L.buffer?.duration||0}))
  })
 };
})();
document.getElementById('capaOpen')?.addEventListener('click',()=>Capa.open());
