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
  pen.fillStyle=project.cycle.on?'#fff':'#c8ccd0';pen.font='700 9px -apple-system, BlinkMacSystemFont, sans-serif';
  if(x2-x1>48)pen.fillText(project.cycle.on?'CICLO':'ciclo (L)',x1+6,11);
 }
 const top=STRIP_H,bars=rulerMode!=='time',time=rulerMode!=='bars';
 if(bars){
  const barPx=4*px,step=[1,2,4,8,16,32,64].find(n=>n*barPx>=56)||64;
  pen.font='600 11px -apple-system, BlinkMacSystemFont, sans-serif';
  for(let bar=0;bar*4<=beats;bar++){
   const x=Math.round(bar*barPx)+0.5;
   if(bar%step===0){pen.fillStyle='#9aa3ab';pen.fillRect(x-0.5,top+3,1,time?14:RULER_H-top-3);pen.fillStyle='#e6eaee';pen.fillText(String(bar+1),x+4,top+13)}
   else if(barPx>=7){pen.fillStyle='#4d545c';pen.fillRect(x-0.5,time?top+10:RULER_H-11,1,time?7:11)}
   if(!time&&px>=12)for(let b=1;b<4;b++){pen.fillStyle='#3a4047';pen.fillRect(Math.round(x+b*px)-0.5,RULER_H-5,1,5)}
  }
 }
 if(time){
  const secPerPx=spb()/px,[step,div]=TIME_STEPS.find(([s])=>s/secPerPx>=(bars?66:76))||TIME_STEPS.at(-1),total=beats*spb();
  pen.font=bars?'500 9.5px ui-monospace, SFMono-Regular, Menlo, monospace':'600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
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
 const wrap=document.createElement('label');wrap.className='ruler-mode';wrap.title='Qué muestra la regla';
 wrap.innerHTML=`<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6"/><path d="M8 4.5V8l2.5 1.5"/></svg><select id="rulerMode" aria-label="Regla de la línea de tiempo">${Object.entries(RULER_MODES).map(([v,l])=>`<option value="${v}">${l}</option>`).join('')}</select>`;
 actions.prepend(wrap);const select=wrap.querySelector('select');select.value=rulerMode;
 select.onchange=()=>{rulerMode=select.value;try{localStorage.setItem('capzule.ruler',rulerMode)}catch{}drawRuler()};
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
setupRulerMode();setupSmoothZoom();drawRuler();
