/* CAPA: looper de 4 capas en la misma canción.
   Tocar graba, cierra, mutea o recupera; mantener 1 s borra solo esa capa; TODO para, reanuda o (2 s) borra todo.
   La entrada se guarda siempre en un buffer circular: así el inicio y el cierre se corrigen después del pisotón. */
const Capa=(()=>{
 const core=window.CapzuleCapa;
 const HOLD_MS=1000,TODO_HOLD_MS=2000,RESCUE_MS=8000,RING_SECONDS=130,MAX_FIRST=30;
 const LABEL={empty:'VACÍA',armed:'ESPERA',rec:'GRABANDO',saving:'CERRANDO',play:'SONANDO',mute:'MUTE',rescue:'RECUPERAR'};
 const S={ctx:null,node:null,bus:null,split:null,channel:-1,ring:null,grid:null,running:false,first:null,timer:0,connecting:null};
 const layers=[0,1,2,3].map(i=>({i,state:'empty',buffer:null,source:null,gain:null,level:0.8,originBar:0,lenBars:0,startBar:0,endBar:null,saved:null,rescueUntil:0}));
 const hold=[0,0,0,0];
 const el=id=>document.getElementById(id);
 let initialized=false,els=[],ctrls=[],todoCtrl=null;const logLines=[];

 function say(text){logLines.unshift(text);logLines.length=Math.min(logLines.length,4);const now=el('capaNow'),log=el('capaLog');if(!now)return;now.textContent=text;log.replaceChildren(...logLines.slice(1).map(line=>{const row=document.createElement('div');row.textContent='· '+line;return row}))}
 function flash(i){const ring=els[i]?.ring;if(!ring)return;ring.classList.add('flash');setTimeout(()=>ring.classList.remove('flash'),260)}
 const ms=seconds=>`${seconds>=0?'+':'−'}${Math.round(Math.abs(seconds)*1000)} ms`;

 // Tiempos: el reloj de programación (ctx) suena outLat después; lo tocado llega al buffer inLat después de sonar.
 const outLat=()=>(S.ctx.outputLatency||0)+(S.ctx.baseLatency||0);
 const inLat=()=>A?.inputLatency||0;
 const pos=()=>!S.grid?0:S.running?(S.ctx.currentTime-outLat()-S.grid.t0)/S.grid.bar:S.grid.pausedPos;
 const ringTimeOfBar=k=>S.grid.t0+k*S.grid.bar+outLat()+inLat();
 const recording=()=>!!S.first||layers.some(L=>['armed','rec','saving'].includes(L.state));

 // Buffer circular con posición absoluta en muestras (la misma del AudioContext).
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
 async function waitRing(time,limit=3000){const end=performance.now()+limit;while(ringEndTime()<time){if(performance.now()>end)return false;await new Promise(resolve=>setTimeout(resolve,20))}return true}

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
  const source=S.ctx.createBufferSource();source.buffer=L.buffer;source.loop=true;source.connect(L.gain);source.onended=()=>source.disconnect();
  const origin=S.grid.t0+L.originBar*S.grid.bar;source.start(when,core.mod(when-origin,L.buffer.duration));L.source=source;
 }
 function stopSource(L,at=0){if(!L.source)return;try{L.source.stop(at)}catch{}L.source=null}
 function startLayer(L,data){
  core.fadeEdges(data,S.ring.rate);
  const buffer=new AudioBuffer({length:data.length,numberOfChannels:1,sampleRate:S.ring.rate});buffer.copyToChannel(data,0);
  L.buffer=buffer;L.gain=S.ctx.createGain();L.gain.gain.value=L.level;L.gain.connect(S.bus);L.state='play';
  if(S.running)playSource(L);
 }
 function clearLayer(L){stopSource(L);L.gain?.disconnect();Object.assign(L,{state:'empty',buffer:null,gain:null,originBar:0,lenBars:0,startBar:0,endBar:null,saved:null})}
 function releaseGridIfEmpty(){if(!S.first&&layers.every(L=>L.state==='empty')){S.grid=null;S.running=false}}
 // Mute y recuperación entran en el próximo pulso.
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
  if(length<0.4){L.state='empty';releaseGridIfEmpty();say('Demasiado corto. Toca, toca tu idea y vuelve a tocar en el "uno".');return}
  const data=ringRead(start,end);
  if(!data){L.state='empty';releaseGridIfEmpty();say('Se perdió parte del audio. Vuelve a grabar la capa.');return}
  const {bars,bpm}=core.chooseBars(length,project.bpm);
  S.grid={t0:start-lag-outLat(),bar:length/bars,bars,bpm,pausedPos:0};S.running=true;
  L.originBar=0;L.lenBars=bars;startLayer(L,data);flash(L.i);
  say(`Capa ${L.i+1}: ${bars} ${bars===1?'compás':'compases'} · ${bpm.toFixed(1)} BPM. Inicio ${ms(start-rs)} y cierre ${ms(end-re)} ajustados al ataque.`);
 }

 async function tap(i){
  const L=layers[i];
  if(L.state==='empty'){
   if(!live()){if(await connect())say('Entrada lista. Toca otra vez para grabar.');return}
   if(!S.grid){
    if(S.first){say(`Cierra primero la capa ${S.first.layer+1}.`);return}
    S.first={layer:i,tap:S.ctx.currentTime};L.state='rec';
    say(`Capa ${i+1} grabando. Toca otra vez al llegar al "uno" para cerrar el loop.`);return;
   }
   if(!S.running)resume();
   const p=pos(),bar=core.armBar(p);L.startBar=bar;L.endBar=null;
   if(bar<=p){
    if(!S.ring||ringTimeOfBar(bar)*S.ring.rate<S.ring.end-S.ring.size){L.startBar=bar+1;L.state='armed';say(`Capa ${i+1} en espera: empieza en el próximo compás.`);return}
    L.state='rec';flash(i);say(`Capa ${i+1} grabando desde el "uno": el buffer recuperó el inicio.`);
   }else{L.state='armed';say(`Capa ${i+1} en espera: empieza en el próximo compás.`)}
   return;
  }
  if(L.state==='armed'){L.state='empty';say(`Capa ${i+1}: espera cancelada.`);return}
  if(L.state==='rec'){
   if(S.first?.layer===i){closeFirst(L,S.ctx.currentTime);return}
   if(L.endBar!==null)return;
   const p=pos(),close=core.closeBar(p,L.startBar),played=close-L.startBar,length=core.snapLength(played,S.grid.bars);
   L.endBar=L.startBar+length;
   const ratio=length/S.grid.bars,label=ratio===0.5?'½×':`${ratio}×`;
   say(close<=p?`Capa ${i+1}: cierre recortado al compás · ${length} ${length===1?'compás':'compases'} (${label}).`:length!==played?`Capa ${i+1}: grabando hasta completar ${length} compases (${label} la primera capa).`:`Capa ${i+1}: cierra al terminar el compás (${label}).`);
   return;
  }
  if(L.state==='play'){L.state='mute';setAudible(L,false);say(`Capa ${i+1} muteada. Toca para recuperarla.`);return}
  if(L.state==='mute'){L.state='play';setAudible(L,true);say(`Capa ${i+1} de vuelta en el pulso.`);return}
  if(L.state==='rescue'){L.state=L.saved;L.saved=null;if(L.state==='play')setAudible(L,true);flash(i);say(`Capa ${i+1} recuperada intacta.`)}
 }
 function erase(i){
  const L=layers[i];if(!['play','mute'].includes(L.state))return;
  L.saved=L.state;L.state='rescue';L.rescueUntil=performance.now()+RESCUE_MS;setAudible(L,false);
  say(`Capa ${i+1} borrada; las demás siguen. Tócala en 8 s para recuperarla.`);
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
  if(recording()){say('Cierra la capa que estás grabando antes de parar.');return}
  if(S.running){pause();say('Todo se detiene al cerrar el compás. Toca TODO para reanudar.')}
  else{resume();say('Reanudado desde el "uno".')}
 }
 function clearAll(){layers.forEach(clearLayer);S.first=null;S.grid=null;S.running=false;say('Canción borrada. Toca cualquier capa para empezar de nuevo.')}

 function tick(){
  const now=performance.now();
  if(S.first&&S.ctx.currentTime-S.first.tap>MAX_FIRST&&layers[S.first.layer].state==='rec'){say(`La primera capa llegó a ${MAX_FIRST} s y se cerró sola.`);closeFirst(layers[S.first.layer],S.ctx.currentTime)}
  if(S.grid){
   const p=pos();
   for(const L of layers){
    if(L.state==='armed'&&S.running&&p>=L.startBar){L.state='rec';say(`Capa ${L.i+1} grabando. Toca para cerrar.`)}
    if(L.state==='rec'&&S.first?.layer!==L.i){
     if(L.endBar===null&&p-L.startBar>=S.grid.bars*4){L.endBar=L.startBar+S.grid.bars*4;say(`Capa ${L.i+1} llegó a 4× la primera y se cierra.`)}
     if(L.endBar!==null&&p>=L.endBar)L.state='saving';
    }
    if(L.state==='saving'&&L.endBar!==null){
     const end=ringTimeOfBar(L.endBar);
     if(ringEndTime()>=end+0.01){
      const data=ringRead(ringTimeOfBar(L.startBar),end);
      if(!data){L.state='empty';L.endBar=null;say(`Capa ${L.i+1}: se perdió audio. Vuelve a grabarla.`)}
      else{L.originBar=L.startBar;L.lenBars=L.endBar-L.startBar;L.endBar=null;startLayer(L,data);flash(L.i);say(`Capa ${L.i+1} sonando · ${L.lenBars} ${L.lenBars===1?'compás':'compases'}.`)}
     }
    }
    if(L.state==='rescue'&&now>L.rescueUntil){clearLayer(L);say(`Capa ${L.i+1} vacía y lista para grabar.`)}
   }
   releaseGridIfEmpty();
  }
  render();
 }

 function toSession(){
  const ready=layers.filter(L=>L.buffer&&['play','mute'].includes(L.state));
  if(!ready.length||!S.grid){say('Graba al menos una capa para llevarla a la sesión.');return}
  if(recording()||T.recording){say('Termina la grabación antes de llevar las capas a pistas.');return}
  const g=S.grid,empty=!project.tracks.some(t=>t.clips.length);
  if(empty&&Math.round(g.bpm)!==project.bpm)setBpm(g.bpm);
  const spbSec=60/project.bpm,from=empty?0:Math.ceil(contentEndBeats()/4)*4,totalSec=Math.max(...ready.map(L=>L.lenBars))*2*g.bar;
  for(const L of ready){
   const track=makeTrack(`CAPA ${L.i+1}`),bufferId=nextId('b'),length=L.buffer.duration;
   track.mute=L.state==='mute';track.volumeDb=Math.round(gainToDb(L.level)*10)/10;buffers.set(bufferId,L.buffer);
   // Posiciones en segundos: el audio queda continuo aunque el tempo de la sesión esté redondeado.
   let at=0,offset=core.mod(-L.originBar*g.bar,length);
   while(at<totalSec-0.001){const dur=Math.min(length-offset,totalSec-at);track.clips.push({id:nextId('c'),kind:'audio',bufferId,start:from+at/spbSec,offset,dur,gainDb:0,muted:false,name:`CAPA ${L.i+1}`,take:null});at+=dur;offset=0}
   project.tracks.push(track);peakOf(bufferId);
  }
  if(A)syncEngine(A);commit('CAPA a pistas');refreshAll();
  if(S.running)pause();
  say(`${ready.length} ${ready.length===1?'capa copiada':'capas copiadas'} a la sesión (2 vueltas de la más larga). CAPA queda en pausa.`);
 }

 // Dos gestos: tocar o mantener. El anillo se llena mientras mantienes; soltar antes cancela.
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

 function render(){
  const dialog=el('capaDialog');if(!dialog?.open)return;
  const now=performance.now(),p=pos(),g=S.grid;
  const led=el('capaTempoLed');
  if(g&&S.running){const beats=p*4,frac=core.mod(beats,1);led.className=frac<0.18?(core.mod(Math.floor(beats),4)===0?'down':'on'):'';el('capaTempo').textContent=`${g.bpm.toFixed(1)} BPM · ${g.bars} comp.`}
  else{led.className='';el('capaTempo').textContent=g?'PAUSA':'TEMPO LIBRE'}
  layers.forEach((L,i)=>{
   const ring=els[i].ring;let color='off',progress=0,glow=0,label=LABEL[L.state];
   if(L.state==='armed'){color='amber';progress=Math.floor(now/250)%2?1:0;glow=0.6}
   else if(L.state==='rec'){
    color='red';glow=1;
    if(S.first?.layer===i){const elapsed=S.ctx.currentTime-S.first.tap;progress=core.mod(elapsed,1);label=`GRABANDO ${elapsed.toFixed(1)} s`}
    else{const span=L.endBar!==null?L.endBar-L.startBar:g.bars;progress=Math.min(1,Math.max(0,(p-L.startBar)/span));label=`GRABANDO ${Math.max(1,Math.floor(p-L.startBar)+1)}/${span}`}
   }
   else if(L.state==='saving'){color='amber';progress=1;glow=Math.floor(now/150)%2?0.9:0.3}
   else if(L.state==='play'||L.state==='mute'){color=L.state==='play'?'green':'white';progress=g?core.mod(p-L.originBar,L.lenBars)/L.lenBars:0;glow=L.state==='play'?0.4+L.level*0.6:0.1;label+=` · ${L.lenBars}c`}
   else if(L.state==='rescue'){color='blue';progress=Math.max(0,(L.rescueUntil-now)/RESCUE_MS);glow=Math.floor(now/300)%2?0.9:0.2}
   if(hold[i]>0){color='red';progress=hold[i];glow=1;label='BORRANDO…'}
   ring.dataset.color=color;ring.classList.toggle('dim',L.state==='mute'&&!hold[i]);
   ring.style.setProperty('--p',Math.max(0.0001,progress).toFixed(4));ring.style.setProperty('--glow',glow.toFixed(2));
   els[i].state.textContent=label;
  });
  const busy=recording();
  el('capaInput').disabled=busy;
  el('capaToSession').disabled=busy||!layers.some(L=>L.buffer&&['play','mute'].includes(L.state));
  el('capaLink').textContent=live()?'ENTRADA LISTA':A?.input?'ENTRADA SIN CONECTAR':'ENTRADA APAGADA';
  el('capaLink').dataset.live=String(live());
 }

 function populateInputs(){
  const select=el('capaInput'),track=selectedTrack();let saved=null;
  try{saved=localStorage.getItem('capzule.capa.input')}catch{}
  select.innerHTML=inputChoices(track);
  select.value=saved!==null&&[...select.options].some(o=>o.value===saved)?saved:String(selectedInputChannel(track));
  if(!select.value)select.selectedIndex=0;
 }
 function keyTarget(event){return event.target.matches('select,input')}
 function setup(){
  if(initialized)return;const dialog=el('capaDialog');if(!dialog)return;initialized=true;
  els=layers.map(L=>{
   const fader=document.createElement('label');fader.className='capa-fader';
   fader.innerHTML=`<input type="range" id="capaLevel${L.i+1}" min="0" max="100" value="80" aria-label="Volumen capa ${L.i+1}"><span>VOL ${L.i+1}</span>`;
   fader.querySelector('input').addEventListener('input',event=>{L.level=Number(event.target.value)/100;if(L.gain&&L.state==='play')L.gain.gain.setTargetAtTime(L.level,S.ctx.currentTime,0.02)});
   el('capaFaders').append(fader);
   const sw=document.createElement('div');sw.className='capa-switch';
   sw.innerHTML=`<span class="capa-number">${L.i+1}</span><div class="capa-ring" data-color="off"><button type="button" class="capa-foot" aria-label="Capa ${L.i+1}: tocar para grabar, cerrar, mutear o recuperar; mantener 1 segundo para borrar"></button></div><span class="capa-state">VACÍA</span>`;
   el('capaSwitches').append(sw);
   return {ring:sw.querySelector('.capa-ring'),foot:sw.querySelector('.capa-foot'),state:sw.querySelector('.capa-state')};
  });
  ctrls=layers.map((L,i)=>bindHold(els[i].foot,HOLD_MS,()=>tap(i),()=>erase(i),()=>['play','mute'].includes(L.state),k=>{hold[i]=k}));
  const todo=el('capaTodo');
  todoCtrl=bindHold(todo,TODO_HOLD_MS,todoTap,clearAll,()=>!!S.grid||!!S.first,k=>todo.style.setProperty('--h',`${(k*100).toFixed(1)}%`));
  el('capaInput').onchange=()=>{try{localStorage.setItem('capzule.capa.input',el('capaInput').value)}catch{}connect().then(ok=>{if(ok)say(`Entrada ${selectedChannel()+1} conectada a CAPA.`)})};
  el('capaToSession').onclick=toSession;
  el('capaClose').onclick=()=>dialog.close();
  // 1–4 son las capas y la barra espaciadora es TODO; nada llega a los atajos del arreglo.
  dialog.addEventListener('keydown',event=>{
   event.stopPropagation();if(event.repeat||event.metaKey||event.ctrlKey||keyTarget(event))return;
   const foot=els.findIndex(item=>item.foot===event.target);
   if(/^[1-4]$/.test(event.key)){event.preventDefault();ctrls[Number(event.key)-1].down()}
   else if(event.key===' '||(event.key==='Enter'&&(foot>=0||event.target===todo))){event.preventDefault();if(foot>=0)ctrls[foot].down();else todoCtrl.down()}
  });
  dialog.addEventListener('keyup',event=>{
   event.stopPropagation();if(keyTarget(event))return;
   const foot=els.findIndex(item=>item.foot===event.target);
   if(/^[1-4]$/.test(event.key))ctrls[Number(event.key)-1].up(false);
   else if(event.key===' '||event.key==='Enter'){if(foot>=0)ctrls[foot].up(false);else todoCtrl.up(false)}
  });
  setInterval(()=>{if(!S.timer)render()},100);
 }
 async function open(){
  setup();const dialog=el('capaDialog');if(!dialog)return;
  populateInputs();if(!dialog.open)dialog.showModal();render();
  if(!live()){say('Conectando la entrada…');if(await connect())say(S.grid?'Entrada conectada.':'Toca cualquier capa para grabar. Toca otra vez en el "uno" para cerrar el loop.');else say('Sin entrada: autoriza el micrófono en Audio → Interfaz y entradas.')}
 }
 return {open,setup,state:()=>({grid:S.grid,running:S.running,layers:layers.map(L=>({state:L.state,lenBars:L.lenBars,seconds:L.buffer?.duration||0}))})};
})();
document.getElementById('capaOpen')?.addEventListener('click',()=>Capa.open());
