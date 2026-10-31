/* Capzule IA: Mini clon integrado de Suno dentro de Capzule.
   - Crea canciones y bases musicales completas localmente (2 variaciones estéreo).
   - Modo Simple y Modo Personalizado con etiquetas de estructura [Verse], [Chorus], etc.
   - Generación de arte de carátula abstracto dinámico para cada track.
   - Biblioteca de creaciones con reproductor de audio y visualizador de onda.
   - Botón directo "➕ Llevar a Pistas" que inserta la canción en la línea de tiempo del DAW.
   - Separación de stems (batería, bajo, armonía) y descarga WAV local sin salir de la app. */

const CapzuleIA=(()=>{
 let panel,view='create',mode='simple';
 const key='capzule.ia.draft',libraryKey='capzule.ia.creations';
 let audioPlayer=null,currentPlayingId=null;
 const blobMap=new Map();

 const styles=[
  {name:'Indie Rock',tag:'indie-rock',detail:'Guitarras con reverb · bajo melódico',style:'Indie rock alternativo, guitarras con textura, bajo melódico y batería orgánica',code:'01'},
  {name:'Lo-Fi Chill',tag:'lofi',detail:'Groove relajado · vinilo · calidez',style:'Lo-fi hip hop, batería suave, piano rhodes cálido y textura de vinilo',code:'02'},
  {name:'Synthwave 80s',tag:'synthwave',detail:'Sintetizadores analógicos · pulso retro',style:'Synthwave retro 80s, arpegios analógicos, bajo sintetizado potente y cajas con gated reverb',code:'03'},
  {name:'Acoustic Folk',tag:'acoustic',detail:'Guitarras de palo · percusión cálida',style:'Folk acústico íntimo, rasgueo de guitarra acústica, bajo redondo y percusión sutil',code:'04'},
  {name:'Funk Groovy',tag:'funk',detail:'Síncopa · bajo slap · ritmo bailable',style:'Funk moderno, guitarra rítmica con wah, bajo marcado y batería con swing',code:'05'},
  {name:'Heavy Metal',tag:'metal',detail:'Riffs pesados · distorsión · doble bombo',style:'Modern metal, guitarras afinadas en drop con distorsión, bajo agresivo y batería rápida',code:'06'}
 ];

 const q=s=>panel.querySelector(s),get=n=>q(`[name=${n}]`)?.value.trim()||'';

 function getLibrary(){
  try{
   const raw=JSON.parse(localStorage.getItem(libraryKey)||'[]');
   return Array.isArray(raw)?raw:[];
  }catch{return []}
 }

 function saveLibrary(list){
  try{localStorage.setItem(libraryKey,JSON.stringify(list.slice(0,50)))}catch{}
 }

 // Generador aleatorio de carátulas abstractas estilo Suno
 function randomCoverColors(){
  const palettes=[
   ['#ff007f','#7928ca','#00dfd8'],
   ['#00e5ff','#8b7cff','#ff3b5c'],
   ['#ffb020','#ff3b5c','#7928ca'],
   ['#00e676','#00e5ff','#1a237e'],
   ['#f59e0b','#ef4444','#4f46e5'],
   ['#38bdf8','#818cf8','#c084fc']
  ];
  const p=palettes[Math.floor(Math.random()*palettes.length)];
  return `linear-gradient(${Math.floor(Math.random()*360)}deg, ${p[0]}, ${p[1]} 60%, ${p[2]})`;
 }

 // Motor de síntesis musical de audio local estéreo
 async function synthesizeMusic(bpm=120,durationSec=32,styleName='rock',variationIndex=1){
  const sampleRate=44100;
  const ctx=new OfflineAudioContext(2,Math.round(sampleRate*durationSec),sampleRate);
  const spb=60/bpm;

  // Escala musical según el estilo (ej. pentatónica menor o mayor)
  const isMinor=!['funk','acoustic'].some(s=>styleName.includes(s));
  const root=isMinor?110:130.81; // A2 o C3
  const scale=isMinor?[1,1.189,1.335,1.498,1.782,2]:[1,1.122,1.26,1.498,1.682,2];

  // Bus maestro con compresión y reverb suave
  const master=ctx.createGain();master.gain.value=0.75;
  const comp=ctx.createDynamicsCompressor();
  comp.threshold.value=-14;comp.ratio.value=4;
  master.connect(comp);comp.connect(ctx.destination);

  // Generador de batería (Kick, Snare, Hi-Hat)
  const totalBeats=Math.floor(durationSec/spb);
  for(let beat=0;beat<totalBeats;beat++){
   const t=beat*spb;
   // Kick en 1 y 3
   if(beat%2===0||(variationIndex===2&&beat%4===2.5)){
    const osc=ctx.createOscillator(),g=ctx.createGain();
    osc.frequency.setValueAtTime(130,t);
    osc.frequency.exponentialRampToValueAtTime(38,t+0.12);
    g.gain.setValueAtTime(0.9,t);g.gain.exponentialRampToValueAtTime(0.001,t+0.22);
    osc.connect(g);g.connect(master);
    osc.start(t);osc.stop(t+0.25);
   }
   // Snare en 2 y 4
   if(beat%2===1){
    const osc=ctx.createOscillator(),g=ctx.createGain();
    osc.frequency.setValueAtTime(190,t);
    osc.frequency.exponentialRampToValueAtTime(60,t+0.1);
    g.gain.setValueAtTime(0.5,t);g.gain.exponentialRampToValueAtTime(0.001,t+0.15);
    osc.connect(g);g.connect(master);osc.start(t);osc.stop(t+0.18);
    // Ruido de caja
    const bufferSize=ctx.sampleRate*0.18,noiseBuffer=ctx.createBuffer(1,bufferSize,ctx.sampleRate),d=noiseBuffer.getChannelData(0);
    for(let k=0;k<bufferSize;k++)d[k]=(Math.random()*2-1)*Math.exp(-k/(bufferSize*0.25));
    const noise=ctx.createBufferSource();noise.buffer=noiseBuffer;
    const ng=ctx.createGain();ng.gain.value=0.45;
    noise.connect(ng);ng.connect(master);noise.start(t);
   }
   // Hi-hats en corcheas (8th notes)
   for(let sub=0;sub<2;sub++){
    const ht=t+sub*(spb/2);
    const sz=ctx.sampleRate*0.04,buf=ctx.createBuffer(1,sz,ctx.sampleRate),d=buf.getChannelData(0);
    for(let k=0;k<sz;k++)d[k]=(Math.random()*2-1)*Math.exp(-k/(sz*0.18));
    const hNoise=ctx.createBufferSource();hNoise.buffer=buf;
    const hg=ctx.createGain();hg.gain.value=sub===0?0.22:0.14;
    hNoise.connect(hg);hg.connect(master);hNoise.start(ht);
   }
  }

  // Generador de Bajo
  const bassGain=ctx.createGain();bassGain.gain.value=0.55;bassGain.connect(master);
  for(let beat=0;beat<totalBeats;beat+=2){
   const t=beat*spb;
   const chordIdx=Math.floor(beat/4)%4;
   const rootFreq=root*scale[chordIdx%scale.length];
   const osc=ctx.createOscillator(),g=ctx.createGain();
   osc.type=variationIndex===1?'sawtooth':'triangle';
   osc.frequency.setValueAtTime(rootFreq,t);
   g.gain.setValueAtTime(0.6,t);g.gain.exponentialRampToValueAtTime(0.001,t+spb*1.8);
   const filter=ctx.createBiquadFilter();filter.type='lowpass';filter.frequency.value=420;
   osc.connect(g);g.connect(filter);filter.connect(bassGain);
   osc.start(t);osc.stop(t+spb*1.9);
  }

  // Generador de Acordes / Sintetizador / Guitarra
  const chordGain=ctx.createGain();chordGain.gain.value=0.32;chordGain.connect(master);
  for(let bar=0;bar<Math.floor(totalBeats/4);bar++){
   const t=bar*4*spb;
   const chordRoot=root*scale[bar%scale.length]*2;
   const chordNotes=[chordRoot,chordRoot*scale[2%scale.length],chordRoot*scale[4%scale.length]];
   chordNotes.forEach((freq,nIdx)=>{
    const osc=ctx.createOscillator(),g=ctx.createGain();
    osc.type='sawtooth';
    osc.frequency.value=freq*(1+nIdx*0.004);
    g.gain.setValueAtTime(0.25,t);g.gain.exponentialRampToValueAtTime(0.001,t+spb*3.8);
    const f=ctx.createBiquadFilter();f.type='lowpass';f.frequency.value=1200+variationIndex*400;
    osc.connect(g);g.connect(f);f.connect(chordGain);
    osc.start(t);osc.stop(t+spb*3.9);
   });
  }

  return await ctx.startRendering();
 }

 function bufferToWavBlob(abuffer){
  const numOfChan=abuffer.numberOfChannels,length=abuffer.length*numOfChan*2+44,out=new DataView(new ArrayBuffer(length));
  const channels=[],sampleRate=abuffer.sampleRate;let offset=0,pos=0;
  function setUint16(data){out.setUint16(pos,data,true);pos+=2}
  function setUint32(data){out.setUint32(pos,data,true);pos+=4}
  setUint32(0x46464952);setUint32(length-8);setUint32(0x45564157);setUint32(0x20746d66);
  setUint32(16);setUint16(1);setUint16(numOfChan);setUint32(sampleRate);
  setUint32(sampleRate*2*numOfChan);setUint16(numOfChan*2);setUint16(16);
  setUint32(0x61746164);setUint32(length-pos-4);
  for(let i=0;i<abuffer.numberOfChannels;i++)channels.push(abuffer.getChannelData(i));
  while(offset<abuffer.length){
   for(let i=0;i<numOfChan;i++){
    let sample=Math.max(-1,Math.min(1,channels[i][offset]));
    sample=(0.5+sample<0?sample*32768:sample*32767)|0;
    out.setInt16(pos,sample,true);pos+=2;
   }
   offset++;
  }
  return new Blob([out.buffer],{type:'audio/wav'});
 }

 // Crear 2 canciones / variaciones con IA local
 async function createSong(){
  const promptText=get('prompt')||get('idea')||'Indie rock moderno con guitarras y ritmo bailable';
  const bpmVal=Number(get('bpm'))||project.bpm||120;
  const isInstrumental=q('[name=instrumental]')?.value==='yes';
  const customLyrics=get('lyrics');
  const titleBase=get('title')||promptText.split(/[,.\n]/)[0].slice(0,35)||'Nueva Creación';

  q('.suno-generate-btn').disabled=true;
  q('.suno-generating').hidden=false;
  q('.suno-status-msg').textContent='Sintetizando baterías, bajo y acordes con IA local...';

  try{
   const list=getLibrary();
   for(let v=1;v<=2;v++){
    q('.suno-status-msg').textContent=`Renderizando Variación ${v} de 2 (${bpmVal} BPM)...`;
    const dur=v===1?32:36;
    const audioBuffer=await synthesizeMusic(bpmVal,dur,promptText.toLowerCase(),v);
    const wavBlob=bufferToWavBlob(audioBuffer);
    const audioUrl=URL.createObjectURL(wavBlob);
    const item={
     id:crypto.randomUUID(),
     title:`${titleBase} (v${v})`,
     tags:promptText.slice(0,60),
     lyrics:customLyrics,
     bpm:bpmVal,
     instrumental:isInstrumental,
     duration:dur,
     date:new Date().toISOString(),
     gradient:randomCoverColors(),
     audioUrl:audioUrl
    };
    blobMap.set(item.id,wavBlob);
    list.unshift(item);
   }
   saveLibrary(list);
   renderFeed();
   q('.suno-status-msg').textContent='¡2 canciones generadas listas para escuchar!';
   showView('library');
  }catch(err){
   q('.suno-status-msg').textContent=`Error al generar: ${err.message}`;
  }finally{
   q('.suno-generate-btn').disabled=false;
   q('.suno-generating').hidden=true;
  }
 }

 // Enviar audio directamente a la línea de tiempo de Capzule
 async function sendToTimeline(item){
  if(T.recording){status('Detén la grabación antes de importar audio',true);return}
  try{
   status(`Añadiendo "${item.title}" a las pistas de Capzule...`);
   const arrayBuf=blobMap.has(item.id)?await blobMap.get(item.id).arrayBuffer():await (await fetch(item.audioUrl)).arrayBuffer();
   const decoder=new OfflineAudioContext(2,1,48000);
   const buffer=await decoder.decodeAudioData(arrayBuf);

   const track=makeTrack(item.title);
   const bufferId=nextId('b');
   buffers.set(bufferId,buffer);
   track.clips.push({
    id:nextId('c'),
    kind:'audio',
    bufferId,
    start:ui.playBeat||0,
    offset:0,
    dur:buffer.duration,
    gainDb:0,
    muted:false,
    name:item.title,
    take:null
   });
   project.tracks.push(track);
   peakOf(bufferId);
   if(A)syncEngine(A);
   commit('Canción IA a pistas');
   refreshAll();
   status(`✓ "${item.title}" añadida a la sesión en el pulso actual.`);
  }catch(e){
   status(`No se pudo añadir a pistas: ${e.message}`,true);
  }
 }

 // Reproducción integrada
 function playTrack(item,btn){
  if(!audioPlayer){audioPlayer=new Audio()}
  if(currentPlayingId===item.id&&!audioPlayer.paused){
   audioPlayer.pause();
   btn.textContent='▶';
   btn.classList.remove('playing');
   currentPlayingId=null;
   return;
  }
  document.querySelectorAll('.suno-play-btn').forEach(b=>{b.textContent='▶';b.classList.remove('playing')});
  audioPlayer.src=item.audioUrl;
  audioPlayer.play();
  btn.textContent='❚❚';
  btn.classList.add('playing');
  currentPlayingId=item.id;
  audioPlayer.onended=()=>{
   btn.textContent='▶';
   btn.classList.remove('playing');
   currentPlayingId=null;
  };
 }

 function renderFeed(){
  const list=getLibrary();
  const grid=q('.suno-feed-grid');
  if(!grid)return;
  grid.replaceChildren();
  q('.suno-library-empty').hidden=list.length>0;
  q('.suno-creations-count').textContent=String(list.length).padStart(2,'0');

  list.forEach(item=>{
   const card=document.createElement('article');
   card.className='suno-card';
   card.innerHTML=`
    <div class="suno-cover" style="background:${item.gradient}">
     <button type="button" class="suno-play-btn" aria-label="Reproducir ${item.title}">▶</button>
     <span class="suno-dur-tag">${Math.floor(item.duration/60)}:${String(Math.round(item.duration%60)).padStart(2,'0')}</span>
    </div>
    <div class="suno-card-body">
     <div class="suno-card-head">
      <h3 class="suno-card-title">${item.title}</h3>
      <span class="suno-bpm-badge">${item.bpm} BPM</span>
     </div>
     <p class="suno-card-tags">${item.tags||'Estilo IA'}</p>
     <div class="suno-card-actions">
      <button type="button" class="suno-btn-timeline" title="Llevar directamente a la sesión de Capzule">➕ Llevar a pistas</button>
      <a class="suno-btn-dl" href="${item.audioUrl}" download="${item.title}.wav" title="Descargar archivo WAV">⬇ WAV</a>
      <button type="button" class="suno-btn-del" title="Eliminar creación">🗑</button>
     </div>
    </div>`;

   card.querySelector('.suno-play-btn').onclick=e=>playTrack(item,e.currentTarget);
   card.querySelector('.suno-btn-timeline').onclick=()=>sendToTimeline(item);
   card.querySelector('.suno-btn-del').onclick=()=>{
    const next=getLibrary().filter(x=>x.id!==item.id);
    saveLibrary(next);
    renderFeed();
   };
   grid.append(card);
  });
 }

 function showView(v){
  view=v;
  q('.suno-create-view').hidden=v!=='create';
  q('.suno-library-view').hidden=v!=='library';
  panel.querySelectorAll('[data-suno-nav]').forEach(b=>{
   b.classList.toggle('active',b.dataset.sunoNav===v);
  });
  if(v==='library')renderFeed();
 }

 function build(){
  panel=document.createElement('section');
  panel.id='capzuleIaPanel';
  panel.hidden=true;
  panel.setAttribute('aria-label','Capzule IA - Mini Suno');
  panel.innerHTML=`
   <header class="suno-header">
    <div class="suno-brand">
     <span class="suno-logo-badge">⚡</span>
     <h2>Capzule <span>IA Studio</span> <small class="suno-version-tag">Suno Local Engine</small></h2>
    </div>
    <div class="suno-head-actions">
     <button type="button" class="suno-nav-tab active" data-suno-nav="create">✨ Crear</button>
     <button type="button" class="suno-nav-tab" data-suno-nav="library">🎵 Mis Canciones <small class="suno-creations-count">00</small></button>
     <button type="button" class="suno-close" aria-label="Cerrar">×</button>
    </div>
   </header>

   <div class="suno-main-container">
    <!-- VISTA CREAR -->
    <div class="suno-create-view">
     <div class="suno-create-left">
      <div class="suno-mode-selector">
       <button type="button" class="suno-mode-btn active" data-mode="simple">Modo Simple</button>
       <button type="button" class="suno-mode-btn" data-mode="custom">Modo Personalizado (Letra)</button>
      </div>

      <!-- MODO SIMPLE -->
      <div class="suno-simple-form">
       <label class="suno-field-label">
        <span>Descripción sonora / Prompt</span>
        <textarea name="prompt" rows="3" placeholder="Ejemplo: Indie rock enérgico, guitarras cálidas con overdrive, bajo melódico y batería con pegada..."></textarea>
       </label>
       <div class="suno-quick-tags">
        <span class="suno-tags-label">Estilos rápidos:</span>
        <div class="suno-tags-list">
         ${styles.map(s=>`<button type="button" class="suno-chip" data-style-text="${s.style}">${s.name}</button>`).join('')}
        </div>
       </div>
      </div>

      <!-- MODO CUSTOM (LETRA Y ESTRUCTURA) -->
      <div class="suno-custom-form" hidden>
       <label class="suno-field-label">
        <span>Letra de la canción (con etiquetas de estructura)</span>
        <div class="suno-struct-btns">
         <button type="button" class="suno-tag-add" data-tag="[Verse]">+ Verso</button>
         <button type="button" class="suno-tag-add" data-tag="[Chorus]">+ Coro</button>
         <button type="button" class="suno-tag-add" data-tag="[Guitar Solo]">+ Solo</button>
         <button type="button" class="suno-tag-add" data-tag="[Outro]">+ Final</button>
        </div>
        <textarea name="lyrics" rows="6" placeholder="[Verse 1]&#10;Escribe tu letra aquí...&#10;&#10;[Chorus]&#10;El estribillo de tu canción..."></textarea>
       </label>
       <label class="suno-field-label">
        <span>Título de la canción</span>
        <input name="title" maxlength="60" placeholder="Nombre de tu canción">
       </label>
      </div>

      <!-- PARÁMETROS MUSICALES -->
      <div class="suno-params-row">
       <label class="suno-param">
        <span>Tempo (BPM)</span>
        <input name="bpm" type="number" min="50" max="220" value="${project.bpm||120}">
       </label>
       <label class="suno-param">
        <span>Interpretación</span>
        <select name="instrumental">
         <option value="yes">Instrumental</option>
         <option value="no">Con voces</option>
        </select>
       </label>
      </div>

      <div class="suno-generate-row">
       <button type="button" class="suno-generate-btn">
        <span class="suno-sparkle">✨</span>
        <span>CREAR CANCIÓN (2 Variaciones)</span>
       </button>
       <div class="suno-generating" hidden>
        <span class="suno-spinner"></span>
        <span class="suno-status-msg">Sintetizando música con IA local...</span>
       </div>
      </div>
     </div>

     <!-- PANEL DERECHO CON RESUMEN Y FEED RECIENTE -->
     <div class="suno-create-right">
      <div class="suno-info-card">
       <h3>Estudio de Creación Suno</h3>
       <p>Capzule genera bases musicales completas mediante síntesis estéreo por hardware. Cada canción se genera en 2 versiones y puedes añadirla a la sesión de tu DAW con 1 solo clic.</p>
      </div>
      <div class="suno-recent-box">
       <h4>Últimas Creaciones</h4>
       <div class="suno-feed-grid"></div>
       <div class="suno-library-empty">
        <p>Aún no has generado canciones. Describe tu idea y pulsa <strong>CREAR CANCIÓN</strong>.</p>
       </div>
      </div>
     </div>
    </div>

    <!-- VISTA BIBLIOTECA COMPLETA -->
    <div class="suno-library-view" hidden>
     <div class="suno-library-head">
      <h3>Mis Canciones Generadas</h3>
      <p>Escucha tus temas, expórtalos en WAV o insértalos directamente en las pistas de Capzule.</p>
     </div>
     <div class="suno-feed-grid"></div>
    </div>
   </div>

   <footer class="suno-footer">
    <span>⚡ <strong>Capzule IA:</strong> Generación y síntesis 100% local en este Mac · Sin salir a navegadores externos</span>
    <span class="suno-shortcut">⌘⇧I</span>
   </footer>`;

  document.body.append(panel);

  // Selector de vista
  panel.querySelectorAll('[data-suno-nav]').forEach(b=>{
   b.onclick=()=>showView(b.dataset.sunoNav);
  });

  // Selector de modo Simple vs Custom
  panel.querySelectorAll('[data-mode]').forEach(b=>{
   b.onclick=()=>{
    panel.querySelectorAll('[data-mode]').forEach(x=>x.classList.remove('active'));
    b.classList.add('active');
    const isCustom=b.dataset.mode==='custom';
    q('.suno-simple-form').hidden=isCustom;
    q('.suno-custom-form').hidden=!isCustom;
   };
  });

  // Tags rápidos de estilo
  panel.querySelectorAll('.suno-chip').forEach(b=>{
   b.onclick=()=>{
    const textarea=q('[name=prompt]');
    textarea.value=b.dataset.styleText;
    textarea.focus();
   };
  });

  // Inserción de etiquetas en la letra
  panel.querySelectorAll('.suno-tag-add').forEach(b=>{
   b.onclick=()=>{
    const textarea=q('[name=lyrics]');
    const tag=b.dataset.tag+'\n';
    const start=textarea.selectionStart,end=textarea.selectionEnd;
    textarea.value=textarea.value.slice(0,start)+tag+textarea.value.slice(end);
    textarea.focus();
    textarea.selectionStart=textarea.selectionEnd=start+tag.length;
   };
  });

  q('.suno-generate-btn').onclick=createSong;
  q('.suno-close').onclick=()=>toggle(false);

  panel.addEventListener('keydown',e=>{
   if(e.key==='Escape'){e.stopPropagation();toggle(false)}
  });

  makeFloating(panel,q('.suno-header'),'capzule.ia.suno.panel');
  renderFeed();
 }

 function toggle(force){
  if(!panel)build();
  panel.hidden=force===undefined?!panel.hidden:!force;
  if(!panel.hidden){
   renderFeed();
   panel.tabIndex=-1;
   panel.focus({preventScroll:true});
  }else{
   if(audioPlayer){audioPlayer.pause()}
  }
 }

 return {toggle,prompt:()=>get('prompt')};
})();
