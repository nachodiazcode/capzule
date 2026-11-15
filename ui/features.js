/* Desktop features: an actual per-track pedalboard and explicit mono input routing. */
const pedalDefaults={compOn:false,compThreshold:-18,compRatio:3,chorusOn:false,chorusRate:0.48,chorusDepth:0.72,chorusMix:0.46};
// Chorus de cuatro voces. Los graves siguen secos; cada voz lleva su propio retardo corto
// y un LFO en fase distinta, para que el estéreo se mueva y la nota no se adelgace.
const CHORUS_VOICES=[
 {base:0.0074,mul:1,sign:1,amount:0.0038,pan:-0.8,level:0.32},
 {base:0.0102,mul:1.07,sign:-1,amount:0.0038,pan:0.8,level:0.32},
 {base:0.0131,mul:0.63,sign:1,amount:0.0026,pan:0.42,level:0.26},
 {base:0.0164,mul:0.47,sign:-1,amount:0.0026,pan:-0.42,level:0.26}
];
function createChorus(ctx){
 const nodes=[],make=type=>{const node=ctx[`create${type}`]();nodes.push(node);return node};
 const input=make('Gain'),dry=make('Gain'),wet=make('Gain'),sum=make('Gain'),hp=make('BiquadFilter'),lp=make('BiquadFilter');
 hp.type='highpass';hp.frequency.value=190;hp.Q.value=0.7;lp.type='lowpass';lp.frequency.value=6800;lp.Q.value=0.7;
 input.connect(dry);dry.connect(sum);input.connect(hp);hp.connect(lp);wet.connect(sum);
 const lfos=[],depths=[];
 for(const voice of CHORUS_VOICES){
  const delay=ctx.createDelay(0.05);nodes.push(delay);delay.delayTime.value=voice.base;
  const lfo=make('Oscillator');lfo.type='sine';lfo.frequency.value=0.48*voice.mul;
  const depth=make('Gain');depth.gain.value=0;
  const gain=make('Gain');gain.gain.value=voice.level;
  const pan=make('StereoPanner');pan.pan.value=voice.pan;
  lfo.connect(depth);depth.connect(delay.delayTime);lp.connect(delay);delay.connect(gain);gain.connect(pan);pan.connect(wet);
  lfo.start();lfos.push({lfo,mul:voice.mul});depths.push({gain:depth,sign:voice.sign,amount:voice.amount});
 }
 return {input,output:sum,dry,wet,nodes,lfos,depths};
}
function tuneChorus(chorus,ctx,now,rateHz,depth,mix){
 setParam(chorus.dry.gain,1,ctx,now);setParam(chorus.wet.gain,Math.max(0,mix)*0.72,ctx,now);
 for(const item of chorus.lfos)setParam(item.lfo.frequency,Math.max(0.05,rateHz*item.mul),ctx,now);
 for(const item of chorus.depths)setParam(item.gain.gain,item.sign*item.amount*Math.max(0,Math.min(1,depth)),ctx,now);
}
function ensureChorus(strip){
 if(strip.chorus||!strip.fader)return;
 strip.chorus=createChorus(strip.fader.context);
}
function teardownChorus(strip){
 if(!strip?.chorus)return;
 stopChorus(strip);
 for(const n of strip.chorus.nodes||[]){try{n.disconnect()}catch{}}
 strip.chorus=null;strip.chorusSeries=false;
}
function applyChorus(e,s,track){
 if(!s.chorus)return;const fx=track.fx,on=!!fx.chorusOn;
 tuneChorus(s.chorus,e.ctx,!e.live,fx.chorusRate??0.48,on?(fx.chorusDepth??0.72):0,on?(fx.chorusMix??0.46):0);
}
function stopChorus(strip){for(const item of strip?.chorus?.lfos||[]){try{item.lfo.stop()}catch{}}}
function rewireStripChain(e,strip,track){
 if(!strip||!strip.trim||!strip.eqOut||!strip.fader)return;
 const fx=track.fx||{};
 const useHpf=(fx.hpf||0)>12;
 const useEq=!!fx.eqOn&&(Math.abs(fx.eqOutput||0)>0.01||(fx.eq||[]).some((g,i)=>(fx.eqEnabled?.[i]!==false)&&Math.abs(g)>0.01));
 const useComp=!!fx.compOn;
 const useDrive=!!(fx.driveOn&&roleOf(track)!=='voz');
 const useChorus=!!fx.chorusOn;
 const activeInline=fxOrderOf(fx).filter(k=>k==='eq'?useEq:k==='comp'?useComp:useDrive);
 const key=`${useHpf?1:0}|${activeInline.join('>')}|${useChorus?1:0}`;
 if(strip.fxOrderKey===key)return;
 [strip.trim,strip.hpf,strip.eqOut,strip.comp,strip.driveOut].forEach(n=>{try{n.disconnect()}catch{}});
 if(strip.chorus){try{strip.chorus.output.disconnect()}catch{}}
 if(!useChorus)teardownChorus(strip);
 const blocks=fxBlocks(strip);
 let prev=strip.trim;
 if(useHpf){prev.connect(strip.hpf);prev=strip.hpf}
 for(const kind of activeInline){prev.connect(blocks[kind].head);prev=blocks[kind].tail}
 if(useChorus){ensureChorus(strip);prev.connect(strip.chorus.input);prev=strip.chorus.output;strip.chorusSeries=true}
 prev.connect(strip.fader);
 strip.fxOrderKey=key;
 if(strip.fxMeters)attachFxMeters(strip,track);
}
function hookChorus(){
 if(applyStrip.chorusHook)return;const core=applyStrip;
 applyStrip=function(e,s,track){core(e,s,track);rewireStripChain(e,s,track);if(s.chorus)applyChorus(e,s,track)};applyStrip.chorusHook=true;
 const syncCore=syncEngine;syncEngine=function(e){for(const [id,strip] of e.strips)if(!project.tracks.some(t=>t.id===id)){teardownChorus(strip);teardownFxMeters(strip)}return syncCore(e)};
}
async function chorusCheck(){
 const ctx=new OfflineAudioContext(2,24000,48000),track=makeTrack('Chorus');
 track.fx.chorusOn=true;track.fx.chorusRate=2;track.fx.chorusDepth=1;track.fx.chorusMix=1;
 const master=ctx.createGain();master.connect(ctx.destination);
 const strip=buildStrip({ctx,live:false,master,delayIn:ctx.createGain(),verbIn:ctx.createGain()},track);
 const buffer=ctx.createBuffer(1,24000,48000),data=buffer.getChannelData(0);
 for(let i=0;i<data.length;i++)data[i]=Math.sin(i*2*Math.PI*220/48000)*0.35;
 const source=ctx.createBufferSource();source.buffer=buffer;source.connect(strip.input);source.start();
 const out=await ctx.startRendering(),L=out.getChannelData(0),R=out.getChannelData(1);let diff=0,energy=0;
 for(let i=4000;i<20000;i+=4){diff+=Math.abs(L[i]-R[i]);energy+=Math.abs(L[i])}
 const ratio=diff/Math.max(1e-9,energy);if(!(energy>8&&ratio>0.05))throw Error('Chorus sin estéreo '+ratio.toFixed(3));
 return ratio;
}
function selectedInputChannel(track){return Number.isInteger(track?.inputChannel)?track.inputChannel:Number(desktopAudio.mono)||0}
function inputChoices(track){const count=Math.min(32,Math.max(2,A?.inputChannelCount||0,selectedInputChannel(track)+1));return Array.from({length:count},(_,channel)=>`<option value="${channel}" ${channel===selectedInputChannel(track)?'selected':''}>Entrada ${channel+1}</option>`).join('')}
function setTrackInput(track,channel){if(T.recording||T.pendingRec){status('Termina la toma antes de cambiar su entrada',true);renderTracks();return}track.inputChannel=channel;if(A?.input && channel>=A.inputChannelCount){status(`Entrada ${channel+1} no disponible en la interfaz activa; revisa Audio…`,true)}if(A)routeInput();commit('Entrada mono de pista');renderRack()}
function pedalChange(key,value){const track=selectedTrack();if(!track)return;Object.assign(track.fx,{...pedalDefaults,...track.fx});track.fx[key]=value;if(A)syncEngine(A);renderPedals();scheduleSave()}
function pedalSwitch(key){const track=selectedTrack();if(!track)return;track.fx[key]=!track.fx[key];if(A)syncEngine(A);commit('Pedal '+key);renderRack()}
function sendSwitch(key){const track=selectedTrack();if(!track)return;track.fx[key]=track.fx[key]>0?0:0.22;if(A)syncEngine(A);commit('Pedal '+key);renderRack()}
// Pedalera: pedales dibujados como equipos reales sobre piso de madera, unidos por cables; perillas giratorias.
function pedalKnob(label,key,min,max,step,value,format,scope='track'){const t=(value-min)/(max-min);return `<div class="fx-knob"><div class="fx-dial" role="slider" tabindex="0" aria-label="${label}" aria-valuemin="${min}" aria-valuemax="${max}" aria-valuenow="${value}" aria-valuetext="${format(value)}" data-pedal-param="${key}" data-scope="${scope}" data-min="${min}" data-max="${max}" data-step="${step}" data-value="${value}" style="--t:${t.toFixed(4)}"><i></i></div><span>${label}</span><output>${format(value)}</output></div>`}
// Visualizaciones en vivo de cada módulo FX (SVG 160×64).
function fxViz(kind,fx,sp){
 const X=i=>8+i*24,clampY=y=>Math.max(4,Math.min(60,y));
 if(kind==='eq'){const ys=EQ_FREQS.map((f,i)=>clampY(32-(fx.eqEnabled?.[i]===false?0:fx.eq[i])/18*26));let d='';for(let x=8;x<=152;x+=2){const q=(x-8)/24,k=Math.min(5,Math.floor(q)),m=(1-Math.cos(Math.PI*(q-k)))/2,y=ys[k]+(ys[k+1]-ys[k])*m;d+=`${d?'L':'M'}${x} ${y.toFixed(1)}`}
  return `<path class="grid" d="M8 32H152M8 8H152M8 56H152"/><path class="area" d="${d}L152 64L8 64Z"/><path class="line" d="${d}"/>${ys.map((y,i)=>`<circle cx="${X(i)}" cy="${y.toFixed(1)}" r="3"/>`).join('')}`}
 if(kind==='comp'){const T=fx.compOn?(fx.compThreshold??-18):0,R=fx.compOn?(fx.compRatio??3):1;let d='';for(let i=0;i<=72;i++){const inDb=-60+i*(60/72),outDb=inDb>T?T+(inDb-T)/R:inDb;d+=`${i?'L':'M'}${(8+i*2).toFixed(0)} ${clampY(58-(outDb+60)/60*52).toFixed(1)}`}
  return `<path class="grid" d="M8 32H152M80 6V58"/><path class="ref" d="M8 58L152 6"/><path class="area" d="${d}L152 58L8 58Z"/><path class="line" d="${d}"/>`}
 if(kind==='drive'){const k=1+(fx.drive||0)*9,g=Math.pow(10,(fx.driveLevel||0)/20);let d='';for(let i=0;i<=72;i++){const x=i/36-1,y=clampY(32-Math.max(-1,Math.min(1,Math.tanh(k*x)*g))*26);d+=`${i?'L':'M'}${(8+i*2).toFixed(0)} ${y.toFixed(1)}`}
  return `<path class="grid" d="M8 32H152M80 6V58"/><path class="ref" d="M8 58L152 6"/><path class="area" d="${d}L152 32L8 32Z"/><path class="line" d="${d}"/>`}
 if(kind==='delay'){const gap=Math.max(7,Math.min(60,(sp.delayTime||.3)/1.2*60)),fb=sp.feedback||0,mix=Math.min(1,fx.delaySend||0);let out='<path class="grid" d="M8 58H152"/>';for(let i=0;i<8;i++){const x=12+i*gap;if(x>152)break;const h=i?46*(.3+.7*mix)*Math.pow(fb,i-1)*(.55+.45*fb):48;out+=`<rect class="${i?'tap':'dry'}" x="${(x-2.5).toFixed(1)}" y="${(58-Math.max(2,h)).toFixed(1)}" width="5" height="${Math.max(2,h).toFixed(1)}" rx="2.5"/>`}return out}
 if(kind==='chorus'){const rate=fx.chorusRate??0.48,depth=fx.chorusDepth??0.72,cycles=1.15+rate*0.9;let a='',b='';for(let i=0;i<=72;i++){const x=8+i*2,p=i/72*Math.PI*2*cycles,y1=32-Math.sin(p)*(7+depth*18),y2=32-Math.sin(p+Math.PI*0.85)*(5+depth*14);a+=`${i?'L':'M'}${x.toFixed(0)} ${y1.toFixed(1)}`;b+=`${i?'L':'M'}${x.toFixed(0)} ${y2.toFixed(1)}`}return `<path class="grid" d="M8 32H152"/><path class="area" d="${a} L152 32 L8 32 Z"/><path class="line" d="${a}"/><path class="line" d="${b}" opacity=".55"/>`}
 const len=30+(sp.size||0)*120,mix=.3+.7*Math.min(1,fx.reverbSend||0);let out='';for(let i=0;i<=len;i+=3){const h=Math.max(2,52*Math.exp(-i/(len*.42))*(.45+.55*Math.abs(Math.sin(i*12.9898)))*mix);out+=`<rect class="${i?'tap':'dry'}" x="${(12+i).toFixed(0)}" y="${(32-h/2).toFixed(1)}" width="2" height="${h.toFixed(1)}" rx="1"/>`}return out
}
// Orden de los módulos en línea (EQ, compresor y saturación), re-cableable en vivo.
const FX_INLINE=['eq','comp','drive'];
function fxOrderOf(fx){const order=(Array.isArray(fx.fxOrder)?fx.fxOrder:[]).filter(k=>FX_INLINE.includes(k));FX_INLINE.forEach(k=>{if(!order.includes(k))order.push(k)});return order}
function fxBlocks(s){return{eq:{head:s.eq[0],tail:s.eqOut},comp:{head:s.comp,tail:s.comp},drive:{head:s.drivePre,tail:s.driveOut}}}
function teardownFxMeters(s){
 if(!s?.fxMeters)return;
 for(const an of Object.values(s.fxMeters)){try{an.disconnect()}catch{}}
 for(const n of [s.eqOut,s.comp,s.driveOut,s.chorus?.wet,s.delaySend,s.reverbSend]){if(!n)continue;for(const an of Object.values(s.fxMeters)){try{n.disconnect(an)}catch{}}}
 s.fxMeters=null;
}
function attachFxMeters(s,track){
 const m=s.fxMeters;if(!m)return;
 const fx=track?.fx||{};
 const useEq=!!fx.eqOn&&(Math.abs(fx.eqOutput||0)>0.01||(fx.eq||[]).some((g,i)=>(fx.eqEnabled?.[i]!==false)&&Math.abs(g)>0.01));
 const useDrive=!!(fx.driveOn&&roleOf(track)!=='voz');
 const map={eq:useEq?s.eqOut:null,comp:fx.compOn?s.comp:null,drive:useDrive?s.driveOut:null,chorus:fx.chorusOn?s.chorus?.wet:null,delay:(fx.delaySend||0)>0.001?s.delaySend:null,verb:(fx.reverbSend||0)>0.001?s.reverbSend:null};
 for(const [kind,an] of Object.entries(m)){
  for(const n of [s.eqOut,s.comp,s.driveOut,s.chorus?.wet,s.delaySend,s.reverbSend]){if(n)try{n.disconnect(an)}catch{}}
  if(map[kind])try{map[kind].connect(an)}catch{}
 }
}
function rewireFxChain(track){const strip=A?.strips?.get(track.id);if(!strip||!strip.eqOut)return;rewireStripChain(A,strip,track)}
function ensureFxMeters(strip,track){
 if(!strip||!strip.eqOut)return;
 if(A?.strips){for(const [id,other] of A.strips){if(other!==strip&&other.fxMeters)teardownFxMeters(other)}}
 if(!strip.fxMeters){
  const ctx=strip.eqOut.context,m={};
  for(const kind of ['eq','comp','drive','chorus','delay','verb']){m[kind]=ctx.createAnalyser();m[kind].fftSize=128;m[kind].smoothingTimeConstant=.5}
  strip.fxMeters=m;
 }
 attachFxMeters(strip,track);
}
let fxMeterTick=false,fxMeterBars=[],fxLastTick=0;
function refreshFxMeterBars(){
 const cards=$('pedalCards');
 fxMeterBars=cards?Array.from(cards.querySelectorAll('.fx-card')).map(card=>({kind:card.dataset.kind,bar:card.querySelector('.fx-meter i'),last:-1})).filter(x=>x.bar):[];
}
const fxMeterData=new Uint8Array(128);
function startFxMeters(){
 if(fxMeterTick)return;
 const board=$('desktopPedalboard');
 if(!board||board.hidden||!A||(!T.playing&&!T.recording&&!A.input))return;
 fxMeterTick=true;
 const tick=now=>{
  const b=$('desktopPedalboard');
  if(!b||b.hidden||!A||(!T.playing&&!T.recording&&!A.input)){
   fxMeterTick=false;
   for(const item of fxMeterBars){if(item.last!==0){item.last=0;item.bar.style.transform='scaleX(0)'}}
   if(A?.strips){for(const s of A.strips.values())if(s.fxMeters)teardownFxMeters(s)}
   return;
  }
  if(now-fxLastTick<42){requestAnimationFrame(tick);return}
  fxLastTick=now;
  const track=typeof selectedTrack==='function'?selectedTrack():null;
  const strip=track&&A?.strips?.get(track.id);
  if(strip&&!strip.fxMeters)ensureFxMeters(strip,track);
  const fx=track?.fx||{};
  for(const item of fxMeterBars){
   const active=item.kind==='eq'?!!fx.eqOn:item.kind==='comp'?!!fx.compOn:item.kind==='drive'?!!(fx.driveOn&&roleOf(track)!=='voz'):item.kind==='chorus'?!!fx.chorusOn:item.kind==='delay'?(fx.delaySend||0)>0.001:(fx.reverbSend||0)>0.001;
   const an=active?strip?.fxMeters?.[item.kind]:null;let level=0;
   if(an){an.getByteTimeDomainData(fxMeterData);for(let i=0;i<fxMeterData.length;i+=2){const v=Math.abs(fxMeterData[i]-128)/128;if(v>level)level=v}level=Math.min(1,level*1.6)}
   const rounded=Math.round(level*200)/200;
   if(item.last!==rounded){item.last=rounded;item.bar.style.transform=`scaleX(${rounded.toFixed(3)})`}
  }
  requestAnimationFrame(tick)};
 requestAnimationFrame(tick)}

function renderPedals(){
 const board=$('desktopPedalboard');if(!board)return;const track=selectedTrack();$('pedalTarget').textContent=track?track.name:'Sin pista';
 const selector=$('pedalTrack');selector.replaceChildren(...project.tracks.map((track,index)=>new Option(track.name,index)));selector.value=String(ui.selTrack);$('pedalInput').innerHTML=track?inputChoices(track):'';$('pedalInput').disabled=!!(T.recording||T.pendingRec);$('pedalInput').value=String(selectedInputChannel(track));
 if(!track){$('pedalCards').replaceChildren();return}const fx=track.fx,sp=project.space;Object.keys(pedalDefaults).forEach(key=>{if(fx[key]===undefined)fx[key]=pedalDefaults[key]});
 const pct=v=>`${Math.round(v*100)}%`;
 const db=v=>`${v>0?'+':''}${Number(v).toFixed(1)} dB`;
const FX_GLYPHS={eq:'<path d="M3 14C6 6 8 22 11 14S16 6 19 14" />',comp:'<path d="M3 6H11L19 16"/><path d="M3 6V20H19" opacity=".4"/>',drive:'<path d="M3 17C6 17 7 9 11 9C15 9 16 17 19 17" /><path d="M3 21H19"/>',chorus:'<path d="M2 9c1.6-3.2 3.2 3.2 4.8 0s3.2 3.2 4.8 0 3.2 3.2 4.8 0 3.2 3.2 4.6 0"/><path d="M2 16c1.6-3.2 3.2 3.2 4.8 0s3.2 3.2 4.8 0 3.2 3.2 4.8 0 3.2 3.2 4.6 0" opacity=".55"/>',delay:'<path d="M3 8V18M8 11V18M13 13.5V18M18 15.5V18"/>',verb:'<circle cx="7" cy="14" r="4"/><circle cx="15" cy="14" r="7" opacity=".45"/>'};
 const card=(kind,name,sub,on,action,viz,knobs,note='')=>`<article class="fx-card fx-${kind} ${on?'on':''}" data-kind="${kind}"><header><span class="fx-glyph" aria-hidden="true"><svg viewBox="0 0 22 24">${FX_GLYPHS[kind]||''}</svg></span><div class="fx-title"><strong>${name}</strong><small>${sub}</small></div><button class="fx-power" data-pedal-action="${action}" aria-label="${on?'Desactivar':'Activar'} ${name}" aria-pressed="${on}"><i></i></button></header>${viz}<div class="fx-meter" aria-hidden="true"><i></i></div><div class="fx-knobs">${knobs}</div>${note}</article>`;
 const vizBox=(kind,openEq)=>{const svg=`<svg class="fx-viz-svg" viewBox="0 0 160 64" preserveAspectRatio="none" aria-hidden="true">${fxViz(kind,fx,sp)}</svg>`;return openEq?`<button class="fx-viz" data-pedal-action="openEq" aria-label="Abrir ecualizador">${svg}<span class="fx-hint">Abrir EQ completo</span></button>`:`<div class="fx-viz">${svg}</div>`}
 const voice=roleOf(track)==='voz';
const link='<span class="fx-link" aria-hidden="true"></span>';
 const inline={
  eq:card('eq','Ecualizador','PARAMÉTRICO',fx.eqOn,'eqOn',vizBox('eq',true),pedalKnob('Graves','eq1',-12,12,.1,fx.eq[1],db)+pedalKnob('Medios','eq3',-12,12,.1,fx.eq[3],db)+pedalKnob('Agudos','eq5',-12,12,.1,fx.eq[5],db)),
  comp:card('comp','Compresor','DINÁMICA',fx.compOn,'compOn',vizBox('comp'),pedalKnob('Umbral','compThreshold',-50,0,1,fx.compThreshold,v=>`${Math.round(v)} dB`)+pedalKnob('Ratio','compRatio',1,12,.1,fx.compRatio,v=>`${Number(v).toFixed(1)}:1`)),
  drive:card('drive','Saturación','DRIVE',fx.driveOn&&!voice,'driveOn',vizBox('drive'),pedalKnob('Ganancia','drive',0,1,.01,fx.drive,pct)+pedalKnob('Tono','tone',0,1,.01,fx.tone,pct)+pedalKnob('Nivel','driveLevel',-12,12,.1,fx.driveLevel,db),voice?'<span class="fx-note">Desactivado en voces</span>':'')};
 const order=fxOrderOf(fx);
 const allCards=[
  ...order.map(kind=>inline[kind]),
  card('chorus','Chorus','MODULACIÓN',!!fx.chorusOn,'chorusOn',vizBox('chorus'),pedalKnob('Velocidad','chorusRate',0.16,3.2,.01,fx.chorusRate??0.48,v=>`${v.toFixed(2)} Hz`)+pedalKnob('Profundidad','chorusDepth',0,1,.01,fx.chorusDepth??0.72,pct)+pedalKnob('Mezcla','chorusMix',0,1,.01,fx.chorusMix??0.46,pct)),
  card('delay','Eco','DELAY · COMPARTIDO',fx.delaySend>0,'delaySend',vizBox('delay'),pedalKnob('Mezcla','delaySend',0,1,.01,fx.delaySend,pct)+pedalKnob('Tiempo','delayTime',.05,1.2,.005,sp.delayTime,v=>`${Math.round(v*1000)} ms`,'space')+pedalKnob('Repetir','feedback',0,.85,.01,sp.feedback,pct,'space')),
  card('verb','Sala','REVERB · COMPARTIDA',fx.reverbSend>0,'reverbSend',vizBox('verb'),pedalKnob('Mezcla','reverbSend',0,1,.01,fx.reverbSend,pct)+pedalKnob('Tamaño','size',0,1,.01,sp.size,v=>v<.34?'Pequeña':v<.67?'Mediana':'Grande','space'))
 ];
 $('pedalCards').innerHTML=allCards.join(link);
 refreshFxMeterBars();
 rewireFxChain(track);if(!board.hidden&&(T.playing||T.recording||A?.input)&&A?.strips?.get(track.id)){ensureFxMeters(A.strips.get(track.id),track);startFxMeters()}
 let dragKind=null;
 $('pedalCards').querySelectorAll('.fx-card').forEach(cardEl=>{if(!FX_INLINE.includes(cardEl.dataset.kind))return;cardEl.draggable=true;
  cardEl.ondragstart=ev=>{dragKind=cardEl.dataset.kind;cardEl.classList.add('dragging');ev.dataTransfer.effectAllowed='move';ev.dataTransfer.setData('text/plain',dragKind)};
  cardEl.ondragend=()=>{dragKind=null;$('pedalCards').querySelectorAll('.dragging,.drop-target').forEach(x=>x.classList.remove('dragging','drop-target'))};
  cardEl.ondragover=ev=>{if(!dragKind||dragKind===cardEl.dataset.kind)return;ev.preventDefault();cardEl.classList.add('drop-target')};
  cardEl.ondragleave=()=>cardEl.classList.remove('drop-target');
  cardEl.ondrop=ev=>{ev.preventDefault();const next=fxOrderOf(fx),from=next.indexOf(dragKind),to=next.indexOf(cardEl.dataset.kind);if(from<0||to<0||from===to)return;next.splice(to,0,next.splice(from,1)[0]);fx.fxOrder=next;commit('Orden de efectos');renderPedals()}});
 $('pedalCards').querySelectorAll('[data-pedal-action]').forEach(button=>button.onclick=()=>{const action=button.dataset.pedalAction;if(action==='openEq'||action==='openSpace'){openGear('tab-studio-fx',true);selectChannelPage(action==='openSpace'?'space':'eq');return}if(action==='driveOn'&&voice){status('El drive está desactivado para pistas identificadas como voz');return}if(action.endsWith('Send'))sendSwitch(action);else pedalSwitch(action)});
 // Perillas: arrastre vertical (Mayús = fino), rueda, flechas; doble clic restablece.
 $('pedalCards').querySelectorAll('.fx-dial').forEach(dial=>{
  const key=dial.dataset.pedalParam,space=dial.dataset.scope==='space',min=+dial.dataset.min,max=+dial.dataset.max,step=+dial.dataset.step,out=dial.parentElement.querySelector('output');
  const eqIdx=/^eq\d$/.test(key)?+key[2]:-1;
  const format=v=>eqIdx>=0?`${v>0?'+':''}${v.toFixed(1)} dB`:key==='compThreshold'?`${Math.round(v)} dB`:key==='compRatio'?`${v.toFixed(1)}:1`:key==='driveLevel'?`${v>0?'+':''}${v.toFixed(1)} dB`:key==='delayTime'?`${Math.round(v*1000)} ms`:key==='chorusRate'?`${v.toFixed(2)} Hz`:key==='size'?(v<.34?'Pequeña':v<.67?'Mediana':'Grande'):`${Math.round(v*100)}%`;
  let v=+dial.dataset.value;
  const set=next=>{next=Math.round(clamp(next,min,max)/step)*step;v=+next.toFixed(4);dial.style.setProperty('--t',((v-min)/(max-min)).toFixed(4));out.textContent=format(v);dial.setAttribute('aria-valuenow',String(v));dial.setAttribute('aria-valuetext',format(v));if(space)project.space[key]=v;else if(eqIdx>=0)track.fx.eq[eqIdx]=v;else track.fx[key]=v;const card=dial.closest('.fx-card'),svg=card?.querySelector('.fx-viz-svg');if(svg)svg.innerHTML=fxViz(card.dataset.kind,track.fx,project.space);if(A){if(space)applySpace(A);else syncEngine(A)}scheduleSave()};
  const done=()=>{commit('Parámetro de pedal');renderRack()};
  const fallback=eqIdx>=0?0:{drive:pedalDefaults.drive??.3,tone:pedalDefaults.tone??.6,driveLevel:0,compThreshold:-18,compRatio:3,chorusRate:0.48,chorusDepth:0.72,chorusMix:0.46,delaySend:0,reverbSend:0,delayTime:.375,feedback:.3,size:.5}[key];
  dial.onpointerdown=event=>{if(event.button!==0)return;event.preventDefault();dial.setPointerCapture(event.pointerId);dial.classList.add('active');const y0=event.clientY,v0=v;dial.onpointermove=e=>set(v0+(y0-e.clientY)/(e.shiftKey?600:150)*(max-min));dial.onpointerup=dial.onpointercancel=()=>{dial.onpointermove=null;dial.classList.remove('active');done()}};
  dial.onwheel=event=>{event.preventDefault();set(v-Math.sign(event.deltaY)*(max-min)/50);clearTimeout(dial.wheelTimer);dial.wheelTimer=setTimeout(done,400)};
  dial.onkeydown=event=>{const d={ArrowUp:1,ArrowRight:1,ArrowDown:-1,ArrowLeft:-1,PageUp:10,PageDown:-10}[event.key];if(!d)return;event.preventDefault();event.stopPropagation();set(v+d*(max-min)/100);done()};
  dial.ondblclick=()=>{set(fallback);done()};
 });
}
function togglePedalboard(){const hidden=$('desktopPedalboard').hidden;$('desktopPedalboard').hidden=!hidden;localStorage.setItem('capzule.pedalsHidden',String(!hidden));renderPedals()}
function setupDesktopFeatures(){hookChorus();
 $('pedalTrack').onchange=()=>{ui.selTrack=Number($('pedalTrack').value);refreshAll()};$('pedalInput').onchange=()=>{const track=selectedTrack();if(track)setTrackInput(track,Number($('pedalInput').value))};$('pedalHide').onclick=togglePedalboard;$('desktopPedalboard').hidden=localStorage.getItem('capzule.pedalsHidden')==='true';
 $('desktopAudioRefresh').onclick=async()=>{if(T.recording||T.pendingRec){status('Termina la toma antes de actualizar dispositivos',true);return}const wasActive=!!A?.input;await ensureInput();$('desktopAudioDialog').close();await openDesktopAudio();if(!wasActive&&A?.input)stopInput();renderTracks()};
 startFxMeters();renderPedals();
}

function desktopRouteInput(){
 if(!A?.input||!A.inputSplit)return;
 const armed=project.tracks.filter(t=>t.arm);
 const track=project.tracks.find(t=>t.id===(T.rec?.trackId||T.pendingRec?.trackId))||armed[0]||selectedTrack();const channel=selectedInputChannel(track);
 if(A.recordInputChannel!==channel){if(A.recordInputChannel!==undefined)try{A.inputSplit.disconnect(A.input,A.recordInputChannel,0)}catch{}if(channel<A.inputChannelCount)A.inputSplit.connect(A.input,channel);A.recordInputChannel=channel}
 if(!A.captureConnected){A.input.connect(A.inputMeter);if(A.recNode)A.input.connect(A.recNode);A.captureConnected=true}
 A.monitorRoutes ||=new Map();
 const desired=new Map(project.tracks.filter(t=>t.monitor&&selectedInputChannel(t)<A.inputChannelCount&&A.strips.has(t.id)).map(t=>[t.id,{channel:selectedInputChannel(t),input:A.strips.get(t.id).input}]));
 for(const [id,route] of A.monitorRoutes){const next=desired.get(id);if(!next||next.channel!==route.channel||next.input!==route.input){try{A.inputSplit.disconnect(route.input,route.channel,0)}catch{}A.monitorRoutes.delete(id)}}
 for(const [id,route] of desired){if(!A.monitorRoutes.has(id)){A.inputSplit.connect(route.input,route.channel);A.monitorRoutes.set(id,route)}}
}
async function desktopRoutingCheck(){
 const previousA=A,previousProject=project;
 try{
  const ctx=new OfflineAudioContext(2,512,48000),split=ctx.createChannelSplitter(2),merge=ctx.createChannelMerger(2);
  const a=ctx.createGain(),b=ctx.createGain();a.connect(merge,0,0);b.connect(merge,0,1);merge.connect(ctx.destination);
  const t1={...makeTrack('Prueba entrada 1'),id:'route-a',monitor:true,inputChannel:0},t2={...makeTrack('Prueba entrada 2'),id:'route-b',monitor:true,inputChannel:1};
  project={...project,tracks:[t1,t2]};A={ctx,input:ctx.createGain(),inputSplit:split,inputChannelCount:2,inputMeter:ctx.createAnalyser(),recNode:ctx.createGain(),strips:new Map([[t1.id,{input:a}],[t2.id,{input:b}]])};
  let connections=0;const connect=split.connect.bind(split);split.connect=(...args)=>{connections++;return connect(...args)};
  desktopRouteInput();const first=connections;desktopRouteInput();if(connections!==first)throw Error('El routing se reconectó sin cambios');
  const buffer=ctx.createBuffer(2,512,48000);buffer.getChannelData(0).fill(.1);buffer.getChannelData(1).fill(.3);const source=ctx.createBufferSource();source.buffer=buffer;source.connect(split);source.start();const out=await ctx.startRendering();
  if(Math.abs(out.getChannelData(0)[256]-.1)>.0001||Math.abs(out.getChannelData(1)[256]-.3)>.0001)throw Error('Los canales mono no se separaron correctamente');return true;
 }finally{A=previousA;project=previousProject}
}
