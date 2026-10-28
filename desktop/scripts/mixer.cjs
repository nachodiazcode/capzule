'use strict';
// Mezclador: panel inferior y botón en la barra de estado (⌘M desde el menú Ver).
const fs=require('node:fs'),path=require('node:path');
module.exports=function mixer(html,ui){
 const panel=`<section id="desktopMixer" hidden aria-label="Mezclador"><div class="mixer-toolbar"><strong>MEZCLADOR</strong><span>Doble clic en un fader o paneo para volver a 0 · ⌘M muestra u oculta</span></div><div id="mixerStrips"><p id="mixerEmpty" hidden>Agrega una pista para mezclar.</p></div></section>`;
 const footer='<footer class="console-footer">',right='<div class="footer-right">';
 if(!html.includes(footer)||!html.includes(right)||!html.includes('<script src="capa.js"></script>'))throw Error('No se encontró dónde insertar el mezclador');
 html=html.replace('</head>','<link rel="stylesheet" href="mixer.css"></head>')
  .replace(footer,panel+footer)
  .replace(right,right+'<button type="button" id="mixerToggle" aria-pressed="false" title="Mostrar u ocultar el mezclador · ⌘M">Mezclador<kbd>⌘M</kbd></button>')
  .replace('<script src="capa.js"></script>','<script src="capa.js"></script><script src="mixer.js"></script>');
 for(const file of ['mixer.js','mixer.css'])fs.copyFileSync(path.join(__dirname,'..','src',file),path.join(ui,file));
 return html;
};
