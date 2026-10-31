/* Plain-language channel controls, sharing the existing audio parameters. */
const channelBandNames=['Subgraves','Graves','Cuerpo','Medios','Presencia','Brillo','Aire'];
function selectChannelPage(key){
 const target=$('channel-'+key);if(!target)return;
 document.querySelectorAll('[data-channel-page]').forEach(button=>{const active=button.dataset.channelPage===key;button.classList.toggle('active',active);button.setAttribute('aria-selected',String(active));button.tabIndex=active?0:-1});
 document.querySelectorAll('.channel-page').forEach(page=>page.hidden=page!==target);
 $('gearSection').querySelector('.gear-viewport').scrollTop=0;
 if(key==='eq')requestAnimationFrame(drawEq);
}
function channelParamText(key,value){
 if(key==='hpf')return value===0?'Apagado':`${Math.round(value)} Hz`;
 if(key==='trim'||key==='driveLevel')return fmtDb(value);
 if(key==='delayTime')return `${Math.round(value*1000)} ms`;
 if(key==='size')return value<.34?'Pequeña':value<.67?'Mediana':'Grande';
 return `${Math.round(value*100)}%`;
}
function renderDesktopChannel(){
 const track=selectedTrack();if(!track)return;
 document.querySelectorAll('[data-channel-param]').forEach(input=>{const key=input.dataset.channelParam;const value=input.dataset.channelScope==='space'?project.space[key]:track.fx[key];input.value=value;input.parentElement.querySelector('output').textContent=channelParamText(key,value);input.disabled=['drive','tone','driveLevel'].includes(key)&&roleOf(track)==='voz'});
 $('swPrismaEqState').textContent=track.fx.eqOn?'Ecualizador encendido':'Ecualizador apagado';
 $('swDriveState').textContent=track.fx.driveOn&&roleOf(track)!=='voz'?'Distorsión encendida':'Distorsión apagada';
}
function setupDesktopChannel(){
 $('tab-studio-fx').addEventListener('keydown',event=>{if(event.key!=='Escape'&&!event.metaKey&&!event.ctrlKey&&event.target.closest('input,button,textarea,select,summary'))event.stopPropagation()});
 const tabs=[...document.querySelectorAll('[data-channel-page]')];
 tabs.forEach((button,index)=>{button.onclick=()=>selectChannelPage(button.dataset.channelPage);button.onkeydown=event=>{event.stopPropagation();let next;if(event.key==='ArrowRight')next=(index+1)%tabs.length;else if(event.key==='ArrowLeft')next=(index+tabs.length-1)%tabs.length;else if(event.key==='Home')next=0;else if(event.key==='End')next=tabs.length-1;else return;event.preventDefault();tabs[next].click();tabs[next].focus()}});
 $('channelAsk').onclick=()=>{selectChannelPage('assistant');$('assistantGoal').focus()};
 document.querySelectorAll('[data-assistant-goal]').forEach(button=>button.onclick=()=>{$('assistantGoal').value=button.dataset.assistantGoal;$('assistantGoal').focus()});
 document.querySelectorAll('[data-channel-param]').forEach(input=>{
  input.oninput=()=>{const track=selectedTrack();if(!track)return;const key=input.dataset.channelParam,value=Number(input.value);if(input.dataset.channelScope==='space')project.space[key]=value;else track.fx[key]=value;input.parentElement.querySelector('output').textContent=channelParamText(key,value);if(A)syncEngine(A);drawEq();scheduleSave()};
  input.onchange=()=>{commit('Ajuste de sonido');renderRack()};
 });
 $('swPrismaEq').addEventListener('change',renderDesktopChannel);
}
