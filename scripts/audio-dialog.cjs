'use strict';
module.exports = `<dialog id="desktopAudioDialog" aria-labelledby="desktopAudioTitle" aria-describedby="desktopAudioDescription">
  <header class="audio-dialog-header">
    <div class="audio-dialog-emblem" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><path d="M4 10v4m4-8v12m4-15v18m4-15v12m4-8v4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></div>
    <div class="audio-dialog-title"><h3 id="desktopAudioTitle">Dispositivos de audio</h3><p id="desktopAudioDescription">Elige cómo grabas y por dónde escuchas tu sesión.</p></div>
    <form method="dialog"><button class="audio-dialog-dismiss" type="submit" aria-label="Cerrar dispositivos de audio"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 4 8 8M12 4l-8 8" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg></button></form>
  </header>
  <div class="audio-dialog-body">
    <section class="audio-device-section" aria-labelledby="audioInputHeading">
      <div class="audio-section-heading"><h4 id="audioInputHeading">Entrada</h4><span>GRABACIÓN</span></div>
      <div class="audio-input-fields"><label for="desktopInput">Dispositivo<select id="desktopInput"></select></label><label for="desktopMono">Canal mono<select id="desktopMono"><option value="0">Entrada 1</option><option value="1">Entrada 2</option></select></label></div>
      <p class="audio-field-help">El canal se asigna a la pista seleccionada.</p>
    </section>
    <section class="audio-device-section" aria-labelledby="audioOutputHeading">
      <div class="audio-section-heading"><h4 id="audioOutputHeading">Salida</h4><span>REPRODUCCIÓN</span></div>
      <label for="desktopOutput">Dispositivo<select id="desktopOutput"></select></label>
    </section>
    <div class="audio-engine-status"><span class="audio-status-label">INFORMACIÓN DE AUDIO</span><p id="desktopAudioInfo" role="status"></p></div>
    <p class="audio-monitor-help">Activa <kbd>E</kbd> en la pista para escuchar la entrada. Si usas monitoreo directo, contrólalo desde tu interfaz.</p>
    <div class="audio-device-refresh"><span>¿No aparece tu dispositivo?</span><button id="desktopAudioRefresh" type="button">Autorizar y actualizar</button></div>
  </div>
  <footer class="audio-dialog-footer"><button id="desktopAudioClose" type="button">Cancelar</button><button id="desktopAudioApply" type="button">Aplicar cambios</button></footer>
</dialog>`;
