/* Capzule Loop: one record action, clear count-in, and a list of musical layers. */
window.CapzuleLoopUI=(()=>{
 let initialized=false,sourceName='Guitarra',actionPending=false,poll=0,listKey='',lastError='';
 const inputMemory={};
 const element=id=>document.getElementById(id);
 const engine=()=>window.CapzuleLooper||(typeof CapzuleLooper!=='undefined'?CapzuleLooper:null);
 const current=()=>engine()?.status()||{state:'idle',layers:[],bars:4,bpm:typeof project!=='undefined'?project.bpm:120,busy:false,hasLoop:false};
 const safeText=value=>String(value??'');
 function showError(message){lastError=safeText(message);const box=element('loopError');box.textContent=lastError;box.hidden=!lastError}
 function selectedChannel(){const value=Number(element('loopInput').value);return Number.isInteger(value)&&value>=0?value:0}
 function populateInputs(){
  const select=element('loopInput'),track=typeof selectedTrack==='function'?selectedTrack():null;
  const remembered=inputMemory[sourceName];const fallback=typeof selectedInputChannel==='function'?selectedInputChannel(track):0;
  select.innerHTML=typeof inputChoices==='function'?inputChoices(track):'<option value="0">Entrada 1</option><option value="1">Entrada 2</option>';
  select.value=String(Number.isInteger(remembered)?remembered:fallback);
  if(!select.value)select.selectedIndex=0;
 }
 async function perform(action){
  if(actionPending)return;
  showError('');actionPending=true;render();
  try{if(!engine())throw Error('Capzule Loop todavía no está disponible.');await action(engine())}catch(error){showError(error?.message||'No se pudo completar la acción. Revisa tu entrada de audio.')}finally{actionPending=false;render()}
 }
 function renderLayers(layers,busy){
  const key=JSON.stringify(layers.map(layer=>[layer.id,layer.trackId,layer.name,layer.sourceName,layer.muted,busy]));
  if(key===listKey)return;listKey=key;
  const list=element('loopLayers');list.replaceChildren();
  if(!layers.length){const empty=document.createElement('p');empty.className='loop-layers-empty';empty.textContent='Tu primera capa aparecerá aquí.';list.append(empty);return}
  layers.forEach((layer,index)=>{
   const row=document.createElement('div');row.className='loop-layer'+(layer.muted?' is-muted':'');
   const number=document.createElement('span');number.className='loop-layer-number';number.textContent=String(index+1).padStart(2,'0');
   const title=document.createElement('div');title.className='loop-layer-title';const name=document.createElement('strong');name.textContent=layer.name||`${layer.sourceName||'Capa'} ${index+1}`;const state=document.createElement('span');state.textContent=layer.muted?'Silenciada':'En el loop';title.append(name,state);
   const mute=document.createElement('button');mute.type='button';mute.className='loop-layer-mute';mute.textContent=layer.muted?'Activar':'Silenciar';mute.setAttribute('aria-label',`${layer.muted?'Activar':'Silenciar'} ${name.textContent}`);mute.setAttribute('aria-pressed',String(!!layer.muted));mute.disabled=busy;mute.onclick=()=>perform(api=>api.toggleLayerMute(layer.trackId||layer.id));
   row.append(number,title,mute);list.append(row);
  });
 }
 function render(){
  const dialog=element('capzuleLoopDialog');if(!dialog||!dialog.open)return;
  const snapshot=current(),layers=Array.isArray(snapshot.layers)?snapshot.layers:[],busy=!!snapshot.busy||actionPending;
  const phase=snapshot.state||'idle',hasLoop=!!snapshot.hasLoop||layers.length>0,bars=Number(snapshot.bars)||Number(element('loopBars').value)||4;
  const progress=Math.max(0,Math.min(1,Number(snapshot.progress)||0));
  element('loopStage').dataset.state=phase;
  element('loopTempo').textContent=`${Math.round(Number(snapshot.bpm)||(typeof project!=='undefined'?project.bpm:120))} BPM`;
  element('loopProgressFill').style.width=`${progress*100}%`;
  element('loopProgressFill').parentElement.setAttribute('aria-valuenow',String(Math.round(progress*100)));
  element('loopLayerCount').textContent=String(layers.length);
  element('loopBars').disabled=busy||hasLoop;if(hasLoop)element('loopBars').value=String(bars);
  element('loopInput').disabled=busy;element('loopMonitor').disabled=busy;
  document.querySelectorAll('[data-loop-source]').forEach(button=>{button.disabled=busy;const selected=button.dataset.loopSource===sourceName;button.classList.toggle('selected',selected);button.setAttribute('aria-pressed',String(selected))});
  element('loopInputHelp').textContent=sourceName==='Voz'?'Elige la entrada donde conectaste tu micrófono.':'Elige la entrada donde conectaste tu guitarra.';
  const labels={idle:['Listo para empezar','Una cuenta de entrada. Después, toca tu idea.'],preparing:['Preparando entrada','Autoriza el micrófono si macOS te lo pide.'],countin:['Prepárate',hasLoop?'La nueva capa empieza al volver al inicio.':'Empieza a tocar cuando termine la cuenta.'],recording:['Grabando '+(snapshot.sourceName||sourceName).toLowerCase(),`Compás ${Math.min(bars,Math.max(1,Number(snapshot.bar)||Math.floor(progress*bars)+1))} de ${bars} · el cierre es automático.`],saving:['Guardando tu capa','La grabación terminó. El loop continúa.'],playing:['Tu loop está sonando','Añade otra capa cuando tengas una nueva idea.'],stopped:['Loop detenido','Reprodúcelo o añade una nueva capa.']};
  const pair=labels[phase]||labels.idle;element('loopStateLabel').textContent=pair[0];element('loopStateDetail').textContent=pair[1];
  element('loopCount').textContent=phase==='countin'?String(Math.max(1,Number(snapshot.count)||1)):phase==='preparing'||phase==='saving'?'…':hasLoop||phase==='recording'?`${Math.min(bars,Math.max(1,Number(snapshot.bar)||Math.floor(progress*bars)+1))} / ${bars}`:'01';
  const beat=Number.isFinite(Number(snapshot.beat))?Math.floor(Number(snapshot.beat))%4:Math.floor(progress*bars*4)%4;
  element('loopStage').querySelectorAll('.loop-beats i').forEach((dot,index)=>dot.classList.toggle('active',phase!=='idle'&&phase!=='stopped'&&index===beat));
  element('loopPrimary').disabled=busy;element('loopPrimaryLabel').textContent=busy?phase==='recording'?'Grabando…':phase==='saving'?'Guardando…':phase==='countin'?'Espera la cuenta…':'Preparando…':hasLoop?`Añadir ${sourceName.toLowerCase()}`:'Grabar primer loop';
  element('loopPrimary').classList.toggle('is-layer',hasLoop);
  element('loopCancelLayer').hidden=!snapshot.busy;element('loopCancelLayer').disabled=phase==='saving'||actionPending;
  element('loopPlayStop').disabled=!hasLoop||busy;element('loopPlayStop').textContent=phase==='playing'?'Detener':'Reproducir';
  element('loopUndo').disabled=!layers.length||busy;
  if(snapshot.error&&snapshot.error!==lastError)showError(snapshot.error);
  renderLayers(layers,busy);
 }
 function setup(){
  if(initialized)return;const dialog=element('capzuleLoopDialog');if(!dialog)return;initialized=true;
  // Keep arrows and Space inside the pedal, away from timeline shortcuts.
  dialog.addEventListener('keydown',event=>event.stopPropagation());
  element('loopClose').onclick=()=>dialog.close();dialog.addEventListener('close',()=>{clearInterval(poll);poll=0});
  document.querySelectorAll('[data-loop-source]').forEach(button=>button.onclick=()=>{inputMemory[sourceName]=selectedChannel();sourceName=button.dataset.loopSource;populateInputs();render()});
  element('loopInput').onchange=()=>{inputMemory[sourceName]=selectedChannel()};
  element('loopBars').onchange=render;
  element('loopPrimary').onclick=()=>perform(api=>api.startLayer({sourceName,inputChannel:selectedChannel(),bars:Number(element('loopBars').value)||4,monitor:element('loopMonitor').checked}));
  element('loopPlayStop').onclick=()=>perform(api=>current().state==='playing'?api.stop():api.play());
  element('loopCancelLayer').onclick=()=>perform(api=>api.cancel());
  element('loopUndo').onclick=()=>perform(api=>api.undoLastLayer());
  window.addEventListener('capzule:looper',render);
 }
 function open(){setup();const dialog=element('capzuleLoopDialog');if(!dialog)return;populateInputs();listKey='';if(!dialog.open)dialog.showModal();clearInterval(poll);poll=setInterval(render,100);render();element('loopPrimary').focus()}
 return {open,render,setup};
})();
function setupCapzuleLoopUI(){window.CapzuleLoopUI.setup()}
