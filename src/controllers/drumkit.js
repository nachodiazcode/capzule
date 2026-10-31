/* Batería Capzule (⌘B): kit sintetizado por pieza, mezclador por canal (estilo consola de batería), grooves propios o MIDI,
   humanizado, vista del kit que se ilumina al sonar y «Agregar a la sesión» como pista de audio. */
const DG=window.CapzuleGroove;
const KIT_CHANNELS=[
 {id:'kick',name:'Bombo',pieces:['kick'],color:'#ff6b5e'},{id:'snare',name:'Caja',pieces:['snare'],color:'#f2c14e'},
 {id:'hat',name:'Hi-hat',pieces:['hhc','hho'],color:'#7fd3ff'},{id:'toms',name:'Toms',pieces:['tom1','tom2','tom3'],color:'#c59bff'},
 {id:'crash',name:'Crash',pieces:['crash'],color:'#ffd166'},{id:'ride',name:'Ride',pieces:['ride'],color:'#9be37c'}
];
const channelOf=piece=>KIT_CHANNELS.find(c=>c.pieces.includes(piece));
const kitNoise=new WeakMap();
function kitNoiseBuffer(ctx){
 if(kitNoise.has(ctx))return kitNoise.get(ctx);
 const b=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate),d=b.getChannelData(0);let s=12345;for(let i=0;i<d.length;i++){s=(s*16807)%2147483647;d[i]=s/2147483647*2-1}
 kitNoise.set(ctx,b);return b;
}
// Sonido de cada pieza (síntesis: barridos de seno para parches, ruido filtrado para bordona y aire, seis osciladores
// cuadrados desafinados para el metal de los platillos, como las cajas de ritmo clásicas).
function kitHit(ctx,dest,piece,when,vel=1){
 const env=(node,peak,attack,decay)=>{node.gain.setValueAtTime(0.0001,when);node.gain.exponentialRampToValueAtTime(Math.max(0.0002,peak),when+attack);node.gain.exponentialRampToValueAtTime(0.0001,when+attack+decay)};
 const noise=(type,freq,q,peak,decay,hp)=>{const src=ctx.createBufferSource();src.buffer=kitNoiseBuffer(ctx);const f=ctx.createBiquadFilter();f.type=type;f.frequency.value=freq;f.Q.value=q;const g=ctx.createGain();env(g,peak,0.001,decay);let at=f;if(hp){const h=ctx.createBiquadFilter();h.type='highpass';h.frequency.value=hp;f.connect(h);at=h}src.connect(f);at.connect(g);g.connect(dest);src.start(when,Math.random()*0.4);src.stop(when+decay+0.05)};
 const tone=(type,f0,f1,sweep,peak,decay)=>{const o=ctx.createOscillator();o.type=type;o.frequency.setValueAtTime(f0,when);o.frequency.exponentialRampToValueAtTime(f1,when+sweep);const g=ctx.createGain();env(g,peak,0.002,decay);o.connect(g);g.connect(dest);o.start(when);o.stop(when+decay+0.05)};
 const metal=(mult,peak,decay,band,hp)=>{const bp=ctx.createBiquadFilter();bp.type='bandpass';bp.frequency.value=band;bp.Q.value=0.8;const h=ctx.createBiquadFilter();h.type='highpass';h.frequency.value=hp;const g=ctx.createGain();env(g,peak,0.001,decay);bp.connect(h);h.connect(g);g.connect(dest);
  for(const f of [205.3,304.4,369.6,522.7,540,800]){const o=ctx.createOscillator();o.type='square';o.frequency.value=f*mult;o.connect(bp);o.start(when);o.stop(when+decay+0.05)}};
 vel=Math.max(0.05,Math.min(1,vel));
 switch(piece){
  case 'kick':tone('sine',165,50,0.09,vel*1.1,0.42);noise('highpass',2600,0.7,vel*0.28,0.012);break;
  case 'snare':tone('triangle',190,175,0.03,vel*0.42,0.12);tone('triangle',330,310,0.03,vel*0.22,0.08);noise('bandpass',3200,0.6,vel*0.75,0.2,1200);break;
  case 'hhc':metal(1.9,vel*0.32,0.055,10000,7200);break;
  case 'hho':metal(1.9,vel*0.3,0.42,9500,6800);break;
  case 'tom1':tone('sine',300,205,0.06,vel*0.8,0.45);noise('bandpass',900,1.2,vel*0.12,0.03);break;
  case 'tom2':tone('sine',230,155,0.07,vel*0.85,0.55);noise('bandpass',700,1.2,vel*0.12,0.03);break;
  case 'tom3':tone('sine',165,105,0.08,vel*0.9,0.7);noise('bandpass',500,1.2,vel*0.12,0.03);break;
  case 'crash':metal(1.35,vel*0.24,1.7,7000,4200);noise('highpass',5000,0.7,vel*0.3,1.4);break;
  case 'ride':metal(1.1,vel*0.16,1.1,5500,3800);tone('sine',2550,2500,0.02,vel*0.07,0.9);noise('highpass',8000,0.7,vel*0.08,0.4);break;
 }
}
// Mezclador del kit: un canal por grupo (nivel, mute, solo, paneo) más una sala compartida y el master.
// Micrófonos de ambiente de los kits grabados (los directos van por el canal de cada pieza). −60 dB = apagado, no se carga.
const KIT_MICS=[{id:'OH',name:'Overheads',def:-2},{id:'CR',name:'Sala cercana',def:-7},{id:'FR',name:'Sala lejana',def:-14},{id:'MS',name:'Mid-Side',def:-60},{id:'CH',name:'OH abiertos',def:-60}];
const KIT_DEFAULT={kit:'synth',mics:Object.fromEntries(KIT_MICS.map(m=>[m.id,m.def])),rr:6,levels:{kick:0,snare:0,hat:-4,toms:-2,crash:-6,ride:-6},pans:{kick:0,snare:0,hat:-0.35,toms:0.15,crash:-0.4,ride:0.45},mute:{},solo:{},room:22,master:-3,bars:4,humanVel:20,humanTime:6};
let kitState=(()=>{try{const saved=JSON.parse(localStorage.getItem('capzule.drumkit')||'{}');return {...structuredClone(KIT_DEFAULT),...saved,mics:{...KIT_DEFAULT.mics,...(saved.mics||{})}}}catch{return structuredClone(KIT_DEFAULT)}})();
const saveKit=()=>{try{localStorage.setItem('capzule.drumkit',JSON.stringify(kitState))}catch{}};
function kitBus(ctx,dest){
 const master=ctx.createGain(),room=ctx.createConvolver(),roomGain=ctx.createGain(),inputs={};
 room.buffer=rigImpulse(ctx,900,10,5151);room.connect(roomGain);roomGain.connect(master);master.connect(dest);
 const soloing=Object.values(kitState.solo).some(Boolean);
 for(const c of KIT_CHANNELS){
  const g=ctx.createGain(),pan=ctx.createStereoPanner(),send=ctx.createGain();
  const audible=!kitState.mute[c.id]&&(!soloing||kitState.solo[c.id]);
  g.gain.value=audible?dbToGain(kitState.levels[c.id]??0):0;pan.pan.value=kitState.pans[c.id]??0;send.gain.value=c.id==='kick'?0.25:1;
  g.connect(pan);pan.connect(master);g.connect(send);send.connect(room);inputs[c.id]=g;
 }
 const sampled=kitState.kit!=='synth',mics={};
 for(const m of KIT_MICS){const g=ctx.createGain();g.gain.value=kitState.mics[m.id]<=-59?0:dbToGain(kitState.mics[m.id]);g.connect(master);mics[m.id]=g}
 roomGain.gain.value=sampled?0:kitState.room/100*0.9;master.gain.value=dbToGain(kitState.master);
 return {input:piece=>inputs[channelOf(piece).id],mic:id=>mics[id],master,disconnect(){try{master.disconnect()}catch{}}};
}
const pieceAudible=piece=>{const id=channelOf(piece).id,soloing=Object.values(kitState.solo).some(Boolean);return !kitState.mute[id]&&(!soloing||kitState.solo[id])};

// Sampler de kits grabados: por golpe elige la capa de fuerza y la toma (round robin, la misma para todos los micrófonos para
// que no haya desfase entre ellos) y suena por el directo de la pieza y por cada micrófono de ambiente encendido.
const KitSampler=(()=>{
 let kit=null,loadingFor=null;const buffers=new Map(),rr={},open=new Set();
 const decoder=new OfflineAudioContext(2,1,48000);
 const activeMics=()=>['DI',...KIT_MICS.filter(m=>kitState.mics[m.id]>-59).map(m=>m.id)];
 const wanted=()=>{const files=new Set();if(!kit)return files;for(const piece of Object.values(kit.pieces))for(const mic of activeMics())for(const r of piece[mic]||[])if(r.seq<=kitState.rr)files.add(r.file);return files};
 async function load(id,progress){
  if(!kit||kit.id!==id){const res=await fetch(`kits/${id}/capzule-kit.json`);if(!res.ok)throw Error('el kit no está instalado');kit=await res.json();buffers.clear()}
  const list=[...wanted()].filter(f=>!buffers.has(f)),key=id+list.length;if(loadingFor?.key===key)return loadingFor.promise;
  let done=0;const total=list.length;progress?.(0,total);
  const promise=(async()=>{let next=0;const worker=async()=>{while(next<list.length){const file=list[next++];
    try{const res=await fetch(`kits/${id}/${file.split('/').map(encodeURIComponent).join('/')}`);buffers.set(file,await decoder.decodeAudioData(await res.arrayBuffer()))}catch{}
    progress?.(++done,total)}};
   await Promise.all(Array.from({length:6},worker));loadingFor=null;return kit})();
  loadingFor={key,promise};return promise;
 }
 function hit(ctx,bus,piece,when,vel){
  const zones=kit?.pieces[piece];if(!zones)return false;
  const v=Math.max(1,Math.min(127,Math.round(vel*127))),of=Math.min(kitState.rr,zones.DI?.[0]?.of||zones.OH?.[0]?.of||1);
  const pos=(rr[piece]=((rr[piece]||0)%of)+1);
  if(piece==='hhc')for(const src of open){src.gain.gain.setTargetAtTime(0,when,0.015);src.node.stop(when+0.12)}
  let played=false;
  for(const mic of activeMics()){
   const dest=mic==='DI'?bus.input(piece):bus.mic(mic);
   for(const r of zones[mic]||[]){
    if(r.seq!==pos||v<r.lo||v>r.hi)continue;const buffer=buffers.get(r.file);if(!buffer)continue;
    const src=ctx.createBufferSource(),g=ctx.createGain();src.buffer=buffer;
    g.gain.value=dbToGain(r.db+r.vt/100*40*Math.log10(v/127));src.connect(g);g.connect(dest);src.start(when);played=true;
    if(piece==='hho'){const entry={node:src,gain:g};open.add(entry);src.onended=()=>open.delete(entry)}
   }
  }
  return played;
 }
 return {load,hit,ready:()=>!!kit&&wanted().size>0&&[...wanted()].every(f=>buffers.has(f)),info:()=>kit&&{id:kit.id,name:kit.name,credit:kit.credit},count:()=>buffers.size};
})();
// Un golpe: kit grabado si está listo (si no, el sintetizado como respaldo); respeta mute y solo de la pieza.
function drumPlay(ctx,bus,piece,when,vel){
 if(!pieceAudible(piece))return;
 if(kitState.kit!=='synth'&&KitSampler.hit(ctx,bus,piece,when,vel))return;
 kitHit(ctx,bus.input(piece),piece,when,vel);
}

const DrumUI=(()=>{
 let panel=null,groove=DG.GROOVES[0],playing=null,raf=0,mine=[];
 try{mine=JSON.parse(localStorage.getItem('capzule.grooves')||'[]')}catch{}
 const all=()=>[...DG.GROOVES,...mine];
 const hitsFor=(seed=3)=>DG.humanize(DG.arrange(groove,kitState.bars),{velocity:kitState.humanVel,timing:kitState.humanTime,bpm:project.bpm,seed});
 // Vista del kit desde arriba (SVG): cada pieza tiene data-piece para iluminarse al sonar y se puede tocar con un clic.
 const kitSvg=`<svg class="dk-kit" viewBox="0 0 520 300" role="img" aria-label="Batería vista desde arriba; haz clic en una pieza para escucharla">
  <defs><radialGradient id="dkHead" cx="45%" cy="40%"><stop offset="0" stop-color="#fbfaf6"/><stop offset=".75" stop-color="#e7e2d6"/><stop offset="1" stop-color="#c9c2b2"/></radialGradient>
  <radialGradient id="dkCym" cx="45%" cy="40%"><stop offset="0" stop-color="#ffe7a3"/><stop offset=".35" stop-color="#d9a84a"/><stop offset=".7" stop-color="#b8862f"/><stop offset="1" stop-color="#7d5a1d"/></radialGradient>
  <radialGradient id="dkKick" cx="50%" cy="45%"><stop offset="0" stop-color="#262a30"/><stop offset="1" stop-color="#0c0e11"/></radialGradient></defs>
  <g data-piece="crash" class="dk-pc cym"><circle cx="118" cy="62" r="56" fill="url(#dkCym)"/><circle cx="118" cy="62" r="8" fill="#5b4316"/></g>
  <g data-piece="ride" class="dk-pc cym"><circle cx="420" cy="78" r="64" fill="url(#dkCym)"/><circle cx="420" cy="78" r="15" fill="#c79a43" stroke="#7d5a1d"/></g>
  <g data-piece="kick" class="dk-pc"><rect x="196" y="176" width="128" height="104" rx="12" fill="url(#dkKick)" stroke="#9aa1a8" stroke-width="5"/><circle cx="260" cy="228" r="20" fill="#e7e2d6" opacity=".9"/><text x="260" y="268" class="dk-logo">CAPZULE</text></g>
  <g data-piece="tom1" class="dk-pc"><circle cx="218" cy="118" r="38" fill="url(#dkHead)" stroke="#9aa1a8" stroke-width="5"/></g>
  <g data-piece="tom2" class="dk-pc"><circle cx="304" cy="114" r="42" fill="url(#dkHead)" stroke="#9aa1a8" stroke-width="5"/></g>
  <g data-piece="tom3" class="dk-pc"><circle cx="388" cy="214" r="54" fill="url(#dkHead)" stroke="#9aa1a8" stroke-width="5"/></g>
  <g data-piece="snare" class="dk-pc"><circle cx="146" cy="196" r="44" fill="url(#dkHead)" stroke="#c9ced3" stroke-width="6"/><path d="M114 196h64" stroke="#0003" stroke-dasharray="3 3"/></g>
  <g data-piece="hhc" class="dk-pc cym"><circle cx="58" cy="168" r="44" fill="url(#dkCym)"/><circle cx="58" cy="168" r="6" fill="#5b4316"/></g>
 </svg>`;
 function lights(piece){const p=piece==='hho'?'hhc':piece;const el=panel?.querySelector(`.dk-pc[data-piece="${p}"]`);if(!el)return;el.classList.remove('hit');void el.getBoundingClientRect();el.classList.add('hit')}

 // Patrón: una fila por pieza, golpes con su fuerza y el cabezal mientras suena.
 function drawPattern(beatNow){
  const canvas=panel.querySelector('.dk-pattern');const ratio=devicePixelRatio||1,w=canvas.clientWidth,h=canvas.clientHeight;if(!w)return;
  if(canvas.width!==Math.round(w*ratio)){canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio)}
  const pen=canvas.getContext('2d');pen.setTransform(ratio,0,0,ratio,0,0);pen.fillStyle='#0d0f12';pen.fillRect(0,0,w,h);
  const rows=DG.PIECES,left=92,rowH=(h-8)/rows.length,total=kitState.bars*4,x=b=>left+b/total*(w-left-8);
  for(let b=0;b<=total;b++){pen.fillStyle=b%4===0?'#ffffff22':'#ffffff0a';pen.fillRect(Math.round(x(b)),4,1,h-8)}
  pen.font='600 10px -apple-system, sans-serif';pen.textBaseline='middle';
  rows.forEach((p,i)=>{const y=4+i*rowH;pen.fillStyle=i%2?'#ffffff05':'#ffffff02';pen.fillRect(0,y,w,rowH);pen.fillStyle='#9aa4ae';pen.fillText(p.name,8,y+rowH/2)});
  for(const hit of hitsFor()){const i=rows.findIndex(p=>p.id===hit.piece),c=channelOf(hit.piece).color,y=4+i*rowH;pen.globalAlpha=0.35+hit.vel*0.65;pen.fillStyle=c;pen.fillRect(x(hit.beat),y+rowH*(1-hit.vel)*0.5+1,Math.max(3,(w-left)/total/6),Math.max(3,rowH*hit.vel-2))}
  pen.globalAlpha=1;
  if(beatNow!=null){const px=x(beatNow%total);pen.fillStyle='#fff';pen.fillRect(px,0,1.5,h)}
 }
 function stop(){if(!playing)return;clearInterval(playing.timer);const p=playing;playing=null;setTimeout(()=>p.bus.disconnect(),2500);panel.querySelector('.dk-play').textContent='▶ Escuchar';panel.querySelector('.dk-play').classList.remove('on');drawPattern(null)}
 async function play(){
  if(playing){stop();return}
  if(kitState.kit!=='synth'&&!KitSampler.ready())await ensureKit();
  const e=ensureLive();e.ctx.resume?.();const ctx=e.ctx,bus=kitBus(ctx,e.master||ctx.destination),spb=60/project.bpm,total=kitState.bars*4,hits=hitsFor();
  const start=ctx.currentTime+0.08;playing={bus,start,next:0,loop:0,queue:[]};
  const schedule=()=>{const until=ctx.currentTime+0.2;
   while(true){const h=hits[playing.next],at=start+(playing.loop*total+(h?.beat??0))*spb;if(!h||at>until)break;drumPlay(ctx,bus,h.piece,Math.max(ctx.currentTime,at),h.vel);playing.queue.push({at,piece:h.piece});playing.next++;if(playing.next>=hits.length){playing.next=0;playing.loop++}}};
  schedule();playing.timer=setInterval(schedule,40);
  panel.querySelector('.dk-play').textContent='■ Detener';panel.querySelector('.dk-play').classList.add('on');
  const tick=()=>{if(!playing)return;const now=ctx.currentTime;while(playing.queue.length&&playing.queue[0].at<=now)lights(playing.queue.shift().piece);drawPattern((now-start)/spb);requestAnimationFrame(tick)};requestAnimationFrame(tick);
 }
 // Agregar a la sesión: se graba el groove humanizado con la mezcla del kit en una pista de audio nueva, en el cabezal.
 async function addToSession(){
  const spb=60/project.bpm,hits=hitsFor(Date.now()%9973),seconds=kitState.bars*4*spb,rate=48000;
  const ctx=new OfflineAudioContext(2,Math.ceil((seconds+2)*rate),rate),bus=kitBus(ctx,ctx.destination);
  if(kitState.kit!=='synth')await ensureKit();
  for(const h of hits)drumPlay(ctx,bus,h.piece,h.beat*spb,h.vel);
  const buffer=await ctx.startRendering(),bufferId=nextId('b');buffers.set(bufferId,buffer);peakOf(bufferId);
  const track=makeTrack(`Batería · ${groove.name}`.slice(0,32));project.tracks.push(track);
  track.clips.push({id:nextId('c'),kind:'audio',bufferId,start:ui.playBeat,offset:0,dur:seconds+1.5,gainDb:0,muted:false,name:groove.name,take:null});
  ui.selTrack=project.tracks.length-1;if(A)syncEngine(A);commit('agregar batería');refreshAll();reschedule();
  status(`Batería agregada: ${groove.name}, ${kitState.bars} compases a ${project.bpm} BPM. ⌘Z para deshacer.`);
  return track;
 }
 // Carga el kit grabado (con avance en la barra); vuelve al sintetizado si no está instalado.
 async function ensureKit(){
  if(kitState.kit==='synth')return true;
  const pill=panel?.querySelector('.dk-loading');
  try{await KitSampler.load(kitState.kit,(done,total)=>{if(pill){pill.hidden=done>=total;pill.textContent=`Cargando muestras ${total?Math.round(done/total*100):100} %`}});
   const credit=panel?.querySelector('.dk-credit');if(credit)credit.textContent=`Muestras: ${KitSampler.info().credit}`;return true}
  catch(error){status(`Kit grabado no disponible (${error.message}); suena el kit sintetizado`,true);kitState.kit='synth';saveKit();renderKitSelect();renderMixer();return false}
 }
 async function renderKitSelect(){
  const select=panel.querySelector('.dk-kitsel');let list=[];try{list=await (await fetch('kits/index.json')).json()}catch{}
  select.innerHTML=`<option value="synth">Sintetizado</option>`+list.map(k=>`<option value="${k.id}"${k.installed?'':' disabled'}>${escapeHtml(k.name)}${k.installed?' · grabado':' (no instalado)'}</option>`).join('');
  select.value=list.some(k=>k.id===kitState.kit&&k.installed)?kitState.kit:'synth';kitState.kit=select.value;
  panel.querySelector('.dk-credit').textContent=kitState.kit==='synth'?'Kit sintetizado de Capzule':`Muestras: ${list.find(k=>k.id===kitState.kit)?.credit||''}`;
 }
 async function importMidi(file){
  try{const g=DG.midiToGroove(DG.parseMidi(await file.arrayBuffer()),file.name.replace(/\.midi?$/i,''));if(!g.hits.length)throw Error('no trae notas de batería (canal General MIDI)');
   mine=[g,...mine.filter(x=>x.name!==g.name)].slice(0,30);try{localStorage.setItem('capzule.grooves',JSON.stringify(mine))}catch{}
   choose(g.id);status(`Groove MIDI «${g.name}»: ${g.hits.length} golpes${g.unmapped?`, ${g.unmapped} notas sin pieza`:''}${g.bpm?` · grabado a ${g.bpm} BPM`:''}`);
  }catch(error){status(`No se pudo leer el MIDI: ${error.message}`,true)}
 }
 function choose(id){const g=all().find(x=>x.id===id);if(!g)return;const was=!!playing;stop();groove=g;renderBrowser();panel.querySelector('.dk-name').textContent=g.name;drawPattern(null);if(was)play()}
 function renderBrowser(){
  const list=panel.querySelector('.dk-browser'),styles=new Map();for(const g of all()){if(!styles.has(g.style))styles.set(g.style,[]);styles.get(g.style).push(g)}
  list.innerHTML=[...styles].map(([style,items])=>`<h4>${escapeHtml(style==='MIDI'?'Mis MIDI':style)}</h4>`+items.map(g=>`<button type="button" class="dk-groove${g.id===groove.id?' on':''}" data-id="${g.id}"><span>${escapeHtml(g.name)}</span><small>${g.beats/4} ${g.beats/4===1?'compás':'compases'}</small></button>`).join('')).join('');
  list.querySelectorAll('.dk-groove').forEach(b=>b.onclick=()=>choose(b.dataset.id));
 }
 // Canal del mezclador: fader vertical, paneo, mute y solo (como una consola de batería).
 function renderMixer(){
  const box=panel.querySelector('.dk-mixer');
  box.innerHTML=KIT_CHANNELS.map(c=>`<div class="dk-strip" style="--c:${c.color}" data-ch="${c.id}"><span class="dk-strip-name">${c.name}</span><input type="range" class="dk-pan" min="-1" max="1" step="0.05" value="${kitState.pans[c.id]??0}" aria-label="Paneo ${c.name}"><input type="range" class="dk-fader" min="-30" max="6" step="0.5" value="${kitState.levels[c.id]??0}" aria-label="Nivel ${c.name}"><output>${(kitState.levels[c.id]??0).toFixed(1)}</output><div class="dk-ms"><button type="button" class="dk-m${kitState.mute[c.id]?' on':''}">M</button><button type="button" class="dk-s${kitState.solo[c.id]?' on':''}">S</button></div></div>`).join('')
   +`<div class="dk-strip dk-human" style="--c:#ff9f43"><span class="dk-strip-name">Humanizar</span><div class="dk-human-pair"><label><input type="range" class="dk-hv" min="0" max="100" step="1" value="${kitState.humanVel}" aria-label="Variación de fuerza"><span>Fuerza</span></label><label><input type="range" class="dk-ht" min="0" max="25" step="1" value="${kitState.humanTime}" aria-label="Variación de tiempo"><span>Tiempo</span></label></div><output class="dk-human-out">${kitState.humanVel}% · ${kitState.humanTime} ms</output></div>`
   +(kitState.kit==='synth'?`<div class="dk-strip dk-room" style="--c:#8fb4ff"><span class="dk-strip-name">Sala</span><input type="range" class="dk-roomk" min="0" max="100" step="1" value="${kitState.room}" aria-label="Sala"><output>${kitState.room}%</output></div>`
    :KIT_MICS.map(m=>`<div class="dk-strip dk-micstrip" style="--c:#8fb4ff" data-mic="${m.id}"><span class="dk-strip-name">${m.name}</span><input type="range" class="dk-fader dk-micf" min="-60" max="6" step="0.5" value="${kitState.mics[m.id]}" aria-label="Micrófono ${m.name}"><output>${kitState.mics[m.id]<=-59?'apag.':kitState.mics[m.id].toFixed(1)}</output></div>`).join(''))
   +`<div class="dk-strip dk-master" style="--c:#f0c419"><span class="dk-strip-name">Master</span><input type="range" class="dk-fader dk-masterf" min="-24" max="6" step="0.5" value="${kitState.master}" aria-label="Master"><output>${kitState.master.toFixed(1)}</output></div>`;
  const live=()=>{saveKit();if(playing){const was=playing;stop();play()}};
  box.querySelectorAll('.dk-strip[data-ch]').forEach(strip=>{const id=strip.dataset.ch;
   strip.querySelector('.dk-fader').oninput=e=>{kitState.levels[id]=Number(e.target.value);strip.querySelector('output').textContent=kitState.levels[id].toFixed(1)};strip.querySelector('.dk-fader').onchange=live;
   strip.querySelector('.dk-pan').onchange=e=>{kitState.pans[id]=Number(e.target.value);live()};
   strip.querySelector('.dk-m').onclick=()=>{kitState.mute[id]=!kitState.mute[id];renderMixer();live()};
   strip.querySelector('.dk-s').onclick=()=>{kitState.solo[id]=!kitState.solo[id];renderMixer();live()};
   strip.querySelector('.dk-fader').ondblclick=()=>{kitState.levels[id]=KIT_DEFAULT.levels[id];renderMixer();live()};
  });
  for(const [cls,key] of [['.dk-hv','humanVel'],['.dk-ht','humanTime']]){const input=box.querySelector(cls);input.oninput=()=>{kitState[key]=Number(input.value);box.querySelector('.dk-human-out').textContent=`${kitState.humanVel}% · ${kitState.humanTime} ms`;drawPattern(null)};input.onchange=live}
  const roomK=box.querySelector('.dk-roomk');if(roomK){roomK.oninput=e=>{kitState.room=Number(e.target.value);box.querySelector('.dk-room output').textContent=`${kitState.room}%`};roomK.onchange=live}
  box.querySelectorAll('.dk-micstrip').forEach(strip=>{const id=strip.dataset.mic,f=strip.querySelector('.dk-micf');
   f.oninput=()=>{kitState.mics[id]=Number(f.value);strip.querySelector('output').textContent=kitState.mics[id]<=-59?'apag.':kitState.mics[id].toFixed(1)};
   f.onchange=async()=>{saveKit();await ensureKit();live()};f.ondblclick=()=>{kitState.mics[id]=KIT_MICS.find(m=>m.id===id).def;renderMixer();live()}});
  box.querySelector('.dk-masterf').oninput=e=>{kitState.master=Number(e.target.value);box.querySelector('.dk-master output').textContent=kitState.master.toFixed(1)};box.querySelector('.dk-masterf').onchange=live;
 }
 function build(){
  panel=document.createElement('section');panel.id='drumPanel';panel.hidden=true;panel.setAttribute('aria-label','Batería Capzule');
  panel.innerHTML=`<header class="dk-top"><span class="dk-brand"><b>CAPZULE</b><small>DRUM STUDIO</small></span><span class="dk-name"></span>
   <button type="button" class="dk-play">▶ Escuchar</button><span class="dk-bpm"></span>
   <label>Compases <select class="dk-bars">${[1,2,4,8,16].map(n=>`<option value="${n}">${n}</option>`).join('')}</select></label>
   <label>Kit <select class="dk-kitsel"></select></label><span class="dk-loading" hidden></span>
   <span class="dk-spacer"></span><button type="button" class="dk-midi">Abrir MIDI…</button><button type="button" class="dk-add">＋ Agregar a la sesión</button><button type="button" class="dk-close" aria-label="Cerrar batería">×</button>
   <input type="file" class="dk-file" accept=".mid,.midi,audio/midi" hidden></header>
   <div class="dk-main"><nav class="dk-browser" aria-label="Grooves"></nav><div class="dk-stage"><div class="dk-stage-heading"><span>KIT · VISTA SUPERIOR</span><span>Toca una pieza para escucharla</span></div>${kitSvg}<div class="dk-pattern-heading"><span>PATRÓN / VELOCIDAD</span><span>Sincronizado con la sesión</span></div><canvas class="dk-pattern" role="img" aria-label="Patrón del groove por pieza"></canvas></div></div>
   <div class="dk-mixer" aria-label="Mezclador del kit"></div><footer class="dk-credit"></footer>`;
  document.body.append(panel);
  panel.querySelector('.dk-close').onclick=()=>toggle(false);
  panel.querySelector('.dk-play').onclick=play;
  panel.querySelector('.dk-add').onclick=()=>{stop();addToSession()};
  panel.querySelector('.dk-midi').onclick=()=>panel.querySelector('.dk-file').click();
  panel.querySelector('.dk-file').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f)importMidi(f)};
  const bars=panel.querySelector('.dk-bars');bars.value=String(kitState.bars);bars.onchange=()=>{kitState.bars=Number(bars.value);saveKit();drawPattern(null);if(playing){stop();play()}};
  panel.querySelectorAll('.dk-pc').forEach(pc=>pc.addEventListener('pointerdown',()=>{const e=ensureLive();const bus=kitBus(e.ctx,e.master||e.ctx.destination);drumPlay(e.ctx,bus,pc.dataset.piece,e.ctx.currentTime+0.005,0.9);lights(pc.dataset.piece);setTimeout(()=>bus.disconnect(),2500)}));
  panel.addEventListener('keydown',event=>{if(event.key==='Escape'){event.stopPropagation();toggle(false)}});
  makeFloating(panel,panel.querySelector('.dk-top'),'capzule.drumPanel');
  new ResizeObserver(()=>drawPattern(playing?null:null)).observe(panel.querySelector('.dk-pattern'));
  panel.querySelector('.dk-kitsel').onchange=async e=>{const was=!!playing;stop();kitState.kit=e.target.value;saveKit();renderMixer();await renderKitSelect();await ensureKit();if(was)play()};
  renderBrowser();renderMixer();renderKitSelect().then(ensureKit);
 }
 function toggle(force){
  if(!panel)build();const show=force===undefined?panel.hidden:force;panel.hidden=!show;
  if(show){panel.querySelector('.dk-name').textContent=groove.name;panel.querySelector('.dk-bpm').textContent=`${project.bpm} BPM`;requestAnimationFrame(()=>drawPattern(null))}else stop();
 }
 return {toggle,play,stop,addToSession,choose,importMidi,ensureKit,isOpen:()=>!!panel&&!panel.hidden,state:()=>({groove,playing:!!playing,kit:kitState,samples:KitSampler.count()})};
})();

// ⌘B abre la Batería Capzule; la caja de ritmos de 16 pasos sigue en el panel Sonido › Batería.
toggleDrums=function(){DrumUI.toggle()};
document.querySelector('#tab-drums .drum-machine-header')?.insertAdjacentHTML('beforeend','<button type="button" class="channel-button" id="openDrumKit">Abrir Batería Capzule · ⌘B</button>');
document.getElementById('openDrumKit')?.addEventListener('click',()=>DrumUI.toggle(true));
