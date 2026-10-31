'use strict';
// Rig de guitarra: inserta el rig al principio de cada canal, carga su puerta de ruido en la exportación y añade la ventana.
const fs=require('node:fs'),path=require('node:path');
const {copyToUi}=require('./mvc-paths.cjs');
module.exports=function rig(html,js,ui){
 const patch=(source,from,to,label)=>{if(source.split(from).length!==2)throw Error('Rig: no se encontró '+label);return source.replace(from,to)};
 js=patch(js,'  let chain = s.input;\n  for (const node of [s.trim,','  s.rigIn = ctx.createGain();\n  s.rigOut = ctx.createGain();\n  s.input.connect(s.rigIn);\n  let chain = s.rigOut;\n  for (const node of [s.trim,','cadena del canal');
 js=patch(js,'  setParam(s.reverbSend.gain, fx.reverbSend * 0.8, ctx, now);\n}','  setParam(s.reverbSend.gain, fx.reverbSend * 0.8, ctx, now);\n  rigApply(e, s, track);\n}','fin de applyStrip');
 js=patch(js,'  const e = buildEngine(ctx, false);\n  const seg = { beat: 0, time: 0, end: endBeat };','  await rigPrepare(ctx);\n  const e = buildEngine(ctx, false);\n  const seg = { beat: 0, time: 0, end: endBeat };','renderMix');
 js=patch(js,'A = buildEngine(ctx, true);','A = buildEngine(ctx, true); rigPrepare(ctx).then(ok=>{if(ok&&A?.ctx===ctx)syncEngine(A)});','ensureLive');
 const dialog=`<dialog id="rigDialog" aria-labelledby="rigTitle"><header class="rig-header"><span class="rig-brand" id="rigTitle">EFECTOS</span><label>Pista <select id="rigTrack"></select></label><label><input type="checkbox" id="rigOn"> Encendido</label><label>Preset <select id="rigPreset"></select></label><button type="button" id="rigSave">Guardar preset…</button><form id="rigSaveForm" hidden><input id="rigSaveName" maxlength="40" placeholder="Nombre del preset" aria-label="Nombre del preset"><button type="submit">Guardar</button><button type="button" id="rigSaveCancel">Cancelar</button></form><span class="rig-spacer"></span><span class="rig-history"><button type="button" id="rigUndo" title="Deshacer · ⌘Z" aria-label="Deshacer">↶</button><button type="button" id="rigRedo" title="Rehacer · ⇧⌘Z" aria-label="Rehacer">↷</button></span><button type="button" id="rigListen">Escucharme (E)</button><button type="button" id="rigClose" aria-label="Cerrar efectos">×</button></header><nav id="rigInstruments" class="rig-instruments" role="tablist" aria-label="Instrumento"></nav><div id="rigBody"><div id="rigChain" class="rig-chain"></div><div class="rig-main"><section id="rigStage" class="rig-stage" aria-live="polite"></section><aside class="rig-catalog"><div class="rig-cat-head" id="rigCatTitle"></div><div id="rigCatalog"></div></aside></div></div><footer class="rig-footer"><p id="rigNote"></p><span>Usa audífonos y apaga el Direct Monitor de la interfaz para oír solo los efectos.</span></footer><input type="file" id="rigIrFile" accept=".wav,.aif,.aiff,audio/wav" hidden></dialog>`;
 const right='<div class="footer-right">',dialogs='<script src="analysis-core.js">',app='<script src="app.js"></script>',last='<script src="score.js"></script>';
 for(const needle of [right,dialogs,app,last])if(!html.includes(needle))throw Error('Rig: no se encontró '+needle);
 html=html.replace('</head>','<link rel="stylesheet" href="rig.css"><link rel="stylesheet" href="pedalboard.css"></head>')
  .replace(dialogs,dialog+dialogs)
  .replace(app,'<script src="capture-core.js"></script><script src="rig-core.js"></script><script src="rig.js"></script>'+app)
  .replace(last,last+'<script src="rig-ui.js"></script>')
  .replace('<button id="capaOpen"','<button id="rigOpenPedals" title="Amplificador y gabinete de la pista">Rig</button><button id="capaOpen"');
 for(const file of ['capture-core.js','capture-worklet.js','rig-core.js','rig.js','rig-ui.js','rig-worklet.js','rig.css','pedalboard.css'])copyToUi(file,ui);
 return {html,js};
};
