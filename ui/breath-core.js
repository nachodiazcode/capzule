"use strict";
// Respiros: soplidos más bajos que el canto, con un silencio al lado.
// Una «s» entre vocales no cuenta: tiene voz pegada por los dos lados.
(function (root) {
  function findBreaths(samples, sampleRate) {
    if (!samples || samples.length < 8 || !(sampleRate >= 1000)) return [];
    const dec = Math.max(1, Math.round(sampleRate / 8000));
    const rate = sampleRate / dec;
    const n = Math.floor(samples.length / dec);
    if (n < rate * 0.08) return [];
    const x = new Float32Array(n);
    for (let i = 0; i < n; i++) x[i] = samples[i * dec];
    const win = Math.max(8, Math.round(rate * 0.02));
    const hop = Math.max(1, Math.round(rate * 0.01));
    const frames = Math.floor((n - win) / hop);
    if (frames < 4) return [];
    const rms = new Float32Array(frames);
    const kind = new Uint8Array(frames);
    const lag0 = Math.max(1, Math.round(rate / 400));
    const lag1 = Math.min(win - 2, Math.round(rate / 80));
    for (let f = 0; f < frames; f++) {
      const at = f * hop;
      let sum = 0;
      let zc = 0;
      let prev = x[at];
      for (let i = 1; i < win; i++) {
        const s = x[at + i];
        sum += s * s;
        if ((s >= 0) !== (prev >= 0)) zc++;
        prev = s;
      }
      rms[f] = Math.sqrt(sum / win);
      const zcr = zc / (win / rate);
      if (zcr >= 2200) kind[f] = 2;
      else if (zcr <= 900) kind[f] = 1;
      else {
        let best = 0;
        for (let lag = lag0; lag <= lag1; lag += 2) {
          let c = 0;
          for (let i = 0; i < win - lag; i += 2) c += x[at + i] * x[at + i + lag];
          if (c > best) best = c;
        }
        kind[f] = best / (sum || 1e-12) > 0.25 ? 1 : zcr > 1500 ? 2 : 0;
      }
    }
    const sorted = Float32Array.from(rms).sort();
    const floor = sorted[Math.floor(frames * 0.2)] || 0;
    const gate = Math.max(floor * 2.5, 10 ** (-48 / 20));
    const voiced = [];
    for (let f = 0; f < frames; f++) if (kind[f] === 1 && rms[f] > gate) voiced.push(rms[f]);
    voiced.sort((a, b) => a - b);
    const sung = voiced.length ? voiced[Math.floor(voiced.length * 0.4)] : 0;
    const quiet = sung ? sung * 10 ** (-6 / 20) : Infinity;
    const breath = new Uint8Array(frames);
    for (let f = 0; f < frames; f++) if (kind[f] === 2 && rms[f] > gate && rms[f] <= quiet) breath[f] = 1;
    const runs = [];
    let start = -1;
    let last = -99;
    for (let f = 0; f <= frames; f++) {
      if (f < frames && breath[f]) {
        if (start < 0) start = f;
        last = f;
      } else if (start >= 0 && (f === frames || f - last > 3)) {
        runs.push([start, last]);
        start = -1;
      }
    }
    const side = Math.max(1, Math.round(0.04 / (hop / rate)));
    const out = [];
    for (const [a, b] of runs) {
      const from = a * hop / rate;
      const to = Math.min(n / rate, (b * hop + win) / rate);
      const dur = to - from;
      if (dur < 0.07 || dur > 0.7) continue;
      let peak = 0;
      let before = 0;
      let after = 0;
      for (let f = a; f <= b; f++) if (rms[f] > peak) peak = rms[f];
      for (let k = 1; k <= side; k++) {
        if (a - k >= 0 && rms[a - k] > before) before = rms[a - k];
        if (b + k < frames && rms[b + k] > after) after = rms[b + k];
      }
      if (before > peak * 0.4 && after > peak * 0.4) continue;
      out.push({ from, to });
    }
    return out;
  }
  const api = { findBreaths };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.CapzuleBreath = api;
})(typeof self !== "undefined" ? self : globalThis);
