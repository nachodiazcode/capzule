'use strict';
// CAPA: Looper estilo Ed Sheeran (Chewie II) con pistas dedicadas, limpieza individual,
// auto-disparo por audio, longitud fija automática, overdub infinito y ventana flotante manipulable.
const fs=require('node:fs'),path=require('node:path');
const {copyToUi}=require('./mvc-paths.cjs');
module.exports=function capa(html,ui){
 const dialog=`<dialog id="capaDialog" aria-labelledby="capaTitle">
  <div class="capa-body">
   <header class="capa-top" id="capaHeader">
    <div class="capa-brand" id="capaTitle">
     <div class="capa-brand-icon">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/></svg>
     </div>
     <div>
      <span class="capa-title-main">CAPA</span>
      <small>4 CAPAS · LOOPER</small>
     </div>
    </div>
    <div class="capa-drag-handle" title="Haz clic y arrastra para mover la ventana">
     <span class="capa-drag-dots"><i></i><i></i><i></i><i></i><i></i><i></i></span>
     <span class="capa-drag-label">MOVER VENTANA</span>
    </div>
    <div class="capa-top-right">
     <div class="capa-tempo" title="Tempo y sincronización">
      <b id="capaTempoLed"></b>
      <span id="capaTempo">TEMPO LIBRE</span>
     </div>
     <div class="capa-win-actions">
      <button type="button" id="capaMin" class="capa-win-btn" title="Minimizar a barra compacta" aria-label="Minimizar">–</button>
      <button type="button" id="capaClose" class="capa-close" aria-label="Cerrar CAPA (las capas siguen sonando)">×</button>
     </div>
    </div>
   </header>

   <div class="capa-smart-bar">
    <div class="capa-smart-group">
     <span class="capa-bar-label">DURACIÓN</span>
     <div class="capa-seg-ctrl" id="capaLengthCtrl">
      <button type="button" class="capa-seg active" data-bars="0" title="Longitud libre (se cierra al volver a tocar)">LIBRE</button>
      <button type="button" class="capa-seg" data-bars="1" title="Cierra automáticamente tras 1 compás">1 COMPÁS</button>
      <button type="button" class="capa-seg" data-bars="2" title="Cierra automáticamente tras 2 compases">2 COMP.</button>
      <button type="button" class="capa-seg" data-bars="4" title="Cierra automáticamente tras 4 compases">4 COMP.</button>
      <button type="button" class="capa-seg" data-bars="8" title="Cierra automáticamente tras 8 compases">8 COMP.</button>
     </div>
    </div>
    <div class="capa-smart-toggles">
     <button type="button" id="capaAutoTrigger" class="capa-toggle-pill active" title="Empieza a grabar automáticamente al detectar el primer sonido de la guitarra o voz (¡sin atrasos!)">
      <span class="capa-pill-dot">⚡</span>
      <span>AUTO-DISPARO AUDIO</span>
     </button>
     <button type="button" id="capaCountIn" class="capa-toggle-pill" title="Cuenta de entrada con claqueta (4 pulsos) antes de iniciar">
      <span class="capa-pill-dot">⏱</span>
      <span>CUENTA 1 COMPÁS</span>
     </button>
    </div>
    <label class="capa-input">
     ENTRADA <select id="capaInput" aria-label="Entrada mono de la interfaz para CAPA"></select>
     <span id="capaLink">ENTRADA APAGADA</span>
    </label>
   </div>

   <div class="capa-infinite-bar">
    <button type="button" id="capaOverdub" class="capa-inf-btn" title="Activa overdub para apilar infinitas capas sobre la pista activa">
     <span class="capa-inf-led"></span>
     <span class="capa-inf-text">OVERDUB INFINITO</span>
    </button>
    <button type="button" id="capaUndo" class="capa-inf-sub" disabled title="Deshacer última pasada de overdub (⌘Z)">
     <span>↶ DESHACER</span>
    </button>
    <div class="capa-feedback-group" title="Retención de capas anteriores en overdub (100% = nunca se borra, 85% = degradación analógica estilo cinta)">
     <label for="capaFeedback">RETENCIÓN <output id="capaFeedbackVal">100%</output></label>
     <input type="range" id="capaFeedback" min="60" max="100" value="100" step="1">
    </div>
   </div>

   <!-- Deck de 4 pistas estilo Ed Sheeran Chewie II -->
   <div class="capa-tracks-grid">
    <div class="capa-faders" id="capaFaders"></div>
    <div class="capa-switches" id="capaSwitches"></div>
   </div>

   <div class="capa-todo-row">
    <button type="button" id="capaTodo" aria-label="TODO: tocar para parar o reanudar; mantener 2 segundos para borrar todas las pistas">
     <span class="capa-todo-icon">■ / ▶</span>
     <span class="capa-todo-label">PARAR / REANUDAR TODO</span>
     <small class="capa-todo-hint">Mantener 2s para borrar todo</small>
    </button>
   </div>

   <div class="capa-readout" aria-live="polite">
    <div id="capaNow">Toca cualquier pista para grabar.</div>
    <div id="capaLog"></div>
   </div>

   <footer class="capa-footer">
    <div class="capa-shortcuts">
     <span><kbd>1</kbd>–<kbd>4</kbd> Pistas</span>
     <span><kbd>Espacio</kbd> Todo</span>
     <span><kbd>O</kbd> Overdub</span>
     <span><kbd>Z</kbd> Deshacer</span>
     <span class="capa-tip">Arrastra desde la barra superior para mover la ventana</span>
    </div>
    <button type="button" id="capaToSession" disabled>Llevar a pistas de la sesión</button>
   </footer>
  </div>

  <!-- Barra compacta minimizada (modo flotante para tocar sin estorbar) -->
  <div class="capa-mini-bar" hidden>
   <div class="capa-mini-drag" id="capaMiniDrag" title="Arrastrar barra">:::</div>
   <span class="capa-mini-brand">CAPA</span>
   <div class="capa-mini-dots" id="capaMiniDots">
    <button type="button" class="capa-mini-dot" data-track="0">1</button>
    <button type="button" class="capa-mini-dot" data-track="1">2</button>
    <button type="button" class="capa-mini-dot" data-track="2">3</button>
    <button type="button" class="capa-mini-dot" data-track="3">4</button>
   </div>
   <button type="button" id="capaMiniTodo" class="capa-mini-btn" title="Parar/Reanudar todo">TODO</button>
   <button type="button" id="capaMiniMax" class="capa-mini-btn" title="Expandir estación de loops">⤢</button>
   <button type="button" id="capaMiniClose" class="capa-mini-btn" title="Cerrar">×</button>
  </div>
 </dialog>`;
 const anchor='<script src="analysis-core.js">';
 if(!html.includes(anchor)||!html.includes('<script src="app.js"></script>')||!html.includes('<button id="pedalHide"'))throw Error('No se encontró dónde insertar CAPA');
 html=html.replace('</head>','<link rel="stylesheet" href="capa.css"></head>')
  .replace(anchor,dialog+anchor)
  .replace('<script src="app.js"></script>','<script src="app.js"></script><script src="capa-core.js"></script><script src="capa.js"></script>')
  .replace('<button id="pedalHide"','<button id="capaOpen" title="Looper de 4 capas · ⌘L">CAPA looper</button><button id="pedalHide"');
 for(const file of ['capa.js','capa-core.js','capa-worklet.js','capa.css'])copyToUi(file,ui);
 return html;
};
