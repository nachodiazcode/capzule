'use strict';
module.exports=function transport(html){
 const button=id=>{const expression=new RegExp('<button[^>]*\\bid="'+id+'"[^>]*>[\\s\\S]*?<\\/button>');const match=html.match(expression);if(!match)throw Error('Falta control: '+id);return match[0]};
 const input=id=>{const match=html.match(new RegExp('<input[^>]*\\bid="'+id+'"[^>]*>'));if(!match)throw Error('Falta entrada: '+id);return match[0]};
 const select=id=>html.match(new RegExp('<select[^>]*\\bid="'+id+'"[^>]*>[\\s\\S]*?<\\/select>'))[0];
 const block=className=>{const start=html.indexOf('<div class="'+className+'">');if(start<0)throw Error('Falta bloque '+className);const tags=/<\/?div\b[^>]*>/g;tags.lastIndex=start;let depth=0,match;while((match=tags.exec(html))){depth+=match[0].startsWith('</')?-1:1;if(depth===0)return html.slice(start,tags.lastIndex)}throw Error('Bloque incompleto '+className)};
 const tool=(id,title,detail)=>button(id).replace('<button', '<button type="button" popovertarget="transportOptions" popovertargetaction="hide"').replace('</button>',`<span class="session-action-copy"><span class="overflow-caption">${title}</span><small>${detail}</small></span></button>`);
 const clockHtml=`<div class="clock-display" id="transportClock" data-mode="basic" title="Clic para alternar entre Modo Básico y Avanzado">
    <div class="clock-glass-glare" aria-hidden="true"></div>

    <!-- Modo Básico: Tiempo Normal + BPM -->
    <div class="clock-view clock-view-basic">
      <div class="clock-pane clock-pane-time-main">
        <div class="clock-pane-header">
          <span class="clock-dot-led" id="clockPlayLedBasic" aria-hidden="true"></span>
          <span class="clock-hdr-lbl">TIEMPO</span>
          <span class="clock-mode-tag">NORMAL</span>
        </div>
        <div class="clock-readout">
          <span id="counterTime" class="bars-readout time-normal-readout">0:00.0</span>
        </div>
      </div>
      <div class="clock-divider" aria-hidden="true"></div>
      <div class="clock-pane clock-pane-bpm" title="Clic para ajustar BPM">
        <div class="clock-pane-header">
          <span class="clock-hdr-lbl">TEMPO</span>
          <span class="clock-mode-tag">BPM</span>
        </div>
        <div class="clock-readout">
          <span id="clockBpmDisplay" class="bars-readout bpm-readout">120</span>
          <span class="clock-unit-bpm">BPM</span>
        </div>
      </div>
    </div>

    <!-- Modo Avanzado: Compás (bars.beat.div) + Tiempo Real -->
    <div class="clock-view clock-view-advanced">
      <div class="clock-pane clock-pane-bars">
        <div class="clock-pane-header">
          <span class="clock-dot-led" id="clockPlayLedAdv" aria-hidden="true"></span>
          <span class="clock-hdr-lbl">COMPÁS</span>
          <span class="clock-hdr-sep">•</span>
          <span class="clock-hdr-lbl">TIEMPO</span>
          <span class="clock-hdr-sep">•</span>
          <span class="clock-hdr-lbl">DIV</span>
        </div>
        <div class="clock-readout">
          <span id="counterBars" class="bars-readout">001.1.00</span>
        </div>
      </div>
      <div class="clock-divider" aria-hidden="true"></div>
      <div class="clock-pane clock-pane-time">
        <div class="clock-pane-header">
          <span class="clock-hdr-lbl">TIEMPO</span>
          <span class="clock-mode-tag">MIN:SEG</span>
        </div>
        <div class="clock-readout">
          <span id="counterTimeAdv" class="time-readout-sub">0:00.0</span>
        </div>
      </div>
    </div>

    <!-- Conmutador de modo Básico / Avanzado -->
    <button type="button" id="btnClockMode" class="clock-mode-toggle" title="Alternar entre Modo Básico y Avanzado" aria-label="Modo de transporte">
      <span class="clock-mode-opt opt-basic">BÁSICO</span>
      <span class="clock-mode-opt opt-adv">AVANZADO</span>
    </button>
  </div>`;
 const replacement=`<header class="transport desktop-transport">
 <div class="logo" title="Capzule Desktop"><span class="brand-mark" aria-hidden="true"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" fill="none" aria-hidden="true" focusable="false"><path d="M13 5H12a11 11 0 0 0 0 22h1" stroke="#c5cdd7" stroke-width="3" stroke-linecap="round"/><path d="M19 5h1a11 11 0 0 1 0 22h-1" stroke="#f1f5f9" stroke-width="3" stroke-linecap="round"/><path d="M7 16h4l2-5 4 10 2-5h6" stroke="#f1f5f9" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></span><span class="logo-word">CAPSULE</span></div>
 <div class="transport-main-controls"><div class="transport-buttons">${['btnRewind','btnStop','btnPlay','btnRecord'].map(button).join('')}</div><div class="transport-secondary">${button('btnLoop')}${button('btnMetronome')}</div></div>
 <div class="clock-slot">${clockHtml}</div>
 <div class="tempo-stat"><label for="bpmInput">TEMPO</label><div>${input('bpmInput')}<span>BPM</span></div><div hidden>${button('bpmUp')}${button('bpmDown')}</div></div>
 <div class="transport-utilities">${button('desktopAudio')}${button('btnLiveMic')}<button id="transportMore" class="icon-btn" popovertarget="transportOptions" aria-label="Más controles" title="Rejilla, cuenta previa, canal y archivos"><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="3" cy="8" r="1.4"/><circle cx="8" cy="8" r="1.4"/><circle cx="13" cy="8" r="1.4"/></svg></button></div>
 ${block('master-block')}
 <div id="transportOptions" popover aria-labelledby="sessionPanelTitle"><header class="session-panel-heading"><div><h2 id="sessionPanelTitle">Controles de sesión</h2><p>Ritmo y herramientas de audio</p></div><button type="button" class="session-panel-close" popovertarget="transportOptions" popovertargetaction="hide" aria-label="Cerrar controles de sesión"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 4 8 8M12 4l-8 8" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg></button></header><div class="transport-options-grid"><label>Rejilla${select('gridSnapSelect')}</label><label>Cuenta previa${select('countInSelect')}</label></div><div class="transport-options-tap"><div class="session-tap-copy"><span>Marcar tempo</span><small>Pulsa al ritmo de la canción</small></div>${button('btnTapTempo')}</div><div class="session-record-status"><span>Pistas armadas</span><span id="armedDisplay" aria-live="polite">REC 0/1</span></div><div class="session-tools-heading">HERRAMIENTAS</div><div class="transport-options-tools">${tool('btnOpenFx','Canal y EQ','Entrada, efectos y envíos')}${tool('btnOpenDrums','Batería','Instrumentos y secuenciador')}${tool('btnImport','Importar audio','WAV, MP3, AIFF…')}${tool('btnExportWav','Exportar mezcla','WAV · 24 bits')}</div></div>
 <div hidden>${input('importFile')}${['btnNewProject','btnDemo','btnHelp','btnLogout'].map(button).join('')}<span id="sessionUserName">Este Mac</span></div>
 </header>`;
 return html.replace(/<header class="transport">[\s\S]*?<\/header>/,replacement);
};
