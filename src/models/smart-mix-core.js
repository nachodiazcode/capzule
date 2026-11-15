"use strict";
/* Mezcla Inteligente de Estudio (CapzuleSmartMix) — motor puro sin DOM.
   Analiza las pistas grabadas/importadas, clasifica el papel de cada instrumento
   y el estilo musical de la sesión, y calcula gain staging, HPF, EQ de 7 bandas
   con desenmascaramiento vocal, compresión por canal, panorama estéreo, espacio
   sincronizado al tempo y balance de faders dejando margen limpio para masterizar. */
(function (root) {
  const EQ_FREQS = [60, 150, 400, 1000, 2500, 6000, 14000];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const r1 = (v) => Math.round(v * 10) / 10;
  const r2 = (v) => Math.round(v * 100) / 100;

  const STYLES = {
    cantautor: {
      id: "cantautor",
      label: "Cantautor · Acústico Íntimo",
      badge: "ACÚSTICO ÍNTIMO",
      summary: "Voz cercana al frente con aire sedoso, cuerdas cálidas sin retumbe y sala natural íntima.",
      spaceSize: 0.42,
      delaySubdiv: 0.5, // corchea suave
      delayFeedback: 0.22,
      vocalReverb: 0.20,
      vocalDelay: 0.09,
      instReverb: 0.16,
    },
    balada_pop: {
      id: "balada_pop",
      label: "Pop · Balada Moderna",
      badge: "POP / BALADA",
      summary: "Claridad vocal de estudio moderno, graves profundos controlados y ambiente amplio sincronizado al tempo.",
      spaceSize: 0.60,
      delaySubdiv: 1.0, // negra
      delayFeedback: 0.30,
      vocalReverb: 0.25,
      vocalDelay: 0.14,
      instReverb: 0.19,
    },
    rock_indie: {
      id: "rock_indie",
      label: "Rock · Indie de Estudio",
      badge: "ROCK / INDIE",
      summary: "Batería y bajo firmes al centro, guitarras abiertas en estéreo con hueco en 2.5 kHz para la voz y sala viva.",
      spaceSize: 0.36,
      delaySubdiv: 0.5,
      delayFeedback: 0.22,
      vocalReverb: 0.17,
      vocalDelay: 0.11,
      instReverb: 0.13,
    },
    hard_rock: {
      id: "hard_rock",
      label: "Hard Rock · Alta Energía",
      badge: "HARD ROCK",
      summary: "Pared de guitarras amplia sin aspereza, pegada rítmica agresiva y voz firme al frente con ambiente corto.",
      spaceSize: 0.28,
      delaySubdiv: 0.5,
      delayFeedback: 0.18,
      vocalReverb: 0.14,
      vocalDelay: 0.09,
      instReverb: 0.10,
    },
    funk_groove: {
      id: "funk_groove",
      label: "Funk · Groove Rítmico",
      badge: "FUNK / GROOVE",
      summary: "Transientes definidos, bajo articulado, compresión ágil y sala corta para que cada golpe respire.",
      spaceSize: 0.22,
      delaySubdiv: 0.5,
      delayFeedback: 0.18,
      vocalReverb: 0.13,
      vocalDelay: 0.08,
      instReverb: 0.09,
    },
    acustico_calido: {
      id: "acustico_calido",
      label: "Sesión Cálida · Vintage",
      badge: "VINTAGE CÁLIDO",
      summary: "Balance orgánico de consola clásica, agudos suaves sin dureza y profundidad tridimensional.",
      spaceSize: 0.48,
      delaySubdiv: 0.75, // corchea con puntillo
      delayFeedback: 0.25,
      vocalReverb: 0.21,
      vocalDelay: 0.10,
      instReverb: 0.17,
    },
  };

  const ROLE_LABELS = {
    voz: "Voz principal",
    coros: "Coros / Dobles",
    guitarra_acustica: "Guitarra acústica",
    guitarra_electrica: "Guitarra eléctrica",
    bajo: "Bajo",
    bateria: "Batería / Percusión",
    teclado: "Teclas / Armonía",
    otro: "Instrumento",
  };

  // Buffers estáticos reutilizables para FFT de 4096 puntos (cero basura en RAM por pista).
  const FFT_N = 4096;
  const fftWin = new Float32Array(FFT_N);
  for (let i = 0; i < FFT_N; i += 1) {
    fftWin[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (FFT_N - 1));
  }
  const fftRe = new Float64Array(FFT_N);
  const fftIm = new Float64Array(FFT_N);
  const fftPower = new Float64Array(FFT_N / 2);

  function fftInPlace(re, im) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i += 1) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) {
        const tr = re[i]; re[i] = re[j]; re[j] = tr;
        const ti = im[i]; im[i] = im[j]; im[j] = ti;
      }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const ang = (-2 * Math.PI) / len;
      const wr = Math.cos(ang), wi = Math.sin(ang);
      const half = len >> 1;
      for (let i = 0; i < n; i += len) {
        let cr = 1, ci = 0;
        for (let k = 0; k < half; k += 1) {
          const idx = i + k, jdx = idx + half;
          const ar = re[idx], ai = im[idx];
          const br = re[jdx] * cr - im[jdx] * ci;
          const bi = re[jdx] * ci + im[jdx] * cr;
          re[idx] = ar + br; im[idx] = ai + bi;
          re[jdx] = ar - br; im[jdx] = ai - bi;
          const nextCr = cr * wr - ci * wi;
          ci = cr * wi + ci * wr;
          cr = nextCr;
        }
      }
    }
  }

  /** Analiza una señal mono (Float32Array) con memoria mínima. */
  function analyzeTrackAudio(samples, sampleRate = 48000, meta = {}) {
    const len = samples?.length || 0;
    if (!len || sampleRate <= 0) {
      return { silent: true, rmsDb: -120, peakDb: -120, crestDb: 0, activeSec: 0, bands: Array(7).fill(-90), role: inferRoleFromName(meta?.name), isVocal: isVocalName(meta?.name) };
    }

    // 1. Nivel RMS activo (ventanas de 200 ms > -55 dBFS), pico, cruces por cero y densidad de transientes (ventanas de 25 ms).
    const win200 = Math.max(1, Math.floor(sampleRate * 0.2));
    const win25 = Math.max(1, Math.floor(sampleRate * 0.025));
    let activeSum = 0, activeCount = 0, peak = 0, zc = 0;
    for (let w = 0; w < len; w += win200) {
      const n = Math.min(win200, len - w);
      let ws = 0, wZc = 0;
      for (let i = 0; i < n; i += 1) {
        const x = samples[w + i];
        ws += x * x;
        const ax = x < 0 ? -x : x;
        if (ax > peak) peak = ax;
        if (i > 0 && (x >= 0) !== (samples[w + i - 1] >= 0)) wZc += 1;
      }
      if (ws / n > 3.16e-6) { // ~ -55 dBFS
        activeSum += ws;
        activeCount += n;
        zc += wZc;
      }
    }

    if (!activeCount || peak < 1e-4) {
      const role = inferRoleFromName(meta?.name, meta);
      return { silent: true, rmsDb: -120, peakDb: -120, crestDb: 0, activeSec: 0, bands: Array(7).fill(-90), role, roleLabel: ROLE_LABELS[role], isVocal: role === "voz" || role === "coros" };
    }

    const rmsDb = 10 * Math.log10(activeSum / activeCount);
    const peakDb = 20 * Math.log10(peak);
    const crestDb = Math.max(0, peakDb - rmsDb);
    const activeSec = activeCount / sampleRate;
    const zcr = zc / Math.max(0.05, activeSec);

    // Densidad de ataques (transientes) en ventanas cortas de 25 ms
    let prevDb = -120, onsets = 0, lastOnsetIdx = -10;
    let wIdx = 0;
    for (let w = 0; w + win25 <= len; w += win25, wIdx += 1) {
      let ws = 0;
      for (let i = 0; i < win25; i += 1) { const x = samples[w + i]; ws += x * x; }
      const db = 10 * Math.log10(ws / win25 + 1e-18);
      if (db > rmsDb - 14 && db - prevDb > 4.5 && wIdx - lastOnsetIdx >= 3) {
        onsets += 1;
        lastOnsetIdx = wIdx;
      }
      prevDb = db * 0.65 + prevDb * 0.35;
    }
    const transientDensity = onsets / Math.max(0.25, activeSec);

    // 2. Espectro promedio con FFT_N = 4096 sobre hasta 240 ventanas activas distribuidas a lo largo de la pista.
    fftPower.fill(0);
    const maxFrames = 240;
    const rawHop = FFT_N;
    const totalPossible = Math.max(1, Math.floor((len - FFT_N) / rawHop) + 1);
    const stride = Math.max(1, Math.floor(totalPossible / maxFrames)) * rawHop;
    let frames = 0;
    if (len >= FFT_N) {
      for (let start = 0; start + FFT_N <= len; start += stride) {
        let energy = 0;
        for (let i = 0; i < FFT_N; i += 4) { const x = samples[start + i]; energy += x * x; }
        if ((energy * 4) / FFT_N < 3.16e-6) continue;
        for (let i = 0; i < FFT_N; i += 1) {
          fftRe[i] = samples[start + i] * fftWin[i];
          fftIm[i] = 0;
        }
        fftInPlace(fftRe, fftIm);
        for (let k = 1; k < FFT_N / 2; k += 1) {
          fftPower[k] += fftRe[k] * fftRe[k] + fftIm[k] * fftIm[k];
        }
        frames += 1;
      }
    }

    const binHz = sampleRate / FFT_N;
    const bandDb = (centerHz, octWidth = 0.85) => {
      if (!frames) return -60;
      const lo = Math.max(1, Math.floor((centerHz * Math.pow(2, -octWidth / 2)) / binHz));
      const hi = Math.min(FFT_N / 2 - 1, Math.ceil((centerHz * Math.pow(2, octWidth / 2)) / binHz));
      let sum = 0;
      for (let k = lo; k <= hi; k += 1) sum += fftPower[k];
      return 10 * Math.log10(sum / Math.max(1, hi - lo + 1) / frames + 1e-20);
    };

    const bands = EQ_FREQS.map((f) => r1(bandDb(f)));
    let num = 0, den = 0;
    if (frames) {
      const maxBin = Math.min(FFT_N / 2 - 1, Math.ceil(16000 / binHz));
      for (let k = 1; k <= maxBin; k += 1) {
        const mag = Math.sqrt(fftPower[k] / frames);
        num += k * binHz * mag;
        den += mag;
      }
    }
    const centroidHz = den > 0 ? num / den : 1000;
    const lowEndRatio = (bands[0] * 0.45 + bands[1] * 0.55) - bands[3];
    const mudIndex = (bands[1] * 0.35 + bands[2] * 0.65) - (bands[3] * 0.6 + bands[4] * 0.4);
    const presenceIndex = bands[4] - bands[3];
    const harshIndex = (bands[4] * 0.4 + bands[5] * 0.6) - bands[3];
    const airIndex = bands[6] - bands[3];

    const features = {
      silent: false,
      rmsDb: r1(rmsDb),
      peakDb: r1(peakDb),
      crestDb: r1(crestDb),
      activeSec: r1(activeSec),
      zcr: Math.round(zcr),
      transientDensity: r2(transientDensity),
      centroidHz: Math.round(centroidHz),
      bands,
      lowEndRatio: r1(lowEndRatio),
      mudIndex: r1(mudIndex),
      presenceIndex: r1(presenceIndex),
      harshIndex: r1(harshIndex),
      airIndex: r1(airIndex),
    };
    const role = inferTrackRole(meta, features);
    return {
      ...features,
      role,
      roleLabel: ROLE_LABELS[role] || ROLE_LABELS.otro,
      isVocal: role === "voz" || role === "coros" || isVocalName(meta?.name),
    };
  }

  function isVocalName(name) {
    return /voz|vocal|voice|coro|canto|cantante/i.test(String(name || ""));
  }

  function inferRoleFromName(name, meta = {}) {
    const n = String(name || "").toLowerCase();
    if (/coro|backing|doble|armon[ií]a|segunda\s*voz/.test(n)) return "coros";
    if (/voz|vocal|voice|canto|cantante/.test(n) || meta.rigInstrument === "voice") return "voz";
    if (/bajo|bass/.test(n) || meta.rigInstrument === "bass") return "bajo";
    if (/bater|drum|bombo|caja|kick|snare|perc|caj[oó]n|charles|hat|tom|overhead/.test(n) || meta.rigInstrument === "drums") return "bateria";
    if (/ac[uú]stic|nylon|criolla|espa[nñ]ola|charango|cuatro|tiple|ukelele/.test(n)) return "guitarra_acustica";
    if (/el[eé]ctric|riff|solo|overdrive|crunch|dist|lead\s*gtr/.test(n)) return "guitarra_electrica";
    if (/piano|tecla|keys|synth|sinte|rhodes|wurli|[oó]rgano|pad/.test(n) || meta.rigInstrument === "piano") return "teclado";
    if (/guitar|gtr|cuerda/.test(n)) {
      return (meta.hasAmpRig || meta.driveOn) ? "guitarra_electrica" : "guitarra_acustica";
    }
    return "otro";
  }

  function inferTrackRole(meta = {}, f) {
    const byName = inferRoleFromName(meta.name, meta);
    if (byName !== "otro") {
      // Refinar «Guitarra» genérica según su envolvente y armónicos reales
      if (/guitar|gtr/i.test(String(meta.name || "")) && !/ac[uú]stic|el[eé]ctric|nylon|riff|solo/i.test(String(meta.name || ""))) {
        if (meta.hasAmpRig || meta.driveOn || (f.crestDb < 9.8 && f.presenceIndex > -5)) return "guitarra_electrica";
        return "guitarra_acustica";
      }
      return byName;
    }
    // Clasificación acústica cuando la pista tiene nombre genérico ("Pista 1", "Toma 2", "Audio", "Cover", etc.)
    if (f.lowEndRatio > 8.5 && f.centroidHz < 460) return "bajo";
    if (f.transientDensity >= 3.3 && f.crestDb >= 13.5) return "bateria";
    if (f.crestDb < 9.4 && f.centroidHz > 750 && f.presenceIndex > -5.5) return "guitarra_electrica";
    if (f.transientDensity >= 2.0 && f.crestDb >= 11.2 && f.centroidHz >= 550) return "guitarra_acustica";
    if (f.crestDb >= 9.8 && f.centroidHz >= 450 && f.centroidHz <= 2600 && f.lowEndRatio < 5) {
      return meta.alreadyHasLeadVocal ? "guitarra_acustica" : "voz";
    }
    return f.centroidHz < 900 ? "teclado" : "otro";
  }

  /** Detecta el estilo musical de la sesión completa según los instrumentos medidos, dinámica y BPM. */
  function detectSessionStyle(analyses = [], options = {}) {
    const active = analyses.filter((a) => a && !a.silent);
    const bpm = clamp(Number(options.bpm) || 120, 40, 240);
    const drumsOn = Boolean(options.drumsOn);
    if (!active.length) {
      return { ...STYLES.cantautor, confidence: 0.5, reasons: ["Sesión sin audio medible; perfil base acústico seleccionado."] };
    }

    const counts = { voz: 0, coros: 0, guitarra_acustica: 0, guitarra_electrica: 0, bajo: 0, bateria: 0, teclado: 0, otro: 0 };
    for (const a of active) counts[a.role] = (counts[a.role] || 0) + 1;
    const hasDrums = counts.bateria > 0 || drumsOn;
    const hasBass = counts.bajo > 0;
    const hasElec = counts.guitarra_electrica > 0 || active.some((a) => a.hasHighGain);
    const hasAcous = counts.guitarra_acustica > 0;
    const hasKeys = counts.teclado > 0;
    const avgCrest = active.reduce((s, a) => s + a.crestDb, 0) / active.length;
    const avgTransients = active.reduce((s, a) => s + a.transientDensity, 0) / active.length;
    const avgAir = active.reduce((s, a) => s + (a.airIndex ?? -12), 0) / active.length;
    const highGainElec = active.some((a) => a.hasHighGain || (a.role === "guitarra_electrica" && a.crestDb < 9.2));

    const scores = {
      cantautor: 0,
      balada_pop: 0,
      rock_indie: 0,
      hard_rock: 0,
      funk_groove: 0,
      acustico_calido: 0,
    };

    // Cantautor / Acústico Íntimo (típico 1 a 3 pistas: voz + guitarra acústica o piano, covers acústicos)
    if (!hasDrums && !hasElec && active.length <= 3) scores.cantautor += 5.0;
    if (hasAcous && counts.voz >= 1 && !hasElec) scores.cantautor += 3.2;
    if (avgCrest >= 11.5 && !hasDrums) scores.cantautor += 1.8;

    // Pop / Balada Moderna
    if (bpm <= 104 && counts.voz >= 1) scores.balada_pop += 2.8;
    if (hasKeys && counts.voz >= 1) scores.balada_pop += 2.6;
    if ((hasBass || hasDrums) && !highGainElec && bpm <= 112) scores.balada_pop += 2.2;
    if (counts.coros >= 1) scores.balada_pop += 1.6;

    // Hard Rock / Alta Energía
    if (highGainElec) scores.hard_rock += 4.5;
    if (hasElec && hasDrums && bpm >= 116) scores.hard_rock += 2.8;
    if (counts.guitarra_electrica >= 2) scores.hard_rock += 2.4;
    if (avgCrest < 10.0 && hasElec) scores.hard_rock += 1.8;

    // Rock / Indie de Estudio
    if (hasElec && !highGainElec) scores.rock_indie += 3.5;
    if (hasDrums && hasBass && (hasElec || hasAcous)) scores.rock_indie += 2.8;
    if (bpm >= 105 && bpm <= 145 && (hasElec || hasDrums)) scores.rock_indie += 1.6;

    // Funk / Groove Rítmico
    if (avgTransients >= 2.75 && avgCrest >= 12.2 && bpm >= 90 && bpm <= 130) scores.funk_groove += 4.2;
    if (hasBass && hasDrums && avgTransients >= 2.4 && !highGainElec) scores.funk_groove += 2.2;

    // Acústico / Vintage Cálido
    if (!highGainElec && avgAir < -14 && active.length >= 2) scores.acustico_calido += 2.8;
    if (hasAcous && (hasBass || hasKeys) && !hasElec) scores.acustico_calido += 2.4;

    const sorted = Object.entries(scores).sort((a, b) => b[1] - a[1]);
    const [bestId, bestScore] = sorted[0];
    const secondScore = sorted[1]?.[1] || 0;
    const confidence = clamp(r2(0.62 + Math.min(0.35, (bestScore - secondScore) * 0.08 + bestScore * 0.02)), 0.55, 0.98);
    const chosen = STYLES[bestId] || STYLES.cantautor;

    const reasons = [];
    const roleSummary = Object.entries(counts)
      .filter(([, c]) => c > 0)
      .map(([r, c]) => `${c}× ${ROLE_LABELS[r].toLowerCase()}`)
      .join(", ");
    if (roleSummary) reasons.push(`Instrumentación detectada: ${roleSummary} (${Math.round(bpm)} BPM).`);
    reasons.push(` Factor de cresta medio de ${r1(avgCrest)} dB y densidad rítmica de ${r1(avgTransients)} ataques/s.`);

    return {
      ...chosen,
      confidence,
      bpm,
      counts,
      avgCrest: r1(avgCrest),
      reasons,
    };
  }

  /** Construye el plan completo de mezcla para todas las pistas activas y el bus master/espacio. */
  function buildSmartMixPlan(tracks = [], trackAnalyses = [], options = {}) {
    const bpm = clamp(Number(options.bpm) || 120, 40, 240);
    const byId = new Map();
    for (const item of trackAnalyses) {
      if (item?.trackId) byId.set(item.trackId, item);
    }

    const activeAnalyses = tracks
      .filter((t) => !t.mute && byId.has(t.id) && !byId.get(t.id).silent)
      .map((t) => byId.get(t.id));

    const style = options.style || detectSessionStyle(activeAnalyses, { bpm, drumsOn: options.drumsOn });
    const hasLeadVocal = activeAnalyses.some((a) => a.role === "voz");
    const hasBass = activeAnalyses.some((a) => a.role === "bajo") || Boolean(options.drumsOn);
    const activeCount = activeAnalyses.length;

    // Agrupar pistas por rol para repartir el panorama estéreo con simetría de estudio
    const roleGroups = new Map();
    for (const track of tracks) {
      const a = byId.get(track.id);
      if (!a || a.silent || track.mute) continue;
      const list = roleGroups.get(a.role) || [];
      list.push(track.id);
      roleGroups.set(a.role, list);
    }

    const panTargets = new Map();
    const spreadPair = (ids, width) => {
      if (ids.length === 1) { panTargets.set(ids[0], 0); return; }
      ids.forEach((id, idx) => {
        const side = idx % 2 === 0 ? -1 : 1;
        const tier = Math.floor(idx / 2);
        const mag = clamp(width - tier * 0.16, 0.18, 0.75);
        panTargets.set(id, r2(side * mag));
      });
    };

    // Voces principales, bajo y batería al centro firme
    (roleGroups.get("voz") || []).forEach((id, i) => panTargets.set(id, i === 0 ? 0 : (i % 2 === 1 ? -0.22 : 0.22)));
    (roleGroups.get("bajo") || []).forEach((id) => panTargets.set(id, 0));
    (roleGroups.get("bateria") || []).forEach((id) => panTargets.set(id, 0));
    spreadPair(roleGroups.get("coros") || [], 0.48);
    spreadPair(roleGroups.get("guitarra_electrica") || [], style.id === "hard_rock" ? 0.62 : 0.50);

    const acousIds = roleGroups.get("guitarra_acustica") || [];
    const keyIds = roleGroups.get("teclado") || [];
    const otherIds = roleGroups.get("otro") || [];

    if (acousIds.length === 1 && keyIds.length === 1) {
      // Equilibrio clásico guitarra izquierda / teclas derecha dejando centro libre a la voz
      panTargets.set(acousIds[0], -0.34);
      panTargets.set(keyIds[0], 0.34);
    } else {
      if (acousIds.length === 1) {
        panTargets.set(acousIds[0], hasLeadVocal ? (activeCount <= 2 ? -0.14 : -0.26) : 0);
      } else {
        spreadPair(acousIds, 0.44);
      }
      if (keyIds.length === 1) {
        panTargets.set(keyIds[0], hasLeadVocal ? 0.24 : 0);
      } else {
        spreadPair(keyIds, 0.38);
      }
    }
    if (otherIds.length === 1) {
      panTargets.set(otherIds[0], hasLeadVocal ? 0.22 : 0);
    } else {
      spreadPair(otherIds, 0.36);
    }

    // Balance jerárquico de fader (dB) después de igualar el RMS de entrada a -18 dBFS
    const baseFaderByRole = {
      voz: style.id === "cantautor" || style.id === "balada_pop" ? 0.5 : 0.0,
      bateria: style.id === "hard_rock" || style.id === "funk_groove" ? -0.8 : -1.6,
      bajo: style.id === "funk_groove" ? -1.8 : -2.4,
      guitarra_acustica: style.id === "cantautor" ? -1.8 : (hasBass ? -3.8 : -2.6),
      guitarra_electrica: style.id === "hard_rock" ? -2.4 : -3.4,
      teclado: style.id === "balada_pop" ? -3.2 : -4.2,
      coros: -5.0,
      otro: -4.0,
    };

    const trackPlans = [];

    for (const track of tracks) {
      const a = byId.get(track.id);
      if (!a || a.silent || track.mute) continue;

      const role = a.role;
      const strictVocal = a.isVocal || /voz|vocal|voice|coro|canto|cantante/i.test(String(track.name || ""));
      const notes = [];

      // 1. Gain Staging hacia -18 dBFS RMS activo, protegiendo el techo a -2 dBFS de pico
      let trim = clamp(-18 - a.rmsDb, -18, 18);
      if (a.peakDb + trim > -2.0) {
        trim = clamp(-2.0 - a.peakDb, -24, 18);
      }
      trim = r1(trim);
      notes.push(`Gain staging: ${fmtSigned(trim)} dB (RMS medido ${a.rmsDb.toFixed(1)} dBFS).`);

      // 2. Filtro pasa-altos (HPF) inteligente según rol y presencia de bajo en la mezcla
      let hpf = 60;
      if (role === "voz") hpf = style.id === "cantautor" || style.id === "balada_pop" ? 85 : 95;
      else if (role === "coros") hpf = 118;
      else if (role === "bajo") hpf = 32;
      else if (role === "bateria") hpf = 28;
      else if (role === "guitarra_acustica") hpf = hasBass ? 95 : 70;
      else if (role === "guitarra_electrica") hpf = hasBass ? 102 : 80;
      else if (role === "teclado") hpf = hasBass ? 90 : 55;
      else hpf = hasBass ? 85 : 60;

      // 3. Ecualización de 7 bandas [60, 150, 400, 1000, 2500, 6000, 14000]
      const eq = [0, 0, 0, 0, 0, 0, 0];
      const eqQ = [0.8, 1.15, 1.35, 1.1, 1.2, 1.0, 0.8];

      // Limpieza de barro medida (150 y 400 Hz)
      if (a.mudIndex > 2.2 && role !== "bajo") {
        eq[1] = -r1(clamp((a.mudIndex - 1.5) * 0.45, 1.0, 2.8));
        eq[2] = -r1(clamp((a.mudIndex - 1.0) * 0.55, 1.2, 3.5));
        notes.push(`Limpieza de medios-graves (${eq[2]} dB en 400 Hz) para quitar encajonamiento.`);
      } else if (role !== "bajo") {
        eq[2] = role === "bateria" ? -2.2 : -1.2;
      }

      if (role === "voz" || role === "coros") {
        eq[1] = Math.min(eq[1], -1.2);
        // Presencia inteligibilidad en 2.5 kHz
        if (a.presenceIndex < -4.5) {
          eq[4] = role === "voz" ? 2.2 : 1.2;
          notes.push(`Realce de presencia vocal (+${eq[4]} dB en 2.5 kHz) y aire de estudio.`);
        } else if (a.harshIndex > 2.5) {
          eq[4] = -1.5;
          notes.push("Suavizado de aspereza en medios-agudos (−1.5 dB en 2.5 kHz).");
        } else {
          eq[4] = role === "voz" ? 1.4 : 0.6;
        }
        // Control de sibilancia en 6 kHz y aire sedoso en 14 kHz
        eq[5] = a.harshIndex > 1.8 ? -2.0 : 1.0;
        eq[6] = style.id === "balada_pop" || style.id === "cantautor" ? 2.2 : 1.5;
      } else if (role === "bajo") {
        eq[0] = 2.0; // cuerpo sub/fundamental
        eq[1] = a.mudIndex > 4 ? -1.5 : 1.0;
        eq[2] = -2.2; // despeja barro
        eq[3] = style.id === "funk_groove" || style.id === "hard_rock" ? 2.0 : 1.2; // articulación de cuerda
        eq[5] = -2.0;
        notes.push("Cuerpo firme en 60 Hz y definición de nota en 1 kHz.");
      } else if (role === "bateria") {
        eq[0] = 2.2; // golpe de bombo
        eq[2] = -2.5; // quita cartón
        eq[4] = hasLeadVocal ? -1.0 : 1.0;
        eq[5] = 1.8; // chasquido de caja y platos
        eq[6] = 1.4;
        notes.push("Pegada de bombo (+2.2 dB en 60 Hz) y definición de platos sin opacar la voz.");
      } else if (role === "guitarra_acustica") {
        if (!hasBass) eq[1] = Math.max(eq[1], 0.8); // calidez cuando acompaña sola
        if (hasLeadVocal) {
          eq[4] = -1.8; // hueco para la voz
          notes.push("Espacio tallado en 2.5 kHz (−1.8 dB) para que la voz respire delante.");
        } else {
          eq[4] = 1.2;
        }
        eq[5] = a.harshIndex > 1.5 ? -1.5 : 1.4;
        eq[6] = 1.8; // brillo de cuerdas acústicas
      } else if (role === "guitarra_electrica") {
        eq[0] = -2.0;
        if (hasLeadVocal) {
          eq[4] = -2.0; // bolsillo para la voz principal
          notes.push("Bolsillo vocal en 2.5 kHz (−2.0 dB) y control de fizz arriba.");
        } else {
          eq[4] = 1.5;
        }
        eq[3] = style.id === "hard_rock" ? 1.0 : 0.6;
        eq[5] = a.harshIndex > 0.5 ? -1.8 : 0.8;
        eq[6] = -1.5; // redondea el extremo agudo como gabinete microfoneado
      } else {
        // Teclado u otro instrumento armónico
        if (hasLeadVocal) {
          eq[4] = -1.6;
          notes.push("Desenmascaramiento suave en 2.5 kHz a favor de la voz.");
        }
        eq[5] = 1.0;
        eq[6] = 1.2;
      }

      // 4. Compresión de canal musical y regla estricta de CERO distorsión en voces
      let compOn = true;
      let compThreshold = -20;
      let compRatio = 3.0;
      if (role === "voz" || role === "coros") {
        compThreshold = style.id === "hard_rock" || style.id === "balada_pop" ? -22 : -20;
        compRatio = style.id === "hard_rock" ? 3.8 : 3.0;
        notes.push(`Compresión vocal suave (${compRatio.toFixed(1)}:1, cero saturación).`);
      } else if (role === "bajo") {
        compThreshold = -21;
        compRatio = 4.0;
      } else if (role === "bateria") {
        compOn = a.crestDb > 11.5;
        compThreshold = -17;
        compRatio = 2.5;
      } else if (role === "guitarra_electrica") {
        compOn = a.crestDb > 10.8;
        compThreshold = -19;
        compRatio = 2.4;
      } else {
        compThreshold = -20;
        compRatio = 2.6;
      }

      // 5. Envíos a sala (reverb) y eco (delay) coherentes con el estilo
      let reverbSend = style.instReverb;
      let delaySend = 0;
      if (role === "bajo") {
        reverbSend = 0;
        delaySend = 0;
      } else if (role === "bateria") {
        reverbSend = r2(Math.min(0.11, style.instReverb * 0.65));
        delaySend = 0;
      } else if (role === "voz") {
        reverbSend = style.vocalReverb;
        delaySend = style.vocalDelay;
      } else if (role === "coros") {
        reverbSend = r2(Math.min(0.34, style.vocalReverb * 1.25));
        delaySend = r2(style.vocalDelay * 0.8);
      } else if (role === "guitarra_acustica" || role === "teclado") {
        reverbSend = style.instReverb;
        delaySend = r2(style.vocalDelay * 0.45);
      } else if (role === "guitarra_electrica") {
        reverbSend = r2(style.instReverb * 0.85);
        delaySend = r2(style.vocalDelay * 0.55);
      }

      // 6. Volumen de fader compensando suma cuando hay varios instrumentos del mismo rol
      const groupSize = (roleGroups.get(role) || [track.id]).length;
      const groupAtten = groupSize > 1 && role !== "voz" ? 1.8 * Math.log2(groupSize) : (role === "voz" && panTargets.get(track.id) !== 0 ? 3.5 : 0);
      const volumeDb = r1(clamp((baseFaderByRole[role] ?? -3.5) - groupAtten, -18, 4));
      const pan = panTargets.get(track.id) ?? 0;

      if (Math.abs(pan) >= 0.05) {
        notes.push(`Panorama estéreo: ${pan < 0 ? `${Math.round(-pan * 100)}% Izq` : `${Math.round(pan * 100)}% Der`}.`);
      }

      const fxPatch = {
        trim,
        hpf,
        eq,
        eqFreq: [...EQ_FREQS],
        eqQ,
        eqEnabled: Array(7).fill(true),
        eqOutput: 0,
        eqOn: true,
        compOn,
        compThreshold,
        compRatio,
        reverbSend: r2(reverbSend),
        delaySend: r2(delaySend),
      };
      // Jamás permitir drive/saturación en pistas vocales
      if (strictVocal) {
        fxPatch.driveOn = false;
      }

      trackPlans.push({
        trackId: track.id,
        trackName: track.name,
        role,
        roleLabel: ROLE_LABELS[role] || ROLE_LABELS.otro,
        strictVocal,
        volumeDb,
        pan,
        fx: fxPatch,
        measured: {
          rmsDb: a.rmsDb,
          peakDb: a.peakDb,
          crestDb: a.crestDb,
        },
        notes,
      });
    }

    // Espacio global sincronizado al BPM de la canción
    const rawDelay = (60 / bpm) * style.delaySubdiv;
    const delayTime = r2(clamp(rawDelay, 0.11, 0.68));
    const space = {
      delayTime,
      feedback: style.delayFeedback,
      size: style.spaceSize,
    };

    // Margen en el bus maestro (~ -6 dBFS de techo libre listo para masterizar)
    const masterDb = r1(clamp(-1.4 * Math.max(0, Math.log2(Math.max(1, activeCount)) - 0.8), -4.5, 0));

    return {
      style,
      space,
      masterDb,
      tracks: trackPlans,
    };
  }

  /** Aplica el plan de mezcla directamente sobre un objeto project mutable. */
  function applySmartMixPlan(project, plan) {
    if (!project || !plan) return 0;
    const byId = new Map((plan.tracks || []).map((tp) => [tp.trackId, tp]));
    let updated = 0;
    for (const track of project.tracks || []) {
      const tp = byId.get(track.id);
      if (!tp) continue;
      track.volumeDb = tp.volumeDb;
      track.pan = tp.pan;
      track.fx = { ...(track.fx || {}), ...tp.fx };
      if (tp.strictVocal) {
        track.fx.driveOn = false;
        track.fx.drive = 0;
      }
      updated += 1;
    }
    if (plan.space) {
      project.space = { ...(project.space || {}), ...plan.space };
    }
    if (Number.isFinite(plan.masterDb)) {
      project.masterDb = plan.masterDb;
    }
    return updated;
  }

  function fmtSigned(v) {
    return `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(1)}`;
  }

  const api = {
    EQ_FREQS,
    STYLES,
    ROLE_LABELS,
    analyzeTrackAudio,
    inferRoleFromName,
    detectSessionStyle,
    buildSmartMixPlan,
    applySmartMixPlan,
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.CapzuleSmartMix = api;
})(typeof self !== "undefined" ? self : globalThis);
