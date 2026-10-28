'use strict';
// CAPA: pedal de loops por capas. Añade su ventana, el botón en la pedalera y sus archivos.
const fs=require('node:fs'),path=require('node:path');
module.exports=function capa(html,ui){
 const dialog=`<dialog id="capaDialog" aria-labelledby="capaTitle"><div class="capa-body">
  <div class="capa-top"><div class="capa-brand" id="capaTitle">CAPA<small>4 CAPAS · LOOPER</small></div><div class="capa-top-right"><div class="capa-tempo"><b id="capaTempoLed"></b><span id="capaTempo">TEMPO LIBRE</span></div><button type="button" id="capaClose" class="capa-close" aria-label="Cerrar CAPA (las capas siguen sonando)">×</button></div></div>
  <label class="capa-input">ENTRADA <select id="capaInput" aria-label="Entrada mono de la interfaz para CAPA"></select><span id="capaLink">ENTRADA APAGADA</span></label>
  <div class="capa-faders" id="capaFaders"></div>
  <div class="capa-switches" id="capaSwitches"></div>
  <div class="capa-todo-row"><button type="button" id="capaTodo" aria-label="TODO: tocar para parar o reanudar; mantener 2 segundos para borrar todas las capas">TODO</button></div>
  <div class="capa-readout" aria-live="polite"><div id="capaNow">Toca cualquier capa para grabar.</div><div id="capaLog"></div></div>
  <div class="capa-footer"><p>Tocar: grabar, cerrar, mutear o recuperar. Mantener 1 s: borrar esa capa. <kbd>1</kbd>–<kbd>4</kbd> capas · <kbd>espacio</kbd> TODO. Escúchate con el Direct Monitor de tu interfaz. Las capas viven en memoria hasta que las llevas a pistas.</p><button type="button" id="capaToSession" disabled>Llevar a pistas</button></div>
 </div></dialog>`;
 const anchor='<script src="analysis-core.js">';
 if(!html.includes(anchor)||!html.includes('<script src="app.js"></script>')||!html.includes('<button id="pedalHide"'))throw Error('No se encontró dónde insertar CAPA');
 html=html.replace('</head>','<link rel="stylesheet" href="capa.css"></head>')
  .replace(anchor,dialog+anchor)
  .replace('<script src="app.js"></script>','<script src="app.js"></script><script src="capa-core.js"></script><script src="capa.js"></script>')
  .replace('<button id="pedalHide"','<button id="capaOpen" title="Looper de 4 capas · ⌘L">CAPA looper</button><button id="pedalHide"');
 for(const file of ['capa.js','capa-core.js','capa-worklet.js','capa.css'])fs.copyFileSync(path.join(__dirname,'..','src',file),path.join(ui,file));
 return html;
};
