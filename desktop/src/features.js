/* Desktop features: an actual per-track pedalboard and explicit mono input routing. */
const pedalDefaults={compOn:false,compThreshold:-18,compRatio:3};
function selectedInputChannel(track){return Number.isInteger(track?.inputChannel)?track.inputChannel:Number(desktopAudio.mono)||0}
function inputChoices(track){const count=Math.min(32,Math.max(2,A?.inputChannelCount||0,selectedInputChannel(track)+1));return Array.from({length:count},(_,channel)=>`<option value="${channel}" ${channel===selectedInputChannel(track)?'selected':''}>Entrada ${channel+1}</option>`).join('')}
function setTrackInput(track,channel){if(T.recording||T.pendingRec){status('Termina la toma antes de cambiar su entrada',true);renderTracks();return}track.inputChannel=channel;if(A?.input && channel>=A.inputChannelCount){status(`Entrada ${channel+1} no disponible en la interfaz activa; revisa Audio…`,true)}if(A)routeInput();commit('Entrada mono de pista');renderRack()}
function pedalChange(key,value){const track=selectedTrack();if(!track)return;Object.assign(track.fx,{...pedalDefaults,...track.fx});track.fx[key]=value;if(A)syncEngine(A);renderPedals();scheduleSave()}
function pedalSwitch(key){const track=selectedTrack();if(!track)return;track.fx[key]=!track.fx[key];if(A)syncEngine(A);commit('Pedal '+key);renderRack()}
function sendSwitch(key){const track=selectedTrack();if(!track)return;track.fx[key]=track.fx[key]>0?0:0.22;if(A)syncEngine(A);commit('Pedal '+key);renderRack()}
// Pedalera: pedales dibujados como equipos reales sobre piso de madera, unidos por cables; perillas giratorias.
function pedalKnob(label,key,min,max,step,value,format,scope='track'){const t=(value-min)/(max-min);return `<div class="stomp-knob"><div class="stomp-knob-dial" role="slider" tabindex="0" aria-label="${label}" aria-valuemin="${min}" aria-valuemax="${max}" aria-valuenow="${value}" aria-valuetext="${format(value)}" data-pedal-param="${key}" data-scope="${scope}" data-min="${min}" data-max="${max}" data-step="${step}" data-value="${value}" style="--t:${t.toFixed(4)}"><i></i></div><span>${label}</span><output>${format(value)}</output></div>`}
function renderPedals(){
 const board=$('desktopPedalboard');if(!board)return;const track=selectedTrack();$('pedalTarget').textContent=track?track.name:'Sin pista';
 const selector=$('pedalTrack');selector.replaceChildren(...project.tracks.map((track,index)=>new Option(track.name,index)));selector.value=String(ui.selTrack);$('pedalInput').innerHTML=track?inputChoices(track):'';$('pedalInput').disabled=!!(T.recording||T.pendingRec);$('pedalInput').value=String(selectedInputChannel(track));
 if(!track){$('pedalCards').replaceChildren();return}const fx=track.fx,sp=project.space;Object.keys(pedalDefaults).forEach(key=>{if(fx[key]===undefined)fx[key]=pedalDefaults[key]});
 const pct=v=>`${Math.round(v*100)}%`,db=v=>`${v>0?'+':''}${Number(v).toFixed(1)} dB`;
 const eqBars=EQ_FREQS.map((f,i)=>{const g=fx.eqEnabled?.[i]===false?0:fx.eq[i];return `<i style="--g:${(0.5-g/36).toFixed(3)}" title="${channelBandNames[i]} ${db(g)}"></i>`}).join('');
 const pedal=(name,brand,kind,on,action,body,foot='')=>`<article class="effect-pedal stomp stomp-${kind} ${on?'pedal-on':''}"><span class="stomp-jack in"></span><span class="stomp-jack out"></span><span class="stomp-screw a"></span><span class="stomp-screw b"></span><span class="stomp-screw c"></span><span class="stomp-screw d"></span><span class="pedal-led" aria-label="${on?'Activado':'Bypass'}"></span><div class="stomp-face">${body}</div><div class="stomp-name"><strong>${name}</strong><small>${brand}</small></div><button class="pedal-stomp" data-pedal-action="${action}" aria-label="${on?'Desactivar':'Activar'} ${name}" aria-pressed="${on}"></button>${foot}</article>`;
 const voice=roleOf(track)==='voz';
 const cable='<span class="stomp-cable" aria-hidden="true"></span>';
 $('pedalCards').innerHTML=['<span class="stomp-jack-board">GUITARRA</span>',cable,
  pedal('Prisma EQ','EQ PARAMÉTRICO · 7','eq',fx.eqOn,'eqOn',`<button class="stomp-eq" data-pedal-action="openEq" aria-label="Abrir ecualizador">${eqBars}</button><span class="stomp-eq-label">Clic para editar</span>`),cable,
  pedal('Drive','OVERDRIVE','drive',fx.driveOn&&!voice,'driveOn',pedalKnob('Drive','drive',0,1,.01,fx.drive,pct)+pedalKnob('Tono','tone',0,1,.01,fx.tone,pct)+pedalKnob('Nivel','driveLevel',-12,12,.1,fx.driveLevel,db),voice?'<span class="stomp-note">Desactivado en voces</span>':''),cable,
  pedal('Compresor','DINÁMICA','comp',fx.compOn,'compOn',pedalKnob('Umbral','compThreshold',-50,0,1,fx.compThreshold,v=>`${Math.round(v)} dB`)+pedalKnob('Ratio','compRatio',1,12,.1,fx.compRatio,v=>`${Number(v).toFixed(1)}:1`)),cable,
  pedal('Eco','DELAY · COMPARTIDO','delay',fx.delaySend>0,'delaySend',pedalKnob('Mezcla','delaySend',0,1,.01,fx.delaySend,pct)+pedalKnob('Tiempo','delayTime',.05,1.2,.005,sp.delayTime,v=>`${Math.round(v*1000)} ms`,'space')+pedalKnob('Repetir','feedback',0,.85,.01,sp.feedback,pct,'space')),cable,
  pedal('Sala','REVERB · COMPARTIDA','verb',fx.reverbSend>0,'reverbSend',pedalKnob('Mezcla','reverbSend',0,1,.01,fx.reverbSend,pct)+pedalKnob('Tamaño','size',0,1,.01,sp.size,v=>v<.34?'Pequeña':v<.67?'Mediana':'Grande','space')),cable,
  '<span class="stomp-jack-board">AMPLI</span>'].join('');
 $('pedalCards').querySelectorAll('[data-pedal-action]').forEach(button=>button.onclick=()=>{const action=button.dataset.pedalAction;if(action==='openEq'||action==='openSpace'){openGear('tab-studio-fx',true);selectChannelPage(action==='openSpace'?'space':'eq');return}if(action==='driveOn'&&voice){status('El drive está desactivado para pistas identificadas como voz');return}if(action.endsWith('Send'))sendSwitch(action);else pedalSwitch(action)});
 // Perillas: arrastre vertical (Mayús = fino), rueda, flechas; doble clic restablece.
 $('pedalCards').querySelectorAll('.stomp-knob-dial').forEach(dial=>{
  const key=dial.dataset.pedalParam,space=dial.dataset.scope==='space',min=+dial.dataset.min,max=+dial.dataset.max,step=+dial.dataset.step,out=dial.parentElement.querySelector('output');
  const format=v=>key==='compThreshold'?`${Math.round(v)} dB`:key==='compRatio'?`${v.toFixed(1)}:1`:key==='driveLevel'?`${v>0?'+':''}${v.toFixed(1)} dB`:key==='delayTime'?`${Math.round(v*1000)} ms`:key==='size'?(v<.34?'Pequeña':v<.67?'Mediana':'Grande'):`${Math.round(v*100)}%`;
  let v=+dial.dataset.value;
  const set=next=>{next=Math.round(clamp(next,min,max)/step)*step;v=+next.toFixed(4);dial.style.setProperty('--t',((v-min)/(max-min)).toFixed(4));out.textContent=format(v);dial.setAttribute('aria-valuenow',String(v));dial.setAttribute('aria-valuetext',format(v));if(space)project.space[key]=v;else track.fx[key]=v;if(A){if(space)applySpace(A);else syncEngine(A)}scheduleSave()};
  const done=()=>{commit('Parámetro de pedal');renderRack()};
  const fallback={drive:pedalDefaults.drive??.3,tone:pedalDefaults.tone??.6,driveLevel:0,compThreshold:-18,compRatio:3,delaySend:0,reverbSend:0,delayTime:.375,feedback:.3,size:.5}[key];
  dial.onpointerdown=event=>{if(event.button!==0)return;event.preventDefault();dial.setPointerCapture(event.pointerId);dial.classList.add('active');const y0=event.clientY,v0=v;dial.onpointermove=e=>set(v0+(y0-e.clientY)/(e.shiftKey?600:150)*(max-min));dial.onpointerup=dial.onpointercancel=()=>{dial.onpointermove=null;dial.classList.remove('active');done()}};
  dial.onwheel=event=>{event.preventDefault();set(v-Math.sign(event.deltaY)*(max-min)/50);clearTimeout(dial.wheelTimer);dial.wheelTimer=setTimeout(done,400)};
  dial.onkeydown=event=>{const d={ArrowUp:1,ArrowRight:1,ArrowDown:-1,ArrowLeft:-1,PageUp:10,PageDown:-10}[event.key];if(!d)return;event.preventDefault();event.stopPropagation();set(v+d*(max-min)/100);done()};
  dial.ondblclick=()=>{set(fallback);done()};
 });
}
function togglePedalboard(){const hidden=$('desktopPedalboard').hidden;$('desktopPedalboard').hidden=!hidden;localStorage.setItem('capzule.pedalsHidden',String(!hidden));renderPedals()}
function setupDesktopFeatures(){
 $('pedalTrack').onchange=()=>{ui.selTrack=Number($('pedalTrack').value);refreshAll()};$('pedalInput').onchange=()=>{const track=selectedTrack();if(track)setTrackInput(track,Number($('pedalInput').value))};$('pedalHide').onclick=togglePedalboard;$('desktopPedalboard').hidden=localStorage.getItem('capzule.pedalsHidden')==='true';
 $('desktopAudioRefresh').onclick=async()=>{if(T.recording||T.pendingRec){status('Termina la toma antes de actualizar dispositivos',true);return}await ensureInput();$('desktopAudioDialog').close();await openDesktopAudio();renderTracks()};
 renderPedals();
}

function desktopRouteInput(){
 if(!A?.input||!A.inputSplit)return;
 const track=project.tracks.find(t=>t.id===(T.rec?.trackId||T.pendingRec?.trackId))||project.tracks.find(t=>t.arm)||selectedTrack();const channel=selectedInputChannel(track);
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
