/* EQ Capzule (⌘⇧Q): ecualizador por pista con bandas ilimitadas, modelo de hardware por banda, analizador en vivo y solo de banda.
   Audio: va entre los efectos (rigOut) y el resto del canal (trim). Pantalla: curva dorada, puntos con su nota, editor de banda. */
const PQ=window.CapzulePeq;
const peqSolo={track:null,band:null};

// Filtros de una banda. assign(param,valor) permite usarlo en vivo (con rampas) o en la vista previa (valor directo).
function peqBandNodes(ctx,band){
 const make=type=>{const n=ctx.createBiquadFilter();n.type=type;return n};
 let nodes;
 if(band.type==='bell')nodes=[make('peaking')];
 else if(band.type==='lowshelf'||band.type==='highshelf')nodes=[make(band.type)];
 else if(band.type==='notch')nodes=[make('notch')];
 else if(band.type==='tilt')nodes=[make('lowshelf'),make('highshelf')];
 else nodes=PQ.cutStages(band.slope).map(()=>make(band.type==='lowcut'?'highpass':'lowpass'));
 for(let i=0;i+1<nodes.length;i++)nodes[i].connect(nodes[i+1]);
 const configure=(b,assign)=>{
  const q=PQ.effectiveQ(b),stages=PQ.cutStages(b.slope);
  nodes.forEach((n,i)=>{
   assign(n.frequency,Math.min(b.freq,ctx.sampleRate*0.49));
   if(b.type==='tilt')assign(n.gain,i===0?-b.gain/2:b.gain/2);
   // Cortes: etapas Butterworth; el Q de la banda solo agrega resonancia a la última etapa (0,71 = plano).
   // Ojo: en los pasa altos/bajos de Web Audio el Q va en dB (20·log10 del Q lineal).
   else if(b.type.endsWith('cut'))assign(n.Q,20*Math.log10(i===stages.length-1?stages[i]*q/Math.SQRT1_2:stages[i]));
   else{assign(n.Q,q);assign(n.gain,b.gain)}
  });
 };
 return {input:nodes[0],output:nodes.at(-1),nodes,configure};
}

function peqEnsureAnalysers(e,s){
 if(!e?.live||!s?.peqIn||s.peqAnPost)return;
 const ctx=e.ctx;
 for(const key of ['peqAnPre','peqAnPost']){const a=ctx.createAnalyser();a.fftSize=4096;a.smoothingTimeConstant=0.78;s[key]=a}
 try{s.peqIn.connect(s.peqAnPre);s.peqPost.connect(s.peqAnPost)}catch{}
}
function peqTeardownAnalysers(s){
 if(!s?.peqAnPost)return;
 for(const key of ['peqAnPre','peqAnPost']){try{s[key]?.disconnect()}catch{}s[key]=null}
 if(s.peqIn&&s.peqSig){try{s.peqIn.disconnect()}catch{};const first=s.peqBands?.[0]?.input||s.peqSoloNode||s.peqPost;if(first)try{s.peqIn.connect(first)}catch{}}
}
function peqApply(e,s,track){
 if(!s?.rigOut)return;
 const rawPeq=track.fx.peq;
 if(!rawPeq&&!s.peqIn)return;
 const ctx=e.ctx,now=!e.live,peq=PQ.normalize(rawPeq);
 const active=peq.on?peq.bands.filter(b=>b.on):[];
 const solo=e.live&&peqSolo.track===track.id?active.find(b=>b.id===peqSolo.band):null;
 const wantOpen=e.live&&typeof PeqUI!=='undefined'&&PeqUI.isOpen()&&selectedTrack()?.id===track.id;
 if(!active.length&&!solo&&!(peq.on&&Math.abs(peq.out)>0.01)&&!wantOpen&&!s.peqIn)return;
 if(!s.peqIn){
  s.peqIn=ctx.createGain();s.peqPost=ctx.createGain();
  s.rigOut.disconnect();s.rigOut.connect(s.peqIn);s.peqPost.connect(s.trim);s.peqNodes=[];s.peqBands=[];s.peqSig=null;
 }
 if(wantOpen)peqEnsureAnalysers(e,s);
 else if(s.peqAnPost)peqTeardownAnalysers(s);
 const signature=PQ.structure(peq)+(solo?'·solo':'');
 if(signature!==s.peqSig){
  try{s.peqIn.disconnect()}catch{}
  if(s.peqAnPre)s.peqIn.connect(s.peqAnPre);
  for(const n of s.peqNodes){try{n.disconnect()}catch{}}
  s.peqNodes=[];s.peqBands=[];let at=s.peqIn;
  for(const band of active){const built=peqBandNodes(ctx,band);at.connect(built.input);at=built.output;s.peqNodes.push(...built.nodes);s.peqBands.push(built)}
  if(solo){const bp=ctx.createBiquadFilter();bp.type='bandpass';at.connect(bp);at=bp;s.peqNodes.push(bp);s.peqSoloNode=bp}else s.peqSoloNode=null;
  at.connect(s.peqPost);s.peqSig=signature;
 }
 const assign=(param,v)=>setParam(param,v,ctx,now);
 active.forEach((band,i)=>s.peqBands[i]?.configure(band,assign));
 if(s.peqSoloNode&&solo){assign(s.peqSoloNode.frequency,solo.freq);assign(s.peqSoloNode.Q,solo.type==='bell'||solo.type==='notch'?Math.max(0.7,PQ.effectiveQ(solo)):1.2)}
 assign(s.peqPost.gain,peq.on?dbToGain(peq.out):1);
}
const peqBaseRigApply=rigApply;
rigApply=function(e,s,track){peqBaseRigApply(e,s,track);peqApply(e,s,track)};

const PeqUI=(()=>{
 let panel=null,canvas=null,sel=null,hover=null,drag=null,dirty=true,raf=0,curves=null,analyzerMode='post',meterDb=-120;
 try{analyzerMode=localStorage.getItem('capzule.peq.analyzer')||'post'}catch{}
 const preview=new OfflineAudioContext(1,128,48000);
 const track=()=>selectedTrack();
 const data=()=>PQ.normalize(track()?.fx.peq);
 const strip=()=>{const t=track();return t&&A?.strips.get(t.id)};
 function save(label,fn){
  const t=track();if(!t)return;const peq=data();fn(peq);t.fx.peq=PQ.normalize(peq);
  const s=strip();if(s)applyStrip(A,s,t);dirty=true;
  if(label){commit(label)}
 }
 const bandOf=(peq,id)=>peq.bands.find(b=>b.id===id);
 const colorOf=(peq,id)=>PQ.BAND_COLORS[Math.max(0,peq.bands.findIndex(b=>b.id===id))%PQ.BAND_COLORS.length];

 // Geometría: 10 Hz–30 kHz en log; ganancia en ±escala; el analizador usa −100…0 dB en todo el alto.
 function geo(){
  const w=canvas.clientWidth,h=canvas.clientHeight,left=8,right=46,top=14,bottom=26,pw=w-left-right,ph=h-top-bottom,scale=data().scale,span=Math.log10(30000/10);
  return {w,h,left,top,pw,ph,scale,x:f=>left+Math.log10(f/10)/span*pw,f:x=>10*10**(PQ.clamp((x-left)/pw,0,1)*span),y:db=>top+ph/2-db/scale*(ph/2),db:y=>-(y-top-ph/2)/(ph/2)*scale,ya:db=>top+(PQ.clamp(-db,0,100)/100)*ph};
 }
 function computeCurves(g){
  const peq=data(),n=Math.max(64,Math.round(g.pw/2)),freqs=new Float32Array(n),mag=new Float32Array(n),phase=new Float32Array(n);
  for(let i=0;i<n;i++)freqs[i]=g.f(g.left+i/(n-1)*g.pw);
  const total=new Float32Array(n).fill(peq.on?peq.out:0),bands=new Map();
  for(const band of peq.bands){
   const db=new Float32Array(n),built=peqBandNodes(preview,band);built.configure(band,(param,v)=>{param.value=v});
   for(const node of built.nodes){node.getFrequencyResponse(freqs,mag,phase);for(let i=0;i<n;i++)db[i]+=20*Math.log10(mag[i]+1e-12)}
   bands.set(band.id,db);if(peq.on&&band.on)for(let i=0;i<n;i++)total[i]+=db[i];
  }
  return {freqs,total,bands,n};
 }
 function nodePos(g,band,c){
  if(band.type==='bell'||band.type.endsWith('shelf')||band.type==='tilt')return {x:g.x(band.freq),y:g.y(PQ.clamp(band.gain,-g.scale,g.scale))};
  return {x:g.x(band.freq),y:g.y(0)};
 }
 function path(pen,g,c,db){pen.beginPath();for(let i=0;i<c.n;i++){const x=g.x(c.freqs[i]),y=PQ.clamp(g.y(db[i]),g.top-2,g.top+g.ph+2);i?pen.lineTo(x,y):pen.moveTo(x,y)}}
 function draw(){
  if(!panel||panel.hidden)return;
  const ratio=devicePixelRatio||1,cw=canvas.clientWidth,ch=canvas.clientHeight;if(!cw||!ch)return;
  if(canvas.width!==Math.round(cw*ratio)||canvas.height!==Math.round(ch*ratio)){canvas.width=Math.round(cw*ratio);canvas.height=Math.round(ch*ratio);dirty=true}
  const pen=canvas.getContext('2d');pen.setTransform(ratio,0,0,ratio,0,0);
  const g=geo(),peq=data(),light=document.body?.dataset?.studioTheme==='claro';if(dirty){curves=computeCurves(g);dirty=false}const c=curves;
  const bg=pen.createLinearGradient(0,0,0,g.h);bg.addColorStop(0,light?'#fcfdff':'#151d25');bg.addColorStop(1,light?'#edf3f9':'#0b1117');pen.fillStyle=bg;pen.fillRect(0,0,g.w,g.h);
  // Rejilla y escalas.
  pen.font='500 10px Capzule Ubuntu, sans-serif';pen.textBaseline='middle';
  for(const f of [20,30,40,50,60,70,80,90,100,200,300,400,500,600,700,800,900,1000,2000,3000,4000,5000,6000,7000,8000,9000,10000,20000]){const major=[100,1000,10000].includes(f);pen.fillStyle=light?(major?'#0f172a1c':'#0f172a0b'):(major?'#ffffff1c':'#ffffff0b');pen.fillRect(Math.round(g.x(f)),g.top,1,g.ph)}
  pen.fillStyle=light?'#475569':'#8a96a8';pen.textAlign='center';
  for(const f of [10,20,30,40,50,100,200,300,400,500,1000,2000,3000,4000,5000,10000,20000,30000])pen.fillText(f>=1000?`${f/1000}k`:String(f),PQ.clamp(g.x(f),g.left+8,g.left+g.pw-8),g.h-12);
  const step=g.scale/4;pen.textAlign='left';
  for(let db=-g.scale;db<=g.scale+1e-9;db+=step){const y=Math.round(g.y(db))+0.5;pen.fillStyle=light?(db===0?'#0f172a2b':'#0f172a0e'):(db===0?'#ffffff2e':'#ffffff0e');pen.fillRect(g.left,y-0.5,g.pw,1);pen.fillStyle=light?(db===0?'#0f6cbd':'#52657c'):(db===0?'#f0c419':'#c9a64a');pen.fillText(db>0?`+${db}`:String(db),g.left+g.pw+8,y)}
  // Analizador.
  const s=strip();
  if(s?.peqAnPost&&analyzerMode!=='off'){
   const spectrum=an=>{const bins=new Float32Array(an.frequencyBinCount);an.getFloatFrequencyData(bins);return bins};
   const plot=(bins,fill)=>{const hz=A.ctx.sampleRate/2/bins.length;pen.beginPath();pen.moveTo(g.left,g.top+g.ph);let lastX=-1;
    for(let i=1;i<bins.length;i++){const x=g.x(i*hz);if(x<g.left)continue;if(x>g.left+g.pw)break;if(x-lastX<1.2&&i<bins.length-1)continue;lastX=x;pen.lineTo(x,g.ya(bins[i]+18))}
    pen.lineTo(g.left+g.pw,g.top+g.ph);pen.closePath();if(fill){const grad=pen.createLinearGradient(0,g.top,0,g.top+g.ph);grad.addColorStop(0,light?'#0284c730':'#c9d3e055');grad.addColorStop(1,light?'#0284c706':'#c9d3e012');pen.fillStyle=grad;pen.fill();pen.strokeStyle=light?'#0284c788':'#dfe6ef66';pen.lineWidth=1;pen.stroke()}else{pen.strokeStyle=light?'#6366f188':'#5fb4ff55';pen.lineWidth=1;pen.stroke()}};
   if(analyzerMode==='both')plot(spectrum(s.peqAnPre),false);
   plot(spectrum(s.peqAnPost),true);
  }
  // Bandas: la elegida o bajo el cursor se rellena con su color.
  for(const band of peq.bands){
   const db=c.bands.get(band.id);if(!db)continue;const color=colorOf(peq,band.id),hot=band.id===sel||band.id===hover;
   if(!band.on||!peq.on){pen.setLineDash([3,4]);path(pen,g,c,db);pen.strokeStyle=light?'#0f172a33':'#ffffff30';pen.lineWidth=1;pen.stroke();pen.setLineDash([]);continue}
   if(hot){path(pen,g,c,db);pen.lineTo(g.left+g.pw,g.y(0));pen.lineTo(g.left,g.y(0));pen.closePath();pen.fillStyle=color+(light?'24':'2e');pen.fill()}
   path(pen,g,c,db);pen.strokeStyle=hot?color:color+(light?'88':'66');pen.lineWidth=hot?1.6:1;pen.stroke();
  }
  // Curva total.
  const mainStroke=light?'#0f6cbd':'#f0c419';
  path(pen,g,c,c.total);pen.lineTo(g.left+g.pw,g.y(0));pen.lineTo(g.left,g.y(0));pen.closePath();pen.fillStyle=peq.on?(light?'#0f6cbd18':'#f0c41914'):(light?'#0f172a08':'#ffffff08');pen.fill();
  path(pen,g,c,c.total);pen.strokeStyle=peq.on?mainStroke:'#7d8794';pen.lineWidth=2.2;pen.shadowColor=peq.on?(light?'#0f6cbd44':'#f0c41988'):'transparent';pen.shadowBlur=light?6:10;pen.stroke();pen.shadowBlur=0;
  // Puntos y etiquetas.
  peq.bands.forEach((band,i)=>{
   const p=nodePos(g,band,c),color=colorOf(peq,band.id),isSel=band.id===sel,hot=isSel||band.id===hover;
   if(hot){pen.fillStyle=color+(light?'29':'33');pen.beginPath();pen.arc(p.x,p.y,16,0,Math.PI*2);pen.fill()}
   pen.beginPath();pen.arc(p.x,p.y,isSel?8:6.5,0,Math.PI*2);pen.fillStyle=band.on&&peq.on?(isSel?'#ffffff':(light?'#f8fafc':'#dbe7f3')):(light?'#cbd5e1':'#3b4552');pen.fill();pen.lineWidth=2.5;pen.strokeStyle=band.on?color:'#7d8794';pen.stroke();
   pen.fillStyle=light?'#0f172a':'#0b1220';pen.font='700 8.5px Capzule Ubuntu, sans-serif';pen.textAlign='center';pen.fillText(String(i+1),p.x,p.y+0.5);
   if(hot){
    const m=PQ.MODELS[band.model],lines=[PQ.TYPES[band.type].gain?`${band.gain>0?'+':''}${band.gain.toFixed(1)} dB`:PQ.TYPES[band.type].name,`${PQ.fmtFreq(band.freq)}  ${PQ.noteName(band.freq)}`,`${m.short} · Q ${PQ.effectiveQ(band).toFixed(2)}`];
    pen.font='600 10.5px Capzule Ubuntu, sans-serif';pen.textAlign='left';const lx=p.x+14>g.left+g.pw-110?p.x-118:p.x+14,ly=p.y>g.top+50?p.y-34:p.y+12;
    if(light){const bw=Math.max(...lines.map(t=>pen.measureText(t).width))+14;pen.fillStyle='#fffffff2';pen.beginPath();pen.roundRect(lx-6,ly-9,bw,42,6);pen.fill();pen.strokeStyle='#cbd5e1';pen.lineWidth=1;pen.stroke()}
    lines.forEach((t,k)=>{pen.fillStyle=k===0?(light?'#0f172a':'#ffffff'):k===2?color:(light?'#475569':'#b9c6d6');pen.fillText(t,lx,ly+k*13)});
   }
  });
  if(!peq.bands.length){pen.fillStyle=light?'#475569':'#ffffff66';pen.font='600 13px Capzule Ubuntu, sans-serif';pen.textAlign='center';pen.fillText('Doble clic en la curva para crear una banda',g.left+g.pw/2,g.top+g.ph/2-18)}
  meter(s);
 }
 const peqMeterBuf=new Float32Array(4096);
 function meter(s){
  const bar=panel.querySelector('.peq-meter-bar i'),out=panel.querySelector('.peq-meter output');let peak=-120;
  if(s&&A&&!s.peqAnPost)peqEnsureAnalysers(A,s);
  if(s?.peqAnPost){const buf=peqMeterBuf.subarray(0,Math.min(peqMeterBuf.length,s.peqAnPost.fftSize));s.peqAnPost.getFloatTimeDomainData(buf);let m=0;for(let i=0;i<buf.length;i++){const a=Math.abs(buf[i]);if(a>m)m=a}peak=m>1e-6?20*Math.log10(m):-120}
  meterDb=Math.max(peak,meterDb-1.5);bar.style.height=`${PQ.clamp((meterDb+60)/60,0,1)*100}%`;bar.classList.toggle('hot',meterDb>-1);out.textContent=meterDb<-59?'-∞':meterDb.toFixed(1);
 }
 function loop(){if(!panel||panel.hidden){raf=0;return}draw();raf=requestAnimationFrame(loop)}

 // Puntos: arrastre (frecuencia y ganancia), rueda (ancho), doble clic (crear o volver a 0), clic derecho u Opción+clic (borrar).
 function hit(event){
  const g=geo(),r=canvas.getBoundingClientRect(),x=event.clientX-r.left,y=event.clientY-r.top,peq=data();let best=null,dist=14;
  for(const band of peq.bands){const p=nodePos(g,band,curves);const d=Math.hypot(p.x-x,p.y-y);if(d<dist){dist=d;best=band.id}}
  return {id:best,x,y,g};
 }
 function select(id){sel=id;renderEditor();dirty=true}
 function onDown(event){
  if(event.button!==0)return;const h=hit(event);
  if(!h.id){select(null);return}
  if(event.altKey){removeBand(h.id);return}
  select(h.id);const band=bandOf(data(),h.id);drag={id:h.id,x0:h.x,y0:h.y,f0:band.freq,g0:band.gain,moved:false};
  canvas.setPointerCapture(event.pointerId);canvas.style.cursor='grabbing';event.preventDefault();
 }
 function onMove(event){
  const h=hit(event);
  if(!drag){if(h.id!==hover){hover=h.id;dirty=true}canvas.style.cursor=h.id?'grab':'crosshair';return}
  const fine=event.shiftKey?0.2:1,g=h.g;
  save(null,peq=>{const band=bandOf(peq,drag.id);if(!band)return;
   band.freq=g.f(g.x(drag.f0)+(h.x-drag.x0)*fine);
   if(PQ.TYPES[band.type].gain)band.gain=PQ.clamp(drag.g0+(g.db(h.y)-g.db(drag.y0))*fine,-30,30);
   Object.assign(band,PQ.constrain(band));});
  drag.moved=true;updateEditor();
 }
 function onUp(){if(!drag)return;const moved=drag.moved;drag=null;canvas.style.cursor='grab';if(moved)commit('EQ: mover banda')}
 let wheelTimer=0;
 function onWheel(event){
  const h=hit(event),id=h.id||sel;if(!id)return;event.preventDefault();
  save(null,peq=>{const band=bandOf(peq,id);if(!band)return;if(band.type.endsWith('cut')&&event.shiftKey){const slopes=PQ.MODELS[band.model].slopes,i=slopes.indexOf(band.slope);band.slope=slopes[PQ.clamp(i+(event.deltaY<0?1:-1),0,slopes.length-1)]}else band.q=band.q*Math.exp(-event.deltaY*0.003);Object.assign(band,PQ.constrain(band))});
  updateEditor();clearTimeout(wheelTimer);wheelTimer=setTimeout(()=>commit('EQ: ancho de banda'),400);
 }
 function onDouble(event){
  const h=hit(event);
  if(h.id){save('EQ: banda a 0 dB',peq=>{const b=bandOf(peq,h.id);if(b)b.gain=0});updateEditor();return}
  const peq=data();if(peq.bands.length>=PQ.MAX_BANDS){status(`Máximo ${PQ.MAX_BANDS} bandas`,true);return}
  const model=bandOf(peq,sel)?.model||'clean',freq=h.g.f(h.x),gain=h.g.db(h.y),type=freq<40?'lowcut':freq>16000?'highcut':'bell';
  const id=`b${Date.now().toString(36)}`;save('EQ: nueva banda',p=>{p.on=true;p.bands.push(PQ.makeBand(id,freq,type==='bell'?gain:0,model,type))});select(id);
 }
 function removeBand(id){save('EQ: borrar banda',peq=>{peq.bands=peq.bands.filter(b=>b.id!==id)});if(sel===id)select(null);if(peqSolo.band===id)setSolo(null)}
 function setSolo(id){peqSolo.track=id?track()?.id:null;peqSolo.band=id;const s=strip(),t=track();if(s&&t)applyStrip(A,s,t);renderEditor()}

 // Perilla del editor: arrastre vertical (Mayús = fino), rueda y doble clic para el valor inicial.
 function knob({label,color,cls,min,max,log,def,get,set,format,enabled}){
  const wrap=document.createElement('div');wrap.className=`peq-knob ${cls}`;
  wrap.innerHTML=`<output></output><div class="peq-dial" role="slider" tabindex="0" aria-label="${label}" style="--k:${color}"><i></i></div><span>${label}</span>`;
  const dial=wrap.querySelector('.peq-dial'),out=wrap.querySelector('output');
  const toT=v=>log?Math.log(v/min)/Math.log(max/min):(v-min)/(max-min),fromT=t=>log?min*(max/min)**PQ.clamp(t,0,1):min+(max-min)*PQ.clamp(t,0,1);
  const show=()=>{const on=enabled(),v=get();wrap.classList.toggle('disabled',!on);out.textContent=on?format(v):'—';dial.style.setProperty('--t',on?toT(v).toFixed(4):0);dial.setAttribute('aria-valuetext',out.textContent)};
  dial.addEventListener('pointerdown',event=>{if(!enabled()||event.button!==0)return;event.preventDefault();dial.setPointerCapture(event.pointerId);const y0=event.clientY,t0=toT(get());
   const move=e=>{set(fromT(t0+(y0-e.clientY)/(e.shiftKey?900:220)));show();dirty=true};
   const up=()=>{dial.removeEventListener('pointermove',move);commit(`EQ: ${label.toLowerCase()}`)};
   dial.addEventListener('pointermove',move);dial.addEventListener('pointerup',up,{once:true})});
  dial.addEventListener('wheel',event=>{if(!enabled())return;event.preventDefault();set(fromT(toT(get())-Math.sign(event.deltaY)*0.02));show();dirty=true;clearTimeout(wheelTimer);wheelTimer=setTimeout(()=>commit(`EQ: ${label.toLowerCase()}`),400)},{passive:false});
  dial.addEventListener('keydown',event=>{const d={ArrowUp:0.01,ArrowRight:0.01,ArrowDown:-0.01,ArrowLeft:-0.01}[event.key];if(d===undefined||!enabled())return;event.preventDefault();set(fromT(toT(get())+d));show();dirty=true;commit(`EQ: ${label.toLowerCase()}`)});
  dial.addEventListener('dblclick',()=>{if(!enabled())return;set(def);show();dirty=true;commit(`EQ: ${label.toLowerCase()}`)});
  wrap.update=show;show();return wrap;
 }
 let knobs=[];
 const editBand=fn=>save(null,peq=>{const b=bandOf(peq,sel);if(b){fn(b);Object.assign(b,PQ.constrain(b))}});
 function renderEditor(){
  const box=panel.querySelector('.peq-editor'),peq=data(),band=bandOf(peq,sel);knobs=[];
  if(!band){box.innerHTML=`<div class="peq-editor-empty"><strong>${peq.bands.length?'Elige una banda':'Sin bandas'}</strong><span>Doble clic en la curva crea una banda · arrastra los puntos · rueda: ancho · Opción+clic: borrar</span></div>`;box.classList.add('empty');return}
  box.classList.remove('empty');const index=peq.bands.indexOf(band),color=colorOf(peq,band.id),m=PQ.MODELS[band.model];
  box.style.setProperty('--band',color);
  box.innerHTML=`<div class="peq-editor-side">
   <div class="peq-row"><button type="button" class="peq-power${band.on?' on':''}" aria-pressed="${band.on}" title="Encender o apagar la banda">⏻</button><button type="button" class="peq-nav" data-dir="-1" aria-label="Banda anterior">‹</button><span class="peq-num">${index+1}</span><button type="button" class="peq-nav" data-dir="1" aria-label="Banda siguiente">›</button></div>
   <label class="peq-field"><span>Forma</span><select class="peq-type">${m.types.map(t=>`<option value="${t}"${t===band.type?' selected':''}>${PQ.TYPES[t].name}</option>`).join('')}</select></label>
   <label class="peq-field"><span>Modelo</span><select class="peq-model">${Object.entries(PQ.MODELS).map(([k,v])=>`<option value="${k}"${k===band.model?' selected':''}>${v.name}</option>`).join('')}</select></label>
   <div class="peq-row"><button type="button" class="peq-solo${peqSolo.band===band.id?' on':''}" title="Escuchar solo esta banda">🎧 Solo</button><button type="button" class="peq-del" title="Borrar banda (⌫)">Borrar</button></div></div>
   <div class="peq-knobs"></div><p class="peq-model-desc" style="--m:${m.color}"><b>${m.name}</b> ${m.desc}</p>`;
  const t=()=>bandOf(data(),sel),cut=()=>t()?.type.endsWith('cut');
  const list=[
   knob({label:'Frecuencia',cls:'freq',color:'#4fb3ff',min:10,max:30000,log:true,def:1000,get:()=>t().freq,set:v=>editBand(b=>{b.freq=v}),format:v=>PQ.fmtFreq(v),enabled:()=>!!t()}),
   knob({label:'Ganancia',cls:'gain',color:'#ff4b3a',min:-30,max:30,def:0,get:()=>t().gain,set:v=>editBand(b=>{b.gain=v}),format:v=>`${v>0?'+':''}${v.toFixed(2)} dB`,enabled:()=>!!t()&&PQ.TYPES[t().type].gain}),
   knob({label:'Q',cls:'q',color:'#ff9f2e',min:0.1,max:40,log:true,def:1,get:()=>t().q,set:v=>editBand(b=>{b.q=v}),format:v=>v.toFixed(v<1?3:2),enabled:()=>!!t()&&PQ.TYPES[t().type].q&&PQ.MODELS[t().model].fixedQ===undefined}),
   knob({label:'Pendiente',cls:'slope',color:'#57d38c',min:12,max:96,log:true,def:24,get:()=>cut()?t().slope:24,set:v=>editBand(b=>{b.slope=v}),format:v=>`${v} dB/oct`,enabled:()=>!!cut()&&PQ.MODELS[t().model].slopes.length>1})
  ];
  box.querySelector('.peq-knobs').append(...list);knobs=list;
  box.querySelector('.peq-power').onclick=()=>{save(band.on?'EQ: apagar banda':'EQ: encender banda',p=>{bandOf(p,sel).on=!band.on});renderEditor()};
  box.querySelectorAll('.peq-nav').forEach(b=>b.onclick=()=>{const bands=data().bands;select(bands[(index+Number(b.dataset.dir)+bands.length)%bands.length].id)});
  box.querySelector('.peq-type').onchange=e=>{save('EQ: forma de banda',p=>{const b=bandOf(p,sel);b.type=e.target.value;Object.assign(b,PQ.constrain(b))});renderEditor()};
  box.querySelector('.peq-model').onchange=e=>{save(`EQ: modelo ${PQ.MODELS[e.target.value].name}`,p=>{const b=bandOf(p,sel);b.model=e.target.value;Object.assign(b,PQ.constrain(b))});renderEditor()};
  box.querySelector('.peq-solo').onclick=()=>setSolo(peqSolo.band===band.id?null:band.id);
  box.querySelector('.peq-del').onclick=()=>removeBand(band.id);
 }
 function updateEditor(){knobs.forEach(k=>k.update());dirty=true}
 function renderTop(){
  const t=track(),peq=data();if(!t)return;
  panel.querySelector('.peq-track').textContent=t.name;panel.querySelector('.peq-track').style.setProperty('--tc',t.color);
  const power=panel.querySelector('.peq-bypass');power.classList.toggle('on',peq.on);power.setAttribute('aria-pressed',String(peq.on));power.textContent=peq.on?'Encendido':'Apagado';
  panel.querySelector('.peq-scale').value=String(peq.scale);panel.querySelector('.peq-analyzer').value=analyzerMode;outKnob?.update();
 }
 let outKnob=null;
 function build(){
  panel=document.createElement('section');panel.id='peqPanel';panel.hidden=true;panel.setAttribute('aria-label','EQ Capzule');
  panel.innerHTML=`<header class="peq-top"><span class="peq-brand"><b>CAPZULE</b><small>STUDIO EQ</small></span><span class="peq-track"></span>
   <button type="button" class="peq-bypass on" aria-pressed="true">Encendido</button>
   <label>Escala <select class="peq-scale"><option value="6">±6 dB</option><option value="12">±12 dB</option><option value="30">±30 dB</option></select></label>
   <label>Analizador <select class="peq-analyzer"><option value="post">Después</option><option value="both">Antes + después</option><option value="off">Apagado</option></select></label>
   <label>Preset <select class="peq-preset"><option value="">Elegir…</option>${PQ.PRESETS.map(p=>`<option value="${p.id}">${p.name}</option>`).join('')}</select></label>
   <span class="peq-phase" title="Fase mínima, sin latencia. Fase lineal y analógica llegarán en la próxima etapa">Fase mínima</span><span class="peq-spacer"></span>
   <span class="peq-history"><button type="button" class="peq-undo" title="Deshacer · ⌘Z" aria-label="Deshacer">↶</button><button type="button" class="peq-redo" title="Rehacer · ⇧⌘Z" aria-label="Rehacer">↷</button></span>
   <button type="button" class="peq-reset">Restablecer</button><button type="button" class="peq-close" aria-label="Cerrar EQ">×</button></header>
   <div class="peq-main"><div class="peq-display"><canvas class="peq-graph" role="img" aria-label="Curva del ecualizador con analizador"></canvas></div>
   <aside class="peq-meter"><div class="peq-meter-bar"><i></i></div><output>-∞</output><div class="peq-out"></div></aside></div><div class="peq-editor"></div><footer class="peq-footer"><span>Doble clic: crear banda · Arrastrar: frecuencia y ganancia · Rueda: Q</span><span>⌘⇧Q · Ecualizador</span></footer>`;
  document.body.append(panel);canvas=panel.querySelector('.peq-graph');
  canvas.addEventListener('pointerdown',onDown);canvas.addEventListener('pointermove',onMove);canvas.addEventListener('pointerup',onUp);canvas.addEventListener('pointercancel',onUp);
  canvas.addEventListener('pointerleave',()=>{if(!drag&&hover){hover=null;dirty=true}});canvas.addEventListener('wheel',onWheel,{passive:false});canvas.addEventListener('dblclick',onDouble);
  canvas.addEventListener('contextmenu',event=>{const h=hit(event);if(!h.id)return;event.preventDefault();event.stopPropagation();select(h.id);
   const band=bandOf(data(),h.id);showMenu(event.clientX,event.clientY,[{label:band.on?'Apagar banda':'Encender banda',run:()=>{save('EQ: banda',p=>{bandOf(p,h.id).on=!band.on});renderEditor()}},{label:'Solo de banda',checked:peqSolo.band===h.id,run:()=>setSolo(peqSolo.band===h.id?null:h.id)},'-',{label:'Borrar banda',keys:'⌫',danger:true,run:()=>removeBand(h.id)}])});
  panel.querySelector('.peq-close').onclick=()=>toggle(false);
  panel.querySelector('.peq-undo').onclick=()=>undoRedo(false);panel.querySelector('.peq-redo').onclick=()=>undoRedo(true);
  panel.querySelector('.peq-bypass').onclick=()=>{const on=data().on;save(on?'EQ: apagar':'EQ: encender',p=>{p.on=!on});renderTop()};
  panel.querySelector('.peq-scale').onchange=e=>{save('EQ: escala',p=>{p.scale=Number(e.target.value)})};
  panel.querySelector('.peq-analyzer').onchange=e=>{analyzerMode=e.target.value;try{localStorage.setItem('capzule.peq.analyzer',analyzerMode)}catch{}};
  panel.querySelector('.peq-preset').onchange=e=>{const p=PQ.PRESETS.find(x=>x.id===e.target.value);e.target.value='';if(!p)return;save(`EQ: preset ${p.name}`,q=>{q.on=true;q.bands=PQ.presetBands(p.id)});select(null);status(p.note)};
  panel.querySelector('.peq-reset').onclick=()=>{save('EQ: restablecer',p=>{p.bands=[];p.out=0;p.on=true});setSolo(null);select(null)};
  outKnob=knob({label:'Salida',cls:'out',color:'#9be37c',min:-24,max:24,def:0,get:()=>data().out,set:v=>save(null,p=>{p.out=Math.round(v*10)/10}),format:v=>`${v>0?'+':''}${v.toFixed(1)} dB`,enabled:()=>!!track()});
  panel.querySelector('.peq-out').append(outKnob);
  // Teclas dentro del panel: ⌫ borra la banda elegida; las flechas mueven la frecuencia; Espacio sigue siendo Play.
  panel.addEventListener('keydown',event=>{
   if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==='z'&&!event.altKey){event.preventDefault();event.stopPropagation();undoRedo(event.shiftKey);return}
   if(event.target.closest('select'))return;
   if((event.key==='Backspace'||event.key==='Delete')&&sel){event.preventDefault();event.stopPropagation();removeBand(sel)}
   else if(event.key==='Escape'){event.stopPropagation();toggle(false)}
  });
  makeFloating(panel,panel.querySelector('.peq-top'),'capzule.peqPanel');
  new ResizeObserver(()=>{dirty=true}).observe(canvas);
  window.addEventListener('capzule:themechange',()=>{if(panel&&!panel.hidden){dirty=true;draw()}});
 }
 function refresh(){if(!panel||panel.hidden)return;const peq=data();if(sel&&!bandOf(peq,sel))sel=null;renderTop();renderEditor();dirty=true}
 function toggle(force){
  if(!panel)build();const show=force===undefined?panel.hidden:force;panel.hidden=!show;
  if(show){if(!track()){panel.hidden=true;status('Elige una pista para ecualizar',true);return}if(A&&strip())peqApply(A,strip(),track());refresh();panel.tabIndex=-1;panel.focus({preventScroll:true});if(!raf)raf=requestAnimationFrame(loop)}
  else{if(peqSolo.band)setSolo(null);if(A?.strips)for(const s of A.strips.values())peqTeardownAnalysers(s)}
 }
 return {toggle,refresh,isOpen:()=>!!panel&&!panel.hidden,state:()=>({sel,peq:data()}),select};
})();

// ⌘⇧Q abre el EQ Capzule; el ecualizador sencillo del panel Sonido sigue disponible.
toggleEqualizer=function(){PeqUI.toggle()};
const peqBaseRenderRack=renderRack;renderRack=function(){peqBaseRenderRack();PeqUI.refresh()};
document.querySelector('#channel-eq .channel-page-heading')?.insertAdjacentHTML('beforeend','<button type="button" class="channel-button" id="openPeq">Abrir EQ Capzule · ⌘⇧Q</button>');
document.getElementById('openPeq')?.addEventListener('click',()=>PeqUI.toggle(true));
