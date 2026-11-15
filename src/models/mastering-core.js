"use strict";
/* Motor DSP de Masterización de Estudio ($2M Mastering Console — CapzuleMastering).
   Puro (sin DOM), optimizado para usar mínima RAM en equipos de 8 GB:
   - Medición ITU-R BS.1770-4 de Loudness Integrado (LUFS) en una pasada sin copiar buffers.
   - Medición True Peak (dBTP) con sobremuestreo polifásico 4x y correlación de fase total y sub-150 Hz.
   - 3 cadenas dedicadas de masterización:
     1) Apple Music (Apple Digital Masters): -16.0 LUFS · -1.0 dBTP · 48 kHz / 24-bit · M/S Air.
     2) Álbum Vinilo Analógico: -13.0 LUFS · -1.5 dBTP · Filtro elíptico M/S (<150 Hz 100% mono),
        armónicos cálidos de transformador/cinta y control de aguja sobre 16.5 kHz · 48 kHz / 24-bit.
     3) CD (Red Book IEC 60908): -10.0 LUFS · -0.3 dBTP · Resampleo sinc 44.1 kHz / 16-bit + TPDF Dither. */
(function (root) {
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const dbToGain = (db) => (db <= -120 ? 0 : Math.pow(10, db / 20));
  const gainToDb = (g) => (g > 1e-7 ? 20 * Math.log10(g) : -120);
  const r1 = (v) => Math.round(v * 10) / 10;
  const r2 = (v) => Math.round(v * 100) / 100;

  const PROFILES = {
    apple_music: {
      id: "apple_music",
      name: "Apple Music",
      subtitle: "Apple Digital Masters · Streaming Hi-Res",
      badge: "APPLE DIGITAL MASTER",
      targetLufs: -16.0,
      ceilingDb: -1.0,
      sampleRate: 48000,
      bitDepth: 24,
      fileSuffix: "Master Apple Music 24b-48k",
      hpfHz: 24,
      sideHpfHz: 90,
      midLowGainDb: 0.4,
      midPresenceGainDb: 0.5,
      sideAirGainDb: 1.3,
      hfRollOffHz: 0,
      saturation: 0.06,
      compRatio: 1.5,
      compThresholdDb: -19,
      description: "Sonido abierto, cristalino y tridimensional con techo True Peak a −1.0 dBTP y sonoridad −16 LUFS oficial para Sound Check sin penalización.",
      specs: ["−16.0 LUFS integrados", "−1.0 dBTP True Peak", "48 kHz · 24-bit PCM", "Aire M/S +1.3 dB @ 11.5 kHz"],
    },
    vinyl: {
      id: "vinyl",
      name: "Álbum Vinilo Analógico",
      subtitle: "Pre-Master de Torno de Corte · Lado A/B",
      badge: "VINILO ANALÓGICO",
      targetLufs: -13.0,
      ceilingDb: -1.5,
      sampleRate: 48000,
      bitDepth: 24,
      fileSuffix: "Master Vinilo Analogico 24b-48k",
      hpfHz: 32,
      sideHpfHz: 150, // Filtro elíptico: graves < 150 Hz en fase 100% mono para el surco físico
      midLowGainDb: 0.9,
      midPresenceGainDb: 0.2,
      sideAirGainDb: 0.5,
      hfRollOffHz: 16500, // Protección de sibilancia / aceleración de aguja en surcos internos
      saturation: 0.22,
      compRatio: 1.8,
      compThresholdDb: -18,
      description: "Filtro elíptico Mid/Side (bajos < 150 Hz 100% mono para que la aguja jamás salte del surco), armónicos pares de cinta/transformador y control suave de agudos > 16.5 kHz.",
      specs: ["−13.0 LUFS dinámicos", "−1.5 dBTP margen de torno", "Graves < 150 Hz 100% Mono", "Calidez analógica + filtro 16.5 kHz"],
    },
    cd: {
      id: "cd",
      name: "CD (Red Book)",
      subtitle: "Estándar Físico Compact Disc · IEC 60908",
      badge: "CD RED BOOK · 16-BIT",
      targetLufs: -10.0,
      ceilingDb: -0.3,
      sampleRate: 44100,
      bitDepth: 16,
      dither: true,
      fileSuffix: "Master CD RedBook 16b-44.1k",
      hpfHz: 22,
      sideHpfHz: 80,
      midLowGainDb: 0.7,
      midPresenceGainDb: 0.7,
      sideAirGainDb: 0.8,
      hfRollOffHz: 0,
      saturation: 0.11,
      compRatio: 2.2,
      compThresholdDb: -17.5,
      description: "Pegada comercial competitiva y densa a −10 LUFS, conversión sinc de alta precisión a 44.1 kHz y cuantización de 16 bits con dithering triangular TPDF.",
      specs: ["−10.0 LUFS competitivos", "−0.3 dBTP Brickwall", "44.1 kHz · 16-bit Red Book", "Dithering triangular TPDF"],
    },
  };

  // Coeficientes biquad RBJ estándar (Audio EQ Cookbook)
  function makeBiquadCoeffs(type, freq, sr, q = Math.SQRT1_2, gainDb = 0) {
    const f = clamp(freq, 10, sr * 0.475);
    const w0 = (2 * Math.PI * f) / sr;
    const cosw = Math.cos(w0);
    const sinw = Math.sin(w0);
    const alpha = sinw / (2 * Math.max(0.1, q));
    const A = Math.pow(10, gainDb / 40);
    let b0 = 1, b1 = 0, b2 = 0, a0 = 1, a1 = 0, a2 = 0;

    if (type === "highpass") {
      b0 = (1 + cosw) / 2;
      b1 = -(1 + cosw);
      b2 = (1 + cosw) / 2;
      a0 = 1 + alpha;
      a1 = -2 * cosw;
      a2 = 1 - alpha;
    } else if (type === "lowpass") {
      b0 = (1 - cosw) / 2;
      b1 = 1 - cosw;
      b2 = (1 - cosw) / 2;
      a0 = 1 + alpha;
      a1 = -2 * cosw;
      a2 = 1 - alpha;
    } else if (type === "peaking") {
      b0 = 1 + alpha * A;
      b1 = -2 * cosw;
      b2 = 1 - alpha * A;
      a0 = 1 + alpha / A;
      a1 = -2 * cosw;
      a2 = 1 - alpha / A;
    } else if (type === "lowshelf") {
      const sq = 2 * Math.sqrt(A) * alpha;
      b0 = A * ((A + 1) - (A - 1) * cosw + sq);
      b1 = 2 * A * ((A - 1) - (A + 1) * cosw);
      b2 = A * ((A + 1) - (A - 1) * cosw - sq);
      a0 = (A + 1) + (A - 1) * cosw + sq;
      a1 = -2 * ((A - 1) + (A + 1) * cosw);
      a2 = (A + 1) + (A - 1) * cosw - sq;
    } else if (type === "highshelf") {
      const sq = 2 * Math.sqrt(A) * alpha;
      b0 = A * ((A + 1) + (A - 1) * cosw + sq);
      b1 = -2 * A * ((A - 1) + (A + 1) * cosw);
      b2 = A * ((A + 1) + (A - 1) * cosw - sq);
      a0 = (A + 1) - (A - 1) * cosw + sq;
      a1 = 2 * ((A - 1) - (A + 1) * cosw);
      a2 = (A + 1) - (A - 1) * cosw - sq;
    }

    return {
      b0: b0 / a0,
      b1: b1 / a0,
      b2: b2 / a0,
      a1: a1 / a0,
      a2: a2 / a0,
      x1: 0,
      x2: 0,
      y1: 0,
      y2: 0,
    };
  }

  function stepBiquad(st, x) {
    const y = st.b0 * x + st.b1 * st.x1 + st.b2 * st.x2 - st.a1 * st.y1 - st.a2 * st.y2;
    st.x2 = st.x1;
    st.x1 = x;
    st.y2 = st.y1;
    st.y1 = y;
    return y;
  }

  function applyBiquadInPlace(buf, coeffs) {
    let { b0, b1, b2, a1, a2 } = coeffs;
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < buf.length; i += 1) {
      const x = buf[i];
      const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      x2 = x1; x1 = x; y2 = y1; y1 = y;
      buf[i] = y;
    }
  }

  // Ponderación K (ITU-R BS.1770-4): exacto a 48 kHz y adaptable a cualquier frecuencia de muestreo (p.ej. 44.1 kHz)
  function createKWeightStates(sr) {
    if (Math.abs(sr - 48000) < 1) {
      return [
        { b0: 1.53512485958697, b1: -2.69169618940638, b2: 1.19839281085285, a1: -1.69065929318241, a2: 0.73248077421585, x1: 0, x2: 0, y1: 0, y2: 0 },
        { b0: 1.0, b1: -2.0, b2: 1.0, a1: -1.99004745483398, a2: 0.99007225036621, x1: 0, x2: 0, y1: 0, y2: 0 },
      ];
    }
    return [
      makeBiquadCoeffs("highshelf", 1681.97445, sr, 0.707175237, 3.99984385),
      makeBiquadCoeffs("highpass", 38.1354709, sr, 0.500327037, 0),
    ];
  }

  /** Mide LUFS integrados (ITU-R BS.1770-4) en streaming sin duplicar los canales en RAM. */
  function measureLufs(left, right, sampleRate = 48000) {
    const n = Math.min(left?.length || 0, right?.length || 0);
    if (!n) return -120;
    const [s1L, s2L] = createKWeightStates(sampleRate);
    const [s1R, s2R] = createKWeightStates(sampleRate);
    const hop = Math.max(1, Math.floor(sampleRate * 0.1)); // 100 ms por sub-bloque
    const subEnergies = new Float64Array(Math.max(1, Math.ceil(n / hop)));
    let subIdx = 0, inSub = 0, acc = 0;

    for (let i = 0; i < n; i += 1) {
      const kL = stepBiquad(s2L, stepBiquad(s1L, left[i]));
      const kR = stepBiquad(s2R, stepBiquad(s1R, right[i]));
      acc += kL * kL + kR * kR;
      inSub += 1;
      if (inSub === hop) {
        subEnergies[subIdx++] = acc / hop;
        acc = 0;
        inSub = 0;
      }
    }
    if (subIdx === 0 && inSub > 0) {
      subEnergies[subIdx++] = acc / inSub;
    }
    // Bloques de 400 ms solapados cada 100 ms (suma de 4 sub-bloques consecutivos)
    const blocks = [];
    if (subIdx < 4) {
      let s = 0;
      for (let i = 0; i < subIdx; i += 1) s += subEnergies[i];
      blocks.push(s / Math.max(1, subIdx));
    } else {
      for (let i = 0; i + 4 <= subIdx; i += 1) {
        blocks.push((subEnergies[i] + subEnergies[i + 1] + subEnergies[i + 2] + subEnergies[i + 3]) * 0.25);
      }
    }

    const lk = (z) => -0.691 + 10 * Math.log10(z + 1e-20);
    const abs = blocks.filter((z) => lk(z) > -70);
    if (!abs.length) return -120;
    const meanAbs = abs.reduce((s, z) => s + z, 0) / abs.length;
    const relGate = lk(meanAbs) - 10;
    const gated = abs.filter((z) => lk(z) > relGate);
    if (!gated.length) return lk(meanAbs);
    const meanGated = gated.reduce((s, z) => s + z, 0) / gated.length;
    return r2(lk(meanGated));
  }

  // Kernel polifásico 4x de 8 taps con ventana Hann para estimar picos inter-muestra (True Peak ITU-R BS.1770)
  const TP_PHASES = [0.25, 0.5, 0.75].map((frac) => {
    const taps = new Float32Array(8);
    let sum = 0;
    for (let k = 0; k < 8; k += 1) {
      const x = (k - 3) - frac;
      const sinc = Math.abs(x) < 1e-7 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x);
      const win = 0.5 - 0.5 * Math.cos((2 * Math.PI * (k + 0.5 - frac * 0.25)) / 8);
      taps[k] = sinc * win;
      sum += taps[k];
    }
    for (let k = 0; k < 8; k += 1) taps[k] /= sum;
    return taps;
  });

  function frameTruePeak(ring, pos) {
    // ring es Float32Array(8), pos apunta a la muestra más antigua (orden cronológico pos..pos+7 mod 8)
    let maxA = Math.abs(ring[(pos + 3) & 7]);
    for (let p = 0; p < 3; p += 1) {
      const taps = TP_PHASES[p];
      let v = 0;
      for (let k = 0; k < 8; k += 1) v += ring[(pos + k) & 7] * taps[k];
      const av = v < 0 ? -v : v;
      if (av > maxA) maxA = av;
    }
    return maxA;
  }

  /** Mide LUFS, True Peak (dBTP), Sample Peak, factor de cresta, correlación estéreo y correlación grave (<150 Hz). */
  function measureMaster(left, right, sampleRate = 48000) {
    const n = Math.min(left?.length || 0, right?.length || 0);
    if (!n) {
      return { lufs: -120, truePeakDb: -120, samplePeakDb: -120, crestDb: 0, correlation: 1, lowBassCorrelation: 1 };
    }
    const lufs = measureLufs(left, right, sampleRate);
    const ringL = new Float32Array(8);
    const ringR = new Float32Array(8);
    let pos = 0;
    let samplePeak = 0;
    let truePeak = 0;
    let sumLR = 0, sumLL = 0, sumRR = 0;
    let lowLR = 0, lowLL = 0, lowRR = 0;
    const lpL = makeBiquadCoeffs("lowpass", 140, sampleRate, Math.SQRT1_2);
    const lpR = makeBiquadCoeffs("lowpass", 140, sampleRate, Math.SQRT1_2);

    for (let i = 0; i < n; i += 1) {
      const l = left[i];
      const r = right[i];
      const al = l < 0 ? -l : l;
      const ar = r < 0 ? -r : r;
      if (al > samplePeak) samplePeak = al;
      if (ar > samplePeak) samplePeak = ar;

      ringL[pos] = l;
      ringR[pos] = r;
      pos = (pos + 1) & 7;
      if (i >= 7) {
        const tpL = frameTruePeak(ringL, pos);
        const tpR = frameTruePeak(ringR, pos);
        if (tpL > truePeak) truePeak = tpL;
        if (tpR > truePeak) truePeak = tpR;
      } else {
        if (al > truePeak) truePeak = al;
        if (ar > truePeak) truePeak = ar;
      }

      sumLR += l * r;
      sumLL += l * l;
      sumRR += r * r;

      const bl = stepBiquad(lpL, l);
      const br = stepBiquad(lpR, r);
      lowLR += bl * br;
      lowLL += bl * bl;
      lowRR += br * br;
    }

    const denom = Math.sqrt(sumLL * sumRR);
    const correlation = denom > 1e-12 ? clamp(sumLR / denom, -1, 1) : 1;
    const lowDenom = Math.sqrt(lowLL * lowRR);
    const lowBassCorrelation = lowDenom > 1e-12 ? clamp(lowLR / lowDenom, -1, 1) : 1;
    const truePeakDb = r2(gainToDb(Math.max(samplePeak, truePeak)));
    const samplePeakDb = r2(gainToDb(samplePeak));
    const crestDb = lufs > -100 ? r1(Math.max(0, truePeakDb - lufs)) : 0;

    return {
      lufs,
      truePeakDb,
      samplePeakDb,
      crestDb,
      correlation: r2(correlation),
      lowBassCorrelation: r2(lowBassCorrelation),
    };
  }

  // Compresor de bus de masterización estéreo enlazado (ataque lento de 28 ms para respetar pegada, release suave de 140 ms)
  function applyMasteringBusComp(L, R, sr, thresholdDb, ratio) {
    if (ratio <= 1.01) return 0;
    const n = L.length;
    const attCoeff = Math.exp(-1 / (sr * 0.028));
    const relCoeff = Math.exp(-1 / (sr * 0.14));
    const rmsCoeff = Math.exp(-1 / (sr * 0.015));
    const slope = 1 - 1 / ratio;
    const knee = 5.0;
    let envSq = 0;
    let grDb = 0;
    let maxGrDb = 0;

    for (let i = 0; i < n; i += 1) {
      const power = 0.5 * (L[i] * L[i] + R[i] * R[i]);
      envSq = rmsCoeff * envSq + (1 - rmsCoeff) * power;
      const lvlDb = 10 * Math.log10(envSq + 1e-20);
      const over = lvlDb - thresholdDb;
      let targetGr = 0;
      if (over > knee * 0.5) {
        targetGr = over * slope;
      } else if (over > -knee * 0.5) {
        const x = over + knee * 0.5;
        targetGr = ((x * x) / (2 * knee)) * slope;
      }
      if (targetGr > grDb) grDb = attCoeff * grDb + (1 - attCoeff) * targetGr;
      else grDb = relCoeff * grDb + (1 - relCoeff) * targetGr;
      if (grDb > maxGrDb) maxGrDb = grDb;
      if (grDb > 0.005) {
        const g = dbToGain(-grDb);
        L[i] *= g;
        R[i] *= g;
      }
    }
    return r1(maxGrDb);
  }

  // Saturación armónica cálida de transformador/cinta analógica (asimetría sutil para 2º armónico par sin recortar)
  function applyAnalogHarmonics(L, R, amount) {
    if (amount <= 0.001) return;
    const k = 0.35 + amount * 2.1;
    const asym = amount * 0.09;
    const norm = Math.tanh(k);
    let dcL = 0, dcR = 0;
    const dcAlpha = 0.9995;
    for (let i = 0; i < L.length; i += 1) {
      const xl = L[i], xr = R[i];
      const yl = Math.tanh(k * (xl + asym * xl * xl)) / norm;
      const yr = Math.tanh(k * (xr + asym * xr * xr)) / norm;
      // Bloqueador DC continuo por la asimetría par
      dcL = dcAlpha * dcL + (1 - dcAlpha) * yl;
      dcR = dcAlpha * dcR + (1 - dcAlpha) * yr;
      L[i] = xl + (yl - dcL - xl) * clamp(amount * 1.8, 0, 1);
      R[i] = xr + (yr - dcR - xr) * clamp(amount * 1.8, 0, 1);
    }
  }

  // Limitador Brickwall True-Peak con Lookahead de 3.2 ms y detector polifásico 4x
  function applyTruePeakLimiter(L, R, sr, inputGainDb, ceilingDb) {
    const n = L.length;
    if (!n) return { maxGrDb: 0 };
    const inGain = dbToGain(inputGainDb);
    // Margen interno de seguridad de 0.06 dB bajo el techo para absorber interpolación inter-muestra
    const ceilingLin = dbToGain(ceilingDb - 0.06);
    const lookahead = Math.max(8, Math.round(sr * 0.0032));

    // Pre-escalar entrada en el propio buffer
    if (Math.abs(inGain - 1) > 1e-6) {
      for (let i = 0; i < n; i += 1) {
        L[i] *= inGain;
        R[i] *= inGain;
      }
    }

    // 1. Calcular envolvente instantánea True-Peak 4x requerida (reqGain[i] <= 1)
    const reqGain = new Float32Array(n);
    reqGain.fill(1);
    const ringL = new Float32Array(8);
    const ringR = new Float32Array(8);
    let pos = 0;
    for (let i = 0; i < n; i += 1) {
      const l = L[i], r = R[i];
      ringL[pos] = l;
      ringR[pos] = r;
      pos = (pos + 1) & 7;
      let pk = Math.max(Math.abs(l), Math.abs(r));
      if (i >= 7) {
        const tp = Math.max(frameTruePeak(ringL, pos), frameTruePeak(ringR, pos));
        // El kernel de 8 taps centra su pico 3-4 muestras atrás
        const centerIdx = i - 3;
        if (tp > ceilingLin && centerIdx >= 0) {
          const g = ceilingLin / tp;
          if (g < reqGain[centerIdx]) reqGain[centerIdx] = g;
        }
      }
      if (pk > ceilingLin) {
        const g = ceilingLin / pk;
        if (g < reqGain[i]) reqGain[i] = g;
      }
    }

    // 2. Mínimo deslizante hacia adelante (lookahead) con cola monótona O(N) + release suave (90 ms)
    const dequeIdx = new Int32Array(lookahead + 4);
    let head = 0, tail = 0;
    const cap = dequeIdx.length;
    const relCoeff = Math.exp(-1 / (sr * 0.09));
    const attSmooth = Math.exp(-1 / Math.max(2, lookahead * 0.45));
    let envGain = 1.0;
    let smoothGain = 1.0;
    let minGainSeen = 1.0;

    // Precargar ventana inicial [0 .. lookahead-1]
    const initEnd = Math.min(n, lookahead);
    for (let k = 0; k < initEnd; k += 1) {
      const gk = reqGain[k];
      while (head !== tail && reqGain[dequeIdx[(tail - 1 + cap) % cap]] >= gk) {
        tail = (tail - 1 + cap) % cap;
      }
      dequeIdx[tail] = k;
      tail = (tail + 1) % cap;
    }

    for (let i = 0; i < n; i += 1) {
      const enter = i + lookahead;
      if (enter < n) {
        const ge = reqGain[enter];
        while (head !== tail && reqGain[dequeIdx[(tail - 1 + cap) % cap]] >= ge) {
          tail = (tail - 1 + cap) % cap;
        }
        dequeIdx[tail] = enter;
        tail = (tail + 1) % cap;
      }
      while (head !== tail && dequeIdx[head] < i) {
        head = (head + 1) % cap;
      }
      const winMin = head !== tail ? reqGain[dequeIdx[head]] : 1.0;
      if (winMin < envGain) {
        envGain = winMin;
      } else {
        envGain = relCoeff * envGain + (1 - relCoeff) * Math.min(1.0, winMin);
      }
      if (envGain < smoothGain) {
        smoothGain = attSmooth * smoothGain + (1 - attSmooth) * envGain;
      } else {
        smoothGain = relCoeff * smoothGain + (1 - relCoeff) * envGain;
      }
      // Garantía dura contra picos instantáneos de muestra
      const finalG = Math.min(smoothGain, reqGain[i]);
      if (finalG < minGainSeen) minGainSeen = finalG;
      L[i] *= finalG;
      R[i] *= finalG;
    }

    // 3. Verificación final inter-muestra ultra-fina (por si la transición rápida rozó el techo)
    ringL.fill(0);
    ringR.fill(0);
    pos = 0;
    const hardCeil = dbToGain(ceilingDb - 0.02);
    let maxTpAfter = 0;
    for (let i = 0; i < n; i += 1) {
      ringL[pos] = L[i];
      ringR[pos] = R[i];
      pos = (pos + 1) & 7;
      const pk = i >= 7 ? Math.max(frameTruePeak(ringL, pos), frameTruePeak(ringR, pos), Math.abs(L[i]), Math.abs(R[i])) : Math.max(Math.abs(L[i]), Math.abs(R[i]));
      if (pk > maxTpAfter) maxTpAfter = pk;
    }
    if (maxTpAfter > hardCeil && maxTpAfter > 0) {
      const trim = hardCeil / maxTpAfter;
      for (let i = 0; i < n; i += 1) {
        L[i] *= trim;
        R[i] *= trim;
      }
      minGainSeen *= trim;
    }

    return { maxGrDb: r1(Math.max(0, -gainToDb(minGainSeen))) };
  }

  /** Resampleador estéreo sinc con ventana Blackman (ej. 48000 Hz → 44100 Hz para CD Red Book). */
  function resampleStereo(left, right, srcRate, dstRate) {
    if (Math.abs(srcRate - dstRate) < 1) return { left, right, sampleRate: srcRate };
    const srcLen = Math.min(left.length, right.length);
    const dstLen = Math.max(1, Math.round((srcLen * dstRate) / srcRate));
    const outL = new Float32Array(dstLen);
    const outR = new Float32Array(dstLen);

    const ratio = srcRate / dstRate; // > 1 al bajar de 48k a 44.1k
    const cutoff = Math.min(1, dstRate / srcRate) * 0.94; // filtro antialiasing limpio a ~20.7 kHz
    const halfTaps = 16; // 32 taps por muestra con tabla de fases precalculada (256 fases)
    const phases = 256;
    const table = new Float32Array(phases * halfTaps * 2);

    for (let p = 0; p < phases; p += 1) {
      const frac = p / phases;
      let sum = 0;
      const row = p * halfTaps * 2;
      for (let k = -halfTaps + 1; k <= halfTaps; k += 1) {
        const x = k - frac;
        const xc = x * cutoff;
        const sinc = Math.abs(xc) < 1e-7 ? 1 : Math.sin(Math.PI * xc) / (Math.PI * xc);
        const wPos = (x + halfTaps) / (2 * halfTaps);
        const blackman = wPos >= 0 && wPos <= 1
          ? 0.42 - 0.5 * Math.cos(2 * Math.PI * wPos) + 0.08 * Math.cos(4 * Math.PI * wPos)
          : 0;
        const val = sinc * cutoff * blackman;
        table[row + (k + halfTaps - 1)] = val;
        sum += val;
      }
      if (sum > 0) {
        for (let t = 0; t < halfTaps * 2; t += 1) table[row + t] /= sum;
      }
    }

    for (let i = 0; i < dstLen; i += 1) {
      const srcPos = i * ratio;
      const base = Math.floor(srcPos);
      const frac = srcPos - base;
      const pIdx = Math.min(phases - 1, Math.floor(frac * phases));
      const row = pIdx * halfTaps * 2;
      let accL = 0, accR = 0;
      for (let t = 0; t < halfTaps * 2; t += 1) {
        const idx = base + (t - halfTaps + 1);
        if (idx >= 0 && idx < srcLen) {
          const w = table[row + t];
          accL += left[idx] * w;
          accR += right[idx] * w;
        }
      }
      outL[i] = accL;
      outR[i] = accR;
    }

    return { left: outL, right: outR, sampleRate: dstRate };
  }

  /** Codifica WAV estéreo de 24 bits (Apple Music y Vinilo Analógico). */
  function encodeWav24Stereo(left, right, sampleRate) {
    const samples = Math.min(left.length, right.length);
    const channels = 2;
    const out = new Uint8Array(44 + samples * channels * 3);
    const view = new DataView(out.buffer);
    const write = (off, txt) => { for (let i = 0; i < txt.length; i += 1) out[off + i] = txt.charCodeAt(i); };
    write(0, "RIFF");
    view.setUint32(4, 36 + samples * channels * 3, true);
    write(8, "WAVE");
    write(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, channels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * channels * 3, true);
    view.setUint16(32, channels * 3, true);
    view.setUint16(34, 24, true);
    write(36, "data");
    view.setUint32(40, samples * channels * 3, true);

    let off = 44;
    for (let i = 0; i < samples; i += 1) {
      const vl = Math.round(clamp(left[i], -1, 1) * 8388607);
      out[off] = vl & 255; out[off + 1] = (vl >> 8) & 255; out[off + 2] = (vl >> 16) & 255;
      off += 3;
      const vr = Math.round(clamp(right[i], -1, 1) * 8388607);
      out[off] = vr & 255; out[off + 1] = (vr >> 8) & 255; out[off + 2] = (vr >> 16) & 255;
      off += 3;
    }
    return out;
  }

  /** Codifica WAV estéreo de 16 bits con Dithering Triangular TPDF (CD Red Book 44.1 kHz / 16-bit). */
  function encodeWav16Tpdf(left, right, sampleRate) {
    const samples = Math.min(left.length, right.length);
    const channels = 2;
    const out = new Uint8Array(44 + samples * channels * 2);
    const view = new DataView(out.buffer);
    const write = (off, txt) => { for (let i = 0; i < txt.length; i += 1) out[off + i] = txt.charCodeAt(i); };
    write(0, "RIFF");
    view.setUint32(4, 36 + samples * channels * 2, true);
    write(8, "WAVE");
    write(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, channels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * channels * 2, true);
    view.setUint16(32, channels * 2, true);
    view.setUint16(34, 16, true);
    write(36, "data");
    view.setUint32(40, samples * channels * 2, true);

    // Generador Xorshift32 rápido para ruido triangular TPDF de amplitud ±1 LSB (-1..+1 LSB)
    let seed = 0x9e3779b9;
    const rand01 = () => {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      return (seed >>> 0) / 4294967296;
    };

    let off = 44;
    for (let i = 0; i < samples; i += 1) {
      const ditherL = rand01() - rand01();
      const ql = clamp(Math.round(left[i] * 32767 + ditherL), -32768, 32767);
      view.setInt16(off, ql, true);
      off += 2;
      const ditherR = rand01() - rand01();
      const qr = clamp(Math.round(right[i] * 32767 + ditherR), -32768, 32767);
      view.setInt16(off, qr, true);
      off += 2;
    }
    return out;
  }

  /** Ejecuta la cadena completa de masterización para el perfil seleccionado ('apple_music' | 'vinyl' | 'cd'). */
  function processMaster(leftIn, rightIn, inputSampleRate = 48000, profileId = "apple_music", customOpts = {}) {
    const profile = PROFILES[profileId] || PROFILES.apple_music;
    const len = Math.min(leftIn?.length || 0, rightIn?.length || 0);
    if (!len) throw Error("No hay señal estéreo para masterizar");

    const metricsBefore = measureMaster(leftIn, rightIn, inputSampleRate);

    // Copiar una sola vez para no mutar el AudioBuffer de la mezcla original
    let L = new Float32Array(leftIn.subarray(0, len));
    let R = new Float32Array(rightIn.subarray(0, len));
    const sr = inputSampleRate;

    const warmthTrimDb = clamp(Number(customOpts.warmthDb) || 0, -4, 4);
    const airTrimDb = clamp(Number(customOpts.airDb) || 0, -4, 4);
    const stereoWidth = clamp(Number(customOpts.stereoWidth) || 1.0, 0.7, 1.35);

    // 1. Corte subsónico / rumble (24 dB/oct: 2 etapas Butterworth en cascada)
    if (profile.hpfHz > 0) {
      applyBiquadInPlace(L, makeBiquadCoeffs("highpass", profile.hpfHz, sr, 0.541196));
      applyBiquadInPlace(L, makeBiquadCoeffs("highpass", profile.hpfHz, sr, 1.306563));
      applyBiquadInPlace(R, makeBiquadCoeffs("highpass", profile.hpfHz, sr, 0.541196));
      applyBiquadInPlace(R, makeBiquadCoeffs("highpass", profile.hpfHz, sr, 1.306563));
    }

    // 2. Matriz Mid / Side en sitio (L -> Mid, R -> Side temporalmente = cero memoria extra!)
    for (let i = 0; i < len; i += 1) {
      const m = 0.5 * (L[i] + R[i]);
      const s = 0.5 * (L[i] - R[i]);
      L[i] = m;
      R[i] = s;
    }

    // Ecualización de Mid (cuerpo y presencia)
    const midLow = profile.midLowGainDb + warmthTrimDb;
    if (Math.abs(midLow) > 0.05) {
      applyBiquadInPlace(L, makeBiquadCoeffs("lowshelf", 105, sr, 0.707, midLow));
    }
    if (Math.abs(profile.midPresenceGainDb) > 0.05) {
      applyBiquadInPlace(L, makeBiquadCoeffs("peaking", 3200, sr, 0.85, profile.midPresenceGainDb));
    }

    // Filtro Elíptico en Side (en Vinilo corta todo bajo 150 Hz con 24 dB/oct dejando el grave 100% mono en fase)
    if (profile.sideHpfHz > 0) {
      applyBiquadInPlace(R, makeBiquadCoeffs("highpass", profile.sideHpfHz, sr, 0.541196));
      applyBiquadInPlace(R, makeBiquadCoeffs("highpass", profile.sideHpfHz, sr, 1.306563));
      if (profile.id === "vinyl") {
        // Etapa adicional en vinilo para garantizar correlación > 0.99 bajo 150 Hz
        applyBiquadInPlace(R, makeBiquadCoeffs("highpass", profile.sideHpfHz, sr, Math.SQRT1_2));
      }
    }

    // Aire tridimensional en Side + ajuste de apertura estéreo
    const sideAir = profile.sideAirGainDb + airTrimDb;
    if (Math.abs(sideAir) > 0.05) {
      applyBiquadInPlace(R, makeBiquadCoeffs("highshelf", 11500, sr, 0.707, sideAir));
    }
    if (Math.abs(stereoWidth - 1.0) > 0.01) {
      for (let i = 0; i < len; i += 1) R[i] *= stereoWidth;
    }
    // Aire sutil en Mid si el usuario movió el control Air
    if (Math.abs(airTrimDb) > 0.05) {
      applyBiquadInPlace(L, makeBiquadCoeffs("highshelf", 12000, sr, 0.707, airTrimDb * 0.65));
    }

    // Decodificar Mid / Side de vuelta a L / R en sitio
    for (let i = 0; i < len; i += 1) {
      const m = L[i];
      const s = R[i];
      L[i] = m + s;
      R[i] = m - s;
    }

    // 3. Saturación analógica de transformador/cinta y protección de aguja en agudos extremos (Vinilo > 16.5 kHz)
    applyAnalogHarmonics(L, R, profile.saturation);
    if (profile.hfRollOffHz > 0 && profile.hfRollOffHz < sr * 0.48) {
      applyBiquadInPlace(L, makeBiquadCoeffs("lowpass", profile.hfRollOffHz, sr, 0.707));
      applyBiquadInPlace(R, makeBiquadCoeffs("lowpass", profile.hfRollOffHz, sr, 0.707));
    }

    // 4. Compresor Glue de Bus Master
    const preCompLufs = measureLufs(L, R, sr);
    // Ajustar umbral relativo al nivel real de la mezcla para que siempre pegue 1.5–3 dB musicales
    const adaptiveThresh = preCompLufs > -70 ? clamp(preCompLufs + 2.2, -32, -8) : profile.compThresholdDb;
    const compGrDb = applyMasteringBusComp(L, R, sr, adaptiveThresh, profile.compRatio);

    // 5. Ganancia hacia la sonoridad objetivo (LUFS) + Limitador True Peak con Lookahead
    const postCompLufs = measureLufs(L, R, sr);
    let makeupDb = postCompLufs > -70 ? clamp(profile.targetLufs - postCompLufs, -18, 20) : 0;

    let limInfo = applyTruePeakLimiter(L, R, sr, makeupDb, profile.ceilingDb);
    let currentLufs = measureLufs(L, R, sr);

    // Refinamiento fino de sonoridad si la compresión del limitador dejó el master > 0.35 LU por debajo del objetivo
    const lufsDiff = profile.targetLufs - currentLufs;
    if (currentLufs > -70 && Math.abs(lufsDiff) > 0.35 && limInfo.maxGrDb < 9.5) {
      const fineDb = clamp(lufsDiff * 0.92, -4, 4.5);
      const secondLim = applyTruePeakLimiter(L, R, sr, fineDb, profile.ceilingDb);
      limInfo = { maxGrDb: r1(limInfo.maxGrDb + secondLim.maxGrDb) };
      makeupDb = r1(makeupDb + fineDb);
    }

    // 6. Conversión de frecuencia de muestreo si el estándar lo exige (ej. 48 kHz -> 44.1 kHz en CD Red Book)
    let finalRate = sr;
    if (profile.sampleRate && Math.abs(profile.sampleRate - sr) >= 1) {
      const resampled = resampleStereo(L, R, sr, profile.sampleRate);
      L = resampled.left;
      R = resampled.right;
      finalRate = resampled.sampleRate;
      // Garantizar el techo dBTP exacto tras el filtro sinc de resampleo
      applyTruePeakLimiter(L, R, finalRate, 0, profile.ceilingDb);
    }

    const metricsAfter = measureMaster(L, R, finalRate);

    // 7. Codificación final WAV (24-bit PCM o 16-bit PCM con Dither TPDF para CD)
    const wavBytes = customOpts.skipWav
      ? null
      : profile.bitDepth === 16
        ? encodeWav16Tpdf(L, R, finalRate)
        : encodeWav24Stereo(L, R, finalRate);

    return {
      profile,
      left: L,
      right: R,
      sampleRate: finalRate,
      bitDepth: profile.bitDepth,
      dither: Boolean(profile.dither),
      wavBytes,
      gainAppliedDb: r1(makeupDb),
      compGrDb,
      limiterGrDb: limInfo.maxGrDb,
      metricsBefore,
      metricsAfter,
    };
  }

  const api = {
    PROFILES,
    measureLufs,
    measureMaster,
    resampleStereo,
    encodeWav24Stereo,
    encodeWav16Tpdf,
    processMaster,
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.CapzuleMastering = api;
})(typeof self !== "undefined" ? self : globalThis);
