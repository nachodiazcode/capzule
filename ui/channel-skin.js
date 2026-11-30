/* Panel de sonido con aspecto de consola: pantalla de EQ con puntos arrastrables, faders verticales por banda,
   pestañas con icono y luz de estado, y deslizadores que muestran su recorrido. */
const EQ_COLORS=['#ff6b6b','#ff9f43','#ffd166','#4ade80','#38bdf8','#818cf8','#e879f9'];
const EQ_COLORS_LIGHT=['#e11d48','#ea580c','#d97706','#059669','#0284c7','#4f46e5','#c026d3'];
const EQ_RANGE=18;
const CHANNEL_ICONS={
 level:'<path d="M3 13V9M6.5 13V6M10 13V8M13.5 13V3"/>',
 eq:'<path d="M2 10c2.5 0 2.5-6 5-6s2.5 8 5 8 2-4 2-4"/>',
 drive:'<path d="M9 2 4 9h4l-1 5 5-7H8l1-5Z"/>',
 space:'<path d="M3 8a5 5 0 0 1 10 0M5.5 8a2.5 2.5 0 0 1 5 0"/><circle cx="8" cy="8" r="0.9"/>',
 assistant:'<path d="M8 2v2.5M8 11.5V14M2 8h2.5M11.5 8H14M4 4l1.7 1.7M10.3 10.3 12 12M12 4l-1.7 1.7M5.7 10.3 4 12"/>'
};
const eqSkin={nodes:[],hover:-1,drag:-1,moved:false};

// Relleno de cada deslizador: bipolar desde 0 dB, o desde el mínimo si no cruza el cero.
function paintRange(input){
 const min=Number(input.min)||0,max=Number(input.max)||1,value=Number(input.value),at=v=>(clamp(v,min,max)-min)/(max-min)*100;
 const zero=min<0&&max>0?at(0):0,p=at(value);
 input.style.setProperty('--a',Math.min(zero,p)+'%');input.style.setProperty('--b',Math.max(zero,p)+'%');
}
function paintChannelRanges(){document.querySelectorAll('#gearSection input[type="range"]').forEach(paintRange)}

function channelActive(key,track){
 const fx=track.fx;
 if(key==='level')return Math.abs(fx.trim||0)>0.05||(fx.hpf||0)>0;
 if(key==='eq')return !!fx.eqOn;
 if(key==='drive')return !!fx.driveOn&&roleOf(track)!=='voz';
 if(key==='space')return (fx.delaySend||0)>0||(fx.reverbSend||0)>0;
 return false;
}
function paintChannelState(){
 const track=selectedTrack();if(!track)return;
 document.querySelectorAll('[data-channel-page]').forEach(button=>button.classList.toggle('is-on',channelActive(button.dataset.channelPage,track)));
 document.querySelector('#gearSection .selected-track-indicator')?.style.setProperty('--track-color',track.color||'#3d9be9');
 const fx=normalizedEq(track.fx);
 document.querySelectorAll('#eqSliders .band-slider-col[data-band]').forEach(col=>col.classList.toggle('band-off',!fx.eqEnabled[Number(col.dataset.band)]));
 $('channel-eq')?.classList.toggle('eq-bypassed',!fx.eqOn);
 paintChannelRanges();
}

function setupChannelSkin(){
 document.querySelectorAll('[data-channel-page]').forEach(button=>{
  if(button.querySelector('svg'))return;
  button.insertAdjacentHTML('afterbegin',`<svg viewBox="0 0 16 16" aria-hidden="true">${CHANNEL_ICONS[button.dataset.channelPage]||''}</svg>`);
  if(button.dataset.channelPage!=='assistant')button.insertAdjacentHTML('beforeend','<i class="channel-led" aria-hidden="true"></i>');
 });
 // Cada banda: franja de color, luz de encendido y fader vertical.
 document.querySelectorAll('#eqSliders .band-slider-col').forEach((col,i)=>{col.dataset.band=i;col.style.setProperty('--band',EQ_COLORS[i])});
 // La salida del ecualizador pasa a ser un fader más, al final de las bandas.
 const out=$('eqOutputGain'),outValue=$('eqOutputValue'),sliders=$('eqSliders');
 if(out&&sliders&&!sliders.querySelector('.band-out')){
  const col=document.createElement('div');col.className='band-slider-col band-out';
  col.innerHTML='<span class="band-freq">Salida</span>';col.append(out,outValue);outValue.classList.add('band-val');out.classList.add('eq-slider');out.title='Doble clic: 0 dB';
  out.addEventListener('dblclick',()=>{out.value=0;out.dispatchEvent(new Event('input',{bubbles:true}));out.dispatchEvent(new Event('change',{bubbles:true}))});
  sliders.append(col);
  document.querySelectorAll('#channel-eq .channel-eq-layout details').forEach(d=>{if(!d.querySelector('input'))d.remove()});
 }
 const footer=document.querySelector('#channel-eq .channel-page-footer');
 if(footer){const help=footer.querySelector('.channel-help');if(help)help.textContent='Arrastra los puntos de la curva · rueda sobre un punto: ancho · doble clic: 0 dB';const ask=$('channelAsk');if(ask)footer.append(ask)}
 const canvas=$('prismaCurveCanvas');
 if(canvas){
  canvas.setAttribute('aria-label','Curva del ecualizador. Arrastra los puntos de colores para ajustar cada banda.');
  new ResizeObserver(()=>drawEq()).observe(canvas.parentElement);
  canvas.addEventListener('pointerdown',eqPointerDown);canvas.addEventListener('pointermove',eqPointerMove);
  canvas.addEventListener('pointerup',eqPointerUp);canvas.addEventListener('pointercancel',eqPointerUp);
  canvas.addEventListener('pointerleave',()=>{if(eqSkin.drag<0&&eqSkin.hover>=0){eqSkin.hover=-1;drawEq()}});
  canvas.addEventListener('wheel',eqWheel,{passive:false});canvas.addEventListener('dblclick',eqDoubleClick);
 }
 $('gearSection')?.addEventListener('input',event=>{if(event.target.type==='range')paintRange(event.target);paintChannelState()},true);
 $('gearSection')?.addEventListener('change',()=>requestAnimationFrame(paintChannelState));
 paintChannelState();
}

// Geometría compartida entre el dibujo y el arrastre de puntos.
function eqGeometry(canvas){
 const w=canvas.clientWidth,h=canvas.clientHeight,left=34,right=10,top=12,bottom=22,pw=w-left-right,ph=h-top-bottom;
 const span=Math.log10(20000/20);
 return {w,h,left,top,pw,ph,
  x:f=>left+Math.log10(f/20)/span*pw, f:x=>20*10**(clamp((x-left)/pw,0,1)*span),
  y:db=>top+ph/2-db*(ph/2)/EQ_RANGE, db:y=>-(y-top-ph/2)/(ph/2)*EQ_RANGE};
}
const hzText=f=>f>=1000?`${+(f/1000).toFixed(f>=10000?0:1)} kHz`:`${Math.round(f)} Hz`;

drawEq=function(){
 const canvas=$('prismaCurveCanvas');if(!canvas)return;
 const ratio=window.devicePixelRatio||1,cw=Math.max(1,canvas.clientWidth),ch=Math.max(1,canvas.clientHeight);
 if(canvas.width!==Math.round(cw*ratio)||canvas.height!==Math.round(ch*ratio)){canvas.width=Math.round(cw*ratio);canvas.height=Math.round(ch*ratio)}
 const pen=canvas.getContext('2d');pen.setTransform(ratio,0,0,ratio,0,0);
 const g=eqGeometry(canvas),light=document.body?.dataset?.studioTheme==='claro',colors=light?EQ_COLORS_LIGHT:EQ_COLORS;
 const bg=pen.createLinearGradient(0,0,0,g.h);
 if(light){bg.addColorStop(0,'#fcfdff');bg.addColorStop(0.55,'#f4f8fc');bg.addColorStop(1,'#ebf1f8')}
 else{bg.addColorStop(0,'#0d131b');bg.addColorStop(0.55,'#080c12');bg.addColorStop(1,'#06090e')}
 pen.fillStyle=bg;pen.fillRect(0,0,g.w,g.h);
 pen.font='500 9.5px Capzule Ubuntu, sans-serif';pen.textBaseline='middle';
 for(const db of [-12,-6,0,6,12]){const y=Math.round(g.y(db))+0.5;pen.fillStyle=light?(db===0?'#0f172a29':'#0f172a10'):(db===0?'#ffffff30':'#ffffff0d');pen.fillRect(g.left,y-0.5,g.pw,1);pen.fillStyle=light?(db===0?'#1e293b':'#64748b'):(db===0?'#a6b6c6':'#687786');pen.textAlign='right';pen.fillText(db>0?`+${db}`:String(db),g.left-7,y)}
 pen.textAlign='center';
 const freqMarks=g.pw<360?[50,100,500,1000,5000,10000,20000]:[30,50,100,200,500,1000,2000,5000,10000,20000];
 for(const f of freqMarks){const x=Math.round(g.x(f))+0.5,major=[100,1000,10000].includes(f);pen.fillStyle=light?(major?'#0f172a1c':'#0f172a0b'):(major?'#ffffff1a':'#ffffff0a');pen.fillRect(x-0.5,g.top,1,g.ph);pen.fillStyle=light?(major?'#334155':'#64748b'):(major?'#96a5b5':'#5d6875');pen.fillText(f>=1000?`${f/1000}k`:String(f),clamp(x,g.left+8,g.w-14),g.h-10)}
 const track=selectedTrack();eqSkin.nodes=[];if(!track)return;
 const fx=normalizedEq(track.fx),on=!!fx.eqOn,n=Math.max(64,Math.round(g.pw/2)),freqs=new Float32Array(n);
 for(let i=0;i<n;i++)freqs[i]=g.f(g.left+i/(n-1)*g.pw);
 const filters=previewFilters(track),mag=new Float32Array(n),phase=new Float32Array(n),total=new Float32Array(n).fill(on?(fx.eqOutput||0):0);
 filters.forEach((filter,k)=>{filter.getFrequencyResponse(freqs,mag,phase);for(let i=0;i<n;i++)total[i]+=gainToDb(mag[i]);
  const band=k-1,activeGain=band>=0&&Math.abs(fx.eq[band]||0)>0.15,hot=band===eqSkin.hover||band===eqSkin.drag;
  if(on&&band>=0&&fx.eqEnabled[band]&&(hot||activeGain)){
   pen.beginPath();for(let i=0;i<n;i++){const y=clamp(g.y(gainToDb(mag[i])),g.top,g.top+g.ph);i?pen.lineTo(g.x(freqs[i]),y):pen.moveTo(g.x(freqs[i]),y)}
   if(hot){pen.strokeStyle=colors[band]+(light?'cc':'aa');pen.lineWidth=1.2;pen.stroke()}
   pen.lineTo(g.x(freqs[n-1]),g.y(0));pen.lineTo(g.x(freqs[0]),g.y(0));pen.closePath();pen.fillStyle=colors[band]+(hot?(light?'2b':'38'):(light?'16':'18'));pen.fill();
  }
 });
 const accent=light?(on?'#0f6cbd':'#94a3b8'):(on?'#5cc2ff':'#5a636d'),zero=g.y(0);
 pen.beginPath();for(let i=0;i<n;i++){const y=clamp(g.y(total[i]),g.top,g.top+g.ph);i?pen.lineTo(g.x(freqs[i]),y):pen.moveTo(g.x(freqs[i]),y)}
 pen.save();pen.lineTo(g.x(freqs[n-1]),zero);pen.lineTo(g.x(freqs[0]),zero);pen.closePath();
 const fill=pen.createLinearGradient(0,g.top,0,g.top+g.ph);
 if(light){fill.addColorStop(0,on?'#0f6cbd36':'#94a3b826');fill.addColorStop(.5,on?'#0f6cbd08':'#94a3b808');fill.addColorStop(1,on?'#0f6cbd36':'#94a3b826')}
 else{fill.addColorStop(0,on?'#5cc2ff52':'#5a636d30');fill.addColorStop(.5,on?'#5cc2ff10':'#5a636d0a');fill.addColorStop(1,on?'#5cc2ff52':'#5a636d30')}
 pen.fillStyle=fill;pen.fill();pen.restore();
 pen.beginPath();for(let i=0;i<n;i++){const y=clamp(g.y(total[i]),g.top,g.top+g.ph);i?pen.lineTo(g.x(freqs[i]),y):pen.moveTo(g.x(freqs[i]),y)}
 pen.lineWidth=2.2;pen.strokeStyle=accent;pen.shadowColor=on?(light?'#0f6cbd40':'#5cc2ff99'):'transparent';pen.shadowBlur=on?(light?5:9):0;pen.stroke();pen.shadowBlur=0;
 for(let band=0;band<7;band++){
  const x=g.x(fx.eqFreq[band]),y=g.y(clamp(fx.eq[band],-EQ_RANGE,EQ_RANGE)),enabled=fx.eqEnabled[band],hot=band===eqSkin.hover||band===eqSkin.drag;
  eqSkin.nodes.push({band,x,y,enabled});
  if(enabled&&on&&(hot||Math.abs(fx.eq[band]||0)>0.15)){pen.beginPath();pen.arc(x,y,hot?12:9.5,0,Math.PI*2);pen.fillStyle=colors[band]+(hot?(light?'29':'33'):(light?'1a':'1f'));pen.fill()}
  pen.beginPath();pen.arc(x,y,hot?8.5:6.8,0,Math.PI*2);pen.fillStyle=enabled&&on?colors[band]:(light?'#cbd5e1':'#3a424b');pen.fill();
  pen.lineWidth=hot?2:1.5;pen.strokeStyle=enabled&&on?(light?'#ffffff':'#080c12'):(light?'#94a3b8':'#6b747e');pen.stroke();
  pen.fillStyle=enabled&&on?(light?'#ffffff':'#080c12'):(light?'#475569':'#9aa3ab');pen.font='700 8.5px Capzule Ubuntu, sans-serif';pen.textAlign='center';pen.fillText(String(band+1),x,y+0.5);
  if(hot){
   const text=`${channelBandNames[band]} · ${hzText(fx.eqFreq[band])} · ${fmtDb(fx.eq[band])}${band>0&&band<6?` · Q ${fx.eqQ[band].toFixed(1)}`:''}`;
   pen.font='600 11px Capzule Ubuntu, sans-serif';const tw=pen.measureText(text).width+16,tx=clamp(x-tw/2,g.left,g.w-tw-4),ty=y>g.top+34?y-30:y+14;
   pen.fillStyle=light?'#fffffffa':'#080c12eb';pen.beginPath();pen.roundRect(tx,ty,tw,20,6);pen.fill();pen.strokeStyle=colors[band];pen.lineWidth=1.1;pen.stroke();
   pen.fillStyle=light?'#0f172a':'#eef3f8';pen.textAlign='left';pen.fillText(text,tx+8,ty+10.5);
  }
 }
 if(!on){pen.fillStyle=light?'#334155cc':'#ffffff99';pen.font='600 12px Capzule Ubuntu, sans-serif';pen.textAlign='center';pen.fillText('Ecualizador apagado',g.left+g.pw/2,g.top+18)}
};

function eqHit(event){
 const rect=event.currentTarget.getBoundingClientRect(),x=event.clientX-rect.left,y=event.clientY-rect.top;
 let best=-1,dist=event.pointerType==='touch'?26:18;for(const node of eqSkin.nodes){const d=Math.hypot(node.x-x,node.y-y);if(d<dist){dist=d;best=node.band}}
 return {band:best,x,y};
}
// Lleva el valor de la banda a los controles existentes para que sigan en sintonía.
function eqReflect(band){
 const fx=normalizedEq(selectedTrack().fx);
 const slider=document.querySelector(`#eqSliders .eq-slider[data-band="${band}"]`);if(slider){slider.value=fx.eq[band];paintRange(slider)}
 const value=document.querySelectorAll('#eqSliders .band-val')[band];if(value)value.textContent=fmtDb(fx.eq[band]);
 const freq=document.querySelector(`.eq-frequency[data-band="${band}"]`);if(freq)freq.value=Math.round(fx.eqFreq[band]);
 const q=document.querySelector(`.eq-quality[data-band="${band}"]`);if(q)q.value=fx.eqQ[band];
 if(A)syncEngine(A);drawEq();scheduleSave();
}
function eqPointerDown(event){
 const track=selectedTrack();if(!track||!track.fx.eqOn)return;
 const hit=eqHit(event);if(hit.band<0)return;
 const fx=normalizedEq(track.fx);if(!fx.eqEnabled[hit.band]){fx.eqEnabled[hit.band]=true;const box=document.querySelector(`.eq-enable[data-band="${hit.band}"]`);if(box)box.checked=true;paintChannelState()}
 eqSkin.drag=hit.band;eqSkin.moved=false;event.currentTarget.setPointerCapture(event.pointerId);event.currentTarget.style.cursor='grabbing';event.preventDefault();
}
function eqPointerMove(event){
 const canvas=event.currentTarget,g=eqGeometry(canvas);
 if(eqSkin.drag<0){const band=eqHit(event).band;canvas.style.cursor=band>=0&&selectedTrack()?.fx.eqOn?'grab':'default';if(band!==eqSkin.hover){eqSkin.hover=band;drawEq()}return}
 const rect=canvas.getBoundingClientRect(),fx=normalizedEq(selectedTrack().fx),band=eqSkin.drag;
 fx.eqFreq[band]=Math.round(clamp(g.f(event.clientX-rect.left),20,20000));
 fx.eq[band]=Math.round(clamp(g.db(event.clientY-rect.top),-EQ_RANGE,EQ_RANGE)*10)/10;
 eqSkin.moved=true;eqReflect(band);
}
function eqPointerUp(event){
 if(eqSkin.drag<0)return;
 const moved=eqSkin.moved;eqSkin.drag=-1;event.currentTarget.style.cursor='grab';
 if(moved)commit('EQ paramétrico');drawEq();
}
function eqWheel(event){
 const band=eqHit(event).band,track=selectedTrack();if(band<0||!track?.fx.eqOn||band===0||band===6)return;
 event.preventDefault();const fx=normalizedEq(track.fx);
 fx.eqQ[band]=Math.round(clamp(fx.eqQ[band]*Math.exp(-event.deltaY*0.004),0.2,12)*10)/10;eqReflect(band);
 clearTimeout(eqSkin.wheelTimer);eqSkin.wheelTimer=setTimeout(()=>commit('Ancho de banda EQ'),400);
}
function eqDoubleClick(event){
 const band=eqHit(event).band,track=selectedTrack();if(band<0||!track?.fx.eqOn)return;
 normalizedEq(track.fx).eq[band]=0;eqReflect(band);commit('Restablecer banda EQ');
}

const skinBaseRenderRack=renderRack;
renderRack=function(){skinBaseRenderRack();paintChannelState()};
const skinBaseRenderDesktopChannel=renderDesktopChannel;
renderDesktopChannel=function(){skinBaseRenderDesktopChannel();paintChannelState()};
setupChannelSkin();
