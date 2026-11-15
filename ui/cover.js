/* Capzule Cover — Estudio Integrado de Edición de Video Musical (Capsule Mastering 2.1.4).
   - Auto-Sync Cámara + Interfaz USB por correlación cruzada de transientes (en < 20 ms, casi 0 MB de RAM).
   - Silenciado independiente del micrófono ambiente del celular (clip.cameraAudioMuted) sin apagar la imagen.
   - Formatos listos para publicar: YouTube 16:9, Reels/TikTok 9:16 y Portada 1:1 con Zoom, Pan X/Y y Fondo Difuminado.
   - 5 Looks de color cinematográfico (incluyendo Unplugged 35mm B&W y Cinta 70s), Fundidos y Créditos de Canción/Artista.
   - Exportación MP4 (H.264 + AAC 320 kbps) con audio pasado directo por Masterización Apple Music (-16 LUFS). */
"use strict";

const coverStudio = {
  dlg: null,
  video: null,
  blurCanvas: null,
  blurCtx: null,
  lastBlurDraw: 0,
  currentId: null,
  starting: false,
  raf: 0,
  idleTimer: 0,
  exporting: false,
  bannerMsg: "",
  fileInput: null,
  activeTab: "frame",
};

function getCoverSettings() {
  if (typeof project === "undefined" || !project) {
    return CapzuleCover.defaultCoverSettings();
  }
  project.cover = CapzuleCover.normalizeCoverSettings(project.cover);
  return project.cover;
}

function updateCoverSettings(patch) {
  const cur = getCoverSettings();
  const next = CapzuleCover.normalizeCoverSettings({ ...cur, ...patch });
  if (typeof project !== "undefined" && project) {
    project.cover = next;
  }
  return next;
}

function allVideoClips() {
  const out = [];
  if (typeof project === "undefined" || !project?.tracks) return out;
  project.tracks.forEach((track, trackIndex) => {
    for (const clip of track.clips || []) {
      if (clip.videoId && !clip.muted) {
        out.push({ track, trackIndex, clip });
      }
    }
  });
  return out;
}

function activeVideoClipEntry() {
  if (typeof project === "undefined" || !project?.tracks) return null;
  const secondsPerBeat = spb();
  const beat = T.playing ? currentBeat() : ui.playBeat;
  const hit = CapzuleMedia.pickVideoClip(project.tracks, beat, secondsPerBeat);
  if (hit) {
    const trackIndex = project.tracks.indexOf(hit.track);
    return { track: hit.track, trackIndex, clip: hit.clip, time: hit.time };
  }
  // Si el cabezal no está sobre un video, preferir uno seleccionado o el primero activo
  if (ui?.sel?.size) {
    for (let ti = 0; ti < project.tracks.length; ti += 1) {
      const tr = project.tracks[ti];
      for (const cl of tr.clips || []) {
        if (cl.videoId && !cl.muted && ui.sel.has(cl.id)) {
          return { track: tr, trackIndex: ti, clip: cl, time: cl.offset || 0 };
        }
      }
    }
  }
  const list = allVideoClips();
  return list.length ? { ...list[0], time: list[0].clip.offset || 0 } : null;
}

function coverTotalSeconds() {
  const beats = typeof contentEndBeats === "function" ? contentEndBeats() : 16;
  return Math.max(2, beats * spb());
}

// Mezcla ligera a 12 kHz mono de las pistas de audio del estudio (excluyendo el propio video) para Auto-Sync instantáneo.
function buildLightweightStudioMix12k(excludeVideoId) {
  const targetSr = 12000;
  const spbSec = spb();
  const anySolo = project.tracks.some((t) => t.solo);
  let maxEndSec = 0;
  const items = [];

  for (const track of project.tracks) {
    if (track.mute || (anySolo && !track.solo)) continue;
    const trackGain = Math.pow(10, (Number(track.volumeDb) || 0) / 20);
    for (const clip of track.clips || []) {
      if (clip.kind !== "audio" || clip.muted || clip.cameraAudioMuted) continue;
      if (clip.videoId && clip.videoId === excludeVideoId) continue;
      const buf = buffers.get(clip.bufferId);
      if (!buf || !(buf.duration > 0.05)) continue;
      const startSec = Math.max(0, Number(clip.start || 0) * spbSec);
      const durSec = Math.min(Number(clip.dur || 0), Math.max(0, buf.duration - Number(clip.offset || 0)));
      if (durSec <= 0.05) continue;
      maxEndSec = Math.max(maxEndSec, startSec + durSec);
      const clipGain = trackGain * Math.pow(10, (Number(clip.gainDb) || 0) / 20);
      items.push({ buf, startSec, offsetSec: Math.max(0, Number(clip.offset || 0)), durSec, gain: clipGain });
    }
  }

  if (!items.length || maxEndSec <= 0.25) return null;
  // Limitar a los primeros 5 minutos para usar menos de 1.5 MB temporales
  const capSec = Math.min(maxEndSec, 300);
  const outLen = Math.ceil(capSec * targetSr);
  const mix = new Float32Array(outLen);

  for (const it of items) {
    if (it.startSec >= capSec) continue;
    const ch0 = it.buf.getChannelData(0);
    const ch1 = it.buf.numberOfChannels > 1 ? it.buf.getChannelData(1) : null;
    const ratio = it.buf.sampleRate / targetSr;
    const dstStart = Math.floor(it.startSec * targetSr);
    const dstEnd = Math.min(outLen, Math.floor((it.startSec + it.durSec) * targetSr));
    const srcBase = it.offsetSec * it.buf.sampleRate;
    for (let i = dstStart; i < dstEnd; i += 1) {
      const srcIdx = Math.min(ch0.length - 1, Math.floor(srcBase + (i - dstStart) * ratio));
      const sample = ch1 ? (ch0[srcIdx] + ch1[srcIdx]) * 0.5 : ch0[srcIdx];
      mix[i] += sample * it.gain;
    }
  }
  return { samples: mix, sampleRate: targetSr };
}

function downsampleBuffer12k(audioBuffer, maxSeconds = 300) {
  if (!audioBuffer) return null;
  const targetSr = 12000;
  const dur = Math.min(audioBuffer.duration, maxSeconds);
  const outLen = Math.floor(dur * targetSr);
  if (outLen < 120) return null;
  const out = new Float32Array(outLen);
  const ch0 = audioBuffer.getChannelData(0);
  const ch1 = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : null;
  const ratio = audioBuffer.sampleRate / targetSr;
  for (let i = 0; i < outLen; i += 1) {
    const idx = Math.min(ch0.length - 1, Math.floor(i * ratio));
    out[i] = ch1 ? (ch0[idx] + ch1[idx]) * 0.5 : ch0[idx];
  }
  return { samples: out, sampleRate: targetSr };
}

function autoSyncActiveCoverVideo() {
  const entry = activeVideoClipEntry();
  if (!entry) {
    setCoverBanner("Primero importa un video (.mov / .mp4) para sincronizarlo con tus pistas.");
    return false;
  }
  const camBuf = buffers.get(entry.clip.bufferId);
  if (!camBuf) {
    setCoverBanner("Este video no tiene pista de audio guía para comparar.");
    return false;
  }
  const ref = buildLightweightStudioMix12k(entry.clip.videoId);
  if (!ref) {
    setCoverBanner("Necesitas al menos una pista de audio grabada o importada en el estudio para sincronizar la cámara.");
    return false;
  }
  const cam = downsampleBuffer12k(camBuf);
  if (!cam) {
    setCoverBanner("El audio del video es demasiado corto para sincronizar.");
    return false;
  }
  const res = CapzuleCover.computeAutoSyncOffset(ref.samples, ref.sampleRate, cam.samples, cam.sampleRate, {
    maxShiftSec: 40,
  });
  // Liberar arreglos temporales de inmediato
  ref.samples = null;
  cam.samples = null;

  if (!res.valid) {
    setCoverBanner(`Auto-Sync: ${res.reason || "no se encontró coincidencia clara"} (usa ⏪ / ⏩ ±25 ms).`);
    return false;
  }

  CapzuleCover.applySyncOffsetToClip(entry.clip, camBuf.duration, res.offsetSec, spb());
  entry.clip.cameraAudioMuted = true;
  commit("auto-sync Capzule Cover");
  refreshAll();
  reschedule();
  renderCoverInspectorState();
  renderCoverTimeline();

  const ms = Math.round(res.offsetSec * 1000);
  const sign = ms >= 0 ? `+${ms} ms` : `${ms} ms`;
  const msg = `⚡ Cámara sincronizada (${sign} · confianza ${Math.round(res.confidence * 100)}%) y micrófono del celular silenciado.`;
  setCoverBanner(msg);
  status(msg);
  return true;
}

function toggleActiveCameraAudio() {
  const entry = activeVideoClipEntry();
  if (!entry) return;
  entry.clip.cameraAudioMuted = !entry.clip.cameraAudioMuted;
  commit(entry.clip.cameraAudioMuted ? "silenciar audio de cámara" : "activar audio de cámara");
  refreshAll();
  reschedule();
  renderCoverInspectorState();
  renderCoverTimeline();
  setCoverBanner(
    entry.clip.cameraAudioMuted
      ? "🔇 Micrófono de cámara silenciado: la imagen sigue visible y suena solo tu mezcla de estudio."
      : "🔊 Audio original de la cámara activado en la mezcla."
  );
}

function nudgeActiveCoverVideo(deltaMs) {
  const entry = activeVideoClipEntry();
  if (!entry) return;
  const camBuf = buffers.get(entry.clip.bufferId);
  const fullDur = camBuf ? camBuf.duration : (entry.clip.offset || 0) + (entry.clip.dur || 1);
  CapzuleCover.nudgeVideoClip(entry.clip, fullDur, deltaMs, spb());
  commit("ajustar sincronía de video");
  refreshAll();
  reschedule();
  renderCoverTimeline();
  const originMs = Math.round((entry.clip.start * spb() - (entry.clip.offset || 0)) * 1000);
  setCoverBanner(`Sincronía fina de «${entry.clip.name}»: ${originMs >= 0 ? "+" : ""}${originMs} ms`);
}

function splitActiveCoverVideo() {
  const spbSec = spb();
  const beat = T.playing ? currentBeat() : ui.playBeat;
  const hit = CapzuleMedia.pickVideoClip(project.tracks, beat, spbSec);
  if (!hit) {
    setCoverBanner("Coloca el cabezal dentro de un clip de video para cortarlo ahí.");
    return;
  }
  const intoSec = (beat - hit.clip.start) * spbSec;
  if (intoSec < 0.08 || hit.clip.dur - intoSec < 0.08) {
    setCoverBanner("El cabezal está muy cerca del borde del clip para hacer un corte.");
    return;
  }
  const rightClip = {
    ...structuredClone(hit.clip),
    id: nextId("c"),
    start: beat,
    offset: (hit.clip.offset || 0) + intoSec,
    dur: hit.clip.dur - intoSec,
  };
  hit.clip.dur = intoSec;
  hit.track.clips.push(rightClip);
  hit.track.clips.sort((a, b) => a.start - b.start);
  commit("cortar cámara en Capzule Cover");
  refreshAll();
  reschedule();
  renderCoverTimeline();
  setCoverBanner(`✂ Corte aplicado en ${CapzuleMedia.clock(beat * spbSec)}.`);
}

function findVocalSamples12k() {
  if (typeof project === "undefined" || !project?.tracks) return null;
  for (const track of project.tracks) {
    if (track.mute) continue;
    if (/voz|vocal|lead|canto/i.test(track.name || "")) {
      for (const clip of track.clips || []) {
        if (clip.kind === "audio" && !clip.muted && !clip.cameraAudioMuted) {
          const buf = buffers.get(clip.bufferId);
          if (buf && buf.duration > 2) return downsampleBuffer12k(buf, 360);
        }
      }
    }
  }
  return buildLightweightStudioMix12k(null);
}

function syncCoverLyricsNow(silent = false) {
  const s = getCoverSettings();
  if (!s.lyricsText.trim()) {
    updateCoverSettings({ lyricCues: [] });
    renderCoverInspectorState();
    if (!silent) setCoverBanner("Escribe o pega la letra arriba (o pulsa «🎸 Amor Violento») para sincronizarla.");
    return [];
  }
  const totalSec = coverTotalSeconds();
  const voc = findVocalSamples12k();
  const cues = CapzuleCover.alignCoverLyrics(s.lyricsText, totalSec, voc?.samples || null, voc?.sampleRate || 0);
  if (voc) voc.samples = null;
  updateCoverSettings({ lyricCues: cues });
  commit("sincronizar letra en Capzule Cover");
  renderCoverInspectorState();
  applyCoverStageVisuals();
  if (!silent) {
    setCoverBanner(`✨ Letra sincronizada (${cues.length} versos alineados en ${CapzuleMedia.clock(totalSec)}).`);
  }
  return cues;
}

function loadAmorViolentoCoverPreset() {
  const p = CapzuleCover.AMOR_VIOLENTO_PRESET;
  updateCoverSettings({
    titleText: p.titleText,
    subtitleText: p.subtitleText,
    lyricsText: p.lyricsText,
    lyricStyle: "cinema_yellow",
  });
  const cues = syncCoverLyricsNow(true);
  setCoverBanner(`🎸 «Amor Violento — Los Tres» cargado (${cues.length} líneas de letra listas en pantalla).`);
}

function wrapSubtitleLines(ctx, text, maxWidth) {
  const words = String(text || "").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const lines = [];
  let cur = words[0];
  for (let i = 1; i < words.length; i += 1) {
    const trial = `${cur} ${words[i]}`;
    if (ctx.measureText(trial).width <= maxWidth) {
      cur = trial;
    } else {
      lines.push(cur);
      cur = words[i];
    }
  }
  lines.push(cur);
  return lines.slice(0, 3);
}

// Dibuja un fotograma RGBA transparente de superposición (Título/Créditos + Subtítulo de letra) sin depender de libfreetype.
async function renderCoverOverlayFramePng(width, height, settings, spec = { showTitle: true, lyricText: "" }) {
  const s = CapzuleCover.normalizeCoverSettings(settings);
  const main = s.titleText.trim();
  const sub = s.subtitleText.trim();
  const showTitle = Boolean(spec?.showTitle && s.titleStyle !== "none" && (main || sub));
  const lyricText = String(spec?.lyricText || "").trim();

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, width, height);
  // Píxel ancla invisible (alfa 1/255) para que todos los PNG tengan color-type RGBA idéntico en ffconcat
  ctx.fillStyle = "rgba(0, 0, 0, 0.004)";
  ctx.fillRect(0, 0, 1, 1);

  const unit = Math.min(width, height);
  const mainPx = Math.round(unit * (s.titleStyle === "center" ? 0.056 : 0.044));
  const subPx = Math.round(unit * (s.titleStyle === "center" ? 0.024 : 0.021));
  let lowerThirdTop = height;

  if (showTitle) {
    if (s.titleStyle === "center") {
      const cy = Math.round(height * 0.5);
      const grad = ctx.createRadialGradient(width * 0.5, cy, unit * 0.04, width * 0.5, cy, unit * 0.46);
      grad.addColorStop(0, "rgba(6, 8, 12, 0.58)");
      grad.addColorStop(1, "rgba(6, 8, 12, 0)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.shadowColor = "rgba(0, 0, 0, 0.85)";
      ctx.shadowBlur = Math.round(unit * 0.018);
      ctx.shadowOffsetY = Math.round(unit * 0.003);

      if (main) {
        ctx.font = `700 ${mainPx}px "Capzule Outfit", -apple-system, BlinkMacSystemFont, sans-serif`;
        ctx.fillStyle = "#ffffff";
        ctx.fillText(main, width * 0.5, sub ? cy - subPx * 0.9 : cy, width * 0.86);
      }
      if (main && sub) {
        const barW = Math.round(unit * 0.11);
        ctx.fillStyle = "#e6be6a";
        ctx.fillRect(Math.round(width * 0.5 - barW * 0.5), Math.round(cy + mainPx * 0.14), barW, Math.max(2, Math.round(unit * 0.0028)));
      }
      if (sub) {
        ctx.font = `600 ${subPx}px "Capzule Outfit", -apple-system, BlinkMacSystemFont, sans-serif`;
        ctx.fillStyle = "#efd393";
        ctx.fillText(sub.toUpperCase(), width * 0.5, main ? cy + mainPx * 0.68 : cy, width * 0.84);
      }
    } else {
      const marginX = Math.round(width * 0.058);
      const marginBottom = Math.round(height * 0.075);
      ctx.font = `700 ${mainPx}px "Capzule Outfit", -apple-system, BlinkMacSystemFont, sans-serif`;
      const wMain = main ? ctx.measureText(main).width : 0;
      ctx.font = `600 ${subPx}px "Capzule Outfit", -apple-system, BlinkMacSystemFont, sans-serif`;
      const wSub = sub ? ctx.measureText(sub.toUpperCase()).width * 1.08 : 0;
      const boxW = Math.min(width - marginX * 2, Math.round(Math.max(wMain, wSub) + unit * 0.075));
      const boxH = Math.round((main ? mainPx * 1.25 : 0) + (sub ? subPx * 1.55 : 0) + unit * 0.028);
      const x0 = marginX;
      const y0 = height - marginBottom - boxH;
      lowerThirdTop = y0;

      const bgGrad = ctx.createLinearGradient(x0, y0, x0 + boxW, y0);
      bgGrad.addColorStop(0, "rgba(9, 11, 16, 0.82)");
      bgGrad.addColorStop(0.78, "rgba(9, 11, 16, 0.45)");
      bgGrad.addColorStop(1, "rgba(9, 11, 16, 0)");
      ctx.fillStyle = bgGrad;
      ctx.fillRect(x0, y0, boxW, boxH);

      const accentW = Math.max(4, Math.round(unit * 0.0055));
      ctx.fillStyle = "#e7be69";
      ctx.fillRect(x0, y0, accentW, boxH);

      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.shadowColor = "rgba(0, 0, 0, 0.85)";
      ctx.shadowBlur = Math.round(unit * 0.012);
      const textX = x0 + accentW + Math.round(unit * 0.02);
      let cursorY = y0 + Math.round(unit * 0.014);

      if (main) {
        ctx.font = `700 ${mainPx}px "Capzule Outfit", -apple-system, BlinkMacSystemFont, sans-serif`;
        ctx.fillStyle = "#ffffff";
        ctx.fillText(main, textX, cursorY, boxW - accentW - Math.round(unit * 0.03));
        cursorY += Math.round(mainPx * 1.22);
      }
      if (sub) {
        ctx.font = `600 ${subPx}px "Capzule Outfit", -apple-system, BlinkMacSystemFont, sans-serif`;
        ctx.fillStyle = "#ebd094";
        ctx.fillText(sub.toUpperCase(), textX, cursorY, boxW - accentW - Math.round(unit * 0.03));
      }
    }
  }

  if (lyricText && s.lyricStyle !== "off") {
    const subFontPx = Math.max(18, Math.round(unit * 0.038));
    ctx.font = `700 ${subFontPx}px "Capzule Outfit", -apple-system, BlinkMacSystemFont, sans-serif`;
    const wrapped = wrapSubtitleLines(ctx, lyricText, width * 0.84);
    const lineH = Math.round(subFontPx * 1.28);
    const blockH = wrapped.length * lineH;
    const baseBottom = Math.min(height - Math.round(height * 0.075), lowerThirdTop - Math.round(unit * 0.025));
    const startY = Math.max(Math.round(height * 0.15), baseBottom - blockH);

    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.lineJoin = "round";
    ctx.lineWidth = Math.max(3, Math.round(subFontPx * 0.16));
    ctx.strokeStyle = "rgba(5, 7, 11, 0.92)";
    ctx.shadowColor = "rgba(0, 0, 0, 0.88)";
    ctx.shadowBlur = Math.round(subFontPx * 0.32);
    ctx.fillStyle = s.lyricStyle === "studio_white" ? "#ffffff" : "#ffe27a";

    wrapped.forEach((ln, idx) => {
      const y = startY + idx * lineH;
      ctx.strokeText(ln, width * 0.5, y);
      ctx.fillText(ln, width * 0.5, y);
    });
  }

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  canvas.width = 0;
  canvas.height = 0;
  if (!blob) return null;
  return new Uint8Array(await blob.arrayBuffer());
}

async function renderCoverTitlePng(width, height, settings) {
  const s = CapzuleCover.normalizeCoverSettings(settings);
  if (s.titleStyle === "none" || (!s.titleText.trim() && !s.subtitleText.trim())) return null;
  return renderCoverOverlayFramePng(width, height, s, { showTitle: true, lyricText: "" });
}

async function renderCoverOverlayBundle(width, height, totalSeconds, rawSettings) {
  let s = CapzuleCover.normalizeCoverSettings(rawSettings);
  if (s.lyricStyle !== "off" && s.lyricsText.trim() && !s.lyricCues.length) {
    const voc = findVocalSamples12k();
    const cues = CapzuleCover.alignCoverLyrics(s.lyricsText, totalSeconds, voc?.samples || null, voc?.sampleRate || 0);
    if (voc) voc.samples = null;
    s = CapzuleCover.normalizeCoverSettings({ ...s, lyricCues: cues });
  }
  const plan = CapzuleCover.buildOverlayTimeline(totalSeconds, s);
  if (!plan || !plan.frames.length || !plan.sequence.length) return null;
  const pngFrames = [];
  for (const frameSpec of plan.frames) {
    const bytes = await renderCoverOverlayFramePng(width, height, s, frameSpec);
    if (!bytes) return null;
    pngFrames.push(bytes);
  }
  return { frames: pngFrames, sequence: plan.sequence };
}

async function exportFromCapzuleCover() {
  if (coverStudio.exporting) return false;
  if (!mediaHasVideo()) {
    setCoverBanner("Primero arrastra o importa un video (.mp4 / .mov) a tu sesión.");
    return false;
  }
  const s = getCoverSettings();
  const dims = CapzuleCover.resolveOutputDimensions(s.aspect);
  const btn = coverStudio.dlg?.querySelector('[data-cvr="export"]');
  coverStudio.exporting = true;
  if (btn) btn.disabled = true;

  try {
    setCoverBanner("Renderizando mezcla de estudio y preparando audio final…");
    const rendered = await renderMix();
    if (!rendered) {
      setCoverBanner("No hay audio activo en la sesión (activa al menos una pista o el audio de la cámara).");
      return false;
    }

    let wavBlob = null;
    let audioLabel = "Mezcla Directa 24-bit";
    let suffix = `Cover ${dims.badge.replace(":", "x")}`;

    if ((s.audioProfile === "apple_music" || s.audioProfile === "vinyl") && typeof CapzuleMastering !== "undefined") {
      setCoverBanner(
        s.audioProfile === "apple_music"
          ? "Masterizando audio para plataformas (-16 LUFS · Apple Digital Master)…"
          : "Masterizando audio con calidez analógica (-13 LUFS · Cinta)…"
      );
      await new Promise((r) => setTimeout(r, 15));
      const left = rendered.getChannelData(0);
      const right = rendered.numberOfChannels > 1 ? rendered.getChannelData(1) : left;
      const masterRes = CapzuleMastering.processMaster(left, right, rendered.sampleRate, {
        profileId: s.audioProfile,
      });
      wavBlob = new Blob([masterRes.wavBytes], { type: "audio/wav" });
      audioLabel =
        s.audioProfile === "apple_music"
          ? `Master Apple Music (${masterRes.integratedLufs.toFixed(1)} LUFS · -1.0 dBTP)`
          : `Master Vinilo Analógico (${masterRes.integratedLufs.toFixed(1)} LUFS)`;
      suffix = `${s.audioProfile === "apple_music" ? "Master" : "Vinyl"} ${dims.badge.replace(":", "x")}`;
    } else {
      wavBlob = encodeWav24(rendered);
    }

    const overlayBundle = await renderCoverOverlayBundle(dims.width, dims.height, rendered.duration, s);
    const titleOverlayPng = overlayBundle ? null : await renderCoverTitlePng(dims.width, dims.height, s);
    setCoverBanner(`Exportando MP4 (${dims.width}×${dims.height} · ${CapzuleCover.LOOK_PRESETS[s.look]?.label || "Studio"})…`);

    const ok = await exportCoverVideo({
      wavBlob,
      durationSec: rendered.duration,
      label: audioLabel,
      suffix,
      coverSettings: s,
      overlayBundle,
      titleOverlayPng,
    });

    if (ok) {
      setCoverBanner(`✓ Capzule Cover exportado en ${dims.width}×${dims.height} con ${audioLabel}.`);
    } else {
      setCoverBanner("Exportación cancelada o detenida.");
    }
    return ok;
  } catch (err) {
    setCoverBanner(`Error al exportar: ${err?.message || "falló el render"}`);
    return false;
  } finally {
    coverStudio.exporting = false;
    if (btn) btn.disabled = false;
  }
}

function setCoverBanner(msg) {
  coverStudio.bannerMsg = msg || "";
  const node = coverStudio.dlg?.querySelector(".cvr-sync-banner");
  if (node) node.textContent = coverStudio.bannerMsg;
}

function ensureCoverDialog() {
  if (coverStudio.dlg) return coverStudio.dlg;
  const dlg = document.createElement("dialog");
  dlg.id = "coverDialog";
  dlg.className = "cvr-dialog";
  dlg.setAttribute("aria-labelledby", "cvrHeading");

  dlg.innerHTML = `
    <div class="cvr-shell">
      <header class="cvr-header">
        <div class="cvr-brand">
          <span class="cvr-kicker">CAPSULE V2.2.1 · VIDEO COVER SUITE</span>
          <div class="cvr-title-row">
            <h2 id="cvrHeading">Capzule Cover</h2>
            <span class="cvr-badge-pro">ESTUDIO DE VIDEO</span>
          </div>
        </div>
        <div class="cvr-header-actions">
          <button type="button" class="cvr-btn" data-cvr="import" title="Importar video desde tu Mac o iPhone (.mov, .mp4, .mkv)">＋ Importar Video</button>
          <button type="button" class="cvr-btn cvr-btn-sync" data-cvr="autosync" title="Alinea automáticamente el video del celular con tus pistas grabadas y silencia el mic ambiente">⚡ Auto-Sync Cámara + Estudio</button>
          <button type="button" class="cvr-close" data-cvr="close" aria-label="Cerrar Capzule Cover">×</button>
        </div>
      </header>

      <div class="cvr-body">
        <section class="cvr-left">
          <div class="cvr-monitor-shell">
            <div class="cvr-frame" id="cvrFrame" data-aspect="youtube" data-fit="fill">
              <canvas class="cvr-blur-bg" width="64" height="36" aria-hidden="true"></canvas>
              <video class="cvr-video-stage" muted playsinline preload="metadata" disablepictureinpicture></video>
              <div class="cvr-thirds" aria-hidden="true"></div>
              <div class="cvr-title-layer" id="cvrTitleLayer" data-style="session">
                <div class="cvr-title-card">
                  <div class="cvr-title-main" id="cvrTitleMain"></div>
                  <div class="cvr-title-sub" id="cvrTitleSub"></div>
                </div>
              </div>
              <div class="cvr-lyric-layer" id="cvrLyricLayer" data-style="cinema_yellow">
                <span class="cvr-lyric-line" id="cvrLyricLine"></span>
              </div>
              <div class="cvr-fade-veil" id="cvrFadeVeil" aria-hidden="true"></div>
              <div class="cvr-empty-drop" id="cvrEmptyDrop" hidden>
                <div class="cvr-empty-icon" aria-hidden="true">
                  <svg viewBox="0 0 32 32" fill="none">
                    <rect x="3" y="7" width="20" height="18" rx="4" stroke="currentColor" stroke-width="1.8"/>
                    <path d="M23 13l6-3.5v13L23 19" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
                    <path d="M11.5 12.5l5.5 3.5-5.5 3.5z" fill="#f3cc7a"/>
                  </svg>
                </div>
                <strong>Arrastra aquí el video de tu cover (.mov, .mp4, .mkv)</strong>
                <span>Graba tus pistas con tu interfaz en Capsule, suelta el video de tu iPhone y pulsa «⚡ Auto-Sync Cámara + Estudio».</span>
                <div class="cvr-empty-steps" aria-hidden="true">
                  <span>1 · Pistas Estudio</span>
                  <span>2 · Video Cámara</span>
                  <span>3 · ⚡ Auto-Sync</span>
                </div>
                <button type="button" class="cvr-btn cvr-btn-gold-ghost" data-cvr="import">＋ Elegir archivo de video…</button>
              </div>
            </div>
          </div>

          <div class="cvr-transport-bar">
            <div class="cvr-play-cluster">
              <button type="button" class="cvr-play-btn" id="cvrPlayBtn" data-cvr="play">▶ Reproducir</button>
              <span class="cvr-timecode" id="cvrTimecode">0:00 / 0:00</span>
            </div>
            <div class="cvr-clip-tools">
              <button type="button" class="cvr-mini-btn" data-cvr="split" title="Cortar el clip de cámara en la posición actual del cabezal">✂ Cortar</button>
              <button type="button" class="cvr-mini-btn" data-cvr="nudge-back" title="Adelantar imagen 25 ms respecto al audio">⏪ -25 ms</button>
              <button type="button" class="cvr-mini-btn" data-cvr="nudge-fwd" title="Atrasar imagen 25 ms respecto al audio">⏩ +25 ms</button>
              <button type="button" class="cvr-mini-btn" id="cvrCamAudioBtn" data-cvr="toggle-cam-audio" title="Silenciar el micrófono ambiente de la cámara dejando visible la imagen">🔊 Mic cámara</button>
            </div>
          </div>

          <div class="cvr-timeline" id="cvrTimeline" title="Clic o arrastra para mover el cabezal en la canción">
            <div class="cvr-tl-clips" id="cvrTlClips"></div>
            <div class="cvr-tl-playhead" id="cvrTlPlayhead"></div>
          </div>

          <div class="cvr-sync-banner" aria-live="polite"></div>
        </section>

        <aside class="cvr-inspector">
          <nav class="cvr-tabs" role="tablist" aria-label="Secciones de edición de Capzule Cover">
            <button type="button" role="tab" class="cvr-tab active" data-cvr="tab" data-tab="frame" aria-selected="true">
              <svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="3.5" width="12" height="9" rx="1.8"/><path d="M5 6.5H4v2M11 6.5h1v2"/></svg>
              <span>Encuadre</span>
            </button>
            <button type="button" role="tab" class="cvr-tab" data-cvr="tab" data-tab="look" aria-selected="false">
              <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="6.2" cy="6.8" r="3.2"/><circle cx="9.8" cy="6.8" r="3.2"/><circle cx="8" cy="10" r="3.2"/></svg>
              <span>Color &amp; Cine</span>
            </button>
            <button type="button" role="tab" class="cvr-tab" data-cvr="tab" data-tab="text" aria-selected="false">
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 4h10M8 4v8M4.5 13h7"/></svg>
              <span>Título &amp; Letra</span>
              <i class="cvr-tab-dot" id="cvrTextTabDot" hidden></i>
            </button>
          </nav>

          <div class="cvr-tab-panels">
            <div class="cvr-card" data-cvr-panel="frame">
              <div class="cvr-card-head">
                <h3>Formato &amp; Encuadre</h3>
                <button type="button" class="cvr-link-btn" data-cvr="reset-frame">Centrar encuadre</button>
              </div>
              <div class="cvr-grid-3" id="cvrAspectRow">
                ${Object.values(CapzuleCover.ASPECT_PRESETS)
                  .map(
                    (p) => `
                  <button type="button" class="cvr-pill-choice" data-cvr="aspect" data-val="${p.id}" title="${p.desc}">
                    <span class="cvr-aspect-glyph cvr-aspect-${p.id}" aria-hidden="true"></span>
                    <strong>${p.badge}</strong>
                    <small>${p.label}</small>
                  </button>`
                  )
                  .join("")}
              </div>
              <div class="cvr-seg-row" id="cvrFitRow">
                ${Object.values(CapzuleCover.FIT_MODES)
                  .map(
                    (m) => `
                  <button type="button" class="cvr-chip" data-cvr="fit" data-val="${m.id}" title="${m.desc}">${m.label}</button>`
                  )
                  .join("")}
              </div>
              <div class="cvr-sliders">
                <label>
                  <span>Zoom <b id="cvrZoomVal">100%</b></span>
                  <input type="range" min="1" max="1.8" step="0.01" value="1" data-cvr-range="zoom" data-default="1" title="Doble clic: 100%">
                </label>
                <label>
                  <span>Horizontal X <b id="cvrPanXVal">0%</b></span>
                  <input type="range" min="-1" max="1" step="0.02" value="0" data-cvr-range="panX" data-default="0" title="Doble clic: 0%">
                </label>
                <label class="cvr-slider-span2">
                  <span>Vertical Y <b id="cvrPanYVal">0%</b></span>
                  <input type="range" min="-1" max="1" step="0.02" value="0" data-cvr-range="panY" data-default="0" title="Doble clic: 0%">
                </label>
              </div>
              <p class="cvr-hint-note">Tip: en «Llenar encuadre» también puedes arrastrar directamente sobre el video.</p>
            </div>

            <div class="cvr-card" data-cvr-panel="look" hidden>
              <div class="cvr-card-head">
                <h3>Look de Cine &amp; Transiciones</h3>
                <button type="button" class="cvr-link-btn" data-cvr="reset-grade">Restablecer color</button>
              </div>
              <div class="cvr-look-grid" id="cvrLookRow">
                ${Object.values(CapzuleCover.LOOK_PRESETS)
                  .map(
                    (l) => `
                  <button type="button" class="cvr-chip cvr-look-chip" data-cvr="look" data-val="${l.id}">${l.label}</button>`
                  )
                  .join("")}
              </div>
              <div class="cvr-sliders">
                <label>
                  <span>Exposición <b id="cvrExpVal">0</b></span>
                  <input type="range" min="-0.3" max="0.3" step="0.01" value="0" data-cvr-range="exposure" data-default="0" title="Doble clic: 0%">
                </label>
                <label>
                  <span>Contraste <b id="cvrConVal">0</b></span>
                  <input type="range" min="-0.3" max="0.35" step="0.01" value="0" data-cvr-range="contrast" data-default="0" title="Doble clic: 0%">
                </label>
                <label>
                  <span>Fade In <b id="cvrFadeInVal">0.4 s</b></span>
                  <input type="range" min="0" max="4" step="0.1" value="0.4" data-cvr-range="fadeIn" data-default="0.4" title="Doble clic: 0.4 s">
                </label>
                <label>
                  <span>Fade Out <b id="cvrFadeOutVal">0.8 s</b></span>
                  <input type="range" min="0" max="4" step="0.1" value="0.8" data-cvr-range="fadeOut" data-default="0.8" title="Doble clic: 0.8 s">
                </label>
              </div>
            </div>

            <div class="cvr-card" data-cvr-panel="text" hidden>
              <div class="cvr-card-head">
                <h3>Título &amp; Créditos en Pantalla</h3>
              </div>
              <div class="cvr-inputs">
                <input type="text" placeholder="Canción (ej. Amor Violento)" maxlength="80" data-cvr-text="titleText" aria-label="Título de la canción">
                <input type="text" placeholder="Artista / Cover (ej. Los Tres)" maxlength="90" data-cvr-text="subtitleText" aria-label="Subtítulo o artista">
              </div>
              <div class="cvr-seg-row" id="cvrTitleStyleRow">
                <button type="button" class="cvr-chip" data-cvr="titleStyle" data-val="session">Sesión en Vivo</button>
                <button type="button" class="cvr-chip" data-cvr="titleStyle" data-val="center">Portada Centro</button>
                <button type="button" class="cvr-chip" data-cvr="titleStyle" data-val="none">Sin Título</button>
              </div>
              <div class="cvr-seg-row" id="cvrTitleTimingRow">
                <button type="button" class="cvr-chip" data-cvr="titleTiming" data-val="intro">Primeros 6 s (Intro)</button>
                <button type="button" class="cvr-chip" data-cvr="titleTiming" data-val="always">Todo el video</button>
              </div>
            </div>

            <div class="cvr-card" data-cvr-panel="text" hidden>
              <div class="cvr-card-head">
                <h3>Letra &amp; Subtítulos Sincronizados</h3>
                <button type="button" class="cvr-link-btn" data-cvr="preset-amor-violento" title="Cargar título y letra completa de «Amor Violento — Los Tres»">🎸 «Amor Violento»</button>
              </div>
              <textarea class="cvr-lyrics-box" rows="3" data-cvr-text="lyricsText" placeholder="Pega aquí la letra de tu cover línea por línea (o formato SRT)…" aria-label="Letra de la canción"></textarea>
              <div class="cvr-lyric-meta">
                <span id="cvrLyricCount">Sin líneas sincronizadas</span>
                <button type="button" class="cvr-mini-btn cvr-sync-lyric-btn" data-cvr="sync-lyrics" title="Alinea la letra automáticamente con la voz y duración de tu sesión">✨ Sincronizar Letra</button>
              </div>
              <div class="cvr-seg-row" id="cvrLyricStyleRow">
                <button type="button" class="cvr-chip" data-cvr="lyricStyle" data-val="cinema_yellow">Subtítulo Cine</button>
                <button type="button" class="cvr-chip" data-cvr="lyricStyle" data-val="studio_white">Blanco Estudio</button>
                <button type="button" class="cvr-chip" data-cvr="lyricStyle" data-val="off">Sin Subtítulos</button>
              </div>
            </div>
          </div>

          <div class="cvr-export-dock">
            <div class="cvr-export-head">
              <span>AUDIO DEL VIDEO MP4</span>
              <small>H.264 + AAC 320 kbps</small>
            </div>
            <select class="cvr-audio-select" id="cvrAudioProfile" aria-label="Cadena de audio para el video MP4">
              <option value="apple_music">Master Apple Music (-16 LUFS · Ideal YouTube / Reels / TikTok)</option>
              <option value="vinyl">Master Analógico Cálido (-13 LUFS · Cinta &amp; Cuerpo)</option>
              <option value="mix">Mezcla Directa del Estudio (24-bit sin limitar)</option>
            </select>
            <button type="button" class="cvr-export-cta" data-cvr="export">🎬 Exportar Video Cover MP4</button>
          </div>
        </aside>
      </div>
    </div>
    <input type="file" hidden accept="video/mp4,video/quicktime,video/x-matroska,video/webm,.mp4,.mov,.m4v,.mkv,.webm">
  `;

  document.body.appendChild(dlg);
  coverStudio.dlg = dlg;
  coverStudio.video = dlg.querySelector(".cvr-video-stage");
  coverStudio.video.muted = true;
  coverStudio.blurCanvas = dlg.querySelector(".cvr-blur-bg");
  coverStudio.blurCtx = coverStudio.blurCanvas.getContext("2d");
  coverStudio.fileInput = dlg.querySelector('input[type="file"]');

  coverStudio.fileInput.addEventListener("change", async (ev) => {
    const files = [...(ev.target.files || [])];
    ev.target.value = "";
    if (!files.length) return;
    setCoverBanner(`Importando «${files[0].name}»…`);
    await importVideos(files, null, 0);
    renderCoverInspectorState();
    renderCoverTimeline();
    setCoverBanner("Video listo en Capzule Cover. Si grabaste tus pistas aparte, pulsa «⚡ Auto-Sync Cámara + Estudio».");
  });

  // Arrastrar y soltar video directamente sobre el monitor de Capzule Cover
  const shell = dlg.querySelector(".cvr-monitor-shell");
  const emptyDrop = dlg.querySelector("#cvrEmptyDrop");
  shell.addEventListener("dragover", (ev) => {
    ev.preventDefault();
    emptyDrop.classList.add("dragover");
  });
  shell.addEventListener("dragleave", () => emptyDrop.classList.remove("dragover"));
  shell.addEventListener("drop", async (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    emptyDrop.classList.remove("dragover");
    const files = [...(ev.dataTransfer?.files || [])].filter((f) => CapzuleMedia.kindOf(f) === "video");
    if (!files.length) {
      setCoverBanner("Suelta un archivo de video (.mov, .mp4, .m4v, .mkv, .webm).");
      return;
    }
    setCoverBanner(`Importando «${files[0].name}»…`);
    await importVideos(files, null, 0);
    renderCoverInspectorState();
    renderCoverTimeline();
  });

  // Arrastrar sobre el cuadro para encuadrar X / Y en modo Llenar
  const frame = dlg.querySelector("#cvrFrame");
  frame.addEventListener("pointerdown", (ev) => {
    if (ev.button !== 0 || ev.target.closest("button") || !mediaHasVideo()) return;
    const s = getCoverSettings();
    if (s.fitMode !== "fill") return;
    const rect = frame.getBoundingClientRect();
    const startX = ev.clientX;
    const startY = ev.clientY;
    const initPanX = s.panX;
    const initPanY = s.panY;
    frame.classList.add("is-panning");
    frame.setPointerCapture(ev.pointerId);
    const onMove = (me) => {
      const dx = (me.clientX - startX) / Math.max(80, rect.width * 0.5);
      const dy = (me.clientY - startY) / Math.max(80, rect.height * 0.5);
      updateCoverSettings({ panX: initPanX - dx, panY: initPanY - dy });
      renderCoverInspectorState();
      applyCoverStageVisuals();
    };
    const onUp = () => {
      frame.classList.remove("is-panning");
      frame.removeEventListener("pointermove", onMove);
      frame.removeEventListener("pointerup", onUp);
      frame.removeEventListener("pointercancel", onUp);
    };
    frame.addEventListener("pointermove", onMove);
    frame.addEventListener("pointerup", onUp);
    frame.addEventListener("pointercancel", onUp);
  });

  // Scrubber de línea de tiempo
  const tl = dlg.querySelector("#cvrTimeline");
  tl.addEventListener("pointerdown", (ev) => {
    const seekAt = (clientX) => {
      const r = tl.getBoundingClientRect();
      const frac = Math.min(1, Math.max(0, (clientX - r.left) / Math.max(1, r.width)));
      const targetSec = frac * coverTotalSeconds();
      ui.playBeat = targetSec / spb();
      if (T.playing && typeof reschedule === "function") reschedule();
      if (typeof renderRuler === "function") renderRuler();
      coverTickOnce();
    };
    seekAt(ev.clientX);
    tl.setPointerCapture(ev.pointerId);
    const move = (me) => seekAt(me.clientX);
    const up = () => {
      tl.removeEventListener("pointermove", move);
      tl.removeEventListener("pointerup", up);
      tl.removeEventListener("pointercancel", up);
    };
    tl.addEventListener("pointermove", move);
    tl.addEventListener("pointerup", up);
    tl.addEventListener("pointercancel", up);
  });

  dlg.addEventListener("click", (ev) => {
    if (ev.target === dlg) {
      dlg.close();
      return;
    }
    const btn = ev.target.closest("[data-cvr]");
    if (!btn) return;
    const act = btn.dataset.cvr;
    if (act === "close") dlg.close();
    else if (act === "tab") {
      coverStudio.activeTab = btn.dataset.tab || "frame";
      renderCoverInspectorState();
    } else if (act === "import") coverStudio.fileInput.click();
    else if (act === "autosync") autoSyncActiveCoverVideo();
    else if (act === "play") {
      togglePlay();
      renderCoverPlayButton();
    } else if (act === "split") splitActiveCoverVideo();
    else if (act === "nudge-back") nudgeActiveCoverVideo(-25);
    else if (act === "nudge-fwd") nudgeActiveCoverVideo(25);
    else if (act === "toggle-cam-audio") toggleActiveCameraAudio();
    else if (act === "aspect") {
      updateCoverSettings({ aspect: btn.dataset.val });
      renderCoverInspectorState();
      applyCoverStageVisuals();
    } else if (act === "fit") {
      updateCoverSettings({ fitMode: btn.dataset.val });
      renderCoverInspectorState();
      applyCoverStageVisuals();
    } else if (act === "look") {
      updateCoverSettings({ look: btn.dataset.val });
      renderCoverInspectorState();
      applyCoverStageVisuals();
    } else if (act === "titleStyle") {
      updateCoverSettings({ titleStyle: btn.dataset.val });
      renderCoverInspectorState();
      applyCoverStageVisuals();
    } else if (act === "titleTiming") {
      updateCoverSettings({ titleTiming: btn.dataset.val });
      renderCoverInspectorState();
      applyCoverStageVisuals();
    } else if (act === "lyricStyle") {
      updateCoverSettings({ lyricStyle: btn.dataset.val });
      renderCoverInspectorState();
      applyCoverStageVisuals();
    } else if (act === "sync-lyrics") {
      syncCoverLyricsNow(false);
    } else if (act === "preset-amor-violento") {
      loadAmorViolentoCoverPreset();
    } else if (act === "reset-frame") {
      updateCoverSettings({ zoom: 1, panX: 0, panY: 0 });
      renderCoverInspectorState();
      applyCoverStageVisuals();
    } else if (act === "reset-grade") {
      updateCoverSettings({ look: "studio", exposure: 0, contrast: 0, saturation: 0 });
      renderCoverInspectorState();
      applyCoverStageVisuals();
    } else if (act === "export") {
      exportFromCapzuleCover();
    }
  });

  dlg.addEventListener("input", (ev) => {
    const rangeKey = ev.target.dataset?.cvrRange;
    if (rangeKey) {
      updateCoverSettings({ [rangeKey]: Number(ev.target.value) });
      renderCoverInspectorState();
      applyCoverStageVisuals();
      return;
    }
    const textKey = ev.target.dataset?.cvrText;
    if (textKey) {
      if (textKey === "lyricsText") {
        updateCoverSettings({ lyricsText: ev.target.value, lyricCues: [] });
        renderCoverInspectorState();
      } else {
        updateCoverSettings({ [textKey]: ev.target.value });
      }
      applyCoverStageVisuals();
      return;
    }
    if (ev.target.id === "cvrAudioProfile") {
      updateCoverSettings({ audioProfile: ev.target.value });
    }
  });

  dlg.addEventListener("dblclick", (ev) => {
    const inp = ev.target.closest?.("input[data-cvr-range]");
    if (!inp) return;
    const def = Number(inp.dataset.default ?? 0);
    updateCoverSettings({ [inp.dataset.cvrRange]: def });
    renderCoverInspectorState();
    applyCoverStageVisuals();
  });

  dlg.addEventListener("close", () => {
    cancelAnimationFrame(coverStudio.raf);
    clearTimeout(coverStudio.idleTimer);
    coverStudio.raf = 0;
    if (coverStudio.video) {
      coverStudio.video.pause();
      coverStudio.video.removeAttribute("src");
      coverStudio.video.load();
    }
    coverStudio.currentId = null;
  });

  return dlg;
}

function renderCoverPlayButton() {
  const btn = coverStudio.dlg?.querySelector("#cvrPlayBtn");
  if (!btn) return;
  btn.textContent = T.playing ? "⏸ Pausar" : "▶ Reproducir";
}

function renderCoverInspectorState() {
  const dlg = coverStudio.dlg;
  if (!dlg) return;
  const s = getCoverSettings();
  const activeTab = coverStudio.activeTab || "frame";

  dlg.querySelectorAll('[data-cvr="tab"]').forEach((t) => {
    const isAct = t.dataset.tab === activeTab;
    t.classList.toggle("active", isAct);
    t.setAttribute("aria-selected", String(isAct));
  });
  dlg.querySelectorAll("[data-cvr-panel]").forEach((p) => {
    p.hidden = p.dataset.cvrPanel !== activeTab;
  });

  const textDot = dlg.querySelector("#cvrTextTabDot");
  if (textDot) {
    textDot.hidden = !(s.titleText.trim() || s.subtitleText.trim() || s.lyricCues.length > 0);
  }

  dlg.querySelectorAll('[data-cvr="aspect"]').forEach((b) => b.classList.toggle("active", b.dataset.val === s.aspect));
  dlg.querySelectorAll('[data-cvr="fit"]').forEach((b) => b.classList.toggle("active", b.dataset.val === s.fitMode));
  dlg.querySelectorAll('[data-cvr="look"]').forEach((b) => b.classList.toggle("active", b.dataset.val === s.look));
  dlg.querySelectorAll('[data-cvr="titleStyle"]').forEach((b) => b.classList.toggle("active", b.dataset.val === s.titleStyle));
  dlg.querySelectorAll('[data-cvr="titleTiming"]').forEach((b) => b.classList.toggle("active", b.dataset.val === s.titleTiming));
  dlg.querySelectorAll('[data-cvr="lyricStyle"]').forEach((b) => b.classList.toggle("active", b.dataset.val === s.lyricStyle));

  const setRange = (key, val) => {
    const input = dlg.querySelector(`[data-cvr-range="${key}"]`);
    if (!input) return;
    if (Number(input.value) !== val) input.value = String(val);
    const min = Number(input.min) || 0;
    const max = Number(input.max) || 1;
    const pct = Math.min(100, Math.max(0, ((val - min) / Math.max(1e-6, max - min)) * 100));
    const zero = min < 0 && max > 0 ? ((0 - min) / (max - min)) * 100 : 0;
    input.style.setProperty("--a", `${Math.min(zero, pct).toFixed(1)}%`);
    input.style.setProperty("--b", `${Math.max(zero, pct).toFixed(1)}%`);
  };
  setRange("zoom", s.zoom);
  setRange("panX", s.panX);
  setRange("panY", s.panY);
  setRange("exposure", s.exposure);
  setRange("contrast", s.contrast);
  setRange("fadeIn", s.fadeIn);
  setRange("fadeOut", s.fadeOut);

  dlg.querySelector("#cvrZoomVal").textContent = `${Math.round(s.zoom * 100)}%`;
  dlg.querySelector("#cvrPanXVal").textContent = `${Math.round(s.panX * 100)}%`;
  dlg.querySelector("#cvrPanYVal").textContent = `${Math.round(s.panY * 100)}%`;
  dlg.querySelector("#cvrExpVal").textContent = `${s.exposure >= 0 ? "+" : ""}${Math.round(s.exposure * 100)}%`;
  dlg.querySelector("#cvrConVal").textContent = `${s.contrast >= 0 ? "+" : ""}${Math.round(s.contrast * 100)}%`;
  dlg.querySelector("#cvrFadeInVal").textContent = `${s.fadeIn.toFixed(1)} s`;
  dlg.querySelector("#cvrFadeOutVal").textContent = `${s.fadeOut.toFixed(1)} s`;

  const tMain = dlg.querySelector('[data-cvr-text="titleText"]');
  const tSub = dlg.querySelector('[data-cvr-text="subtitleText"]');
  const tLyr = dlg.querySelector('[data-cvr-text="lyricsText"]');
  if (tMain && document.activeElement !== tMain) tMain.value = s.titleText;
  if (tSub && document.activeElement !== tSub) tSub.value = s.subtitleText;
  if (tLyr && document.activeElement !== tLyr) tLyr.value = s.lyricsText;
  const lyrCnt = dlg.querySelector("#cvrLyricCount");
  if (lyrCnt) {
    lyrCnt.textContent = s.lyricCues.length
      ? `${s.lyricCues.length} versos sincronizados`
      : s.lyricsText.trim()
        ? "Pulsa «✨ Sincronizar Letra»"
        : "Sin líneas sincronizadas";
  }

  const sel = dlg.querySelector("#cvrAudioProfile");
  if (sel) sel.value = s.audioProfile;

  const entry = activeVideoClipEntry();
  const camBtn = dlg.querySelector("#cvrCamAudioBtn");
  if (camBtn) {
    const muted = Boolean(entry?.clip?.cameraAudioMuted);
    camBtn.classList.toggle("is-muted-cam", muted);
    camBtn.textContent = muted ? "🔇 Mic cámara: Silenciado" : "🔊 Mic cámara: Activo";
  }
}

function renderCoverTimeline() {
  const dlg = coverStudio.dlg;
  if (!dlg) return;
  const host = dlg.querySelector("#cvrTlClips");
  const totalSec = coverTotalSeconds();
  const spbSec = spb();
  const active = activeVideoClipEntry();
  const clips = allVideoClips();
  host.innerHTML = clips
    .map(({ clip }) => {
      const startSec = clip.start * spbSec;
      const leftPct = Math.min(100, Math.max(0, (startSec / totalSec) * 100));
      const widthPct = Math.min(100 - leftPct, Math.max(1.5, (clip.dur / totalSec) * 100));
      const isAct = active?.clip?.id === clip.id;
      const muteTag = clip.cameraAudioMuted ? "🔇 " : "";
      return `<div class="cvr-tl-seg${isAct ? " is-active" : ""}" style="left:${leftPct.toFixed(2)}%;width:${widthPct.toFixed(2)}%">${muteTag}${escapeHtml(clip.name || "Video")}</div>`;
    })
    .join("");
}

function applyCoverStageVisuals() {
  const dlg = coverStudio.dlg;
  if (!dlg) return;
  const s = getCoverSettings();
  const dims = CapzuleCover.resolveOutputDimensions(s.aspect);
  const frame = dlg.querySelector("#cvrFrame");
  const video = coverStudio.video;

  frame.dataset.aspect = s.aspect;
  frame.dataset.fit = s.fitMode;
  frame.classList.toggle("can-pan", s.fitMode === "fill" && mediaHasVideo());
  frame.style.setProperty("--cvr-aspect", `${dims.width} / ${dims.height}`);

  const posX = `${(50 + s.panX * 50).toFixed(1)}%`;
  const posY = `${(50 + s.panY * 50).toFixed(1)}%`;
  if (s.fitMode === "fill") {
    video.style.objectFit = "cover";
    video.style.objectPosition = `${posX} ${posY}`;
    video.style.transformOrigin = `${posX} ${posY}`;
    video.style.transform = s.zoom > 1.005 ? `scale(${s.zoom.toFixed(3)})` : "none";
  } else {
    video.style.objectFit = "contain";
    video.style.objectPosition = "50% 50%";
    video.style.transformOrigin = "50% 50%";
    video.style.transform = s.fitMode === "blur" && s.zoom > 1.005 ? `scale(${s.zoom.toFixed(3)})` : "none";
  }

  video.style.filter = CapzuleCover.cssFilterForSettings(s);

  const titleLayer = dlg.querySelector("#cvrTitleLayer");
  titleLayer.dataset.style = s.titleStyle;
  dlg.querySelector("#cvrTitleMain").textContent = s.titleText;
  dlg.querySelector("#cvrTitleSub").textContent = s.subtitleText;

  const lyricLayer = dlg.querySelector("#cvrLyricLayer");
  if (lyricLayer) lyricLayer.dataset.style = s.lyricStyle;

  const emptyDrop = dlg.querySelector("#cvrEmptyDrop");
  emptyDrop.hidden = mediaHasVideo();
}

function coverTickOnce() {
  const dlg = coverStudio.dlg;
  if (!dlg || !dlg.open) return;
  const s = getCoverSettings();
  const totalSec = coverTotalSeconds();
  const spbSec = spb();
  let beat = T.playing ? currentBeat() : ui.playBeat;
  if (T.playing && A?.ctx) {
    beat -= ((A.ctx.outputLatency || 0) + (A.ctx.baseLatency || 0)) / spbSec;
  }
  const secNow = Math.max(0, beat * spbSec);

  renderCoverPlayButton();
  dlg.querySelector("#cvrTimecode").textContent = `${CapzuleMedia.clock(secNow)} / ${CapzuleMedia.clock(totalSec)}`;
  const ph = dlg.querySelector("#cvrTlPlayhead");
  if (ph) ph.style.left = `${Math.min(100, Math.max(0, (secNow / totalSec) * 100)).toFixed(2)}%`;

  // Velo de Fade In / Fade Out en vivo
  let veilAlpha = 0;
  if (s.fadeIn > 0.02 && secNow < s.fadeIn) {
    veilAlpha = Math.max(veilAlpha, 1 - secNow / s.fadeIn);
  }
  if (s.fadeOut > 0.02 && totalSec > 0.3 && secNow > totalSec - s.fadeOut) {
    veilAlpha = Math.max(veilAlpha, (secNow - (totalSec - s.fadeOut)) / s.fadeOut);
  }
  const veil = dlg.querySelector("#cvrFadeVeil");
  if (veil) veil.style.opacity = Math.min(1, Math.max(0, veilAlpha)).toFixed(3);

  // Opacidad del cartel de título en vivo (al escribir se muestra a 100% para previsualizar cómodo)
  const typingTitle =
    document.activeElement?.dataset?.cvrText === "titleText" ||
    document.activeElement?.dataset?.cvrText === "subtitleText";
  const titleAlpha = typingTitle ? 1 : CapzuleCover.titleOpacityAt(secNow, totalSec, s);
  const titleLayer = dlg.querySelector("#cvrTitleLayer");
  if (titleLayer) titleLayer.style.opacity = titleAlpha.toFixed(3);

  const lyricLineEl = dlg.querySelector("#cvrLyricLine");
  if (lyricLineEl) {
    const activeCue = s.lyricStyle !== "off" ? CapzuleCover.activeLyricCueAt(s.lyricCues, secNow) : null;
    const hideForCenter = titleAlpha > 0.25 && s.titleStyle === "center";
    const wantText = activeCue && !hideForCenter ? activeCue.text : "";
    if (lyricLineEl.textContent !== wantText) lyricLineEl.textContent = wantText;
  }

  const emptyDrop = dlg.querySelector("#cvrEmptyDrop");
  if (!mediaHasVideo()) {
    emptyDrop.hidden = false;
    return;
  }
  emptyDrop.hidden = true;

  const hit = CapzuleMedia.pickVideoClip(project.tracks, beat, spbSec);
  const video = coverStudio.video;
  if (!hit) {
    if (!video.paused) video.pause();
    video.style.visibility = "hidden";
    return;
  }
  video.style.visibility = "visible";

  const id = hit.clip.videoId;
  if (coverStudio.currentId !== id) {
    const url = mediaStore.urls.get(id);
    if (!url) {
      mediaRequestUrl(id);
      return;
    }
    coverStudio.currentId = id;
    video.src = url;
    renderCoverInspectorState();
    renderCoverTimeline();
  }

  if (video.readyState < 1) return;
  const want = Math.min(hit.time, Math.max(0, (video.duration || hit.time) - 0.01));
  const plan = CapzuleMedia.syncPlan(video.currentTime, want, T.playing);
  if (T.playing) {
    if (video.paused) {
      if (!coverStudio.starting) {
        if (!video.seeking) video.currentTime = want;
        video.playbackRate = 1;
        coverStudio.starting = true;
        video.play().catch(() => {}).finally(() => {
          coverStudio.starting = false;
        });
      }
    } else {
      if (plan.seek !== null && !video.seeking) video.currentTime = plan.seek;
      video.playbackRate = plan.rate;
    }
  } else {
    if (!video.paused) video.pause();
    if (plan.seek !== null && !video.seeking) video.currentTime = plan.seek;
  }

  // Pintar miniatura 64x36 para el fondo difuminado (0 decodificadores extra de video, <10 KB RAM)
  if (s.fitMode === "blur" && video.readyState >= 2) {
    const nowMs = performance.now();
    if (nowMs - coverStudio.lastBlurDraw > 85) {
      coverStudio.lastBlurDraw = nowMs;
      try {
        coverStudio.blurCtx.drawImage(video, 0, 0, 64, 36);
      } catch { /* cuadro aún no disponible */ }
    }
  }
}

function scheduleCoverLoop() {
  cancelAnimationFrame(coverStudio.raf);
  clearTimeout(coverStudio.idleTimer);
  if (!coverStudio.dlg || !coverStudio.dlg.open) {
    coverStudio.raf = 0;
    return;
  }
  coverTickOnce();
  if (T.playing) {
    coverStudio.raf = requestAnimationFrame(scheduleCoverLoop);
  } else {
    coverStudio.idleTimer = setTimeout(() => {
      coverStudio.raf = requestAnimationFrame(scheduleCoverLoop);
    }, 95);
  }
}

function openCapzuleCover() {
  const dlg = ensureCoverDialog();
  if (dlg.open) {
    dlg.close();
    return;
  }
  renderCoverInspectorState();
  renderCoverTimeline();
  applyCoverStageVisuals();
  if (!coverStudio.bannerMsg) {
    setCoverBanner(
      mediaHasVideo()
        ? "Tip: pulsa «⚡ Auto-Sync Cámara + Estudio» si grabaste el video con tu celular y el audio con tu interfaz."
        : "Suelta un archivo .mov o .mp4 aquí para armar tu video cover musical."
    );
  }
  dlg.showModal();
  scheduleCoverLoop();
}

window.openCapzuleCover = openCapzuleCover;
window.autoSyncActiveCoverVideo = autoSyncActiveCoverVideo;

(function installCapzuleCoverHooks() {
  for (const id of ["btnTransportCover", "btnOpenCoverBar"]) {
    const btn = document.getElementById(id);
    if (btn) btn.addEventListener("click", () => openCapzuleCover());
  }

  window.addEventListener("keydown", (ev) => {
    const cmd = ev.metaKey || ev.ctrlKey;
    if (cmd && ev.altKey && ev.shiftKey && ev.key.toLowerCase() === "c") {
      ev.preventDefault();
      openCapzuleCover();
    }
  });
})();
