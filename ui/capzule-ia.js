/* ArtisanMusic: canciones con voz generadas en este Mac con ACE-Step 1.5.
   El motor (acestep.cpp, Metal) vive fuera del repositorio. Esta pantalla le manda
   estilo y letra y recibe un WAV. «Llevar a pistas» lo deja en la sesión. */

const CapzuleIA=(()=>{
 let panel,view='create',mode='simple';
 const key='capzule.ia.draft',libraryKey='capzule.ia.creations';
 let preview=null,currentPlayingId=null;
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
  try{
   const slim=list.slice(0,24).map(({audioUrl,...item})=>item);
   localStorage.setItem(libraryKey,JSON.stringify(slim));
  }catch{}
 }

 function audioBytes(audio){
  if(audio instanceof Uint8Array)return audio;
  if(audio?.type==='Buffer'&&Array.isArray(audio.data))return new Uint8Array(audio.data);
  return new Uint8Array(audio);
 }

 async function ensureAudio(item){
  if(blobMap.has(item.id))return blobMap.get(item.id);
  if(!window.capzuleArtisan)throw Error('ArtisanMusic no está conectado');
  const stored=await window.capzuleArtisan.read(item.id);
  const blob=new Blob([audioBytes(stored.audio)],{type:'audio/wav'});
  blobMap.set(item.id,blob);
  item.audioUrl=URL.createObjectURL(blob);
  return blob;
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

 let progressStop=null;

 async function createSong(){
  const bridge=window.capzuleArtisan;
  const promptText=get('prompt')||'Canción moderna con una voz clara';
  const bpmVal=Number(get('bpm'))||0;
  const isInstrumental=q('[name=instrumental]')?.value==='yes';
  const customLyrics=get('lyrics');
  const titleBase=get('title')||promptText.split(/[,.\n]/)[0].slice(0,42)||'Nueva canción';
  const button=q('.suno-generate-btn');

  button.disabled=true;
  q('.suno-generating').hidden=false;
  q('.suno-status-msg').textContent='Preparando ArtisanMusic…';
  progressStop?.();
  progressStop=bridge?.onProgress(data=>{if(data?.message)q('.suno-status-msg').textContent=data.message});

  try{
   if(!bridge)throw Error('ArtisanMusic no está conectado a esta ventana');
   const ready=await bridge.status();
   if(!ready.ready)throw Error(`Falta el motor en este Mac: ${ready.missing.join(', ')}`);
   q('.suno-status-msg').textContent='Escribiendo la canción. 30 segundos salen en cerca de un minuto.';
   const result=await bridge.generate({
    caption:promptText,
    lyrics:customLyrics,
    bpm:bpmVal,
    duration:Number(get('duration'))||30,
    language:get('language')||'es',
    instrumental:isInstrumental?'yes':'no'
   });
   const wavBlob=new Blob([audioBytes(result.audio)],{type:'audio/wav'});
   const item={
    id:result.id,
    title:titleBase,
    tags:promptText.slice(0,80),
    lyrics:result.lyrics||customLyrics,
    bpm:result.bpm||bpmVal,
    instrumental:isInstrumental,
    duration:result.duration||Number(get('duration'))||30,
    keyscale:result.keyscale||'',
    date:new Date().toISOString(),
    gradient:randomCoverColors(),
    audioUrl:URL.createObjectURL(wavBlob)
   };
   blobMap.set(item.id,wavBlob);
   const list=getLibrary();
   list.unshift(item);
   saveLibrary(list);
   renderFeed();
   showView('library');
   q('.suno-generating').hidden=true;
  }catch(err){
   q('.suno-status-msg').textContent=err.message||'No se pudo crear la canción';
  }finally{
   progressStop?.();
   progressStop=null;
   button.disabled=false;
  }
 }

 // Enviar audio directamente a la línea de tiempo de Capzule
 async function sendToTimeline(item){
  if(T.recording){status('Detén la grabación antes de importar audio',true);return}
  try{
   status(`Añadiendo "${item.title}" a las pistas de Capzule...`);
   const arrayBuf=await (await ensureAudio(item)).arrayBuffer();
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

 function stopPreview(){
  if(preview){
   const source=preview.source;
   preview=null;
   source.onended=null;
   try{source.stop()}catch{}
  }
  document.querySelectorAll('.suno-play-btn').forEach(b=>{b.textContent='▶';b.classList.remove('playing')});
  currentPlayingId=null;
 }

 // El WAV de 24 bits no suena en el reproductor de la tarjeta. Se oye por el mismo motor que las pistas.
 async function playTrack(item,btn){
  if(currentPlayingId===item.id&&preview){stopPreview();return}
  stopPreview();
  try{
   const live=ensureLive();
   if(live.ctx.state==='suspended')await live.ctx.resume();
   const blob=await ensureAudio(item);
   const copy=(await blob.arrayBuffer()).slice(0);
   const buffer=await live.ctx.decodeAudioData(copy);
   const source=live.ctx.createBufferSource();
   source.buffer=buffer;
   source.connect(live.master||live.ctx.destination);
   source.onended=()=>stopPreview();
   source.start();
   preview={source};
   btn.textContent='❚❚';
   btn.classList.add('playing');
   currentPlayingId=item.id;
  }catch(error){
   stopPreview();
   status(error?.message||'No se pudo reproducir la canción',true);
  }
 }

 const esc=text=>String(text??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

 function songCard(item){
  const card=document.createElement('article');
  card.className='suno-card';
  const secs=Math.max(0,Number(item.duration)||0);
  card.innerHTML=`
    <div class="suno-cover" style="background:${item.gradient}">
     <button type="button" class="suno-play-btn" aria-label="Reproducir ${esc(item.title)}">▶</button>
     <span class="suno-dur-tag">${Math.floor(secs/60)}:${String(Math.round(secs%60)).padStart(2,'0')}</span>
    </div>
    <div class="suno-card-body">
     <div class="suno-card-head">
      <h3 class="suno-card-title">${esc(item.title)}</h3>
      <span class="suno-bpm-badge">${esc(item.bpm)} BPM</span>
     </div>
     <p class="suno-card-tags">${esc(item.tags||'Estilo IA')}</p>
     <div class="suno-card-actions">
      <button type="button" class="suno-btn-timeline" title="Llevar directamente a la sesión de Capzule">➕ Llevar a pistas</button>
      <button type="button" class="suno-btn-dl" title="Descargar archivo WAV">⬇ WAV</button>
      <button type="button" class="suno-btn-del" title="Eliminar creación">🗑</button>
     </div>
    </div>`;
  card.querySelector('.suno-play-btn').onclick=e=>playTrack(item,e.currentTarget);
  card.querySelector('.suno-btn-timeline').onclick=()=>sendToTimeline(item);
  card.querySelector('.suno-btn-dl').onclick=async()=>{
   try{
    const blob=await ensureAudio(item);
    const link=document.createElement('a');
    link.href=URL.createObjectURL(blob);
    link.download=`${item.title||'artisan'}.wav`;
    link.click();
   }catch(error){status(error.message,true)}
  };
  card.querySelector('.suno-btn-del').onclick=()=>{
   const next=getLibrary().filter(x=>x.id!==item.id);
   blobMap.delete(item.id);
   window.capzuleArtisan?.remove(item.id).catch(()=>{});
   saveLibrary(next);
   renderFeed();
  };
  return card;
 }

 function renderFeed(){
  if(!panel)return;
  const list=getLibrary();
  const empty=q('.suno-library-empty');
  if(empty)empty.hidden=list.length>0;
  const count=q('.suno-creations-count');
  if(count)count.textContent=String(list.length).padStart(2,'0');
  panel.querySelectorAll('.suno-feed-grid').forEach(grid=>{
   grid.replaceChildren();
   for(const item of list)grid.append(songCard(item));
  });
 }

 function remember(item,blob){
  if(!item?.id||!(blob instanceof Blob))throw Error('No se pudo anotar la pista');
  blobMap.set(item.id,blob);
  if(!item.gradient)item.gradient=randomCoverColors();
  item.audioUrl=URL.createObjectURL(blob);
  const list=getLibrary().filter(entry=>entry.id!==item.id);
  list.unshift(item);
  saveLibrary(list);
  if(!panel)build();
  panel.hidden=false;
  showView('library');
  panel.tabIndex=-1;
  panel.focus({preventScroll:true});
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
  panel.setAttribute('aria-label','ArtisanMusic');
  panel.innerHTML=`
   <header class="suno-header">
    <div class="suno-brand">
     <span class="suno-logo-badge">⚡</span>
     <h2>Artisan<span>Music</span> <small class="suno-version-tag">ACE-Step · M1</small></h2>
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
        <input name="bpm" type="number" min="50" max="220" placeholder="Auto">
       </label>
       <label class="suno-param">
        <span>Interpretación</span>
        <select name="instrumental">
         <option value="no" selected>Con voces</option>
         <option value="yes">Instrumental</option>
        </select>
       </label>
       <label class="suno-param">
        <span>Duración</span>
        <select name="duration">
         <option value="30" selected>30 s · rápido</option>
         <option value="45">45 s</option>
         <option value="60">1 min · el doble de tiempo</option>
        </select>
       </label>
       <label class="suno-param">
        <span>Idioma de la voz</span>
        <select name="language">
         <option value="es" selected>Español</option>
         <option value="en">Inglés</option>
        </select>
       </label>
      </div>

      <div class="suno-generate-row">
       <button type="button" class="suno-generate-btn">
        <span class="suno-sparkle">✨</span>
        <span>CREAR CANCIÓN</span>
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
       <h3>ArtisanMusic</h3>
       <p>Escribe el estilo y, si quieres, la letra. Si la dejas vacía, canta unas frases cortas y no inventa texto. El tempo en blanco lo elige la canción. 30 segundos salen en cerca de un minuto.</p>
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
    <span>⚡ <strong>ArtisanMusic:</strong> ACE-Step 1.5 en Metal · la voz sale en WAV, sin coro ni reverberación fuerte</span>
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
   stopPreview();
  }
 }

 return {toggle,prompt:()=>get('prompt'),remember};
})();
