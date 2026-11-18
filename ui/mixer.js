/* Mezclador: una tira por pista y el master. Usa los mismos parámetros que las cabeceras (volumen, paneo, M, S),
   así que ambos lados siempre muestran lo mismo; cada cuadro sincroniza lo que no estás moviendo. */
let mixerRaf=0,mixerKey='';
const MIXER_THUMB=14;
function toggleMixer(force){
 const panel=$('desktopMixer'),show=typeof force==='boolean'?force:panel.hidden;
 panel.hidden=!show;try{localStorage.setItem('capzule.mixerOpen',String(show))}catch{}
 $('mixerToggle').classList.toggle('active',show);$('mixerToggle').setAttribute('aria-pressed',String(show));
 cancelAnimationFrame(mixerRaf);if(show){mixerKey='';mixerFrame()}
}
const mixerTrack=strip=>project.tracks.find(track=>track.id===strip.dataset.track);
const mixerBusy=input=>document.activeElement===input||input.matches(':active');
function mixerDb(db){return db<=-60?'−∞ dB':fmtDb(db)}
// Marcas de la escala alineadas con el recorrido real de la tapa del fader.
function mixerScale(min,max,marks){
 const body=parseFloat(getComputedStyle($('desktopMixer')).getPropertyValue('--mx-body'))||112;
 return marks.map(db=>{const y=MIXER_THUMB/2+(db-min)/(max-min)*(body-MIXER_THUMB);return `<span class="${db===0?'zero':''}" style="bottom:${y.toFixed(1)}px">${db===min&&min<=-60?'∞':db>0?'+'+db:Math.abs(db)}</span>`}).join('');
}
function mixerPanFill(input,pan){const at=50+pan*50;input.style.setProperty('--pl',`${Math.min(50,at)}%`);input.style.setProperty('--pr',`${Math.max(50,at)}%`)}
function buildMixer(){
 const list=$('mixerStrips');list.replaceChildren($('mixerEmpty'));
 const trackScale=mixerScale(-60,6,[6,0,-6,-12,-24,-36,-60]);
 project.tracks.forEach((track,index)=>{
  const name=escapeHtml(track.name),strip=document.createElement('div');
  strip.className='mixer-strip';strip.dataset.track=track.id;strip.style.setProperty('--track',track.color);
  strip.innerHTML=`<div class="mixer-head"><span class="mixer-num">${String(index+1).padStart(2,'0')}</span><button type="button" class="mixer-name" title="Seleccionar ${name}">${name}</button></div><div class="mixer-pan"><input type="range" min="-1" max="1" step="0.01" aria-label="Panorama de ${name}" title="Panorama · doble clic para centrar"><output></output></div><div class="mixer-body"><div class="mixer-scale" aria-hidden="true">${trackScale}</div><div class="mixer-fader-box"><input class="mixer-fader" type="range" min="-60" max="6" step="0.1" aria-label="Volumen de ${name}" title="Volumen · doble clic: 0 dB"></div><span class="mixer-meter" aria-hidden="true"><i></i></span></div><output class="mixer-db"></output><div class="mixer-buttons"><button type="button" data-mix="mute" aria-label="Silenciar ${name}">M</button><button type="button" data-mix="solo" aria-label="Solo de ${name}">S</button></div>`;
  const pan=strip.querySelector('.mixer-pan input'),fader=strip.querySelector('.mixer-fader');
  strip.querySelector('.mixer-name').onclick=()=>{const i=project.tracks.indexOf(mixerTrack(strip));if(i<0)return;ui.selTrack=i;refreshAll()};
  pan.oninput=()=>{const t=mixerTrack(strip);if(!t)return;t.pan=Number(pan.value);mixerPanFill(pan,t.pan);if(A)applyStrip(A,A.strips.get(t.id),t);strip.querySelector('.mixer-pan output').textContent=panText(t.pan)};
  pan.onchange=()=>{const t=mixerTrack(strip);if(t){commit(`paneo de ${t.name}`);renderTracks()}};
  pan.ondblclick=()=>{pan.value='0';pan.oninput();pan.onchange()};
  fader.oninput=()=>{const t=mixerTrack(strip);if(!t)return;t.volumeDb=Number(fader.value);if(A)applyStrip(A,A.strips.get(t.id),t);strip.querySelector('.mixer-db').textContent=mixerDb(t.volumeDb)};
  fader.onchange=()=>{const t=mixerTrack(strip);if(t){commit(`volumen de ${t.name}`);renderTracks()}};
  fader.ondblclick=()=>{fader.value='0';fader.oninput();fader.onchange()};
  strip.querySelectorAll('[data-mix]').forEach(button=>button.onclick=()=>{const t=mixerTrack(strip),key=button.dataset.mix;if(!t)return;t[key]=!t[key];if(A)syncEngine(A);commit(key==='mute'?'mute':'solo');renderTracks();syncTransportUi()});
  list.append(strip);
 });
 const master=document.createElement('div');master.className='mixer-strip mixer-master';
 master.innerHTML=`<div class="mixer-head"><span class="mixer-name">MASTER</span></div><span class="mixer-pan-spacer"></span><div class="mixer-body"><div class="mixer-scale" aria-hidden="true">${mixerScale(-24,6,[6,0,-6,-12,-18,-24])}</div><div class="mixer-fader-box"><input class="mixer-fader" type="range" min="-24" max="6" step="0.1" aria-label="Volumen master" title="Master · doble clic: 0 dB"></div><div class="mixer-meters" aria-hidden="true"><span class="mixer-meter"><i></i></span><span class="mixer-meter"><i></i></span></div></div><output class="mixer-db"></output><span class="mixer-lr">L · R</span>`;
 // El master reutiliza el control del transporte para no duplicar su lógica.
 const masterFader=master.querySelector('.mixer-fader'),transport=$('masterVolume');
 masterFader.oninput=()=>{transport.value=masterFader.value;transport.dispatchEvent(new Event('input'))};
 masterFader.onchange=()=>transport.dispatchEvent(new Event('change'));
 masterFader.ondblclick=()=>{masterFader.value='0';masterFader.oninput();masterFader.onchange()};
 list.append(master);
 $('mixerEmpty').hidden=project.tracks.length>0;
}
// El medidor está pintado completo; una máscara oscura lo cubre desde arriba.
function mixerMeter(fill,v){const h=Math.round((1-v)*200)/2;if(fill&&fill.__lastH!==h){fill.__lastH=h;fill.style.height=`${h}%`}}
let mixerLastAt=0;
function syncMixerOnce(){
 const panel=$('desktopMixer');
 if(!panel||panel.hidden)return false;
 const key=project.tracks.map(t=>`${t.id}|${t.name}|${t.color}`).join(',');
 if(key!==mixerKey){mixerKey=key;buildMixer()}
 const level=id=>A?meterHeight(meterLevels.get(id)||0):0;
 let anyActive=false;
 document.querySelectorAll('#mixerStrips .mixer-strip:not(.mixer-master)').forEach(strip=>{
  const t=mixerTrack(strip);if(!t)return;
  const pan=strip.querySelector('.mixer-pan input'),fader=strip.querySelector('.mixer-fader');
  if(!mixerBusy(pan)&&strip.__lastPan!==t.pan){strip.__lastPan=t.pan;pan.value=String(t.pan);mixerPanFill(pan,t.pan);strip.querySelector('.mixer-pan output').textContent=panText(t.pan)}
  if(!mixerBusy(fader)&&strip.__lastVol!==t.volumeDb){strip.__lastVol=t.volumeDb;fader.value=String(t.volumeDb);strip.querySelector('.mixer-db').textContent=mixerDb(t.volumeDb)}
  const mute=!!t.mute,solo=!!t.solo,sel=project.tracks[ui.selTrack]===t,sil=!audible(t);
  if(strip.__lastMute!==mute){strip.__lastMute=mute;strip.querySelector('[data-mix=mute]').classList.toggle('active',mute)}
  if(strip.__lastSolo!==solo){strip.__lastSolo=solo;strip.querySelector('[data-mix=solo]').classList.toggle('active',solo)}
  if(strip.__lastSel!==sel){strip.__lastSel=sel;strip.classList.toggle('selected',sel)}
  if(strip.__lastSil!==sil){strip.__lastSil=sil;strip.classList.toggle('silent',sil)}
  const lv=level(t.id);if(lv>1e-3)anyActive=true;
  mixerMeter(strip.querySelector('.mixer-meter i'),lv);
 });
 const master=document.querySelector('#mixerStrips .mixer-master');
 if(master){
  const fader=master.querySelector('.mixer-fader');
  if(!mixerBusy(fader)&&master.__lastVol!==project.masterDb){master.__lastVol=project.masterDb;fader.value=String(project.masterDb);master.querySelector('.mixer-db').textContent=fmtDb(project.masterDb)}
  master.querySelectorAll('.mixer-meter i').forEach((fill,i)=>{const lv=level(i?'R':'L');if(lv>1e-3)anyActive=true;mixerMeter(fill,lv)});
 }
 return anyActive;
}
function mixerFrame(now=0){
 const panel=$('desktopMixer');
 if(!panel||panel.hidden){mixerRaf=0;return}
 if(now&&now-mixerLastAt<32){mixerRaf=requestAnimationFrame(mixerFrame);return}
 mixerLastAt=now||performance.now();
 const anyActive=syncMixerOnce();
 if(T.playing||T.recording||A?.input||anyActive){
  mixerRaf=requestAnimationFrame(mixerFrame);
 }else{
  mixerRaf=0;
 }
}
window.wakeMixerMeters=()=>{const p=$('desktopMixer');if(p&&!p.hidden&&!mixerRaf)mixerRaf=requestAnimationFrame(mixerFrame)};
(()=>{const baseRenderTracks=renderTracks;renderTracks=function(...args){const r=baseRenderTracks(...args);const p=$('desktopMixer');if(p&&!p.hidden){syncMixerOnce();window.wakeMixerMeters()}return r}})();
$('mixerToggle').onclick=()=>toggleMixer();
try{if(localStorage.getItem('capzule.mixerOpen')==='true')toggleMixer(true)}catch{}
