'use strict';
module.exports=function transport(html){
 const button=id=>{const expression=new RegExp('<button[^>]*\\bid="'+id+'"[^>]*>[\\s\\S]*?<\\/button>');const match=html.match(expression);if(!match)throw Error('Falta control: '+id);return match[0]};
 const input=id=>{const match=html.match(new RegExp('<input[^>]*\\bid="'+id+'"[^>]*>'));if(!match)throw Error('Falta entrada: '+id);return match[0]};
 const select=id=>html.match(new RegExp('<select[^>]*\\bid="'+id+'"[^>]*>[\\s\\S]*?<\\/select>'))[0];
 const block=className=>{const start=html.indexOf('<div class="'+className+'">');if(start<0)throw Error('Falta bloque '+className);const tags=/<\/?div\b[^>]*>/g;tags.lastIndex=start;let depth=0,match;while((match=tags.exec(html))){depth+=match[0].startsWith('</')?-1:1;if(depth===0)return html.slice(start,tags.lastIndex)}throw Error('Bloque incompleto '+className)};
 const tool=(id,title)=>button(id).replace('</button>',`<span class="overflow-caption">${title}</span></button>`);
 const replacement=`<header class="transport desktop-transport">
 <div class="logo" title="Capzule Desktop"><span class="pill" aria-hidden="true"></span><span class="logo-word">Cap<span>zule</span></span></div>
 <div class="transport-main-controls"><div class="transport-buttons">${['btnRewind','btnStop','btnPlay','btnRecord'].map(button).join('')}</div><div class="transport-secondary">${button('btnLoop')}${button('btnMetronome')}</div></div>
 <div class="clock-slot">${block('clock-display')}</div>
 <div class="tempo-stat"><label for="bpmInput">TEMPO</label><div>${input('bpmInput')}<span>BPM</span></div><div hidden>${button('bpmUp')}${button('bpmDown')}</div></div>
 <div class="transport-utilities">${button('desktopAudio')}${button('btnLiveMic')}<button id="transportMore" class="icon-btn" popovertarget="transportOptions" aria-label="Más controles" title="Rejilla, cuenta previa, canal y archivos"><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="3" cy="8" r="1.4"/><circle cx="8" cy="8" r="1.4"/><circle cx="13" cy="8" r="1.4"/></svg></button></div>
 ${block('master-block')}
 <div id="transportOptions" popover><header>CONTROLES DE SESIÓN</header><div class="transport-options-grid"><label>Rejilla${select('gridSnapSelect')}</label><label>Cuenta previa${select('countInSelect')}</label></div><div class="transport-options-tap">${button('btnTapTempo')}<span id="armedDisplay">REC 0/1</span></div><div class="transport-options-tools">${tool('btnOpenFx','Canal y EQ')}${tool('btnOpenDrums','Batería')}${tool('btnImport','Importar audio')}${tool('btnExportWav','Exportar WAV')}</div></div>
 <div hidden>${input('importFile')}${['btnNewProject','btnDemo','btnHelp','btnLogout'].map(button).join('')}<span id="sessionUserName">Este Mac</span></div>
 </header>`;
 return html.replace(/<header class="transport">[\s\S]*?<\/header>/,replacement);
};
