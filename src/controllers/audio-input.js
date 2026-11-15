// Entrada compartida para grabar y escuchar; E siempre reanuda el motor.
// Optimizado para Capsule Mastering: bajo consumo de RAM/CPU al grabar 2 o más pistas simultáneas.
let desktopInputOpening=null;

function getChannelMeter(e,ch){
 if(!e?.inputSplit||ch<0||ch>=(e.inputChannelCount||0))return null;
 e.channelMeters ||= new Map();
 let an=e.channelMeters.get(ch);
 if(!an&&typeof e.ctx?.createAnalyser==='function'){
  an=e.ctx.createAnalyser();
  an.fftSize=512;
  try{e.inputSplit.connect(an,ch)}catch{}
  e.channelMeters.set(ch,an);
 }
 return an||null;
}

async function ensureInput(target){
 const e=ensureLive();
 try{
  if(e.ctx.state!=='running')await e.ctx.resume();
  const maxWanted=Math.max(
   2,
   target?selectedInputChannel(target)+1:0,
   ...(project?.tracks||[]).map(t=>selectedInputChannel(t)+1)
  );
  if(e.input && maxWanted>(e.inputChannelCount||0) && (e.requestedChannelIdeal||8)<maxWanted && !T?.recording){
   try{stopInput()}catch{}
  }
  if(!e.input){
   if(!desktopInputOpening)desktopInputOpening=openDesktopInput(e,maxWanted).finally(()=>{desktopInputOpening=null});
   await desktopInputOpening;
  }
  const track=target||project.tracks.find(t=>t.arm)||selectedTrack();
  const channel=selectedInputChannel(track);
  if(channel<0||channel>=e.inputChannelCount)throw Error(`Entrada ${channel+1} no disponible. Elige una entrada válida en la pista o revisa Audio…`);
  getChannelMeter(e,channel);
  if(!target){
   for(const armed of project.tracks.filter(t=>t.arm)){
    const ch=selectedInputChannel(armed);
    if(ch<0||ch>=e.inputChannelCount)throw Error(`Entrada ${ch+1} de la pista "${armed.name}" no está disponible. Elige una entrada entre 1 y ${e.inputChannelCount} o revisa Audio…`);
    getChannelMeter(e,ch);
   }
  }
  routeInput();
  if(typeof wakeAudioMeters==='function')wakeAudioMeters();
  return true;
 }catch(error){
  status(error?.name==='NotAllowedError'?'Permite el micrófono para Capzule en Ajustes del Sistema → Privacidad':`No se pudo activar la entrada: ${error.message}`,true);
  return false;
 }
}

async function openDesktopInput(e,minChannels=2){
 let stream;
 const idealChannels=Math.min(32,Math.max(8,minChannels));
 const btRe=/(airpods|bluetooth|hands-free|beats|wh-|wf-|bose|jbl|anker|soundcore|earbuds|headset)/i;
 const localRe=/(built-in|macbook|imac|mac mini|mac studio|mac pro|interno|integrado|usb|scarlett|behringer|steinberg|focusrite|apollo|audient|volt|motu|shure|rode|yeti|presonus|m-audio|ssl|rme)/i;
 const pickNonBtInput=async()=>{
  if(typeof navigator.mediaDevices?.enumerateDevices!=='function')return '';
  try{
   const devices=await navigator.mediaDevices.enumerateDevices();
   const inputs=devices.filter(d=>d.kind==='audioinput'&&d.deviceId);
   const alt=inputs.find(d=>d.deviceId!=='default'&&d.label&&!btRe.test(d.label)&&localRe.test(d.label))||inputs.find(d=>d.deviceId!=='default'&&d.label&&!btRe.test(d.label));
   return alt?.deviceId||'';
  }catch{return ''}
 };
 try{
  let chosenId=desktopAudio.input||'';
  let btAvoided=false;
  if(!chosenId&&typeof navigator.mediaDevices?.enumerateDevices==='function'){
   try{
    const devices=await navigator.mediaDevices.enumerateDevices();
    const inputs=devices.filter(d=>d.kind==='audioinput'&&d.deviceId);
    const def=inputs.find(d=>d.deviceId==='default')||inputs[0];
    if(def?.label&&btRe.test(def.label)){
     const altId=await pickNonBtInput();
     if(altId){chosenId=altId;btAvoided=true}
    }
   }catch{}
  }
  const baseAudio={echoCancellation:false,noiseSuppression:false,autoGainControl:false,latency:{ideal:0},sampleRate:{ideal:e.ctx?.sampleRate||48000},channelCount:{ideal:idealChannels}};
  try{
   stream=await navigator.mediaDevices.getUserMedia({audio:{...baseAudio,...(chosenId?{deviceId:{exact:chosenId}}:{})}});
  }catch(firstErr){
   if(!btAvoided)throw firstErr;
   btAvoided=false;
   stream=await navigator.mediaDevices.getUserMedia({audio:baseAudio});
  }
  if(!desktopAudio.input&&!btAvoided&&btRe.test(stream.getAudioTracks()[0]?.label||'')){
   const altId=await pickNonBtInput();
   if(altId){
    try{
     const altStream=await navigator.mediaDevices.getUserMedia({audio:{...baseAudio,deviceId:{exact:altId}}});
     stream.getTracks().forEach(t=>t.stop());
     stream=altStream;btAvoided=true;
    }catch{}
   }
  }
  const raw=e.ctx.createMediaStreamSource(stream),settings=stream.getAudioTracks()[0]?.getSettings?.()||{};
  const count=Math.max(1,Math.min(32,settings.channelCount||raw.channelCount||1));
  if(!e.recorderReady){await e.ctx.audioWorklet.addModule('recorder-worklet.js');e.recorderReady=true}
  e.stream=stream;e.rawInput=raw;e.inputChannelCount=count;e.requestedChannelIdeal=idealChannels;
  e.inputSplit=e.ctx.createChannelSplitter(count);e.input=e.ctx.createGain();raw.connect(e.inputSplit);
  e.inputLatency=settings.latency||0;e.inputMeter=e.ctx.createAnalyser();e.inputMeter.fftSize=512;
  e.channelMeters=new Map();
  // Precrea solo las 2 primeras entradas estéreo/mono habituales; el resto se crea bajo demanda.
  for(let ch=0;ch<Math.min(count,2);ch++)getChannelMeter(e,ch);
  e.recNode=new AudioWorkletNode(e.ctx,'capzule-recorder',{numberOfInputs:1,numberOfOutputs:1,channelCount:1,channelCountMode:'explicit'});
  e.inputSilence=e.ctx.createGain();e.inputSilence.gain.value=0;e.recNode.connect(e.inputSilence);e.inputSilence.connect(e.ctx.destination);
  e.recNode.port.onmessage=event=>{if(event.data.cmd==='done')onTakeDone('__primary',event.data)};
  e.recordInputChannel=undefined;e.captureConnected=false;e.monitorRoutes=new Map();e.extraRecorders=new Map();
  $('btnLiveMic').classList.add('active');
  const activeLabel=stream.getAudioTracks()[0]?.label||'interfaz';
  status(btAvoided?`Entrada activa: ${activeLabel} (micrófono Bluetooth evitado para mantener audio estéreo 48 kHz).`:`Entrada activa: ${activeLabel}. E controla la escucha de cada pista.`);
 }catch(error){
  stream?.getTracks().forEach(t=>t.stop());
  for(const key of ['rawInput','inputSplit','input','recNode','inputSilence']){try{e[key]?.disconnect()}catch{}e[key]=null}
  if(e.extraRecorders){for(const [,rec] of e.extraRecorders){try{rec.node.disconnect()}catch{}}e.extraRecorders.clear()}
  if(e.channelMeters){for(const m of e.channelMeters.values()){try{m.disconnect()}catch{}}e.channelMeters.clear()}
  e.stream=null;throw error;
 }
}

function setupRecorders(targets,t0){
 const e=A;if(!e)return[];
 e.extraRecorders ||= new Map();
 const validIds=new Set((project?.tracks||[]).map(t=>t.id));
 const activeExtraIds=new Set(targets.slice(1).map(t=>t.id));
 for(const [tid,rec] of e.extraRecorders){
  if(!validIds.has(tid)||!activeExtraIds.has(tid)){
   try{rec.node.port.postMessage({cmd:'reset'})}catch{}
   try{rec.node.disconnect()}catch{}
   try{e.inputSplit.disconnect(rec.node,rec.channel,0)}catch{}
   e.extraRecorders.delete(tid);
  }
 }
 const active=[];
 targets.forEach((track,idx)=>{
  const channel=Math.min(selectedInputChannel(track),(e.inputChannelCount||1)-1);
  getChannelMeter(e,channel);
  if(idx===0){
   if(e.recNode){
    if(e.recordInputChannel!==channel){
     if(e.recordInputChannel!==undefined)try{e.inputSplit.disconnect(e.input,e.recordInputChannel,0)}catch{}
     if(channel<e.inputChannelCount)e.inputSplit.connect(e.input,channel);
     e.recordInputChannel=channel;
    }
    e.recNode.port.onmessage=event=>{if(event.data.cmd==='done')onTakeDone(track.id,event.data)};
    try{e.recNode.port.postMessage({cmd:'start',at:t0})}catch{}
    active.push(e.recNode);
   }
  }else{
   try{
    let entry=e.extraRecorders.get(track.id);
    if(!entry){
     const extraNode=new AudioWorkletNode(e.ctx,'capzule-recorder',{numberOfInputs:1,numberOfOutputs:1,channelCount:1,channelCountMode:'explicit'});
     if(channel<e.inputChannelCount)e.inputSplit.connect(extraNode,channel,0);
     extraNode.connect(e.inputSilence||e.ctx.destination);
     entry={node:extraNode,channel};
     e.extraRecorders.set(track.id,entry);
    }else if(entry.channel!==channel){
     try{e.inputSplit.disconnect(entry.node,entry.channel,0)}catch{}
     if(channel<e.inputChannelCount)e.inputSplit.connect(entry.node,channel,0);
     entry.channel=channel;
    }
    entry.node.port.onmessage=event=>{if(event.data.cmd==='done')onTakeDone(track.id,event.data)};
    entry.node.port.postMessage({cmd:'start',at:t0});
    active.push(entry.node);
   }catch(err){
    console.error('No se pudo iniciar grabador extra para '+track.name,err);
   }
  }
 });
 return active;
}

function stopRecorders(stopMsg){
 const e=A;if(!e)return;
 try{e.recNode?.port?.postMessage(stopMsg)}catch{}
 if(e.extraRecorders){
  for(const [,rec] of e.extraRecorders){
   try{rec.node.port.postMessage(stopMsg)}catch{}
  }
 }
}

function teardownDesktopInput(e=A){
 if(!e)return;
 if(e.extraRecorders){
  for(const [,rec] of e.extraRecorders){
   try{rec.node.port.postMessage({cmd:'reset'})}catch{}
   try{rec.node.disconnect()}catch{}
  }
  e.extraRecorders.clear();
 }
 if(e.channelMeters){
  for(const m of e.channelMeters.values()){try{m.disconnect()}catch{}}
  e.channelMeters.clear();
 }
 if(e.monitorRoutes){
  for(const [,r] of e.monitorRoutes){try{e.inputSplit?.disconnect(r.input,r.channel,0)}catch{}}
  e.monitorRoutes.clear();
 }
 e.recordInputChannel=undefined;
 e.captureConnected=false;
}

async function desktopToggleMonitor(track=selectedTrack()){
 if(!track){status('Crea o selecciona una pista para escuchar la guitarra.',true);return}
 track.monitor=!track.monitor;
 if(track.monitor&&!await ensureInput(track))track.monitor=false;
 if(A)syncEngine(A);
 commit('Escuchar entrada');renderTracks();renderRack();syncTransportUi();
 $('btnLiveMic').classList.toggle('active',track.monitor);
 if(track.monitor)status(`Escuchando ${track.name} · Entrada ${selectedInputChannel(track)+1}. Ajusta M/S y el volumen si no suena.`);
}
