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
 <div class="logo" title="Capsule V2.5.0"><span class="brand-mark" aria-hidden="true"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" fill="none" aria-hidden="true" focusable="false"><defs><linearGradient id="cmHdrEqBg" x1="16" y1="2" x2="16" y2="30" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#1b2336"/><stop offset="0.55" stop-color="#121827"/><stop offset="1" stop-color="#0b0f1a"/></linearGradient><linearGradient id="cmHdrEqRim" x1="4" y1="2" x2="28" y2="30" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#c4b5fd" stop-opacity="0.7"/><stop offset="0.5" stop-color="#60a5fa" stop-opacity="0.38"/><stop offset="1" stop-color="#1e293b" stop-opacity="0.85"/></linearGradient><linearGradient id="cmHdrEqArea" x1="16" y1="9" x2="16" y2="23" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#c4b5fd" stop-opacity="0.72"/><stop offset="0.6" stop-color="#8b5cf6" stop-opacity="0.45"/><stop offset="1" stop-color="#6366f1" stop-opacity="0.08"/></linearGradient><linearGradient id="cmHdrEqCyan" x1="3" y1="12" x2="29" y2="22" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#7dd3fc" stop-opacity="0.3"/><stop offset="1" stop-color="#38bdf8" stop-opacity="0.05"/></linearGradient><linearGradient id="cmHdrEqLine" x1="3" y1="16" x2="29" y2="10" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#7dd3fc"/><stop offset="0.4" stop-color="#a78bfa"/><stop offset="1" stop-color="#ddd6fe"/></linearGradient><clipPath id="cmHdrEqClip"><rect x="2.2" y="2.2" width="27.6" height="27.6" rx="6.6"/></clipPath></defs><rect x="1.5" y="1.5" width="29" height="29" rx="7.2" fill="url(#cmHdrEqBg)" stroke="url(#cmHdrEqRim)" stroke-width="1.2"/><g clip-path="url(#cmHdrEqClip)"><line x1="2" y1="22.5" x2="30" y2="22.5" stroke="#94a3b8" stroke-opacity="0.25" stroke-width="0.9"/><line x1="16" y1="3" x2="16" y2="29" stroke="#94a3b8" stroke-opacity="0.15" stroke-width="0.8"/><line x1="22.5" y1="3" x2="22.5" y2="29" stroke="#94a3b8" stroke-opacity="0.15" stroke-width="0.8"/><path d="M2 20.5 C7 21.4, 11.5 16.2, 17 12.2 C21.5 9.2, 25.5 8.8, 30 8.8 L30 22.5 L2 22.5 Z" fill="url(#cmHdrEqCyan)"/><path d="M2 20.5 C7 21.4, 11.5 16.2, 17 12.2 C21.5 9.2, 25.5 8.8, 30 8.8" stroke="#93c5fd" stroke-opacity="0.68" stroke-width="1.2" stroke-linecap="round"/><path d="M2 21.6 C7.5 22.2, 12.5 18.2, 18 13.8 C22.5 10.3, 26 9.8, 30 9.7 L30 22.5 L2 22.5 Z" fill="url(#cmHdrEqArea)"/><path d="M2 21.6 C7.5 22.2, 12.5 18.2, 18 13.8 C22.5 10.3, 26 9.8, 30 9.7" stroke="url(#cmHdrEqLine)" stroke-width="1.85" stroke-linecap="round"/><circle cx="17.6" cy="14.1" r="4.2" fill="#c084fc" fill-opacity="0.34"/><circle cx="17.6" cy="14.1" r="2.1" fill="#f3e8ff" stroke="#ffffff" stroke-opacity="0.85" stroke-width="0.7"/></g></svg></span><span class="logo-word">CAPSULE</span><span class="logo-mastering-tag">V2.5.0</span></div>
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
