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
 const body=parseFloat(getComputedStyle($('desktopMixer')).getPropertyValue('--mx-body'))||136;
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
function mixerMeter(fill,v){fill.style.height=`${(1-v)*100}%`}
function mixerFrame(){
 const key=project.tracks.map(t=>`${t.id}|${t.name}|${t.color}`).join(',');
 if(key!==mixerKey){mixerKey=key;buildMixer()}
 const level=id=>A?meterHeight(meterLevels.get(id)||0):0;
 document.querySelectorAll('#mixerStrips .mixer-strip:not(.mixer-master)').forEach(strip=>{
  const t=mixerTrack(strip);if(!t)return;
  const pan=strip.querySelector('.mixer-pan input'),fader=strip.querySelector('.mixer-fader');
  if(!mixerBusy(pan)){pan.value=String(t.pan);mixerPanFill(pan,t.pan);strip.querySelector('.mixer-pan output').textContent=panText(t.pan)}
  if(!mixerBusy(fader)){fader.value=String(t.volumeDb);strip.querySelector('.mixer-db').textContent=mixerDb(t.volumeDb)}
  strip.querySelector('[data-mix=mute]').classList.toggle('active',!!t.mute);strip.querySelector('[data-mix=solo]').classList.toggle('active',!!t.solo);
  strip.classList.toggle('selected',project.tracks[ui.selTrack]===t);strip.classList.toggle('silent',!audible(t));
  mixerMeter(strip.querySelector('.mixer-meter i'),level(t.id));
 });
 const master=document.querySelector('#mixerStrips .mixer-master');
 if(master){
  const fader=master.querySelector('.mixer-fader');if(!mixerBusy(fader)){fader.value=String(project.masterDb);master.querySelector('.mixer-db').textContent=fmtDb(project.masterDb)}
  master.querySelectorAll('.mixer-meter i').forEach((fill,i)=>mixerMeter(fill,level(i?'R':'L')));
 }
 mixerRaf=requestAnimationFrame(mixerFrame);
}
$('mixerToggle').onclick=()=>toggleMixer();
try{if(localStorage.getItem('capzule.mixerOpen')==='true')toggleMixer(true)}catch{}
