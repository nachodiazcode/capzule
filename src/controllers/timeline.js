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
function rulerPalette(){
 const theme=document.body?.dataset?.studioTheme;
 if(theme==='claro')return {top:'#ffffff',bottom:'#f2f6fb',strip:'#e5f0f8',tick:'#4e6882',label:'#14304c',minor:'#93a8bc',beat:'#d3deea',line:'#c5d4e4',time:'#1c7a45',timeInk:'#0f5c32',timeMinor:'#b7d4c4',cycle:'#1a6cb5',cycleOff:'rgba(90,110,130,0.4)',cycleText:'#14304c'};
 if(theme==='morado')return {top:'#3a2754',bottom:'#241833',strip:'#140c1e',tick:'#c7b0e4',label:'#f6edff',minor:'#6a5088',beat:'#4a3664',line:'#0e0914',time:'#d7b6ff',timeInk:'#f0e4ff',timeMinor:'#6d548c',cycle:'#c084fc',cycleOff:'rgba(176,140,220,0.35)',cycleText:'#e7d6ff'};
 if(theme==='protools')return {top:'#2c2c2c',bottom:'#161616',strip:'#0c0c0c',tick:'#8eb8dc',label:'#e7f3ff',minor:'#4a4a4a',beat:'#333',line:'#050505',time:'#6eb6ef',timeInk:'#d7ecff',timeMinor:'#3d5d78',cycle:'#3d8fd4',cycleOff:'rgba(120,160,190,0.35)',cycleText:'#d7ecff'};
 if(theme==='logic')return {top:'#3a3f47',bottom:'#2a2e34',strip:'#101318',tick:'#aeb8c4',label:'#f2f5f8',minor:'#5a636e',beat:'#3e4650',line:'#0c0e12',time:'#6fce96',timeInk:'#b6f0cc',timeMinor:'#3d5c4a',cycle:'#4aa3ff',cycleOff:'rgba(150,170,190,0.35)',cycleText:'#d5e4f5'};
 if(theme==='gold')return {top:'#2a2116',bottom:'#16110c',strip:'#0e0b08',tick:'#e0b15a',label:'#f8e7c2',minor:'#8a7044',beat:'#5c4828',line:'#6e552c',time:'#d7b56a',timeInk:'#f3d48a',timeMinor:'#6a5430',cycle:'#e0b15a',cycleOff:'rgba(224,177,90,0.35)',cycleText:'#f6edd8'};
 return {top:'#2c3137',bottom:'#202428',strip:'#16191c',tick:'#9aa3ab',label:'#e6eaee',minor:'#4d545c',beat:'#3a4047',line:'#0f1113',time:'#5f8f72',timeInk:'#8fd6a8',timeMinor:'#3d5a48',cycle:'rgba(61,155,233,0.85)',cycleOff:'rgba(138,145,152,0.3)',cycleText:'#c8ccd0'};
}
drawRuler=function(){
 const hit=$('rulerCanvas');if(!hit||typeof sharpSlice!=='function')return;
 const ruler=hit.parentElement;
 let paint=$('rulerPaint');
 if(!paint&&ruler){
  paint=document.createElement('canvas');
  paint.id='rulerPaint';
  paint.className='ruler-paint';
  ruler.insertBefore(paint,hit);
 }
 const px=ui.pxPerBeat,beats=songBeats(),width=Math.max(4,beats*px),ratio=window.devicePixelRatio||1;
 const area=$('timelineScrollArea'),viewLeft=area?area.scrollLeft||0:0,viewW=area?area.clientWidth||0:0;
 const slice=sharpSlice(width,0,viewLeft,viewW,ratio);
 const theme=document.body?.dataset?.studioTheme||'';
 const key=`${px}|${beats}|${rulerMode}|${theme}|${ratio}|${width}|${project.cycle.on}|${project.cycle.start}|${project.cycle.end}`;
 if(hit._rulerKey===key&&sliceCoversView(hit._slice,0,width,viewLeft,viewW)&&paint&&paint.width){paintSongEnd();return}
 hit._rulerKey=key;hit._slice=slice;
 if(hit.width!==1||hit.height!==1){hit.width=1;hit.height=1}
 hit.style.width=`${width}px`;hit.style.height=`${RULER_H}px`;
 const clear=hit.getContext('2d');if(clear)clear.clearRect(0,0,1,1);
 if(!paint){paintSongEnd();return}
 const wPx=Math.max(4,Math.round(slice.sliceW*slice.paintRatio)),hPx=Math.max(1,Math.round(RULER_H*slice.paintRatio));
 if(paint.width!==wPx||paint.height!==hPx){paint.width=wPx;paint.height=hPx}
 paint.style.width=`${slice.sliceW}px`;paint.style.height=`${RULER_H}px`;
 paint.style.transform=`translate3d(${slice.origin}px,0,0)`;
 const pen=paint.getContext('2d'),ox=slice.origin,sw=slice.sliceW;
 pen.setTransform(slice.paintRatio,0,0,slice.paintRatio,0,0);
 const ink=rulerPalette();
 const bg=pen.createLinearGradient(0,0,0,RULER_H);bg.addColorStop(0,ink.top);bg.addColorStop(1,ink.bottom);pen.fillStyle=bg;pen.fillRect(0,0,sw,RULER_H);
 pen.fillStyle=ink.strip;pen.fillRect(0,0,sw,STRIP_H);
 if(cycleValid()){
  const x1=project.cycle.start*px-ox,x2=project.cycle.end*px-ox;
  if(x2>0&&x1<sw){
   pen.fillStyle=project.cycle.on?ink.cycle:ink.cycleOff;pen.beginPath();pen.roundRect(x1,2,Math.max(0,x2-x1),STRIP_H-4,3);pen.fill();
   pen.fillStyle=project.cycle.on?'#fff':ink.cycleText;pen.font='700 9px Capzule Ubuntu, sans-serif';
   if(x2-x1>48)pen.fillText(project.cycle.on?'CICLO':'ciclo (L)',x1+6,11);
  }
 }
 const top=STRIP_H,bars=rulerMode!=='time',time=rulerMode!=='bars',xLo=-80,xHi=sw+80;
 if(bars){
  const barPx=4*px,step=[1,2,4,8,16,32,64].find(n=>n*barPx>=56)||64;
  pen.font='600 11px Capzule Ubuntu, sans-serif';
  const bar0=Math.max(0,Math.floor((ox+xLo)/barPx)),bar1=Math.ceil((ox+xHi)/barPx);
  for(let bar=bar0;bar<=bar1&&bar*4<=beats;bar++){
   const barX=Math.round(bar*barPx)+0.5,x=barX-ox;
   if(x<xLo||x>xHi)continue;
   if(bar%step===0){pen.fillStyle=ink.tick;pen.fillRect(x-0.5,top+3,1,time?14:RULER_H-top-3);pen.fillStyle=ink.label;pen.fillText(String(bar+1),x+4,top+13)}
   else if(barPx>=7){pen.fillStyle=ink.minor;pen.fillRect(x-0.5,time?top+10:RULER_H-11,1,time?7:11)}
   if(!time&&px>=12)for(let b=1;b<4;b++){pen.fillStyle=ink.beat;pen.fillRect(Math.round(barX+b*px)-0.5-ox,RULER_H-5,1,5)}
  }
 }
 if(time){
  const secPerPx=spb()/px,[step,div]=TIME_STEPS.find(([s])=>s/secPerPx>=(bars?66:76))||TIME_STEPS.at(-1),total=beats*spb();
  pen.font=bars?'500 9.5px Capzule Ubuntu, sans-serif':'600 11px Capzule Ubuntu, sans-serif';
  const i0=Math.max(0,Math.floor(Math.max(0,(ox+xLo)*secPerPx)/step)),i1=Math.ceil((ox+xHi)*secPerPx/step);
  for(let i=i0;i<=i1&&i*step<=total+1e-9;i++){
   const t=i*step,x=Math.round(t/secPerPx)-ox+0.5;
   if(x<xLo||x>xHi)continue;
   pen.fillStyle=bars?ink.time:ink.tick;pen.fillRect(x-0.5,bars?RULER_H-11:top+3,1,bars?11:RULER_H-top-3);
   pen.fillStyle=bars?ink.timeInk:ink.label;pen.fillText(rulerTime(t,step),x+4,bars?RULER_H-3:top+13);
   for(let k=1;k<div;k++){const xm=Math.round((t+k*step/div)/secPerPx)-ox-0.5;if(xm<xLo||xm>xHi)continue;pen.fillStyle=bars?ink.timeMinor:ink.beat;pen.fillRect(xm,RULER_H-5,1,5)}
  }
 }
 pen.fillStyle=ink.line;pen.fillRect(0,top,sw,1);pen.fillRect(0,RULER_H-1,sw,1);
 paintSongEnd();
};
function paintSongEnd(){
 const end=typeof contentEndBeats==='function'?contentEndBeats():0;
 const x=Math.round(end*(ui?.pxPerBeat||1));
 const hide=!(end>=0.25);
 const ruler=$('timelineRuler');
 let flag=$('songEndFlag');
 if(!flag&&ruler){
  flag=document.createElement('div');
  flag.id='songEndFlag';
  flag.className='song-end-flag';
  flag.title='Hasta aquí llega la canción';
  flag.innerHTML='<span class="song-end-arrow" aria-hidden="true"></span><span class="song-end-label">Hasta aquí llega la canción</span>';
  ruler.appendChild(flag);
 }
 const grid=$('timelineGrid');
 let line=$('songEndLine');
 if(!line&&grid){
  line=document.createElement('div');
  line.id='songEndLine';
  line.className='song-end-line';
  line.title='Hasta aquí llega la canción';
  grid.appendChild(line);
 }
 if(flag){flag.classList.toggle('hidden',hide);if(!hide)flag.style.transform=`translate3d(${x}px,0,0)`}
 if(line){line.classList.toggle('hidden',hide);if(!hide)line.style.transform=`translate3d(${x}px,0,0)`}
}
function clampTrackHeight(h){
 const n=Math.round(Number(h));
 if(!Number.isFinite(n))return 104;
 return Math.max(52,Math.min(140,n));
}
function applyTrackHeight(h,persist){
 ROW=clampTrackHeight(h);
 document.body.style.setProperty('--track-h',`${ROW}px`);
 document.body.classList.toggle('track-compact',ROW<80);
 document.body.classList.toggle('track-mini',ROW<64);
 const shrink=$('btnTrackShrink'),grow=$('btnTrackGrow');
 if(shrink)shrink.disabled=ROW<=52;
 if(grow)grow.disabled=ROW>=140;
 if(persist){try{localStorage.setItem('capzule.trackH',String(ROW))}catch{}}
}
function setupTrackHeight(){
 let saved=104;
 try{const n=Number(localStorage.getItem('capzule.trackH'));if(n>=52&&n<=140)saved=n}catch{}
 const actions=document.querySelector('.desktop-sidebar-heading .sidebar-heading-actions');
 if(actions&&!$('btnTrackShrink')){
  const icon=paths=>`<svg viewBox="0 0 14 14" width="12" height="12" aria-hidden="true">${paths}</svg>`;
  const shrink=document.createElement('button');
  shrink.type='button';shrink.id='btnTrackShrink';shrink.className='corner-btn';shrink.title='Achicar pistas';shrink.setAttribute('aria-label','Achicar pistas');
  shrink.innerHTML=icon('<path d="M7 2.4v3.1M5.1 4.2 7 6.1 8.9 4.2M7 11.6V8.5M5.1 9.8 7 7.9 8.9 9.8" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"/>');
  const grow=document.createElement('button');
  grow.type='button';grow.id='btnTrackGrow';grow.className='corner-btn';grow.title='Agrandar pistas';grow.setAttribute('aria-label','Agrandar pistas');
  grow.innerHTML=icon('<path d="M7 6.1V2.4M5.1 4.2 7 2.4 8.9 4.2M7 7.9v3.7M5.1 9.8 7 11.6 8.9 9.8" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"/>');
  const add=$('btnAddTrack');
  actions.insertBefore(grow,add||null);
  actions.insertBefore(shrink,grow);
  const step=dir=>{applyTrackHeight(ROW+dir*8,true);if(typeof renderLanes==='function')renderLanes()};
  shrink.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();step(-1)});
  grow.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();step(1)});
 }
 applyTrackHeight(saved,false);
 const headers=$('trackHeadersList');
 if(headers&&!headers.dataset.trackResize){
  headers.dataset.trackResize='1';
  headers.addEventListener('pointerdown',event=>{
   if(event.button!==0)return;
   const row=event.target.closest?.('.track-header-row');
   if(!row||!headers.contains(row))return;
   if(event.target.closest('button,input,select,.track-pan-rotary,.track-fader-unit'))return;
   const rect=row.getBoundingClientRect();
   if(event.clientY<rect.bottom-6)return;
   event.preventDefault();event.stopPropagation();
   const drag={y:event.clientY,h:ROW,raf:0,pending:ROW};
   const move=ev=>{
    drag.pending=drag.h+(ev.clientY-drag.y);
    if(drag.raf)return;
    drag.raf=requestAnimationFrame(()=>{drag.raf=0;applyTrackHeight(drag.pending,false);if(typeof renderLanes==='function')renderLanes()});
   };
   const up=()=>{
    window.removeEventListener('pointermove',move);
    window.removeEventListener('pointerup',up);
    if(drag.raf)cancelAnimationFrame(drag.raf);
    applyTrackHeight(drag.pending,true);
    if(typeof renderLanes==='function')renderLanes();
   };
   window.addEventListener('pointermove',move);
   window.addEventListener('pointerup',up);
  },true);
 }
 if(typeof renderLanes==='function')renderLanes();
}
function setupSharpPaint(){
 const area=$('timelineScrollArea');
 if(!area||area.dataset.sharpPaint)return;
 area.dataset.sharpPaint='1';
 let raf=0;
 area.addEventListener('scroll',()=>{
  if(raf)return;
  raf=requestAnimationFrame(()=>{raf=0;drawRuler();if(typeof refreshVisibleWaves==='function')refreshVisibleWaves()});
 },{passive:true});
}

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

// Mientras suena, el scroll del usuario manda. El cabezal solo pasa de página si nadie está moviendo la vista.
function followScrollDecision(state,now,x,scrollLeft,clientW,userMoved){
 let follow=state.follow,holdUntil=state.holdUntil||0;
 if(userMoved){follow=false;holdUntil=now+700}
 if(!follow&&now>=holdUntil&&clientW>0&&x>=scrollLeft+clientW*0.12&&x<=scrollLeft+clientW*0.7)follow=true;
 const page=follow&&clientW>0&&(x>scrollLeft+clientW*0.92||x<scrollLeft);
 return {follow,holdUntil,scrollLeft:page?Math.max(0,x-clientW*0.05):null};
}
// Motor visual sin reflujo (GPU translate3d en cabezal, lectura geométrica previa y reposo real a 0% CPU en silencio).
(()=>{
 let lastPhX=-1,lastTenths=-1,lastBarsAt=0,lastBarsStr='',lastPlayheadAt=0,lastMeterAt=0;
 let lastNeedleL=-1,lastNeedleR=-1,lastHotL=false,lastHotR=false,lastClipLed=false,lastMetroFlash=false,lastMaxMeter=0;
 const followState={follow:true,holdUntil:0,userMoved:false};
 let followWrite=false,seenLeft=0;
 const followArea=$('timelineScrollArea');
 if(followArea){
  seenLeft=followArea.scrollLeft||0;
  followArea.addEventListener('scroll',()=>{
   const left=followArea.scrollLeft||0;
   const moved=Math.abs(left-seenLeft)>=2;
   seenLeft=left;
   if(moved&&!followWrite&&(T.playing||T.recording))followState.userMoved=true;
  },{passive:true});
 }
 function resumeArrangeFollow(){followState.follow=true;followState.holdUntil=0;followState.userMoved=false}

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
   const decision=followScrollDecision(followState,now,x,scrollLeft,clientW,followState.userMoved);
   followState.follow=decision.follow;followState.holdUntil=decision.holdUntil;followState.userMoved=false;
   if(decision.scrollLeft!=null&&area&&Math.abs(decision.scrollLeft-scrollLeft)>=1){
    followWrite=true;area.scrollLeft=decision.scrollLeft;followWrite=false;seenLeft=area.scrollLeft||0;
   }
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
 const basePlay=play;
 play=function(){resumeArrangeFollow();return basePlay()};
 const baseSeek=seek;
 seek=function(beat){resumeArrangeFollow();return baseSeek(beat)};
 if(typeof startRecording==='function'){
  const baseStartRecording=startRecording;
  startRecording=async function(...args){resumeArrangeFollow();return baseStartRecording.apply(this,args)};
 }
 const baseEnsureInput=ensureInput;
 ensureInput=async function(target){const ok=await baseEnsureInput(target);if(ok)window.wakeAudioMeters();return ok};
 const baseDrumHit=drumHit;
 drumHit=function(...args){const r=baseDrumHit(...args);if(A&&!T.playing)window.wakeAudioMeters();return r};
})();

setupTransportIcons();setupRulerMode();setupClockMode();setupSmoothZoom();setupTrackHeight();setupSharpPaint();drawRuler();paintPlayhead();
