/* Motor puro de Capzule Cover (Edición de Video Musical, Auto-Sync Cámara+Estudio, Subtítulos/Letra Sincronizada,
   Encuadre 16:9 / 9:16 / 1:1 y Color de Cine).
   Sin DOM: 100 % verificable con node --test y diseñado para usar casi 0 MB de RAM adicional. */
"use strict";

(function (root) {
  const ASPECT_PRESETS = {
    youtube: {
      id: "youtube",
      label: "YouTube · Cine",
      badge: "16:9",
      width: 1920,
      height: 1080,
      ratio: 16 / 9,
      desc: "Horizontal Full HD (1920×1080) para YouTube y sesiones completas",
    },
    reels: {
      id: "reels",
      label: "Reels · TikTok",
      badge: "9:16",
      width: 1080,
      height: 1920,
      ratio: 9 / 16,
      desc: "Vertical Full HD (1080×1920) para Instagram Reels, TikTok y Shorts",
    },
    square: {
      id: "square",
      label: "Feed · Portada",
      badge: "1:1",
      width: 1080,
      height: 1080,
      ratio: 1,
      desc: "Cuadrado de estudio (1080×1080) para feed y adelantos musicales",
    },
  };

  const FIT_MODES = {
    fill: {
      id: "fill",
      label: "Llenar encuadre",
      desc: "Cubre toda la pantalla sin bordes; ajusta X / Y o Zoom para centrar tu guitarra o voz",
    },
    blur: {
      id: "blur",
      label: "Fondo difuminado",
      desc: "Muestra la toma completa sobre un fondo ambiente desenfocado de cine",
    },
    fit: {
      id: "fit",
      label: "Bordes de cine",
      desc: "Mantiene el cuadro original completo sobre negro de estudio",
    },
  };

  const LOOK_PRESETS = {
    studio: {
      id: "studio",
      label: "Natural Studio",
      badge: "Original",
      brightness: 0,
      contrast: 1.03,
      saturation: 1.02,
      sepia: 0,
      colorBalance: "",
    },
    unplugged: {
      id: "unplugged",
      label: "Unplugged 35mm",
      badge: "B&W",
      brightness: 0.02,
      contrast: 1.22,
      saturation: 0,
      sepia: 0.08,
      colorBalance: "rs=0.03:gs=0.01:bs=-0.03:rh=0.04:gh=0.02:bh=-0.02",
    },
    warm70s: {
      id: "warm70s",
      label: "Cinta Cálida 70s",
      badge: "Analógico",
      brightness: 0.02,
      contrast: 1.08,
      saturation: 1.12,
      sepia: 0.16,
      colorBalance: "rs=0.06:gs=0.02:bs=-0.07:rm=0.05:gm=0.01:bm=-0.05",
    },
    midnight: {
      id: "midnight",
      label: "Estudio Nocturno",
      badge: "Teal & Gold",
      brightness: -0.02,
      contrast: 1.15,
      saturation: 1.08,
      sepia: 0,
      colorBalance: "rs=-0.06:gs=-0.01:bs=0.08:rh=0.07:gh=0.03:bh=-0.05",
    },
    vinyl_indie: {
      id: "vinyl_indie",
      label: "Vinilo Indie",
      badge: "Mate",
      brightness: 0.03,
      contrast: 0.96,
      saturation: 0.86,
      sepia: 0.11,
      colorBalance: "rs=0.04:gs=0.02:bs=-0.03:rm=0.02:gm=0.01:bm=-0.02",
    },
  };

  const AMOR_VIOLENTO_PRESET = {
    titleText: "Amor Violento",
    subtitleText: "Los Tres · Cover",
    lyricsText: [
      "El amor tendrá que esperar",
      "Un buen rato para descansar",
      "De tú y de mí",
      "De tú y de mí",
      "El amor tendrá que esperar",
      "Un buen rato para descansar",
      "De tú y de mí",
      "De tú y de mí",
      "Gastaré toda mi vida",
      "En comprar la tuya",
      "Gastaré toda mi vida",
      "Y más",
      "Y más",
      "Gastaré toda mi vida",
      "En comprar la tuya",
      "Gastaré toda mi vida",
      "Y más",
      "Y más",
      "Y más",
      "Porque un amor violento nos deslumbró",
      "Un amor violento nos fulminó",
      "Un amor violento nos deslumbró",
      "Un amor violento nos fulminó",
      "Ah-uh-ah-uh-ah",
      "Ah-uh-ah-uh-ah",
      "Ah-uh-ah-uh-ay",
      "Ay-ay",
      "Uah-yayayayayay",
      "Uah-yayayayayay",
      "Uah-yayayayayay",
      "Ya-uh-uh-uh",
      "Ya-uh-uh-uh",
      "Ya-uh-uh-uh-uh-uh-uh-uh",
    ].join("\n"),
  };

  function clamp(v, lo, hi) {
    const n = Number(v);
    if (!Number.isFinite(n)) return lo;
    return Math.min(hi, Math.max(lo, n));
  }

  function defaultCoverSettings() {
    return {
      aspect: "youtube",
      fitMode: "fill",
      zoom: 1.0,
      panX: 0,
      panY: 0,
      look: "studio",
      exposure: 0,
      contrast: 0,
      saturation: 0,
      fadeIn: 0.4,
      fadeOut: 0.8,
      titleText: "",
      subtitleText: "",
      titleStyle: "session", // 'session' | 'center' | 'none'
      titleTiming: "intro", // 'intro' | 'always'
      lyricsText: "",
      lyricStyle: "cinema_yellow", // 'cinema_yellow' | 'studio_white' | 'off'
      lyricCues: [], // [{ start, end, text }]
      audioProfile: "apple_music", // 'apple_music' | 'vinyl' | 'mix'
    };
  }

  function sanitizeLyricCues(rawCues) {
    if (!Array.isArray(rawCues)) return [];
    const out = [];
    let lastEnd = 0;
    for (const item of rawCues.slice(0, 240)) {
      if (!item || typeof item !== "object") continue;
      const text = String(item.text || "").trim().slice(0, 240);
      if (!text) continue;
      const start = Math.max(lastEnd, Math.max(0, Number(item.start) || 0));
      const end = Math.max(start + 0.15, Number(item.end) || start + 2.0);
      out.push({
        start: Math.round(start * 100) / 100,
        end: Math.round(end * 100) / 100,
        text,
      });
      lastEnd = end;
    }
    return out;
  }

  function normalizeCoverSettings(raw) {
    const d = defaultCoverSettings();
    const src = raw && typeof raw === "object" ? raw : {};
    return {
      aspect: ASPECT_PRESETS[src.aspect] ? src.aspect : d.aspect,
      fitMode: FIT_MODES[src.fitMode] ? src.fitMode : d.fitMode,
      zoom: Math.round(clamp(src.zoom ?? d.zoom, 1.0, 1.8) * 100) / 100,
      panX: Math.round(clamp(src.panX ?? d.panX, -1, 1) * 100) / 100,
      panY: Math.round(clamp(src.panY ?? d.panY, -1, 1) * 100) / 100,
      look: LOOK_PRESETS[src.look] ? src.look : d.look,
      exposure: Math.round(clamp(src.exposure ?? d.exposure, -0.35, 0.35) * 100) / 100,
      contrast: Math.round(clamp(src.contrast ?? d.contrast, -0.35, 0.35) * 100) / 100,
      saturation: Math.round(clamp(src.saturation ?? d.saturation, -1, 0.6) * 100) / 100,
      fadeIn: Math.round(clamp(src.fadeIn ?? d.fadeIn, 0, 5) * 10) / 10,
      fadeOut: Math.round(clamp(src.fadeOut ?? d.fadeOut, 0, 5) * 10) / 10,
      titleText: String(src.titleText ?? d.titleText).slice(0, 80),
      subtitleText: String(src.subtitleText ?? d.subtitleText).slice(0, 90),
      titleStyle: ["session", "center", "none"].includes(src.titleStyle) ? src.titleStyle : d.titleStyle,
      titleTiming: ["intro", "always"].includes(src.titleTiming) ? src.titleTiming : d.titleTiming,
      lyricsText: String(src.lyricsText ?? d.lyricsText).slice(0, 16000),
      lyricStyle: ["cinema_yellow", "studio_white", "off"].includes(src.lyricStyle) ? src.lyricStyle : d.lyricStyle,
      lyricCues: sanitizeLyricCues(src.lyricCues),
      audioProfile: ["apple_music", "vinyl", "mix"].includes(src.audioProfile) ? src.audioProfile : d.audioProfile,
    };
  }

  function resolveOutputDimensions(aspectId) {
    const preset = ASPECT_PRESETS[aspectId] || ASPECT_PRESETS.youtube;
    return { width: preset.width, height: preset.height, ratio: preset.ratio, label: preset.label, badge: preset.badge };
  }

  function effectiveGrade(raw) {
    const s = normalizeCoverSettings(raw);
    const look = LOOK_PRESETS[s.look] || LOOK_PRESETS.studio;
    const brightness = clamp(look.brightness + s.exposure, -0.5, 0.5);
    const contrast = clamp(look.contrast + s.contrast, 0.5, 1.8);
    const isBw = s.look === "unplugged" && s.saturation <= 0.01;
    const saturation = isBw ? 0 : clamp(look.saturation + s.saturation, 0, 2.0);
    return {
      lookId: s.look,
      brightness,
      contrast,
      saturation,
      sepia: look.sepia || 0,
      colorBalance: look.colorBalance || "",
    };
  }

  function cssFilterForSettings(raw) {
    const g = effectiveGrade(raw);
    const parts = [
      `brightness(${(1 + g.brightness).toFixed(3)})`,
      `contrast(${g.contrast.toFixed(3)})`,
      `saturate(${g.saturation.toFixed(3)})`,
    ];
    if (g.sepia > 0.005) parts.push(`sepia(${g.sepia.toFixed(3)})`);
    if (g.lookId === "midnight") parts.push("hue-rotate(-4deg)");
    return parts.join(" ");
  }

  function ffmpegLookFilter(raw) {
    const g = effectiveGrade(raw);
    const chain = [];
    if (
      Math.abs(g.brightness) > 0.004 ||
      Math.abs(g.contrast - 1) > 0.008 ||
      Math.abs(g.saturation - 1) > 0.008
    ) {
      chain.push(
        `eq=brightness=${g.brightness.toFixed(3)}:contrast=${g.contrast.toFixed(3)}:saturation=${g.saturation.toFixed(3)}`
      );
    }
    if (g.colorBalance) {
      chain.push(`colorbalance=${g.colorBalance}`);
    }
    return chain.join(",");
  }

  // Construye la expresión FFmpeg por segmento de video (fill / blur / fit + zoom + panX/panY).
  function buildSegmentVideoFilter(inputLabel, outputLabel, rawSettings, fps = 30, overrideDims = null) {
    const s = normalizeCoverSettings(rawSettings);
    const dims = overrideDims && overrideDims.width && overrideDims.height ? overrideDims : resolveOutputDimensions(s.aspect);
    const W = Math.max(16, Math.round(Number(dims.width) / 2) * 2);
    const H = Math.max(16, Math.round(Number(dims.height) / 2) * 2);
    const z = clamp(s.zoom, 1.0, 1.8);
    const px = ((clamp(s.panX, -1, 1) + 1) * 0.5).toFixed(4);
    const py = ((clamp(s.panY, -1, 1) + 1) * 0.5).toFixed(4);
    const rate = Math.max(15, Math.min(60, Math.round(Number(fps) || 30)));

    if (s.fitMode === "fill") {
      const sw = `trunc(max(${W}\\,iw*${H}/ih)*${z.toFixed(3)}/2)*2`;
      const sh = `trunc(max(${H}\\,ih*${W}/iw)*${z.toFixed(3)}/2)*2`;
      return `${inputLabel}setsar=1,scale=w='${sw}':h='${sh}',crop=${W}:${H}:'(iw-${W})*${px}':'(ih-${H})*${py}',setsar=1,fps=${rate},format=yuv420p,setpts=PTS-STARTPTS${outputLabel}`;
    }

    if (s.fitMode === "blur") {
      const tag = outputLabel.replace(/[\[\]]/g, "");
      const bgSw = `trunc(max(${W}\\,iw*${H}/ih)/2)*2`;
      const bgSh = `trunc(max(${H}\\,ih*${W}/iw)/2)*2`;
      const fgW = z > 1.005 ? Math.round((W * z) / 2) * 2 : W;
      const fgH = z > 1.005 ? Math.round((H * z) / 2) * 2 : H;
      const cropTail = z > 1.005 ? `,crop='min(iw\\,${W})':'min(ih\\,${H})':'(iw-min(iw\\,${W}))*${px}':'(ih-min(ih\\,${H}))*${py}'` : "";
      return [
        `${inputLabel}setsar=1,fps=${rate},format=yuv420p,setpts=PTS-STARTPTS,split=2[${tag}_bg0][${tag}_fg0]`,
        `[${tag}_bg0]scale=w='${bgSw}':h='${bgSh}',crop=${W}:${H}:(iw-${W})/2:(ih-${H})/2,boxblur=22:2,eq=brightness=-0.14:saturation=0.9[${tag}_bg]`,
        `[${tag}_fg0]scale=${fgW}:${fgH}:force_original_aspect_ratio=decrease${cropTail}[${tag}_fg]`,
        `[${tag}_bg][${tag}_fg]overlay=(W-w)/2:(H-h)/2,setsar=1,format=yuv420p${outputLabel}`,
      ].join(";");
    }

    // 'fit': cuadro entero sobre negro de estudio
    return `${inputLabel}setsar=1,scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:black,setsar=1,fps=${rate},format=yuv420p,setpts=PTS-STARTPTS${outputLabel}`;
  }

  function buildMasterPostFilter(rawSettings, totalSeconds) {
    const s = normalizeCoverSettings(rawSettings);
    const total = Math.max(0.1, Number(totalSeconds) || 0.1);
    const chain = [];
    const look = ffmpegLookFilter(s);
    if (look) chain.push(look);
    if (s.fadeIn > 0.02) {
      const d = Math.min(s.fadeIn, total * 0.45);
      chain.push(`fade=t=in:st=0:d=${d.toFixed(3)}`);
    }
    if (s.fadeOut > 0.02 && total > 0.25) {
      const d = Math.min(s.fadeOut, total * 0.45);
      const st = Math.max(0, total - d);
      chain.push(`fade=t=out:st=${st.toFixed(3)}:d=${d.toFixed(3)}`);
    }
    chain.push("format=yuv420p");
    return chain.join(",");
  }

  // Envolvente híbrida (transientes de púa/percusión + energía RMS) a 100 Hz (10 ms por paso).
  function buildSyncEnvelope(samples, sampleRate, envRate = 100) {
    if (!samples || !samples.length || !(sampleRate > 0)) return new Float32Array(0);
    const hop = Math.max(1, Math.round(sampleRate / envRate));
    const len = Math.floor(samples.length / hop);
    if (len < 8) return new Float32Array(0);
    const env = new Float32Array(len);
    let prevRms = 0;
    let maxVal = 0;
    for (let i = 0; i < len; i += 1) {
      const base = i * hop;
      let sum = 0;
      const stride = hop > 256 ? 2 : 1;
      let count = 0;
      for (let j = 0; j < hop; j += stride) {
        const v = samples[base + j];
        sum += v * v;
        count += 1;
      }
      const rms = Math.sqrt(sum / Math.max(1, count));
      const onset = Math.max(0, rms - prevRms * 0.82);
      prevRms = rms;
      const val = onset * 2.4 + rms * 0.35;
      env[i] = val;
      if (val > maxVal) maxVal = val;
    }
    if (maxVal <= 1e-6) return new Float32Array(0);
    // Suavizado triangular de 3 pasos (30 ms) para que transientes de 10 ms nunca caigan entre pasos pares
    // y la interpolación parabólica sub-muestra sea suave y exacta.
    const smooth = new Float32Array(len);
    let smoothMax = 0;
    for (let i = 0; i < len; i += 1) {
      const prev = i > 0 ? env[i - 1] : env[i];
      const next = i + 1 < len ? env[i + 1] : env[i];
      const s = prev * 0.35 + env[i] + next * 0.35;
      smooth[i] = s;
      if (s > smoothMax) smoothMax = s;
    }
    const inv = 1 / (smoothMax || maxVal);
    for (let i = 0; i < len; i += 1) smooth[i] *= inv;
    return smooth;
  }

  function computeAutoSyncOffset(refSamples, refRate, camSamples, camRate, options = {}) {
    const envRate = 100;
    const maxShiftSec = clamp(options.maxShiftSec ?? 35, 2, 120);
    const refEnv = buildSyncEnvelope(refSamples, refRate, envRate);
    const camEnv = buildSyncEnvelope(camSamples, camRate, envRate);
    if (refEnv.length < 25 || camEnv.length < 25) {
      return { valid: false, offsetSec: 0, confidence: 0, reason: "Audio demasiado corto o en silencio" };
    }

    const maxLag = Math.round(maxShiftSec * envRate);
    const minOverlap = Math.min(80, Math.floor(Math.min(refEnv.length, camEnv.length) * 0.35));
    if (minOverlap < 12) {
      return { valid: false, offsetSec: 0, confidence: 0, reason: "Tramo común insuficiente para sincronizar" };
    }

    const scoreAt = (lag) => {
      const kStart = Math.max(0, -lag);
      const kEnd = Math.min(camEnv.length, refEnv.length - lag);
      const n = kEnd - kStart;
      if (n < minOverlap) return -1;

      let meanR = 0;
      let meanC = 0;
      for (let k = kStart; k < kEnd; k += 1) {
        meanR += refEnv[k + lag];
        meanC += camEnv[k];
      }
      meanR /= n;
      meanC /= n;

      let num = 0;
      let denR = 0;
      let denC = 0;
      for (let k = kStart; k < kEnd; k += 1) {
        const dr = refEnv[k + lag] - meanR;
        const dc = camEnv[k] - meanC;
        num += dr * dc;
        denR += dr * dr;
        denC += dc * dc;
      }
      const denom = Math.sqrt(denR * denC);
      if (denom <= 1e-8) return 0;
      const fullSpan = Math.max(minOverlap * 2, Math.min(refEnv.length, camEnv.length) * 0.65);
      const overlapWeight = Math.min(1, n / fullSpan);
      return (num / denom) * (0.6 + 0.4 * overlapWeight);
    };

    let bestLag = 0;
    let bestScore = -2;
    let secondBest = -2;
    const coarseStep = Math.min(refEnv.length, camEnv.length) <= 6000 ? 1 : 2;

    for (let lag = -maxLag; lag <= maxLag; lag += coarseStep) {
      const sc = scoreAt(lag);
      if (sc > bestScore) {
        bestScore = sc;
        bestLag = lag;
      }
    }

    for (let lag = Math.max(-maxLag, bestLag - 4); lag <= Math.min(maxLag, bestLag + 4); lag += 1) {
      const sc = scoreAt(lag);
      if (sc > bestScore) {
        bestScore = sc;
        bestLag = lag;
      }
    }

    for (let lag = -maxLag; lag <= maxLag; lag += 3) {
      if (Math.abs(lag - bestLag) < 25) continue;
      const sc = scoreAt(lag);
      if (sc > secondBest) secondBest = sc;
    }

    if (bestScore < 0.14) {
      return {
        valid: false,
        offsetSec: 0,
        confidence: Math.max(0, bestScore),
        reason: "No se detectaron transientes comunes entre la cámara y las pistas",
      };
    }

    const sPrev = scoreAt(bestLag - 1);
    const sNext = scoreAt(bestLag + 1);
    let subBin = 0;
    const denom = sPrev - 2 * bestScore + sNext;
    if (sPrev > -0.5 && sNext > -0.5 && Math.abs(denom) > 1e-6) {
      subBin = clamp((0.5 * (sPrev - sNext)) / denom, -0.5, 0.5);
    }

    const exactLagSec = (bestLag + subBin) / envRate;
    const margin = secondBest > 0 ? clamp((bestScore - secondBest) / Math.max(0.15, bestScore), 0, 1) : 1;
    const confidence = Math.round(clamp(bestScore * 0.7 + margin * 0.3, 0, 1) * 100) / 100;

    return {
      valid: true,
      offsetSec: Math.round(exactLagSec * 1000) / 1000,
      confidence,
      score: Math.round(bestScore * 1000) / 1000,
    };
  }

  function applySyncOffsetToClip(clip, sourceDurationSec, offsetSec, secondsPerBeat) {
    const spb = Math.max(1e-6, Number(secondsPerBeat) || 0.5);
    const fullDur = Math.max(0.05, Number(sourceDurationSec) || Number(clip?.dur) || 1);
    const shift = Number(offsetSec) || 0;
    if (shift >= 0) {
      clip.offset = 0;
      clip.start = Math.max(0, shift / spb);
      clip.dur = fullDur;
    } else {
      const trim = Math.min(fullDur - 0.05, Math.max(0, -shift));
      clip.offset = trim;
      clip.start = 0;
      clip.dur = Math.max(0.05, fullDur - trim);
    }
    return clip;
  }

  function nudgeVideoClip(clip, sourceDurationSec, deltaMs, secondsPerBeat) {
    const spb = Math.max(1e-6, Number(secondsPerBeat) || 0.5);
    const fullDur = Math.max(0.05, Number(sourceDurationSec) || (Number(clip.offset || 0) + Number(clip.dur || 1)));
    const currentOriginSec = Number(clip.start || 0) * spb - Number(clip.offset || 0);
    return applySyncOffsetToClip(clip, fullDur, currentOriginSec + (Number(deltaMs) || 0) / 1000, spb);
  }

  // Sincronización automática de letra para Capzule Cover (acepta texto plano o bloques SRT, sin tope de 5:30).
  function alignCoverLyrics(lyricsText, totalSeconds, vocalSamples = null, sampleRate = 0) {
    const dur = Math.max(1, Number(totalSeconds) || 60);
    const raw = String(lyricsText || "").replace(/^\uFEFF/, "").trim();
    if (!raw) return [];

    // Si el usuario pegó formato SRT (00:00:12,000 --> 00:00:15,500), respetarlo directo
    if (raw.includes("-->")) {
      const ts = (s) => {
        const m = s.trim().match(/^(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})$/);
        if (!m) return null;
        return +m[1] * 3600 + +m[2] * 60 + +m[3] + Number(m[4].padEnd(3, "0")) / 1000;
      };
      const parsed = [];
      for (const block of raw.split(/\r?\n\s*\r?\n/)) {
        const rows = block.split(/\r?\n/).map((r) => r.trim()).filter(Boolean);
        const at = rows.findIndex((r) => r.includes("-->"));
        if (at < 0) continue;
        const [a, b] = rows[at].split("-->");
        const st = ts(a);
        const en = ts(b);
        const txt = rows.slice(at + 1).join(" ").trim();
        if (st !== null && en !== null && en > st && txt) {
          parsed.push({ start: Math.min(dur - 0.2, st), end: Math.min(dur, en), text: txt });
        }
      }
      if (parsed.length) return sanitizeLyricCues(parsed);
    }

    const lines = raw
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !/^\[.*\]$/.test(l))
      .slice(0, 240);
    if (!lines.length) return [];

    // Analizar actividad vocal (VAD) para saltar intros de guitarra y solos instrumentales
    let intervals = null;
    if (vocalSamples && vocalSamples.length > 0 && sampleRate > 0) {
      const hopSec = 0.05;
      const hop = Math.max(32, Math.round(sampleRate * hopSec));
      const nHops = Math.floor(vocalSamples.length / hop);
      if (nHops >= 20) {
        const env = new Float32Array(nHops);
        let maxRms = 0;
        for (let i = 0; i < nHops; i += 1) {
          let sum = 0;
          const base = i * hop;
          for (let j = 0; j < hop; j += 1) {
            const v = vocalSamples[base + j];
            sum += v * v;
          }
          const rms = Math.sqrt(sum / hop);
          env[i] = rms;
          if (rms > maxRms) maxRms = rms;
        }
        if (maxRms > 1e-5) {
          for (let i = 0; i < nHops; i += 1) env[i] /= maxRms;
          let firstVoice = 0;
          for (let i = 1; i < nHops - 4; i += 1) {
            if (env[i] > 0.15 && env[i + 1] > 0.12) {
              firstVoice = Math.max(0, i - 1);
              break;
            }
          }
          let lastVoice = nHops - 1;
          for (let i = nHops - 1; i >= firstVoice + 4; i -= 1) {
            if (env[i] > 0.14) {
              lastVoice = Math.min(nHops - 1, i + 3);
              break;
            }
          }
          const introSec = firstVoice * hopSec;
          const outroSec = Math.min(dur, lastVoice * hopSec);
          if (outroSec - introSec >= 2.0) {
            const minGapBins = Math.round(1.8 / hopSec);
            const found = [];
            let segStart = firstVoice;
            let gapStart = -1;
            for (let i = firstVoice; i <= lastVoice; i += 1) {
              if (env[i] < 0.11) {
                if (gapStart < 0) gapStart = i;
              } else if (gapStart >= 0) {
                if (i - gapStart >= minGapBins && gapStart > segStart + 4) {
                  found.push({ start: segStart * hopSec, end: gapStart * hopSec });
                  segStart = i;
                }
                gapStart = -1;
              }
            }
            if (lastVoice > segStart + 2) {
              found.push({ start: segStart * hopSec, end: outroSec });
            }
            if (found.length) intervals = found;
          }
        }
      }
    }

    if (!intervals || !intervals.length) {
      const padIn = Math.min(2.5, dur * 0.05);
      const padOut = Math.min(1.5, dur * 0.03);
      intervals = [{ start: padIn, end: Math.max(padIn + 1, dur - padOut) }];
    }

    const weights = lines.map((line) => Math.max(5, line.length));
    const totalW = weights.reduce((a, b) => a + b, 0);
    const totalActive = intervals.reduce((acc, it) => acc + Math.max(0.1, it.end - it.start), 0);

    const mapActive = (activeTime) => {
      let rem = activeTime;
      for (const it of intervals) {
        const len = Math.max(0.1, it.end - it.start);
        if (rem <= len) return it.start + rem;
        rem -= len;
      }
      return intervals[intervals.length - 1].end;
    };

    let accW = 0;
    const cues = [];
    for (let i = 0; i < lines.length; i += 1) {
      const t0 = mapActive((accW / totalW) * totalActive);
      accW += weights[i];
      const t1 = mapActive((accW / totalW) * totalActive);
      const pause = Math.min(0.12, (t1 - t0) * 0.06);
      cues.push({
        start: t0,
        end: Math.max(t0 + 0.25, t1 - pause),
        text: lines[i],
      });
    }
    return sanitizeLyricCues(cues);
  }

  function activeLyricCueAt(cues, timeSec) {
    if (!Array.isArray(cues) || !cues.length) return null;
    const t = Number(timeSec) || 0;
    for (let i = 0; i < cues.length; i += 1) {
      if (t >= cues[i].start && t < cues[i].end) {
        return { index: i, ...cues[i] };
      }
    }
    return null;
  }

  function titleOpacityAt(timeSec, totalSec, settings) {
    const s = normalizeCoverSettings(settings);
    if (s.titleStyle === "none") return 0;
    if (!s.titleText.trim() && !s.subtitleText.trim()) return 0;
    const t = Math.max(0, Number(timeSec) || 0);
    const dur = Math.max(0.5, Number(totalSec) || 10);
    const fadeInEnd = 0.55;
    if (s.titleTiming === "always") {
      if (t < 0.15) return 0;
      if (t < 0.15 + fadeInEnd) return (t - 0.15) / fadeInEnd;
      if (t > dur - 0.8) return clamp((dur - t) / 0.8, 0, 1);
      return 1;
    }
    const endIntro = Math.min(6.2, dur * 0.85);
    if (t < 0.2 || t >= endIntro) return 0;
    if (t < 0.75) return (t - 0.2) / 0.55;
    if (t > endIntro - 0.85) return clamp((endIntro - t) / 0.85, 0, 1);
    return 1;
  }

  // Arma la línea de tiempo unificada de superposiciones (Cartel de Título + Subtítulos de Letra)
  // reutilizando fotogramas idénticos para que exportar en FFmpeg sea instantáneo y sin librerías externas.
  function buildOverlayTimeline(totalSeconds, rawSettings) {
    const s = normalizeCoverSettings(rawSettings);
    const dur = Math.max(0.2, Number(totalSeconds) || 1);
    const hasTitle = s.titleStyle !== "none" && (s.titleText.trim() || s.subtitleText.trim());
    const hasLyrics = s.lyricStyle !== "off" && s.lyricCues.length > 0;
    if (!hasTitle && !hasLyrics) return null;

    const points = [0, dur];
    let titleFrom = -1;
    let titleTo = -1;
    if (hasTitle) {
      titleFrom = 0.2;
      titleTo = s.titleTiming === "always" ? Math.max(0.3, dur - 0.2) : Math.min(6.2, dur * 0.85);
      if (titleFrom < dur) points.push(titleFrom);
      if (titleTo > titleFrom && titleTo < dur) points.push(titleTo);
    }

    if (hasLyrics) {
      for (const cue of s.lyricCues) {
        if (cue.start >= 0 && cue.start < dur) points.push(cue.start);
        if (cue.end > 0 && cue.end < dur) points.push(cue.end);
      }
    }

    points.sort((a, b) => a - b);
    const unique = [points[0]];
    for (let i = 1; i < points.length; i += 1) {
      if (points[i] - unique[unique.length - 1] > 0.02) unique.push(points[i]);
    }
    unique[unique.length - 1] = dur;

    const frameMap = new Map();
    const frames = [];
    const sequence = [];

    for (let i = 0; i + 1 < unique.length; i += 1) {
      const from = unique[i];
      const to = unique[i + 1];
      const segDur = to - from;
      if (segDur < 0.015) continue;
      const mid = (from + to) * 0.5;
      const showTitle = Boolean(hasTitle && mid >= titleFrom && mid < titleTo);
      const cue = hasLyrics ? activeLyricCueAt(s.lyricCues, mid) : null;
      // Si el cartel está centrado al inicio y hay subtítulo al mismo tiempo, evitar pisarse en el centro
      const lyricText = cue && !(showTitle && s.titleStyle === "center") ? cue.text : "";
      const key = `${showTitle ? 1 : 0}|${lyricText}`;
      let frameIndex = frameMap.get(key);
      if (frameIndex === undefined) {
        frameIndex = frames.length;
        frameMap.set(key, frameIndex);
        frames.push({ showTitle, lyricText });
      }
      const prev = sequence[sequence.length - 1];
      if (prev && prev.frameIndex === frameIndex) {
        prev.to = to;
        prev.dur = prev.to - prev.from;
      } else {
        sequence.push({ frameIndex, from, to, dur: segDur });
      }
    }

    return { frames, sequence };
  }

  const api = {
    ASPECT_PRESETS,
    FIT_MODES,
    LOOK_PRESETS,
    AMOR_VIOLENTO_PRESET,
    defaultCoverSettings,
    normalizeCoverSettings,
    sanitizeLyricCues,
    resolveOutputDimensions,
    effectiveGrade,
    cssFilterForSettings,
    ffmpegLookFilter,
    buildSegmentVideoFilter,
    buildMasterPostFilter,
    buildSyncEnvelope,
    computeAutoSyncOffset,
    applySyncOffsetToClip,
    nudgeVideoClip,
    alignCoverLyrics,
    activeLyricCueAt,
    titleOpacityAt,
    buildOverlayTimeline,
  };

  root.CapzuleCover = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
