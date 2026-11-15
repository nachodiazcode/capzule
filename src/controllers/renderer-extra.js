
// Desktop 0.8: local profile, real parametric response and measured DSP proposals.
let desktopReady;
let loginTimer=0;
let eqPreviewContext,eqPreviewNodes;
const desktopAudio=(()=>{try{return JSON.parse(localStorage.getItem('capzule.audio'))||{input:'',output:'',mono:0}}catch{return {input:'',output:'',mono:0}}})();
function normalizedEq(fx){fx.eqFreq ||= [...EQ_FREQS];fx.eqQ ||= Array(7).fill(1);fx.eqEnabled ||= Array(7).fill(true);fx.eqOutput ||=0;return fx}
function previewFilters(track){
 if(!eqPreviewContext){eqPreviewContext=new OfflineAudioContext(1,128,48000);eqPreviewNodes=Array.from({length:8},()=>eqPreviewContext.createBiquadFilter())}
 const fx=normalizedEq(track.fx);const hp=eqPreviewNodes[0];hp.type='highpass';hp.frequency.value=fx.hpf||10;hp.Q.value=Math.SQRT1_2;
 for(let i=0;i<7;i++){const node=eqPreviewNodes[i+1];node.type=i===0?'lowshelf':i===6?'highshelf':'peaking';node.frequency.value=clamp(fx.eqFreq[i],20,20000);node.Q.value=clamp(fx.eqQ[i],0.2,12);node.gain.value=fx.eqOn && fx.eqEnabled[i]?clamp(fx.eq[i],-18,18):0}
 return eqPreviewNodes;
}
function buildEqSliders(){
 const row=$('eqSliders');row.innerHTML=EQ_FREQS.map((frequency,i)=>`<div class="band-slider-col"><label class="band-freq"><input aria-label="Activar banda de ${channelBandNames[i].toLowerCase()}" type="checkbox" class="eq-enable" data-band="${i}" checked> ${channelBandNames[i]}</label><input aria-label="Nivel de ${channelBandNames[i].toLowerCase()}" type="range" class="eq-slider" data-band="${i}" min="-18" max="18" step="0.1" value="0" title="Doble clic: 0 dB"><span class="band-val">0 dB</span></div>`).join('');
 $('eqAdvancedFields').innerHTML=EQ_FREQS.map((frequency,i)=>`<div class="eq-band-advanced"><strong>${channelBandNames[i]}</strong><label>Frecuencia (Hz) <input aria-label="Frecuencia banda ${i+1}" class="eq-frequency" data-band="${i}" type="number" min="20" max="20000" step="1" value="${frequency}"></label><label>Ancho (Q) <input aria-label="Ancho banda ${i+1}" class="eq-quality" data-band="${i}" type="number" min="0.2" max="12" step="0.1" value="1" ${i===0||i===6?'disabled':''}></label></div>`).join('');
 document.querySelectorAll('#eqSliders input,#eqAdvancedFields input').forEach(input=>{
  const apply=()=>{const track=selectedTrack();if(!track)return;const fx=normalizedEq(track.fx),band=Number(input.dataset.band);if(input.classList.contains('eq-enable'))fx.eqEnabled[band]=input.checked;else{const value=Number(input.value);if(!Number.isFinite(value))return;if(input.classList.contains('eq-frequency'))fx.eqFreq[band]=clamp(value,20,20000);else if(input.classList.contains('eq-quality'))fx.eqQ[band]=clamp(value,0.2,12);else fx.eq[band]=clamp(value,-18,18)}if(A)syncEngine(A);row.querySelectorAll('.band-val')[band].textContent=fmtDb(fx.eq[band]);drawEq()};
  input.addEventListener('input',apply);input.addEventListener('change',()=>{apply();commit('EQ paramétrico')});
  if(input.classList.contains('eq-slider'))input.addEventListener('dblclick',()=>{input.value=0;apply();commit('Restablecer banda EQ')});
 });
}
function renderRack(){renderRackBase();const track=selectedTrack();if(!track)return;const fx=normalizedEq(track.fx);document.querySelectorAll('.eq-frequency').forEach((e,i)=>e.value=fx.eqFreq[i]);document.querySelectorAll('.eq-quality').forEach((e,i)=>e.value=fx.eqQ[i]);document.querySelectorAll('.eq-enable').forEach((e,i)=>e.checked=fx.eqEnabled[i]);$('eqOutputGain').value=fx.eqOutput;$('eqOutputValue').textContent=fmtDb(fx.eqOutput);renderPedals();renderDesktopChannel()}
function measureInWorker(samples,rate){return new Promise((resolve,reject)=>{const worker=new Worker('analysis-worker.js');const timeout=setTimeout(()=>{worker.terminate();reject(Error('El análisis excedió 20 segundos'))},20000);worker.onmessage=event=>{clearTimeout(timeout);worker.terminate();event.data.ok?resolve(event.data.result):reject(Error(event.data.error))};worker.onerror=error=>{clearTimeout(timeout);worker.terminate();reject(Error(error.message))};worker.postMessage({samples,rate},[samples.buffer])})}
let analysisBusy=false;
function eqFingerprint(track){return JSON.stringify({fx:track.fx,clips:track.clips,bpm:project.bpm})}
function desktopBalanceHtml(){
 const guide=CapzuleAnalysis.balanceGuide($('assistantRole')?.value);
 return `<h4>Primero el balance · ${escapeHtml(guide.label)}</h4><p>${escapeHtml(guide.advice)}</p><details><summary>Orden de trabajo y alcance</summary><p>Prepara las familias de instrumentos y revisa la suma en el master.</p><ol>${guide.steps.map(step=>`<li><b>${escapeHtml(step.label)}</b>: ${escapeHtml(step.advice)}</li>`).join('')}</ol><ul>${guide.notes.map(note=>`<li>${escapeHtml(note)}</li>`).join('')}</ul></details>`;
}
async function desktopSmartEq(forceProposal=false){
 if(T.recording){status('Detén la grabación antes de analizar. La escucha E puede seguir activa.',true);return}
 if(analysisBusy){status('Ya hay un análisis en curso');return}
 const track=selectedTrack();if(!track)return;const mode=$('assistantMode').value;if(mode==='manual'&&!forceProposal){status('Modo manual: no se generan ni aplican ajustes');return}
 normalizedEq(track.fx);const fingerprint=eqFingerprint(track),id=track.id;const goal=$('assistantGoal').value.trim();const purpose=$('assistantPurpose').value;
 if(CapzuleAnalysis.intent(goal)==='desconocido'){showReport('ASISTENTE LOCAL','<p>No entendí ese objetivo. Prueba «más brillo», «más cálida» o «suavizar agudos». No hay un modelo de lenguaje configurado.</p>',null);return}
 analysisBusy=true;showReport('ASISTENTE LOCAL · MIDIENDO','<p>Renderizando hasta 30 segundos de la pista. El análisis espectral se realiza en segundo plano.</p>',null);
 try{
  const dry=await renderTrackDry(track,true,30);if(!dry){showReport('ASISTENTE LOCAL','<p>Graba o importa una toma antes de analizar esta pista.</p>',null);return}
  const analysis=await measureInWorker(dry.samples,dry.rate);const proposal=CapzuleAnalysis.propose(analysis,track.fx.eqFreq,track.fx.eq,goal,{purpose});const changeList=proposal.changes.map(change=>`<li>B${change.band+1} · ${Math.round(change.frequency)} Hz: <b>${fmtDb(change.before)} → ${fmtDb(change.after)}</b><br>${escapeHtml(change.reason)}</li>`).join('');
  const apply=()=>{const target=project.tracks.find(t=>t.id===id);if(T.recording){status('No se aplica el análisis durante una grabación',true);return}if(!target||eqFingerprint(target)!==fingerprint){status('La pista cambió desde el análisis. Genera otra propuesta para respetar tus ajustes manuales.',true);return}for(const change of proposal.changes){if(!Number.isInteger(change.band)||change.band<0||change.band>6||!Number.isFinite(change.after)||Math.abs(change.after)>18){status('Propuesta inválida',true);return}}for(const change of proposal.changes){target.fx.eq[change.band]=change.after;target.fx.eqEnabled[change.band]=true}target.fx.eqOn=true;if(A)syncEngine(A);commit('Propuesta del asistente local');renderRack();status(`Propuesta aplicada en ${target.name}. ⌘Z para deshacer.`)};
  const html=`${desktopBalanceHtml()}<p><b>Objetivo: ${escapeHtml(track.name)}</b> · ${escapeHtml(goal||'Equilibrar')}<br>Muestra: ${(analysis.duration||0).toFixed(1)} s · RMS activo ${analysis.level.rmsDb.toFixed(1)} dBFS · pico ${analysis.level.peakDb.toFixed(1)} dBFS.</p><ul>${proposal.notes.map(note=>`<li>${escapeHtml(note)}</li>`).join('')}</ul><h4>EQ ${escapeHtml(proposal.label)} · parámetros propuestos</h4>${changeList?`<ul>${changeList}</ul>`:'<p>Sin cambios propuestos. Mantén los ajustes manuales.</p>'}<p>Rechaza cerrando esta ventana. Aplicar no modifica los archivos originales. Sin A/B igualada: no se estima una compensación de loudness.</p>`;
  if(!forceProposal && mode==='explicit' && proposal.changes.length){apply();closeModals()}else showReport('PROPUESTA · ANÁLISIS LOCAL',html,proposal.changes.length?apply:null);
 }catch(error){showReport('NO SE PUDO ANALIZAR',`<p>${escapeHtml(error.message)}</p>`,null)}finally{analysisBusy=false}
}
async function smartEq(){return desktopSmartEq(true)}
async function openDesktopAudio(){
 const devices=await navigator.mediaDevices.enumerateDevices();for(const [kind,id,key] of [['audioinput','desktopInput','input'],['audiooutput','desktopOutput','output']]){const select=$(id);select.replaceChildren(new Option('Predeterminada del sistema',''));devices.filter(d=>d.kind===kind).forEach((device,i)=>select.add(new Option(device.label||`${kind==='audioinput'?'Entrada':'Salida'} ${i+1}`,device.deviceId)));select.value=desktopAudio[key]||''}
 $('desktopMono').innerHTML=selectedTrack()?inputChoices(selectedTrack()):'<option value=0>Entrada 1</option><option value=1>Entrada 2</option>';$('desktopMono').value=String(selectedInputChannel(selectedTrack()));$('desktopAudioInfo').textContent=A?`${A.ctx.sampleRate} Hz · latencia informada ${(latencySeconds()*1000).toFixed(1)} ms (sin calibración física).`:'Autoriza el micrófono si no aparecen los nombres de tus dispositivos.';$('desktopAudioDialog').showModal();
}
async function optimizeSessionMemory(){
 if(T.recording||T.pendingRec){status('Espera a que termine la grabación antes de optimizar la RAM',true);return}
 const beforeBuffers=buffers.size;
 if(undoHistory.undo.length>10)undoHistory.undo.splice(0,undoHistory.undo.length-10);
 undoHistory.redo.length=0;
 await pruneOrphanBuffers();
 if(typeof levelCache!=='undefined'&&levelCache?.clear)levelCache.clear();
 if(typeof mediaPrune==='function')await mediaPrune();
 if(typeof mediaStore!=='undefined'&&mediaStore?.urls){
  for(const [vid,url] of mediaStore.urls){
   if(typeof mediaPreview!=='undefined'&&mediaPreview?.currentId===vid)continue;
   URL.revokeObjectURL(url);mediaStore.urls.delete(vid);
  }
 }
 if(A?.strips&&$('desktopPedalboard')?.hidden){
  for(const strip of A.strips.values()){
   if(strip.fxMeters){Object.values(strip.fxMeters).forEach(m=>{try{m.disconnect()}catch{}});strip.fxMeters=null}
  }
 }
 if(typeof Capa!=='undefined'&&Capa?.releaseIdleRam)Capa.releaseIdleRam();
 renderLanes();
 const freed=Math.max(0,beforeBuffers-buffers.size);
 status(freed?`✓ Memoria RAM optimizada: ${freed} ${freed===1?'buffer liberado':'buffers liberados'} y cachés gráficas limpiadas`:'✓ Memoria RAM optimizada: cachés de ondas y video depuradas');
}
async function desktopShutdown(){
 if(T.recording)finishRecording();const limit=performance.now()+10000;while(T.pendingRec){if(performance.now()>limit)throw Error('La toma todavía no termina de guardarse. Espera y vuelve a cerrar.');await new Promise(resolve=>setTimeout(resolve,50))}
 if(T.playing)stopTransport(false);if(A?.input)stopInput();if(!await saveNow())throw Error('No se pudo guardar la sesión. La ventana seguirá abierta.');return true;
}
function bootDesktop(){
 buildEqSliders();wireKnobs();wireRuler();wireUi();setupDesktopFeatures();setupDesktopChannel();refreshAll();
 $('loginOverlay').classList.add('hidden');$('appRoot').classList.remove('app-locked');$('sessionUserName').textContent='LOCAL';$('footerUserName').textContent='Este Mac';
 $('eqReset').onclick=()=>{const track=selectedTrack();if(!track)return;const fx=defaultFx();for(const key of ['eq','eqFreq','eqQ','eqEnabled','eqOutput'])track.fx[key]=fx[key];if(A)syncEngine(A);commit('Restablecer EQ');renderRack()};
 $('eqOutputGain').oninput=event=>{const track=selectedTrack();if(!track)return;track.fx.eqOutput=Number(event.target.value);$('eqOutputValue').textContent=fmtDb(track.fx.eqOutput);if(A)syncEngine(A);drawEq()};$('eqOutputGain').onchange=()=>{commit('Salida EQ');drawEq()};
 $('assistantBalance').onclick=()=>showReport('BALANCE ANTES DEL EQ',desktopBalanceHtml(),null);
 $('assistantAnalyze').onclick=()=>desktopSmartEq();$('assistantMode').onchange=()=>{$('assistantAnalyze').textContent=$('assistantMode').value==='explicit'?'Analizar y aplicar ajustes':'Analizar y mostrar sugerencia'};
 $('desktopAudio').onclick=openDesktopAudio;$('desktopAudioClose').onclick=()=>$('desktopAudioDialog').close();$('desktopAudioApply').onclick=async()=>{if(T.recording){status('Detén la grabación antes de cambiar dispositivos',true);return}const wasActive=!!A?.input;if(wasActive)stopInput();desktopAudio.input=$('desktopInput').value;desktopAudio.output=$('desktopOutput').value;desktopAudio.mono=Number($('desktopMono').value);if(selectedTrack())selectedTrack().inputChannel=desktopAudio.mono;localStorage.setItem('capzule.audio',JSON.stringify(desktopAudio));try{const e=ensureLive();if(desktopAudio.output){if(!e.ctx.setSinkId)throw Error('Este motor no permite elegir salida; usa Ajustes de Sonido de macOS');await e.ctx.setSinkId(desktopAudio.output)}else if(e.ctx.setSinkId)await e.ctx.setSinkId('');if(wasActive)await ensureInput();renderTracks();renderRack();$('desktopAudioDialog').close();status('Dispositivos actualizados')}catch(error){status(error.message,true)}};
 desktopReady=unlock('Este Mac').then(()=>{
  if(!project.tracks.length){
   const track=makeTrack('Guitarra');
   project.tracks.push(track);
   ui.selTrack=0;
   resetHistory();
  }
  if(selectedTrack())selectedTrack().arm=false;
  refreshAll();
  renderPedals();
  renderRack();
  $('footerEngine').textContent='Capsule V2.2.1 · guardado local en este Mac';
  status('Capsule V2.2.1 listo · E escucha la entrada sin grabar');
 });
}
bootDesktop();
