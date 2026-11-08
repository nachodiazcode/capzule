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
 const canvas=$('rulerCanvas'),px=ui.pxPerBeat,beats=songBeats(),width=beats*px,ratio=window.devicePixelRatio||1;
 canvas.width=width*ratio;canvas.height=RULER_H*ratio;canvas.style.width=`${width}px`;canvas.style.height=`${RULER_H}px`;
 const pen=canvas.getContext('2d');pen.scale(ratio,ratio);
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

 if(timeEl&&timeAdvEl){
  const syncTime=()=>{timeAdvEl.textContent=timeEl.textContent};
  const observer=new MutationObserver(syncTime);
  observer.observe(timeEl,{childList:true,characterData:true,subtree:true});
  syncTime();
 }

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
  });
 }

 const optBasic=clock.querySelector('.opt-basic');
 const optAdv=clock.querySelector('.opt-adv');
 if(optBasic)optBasic.addEventListener('click',e=>{e.stopPropagation();applyMode('basic')});
 if(optAdv)optAdv.addEventListener('click',e=>{e.stopPropagation();applyMode('advanced')});
}

setupTransportIcons();setupRulerMode();setupClockMode();setupSmoothZoom();drawRuler();
