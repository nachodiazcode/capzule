/* Audio y video en el arreglo (Edición de Covers).
   - Un video (.mp4, .mov, .m4v, .mkv, .webm) entra como clip de audio editable (cortar, mover, ganancia, EQ, efectos)
     y sincroniza la ventana flotante de video con compensación de latencia.
   - Permite exportar el cover en MP4 con la mezcla nueva o el master final (Apple Music / Vinilo / CD).
   - Optimizado para usar la menor RAM posible en Mac de 8 GB. */

const mediaStore = { db: null, urls: new Map(), info: new Map(), loading: new Map(), missing: new Set(), pending: new Set() };
let coverExporting = false;

function mediaDb() {
  if (mediaStore.db) return Promise.resolve(mediaStore.db);
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('capzule-video', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('videos');
    request.onsuccess = () => { mediaStore.db = request.result; resolve(mediaStore.db); };
    request.onerror = () => reject(request.error);
  });
}

function mediaOp(mode, run) {
  return mediaDb().then(db => new Promise((resolve, reject) => {
    const tx = db.transaction('videos', mode);
    const request = run(tx.objectStore('videos'));
    tx.oncomplete = () => resolve(request?.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  }));
}

function mediaBytes(audio) {
  if (audio instanceof Uint8Array) return audio;
  if (audio?.type === 'Buffer' && Array.isArray(audio.data)) return new Uint8Array(audio.data);
  return new Uint8Array(audio);
}

// Archivos rearmados en la ventana (Archivo → Abrir recientes): conservan su ruta en el disco.
const mediaKnownPaths = new WeakMap();

function mediaPathOf(file) {
  try { return mediaKnownPaths.get(file) || window.capzuleMedia?.pathForFile(file) || ''; } catch { return ''; }
}

// Lee la cabecera del video: tamaño del cuadro y duración. null si Chromium no sabe mostrarlo.
function mediaProbe(url) {
  return new Promise(resolve => {
    const video = document.createElement('video');
    video.muted = true;
    video.preload = 'metadata';
    let timer = 0;
    const done = info => {
      clearTimeout(timer);
      video.onloadedmetadata = video.onerror = null;
      video.removeAttribute('src');
      video.load();
      resolve(info);
    };
    timer = setTimeout(() => done(null), 12000);
    video.onloadedmetadata = () => done({ width: video.videoWidth, height: video.videoHeight, duration: video.duration });
    video.onerror = () => done(null);
    video.src = url;
  });
}

// El audio del video. Primero el decodificador de la ventana; si no puede, o el archivo es grande, FFmpeg.
async function mediaDecode(file, ctx, overridePath) {
  const bridge = window.capzuleMedia;
  const filePath = overridePath || mediaPathOf(file);
  const viaFfmpeg = async () => {
    const out = await bridge.extractAudio(filePath);
    if (out?.noAudio) return null;
    let bytes = mediaBytes(out.audio);
    out.audio = null;
    const copy = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    bytes = null;
    return ctx.decodeAudioData(copy);
  };
  const canFfmpeg = !!(filePath && bridge?.extractAudio);
  if (file.size > CapzuleMedia.BIG_VIDEO && canFfmpeg) return viaFfmpeg();
  try {
    return await ctx.decodeAudioData(await file.arrayBuffer());
  } catch (error) {
    if (canFfmpeg) return viaFfmpeg();
    throw error;
  }
}

function mediaNewVideoId() {
  return `v${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

async function importVideos(files, trackIndex, beat) {
  const engine = ensureLive();
  let target = trackIndex;
  let placed = 0;
  let shown = 0;
  const audioOnly = [];
  const fresh = [];
  const notes = [];
  for (const file of files) {
    const title = CapzuleMedia.baseName(file.name);
    status(`Leyendo video «${title}»…`, true);
    let activeBlob = file;
    let filePath = mediaPathOf(file);
    let url = URL.createObjectURL(activeBlob);
    let info = await mediaProbe(url);
    if (!info && filePath && window.capzuleMedia?.transcodeVideo) {
      status(`Adaptando formato de video «${title}» (H.264)…`, true);
      try {
        const transcoded = await window.capzuleMedia.transcodeVideo(filePath);
        if (transcoded?.video) {
          URL.revokeObjectURL(url);
          const vBytes = mediaBytes(transcoded.video);
          activeBlob = new Blob([vBytes], { type: 'video/mp4' });
          if (transcoded.tempPath) filePath = transcoded.tempPath;
          url = URL.createObjectURL(activeBlob);
          info = await mediaProbe(url);
        }
      } catch { /* si falla la conversión sigue con su audio */ }
    }
    if (info && !info.width) { URL.revokeObjectURL(url); audioOnly.push(file); continue; }
    let buffer;
    let silentWhy = '';
    try {
      buffer = await mediaDecode(file, engine.ctx, filePath);
      if (!buffer) silentWhy = 'no tiene sonido';
    } catch (error) {
      if (!info || !Number.isFinite(Number(info.duration))) {
        URL.revokeObjectURL(url);
        status(`No se pudo leer el audio de «${title}»${error?.message ? ` (${error.message})` : ''}`, true);
        continue;
      }
      buffer = null;
      silentWhy = 'tiene un audio que no se pudo leer (instala FFmpeg o suéltalo desde el Finder)';
    }
    if (!buffer) {
      const seconds = Number(info?.duration);
      if (!Number.isFinite(seconds) || seconds <= 0) { URL.revokeObjectURL(url); status(`«${title}» no tiene audio`, true); continue; }
      buffer = new AudioBuffer({ length: Math.max(1, Math.ceil(seconds * engine.ctx.sampleRate)), numberOfChannels: 1, sampleRate: engine.ctx.sampleRate });
    }
    let videoId = null;
    if (info) {
      videoId = mediaNewVideoId();
      mediaStore.pending.add(videoId);
      fresh.push(videoId);
      const record = { name: file.name, type: activeBlob.type || file.type, width: info.width, height: info.height, duration: info.duration, sourcePath: filePath || '', added: Date.now() };
      mediaStore.urls.set(videoId, url);
      mediaStore.info.set(videoId, record);
      status(`Guardando el video de «${title}» en este Mac…`, true);
      try { await mediaOp('readwrite', store => store.put({ ...record, blob: activeBlob }, videoId)); }
      catch { status(`No se pudo guardar el video de «${title}»: se verá hasta cerrar Capzule`, true); }
    } else {
      URL.revokeObjectURL(url);
    }
    const bufferId = nextId('b');
    buffers.set(bufferId, buffer);
    peakOf(bufferId);
    let track = project.tracks[target];
    if (!track || (placed > 0 && trackIndex == null)) {
      track = makeTrack(title.slice(0, 32));
      project.tracks.push(track);
      target = project.tracks.length - 1;
    }
    const clip = { id: nextId('c'), kind: 'audio', bufferId, start: Math.max(0, beat ?? ui.playBeat), offset: 0, dur: buffer.duration, gainDb: 0, muted: false, name: title, take: null };
    if (videoId) { clip.videoId = videoId; clip.videoName = file.name; shown += 1; }
    else status(`El video de «${title}» no se puede mostrar en Capzule: quedó solo su audio`, true);
    track.clips.push(clip);
    if (silentWhy) notes.push(`«${title}» ${silentWhy}: entró con un clip mudo del mismo largo`);
    placed += 1;
    if (trackIndex != null) target += 1;
  }
  if (placed) {
    syncEngine(engine);
    commit(shown ? 'importar video' : 'importar audio');
    refreshAll();
    reschedule();
    if (shown) {
      mediaPreview.userClosed = false;
      mediaSaveState({ closed: false });
      mediaShowPreview(true);
      status(placed === 1 ? 'Video cover listo: corta, mezcla, graba encima o exporta el MP4 final' : `${placed} videos importados, cada uno en su pista`);
    } else {
      status(`${placed} ${placed === 1 ? 'archivo importado' : 'archivos importados'}`);
    }
  } else if (!audioOnly.length) {
    status('No se importó ningún video', true);
  }
  if (notes.length) status(notes.join(' · '), true);
  for (const id of fresh) mediaStore.pending.delete(id);
  if (audioOnly.length) await importAudios(audioOnly, trackIndex == null ? null : target, beat);
}

// Importa audios (.wav, .mp3, .m4a AAC/ALAC, .aiff, .caf, .flac…) con respaldo nativo FFmpeg/afconvert en macOS.
async function importAudios(files, trackIndex, beat) {
  const e = ensureLive();
  let target = trackIndex;
  let placed = 0;
  for (const file of files) {
    try {
      const buffer = await mediaDecode(file, e.ctx);
      if (!buffer) throw Error('sin señal de audio');
      const bufferId = nextId('b');
      buffers.set(bufferId, buffer);
      peakOf(bufferId);
      const cleanName = String(file.name || 'Audio').replace(/\.[^.]+$/, '');
      let track = project.tracks[target];
      if (!track || (placed > 0 && trackIndex == null)) {
        track = makeTrack(cleanName.slice(0, 32) || 'Audio');
        project.tracks.push(track);
        target = project.tracks.length - 1;
      }
      track.clips.push({
        id: nextId('c'),
        kind: 'audio',
        bufferId,
        start: Math.max(0, beat ?? ui.playBeat),
        offset: 0,
        dur: buffer.duration,
        gainDb: 0,
        muted: false,
        name: cleanName || 'Audio',
        take: null,
      });
      placed += 1;
      if (trackIndex != null) target += 1;
    } catch (error) {
      status(`No se pudo leer "${file.name}"${error?.message ? ` (${error.message})` : ''}`, true);
    }
  }
  if (placed) {
    syncEngine(e);
    commit('importar audio');
    refreshAll();
    reschedule();
    status(`${placed} ${placed === 1 ? 'archivo importado' : 'archivos importados'}`);
  }
}

// Síntesis ligera de percusión MIDI (incluye Aro / Side-Stick de jazz, Ride y Plato además de Bombo/Caja/Charles/Tom).
function midiDrumHit(ctx, dest, voice, when, velocity = 1, sources) {
  const v = Math.max(0.05, Math.min(1.4, Number(velocity) || 0.8));
  const add = node => { if (sources) { sources.add(node); node.onended = () => sources.delete(node); } };
  if (voice === 'Aro') {
    for (const [f, amp] of [[840, 0.42], [1760, 0.28]]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, when);
      osc.frequency.exponentialRampToValueAtTime(f * 0.72, when + 0.032);
      gain.gain.setValueAtTime(v * amp, when);
      gain.gain.exponentialRampToValueAtTime(0.0008, when + 0.038);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(when);
      osc.stop(when + 0.045);
      add(osc);
    }
    return;
  }
  if (voice === 'Ride' || voice === 'Plato') {
    const dur = voice === 'Plato' ? 0.58 : 0.28;
    const len = Math.max(64, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let seed = voice === 'Plato' ? 29311 : 14741;
    for (let i = 0; i < len; i += 1) {
      seed = (seed * 16807) % 2147483647;
      data[i] = ((seed / 2147483647) * 2 - 1) * Math.exp(-i / (ctx.sampleRate * (voice === 'Plato' ? 0.22 : 0.09)));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = voice === 'Plato' ? 3600 : 5200;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(v * (voice === 'Plato' ? 0.24 : 0.16), when);
    gain.gain.exponentialRampToValueAtTime(0.0008, when + dur);
    noise.connect(hp);
    hp.connect(gain);
    gain.connect(dest);
    noise.start(when);
    add(noise);
    if (voice === 'Ride') {
      const bell = ctx.createOscillator();
      const bg = ctx.createGain();
      bell.type = 'sine';
      bell.frequency.setValueAtTime(3280, when);
      bg.gain.setValueAtTime(v * 0.06, when);
      bg.gain.exponentialRampToValueAtTime(0.0005, when + 0.14);
      bell.connect(bg);
      bg.connect(dest);
      bell.start(when);
      bell.stop(when + 0.15);
      add(bell);
    }
    return;
  }
  if (typeof drumHit === 'function') {
    drumHit(ctx, dest, voice, when, v, sources);
  }
}

// Importa archivos MIDI estándar (.mid / .midi) creando pistas editables sin consumir memoria de audio y cargando su tablatura en ⌘P.
async function importMidis(files, trackIndex, beat) {
  const e = ensureLive();
  let target = trackIndex;
  let totalTracks = 0;
  let lastTitle = '';
  let appliedBpm = null;
  const sessionWasEmpty = contentEndBeats() < 0.01;

  for (const file of files) {
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const parsed = CapzuleMedia.parseMidiSession(bytes, CapzuleMedia.baseName(file.name));
      lastTitle = parsed.title;
      if (sessionWasEmpty && appliedBpm === null && parsed.bpm) {
        project.bpm = clamp(Math.round(parsed.bpm), 40, 280);
        const bpmEl = document.getElementById('bpmInput');
        if (bpmEl) bpmEl.value = String(project.bpm);
        appliedBpm = project.bpm;
      }
      const startBeat = Math.max(0, beat ?? ui.playBeat);
      for (let i = 0; i < parsed.tracks.length; i += 1) {
        const mTrack = parsed.tracks[i];
        let track = project.tracks[target];
        const canReuse = track && track.clips.length === 0 && totalTracks === 0;
        if (!canReuse) {
          track = makeTrack(String(mTrack.name || 'MIDI').slice(0, 34));
          track.arm = false;
          track.monitor = false;
          project.tracks.push(track);
          target = project.tracks.length - 1;
        } else {
          track.name = String(mTrack.name || track.name || 'MIDI').slice(0, 34);
          track.arm = false;
        }
        if (Number.isFinite(mTrack.pan)) track.pan = mTrack.pan;
        track.clips.push({
          id: nextId('c'),
          kind: 'synth',
          start: startBeat,
          length: parsed.lengthBeats,
          noteOffset: 0,
          gainDb: mTrack.isDrums ? -1.5 : 0,
          muted: false,
          name: mTrack.name || parsed.title,
          take: null,
          notes: mTrack.notes,
        });
        totalTracks += 1;
        if (trackIndex != null) target += 1;
      }
      if (typeof ScoreView !== 'undefined' && typeof CapzuleScore?.parseMidi === 'function') {
        try { ScoreView.setScore(CapzuleScore.parseMidi(bytes, parsed.title), file.name); } catch { /* tablatura opcional */ }
      }
    } catch (error) {
      status(`No se pudo leer el MIDI "${file.name}"${error?.message ? ` (${error.message})` : ''}`, true);
    }
  }
  if (totalTracks > 0) {
    syncEngine(e);
    commit('importar MIDI');
    refreshAll();
    reschedule();
    status(`✓ MIDI «${lastTitle}» listo en ${totalTracks} ${totalTracks === 1 ? 'pista' : 'pistas'}${appliedBpm ? ` a ${appliedBpm} BPM` : ''} · Pulsa ⌘P para ver la tablatura`);
  }
}

// Todos los caminos de importación pasan por aquí.
const mediaBaseImportFiles = importFiles;
importFiles = async function (files, trackIndex, beat) {
  const list = [...(files || [])];
  const midis = list.filter(file => CapzuleMedia.kindOf(file) === 'midi');
  const videos = list.filter(file => CapzuleMedia.kindOf(file) === 'video');
  const audios = list.filter(file => CapzuleMedia.kindOf(file) === 'audio');
  const other = list.length - midis.length - videos.length - audios.length;
  if (!midis.length && !videos.length && !audios.length) { if (list.length) status('Ese archivo no es audio, MIDI ni video', true); return; }
  if (midis.length) await importMidis(midis, trackIndex, beat);
  if (audios.length) await importAudios(audios, trackIndex == null ? null : trackIndex + midis.length, beat);
  if (videos.length) await importVideos(videos, trackIndex == null ? null : trackIndex + midis.length + audios.length, beat);
  if (other) status(`${other} ${other === 1 ? 'archivo no es' : 'archivos no son'} audio, MIDI ni video y ${other === 1 ? 'quedó' : 'quedaron'} fuera`, true);
};

// Carga perezosa desde IndexedDB cuando hace falta.
function mediaRequestUrl(id) {
  if (mediaStore.urls.has(id) || mediaStore.missing.has(id) || mediaStore.loading.has(id)) return;
  const job = mediaOp('readonly', store => store.get(id)).then(record => {
    if (!record?.blob) { mediaStore.missing.add(id); return; }
    const { blob, ...info } = record;
    mediaStore.info.set(id, info);
    mediaStore.urls.set(id, URL.createObjectURL(blob));
  }).catch(() => mediaStore.missing.add(id)).finally(() => mediaStore.loading.delete(id));
  mediaStore.loading.set(id, job);
}

async function mediaGetRecord(id) {
  try {
    return await mediaOp('readonly', store => store.get(id));
  } catch {
    return null;
  }
}

// Exporta el cover de video (.mp4) unido al nuevo audio mezclado o masterizado.
async function exportCoverVideo(customOpt = {}) {
  if (T.recording) { status('Detén la grabación antes de exportar el cover', true); return false; }
  if (coverExporting) { status('Ya se está exportando el video cover…', true); return false; }
  if (!mediaHasVideo()) {
    status('Esta sesión no tiene clips de video: arrastra un .mp4 o .mov para editar tu cover', true);
    return false;
  }
  if (!window.capzuleMedia?.exportCover) {
    status('La exportación de video MP4 solo está disponible en la app de escritorio', true);
    return false;
  }
  coverExporting = true;
  try {
    status(customOpt.label ? `Preparando audio (${customOpt.label}) para el cover MP4…` : 'Renderizando la mezcla de audio para el cover MP4…', true);
    let wavBlob = customOpt.wavBlob || null;
    let durationSec = Number(customOpt.durationSec) || 0;
    if (!wavBlob) {
      const rendered = await renderMix();
      if (!rendered) {
        status('No hay audio activo en la sesión para exportar el cover', true);
        return false;
      }
      durationSec = rendered.duration;
      wavBlob = encodeWav24(rendered);
    }
    const contentSec = Math.max(0.5, contentEndBeats() * spb());
    const videoEndSec = Math.min(durationSec || contentSec, contentSec + 0.5);
    const segments = CapzuleMedia.videoSegments(project.tracks, videoEndSec, spb());
    if (!segments.some(s => s.kind === 'video')) {
      status('Las pistas con video están silenciadas: activa al menos una pista de video para exportar el cover', true);
      return false;
    }
    const referencedIds = [...new Set(segments.filter(s => s.kind === 'video').map(s => s.videoId))];
    const sources = {};
    const coverSettings = customOpt.coverSettings
      || (typeof CapzuleCover !== 'undefined' && project?.cover ? CapzuleCover.normalizeCoverSettings(project.cover) : null);
    let width = 1920, height = 1080, pickedDim = false;
    if (coverSettings && typeof CapzuleCover !== 'undefined') {
      const dims = CapzuleCover.resolveOutputDimensions(coverSettings.aspect);
      width = dims.width;
      height = dims.height;
      pickedDim = true;
    }
    let defaultBase = 'Capsule Cover';
    for (const vid of referencedIds) {
      const rec = await mediaGetRecord(vid);
      const info = mediaStore.info.get(vid) || rec || {};
      if (!pickedDim && info.width && info.height) {
        width = Math.max(16, Math.round(info.width / 2) * 2);
        height = Math.max(16, Math.round(info.height / 2) * 2);
        pickedDim = true;
      }
      if (defaultBase === 'Capsule Cover' && info.name) {
        defaultBase = CapzuleMedia.baseName(info.name);
      }
      const sourcePath = info.sourcePath || rec?.sourcePath || '';
      if (sourcePath) {
        sources[vid] = { sourcePath, name: info.name || 'cover.mp4' };
      } else if (rec?.blob) {
        sources[vid] = { bytes: new Uint8Array(await rec.blob.arrayBuffer()), name: rec.name || 'cover.mp4' };
      } else {
        throw Error('Uno de los videos del cover ya no está disponible en la caché local');
      }
    }
    // Si algún sourcePath ya no existe en disco, mandar bytes desde IndexedDB si los tenemos
    const audioBytes = new Uint8Array(await wavBlob.arrayBuffer());
    let overlayBundle = customOpt.overlayBundle || null;
    if (!overlayBundle && coverSettings && typeof renderCoverOverlayBundle === 'function') {
      overlayBundle = await renderCoverOverlayBundle(width, height, videoEndSec, coverSettings);
    }
    let titleOverlayPng = customOpt.titleOverlayPng || null;
    if (!overlayBundle && !titleOverlayPng && coverSettings && typeof renderCoverTitlePng === 'function') {
      titleOverlayPng = await renderCoverTitlePng(width, height, coverSettings);
    }
    const suffix = customOpt.suffix ? ` (${customOpt.suffix})` : ' (Cover Mix)';
    status('Elige dónde guardar tu video cover MP4…', true);
    let res = await window.capzuleMedia.exportCover({
      defaultName: `${defaultBase}${suffix}.mp4`,
      width,
      height,
      totalSeconds: videoEndSec,
      segments,
      sources,
      audioWav: audioBytes,
      coverSettings,
      overlayBundle,
      titleOverlayPng
    });
    if (res?.missingVideoId && sources[res.missingVideoId]) {
      const rec = await mediaGetRecord(res.missingVideoId);
      if (rec?.blob) {
        sources[res.missingVideoId] = { bytes: new Uint8Array(await rec.blob.arrayBuffer()), name: rec.name || 'cover.mp4' };
        res = await window.capzuleMedia.exportCover({
          defaultName: `${defaultBase}${suffix}.mp4`,
          targetPath: res.targetPath,
          width,
          height,
          totalSeconds: videoEndSec,
          segments,
          sources,
          audioWav: audioBytes,
          coverSettings,
          overlayBundle,
          titleOverlayPng
        });
      }
    }
    if (res?.canceled) {
      status('Exportación de cover cancelada');
      return false;
    }
    status(`✓ Video cover exportado: ${res.fileName || 'MP4 listo'}`, false);
    showReport(
      'COVER MP4 EXPORTADO',
      `<p><b>${escapeHtml(res.fileName || 'Cover.mp4')}</b> · ${videoEndSec.toFixed(1)} s · ${width}×${height} · H.264 + AAC 320 kbps</p>
       <ul>
         <li>Audio integrado: <b>${escapeHtml(customOpt.label || 'Mezcla completa de Capsule Mastering')}</b>.</li>
         <li>Cortes, desplazamientos y sincronía de video aplicados exactamente según la línea de tiempo.</li>
         <li>Guardado en: <code>${escapeHtml(res.path || '')}</code></li>
       </ul>`,
      null
    );
    return true;
  } catch (error) {
    status(`No se pudo exportar el cover MP4: ${error?.message || 'error'}`, true);
    return false;
  } finally {
    coverExporting = false;
  }
}

// Los videos que ya no usa ningún clip (ni el deshacer) se borran después de guardar.
async function mediaPrune() {
  const used = CapzuleMedia.videoIdsIn(project.tracks);
  if (typeof undoHistory !== 'undefined') {
    for (const item of [...(undoHistory.undo || []), ...(undoHistory.redo || [])]) {
      try { for (const id of CapzuleMedia.videoIdsIn(JSON.parse(item.snap).tracks)) used.add(id); } catch { /* foto ilegible */ }
    }
  }
  try {
    const keys = await mediaOp('readonly', store => store.getAllKeys());
    for (const key of keys || []) {
      if (used.has(key) || mediaStore.pending.has(key)) continue;
      await mediaOp('readwrite', store => store.delete(key));
      const url = mediaStore.urls.get(key);
      if (url) URL.revokeObjectURL(url);
      mediaStore.urls.delete(key);
      mediaStore.info.delete(key);
    }
  } catch { /* el guardado del proyecto ya salió bien; los videos se limpian la próxima vez */ }
}

const mediaBaseSaveNow = saveNow;
saveNow = async function (...args) {
  const result = await mediaBaseSaveNow.apply(this, args);
  mediaPrune();
  return result;
};

//==============================================================================
// Vista previa del video

const mediaPreview = { el: null, video: null, pill: null, raf: 0, idleTimer: 0, currentId: null, starting: false, userClosed: false, sizes: [280, 400, 560] };

function mediaState() {
  try { return JSON.parse(localStorage.getItem('capzule.videoPreview') || '{}') || {}; } catch { return {}; }
}

function mediaSaveState(patch) {
  try { localStorage.setItem('capzule.videoPreview', JSON.stringify({ ...mediaState(), ...patch })); } catch { /* sin espacio */ }
}

const MEDIA_ICONS = {
  export: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.5v7.5M5 5.5 8 2.5l3 3M3 11.5v2h10v-2"/></svg>',
  size: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M9.5 2.5h4v4M6.5 13.5h-4v-4M13.5 2.5 9 7M2.5 13.5 7 9"/></svg>',
  full: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10"/></svg>',
  close: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 4 8 8M12 4l-8 8"/></svg>',
  film: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="1.5" y="3" width="13" height="10" rx="1.5"/><path d="M4.5 3v10M11.5 3v10M1.5 6.5h3M1.5 9.5h3M11.5 6.5h3M11.5 9.5h3"/></svg>'
};

function mediaPanel() {
  if (mediaPreview.el) return mediaPreview.el;
  const el = document.createElement('section');
  el.id = 'mediaPreview';
  el.hidden = true;
  el.setAttribute('aria-label', 'Vista previa del video');
  el.innerHTML = `
    <header class="mp-head">
      <span class="mp-icon">${MEDIA_ICONS.film}</span>
      <strong class="mp-name">Video Cover</strong>
      <span class="mp-time">0:00</span>
      <button type="button" class="mp-cover-btn" data-mp="cover" title="Abrir Capzule Cover: Auto-Sync, formato 16:9 / 9:16, color de cine y títulos · ⌥⇧⌘C"><span>🎬 Cover</span></button>
      <button type="button" class="mp-export-btn" data-mp="export" title="Exportar video cover MP4 con la mezcla nueva">${MEDIA_ICONS.export}<span>MP4</span></button>
      <button type="button" data-mp="size" title="Cambiar tamaño">${MEDIA_ICONS.size}</button>
      <button type="button" data-mp="full" title="Pantalla completa">${MEDIA_ICONS.full}</button>
      <button type="button" data-mp="close" title="Ocultar · ⌥⌘V">${MEDIA_ICONS.close}</button>
    </header>
    <div class="mp-stage">
      <video muted playsinline preload="metadata" disablepictureinpicture></video>
      <p class="mp-empty">Mueve el cabezal sobre un clip de video</p>
    </div>`;
  document.body.appendChild(el);
  const pill = document.createElement('button');
  pill.type = 'button';
  pill.id = 'mediaPreviewPill';
  pill.hidden = true;
  pill.title = 'Mostrar el video · ⌥⌘V';
  pill.innerHTML = `${MEDIA_ICONS.film}<span>Video</span>`;
  pill.addEventListener('click', () => toggleVideoPreview(true));
  document.body.appendChild(pill);
  mediaPreview.el = el;
  mediaPreview.pill = pill;
  mediaPreview.video = el.querySelector('video');
  mediaPreview.video.muted = true;
  mediaPreview.video.addEventListener('loadedmetadata', () => {
    const video = mediaPreview.video;
    if (!video.videoWidth || !video.videoHeight) return;
    el.style.setProperty('--mp-ratio', `${video.videoWidth} / ${video.videoHeight}`);
    el.classList.toggle('portrait', video.videoHeight > video.videoWidth);
  });

  const state = mediaState();
  mediaApplySize(Number.isInteger(state.size) ? state.size : 1);
  if (Number.isFinite(state.left) && Number.isFinite(state.top)) mediaPlace(state.left, state.top);

  el.querySelector('[data-mp="cover"]').addEventListener('click', () => {
    if (typeof openCapzuleCover === 'function') openCapzuleCover();
  });
  el.querySelector('[data-mp="export"]').addEventListener('click', () => exportCoverVideo());
  el.querySelector('[data-mp="close"]').addEventListener('click', () => toggleVideoPreview(false));
  el.querySelector('[data-mp="size"]').addEventListener('click', () => {
    const next = ((mediaState().size ?? 1) + 1) % mediaPreview.sizes.length;
    mediaApplySize(next);
    mediaSaveState({ size: next });
  });
  el.querySelector('[data-mp="full"]').addEventListener('click', () => {
    const stage = el.querySelector('.mp-stage');
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else stage.requestFullscreen?.().catch(() => status('No se pudo abrir la pantalla completa', true));
  });
  el.querySelector('.mp-head').addEventListener('pointerdown', mediaStartDrag);
  window.addEventListener('resize', () => { if (el.style.left) mediaPlace(parseFloat(el.style.left), parseFloat(el.style.top)); });
  return el;
}

function mediaApplySize(index) {
  const el = mediaPreview.el;
  const width = mediaPreview.sizes[index] || mediaPreview.sizes[1];
  el.style.setProperty('--mp-width', `${width}px`);
  if (el.style.left) requestAnimationFrame(() => mediaPlace(parseFloat(el.style.left), parseFloat(el.style.top)));
}

function mediaPlace(left, top) {
  const el = mediaPreview.el;
  const rect = el.getBoundingClientRect();
  const x = Math.min(Math.max(8, left), Math.max(8, window.innerWidth - rect.width - 8));
  const y = Math.min(Math.max(8, top), Math.max(8, window.innerHeight - rect.height - 8));
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  el.style.right = 'auto';
  el.style.bottom = 'auto';
}

function mediaStartDrag(event) {
  if (event.button !== 0 || event.target.closest('button')) return;
  const el = mediaPreview.el;
  const rect = el.getBoundingClientRect();
  const dx = event.clientX - rect.left;
  const dy = event.clientY - rect.top;
  el.classList.add('dragging');
  const head = event.currentTarget;
  head.setPointerCapture(event.pointerId);
  const move = ev => mediaPlace(ev.clientX - dx, ev.clientY - dy);
  const up = () => {
    el.classList.remove('dragging');
    head.removeEventListener('pointermove', move);
    head.removeEventListener('pointerup', up);
    head.removeEventListener('pointercancel', up);
    mediaSaveState({ left: parseFloat(el.style.left), top: parseFloat(el.style.top) });
  };
  head.addEventListener('pointermove', move);
  head.addEventListener('pointerup', up);
  head.addEventListener('pointercancel', up);
}

function mediaHasVideo() {
  return CapzuleMedia.videoIdsIn(project?.tracks).size > 0;
}

function mediaShowPreview(show) {
  const el = mediaPanel();
  el.hidden = !show;
  clearTimeout(mediaPreview.idleTimer);
  if (show) {
    if (!mediaPreview.raf) mediaPreview.raf = requestAnimationFrame(mediaTick);
  } else {
    cancelAnimationFrame(mediaPreview.raf);
    mediaPreview.raf = 0;
    mediaPreview.video.pause();
  }
  mediaPreview.pill.hidden = show || !mediaHasVideo();
}

function toggleVideoPreview(force) {
  const el = mediaPanel();
  const show = typeof force === 'boolean' ? force : el.hidden;
  if (show && !mediaHasVideo()) { status('Esta sesión no tiene video: arrastra un .mp4 o .mov al arreglo'); return; }
  mediaPreview.userClosed = !show;
  mediaSaveState({ closed: !show });
  mediaShowPreview(show);
}

function mediaText(selector, text) {
  const node = mediaPreview.el.querySelector(selector);
  if (node.textContent !== text) node.textContent = text;
}

function mediaEmpty(text) {
  const el = mediaPreview.el;
  if (!el.classList.contains('is-empty')) el.classList.add('is-empty');
  mediaText('.mp-empty', text);
  if (!mediaPreview.video.paused) mediaPreview.video.pause();
}

function scheduleNextMediaTick() {
  clearTimeout(mediaPreview.idleTimer);
  if (!mediaPreview.el || mediaPreview.el.hidden) { mediaPreview.raf = 0; return; }
  if (T.playing) {
    mediaPreview.raf = requestAnimationFrame(mediaTick);
  } else {
    mediaPreview.idleTimer = setTimeout(() => {
      mediaPreview.raf = requestAnimationFrame(mediaTick);
    }, 110);
  }
}

function mediaTick() {
  const el = mediaPreview.el;
  const video = mediaPreview.video;
  if (!el || el.hidden || typeof project === 'undefined') { mediaPreview.raf = 0; return; }
  scheduleNextMediaTick();
  const secondsPerBeat = spb();
  let beat = T.playing ? currentBeat() : ui.playBeat;
  if (T.playing && A?.ctx) beat -= ((A.ctx.outputLatency || 0) + (A.ctx.baseLatency || 0)) / secondsPerBeat;
  const hit = CapzuleMedia.pickVideoClip(project.tracks, beat, secondsPerBeat);
  if (!hit) { mediaEmpty(T.playing ? 'Sin video en este tramo' : 'Mueve el cabezal sobre un clip de video'); return; }
  const id = hit.clip.videoId;
  if (mediaPreview.currentId !== id) {
    const url = mediaStore.urls.get(id);
    if (!url) {
      if (mediaStore.missing.has(id)) { mediaEmpty('El video de este clip ya no está guardado en este Mac'); return; }
      mediaRequestUrl(id);
      mediaEmpty('Cargando video…');
      return;
    }
    mediaPreview.currentId = id;
    video.src = url;
    const info = mediaStore.info.get(id);
    el.querySelector('.mp-name').textContent = CapzuleMedia.baseName(info?.name || hit.clip.videoName || hit.clip.name);
    if (info?.width && info?.height) {
      el.style.setProperty('--mp-ratio', `${info.width} / ${info.height}`);
      el.classList.toggle('portrait', info.height > info.width);
    }
  }
  if (video.readyState < 1) return;
  if (el.classList.contains('is-empty')) el.classList.remove('is-empty');
  const want = Math.min(hit.time, Math.max(0, (video.duration || hit.time) - 0.01));
  mediaText('.mp-time', CapzuleMedia.clock(hit.time));
  const plan = CapzuleMedia.syncPlan(video.currentTime, want, T.playing);
  if (T.playing) {
    if (video.paused) {
      if (mediaPreview.starting) return;
      if (!video.seeking) video.currentTime = want;
      video.playbackRate = 1;
      mediaPreview.starting = true;
      video.play().catch(() => {}).finally(() => { mediaPreview.starting = false; });
    } else {
      if (plan.seek !== null && !video.seeking) video.currentTime = plan.seek;
      video.playbackRate = plan.rate;
    }
  } else {
    if (!video.paused) video.pause();
    if (plan.seek !== null && !video.seeking) video.currentTime = plan.seek;
  }
}

function mediaRefresh() {
  mediaPanel();
  const has = mediaHasVideo();
  if (!has) {
    if (!mediaPreview.el.hidden) mediaShowPreview(false);
    mediaPreview.pill.hidden = true;
    mediaPreview.currentId = null;
    return;
  }
  if (mediaPreview.el.hidden && !mediaPreview.userClosed) mediaShowPreview(true);
  else mediaPreview.pill.hidden = !mediaPreview.el.hidden;
}

const mediaBaseRefreshAll = refreshAll;
refreshAll = function (...args) {
  const result = mediaBaseRefreshAll.apply(this, args);
  mediaRefresh();
  return result;
};

const mediaBaseClipElement = clipElement;
clipElement = function (track, trackIndex, clip) {
  const el = mediaBaseClipElement(track, trackIndex, clip);
  if (clip.videoId) {
    el.classList.add('video-clip');
    el.addEventListener('dblclick', event => { event.stopPropagation(); toggleVideoPreview(true); });
  }
  return el;
};

(function mediaInstall() {
  mediaPreview.userClosed = !!mediaState().closed;
  const input = document.getElementById('importFile');
  if (input) input.accept = 'audio/*,audio/midi,audio/x-midi,video/mp4,video/quicktime,video/x-matroska,video/webm,.wav,.mp3,.m4a,.aif,.aiff,.caf,.flac,.aac,.ogg,.opus,.mid,.midi,.mp4,.m4v,.mov,.mkv,.webm';
  const button = document.getElementById('btnImport');
  if (button) button.title = 'Importar audio (.wav, .mp3, .m4a…), partitura MIDI (.mid) o video cover (.mp4, .mov…) · ⌘I';
  mediaPanel();
  mediaRefresh();
})();
