/* Separar una canción en las seis pistas del modelo y la mezcla original.
   Arrastrar un audio abre el soltador. Archivo ▸ Separar canción en pistas (⇧⌘S). */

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
    <div class="stem-drop-card" data-stem-action="separate">
      <p class="stem-kicker">Separar</p>
      <strong>Suelta la canción</strong>
      <ul class="stem-names">
        <li>Voz</li><li>Guitarra</li><li>Piano</li><li>Bajo</li><li>Batería</li><li>Resto</li>
      </ul>
      <span>Entran las seis pistas completas, alineadas, y la mezcla original queda muda para comparar. Cuerdas, sintes y coros van en Resto.</span>
    </div>
    <button type="button" class="stem-import" data-stem-action="import">Importar el archivo tal cual</button>`;
  document.body.appendChild(overlay);
  overlay.addEventListener('dragover', event => { event.preventDefault(); if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'; });
  overlay.addEventListener('drop', event => {
    event.preventDefault();
    overlay.hidden = true;
    const files = stemAudioFiles(event.dataTransfer?.files || []);
    if (!files.length) { status('Ese archivo no es audio', true); return; }
    if (event.target.closest('[data-stem-action="import"]')) importFiles(files, null, 0);
    else separateFiles(files);
  });
  return overlay;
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

async function separatePath(payload, name) {
  const bridge = window.capzuleStems;
  if (!bridge) throw Error('El separador no está conectado a esta ventana');
  const title = CapzuleStem.songTitle(name);
  stemShowWork(`Separando «${title}»`, 'Primero la voz con el modelo más limpio. Después guitarra, piano, bajo y batería, promediados dos veces. Tarda bastante más que la canción.');
  const stop = bridge.onProgress(data => { if (data?.message) stemShowWork(`Separando «${title}»`, data.message); });
  let jobId = '';
  try {
    const result = await bridge.separate(payload);
    jobId = result.id;
    const live = ensureLive();
    const decoded = [];
    for (const stem of result.stems) {
      stemShowWork(`Separando «${result.title || title}»`, `Cargando ${stem.label}…`);
      const stored = await bridge.read(result.id, stem.id);
      const bytes = stemBytes(stored.audio);
      const copy = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      decoded.push({ stem, buffer: await live.ctx.decodeAudioData(copy) });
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
    requestAnimationFrame(() => {
      const row = document.getElementById('trackHeadersList')?.querySelectorAll('.track-header-row')[firstIndex];
      row?.scrollIntoView({ block: 'nearest' });
    });
    status(`«${result.title || title}» quedó en ${result.stems.length} pistas: Voz, Guitarra, Piano, Bajo, Batería, Resto y la mezcla original muda. ⌘Z deshace.`);
  } finally {
    stop?.();
    if (jobId) bridge.remove(jobId).catch(() => {});
  }
}

async function separateFiles(files) {
  if (separating) { status('Ya se está separando una canción', true); return; }
  if (T.recording) { status('Detén la grabación antes de separar', true); return; }
  const audio = stemAudioFiles(files);
  if (!audio.length) { status('Ese archivo no es audio', true); return; }
  separating = true;
  try {
    for (let index = 0; index < audio.length; index += 1) {
      const file = audio[index];
      if (audio.length > 1) status(`Canción ${index + 1} de ${audio.length}`);
      await separatePath(await stemPayload(file), file.name);
    }
  } catch (error) {
    const message = error?.message || 'No se pudo separar la canción';
    status(message, !/cancelad/i.test(message));
  } finally {
    separating = false;
    stemHideWork();
  }
}

async function separateSong() {
  if (!window.capzuleStems) { status('El separador no está conectado a esta ventana', true); return; }
  if (separating) { status('Ya se está separando una canción', true); return; }
  const picked = await window.capzuleStems.pick();
  if (!picked?.path) return;
  separating = true;
  try {
    await separatePath(picked.path, picked.name);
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

window.addEventListener('dragenter', event => {
  if (!stemDragging(event)) return;
  stemOverlay().hidden = false;
});
window.addEventListener('dragleave', event => {
  if (!stemDragging(event) || event.relatedTarget) return;
  const overlay = document.getElementById('stemDrop');
  if (overlay) overlay.hidden = true;
});
window.addEventListener('dragover', event => {
  if (!stemDragging(event)) return;
  event.preventDefault();
});
window.addEventListener('drop', event => {
  if (!stemDragging(event)) return;
  const overlay = document.getElementById('stemDrop');
  if (overlay) overlay.hidden = true;
  if (event.target.closest?.('#stemDrop')) return;
  event.preventDefault();
  const files = stemAudioFiles(event.dataTransfer?.files || []);
  if (files.length) separateFiles(files);
});

stemInstallButton();
