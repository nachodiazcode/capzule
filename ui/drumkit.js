/* Batería Capzule (⌘B): kit sintetizado por pieza, mezclador por canal (estilo consola de batería), grooves propios o MIDI,
   humanizado, vista del kit que se ilumina al sonar y «Agregar a la sesión» como pista de audio. */
const DG=window.CapzuleGroove;
const KIT_CHANNELS=[
 {id:'kick',name:'Bombo',pieces:['kick'],color:'#ff6b5e'},{id:'snare',name:'Caja',pieces:['snare'],color:'#f2c14e'},
 {id:'hat',name:'Hi-hat',pieces:['hhc','hho'],color:'#7fd3ff'},{id:'toms',name:'Toms',pieces:['tom1','tom2','tom3'],color:'#c59bff'},
 {id:'crash',name:'Crash',pieces:['crash'],color:'#ffd166'},{id:'ride',name:'Ride',pieces:['ride'],color:'#9be37c'},
 {id:'perc',name:'Percusión',pieces:['clap','cowbell','tamb'],color:'#ff8fd0'}
];
const channelOf=piece=>KIT_CHANNELS.find(c=>c.pieces.includes(piece));
const kitNoise=new WeakMap();
function kitNoiseBuffer(ctx){
 if(kitNoise.has(ctx))return kitNoise.get(ctx);
 const b=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate),d=b.getChannelData(0);let s=12345;for(let i=0;i<d.length;i++){s=(s*16807)%2147483647;d[i]=s/2147483647*2-1}
 kitNoise.set(ctx,b);return b;
}
// Motores de síntesis de cajas de ritmo clásicas (sonidos al estilo de cada máquina, sin muestras):
// · Roland TR-707 (1985): golpe seco de 12 bits · Stock Aitken Waterman, Rick Astley, Dead Or Alive, INXS
// · LinnDrum LM-2 (1982): acústica procesada con caja gated · Talk Talk, Bronski Beat, Pet Shop Boys, Queen, New Order
// · Oberheim DMX (1981): seca y dura, aplauso gordo y cencerro · Madonna «Holiday», D Train, Midnight Star, Rockwell
// · Roland CR-78 (1978): análoga, suave, hats de ruido fino · Hall & Oates «I Can't Go For That», Blondie, Depeche Mode temprano
const SYNTH_KITS=[
 {id:'synth',name:'Roland TR-707',credit:'Síntesis estilo Roland TR-707 · SAW, Rick Astley, Dead Or Alive, INXS'},
 {id:'linndrum',name:'LinnDrum LM-2',credit:'Síntesis estilo LinnDrum LM-2 · caja gated de Talk Talk, Bronski Beat, Pet Shop Boys, Queen'},
 {id:'dmx',name:'Oberheim DMX',credit:'Síntesis estilo Oberheim DMX · Madonna «Holiday», D Train, Midnight Star, Rockwell'},
 {id:'cr78',name:'Roland CR-78',credit:'Síntesis estilo Roland CR-78 · Hall & Oates, Blondie, Depeche Mode temprano'}
];
const isSynthKit=id=>id==='tr707'||SYNTH_KITS.some(k=>k.id===id);
function kitHit(ctx,dest,piece,when,vel=1){
 vel=Math.max(0.05,Math.min(1,vel));
 const engine=kitState.kit==='tr707'?'synth':kitState.kit;
 const env=(node,peak,attack,decay)=>{
  node.gain.setValueAtTime(0.0001,when);
  node.gain.exponentialRampToValueAtTime(Math.max(0.0002,peak*vel),when+attack);
  node.gain.exponentialRampToValueAtTime(0.0001,when+attack+decay);
 };
 const noiseSrc=(at,len)=>{const src=ctx.createBufferSource();src.buffer=kitNoiseBuffer(ctx);src.start(at,Math.random()*1.2);src.stop(at+len);return src};
 const click=(freq,q,peak,decay=0.014)=>{
  const src=noiseSrc(when,decay+0.03);
  const f=ctx.createBiquadFilter();f.type='bandpass';f.frequency.value=freq;f.Q.value=q;
  const g=ctx.createGain();env(g,peak,0.0008,decay);
  src.connect(f);f.connect(g);g.connect(dest);
 };
 const noise=(type,freq,q,peak,decay,hp=0,offset=0)=>{
  const t=when+offset,src=noiseSrc(t,decay+0.05);
  const f=ctx.createBiquadFilter();f.type=type;f.frequency.value=freq;f.Q.value=q;
  const g=ctx.createGain();
  g.gain.setValueAtTime(0.0001,t);g.gain.exponentialRampToValueAtTime(Math.max(0.0002,peak*vel),t+0.001);g.gain.exponentialRampToValueAtTime(0.0001,t+0.001+decay);
  let at=f;
  if(hp){const h=ctx.createBiquadFilter();h.type='highpass';h.frequency.value=hp;f.connect(h);at=h}
  src.connect(f);at.connect(g);g.connect(dest);
 };
 const tone=(type,f0,f1,sweep,peak,decay)=>{
  const o=ctx.createOscillator();o.type=type;
  o.frequency.setValueAtTime(f0,when);
  o.frequency.exponentialRampToValueAtTime(f1,when+sweep);
  const g=ctx.createGain();env(g,peak,0.0015,decay);
  o.connect(g);g.connect(dest);
  o.start(when);o.stop(when+decay+0.05);
 };
 const metal=(mult,peak,decay,band,hp)=>{
  const bp=ctx.createBiquadFilter();bp.type='bandpass';bp.frequency.value=band;bp.Q.value=1.1;
  const h=ctx.createBiquadFilter();h.type='highpass';h.frequency.value=hp;
  const g=ctx.createGain();env(g,peak,0.001,decay);
  bp.connect(h);h.connect(g);g.connect(dest);
  for(const f of [212.5,318.2,376.4,524.8,558.1,814.3]){
   const o=ctx.createOscillator();o.type='square';o.frequency.value=f*mult;
   o.connect(bp);o.start(when);o.stop(when+decay+0.05);
  }
 };
 // Reverb «gated» de los 80 (Phil Collins / Hugh Padgham): cola de sala densa que se mantiene y se corta en seco.
 const gated=(freq,peak,hold,q=0.7)=>{
  const src=noiseSrc(when,hold+0.08);
  const f=ctx.createBiquadFilter();f.type='bandpass';f.frequency.value=freq;f.Q.value=q;
  const lp=ctx.createBiquadFilter();lp.type='lowpass';lp.frequency.value=7000;
  const g=ctx.createGain(),p=Math.max(0.0002,peak*vel);
  g.gain.setValueAtTime(0.0001,when);g.gain.linearRampToValueAtTime(p,when+0.012);
  g.gain.linearRampToValueAtTime(p*0.55,when+hold);g.gain.linearRampToValueAtTime(0.0001,when+hold+0.018);
  src.connect(f);f.connect(lp);lp.connect(g);g.connect(dest);
 };
 // Aplauso: varias palmas casi juntas (ráfagas de ruido) y una cola corta de sala.
 const clap=(freq,peak,tail,gaps=[0,0.011,0.023])=>{
  for(const at of gaps)noise('bandpass',freq,1.6,peak,0.009,0,at);
  noise('bandpass',freq,1.1,peak*0.75,tail,0,gaps.at(-1)+0.006);
 };
 // Cencerro: dos ondas cuadradas desafinadas (como el 808/DMX) por un pasabanda.
 const cowbell=(f1,f2,peak,decay,band=2640)=>{
  const bp=ctx.createBiquadFilter();bp.type='bandpass';bp.frequency.value=band;bp.Q.value=1.4;
  const g=ctx.createGain();
  g.gain.setValueAtTime(0.0001,when);g.gain.exponentialRampToValueAtTime(peak*vel,when+0.001);
  g.gain.exponentialRampToValueAtTime(peak*vel*0.35,when+0.03);g.gain.exponentialRampToValueAtTime(0.0001,when+decay);
  bp.connect(g);g.connect(dest);
  for(const f of [f1,f2]){const o=ctx.createOscillator();o.type='square';o.frequency.value=f;o.connect(bp);o.start(when);o.stop(when+decay+0.05)}
 };
 // Pandero: sonajas (ráfagas agudas que chocan) y el brillo que queda.
 const tamb=(band,peak,decay)=>{
  for(const at of [0,0.009,0.017,0.03])noise('bandpass',band,3.2,peak*(at?0.7:1),0.02,0,at);
  noise('highpass',band*1.1,0.8,peak*0.55,decay);
 };

 const kits={
  // Roland TR-707: 12-bit PCM, «thwack» seco y caja corta de Rick Astley
  synth:{
   kick:()=>{tone('sine',260,54,0.042,0.95,0.27);tone('triangle',125,52,0.035,0.48,0.18);click(2400,2.4,0.42,0.014)},
   snare:()=>{tone('triangle',295,205,0.024,0.62,0.11);tone('sine',330,310,0.02,0.28,0.07);click(1900,2.2,0.45,0.012);noise('bandpass',2400,0.85,0.85,0.18,1100);noise('highpass',5200,0.7,0.38,0.14)},
   hhc:()=>{metal(1.85,0.34,0.048,8900,7400);noise('highpass',8200,1.2,0.22,0.042)},
   hho:()=>{metal(1.85,0.32,0.38,8800,7200);noise('highpass',7800,0.8,0.25,0.34)},
   tom1:()=>{tone('sine',310,185,0.05,0.85,0.28);click(1150,2.0,0.32,0.018)},
   tom2:()=>{tone('sine',235,135,0.06,0.88,0.34);click(850,2.0,0.32,0.018)},
   tom3:()=>{tone('sine',165,92,0.07,0.92,0.42);click(580,2.0,0.30,0.02)},
   crash:()=>{metal(1.35,0.26,1.4,6500,4200);noise('highpass',5500,0.65,0.32,1.3)},
   ride:()=>{tone('sine',2650,2580,0.02,0.12,0.85);metal(1.15,0.16,0.95,5800,3900);noise('highpass',8200,0.9,0.10,0.45)},
   clap:()=>clap(1250,0.95,0.16),
   cowbell:()=>cowbell(560,835,0.42,0.32,2400),
   tamb:()=>tamb(7600,0.5,0.2)
  },
  // LinnDrum LM-2: 28 kHz acústico, bombo profundo, caja leñosa con gated reverb (Talk Talk, Bronski Beat, Queen)
  linndrum:{
   kick:()=>{tone('sine',220,48,0.052,1.05,0.32);tone('triangle',110,46,0.04,0.52,0.22);click(1750,2.1,0.36,0.016)},
   snare:()=>{tone('triangle',320,225,0.028,0.68,0.13);tone('sine',360,340,0.02,0.26,0.08);click(1750,2.0,0.42,0.014);noise('bandpass',1850,1.1,0.88,0.22,950);noise('highpass',3800,0.8,0.42,0.16);gated(1700,0.32,0.26)},
   hhc:()=>{metal(1.65,0.32,0.052,7800,6600);noise('highpass',7600,1.1,0.22,0.045)},
   hho:()=>{metal(1.65,0.30,0.42,7600,6400);noise('highpass',7200,0.8,0.26,0.38)},
   tom1:()=>{tone('sine',280,155,0.055,0.88,0.32);click(1100,1.9,0.30,0.02);gated(900,0.12,0.2)},
   tom2:()=>{tone('sine',205,115,0.065,0.92,0.38);click(800,1.9,0.30,0.02);gated(700,0.12,0.22)},
   tom3:()=>{tone('sine',145,78,0.075,0.96,0.46);click(520,1.9,0.28,0.022);gated(500,0.12,0.24)},
   crash:()=>{metal(1.25,0.28,1.6,5800,3800);noise('highpass',4800,0.65,0.34,1.4)},
   ride:()=>{tone('sine',2500,2420,0.025,0.14,0.9);metal(1.1,0.16,0.98,5400,3600);noise('highpass',7600,0.85,0.11,0.5)},
   clap:()=>{clap(1050,0.9,0.2,[0,0.013,0.026,0.034]);gated(1300,0.18,0.22)},
   cowbell:()=>cowbell(587,870,0.36,0.28,2800),
   tamb:()=>tamb(8200,0.48,0.24)
  },
  // Oberheim DMX: golpe duro y seco, caja con cuerpo y gated corto, aplauso gordo (Madonna, D Train, Midnight Star)
  dmx:{
   kick:()=>{tone('sine',190,50,0.03,1.1,0.36);tone('sine',95,48,0.06,0.45,0.28);click(3000,1.8,0.3,0.01)},
   snare:()=>{tone('triangle',265,190,0.022,0.78,0.12);click(2200,1.6,0.5,0.01);noise('bandpass',1800,0.9,0.95,0.2,800);noise('highpass',4500,0.7,0.3,0.12);gated(1600,0.22,0.17)},
   hhc:()=>{metal(1.55,0.36,0.04,8200,6800);noise('highpass',9000,1.4,0.18,0.035)},
   hho:()=>{metal(1.55,0.34,0.32,8000,6600);noise('highpass',8200,0.9,0.22,0.3)},
   tom1:()=>{tone('sine',330,170,0.07,0.92,0.3);click(1300,1.8,0.25,0.016)},
   tom2:()=>{tone('sine',240,120,0.08,0.95,0.36);click(900,1.8,0.25,0.016)},
   tom3:()=>{tone('sine',170,82,0.09,1.0,0.44);click(600,1.8,0.25,0.018)},
   crash:()=>{metal(1.3,0.28,1.5,6000,4000);noise('highpass',5200,0.6,0.36,1.35)},
   ride:()=>{tone('sine',2300,2250,0.02,0.16,0.8);metal(1.05,0.18,0.9,5200,3500);noise('highpass',7800,0.9,0.1,0.4)},
   clap:()=>clap(1150,1.05,0.22,[0,0.01,0.021,0.03]),
   cowbell:()=>cowbell(540,800,0.5,0.4,2500),
   tamb:()=>tamb(7200,0.55,0.22)
  },
  // Roland CR-78: análoga, bombo «tok» redondo sin clic, caja delgada, hats de ruido fino, sin metal
  cr78:{
   kick:()=>{tone('sine',95,58,0.03,0.95,0.2)},
   snare:()=>{tone('sine',360,320,0.02,0.45,0.07);tone('sine',190,180,0.02,0.25,0.06);noise('bandpass',3200,0.9,0.45,0.1,1500)},
   hhc:()=>{noise('highpass',9500,1.2,0.42,0.03)},
   hho:()=>{noise('highpass',8600,0.9,0.38,0.24)},
   tom1:()=>{tone('sine',260,240,0.06,0.75,0.22)},
   tom2:()=>{tone('sine',190,175,0.06,0.78,0.26)},
   tom3:()=>{tone('sine',130,120,0.07,0.8,0.3)},
   crash:()=>{noise('highpass',6200,0.6,0.4,1.1);noise('bandpass',9000,1.4,0.2,0.6)},
   ride:()=>{noise('bandpass',7500,2.2,0.32,0.55);tone('sine',3200,3150,0.02,0.06,0.4)},
   clap:()=>clap(1400,0.7,0.1,[0,0.008,0.016]),
   cowbell:()=>cowbell(800,1140,0.34,0.2,3000),
   tamb:()=>tamb(9000,0.42,0.16)
  }
 };
 (kits[engine]||kits.synth)[piece]?.();
}
// Mezclador del kit: un canal por grupo (nivel, mute, solo, paneo) más una sala compartida y el master.
// Micrófonos de ambiente de los kits grabados (los directos van por el canal de cada pieza). −60 dB = apagado, no se carga.
const KIT_MICS=[{id:'OH',name:'Overheads',def:-2},{id:'CR',name:'Sala cercana',def:-7},{id:'FR',name:'Sala lejana',def:-14},{id:'MS',name:'Mid-Side',def:-60},{id:'CH',name:'OH abiertos',def:-60}];
const KIT_DEFAULT={kit:'synth',mics:Object.fromEntries(KIT_MICS.map(m=>[m.id,m.def])),rr:6,levels:{kick:0,snare:0,hat:-4,toms:-2,crash:-6,ride:-6,perc:-3},pans:{kick:0,snare:0,hat:-0.35,toms:0.15,crash:-0.4,ride:0.45,perc:0.25},mute:{},solo:{},room:22,master:-3,bars:4,humanVel:20,humanTime:6};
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
 const sampled=!isSynthKit(kitState.kit),mics={};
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
 if(!isSynthKit(kitState.kit)&&KitSampler.hit(ctx,bus,piece,when,vel))return;
 kitHit(ctx,bus.input(piece),piece,when,vel);
}

const EMPTY_GROOVE={id:'empty',name:'Ritmo nuevo',style:'Mis ritmos',beats:4,hits:[]};

const DrumUI=(()=>{
 let panel=null,groove=DG.GROOVES[0]||structuredClone(EMPTY_GROOVE),playing=null,raf=0,mine=[],liveBus=null,liveBusTimer=null;
 try{mine=JSON.parse(localStorage.getItem('capzule.grooves')||'[]')}catch{}
 const all=()=>[...DG.GROOVES,...mine];
 const hitsFor=(seed=3)=>DG.humanize(DG.arrange(groove,kitState.bars),{velocity:kitState.humanVel,timing:kitState.humanTime,bpm:project.bpm,seed});

 function getLiveBus(ctx,dest){
  if(liveBus){
   clearTimeout(liveBusTimer);
   liveBusTimer=setTimeout(()=>{try{liveBus.disconnect()}catch{};liveBus=null},3500);
   return liveBus;
  }
  liveBus=kitBus(ctx,dest);
  liveBusTimer=setTimeout(()=>{try{liveBus.disconnect()}catch{};liveBus=null},3500);
  return liveBus;
 }

 function trigger(piece,vel=0.88){
  if(!piece)return;
  const e=ensureLive();e.ctx.resume?.();
  const bus=getLiveBus(e.ctx,e.master||e.ctx.destination);
  drumPlay(e.ctx,bus,piece,e.ctx.currentTime+0.003,vel);
  lights(piece);
 }

 // Vista del kit desde arriba (SVG): cada pieza tiene su tecla asignada para tocar en vivo o hacer clic.
 const kitSvg=`<svg class="dk-kit" viewBox="0 0 520 300" role="img" aria-label="Batería vista desde arriba; haz clic en una pieza o toca con el teclado para escucharla">
  <defs><radialGradient id="dkHead" cx="45%" cy="40%"><stop offset="0" stop-color="#fbfaf6"/><stop offset=".75" stop-color="#e7e2d6"/><stop offset="1" stop-color="#c9c2b2"/></radialGradient>
  <radialGradient id="dkCym" cx="45%" cy="40%"><stop offset="0" stop-color="#ffe7a3"/><stop offset=".35" stop-color="#d9a84a"/><stop offset=".7" stop-color="#b8862f"/><stop offset="1" stop-color="#7d5a1d"/></radialGradient>
  <radialGradient id="dkKick" cx="50%" cy="45%"><stop offset="0" stop-color="#262a30"/><stop offset="1" stop-color="#0c0e11"/></radialGradient></defs>
  <g data-piece="crash" class="dk-pc cym"><circle cx="118" cy="62" r="56" fill="url(#dkCym)"/><circle cx="118" cy="62" r="8" fill="#5b4316"/><rect x="105" y="78" width="26" height="18" rx="4" class="dk-kbg"/><text x="118" y="91" class="dk-ktext">Y</text></g>
  <g data-piece="ride" class="dk-pc cym"><circle cx="420" cy="78" r="64" fill="url(#dkCym)"/><circle cx="420" cy="78" r="15" fill="#c79a43" stroke="#7d5a1d"/><rect x="408" y="102" width="24" height="18" rx="4" class="dk-kbg"/><text x="420" y="115" class="dk-ktext">I</text></g>
  <g data-piece="kick" class="dk-pc"><rect x="196" y="176" width="128" height="104" rx="12" fill="url(#dkKick)" stroke="#9aa1a8" stroke-width="5"/><circle cx="260" cy="228" r="20" fill="#e7e2d6" opacity=".9"/><rect x="247" y="219" width="26" height="18" rx="4" class="dk-kbg dk-kbg-dark"/><text x="260" y="232" class="dk-ktext dk-ktext-dark">K</text><text x="260" y="268" class="dk-logo">CAPZULE</text></g>
  <g data-piece="tom1" class="dk-pc"><circle cx="218" cy="118" r="38" fill="url(#dkHead)" stroke="#9aa1a8" stroke-width="5"/><rect x="206" y="109" width="24" height="18" rx="4" class="dk-kbg"/><text x="218" y="122" class="dk-ktext">U</text></g>
  <g data-piece="tom2" class="dk-pc"><circle cx="304" cy="114" r="42" fill="url(#dkHead)" stroke="#9aa1a8" stroke-width="5"/><rect x="292" y="105" width="24" height="18" rx="4" class="dk-kbg"/><text x="304" y="118" class="dk-ktext">T</text></g>
  <g data-piece="tom3" class="dk-pc"><circle cx="388" cy="214" r="54" fill="url(#dkHead)" stroke="#9aa1a8" stroke-width="5"/><rect x="372" y="205" width="32" height="18" rx="4" class="dk-kbg"/><text x="388" y="218" class="dk-ktext">N / M</text></g>
  <g data-piece="snare" class="dk-pc"><circle cx="146" cy="196" r="44" fill="url(#dkHead)" stroke="#c9ced3" stroke-width="6"/><path d="M114 196h64" stroke="#0003" stroke-dasharray="3 3"/><rect x="131" y="187" width="30" height="18" rx="4" class="dk-kbg"/><text x="146" y="200" class="dk-ktext">L / J</text></g>
  <g data-piece="hhc" class="dk-pc cym"><circle cx="58" cy="168" r="44" fill="url(#dkCym)"/><circle cx="58" cy="168" r="6" fill="#5b4316"/><rect x="40" y="184" width="36" height="18" rx="4" class="dk-kbg"/><text x="58" y="197" class="dk-ktext">H (O)</text></g>
  <g data-piece="clap" class="dk-pc"><rect x="30" y="240" width="64" height="44" rx="9" fill="#24282f" stroke="#ff8fd0" stroke-width="3"/><text x="62" y="256" class="dk-logo" style="fill:#ff8fd0">CLAP</text><rect x="50" y="262" width="24" height="18" rx="4" class="dk-kbg"/><text x="62" y="275" class="dk-ktext">C</text></g>
  <g data-piece="cowbell" class="dk-pc"><path d="M466 132 L492 132 L500 182 L458 182 Z" fill="url(#dkCym)" stroke="#7d5a1d" stroke-width="2"/><rect x="467" y="150" width="24" height="18" rx="4" class="dk-kbg"/><text x="479" y="163" class="dk-ktext">V</text></g>
  <g data-piece="tamb" class="dk-pc"><circle cx="478" cy="248" r="27" fill="url(#dkHead)" stroke="#b8862f" stroke-width="6" stroke-dasharray="5 4"/><rect x="466" y="239" width="24" height="18" rx="4" class="dk-kbg"/><text x="478" y="252" class="dk-ktext">G</text></g>
 </svg>`;
 function lights(piece){const p=piece==='hho'?'hhc':piece;const el=panel?.querySelector(`.dk-pc[data-piece="${p}"]`);if(!el)return;el.classList.remove('hit');void el.getBoundingClientRect();el.classList.add('hit')};

 // Patrón: una fila por pieza, golpes con su fuerza y el cabezal mientras suena.
 function drawPattern(beatNow){
  const canvas=panel.querySelector('.dk-pattern');const ratio=devicePixelRatio||1,w=canvas.clientWidth,h=canvas.clientHeight;if(!w)return;
  if(canvas.width!==Math.round(w*ratio)){canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio)}
  const light=document.body?.dataset?.studioTheme==='claro';
  const pen=canvas.getContext('2d');pen.setTransform(ratio,0,0,ratio,0,0);pen.fillStyle=light?'#f4f7fb':'#0d0f12';pen.fillRect(0,0,w,h);
  const rows=DG.PIECES,left=92,rowH=(h-8)/rows.length,total=kitState.bars*4,x=b=>left+b/total*(w-left-8);
  for(let b=0;b<=total;b++){pen.fillStyle=light?(b%4===0?'#0f172a24':'#0f172a0c'):(b%4===0?'#ffffff22':'#ffffff0a');pen.fillRect(Math.round(x(b)),4,1,h-8)}
  pen.font='600 10px Capzule Ubuntu, sans-serif';pen.textBaseline='middle';
  rows.forEach((p,i)=>{const y=4+i*rowH;pen.fillStyle=light?(i%2?'#0f172a07':'transparent'):(i%2?'#ffffff05':'#ffffff02');pen.fillRect(0,y,w,rowH);pen.fillStyle=light?'#334155':'#9aa4ae';pen.fillText(p.name,8,y+rowH/2)});
  for(const hit of hitsFor()){const i=rows.findIndex(p=>p.id===hit.piece),c=channelOf(hit.piece).color,y=4+i*rowH;pen.globalAlpha=0.35+hit.vel*0.65;pen.fillStyle=c;pen.fillRect(x(hit.beat),y+rowH*(1-hit.vel)*0.5+1,Math.max(3,(w-left)/total/6),Math.max(3,rowH*hit.vel-2))}
  pen.globalAlpha=1;
  if(beatNow!=null){const px=x(beatNow%total);pen.fillStyle=light?'#0f6cbd':'#fff';pen.fillRect(px,0,1.5,h)}
 }
 function stop(){if(!playing)return;clearInterval(playing.timer);const p=playing;playing=null;setTimeout(()=>p.bus.disconnect(),2500);panel.querySelector('.dk-play').textContent='▶ Escuchar';panel.querySelector('.dk-play').classList.remove('on');drawPattern(null)}
 async function play(){
  if(playing){stop();return}
  // El editor de batería es independiente de la grabación por pistas: si la sesión está sonando, se detiene.
  if(typeof T!=='undefined'&&(T.playing||T.recording))stopTransport(true);
  if(!isSynthKit(kitState.kit)&&!KitSampler.ready())await ensureKit();
  const e=ensureLive();e.ctx.resume?.();const ctx=e.ctx,bus=kitBus(ctx,e.master||ctx.destination),spb=60/project.bpm,total=kitState.bars*4,hits=hitsFor();
  const start=ctx.currentTime+0.08;playing={bus,start,next:0,loop:0,queue:[]};
  const schedule=()=>{const until=ctx.currentTime+0.2;
   while(true){const h=hits[playing.next],at=start+(playing.loop*total+(h?.beat??0))*spb;if(!h||at>until)break;drumPlay(ctx,bus,h.piece,Math.max(ctx.currentTime,at),h.vel);playing.queue.push({at,piece:h.piece});playing.next++;if(playing.next>=hits.length){playing.next=0;playing.loop++}}};
  schedule();playing.timer=setInterval(schedule,40);
  panel.querySelector('.dk-play').textContent='■ Detener';panel.querySelector('.dk-play').classList.add('on');
  const tick=()=>{if(!playing)return;const now=ctx.currentTime;while(playing.queue.length&&playing.queue[0].at<=now)lights(playing.queue.shift().piece);drawPattern((now-start)/spb);requestAnimationFrame(tick)};requestAnimationFrame(tick);
 }
 // Agregar a la sesión: graba el groove humanizado para la duración solicitada (o compases).
 async function addToSession(barsParam,explicitSeconds){
  const spb=60/project.bpm,secondsPerBar=4*spb;
  const bars=barsParam||kitState.bars;
  const seconds=explicitSeconds||(bars*secondsPerBar);
  const actualBars=Math.max(1,Math.ceil(seconds/secondsPerBar));
  const hits=DG.humanize(DG.arrange(groove,actualBars),{velocity:kitState.humanVel,timing:kitState.humanTime,bpm:project.bpm,seed:Date.now()%9973});
  const rate=48000;
  const ctx=new OfflineAudioContext(2,Math.ceil((seconds+2)*rate),rate),bus=kitBus(ctx,ctx.destination);
  if(!isSynthKit(kitState.kit))await ensureKit();
  for(const h of hits)if(h.beat*spb<=seconds+0.05)drumPlay(ctx,bus,h.piece,h.beat*spb,h.vel);
  const buffer=await ctx.startRendering(),bufferId=nextId('b');buffers.set(bufferId,buffer);peakOf(bufferId);
  const track=makeTrack(`Batería · ${groove.name}`.slice(0,32));project.tracks.push(track);
  track.clips.push({id:nextId('c'),kind:'audio',bufferId,start:ui.playBeat,offset:0,dur:seconds+0.5,gainDb:0,muted:false,name:groove.name,take:null});
  ui.selTrack=project.tracks.length-1;if(A)syncEngine(A);commit('agregar batería');refreshAll();reschedule();
  const durLabel=seconds>=60?`${(seconds/60).toFixed(1)} min`:`${Math.round(seconds)} s`;
  status(`Batería agregada: ${groove.name}, ${durLabel} (${actualBars} compases a ${project.bpm} BPM). ⌘Z para deshacer.`);
  return track;
 }
 function promptAddDuration(){
  const spb=60/project.bpm,secondsPerBar=4*spb;
  let dlg=panel.querySelector('#dkDurationDialog');
  if(!dlg){
   dlg=document.createElement('dialog');dlg.id='dkDurationDialog';dlg.className='dk-dialog';panel.appendChild(dlg);
  }
  const curSec=Math.round(kitState.bars*secondsPerBar);
  dlg.innerHTML=`<div class="dk-dialog-box">
   <div class="dk-dialog-top">
    <h4>⏱️ Duración de la batería en la pista</h4>
    <button type="button" class="dk-dialog-close" aria-label="Cerrar">×</button>
   </div>
   <p class="dk-dialog-desc">Elige cuánto tiempo quieres agregar de este ritmo (${project.bpm} BPM):</p>
   <div class="dk-dur-grid">
    <button type="button" class="dk-dur-opt" data-sec="30"><span>30 segundos</span><small>Media vuelta</small></button>
    <button type="button" class="dk-dur-opt dk-dur-rec" data-sec="60"><span>1 minuto</span><small>⭐ Recomendado</small></button>
    <button type="button" class="dk-dur-opt" data-sec="120"><span>2 minutos</span><small>Tema corto</small></button>
    <button type="button" class="dk-dur-opt" data-sec="180"><span>3 minutos</span><small>Canción estándar</small></button>
    <button type="button" class="dk-dur-opt" data-sec="240"><span>4 minutos</span><small>Tema largo</small></button>
    <button type="button" class="dk-dur-opt" data-bars="${kitState.bars}"><span>${kitState.bars} compases</span><small>${curSec} s actuales</small></button>
   </div>
   <div class="dk-dur-custom">
    <label>Personalizado: <input type="number" id="dkCustomInput" min="5" max="900" step="5" value="60"> seg</label>
    <button type="button" id="dkCustomConfirm" class="dk-btn-accent">Agregar</button>
   </div>
  </div>`;
  dlg.querySelector('.dk-dialog-close').onclick=()=>dlg.close();
  dlg.querySelectorAll('.dk-dur-opt').forEach(btn=>{
   btn.onclick=async()=>{
    dlg.close();stop();
    if(btn.dataset.bars){
     const b=Number(btn.dataset.bars);await addToSession(b,b*secondsPerBar);
    }else{
     const s=Number(btn.dataset.sec),b=Math.max(1,Math.ceil(s/secondsPerBar));await addToSession(b,s);
    }
   };
  });
  dlg.querySelector('#dkCustomConfirm').onclick=async()=>{
   const s=Math.max(5,Number(dlg.querySelector('#dkCustomInput').value)||60),b=Math.max(1,Math.ceil(s/secondsPerBar));
   dlg.close();stop();await addToSession(b,s);
  };
  dlg.showModal();
 }
 // Carga el kit grabado (con avance en la barra); vuelve al sintetizado si no está instalado.
 async function ensureKit(){
  if(isSynthKit(kitState.kit))return true;
  const pill=panel?.querySelector('.dk-loading');
  try{await KitSampler.load(kitState.kit,(done,total)=>{if(pill){pill.hidden=done>=total;pill.textContent=`Cargando muestras ${total?Math.round(done/total*100):100} %`}});
   const credit=panel?.querySelector('.dk-credit');if(credit)credit.textContent=`Muestras: ${KitSampler.info().credit}`;return true}
  catch(error){status(`Kit grabado no disponible (${error.message}); suena el kit sintetizado`,true);kitState.kit='synth';saveKit();renderKitSelect();renderMixer();return false}
 }
 async function renderKitSelect(){
  const select=panel.querySelector('.dk-kitsel');let list=[];try{list=await (await fetch('kits/index.json')).json()}catch{}
  if(kitState.kit==='tr707')kitState.kit='synth';
  select.innerHTML=`<optgroup label="Cajas de ritmo (sintetizadas)">`+SYNTH_KITS.map(k=>`<option value="${k.id}">${escapeHtml(k.name)}</option>`).join('')+`</optgroup>`+(list.length?`<optgroup label="Kits grabados">`:'')+list.map(k=>`<option value="${k.id}"${k.installed?'':' disabled'}>${escapeHtml(k.name)}${k.installed?' · grabado':' (no instalado)'}</option>`).join('')+(list.length?`</optgroup>`:'');
  select.value=isSynthKit(kitState.kit)||list.some(k=>k.id===kitState.kit&&k.installed)?kitState.kit:'synth';kitState.kit=select.value;
  const synthKit=SYNTH_KITS.find(k=>k.id===kitState.kit);
  panel.querySelector('.dk-credit').textContent=synthKit?synthKit.credit:`Muestras: ${list.find(k=>k.id===kitState.kit)?.credit||''}`;
 }
 async function importMidi(file){
  try{const g=DG.midiToGroove(DG.parseMidi(await file.arrayBuffer()),file.name.replace(/\.midi?$/i,''));if(!g.hits.length)throw Error('no trae notas de batería (canal General MIDI)');
   mine=[g,...mine.filter(x=>x.name!==g.name)].slice(0,30);try{localStorage.setItem('capzule.grooves',JSON.stringify(mine))}catch{}
   choose(g.id);status(`Groove MIDI «${g.name}»: ${g.hits.length} golpes${g.unmapped?`, ${g.unmapped} notas sin pieza`:''}${g.bpm?` · grabado a ${g.bpm} BPM`:''}`);
  }catch(error){status(`No se pudo leer el MIDI: ${error.message}`,true)}
 }
 function choose(id){
  let g=all().find(x=>x.id===id);
  if(!g&&id==='rock8')g={id:'rock8',name:'Ritmo base',style:'Mis ritmos',beats:4,hits:[{beat:0,piece:'kick',vel:1},{beat:1,piece:'snare',vel:1},{beat:2,piece:'kick',vel:1},{beat:3,piece:'snare',vel:1}]};
  if(!g)return;const was=!!playing;stop();groove=g;renderBrowser();panel.querySelector('.dk-name').textContent=g.name;drawPattern(null);if(was)play();
 }
 function renderBrowser(){
  const list=panel.querySelector('.dk-browser'),styles=new Map();
  const items=all();
  if(!items.length){
   list.innerHTML=`<div class="dk-browser-empty"><h4 style="margin:14px 8px 8px;color:#b9c8d2;font-size:10px">MIS RITMOS</h4><p style="padding:8px 10px;color:#7d868f;font-size:11px;line-height:1.4">Sin ritmos aún.<br>Abre un archivo MIDI o toca tu batería con el teclado para crear el tuyo.</p></div>`;
   return;
  }
  for(const g of items){if(!styles.has(g.style))styles.set(g.style,[]);styles.get(g.style).push(g)}
  list.innerHTML=[...styles].map(([style,itms])=>`<h4>${escapeHtml(style==='MIDI'?'Mis MIDI':style)}</h4>`+itms.map(g=>`<button type="button" class="dk-groove${g.id===groove.id?' on':''}" data-id="${g.id}"><span>${escapeHtml(g.name)}</span><small>${g.beats/4} ${g.beats/4===1?'compás':'compases'}</small></button>`).join('')).join('');
  list.querySelectorAll('.dk-groove').forEach(b=>b.onclick=()=>choose(b.dataset.id));
 }
 // Canal del mezclador: fader vertical, paneo, mute y solo (como una consola de batería).
 function renderMixer(){
  const box=panel.querySelector('.dk-mixer');
  box.innerHTML=KIT_CHANNELS.map(c=>`<div class="dk-strip" style="--c:${c.color}" data-ch="${c.id}"><span class="dk-strip-name">${c.name}</span><input type="range" class="dk-pan" min="-1" max="1" step="0.05" value="${kitState.pans[c.id]??0}" aria-label="Paneo ${c.name}"><input type="range" class="dk-fader" min="-30" max="6" step="0.5" value="${kitState.levels[c.id]??0}" aria-label="Nivel ${c.name}"><output>${(kitState.levels[c.id]??0).toFixed(1)}</output><div class="dk-ms"><button type="button" class="dk-m${kitState.mute[c.id]?' on':''}">M</button><button type="button" class="dk-s${kitState.solo[c.id]?' on':''}">S</button></div></div>`).join('')
   +`<div class="dk-strip dk-human" style="--c:#ff9f43"><span class="dk-strip-name">Humanizar</span><div class="dk-human-pair"><label><input type="range" class="dk-hv" min="0" max="100" step="1" value="${kitState.humanVel}" aria-label="Variación de fuerza"><span>Fuerza</span></label><label><input type="range" class="dk-ht" min="0" max="25" step="1" value="${kitState.humanTime}" aria-label="Variación de tiempo"><span>Tiempo</span></label></div><output class="dk-human-out">${kitState.humanVel}% · ${kitState.humanTime} ms</output></div>`
   +(isSynthKit(kitState.kit)?`<div class="dk-strip dk-room" style="--c:#8fb4ff"><span class="dk-strip-name">Sala</span><input type="range" class="dk-roomk" min="0" max="100" step="1" value="${kitState.room}" aria-label="Sala"><output>${kitState.room}%</output></div>`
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
   <div class="dk-main"><nav class="dk-browser" aria-label="Grooves"></nav><div class="dk-stage"><div class="dk-stage-heading"><span>KIT · VISTA SUPERIOR</span><span>⌨️ Teclado en vivo: <b>K</b> Bombo · <b>L/J</b> Caja · <b>H</b> Hat · <b>O</b> Hat Abierto · <b>Y</b> Crash · <b>I</b> Ride · <b>U/T/N</b> Toms · <b>C</b> Aplauso · <b>V</b> Cencerro · <b>G</b> Pandero</span></div>${kitSvg}<div class="dk-pattern-heading"><span>PATRÓN / VELOCIDAD</span><span>Sincronizado con la sesión</span></div><canvas class="dk-pattern" role="img" aria-label="Patrón del groove por pieza"></canvas></div></div>
   <div class="dk-mixer" aria-label="Mezclador del kit"></div><footer class="dk-credit"></footer>`;
  document.body.append(panel);
  panel.querySelector('.dk-close').onclick=()=>toggle(false);
  panel.querySelector('.dk-play').onclick=e=>{e.currentTarget.blur();play()};
  panel.querySelector('.dk-play').addEventListener('mousedown',e=>e.preventDefault());
  panel.querySelector('.dk-add').onclick=()=>{stop();promptAddDuration()};
  panel.querySelector('.dk-midi').onclick=()=>panel.querySelector('.dk-file').click();
  panel.querySelector('.dk-file').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f)importMidi(f)};
  const bars=panel.querySelector('.dk-bars');bars.value=String(kitState.bars);bars.onchange=()=>{kitState.bars=Number(bars.value);saveKit();drawPattern(null);if(playing){stop();play()}};
  panel.querySelectorAll('.dk-pc').forEach(pc=>pc.addEventListener('pointerdown',e=>{e.preventDefault();trigger(pc.dataset.piece,0.9)}));
  panel.addEventListener('keydown',event=>{if(event.key==='Escape'){event.stopPropagation();toggle(false)}});
  window.addEventListener('keydown',event=>{
   if(!panel||panel.hidden)return;
   if(event.repeat)return;
   if(event.metaKey||event.ctrlKey||event.altKey)return;
   if(event.target.closest?.('input,textarea,select,[contenteditable]'))return;
   if(event.key==='Escape'){event.stopPropagation();toggle(false);return}
   if(event.code==='Space'){event.preventDefault();event.stopPropagation();play();return}
   const key=event.key.toLowerCase(),piece=DG.KEY_MAP?.[key];
   if(piece){
    event.preventDefault();event.stopPropagation();
    const vel=event.shiftKey?1.0:0.88;
    trigger(piece,vel);
   }
  },true);
  makeFloating(panel,panel.querySelector('.dk-top'),'capzule.drumPanel');
  new ResizeObserver(()=>drawPattern(playing?null:null)).observe(panel.querySelector('.dk-pattern'));
  window.addEventListener('capzule:themechange',()=>{if(panel&&!panel.hidden&&!playing)drawPattern(null)});
  panel.querySelector('.dk-kitsel').onchange=async e=>{const was=!!playing;stop();kitState.kit=e.target.value;saveKit();renderMixer();await renderKitSelect();await ensureKit();if(was)play()};
  renderBrowser();renderMixer();renderKitSelect().then(ensureKit);
 }
 function toggle(force){
  if(!panel)build();const show=force===undefined?panel.hidden:force;panel.hidden=!show;
  if(show){panel.querySelector('.dk-name').textContent=groove.name;panel.querySelector('.dk-bpm').textContent=`${project.bpm} BPM`;requestAnimationFrame(()=>drawPattern(null))}else stop();
 }
 return {toggle,play,stop,addToSession,choose,importMidi,ensureKit,isOpen:()=>!!panel&&!panel.hidden,state:()=>({groove,playing:!!playing,kit:kitState,samples:KitSampler.count()})};
})();

// La sesión (grabar por pistas) y el editor de batería nunca suenan a la vez: al dar ▶ en la sesión se detiene la batería.
if(typeof playFrom==='function'){const sessionPlayFrom=playFrom;playFrom=function(...args){DrumUI.stop();return sessionPlayFrom.apply(this,args)}}
// ⌘B abre la Batería Capzule; la caja de ritmos de 16 pasos sigue en el panel Sonido › Batería.
toggleDrums=function(){DrumUI.toggle()};
document.querySelector('#tab-drums .drum-machine-header')?.insertAdjacentHTML('beforeend','<button type="button" class="channel-button" id="openDrumKit">Abrir Batería Capzule · ⌘B</button>');
document.getElementById('openDrumKit')?.addEventListener('click',()=>DrumUI.toggle(true));
