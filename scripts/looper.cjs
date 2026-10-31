'use strict';

module.exports=function looper({html,js}){
 const dialog=`<dialog id="capzuleLoopDialog" aria-labelledby="capzuleLoopTitle">
  <header class="loop-dialog-header"><div><span class="loop-eyebrow">COMPONER POR CAPAS</span><h2 id="capzuleLoopTitle">Capzule <span>Loop</span></h2></div><button type="button" id="loopClose" class="loop-close" aria-label="Cerrar Capzule Loop">×</button></header>
  <div class="loop-dialog-body">
   <section class="loop-capture" aria-label="Grabar una capa">
    <div class="loop-source-group" role="group" aria-label="Qué vas a grabar"><button type="button" data-loop-source="Guitarra" aria-pressed="true" class="selected">Guitarra</button><button type="button" data-loop-source="Voz" aria-pressed="false">Voz</button></div>
    <div class="loop-settings"><label>Entrada de la interfaz<select id="loopInput" aria-describedby="loopInputHelp"></select></label><label>Duración<select id="loopBars"><option value="1">1 compás</option><option value="2">2 compases</option><option value="4" selected>4 compases</option><option value="8">8 compases</option></select></label></div>
    <p id="loopInputHelp" class="loop-help">Elige la entrada donde conectaste tu guitarra.</p>
    <div class="loop-stage" id="loopStage" data-state="idle"><div class="loop-stage-top"><span id="loopStateLabel">Listo para empezar</span><span id="loopTempo">120 BPM</span></div><div class="loop-count" id="loopCount" aria-hidden="true">01</div><p id="loopStateDetail">Una cuenta de entrada. Después, toca tu idea.</p><div class="loop-progress" role="progressbar" aria-label="Progreso del loop" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><span id="loopProgressFill"></span></div><div class="loop-beats" aria-hidden="true"><i></i><i></i><i></i><i></i></div></div>
    <button type="button" id="loopPrimary" class="loop-primary"><span class="loop-record-mark" aria-hidden="true"></span><span id="loopPrimaryLabel">Grabar primer loop</span></button>
    <button type="button" id="loopCancelLayer" class="loop-cancel-layer" hidden>Cancelar esta capa</button>
    <label class="loop-monitor"><input id="loopMonitor" type="checkbox">Escuchar mientras grabo</label>
    <p class="loop-help loop-monitor-help">Usa auriculares si activas la escucha.</p>
    <p id="loopError" class="loop-error" role="alert" hidden></p>
   </section>
   <section class="loop-composition" aria-label="Capas del loop"><header class="loop-layers-heading"><h3>Tus capas <span id="loopLayerCount">0</span></h3><span class="loop-repeat-label">↻ Se repite solo</span></header><div id="loopLayers" class="loop-layers"><p class="loop-layers-empty">Tu primera capa aparecerá aquí.</p></div><div class="loop-layer-actions"><button type="button" id="loopPlayStop" class="loop-secondary" disabled>Reproducir</button><button type="button" id="loopUndo" class="loop-text-button" disabled>Quitar última capa</button></div><div class="loop-how-it-works"><p><strong>1.</strong> Graba tu primera idea.</p><p><strong>2.</strong> Escúchala repetirse y añade otra capa.</p><p><strong>3.</strong> Alterna guitarra y voz cuando quieras.</p></div><p class="loop-help">El loop se cierra al compás. Cada capa queda como una pista de tu sesión.</p></section>
  </div><footer class="loop-dialog-footer"><span>Cuenta de entrada: 1 compás</span><span>Puedes cerrar esta ventana: el loop sigue sonando.</span></footer>
 </dialog>`;
 if(!html.includes('<script src="analysis-core.js">'))throw Error('No se encontró el inicio de scripts para Capzule Loop');
 html=html.replace('</head>','<link rel="stylesheet" href="looper.css"></head>').replace('<script src="analysis-core.js">',dialog+'<script src="analysis-core.js">').replace('<script src="app.js">','<script src="looper-engine.js"></script><script src="looper-ui.js"></script><script src="app.js">');
 return {html,js};
};
