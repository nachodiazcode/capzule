// Entrada compartida para grabar y escuchar; E siempre reanuda el motor.
let desktopInputOpening=null;
async function ensureInput(target){
 const e=ensureLive();
 try{
  if(e.ctx.state!=='running')await e.ctx.resume();
  if(!e.input){
   if(!desktopInputOpening)desktopInputOpening=openDesktopInput(e).finally(()=>{desktopInputOpening=null});
   await desktopInputOpening;
  }
  const track=target||project.tracks.find(t=>t.arm)||selectedTrack();
  const channel=selectedInputChannel(track);
  if(channel<0||channel>=e.inputChannelCount)throw Error(`Entrada ${channel+1} no disponible. Elige una entrada válida en la pista o revisa Audio…`);
  routeInput();
  return true;
 }catch(error){
  status(error?.name==='NotAllowedError'?'Permite el micrófono para Capzule en Ajustes del Sistema → Privacidad':`No se pudo activar la entrada: ${error.message}`,true);
  return false;
 }
}
async function openDesktopInput(e){
 let stream;
 try{
  stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false,channelCount:{ideal:2},...(desktopAudio.input?{deviceId:{exact:desktopAudio.input}}:{})}});
  const raw=e.ctx.createMediaStreamSource(stream),settings=stream.getAudioTracks()[0]?.getSettings?.()||{};
  const count=Math.max(1,Math.min(32,settings.channelCount||raw.channelCount||1));
  if(!e.recorderReady){await e.ctx.audioWorklet.addModule('recorder-worklet.js');e.recorderReady=true}
  e.stream=stream;e.rawInput=raw;e.inputChannelCount=count;
  e.inputSplit=e.ctx.createChannelSplitter(count);e.input=e.ctx.createGain();raw.connect(e.inputSplit);
  e.inputLatency=settings.latency||0;e.inputMeter=e.ctx.createAnalyser();e.inputMeter.fftSize=2048;
  e.recNode=new AudioWorkletNode(e.ctx,'capzule-recorder',{numberOfInputs:1,numberOfOutputs:1,channelCount:1,channelCountMode:'explicit'});
  e.inputSilence=e.ctx.createGain();e.inputSilence.gain.value=0;e.recNode.connect(e.inputSilence);e.inputSilence.connect(e.ctx.destination);
  e.recNode.port.onmessage=event=>{if(event.data.cmd==='done')takeRecorded(event.data)};
  e.recordInputChannel=undefined;e.captureConnected=false;e.monitorRoutes=new Map();
  $('btnLiveMic').classList.add('active');
  status(`Entrada activa: ${stream.getAudioTracks()[0]?.label||'interfaz'}. E controla la escucha de cada pista.`);
 }catch(error){
  stream?.getTracks().forEach(t=>t.stop());
  for(const key of ['rawInput','inputSplit','input','recNode','inputSilence']){try{e[key]?.disconnect()}catch{}e[key]=null}
  e.stream=null;throw error;
 }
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
