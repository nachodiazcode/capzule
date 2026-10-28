/* Compact headers; keep all event hook classes and the timeline's 84px row height. */
function desktopTrackHeader(track,index){
 const name=escapeHtml(track.name);
 const action=(act,label,title,active)=>`<button type="button" class="btn-track-action ${act==='monitor'?'mon':act==='delete'?'del':act}${active?' active':''}" data-act="${act}" title="${title}" aria-label="${title} · ${name}" ${act==='fx'||act==='delete'?'':`aria-pressed="${!!active}"`}>${label}</button>`;
 const hasFx=(track.fx.eqOn&&(track.fx.eq.some(Boolean)||track.fx.hpf))||track.fx.driveOn||track.fx.compOn||track.fx.delaySend>0||track.fx.reverbSend>0;
 return `<span class="track-color-indicator" style="background:${escapeHtml(track.color)}"></span><div class="track-body">
 <div class="track-top"><span class="track-index">${String(index+1).padStart(2,'0')}</span><span class="track-name-badge" title="Doble clic para renombrar">${name}</span>${action('fx','FX','Canal y efectos',hasFx)}${action('delete','×','Eliminar pista',false)}</div>
 <div class="track-controls"><div class="track-listen-controls">${action('arm','R','Armar para grabar',track.arm)}${action('monitor','E','Escuchar entrada',track.monitor)}</div><div class="track-mix-controls">${action('mute','M','Silenciar',track.mute)}${action('solo','S','Solo',track.solo)}</div><label class="track-pan-control"><span>PAN</span><input class="track-pan" type="range" min="-1" max="1" step="0.01" value="${track.pan}" aria-label="Panorama de ${name}" title="Panorama · doble clic para centrar"><output class="pan-readout">${panText(track.pan)}</output></label></div>
 <div class="track-bottom"><label class="track-input-row"><span class="sr-only">Entrada mono</span><select aria-label="Entrada mono de ${name}">${inputChoices(track)}</select></label><input class="track-vol-slider" type="range" min="-60" max="6" step="0.1" value="${track.volumeDb}" style="accent-color:${escapeHtml(track.color)}" aria-label="Volumen de ${name}" title="Volumen · doble clic para 0 dB"><span class="track-db">${track.volumeDb<=-60?'−∞':fmtDb(track.volumeDb)}</span></div>
 </div><span class="track-meter" title="Pico de salida"><span class="track-meter-fill"></span></span>`;
}
