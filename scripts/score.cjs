'use strict';
// Partitura: panel inferior, botón en la barra de estado y ventana para pegar tab en texto.
const fs=require('node:fs'),path=require('node:path');
const {copyToUi}=require('./mvc-paths.cjs');
module.exports=function scoreView(html,ui){
 const panel=`<section id="desktopScore" hidden aria-label="Partitura"><div class="score-toolbar"><strong>PARTITURA</strong><span id="scoreTitle" class="score-title">Sin partitura</span><select id="scoreTrack" aria-label="Pista de la partitura"></select><button type="button" id="scorePlay" disabled>▶ Practicar</button><label>Velocidad <input id="scoreSpeed" type="range" min="25" max="150" step="5" value="100" aria-label="Velocidad de práctica"><output id="scoreSpeedOut">100%</output></label><label><input type="checkbox" id="scoreSound" checked> Sonido</label><label><input type="checkbox" id="scoreClick"> Clic</label><span id="scoreLoop" class="score-loop"></span><button type="button" id="scoreLoopClear" hidden>Quitar loop</button><span class="score-spacer"></span><button type="button" id="scoreOpen">Abrir archivo…</button><button type="button" id="scorePaste">Pegar tab</button><input type="file" id="scoreFile" accept=".xml,.musicxml,.mxl,.gp,.mid,.midi,.txt,.tab" hidden></div><div id="scoreView" class="score-view"><div id="scoreEmpty"><strong>Abre una partitura para practicar</strong><span>MIDI (.mid), MusicXML (.xml, .musicxml, .mxl), Guitar Pro 7/8 (.gp) o tablatura en texto.</span></div><svg id="scoreSvg" hidden xmlns="http://www.w3.org/2000/svg"></svg></div></section>`;
 const dialog=`<dialog id="scorePasteDialog" aria-labelledby="scorePasteTitle"><h3 id="scorePasteTitle">Pegar tablatura</h3><textarea id="scorePasteText" spellcheck="false" aria-label="Tablatura en texto" placeholder="e|-----------------|&#10;B|-----------------|&#10;G|-------10-8------|&#10;D|-----10-----8----|&#10;A|---10----------10|&#10;E|-----------------|"></textarea><p>La tab en texto no trae ritmo: cada compás entre | dura 4 tiempos y la separación entre números marca cuándo suena cada nota. Las letras de la izquierda ajustan afinaciones como Drop D.</p><p id="scorePasteError" role="alert" hidden></p><div class="score-paste-actions"><button type="button" id="scorePasteCancel">Cancelar</button><button type="button" id="scorePasteLoad">Cargar</button></div></dialog>`;
 const anchor='<section id="desktopMixer"',right='<div class="footer-right">',scripts='<script src="mixer.js"></script>',dialogs='<script src="analysis-core.js">';
 for(const needle of [anchor,right,scripts,dialogs])if(!html.includes(needle))throw Error('No se encontró dónde insertar la partitura: '+needle);
 html=html.replace('</head>','<link rel="stylesheet" href="score.css"></head>')
  .replace(anchor,panel+anchor)
  .replace(right,right+'<button type="button" id="scoreToggle" aria-pressed="false" title="Mostrar u ocultar la partitura · ⌘P">Partitura<kbd>⌘P</kbd></button>')
  .replace(dialogs,dialog+dialogs)
  .replace(scripts,scripts+'<script src="score-core.js"></script><script src="score.js"></script>');
 for(const file of ['score.js','score-core.js','score.css'])copyToUi(file,ui);
 return html;
};
