/* Línea de tiempo: regla adaptable al zoom (compases, tiempo o ambos), canción que siempre llena la vista
   y zoom suave con el trackpad anclado al cursor. */
const RULER_MODES={bars:'Compases',time:'Tiempo',both:'Compases y tiempo'};
let rulerMode=(()=>{try{const v=localStorage.getItem('capzule.ruler');return RULER_MODES[v]?v:'bars'}catch{return 'bars'}})();
const TIME_STEPS=[[0.1,2],[0.25,5],[0.5,5],[1,4],[2,4],[5,5],[10,5],[15,3],[30,3],[60,4],[120,4],[300,5],[600,5],[900,3],[1800,3],[3600,4],[7200,4]];

const baseSongBeats=songBeats;
songBeats=function(){const area=$('timelineScrollArea'),visible=area?area.clientWidth:0;return Math.max(baseSongBeats(),Math.ceil(visible/ui.pxPerBeat/4)*4+8)};

// 0:05 · 1:30 · 1:02:03; con décimas cuando el paso es menor a un segundo.
function rulerTime(seconds,step){
 const decimals=step===0.25?2:step<1?1:0,total=Math.round(seconds/step)*step,h=Math.floor(total/3600),m=Math.floor(total%3600/60),s=total-h*3600-m*60;
 const ss=decimals?s.toFixed(decimals).padStart(3+decimals,'0'):String(Math.round(s)).padStart(2,'0');
 return h?`${h}:${String(m).padStart(2,'0')}:${ss}`:`${m}:${ss}`;
}
drawRuler=function(){
 const canvas=$('rulerCanvas'),px=ui.pxPerBeat,beats=songBeats(),width=Math.max(4,beats*px),ratio=window.devicePixelRatio||1;
 const wPx=Math.min(8192,Math.max(4,Math.round(width*ratio))),hPx=Math.round(RULER_H*ratio);
 if(canvas.width!==wPx||canvas.height!==hPx){canvas.width=wPx;canvas.height=hPx;}
 canvas.style.width=`${width}px`;canvas.style.height=`${RULER_H}px`;
 const pen=canvas.getContext('2d');pen.setTransform(wPx/width,0,0,ratio,0,0);
 const bg=pen.createLinearGradient(0,0,0,RULER_H);bg.addColorStop(0,'#2c3137');bg.addColorStop(1,'#202428');pen.fillStyle=bg;pen.fillRect(0,0,width,RULER_H);
 pen.fillStyle='#16191c';pen.fillRect(0,0,width,STRIP_H);
 if(cycleValid()){
  const x1=project.cycle.start*px,x2=project.cycle.end*px;
  pen.fillStyle=project.cycle.on?'rgba(61,155,233,0.85)':'rgba(138,145,152,0.3)';pen.beginPath();pen.roundRect(x1,2,x2-x1,STRIP_H-4,3);pen.fill();
  pen.fillStyle=project.cycle.on?'#fff':'#c8ccd0';pen.font='700 9px Capzule Ubuntu, sans-serif';
  if(x2-x1>48)pen.fillText(project.cycle.on?'CICLO':'ciclo (L)',x1+6,11);
 }
 const top=STRIP_H,bars=rulerMode!=='time',time=rulerMode!=='bars';
 if(bars){
  const barPx=4*px,step=[1,2,4,8,16,32,64].find(n=>n*barPx>=56)||64;
  pen.font='600 11px Capzule Ubuntu, sans-serif';
  for(let bar=0;bar*4<=beats;bar++){
   const x=Math.round(bar*barPx)+0.5;
   if(bar%step===0){pen.fillStyle='#9aa3ab';pen.fillRect(x-0.5,top+3,1,time?14:RULER_H-top-3);pen.fillStyle='#e6eaee';pen.fillText(String(bar+1),x+4,top+13)}
   else if(barPx>=7){pen.fillStyle='#4d545c';pen.fillRect(x-0.5,time?top+10:RULER_H-11,1,time?7:11)}
   if(!time&&px>=12)for(let b=1;b<4;b++){pen.fillStyle='#3a4047';pen.fillRect(Math.round(x+b*px)-0.5,RULER_H-5,1,5)}
  }
 }
 if(time){
  const secPerPx=spb()/px,[step,div]=TIME_STEPS.find(([s])=>s/secPerPx>=(bars?66:76))||TIME_STEPS.at(-1),total=beats*spb();
  pen.font=bars?'500 9.5px Capzule Ubuntu, sans-serif':'600 11px Capzule Ubuntu, sans-serif';
  for(let i=0;i*step<=total+1e-9;i++){
   const t=i*step,x=Math.round(t/secPerPx)+0.5;
   pen.fillStyle=bars?'#5f8f72':'#9aa3ab';pen.fillRect(x-0.5,bars?RULER_H-11:top+3,1,bars?11:RULER_H-top-3);
   pen.fillStyle=bars?'#8fd6a8':'#e6eaee';pen.fillText(rulerTime(t,step),x+4,bars?RULER_H-3:top+13);
   for(let k=1;k<div;k++){const xm=Math.round((t+k*step/div)/secPerPx)-0.5;pen.fillStyle=bars?'#3d5a48':'#3a4047';pen.fillRect(xm,RULER_H-5,1,5)}
  }
 }
 pen.fillStyle='#0f1113';pen.fillRect(0,top,width,1);pen.fillRect(0,RULER_H-1,width,1);
};

// Selector de regla junto al título de pistas.
function setupRulerMode(){
 const actions=document.querySelector('.desktop-sidebar-heading .sidebar-heading-actions');if(!actions||$('rulerMode'))return;
 const addBtn=$('btnAddTrack');
 if(addBtn)addBtn.innerHTML='<svg class="add-track-plus" viewBox="0 0 14 14" width="11" height="11" aria-hidden="true"><path d="M7 2.2v9.6M2.2 7h9.6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
 const wrap=document.createElement('div');wrap.className='ruler-mode';wrap.title='Qué muestra la regla';
 wrap.innerHTML=`<button type="button" class="ruler-mode-btn" aria-label="Regla de la línea de tiempo"><svg class="ruler-mode-clock" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6"/><path d="M8 4.8V8l2.4 1.4"/></svg><span class="ruler-mode-label">${RULER_MODES[rulerMode]||RULER_MODES.bars}</span><svg class="ruler-mode-caret" viewBox="0 0 8 5" aria-hidden="true"><path d="M1.2 1.2l2.8 2.8 2.8-2.8"/></svg></button><select id="rulerMode" tabindex="-1" aria-hidden="true">${Object.entries(RULER_MODES).map(([v,l])=>`<option value="${v}">${l}</option>`).join('')}</select>`;
 actions.prepend(wrap);
 const select=wrap.querySelector('select'),btn=wrap.querySelector('.ruler-mode-btn'),labelEl=wrap.querySelector('.ruler-mode-label');
 select.value=rulerMode;
 select.onchange=()=>{
  rulerMode=select.value;
  if(labelEl)labelEl.textContent=RULER_MODES[rulerMode]||RULER_MODES.bars;
  try{localStorage.setItem('capzule.ruler',rulerMode)}catch{}
  drawRuler();
 };
 const openMenu=event=>{
  event.preventDefault();event.stopPropagation();
  const wasOpen=wrap.classList.contains('open');
  if(typeof closeTrackInputMenus==='function')closeTrackInputMenus();
  if(wasOpen)return;
  wrap.classList.add('open');
  const rect=btn.getBoundingClientRect();
  const menu=document.createElement('div');
  menu.className='track-input-menu ruler-mode-menu';
  menu.setAttribute('role','listbox');
  [...select.options].forEach(opt=>{
   const item=document.createElement('button');
   item.type='button';
   const isSelected=String(opt.value)===String(select.value);
   item.className=`track-input-option${isSelected?' selected':''}`;
   item.setAttribute('role','option');
   item.setAttribute('aria-selected',String(isSelected));
   item.innerHTML=`<svg class="track-input-check" viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="M2.2 6.3L4.8 8.9L9.8 3.3" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg><span>${escapeHtml(opt.textContent)}</span>`;
   item.addEventListener('pointerdown',e=>{
    e.preventDefault();e.stopPropagation();
    if(String(select.value)!==String(opt.value)){
     select.value=opt.value;
     select.dispatchEvent(new Event('change',{bubbles:true}));
    }
    if(typeof closeTrackInputMenus==='function')closeTrackInputMenus();
   });
   menu.appendChild(item);
  });
  document.body.appendChild(menu);
  const mRect=menu.getBoundingClientRect();
  menu.style.left=`${Math.round(Math.min(rect.left,window.innerWidth-mRect.width-10))}px`;
  menu.style.top=`${Math.round(rect.bottom+5)}px`;
  const onOutside=e=>{
   if(!menu.contains(e.target)&&!wrap.contains(e.target)){
    if(typeof closeTrackInputMenus==='function')closeTrackInputMenus();
    window.removeEventListener('pointerdown',onOutside,true);
    window.removeEventListener('keydown',onKey,true);
   }
  };
  const onKey=e=>{
   if(e.key==='Escape'){
    if(typeof closeTrackInputMenus==='function')closeTrackInputMenus();
    window.removeEventListener('pointerdown',onOutside,true);
    window.removeEventListener('keydown',onKey,true);
   }
  };
  window.addEventListener('pointerdown',onOutside,true);
  window.addEventListener('keydown',onKey,true);
 };
 btn.addEventListener('pointerdown',openMenu);
 btn.addEventListener('click',e=>{e.preventDefault();e.stopPropagation()});
}
// Zoom con pellizco o ⌘/Ctrl + rueda: suave, un dibujo por cuadro y anclado al punto bajo el cursor.
let zoomPending=null;
function setupSmoothZoom(){
 const area=$('timelineScrollArea');if(!area)return;
 area.addEventListener('wheel',event=>{
  if(!event.ctrlKey&&!event.metaKey)return;event.preventDefault();event.stopImmediatePropagation();
  const rect=area.getBoundingClientRect(),offset=event.clientX-rect.left;
  if(!zoomPending)zoomPending={factor:1,offset,beat:(offset+area.scrollLeft)/ui.pxPerBeat};
  zoomPending.factor*=Math.exp(-event.deltaY*(event.deltaMode?0.05:0.012));zoomPending.offset=offset;
  if(zoomPending.raf)return;
  zoomPending.raf=requestAnimationFrame(()=>{const z=zoomPending;zoomPending=null;ui.pxPerBeat=clamp(ui.pxPerBeat*z.factor,4,240);renderLanes();drawRuler();area.scrollLeft=Math.max(0,z.beat*ui.pxPerBeat-z.offset)});
 },{passive:false,capture:true});
 new ResizeObserver(()=>{renderLanes();drawRuler()}).observe(area);
}
// Transporte: iconos redondeados y consistentes (solo cambia el dibujo; ids y clases se mantienen).
function setupTransportIcons(){
 const icons={
  btnRewind:'<svg class="tp-ico" viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="3.5" width="2.2" height="9" rx="1.1"/><path d="M13 4.3v7.4a.85.85 0 0 1-1.3.72L6.5 8.72a.85.85 0 0 1 0-1.44l5.2-3.7A.85.85 0 0 1 13 4.3z"/></svg>',
  btnStop:'<svg class="tp-ico" viewBox="0 0 16 16" aria-hidden="true"><rect x="3.6" y="3.6" width="8.8" height="8.8" rx="2"/></svg>',
  btnPlay:'<svg class="tp-ico ico-play" viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3.7v8.6a.95.95 0 0 0 1.45.8l6.9-4.3a.95.95 0 0 0 0-1.6l-6.9-4.3A.95.95 0 0 0 5 3.7z"/></svg><svg class="tp-ico ico-pause" viewBox="0 0 16 16" aria-hidden="true"><rect x="4" y="3.5" width="2.8" height="9" rx="1"/><rect x="9.2" y="3.5" width="2.8" height="9" rx="1"/></svg><span class="lbl">PLAY</span>',
  btnRecord:'<svg class="tp-ico" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="4.6"/></svg><span class="lbl">REC</span>',
  btnLoop:'<svg class="tp-ico tp-stroke" viewBox="0 0 16 16" aria-hidden="true"><path d="M2.8 7.2v-.6A2.6 2.6 0 0 1 5.4 4h7.2M10.6 2l2 2-2 2M13.2 8.8v.6A2.6 2.6 0 0 1 10.6 12H3.4M5.4 14l-2-2 2-2"/></svg>',
  btnMetronome:'<span class="metronome-light" id="metronomePulse"></span><svg class="tp-ico tp-stroke" viewBox="0 0 16 16" aria-hidden="true"><path d="M6.2 2.2h3.6l2.9 11.3H3.3z"/><path d="M8 10.6l3.6-6.2"/><path d="M4.2 10.6h7.6" opacity=".55"/></svg>'
 };
 for(const [id,svg] of Object.entries(icons)){const b=$(id);if(b&&!b.dataset.tpIcons){b.innerHTML=svg;b.dataset.tpIcons='1'}}
}
// Control de reloj de transporte: Modo Básico (Tiempo normal + BPM) / Modo Avanzado (Compases + Tiempo)
function setupClockMode(){
 const clock=$('transportClock')||document.querySelector('.clock-display');
 if(!clock)return;
 const btn=$('btnClockMode');
 const bpmInput=$('bpmInput');
 const bpmDisplay=$('clockBpmDisplay');
 const timeEl=$('counterTime');
 const timeAdvEl=$('counterTimeAdv');

 let mode='basic';
 try{
  const saved=localStorage.getItem('capzule.clockMode');
  if(saved==='basic'||saved==='advanced')mode=saved;
 }catch{}

 const applyMode=m=>{
  mode=m;
  clock.dataset.mode=mode;
  try{localStorage.setItem('capzule.clockMode',mode)}catch{}
 };
 window.__setClockMode=applyMode;
 applyMode(mode);

 // Sincroniza ambos relojes directamente en paintPlayhead sin MutationObserver extra.
 if(timeEl&&timeAdvEl)timeAdvEl.textContent=timeEl.textContent;

 if(bpmInput&&bpmDisplay){
  const syncBpm=()=>{bpmDisplay.textContent=bpmInput.value};
  bpmInput.addEventListener('input',syncBpm);
  bpmInput.addEventListener('change',syncBpm);
  syncBpm();
 }

 const bpmPane=clock.querySelector('.clock-pane-bpm');
 if(bpmPane&&bpmInput){
  bpmPane.addEventListener('click',e=>{
   e.stopPropagation();
   bpmInput.focus();
   bpmInput.select();
  });
 }

 if(btn){
  btn.addEventListener('click',e=>{
   e.stopPropagation();
   applyMode(mode==='basic'?'advanced':'basic');
   paintPlayhead();
  });
 }

 const optBasic=clock.querySelector('.opt-basic');
 const optAdv=clock.querySelector('.opt-adv');
 if(optBasic)optBasic.addEventListener('click',e=>{e.stopPropagation();applyMode('basic');paintPlayhead()});
 if(optAdv)optAdv.addEventListener('click',e=>{e.stopPropagation();applyMode('advanced');paintPlayhead()});
}

// Motor visual sin reflujo (GPU translate3d en cabezal, lectura geométrica previa y reposo real a 0% CPU en silencio).
(()=>{
 let lastPhX=-1,lastTenths=-1,lastBarsAt=0,lastBarsStr='',lastPlayheadAt=0,lastMeterAt=0;
 let lastNeedleL=-1,lastNeedleR=-1,lastHotL=false,lastHotR=false,lastClipLed=false,lastMetroFlash=false,lastMaxMeter=0;

 paintPlayhead=function(beatArg,nowMs){
  const beat=beatArg!==undefined?beatArg:(T.playing?currentBeat():ui.playBeat);
  const ph=$('playheadLine');
  if(ph){
   const x=Math.round(beat*ui.pxPerBeat*2)/2;
   if(lastPhX!==x){lastPhX=x;ph.style.transform=`translate3d(${x}px,0,0)`}
  }
  const clock=$('transportClock');
  const adv=!clock||clock.dataset.mode==='advanced';
  if(!T.playing||(adv&&(!nowMs||nowMs-lastBarsAt>=42))){
   if(nowMs)lastBarsAt=nowMs;
   const bar=Math.floor(beat/4)+1,quarter=Math.floor(mod(beat,4))+1,ticks=Math.floor(mod(beat,1)*100);
   const barsStr=`${String(bar).padStart(3,'0')}.${quarter}.${String(ticks).padStart(2,'0')}`;
   if(lastBarsStr!==barsStr){
    lastBarsStr=barsStr;
    const cb=$('counterBars');if(cb)cb.textContent=barsStr;
   }
  }
  const seconds=Math.max(0,beat*spb()),tenths=Math.floor(seconds*10);
  if(tenths!==lastTenths){
   lastTenths=tenths;
   const secStr=`${Math.floor(seconds/60)}:${String(Math.floor(seconds%60)).padStart(2,'0')}.${tenths%10}`;
   const ct=$('counterTime'),cta=$('counterTimeAdv');
   if(ct&&ct.textContent!==secStr)ct.textContent=secStr;
   if(cta&&cta.textContent!==secStr)cta.textContent=secStr;
  }
 };

 frame=function(now=performance.now()){
  clearTimeout(T.idleTimer);
  // 1) Lectura geométrica previa antes de tocar estilos (evita Forced Synchronous Layout).
  const playing=T.playing;
  const beat=playing?currentBeat():ui.playBeat;
  const area=playing?$('timelineScrollArea'):null;
  const scrollLeft=area?area.scrollLeft:0,clientW=area?area.clientWidth:0;
  const gridMinW=(playing&&T.recording)?parseFloat($('timelineGrid')?.style.minWidth||'0'):0;

  // 2) Cabezal en capa GPU (~60 FPS máx, evita 120 Hz innecesarios en pantallas ProMotion).
  if(playing&&now-lastPlayheadAt>=15){
   lastPlayheadAt=now;
   paintPlayhead(beat,now);
   if(project.drums.on||!$('gearSection')?.classList.contains('is-closed')){
    const stepCol=Math.floor(mod(beat,4)*4);
    if(stepCol!==lastStepColumn){
     if(!cachedStepPads||cachedStepPads.length===0)cachedStepPads=Array.from(document.querySelectorAll('.step-pad'));
     for(let i=0;i<cachedStepPads.length;i++){
      const isCurrent=i%16===stepCol;
      if(cachedStepPads[i].classList.contains('current')!==isCurrent)cachedStepPads[i].classList.toggle('current',isCurrent);
     }
     lastStepColumn=stepCol;
    }
   }
   if(T.recording){
    const neededWidth=songBeats()*ui.pxPerBeat;
    if(neededWidth>gridMinW+0.5){renderLanes();drawRuler()}
   }
   const x=beat*ui.pxPerBeat;
   if(clientW>0&&(x>scrollLeft+clientW*0.92||x<scrollLeft))area.scrollLeft=Math.max(0,x-clientW*0.05);
  }

  // 3) Medidores de audio (~30 FPS, omitiendo pistas mudas/en reposo y escrituras redundantes).
  if(A&&now-lastMeterAt>=32){
   lastMeterAt=now;
   let maxMeter=0;
   A._inputPeakByCh ||= new Map();
   A._inputPeakByCh.clear();
   const readInputCh=ch=>{
    if(A._inputPeakByCh.has(ch))return A._inputPeakByCh.get(ch);
    const an=(typeof getChannelMeter==='function'?getChannelMeter(A,ch):A.channelMeters?.get(ch))||(ch===0?A.inputMeter:null)||A.inputMeter;
    const p=an?peakOfAnalyser(an):0;
    A._inputPeakByCh.set(ch,p);
    return p;
   };
   const left=peakOfAnalyser(A.meterL),right=peakOfAnalyser(A.meterR);
   const decay=(key,value)=>{const v=Math.max(value,(meterLevels.get(key)||0)*0.74);const clean=v<2e-4?0:v;meterLevels.set(key,clean);if(clean>maxMeter)maxMeter=clean;return clean};
   const l=decay('L',left),r=decay('R',right);
   const nl=Math.round(meterHeight(l)*200)/2,nr=Math.round(meterHeight(r)*200)/2;
   const nlEl=$('needleLeft'),nrEl=$('needleRight');
   if(nlEl&&nl!==lastNeedleL){lastNeedleL=nl;nlEl.style.width=`${nl}%`}
   if(nrEl&&nr!==lastNeedleR){lastNeedleR=nr;nrEl.style.width=`${nr}%`}
   const hotL=l>0.5,hotR=r>0.5;
   if(nlEl&&hotL!==lastHotL){lastHotL=hotL;nlEl.classList.toggle('hot',hotL)}
   if(nrEl&&hotR!==lastHotR){lastHotR=hotR;nrEl.classList.toggle('hot',hotR)}
   if(left>=0.999||right>=0.999||(A.limiter&&A.limiter.reduction<-2.5))ui.clipLatched=true;
   if(Boolean(ui.clipLatched)!==lastClipLed){lastClipLed=Boolean(ui.clipLatched);$('masterClipLed')?.classList.toggle('clip',lastClipLed)}

   if(!cachedMeterFills||cachedMeterFills.length!==project.tracks.length){
    cachedMeterFills=Array.from(document.querySelectorAll('.track-meter-fill'));
   }
   const fills=cachedMeterFills;
   for(let index=0;index<project.tracks.length;index++){
    const track=project.tracks[index],strip=A.strips.get(track.id),fill=fills[index];
    if(!strip||!fill)continue;
    const prevLevel=meterLevels.get(track.id)||0;
    const monitorInput=(track.arm||T.recording)&&!track.monitor&&A.input;
    let peak=0;
    if(audible(track)||prevLevel>0||playing||track.monitor){
     peak=peakOfAnalyser(strip.meter);
    }
    if(monitorInput){
     const ch=typeof selectedInputChannel==='function'?selectedInputChannel(track):(track.inputChannel||0);
     peak=Math.max(peak,readInputCh(ch));
    }
    if(peak===0&&prevLevel===0&&lastMeterHeights.get(track.id)===0)continue;
    const v=decay(track.id,peak);
    const h=Math.round(meterHeight(v)*200)/2;
    const prevH=lastMeterHeights.get(track.id);
    if(prevH===undefined||Math.abs(h-prevH)>=0.5||(h===0&&prevH>0)||(prevH===0&&h>0)){
     fill.style.width=`${h}%`;fill.style.height=`${h}%`;lastMeterHeights.set(track.id,h);
    }
    const isHot=v>0.5;
    if(lastMeterHots.get(track.id)!==isHot){fill.classList.toggle('hot',isHot);lastMeterHots.set(track.id,isHot)}
    const isClip=peak>=0.999;
    if(lastMeterClips.get(track.id)!==isClip){fill.classList.toggle('clip',isClip);lastMeterClips.set(track.id,isClip)}
   }
   const metroFlash=Boolean(playing&&project.metronome&&mod(beat,1)<0.12);
   if(metroFlash!==lastMetroFlash){lastMetroFlash=metroFlash;$('metronomePulse')?.classList.toggle('flash',metroFlash)}
   lastMaxMeter=maxMeter;
  }

  // 4) Reposo total cuando no hay transporte, entrada ni cola de audio activa (0 timers en reposo).
  if(T.playing||T.recording||A?.input||lastMaxMeter>=5e-4||(typeof masteringState!=='undefined'&&masteringState?.preview?.playing)){
   T.raf=requestAnimationFrame(frame);
  }else{
   T.raf=0;
   if(lastMetroFlash){lastMetroFlash=false;$('metronomePulse')?.classList.remove('flash')}
  }
 };

 window.wakeAudioMeters=()=>{
  if(A&&!T.raf){lastMaxMeter=1;T.raf=requestAnimationFrame(frame)}
  if(typeof startFxMeters==='function')startFxMeters();
  if(typeof wakeMixerMeters==='function')wakeMixerMeters();
 };

 const basePlayFrom=playFrom;
 playFrom=function(beat,startTime){const r=basePlayFrom(beat,startTime);window.wakeAudioMeters();return r};
 const baseEnsureInput=ensureInput;
 ensureInput=async function(target){const ok=await baseEnsureInput(target);if(ok)window.wakeAudioMeters();return ok};
 const baseDrumHit=drumHit;
 drumHit=function(...args){const r=baseDrumHit(...args);if(A&&!T.playing)window.wakeAudioMeters();return r};
})();

setupTransportIcons();setupRulerMode();setupClockMode();setupSmoothZoom();drawRuler();paintPlayhead();
