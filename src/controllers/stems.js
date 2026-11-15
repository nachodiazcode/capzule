/* Separar una canción en las seis pistas del modelo y la mezcla original, o colocarla directo para escucharla.
   Al arrastrar un .wav / .mp3 al estudio pregunta:
   «¿Quieres dividir la pista o quieres colocarla solo para escucharla?» */

let separating = false;

function stemBytes(audio) {
  if (audio instanceof Uint8Array) return audio;
  if (audio?.type === 'Buffer' && Array.isArray(audio.data)) return new Uint8Array(audio.data);
  return new Uint8Array(audio);
}

function stemAudioFiles(files) {
  return [...files].filter(file => file && (CapzuleStem.isAudioName(file.name) || String(file.type || '').startsWith('audio/')));
}

function stemUniqueName(name) {
  const taken = new Set(project.tracks.map(track => String(track.name || '')));
  if (!taken.has(name)) return name;
  let number = 2;
  while (taken.has(`${name} ${number}`)) number += 1;
  return `${name} ${number}`.slice(0, 40);
}

function stemOverlay() {
  let overlay = document.getElementById('stemDrop');
  if (overlay) return overlay;
  overlay = document.createElement('div');
  overlay.id = 'stemDrop';
  overlay.hidden = true;
  overlay.innerHTML = `
    <div class="drop-dock">
      <p class="drop-hint"><b>Suelta tu audio (.wav, .mp3, .m4a…) o video (.mp4, .mov)</b> sobre el estudio o elige directo abajo:</p>
      <div class="drop-zones">
        <div class="drop-zone primary" data-drop="import">
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 4v12M4 10h12"/></svg>
          <strong>Solo para escucharla</strong>
          <small>Coloca el audio o video al instante como pista (mínimo uso de RAM).</small>
        </div>
        <div class="drop-zone" data-drop="separate">
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 5h14M3 10h14M3 15h14"/></svg>
          <strong>Dividir la pista</strong>
          <small>IA: voz, guitarra, piano, bajo, batería y resto.</small>
        </div>
        <div class="drop-zone" data-drop="drums">
          <svg viewBox="0 0 20 20" aria-hidden="true"><ellipse cx="10" cy="7" rx="7" ry="2.5"/><path d="M3 7v6c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5V7"/></svg>
          <strong>Solo la batería</strong>
          <small>IA rápida y liviana.</small>
        </div>
      </div>
    </div>`;
  document.body.appendChild(overlay);
  for (const zone of overlay.querySelectorAll('.drop-zone')) {
    zone.addEventListener('dragenter', () => zone.classList.add('hot'));
    zone.addEventListener('dragover', event => { event.preventDefault(); if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'; zone.classList.add('hot'); });
    zone.addEventListener('dragleave', event => { if (!zone.contains(event.relatedTarget)) zone.classList.remove('hot'); });
    zone.addEventListener('drop', event => {
      event.preventDefault();
      event.stopPropagation();
      stemHideOverlay();
      const files = [...(event.dataTransfer?.files || [])];
      if (!files.length) return;
      const action = zone.dataset.drop;
      if (action === 'import') { importFiles(files, null, 0); return; }
      if (!stemAudioFiles(files).length) { status('Para dividir la pista hace falta un archivo de audio o video (mp3, wav, mp4, mov…)', true); return; }
      separateFiles(files, action === 'drums' ? 'drums' : undefined);
    });
  }
  return overlay;
}

let stemHideTimer = 0;
function stemHideOverlay() {
  clearTimeout(stemHideTimer);
  const overlay = document.getElementById('stemDrop');
  if (!overlay) return;
  overlay.hidden = true;
  overlay.querySelectorAll('.drop-zone.hot').forEach(zone => zone.classList.remove('hot'));
}

// Cuadro de decisión al soltar un .wav / .mp3 sobre el arreglo o la ventana.
let dropChoiceResolve = null;
function ensureAudioDropDialog() {
  let dlg = document.getElementById('audioDropChoiceDialog');
  if (dlg) return dlg;
  dlg = document.createElement('dialog');
  dlg.id = 'audioDropChoiceDialog';
  dlg.className = 'audio-drop-dialog';
  dlg.innerHTML = `
    <div class="audio-drop-card">
      <header class="audio-drop-head">
        <span class="audio-drop-badge">IMPORTAR AUDIO</span>
        <button type="button" class="audio-drop-close" data-drop-choice="cancel" aria-label="Cancelar">×</button>
      </header>
      <h3 class="audio-drop-title">¿Quieres dividir la pista o quieres colocarla solo para escucharla?</h3>
      <p class="audio-drop-file" id="audioDropFileName"></p>
      <div class="audio-drop-options">
        <button type="button" class="audio-drop-opt primary" data-drop-choice="listen">
          <span class="opt-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path d="M4 12h3l2.5-6 4.5 12 2.5-6H20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
          </span>
          <span class="opt-body">
            <strong>Colocarla solo para escucharla</strong>
            <small>La pone directo en una pista de audio al instante, casi sin usar RAM, lista para tocar o grabar encima.</small>
          </span>
        </button>
        <button type="button" class="audio-drop-opt split" data-drop-choice="separate">
          <span class="opt-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
          </span>
          <span class="opt-body">
            <strong>Dividir la pista (6 pistas + mezcla)</strong>
            <small>Separa con IA en Voz, Guitarra, Piano, Bajo, Batería y Resto en pistas independientes.</small>
          </span>
        </button>
      </div>
      <footer class="audio-drop-foot">
        <button type="button" class="audio-drop-sub" data-drop-choice="drums">Extraer solo la batería (rápido)</button>
        <button type="button" class="audio-drop-cancel" data-drop-choice="cancel">Cancelar</button>
      </footer>
    </div>`;
  document.body.appendChild(dlg);
  dlg.addEventListener('click', event => {
    const btn = event.target.closest('[data-drop-choice]');
    if (btn) {
      const choice = btn.dataset.dropChoice;
      dlg.close(choice);
      return;
    }
    if (event.target === dlg) dlg.close('cancel');
  });
  dlg.addEventListener('close', () => {
    const resolve = dropChoiceResolve;
    dropChoiceResolve = null;
    if (resolve) resolve(dlg.returnValue || 'cancel');
  });
  return dlg;
}

function askAudioDropChoice(files) {
  const dlg = ensureAudioDropDialog();
  if (dlg.open) dlg.close('cancel');
  const names = files.map(f => f.name).filter(Boolean);
  const label = names.length === 1
    ? `Archivo: «${names[0]}»`
    : `${names.length} archivos: ${names.slice(0, 2).map(n => `«${n}»`).join(', ')}${names.length > 2 ? '…' : ''}`;
  const labelEl = dlg.querySelector('#audioDropFileName');
  if (labelEl) labelEl.textContent = label;
  dlg.returnValue = 'cancel';
  return new Promise(resolve => {
    dropChoiceResolve = resolve;
    dlg.showModal();
    dlg.querySelector('[data-drop-choice="listen"]')?.focus({ preventScroll: true });
  });
}

async function handleDroppedFiles(files, trackIndex = null, beat = 0) {
  const list = [...(files || [])];
  if (!list.length) return;
  if (!CapzuleStem.shouldPromptAudioDrop(list)) {
    await importFiles(list, trackIndex, beat ?? 0);
    return;
  }
  const choice = await askAudioDropChoice(list);
  if (!choice || choice === 'cancel') return;
  if (choice === 'listen') {
    await importFiles(list, trackIndex, beat ?? 0);
    return;
  }
  const promptAudios = list.filter(CapzuleStem.isPromptAudioFile);
  const others = list.filter(f => !CapzuleStem.isPromptAudioFile(f));
  if (others.length) await importFiles(others, trackIndex, beat ?? 0);
  if (promptAudios.length) {
    await separateFiles(promptAudios, choice === 'drums' ? 'drums' : undefined);
  }
}

function stemWork() {
  let work = document.getElementById('stemWork');
  if (work) return work;
  work = document.createElement('div');
  work.id = 'stemWork';
  work.hidden = true;
  work.innerHTML = `<div class="stem-work-card" role="status" aria-live="polite"><strong></strong><span></span><button type="button">Cancelar</button></div>`;
  document.body.appendChild(work);
  work.querySelector('button').addEventListener('click', () => window.capzuleStems?.cancel());
  return work;
}

function stemShowWork(title, detail) {
  const work = stemWork();
  work.hidden = false;
  work.querySelector('strong').textContent = title;
  work.querySelector('span').textContent = detail;
}

function stemHideWork() {
  const work = document.getElementById('stemWork');
  if (work) work.hidden = true;
}

async function stemPayload(file) {
  const bridge = window.capzuleStems;
  let filePath = '';
  try { filePath = bridge.pathForFile(file) || ''; } catch { /* el archivo puede no tener ruta */ }
  if (filePath) return filePath;
  if (file.size > 120 * 1024 * 1024) throw Error('Ese archivo es muy grande. Suéltalo desde el Finder.');
  return { name: file.name, audio: new Uint8Array(await file.arrayBuffer()) };
}

async function separatePath(payload, name, onlyStem) {
  const bridge = window.capzuleStems;
  if (!bridge) throw Error('El separador no está conectado a esta ventana');
  const title = CapzuleStem.songTitle(name);
  stemShowWork(`Separando «${title}»`, onlyStem === 'drums' ? 'Aislando la batería con el modelo de IA…' : 'Primero la voz con el modelo más limpio. Después guitarra, piano, bajo y batería, promediados dos veces. Tarda bastante más que la canción.');
  const stop = bridge.onProgress(data => { if (data?.message) stemShowWork(`Separando «${title}»`, data.message); });
  let jobId = '';
  try {
    const result = await bridge.separate(payload);
    jobId = result.id;
    const live = ensureLive();
    const decoded = [];
    const stemsToLoad = onlyStem ? result.stems.filter(s => s.id === onlyStem) : result.stems;
    for (const stem of stemsToLoad) {
      stemShowWork(`Separando «${result.title || title}»`, `Cargando ${stem.label}…`);
      const stored = await bridge.read(result.id, stem.id);
      let bytes = stemBytes(stored.audio);
      stored.audio = null;
      const copy = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      bytes = null;
      decoded.push({ stem, buffer: await live.ctx.decodeAudioData(copy) });
      await new Promise(resolve => setTimeout(resolve, 0));
    }
    const firstIndex = project.tracks.length;
    const ids = [];
    for (const item of decoded) {
      const bufferId = nextId('b');
      buffers.set(bufferId, item.buffer);
      peakOf(bufferId);
      const track = makeTrack(stemUniqueName(item.stem.track));
      track.arm = false;
      track.monitor = false;
      track.mute = !!item.stem.muted;
      const clipId = nextId('c');
      track.clips.push({ id: clipId, kind: 'audio', bufferId, start: 0, offset: 0, dur: item.buffer.duration, gainDb: 0, muted: false, name: item.stem.label, take: null });
      project.tracks.push(track);
      if (!item.stem.muted) ids.push(clipId);
    }
    ui.selTrack = firstIndex;
    ui.sel = new Set(ids);
    syncEngine(live);
    commit('separar canción');
    refreshAll();
    if (typeof reschedule === 'function') reschedule();
    if (typeof pruneOrphanBuffers === 'function') pruneOrphanBuffers();
    requestAnimationFrame(() => {
      const row = document.getElementById('trackHeadersList')?.querySelectorAll('.track-header-row')[firstIndex];
      row?.scrollIntoView({ block: 'nearest' });
    });
    if (onlyStem) {
      const label = stemsToLoad[0]?.label || 'Batería';
      status(`✓ «${label} · ${result.title || title}» lista en su propia pista. Guardado instantáneo.`);
    } else {
      status(`«${result.title || title}» quedó en ${result.stems.length} pistas: Voz, Guitarra, Piano, Bajo, Batería, Resto y la mezcla original muda. ⌘Z deshace.`);
    }
  } finally {
    stop?.();
    if (jobId) bridge.remove(jobId).catch(() => {});
  }
}

async function separateFiles(files, onlyStem) {
  if (separating) { status('Ya se está separando una canción', true); return; }
  if (T.recording) { status('Detén la grabación antes de separar', true); return; }
  const audio = stemAudioFiles(files);
  if (!audio.length) { status('Ese archivo no es audio', true); return; }
  separating = true;
  try {
    for (let index = 0; index < audio.length; index += 1) {
      const file = audio[index];
      if (audio.length > 1) status(`Canción ${index + 1} de ${audio.length}`);
      await separatePath(await stemPayload(file), file.name, onlyStem);
    }
  } catch (error) {
    const message = error?.message || 'No se pudo separar la canción';
    status(message, !/cancelad/i.test(message));
  } finally {
    separating = false;
    stemHideWork();
  }
}

async function separateSong(onlyStem) {
  if (!window.capzuleStems) { status('El separador no está conectado a esta ventana', true); return; }
  if (separating) { status('Ya se está separando una canción', true); return; }
  const picked = await window.capzuleStems.pick();
  if (!picked?.path) return;
  separating = true;
  try {
    await separatePath(picked.path, picked.name, onlyStem);
  } catch (error) {
    const message = error?.message || 'No se pudo separar la canción';
    status(message, !/cancelad/i.test(message));
  } finally {
    separating = false;
    stemHideWork();
  }
}

function stemInstallButton() {
  const importBtn = document.getElementById('btnImport');
  if (!importBtn || document.getElementById('btnSeparate')) return;
  const button = document.createElement('button');
  button.type = 'button';
  button.id = 'btnSeparate';
  button.className = 'icon-btn';
  button.title = 'Separar en voz, guitarra, piano, bajo, batería y resto · ⇧⌘S';
  button.setAttribute('popovertarget', 'transportOptions');
  button.setAttribute('popovertargetaction', 'hide');
  button.innerHTML = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M1 2h10M1 6h10M1 10h10" fill="none" stroke="currentColor" stroke-width="1.3"/></svg><span class="session-action-copy"><span class="overflow-caption">Separar</span><small>Seis pistas y la mezcla</small></span>';
  importBtn.after(button);
  button.addEventListener('click', () => separateSong());
}

function stemDragging(event) {
  return [...(event.dataTransfer?.types || [])].includes('Files');
}

// Arrastrar archivos muestra el soltador sin tapar el arreglo: las pistas siguen recibiendo el archivo.
window.addEventListener('dragenter', event => {
  if (!stemDragging(event)) return;
  stemOverlay().hidden = false;
});
window.addEventListener('dragleave', event => {
  if (!stemDragging(event) || event.relatedTarget) return;
  stemHideOverlay();
});
window.addEventListener('dragover', event => {
  if (!stemDragging(event)) return;
  event.preventDefault();
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
  clearTimeout(stemHideTimer);
  stemHideTimer = setTimeout(stemHideOverlay, 400);
});
window.addEventListener('dragend', stemHideOverlay);
window.addEventListener('drop', event => {
  if (!stemDragging(event)) return;
  stemHideOverlay();
  // Una pista o una zona del soltador ya lo tomaron.
  if (event.defaultPrevented) return;
  event.preventDefault();
  const files = [...(event.dataTransfer?.files || [])];
  if (files.length) handleDroppedFiles(files, null, 0);
});

stemInstallButton();
