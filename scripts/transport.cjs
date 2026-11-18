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
          <span class="clock-hdr-lbl">PULSO</span>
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
 <div class="logo" title="Capsule V2.5.0"><span class="brand-mark" aria-hidden="true"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" fill="none" aria-hidden="true" focusable="false"><defs><linearGradient id="cmHdrGold" x1="6" y1="3" x2="26" y2="29" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#f8e3ab"/><stop offset="0.48" stop-color="#cfa052"/><stop offset="1" stop-color="#8b6220"/></linearGradient><radialGradient id="cmHdrDome" cx="14" cy="12" r="11" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#2b241b"/><stop offset="0.55" stop-color="#121418"/><stop offset="1" stop-color="#090a0d"/></radialGradient></defs><rect x="1.5" y="1.5" width="29" height="29" rx="7.2" fill="#17191e" stroke="#3a3f49" stroke-width="1.1"/><circle cx="16" cy="4.1" r="0.95" fill="#f6c465"/><circle cx="16" cy="27.9" r="0.95" fill="#d89e43"/><circle cx="16" cy="16" r="10.1" fill="url(#cmHdrDome)" stroke="url(#cmHdrGold)" stroke-width="2.4"/><path d="M9.2 16h2.1l1.2-3.2 1.6 6.4 1.9-8.4 1.9 9.2 1.7-6.2 1.2 2.2h2" stroke="#ffe094" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"/></svg></span><span class="logo-word">CAPSULE</span><span class="logo-mastering-tag">V2.5.0</span></div>
 <div class="transport-main-controls"><div class="transport-buttons">${['btnRewind','btnStop','btnPlay','btnRecord'].map(button).join('')}</div><div class="transport-secondary">${button('btnLoop')}${button('btnMetronome')}</div></div>
 <div class="clock-slot">${clockHtml}</div>
 <div class="tempo-stat"><label for="bpmInput">TEMPO</label><div>${input('bpmInput')}<span>BPM</span></div><div hidden>${button('bpmUp')}${button('bpmDown')}</div></div>
 <div class="transport-utilities">${button('desktopAudio')}${button('btnLiveMic')}${button('btnSaveRecording')}<button type="button" id="btnOpenCoverBar" title="Capzule Cover · Editor de video musical, Auto-Sync y letra · ⌥⇧⌘C"><svg viewBox="0 0 16 16" aria-hidden="true"><rect x="1.6" y="3" width="12.8" height="10" rx="2"/><path d="M6.6 5.8l4 2.2-4 2.2z" fill="currentColor" stroke="none"/></svg><span>Cover</span></button><button type="button" id="btnOpenMastering" title="Masterizar la mezcla para Apple Music, Álbum Vinilo Analógico o CD · ⌥⇧⌘M"><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.2"/><circle cx="8" cy="8" r="2"/><path d="M8 1.8v2M8 12.2v2"/></svg><span>MASTERIZAR</span></button><button id="transportMore" class="icon-btn" popovertarget="transportOptions" aria-label="Más controles" title="Rejilla, cuenta previa, Mezcla Inteligente y archivos"><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="3" cy="8" r="1.4"/><circle cx="8" cy="8" r="1.4"/><circle cx="13" cy="8" r="1.4"/></svg></button></div>
 ${block('master-block')}
 <div id="transportOptions" popover aria-labelledby="sessionPanelTitle"><header class="session-panel-heading"><div><h2 id="sessionPanelTitle">Controles de sesión</h2><p>Ritmo, mezcla inteligente y exportación</p></div><button type="button" class="session-panel-close" popovertarget="transportOptions" popovertargetaction="hide" aria-label="Cerrar controles de sesión"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 4 8 8M12 4l-8 8" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg></button></header><div class="transport-options-grid"><label>Rejilla${select('gridSnapSelect')}</label><label>Cuenta previa${select('countInSelect')}</label></div><div class="transport-options-tap"><div class="session-tap-copy"><span>Marcar tempo</span><small>Pulsa al ritmo de la canción</small></div>${button('btnTapTempo')}</div><div class="session-record-status"><span>Pistas armadas</span><span id="armedDisplay" aria-live="polite">REC 0/1</span></div><div class="session-theme"><span>TEMA</span><div class="session-theme-choices" role="radiogroup" aria-label="Tema del estudio"><button type="button" data-studio-theme-choice="oscuro" aria-checked="true">Oscuro</button><button type="button" data-studio-theme-choice="claro" aria-checked="false">Claro</button><button type="button" data-studio-theme-choice="morado" aria-checked="false">Morado</button><button type="button" data-studio-theme-choice="protools" aria-checked="false">Pro Tools</button><button type="button" data-studio-theme-choice="logic" aria-checked="false">Logic Pro</button><button type="button" data-studio-theme-choice="gold" aria-checked="false">Gold</button></div></div><div class="session-tools-heading">ESTUDIO CAPSULE MASTERING</div><div class="transport-options-tools"><button type="button" id="btnTransportSmartMix" class="icon-btn" popovertarget="transportOptions" popovertargetaction="hide" title="Analiza tus pistas, detecta el estilo y mezcla automáticamente · ⇧⌘M"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M6 1l1.2 3.2L10.5 5.4 7.2 6.6 6 10 4.8 6.6 1.5 5.4l3.3-1.2z" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/></svg><span class="session-action-copy"><span class="overflow-caption">Mezcla Inteligente</span><small>Detecta estilo · ⇧⌘M</small></span></button><button type="button" id="btnTransportCover" class="icon-btn" popovertarget="transportOptions" popovertargetaction="hide" title="Estudio de edición de video cover: Auto-Sync cámara + estudio, 16:9 / 9:16, letra y color · ⌥⇧⌘C"><svg viewBox="0 0 12 12" aria-hidden="true"><rect x="1" y="2.2" width="10" height="7.6" rx="1.4" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M4.8 4.4l3.2 1.6-3.2 1.6z" fill="currentColor"/></svg><span class="session-action-copy"><span class="overflow-caption">Capzule Cover</span><small>Video &amp; Sync · ⌥⇧⌘C</small></span></button>${tool('btnOpenFx','Canal y EQ','Entrada, efectos y envíos')}${tool('btnOpenDrums','Batería','Instrumentos y secuenciador')}${tool('btnImport','Importar audio, MIDI o video','WAV, M4A, MID, MP4, MOV…')}${tool('btnExportWav','Exportar mezcla','WAV · 24 bits')}</div></div>
 <div hidden>${input('importFile')}${['btnNewProject','btnDemo','btnHelp','btnLogout'].map(button).join('')}<span id="sessionUserName">Este Mac</span></div>
 </header>`;
 return html.replace(/<header class="transport">[\s\S]*?<\/header>/,replacement);
};
