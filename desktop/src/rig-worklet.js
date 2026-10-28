/* Rig: puerta de ruido. Sigue la envolvente de la señal; abre sobre el umbral y, al cerrar,
   baja hasta "depth" con el release elegido. Histéresis de 6 dB para que no tartamudee. */
class CapzuleGate extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: "threshold", defaultValue: -60, minValue: -120, maxValue: 0, automationRate: "k-rate" },
      { name: "release", defaultValue: 0.15, minValue: 0.005, maxValue: 2, automationRate: "k-rate" },
      { name: "depth", defaultValue: -40, minValue: -120, maxValue: 0, automationRate: "k-rate" },
    ];
  }

  constructor() {
    super();
    this.env = 0;
    this.gain = 1;
    this.open = true;
  }

  process(inputs, outputs, params) {
    const input = inputs[0], output = outputs[0];
    if (!input.length) return true;
    const open = 10 ** (params.threshold[0] / 20), close = open * 0.5, floor = 10 ** (params.depth[0] / 20);
    const attack = Math.exp(-1 / (0.0008 * sampleRate)), release = Math.exp(-1 / (params.release[0] * sampleRate)), follow = Math.exp(-1 / (0.015 * sampleRate));
    for (let i = 0; i < input[0].length; i += 1) {
      let x = 0;
      for (const channel of input) x = Math.max(x, Math.abs(channel[i]));
      this.env = x > this.env ? x : this.env * follow + x * (1 - follow);
      if (this.env >= open) this.open = true; else if (this.env < close) this.open = false;
      const target = this.open ? 1 : floor, coef = target > this.gain ? attack : release;
      this.gain = target + (this.gain - target) * coef;
      for (let c = 0; c < output.length; c += 1) output[c][i] = (input[c] || input[0])[i] * this.gain;
    }
    return true;
  }
}

registerProcessor("capzule-gate", CapzuleGate);

/* Compresor FET por realimentación, a 2x de muestreo.
   Cadena por muestra (a 2x): transformador de entrada (satura más los graves, armónicos pares e impares) → elemento FET
   (ganancia variable + asimetría que da armónicos pares) → transformador de salida (impares suaves).
   El detector lee la SALIDA (realimentación): con k = ratio − 1 la reducción en régimen es (1 − 1/ratio)·exceso.
   Ataque y release dependen del programa: los golpes fuertes atacan más rápido y la compresión larga suelta más lento.
   Sobremuestreo 2x con FIR de fase lineal (Blackman, 47 coeficientes) para que la saturación no genere aliasing;
   la señal seca se retrasa la misma latencia (23 muestras a 1x) para mezclar en paralelo sin peine. */
const FET_TAPS = (() => {
  const n = 47, fc = 0.22, taps = new Float32Array(n), mid = (n - 1) / 2;
  let sum = 0;
  for (let i = 0; i < n; i += 1) {
    const x = i - mid, sinc = x === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * x) / (Math.PI * x);
    const w = 0.42 - 0.5 * Math.cos(2 * Math.PI * i / (n - 1)) + 0.08 * Math.cos(4 * Math.PI * i / (n - 1));
    taps[i] = sinc * w; sum += taps[i];
  }
  for (let i = 0; i < n; i += 1) taps[i] /= sum;
  return taps;
})();
const FET_LATENCY = (FET_TAPS.length - 1) / 2;   // a 1x: dos filtros de (n−1)/2 muestras a 2x

class CapzuleFet extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    const p = (name, defaultValue, minValue, maxValue) => ({ name, defaultValue, minValue, maxValue, automationRate: "k-rate" });
    return [p("input", 0, 0, 48), p("output", 0, -36, 24), p("attack", 0.0003, 0.00001, 0.01), p("release", 0.3, 0.02, 2), p("ratio", 4, 1, 40), p("all", 0, 0, 1), p("mix", 1, 0, 1)];
  }

  constructor() {
    super();
    const n = FET_TAPS.length;
    this.ch = [0, 1].map(() => ({ up: new Float32Array(n), upAt: 0, down: new Float32Array(n), downAt: 0, low: 0, dcIn: 0, dcOut: 0, dry: new Float32Array(FET_LATENCY), dryAt: 0 }));
    this.gr = 0;          // reducción actual en dB
    this.hold = 0;        // memoria lenta de cuánto viene comprimiendo (release dependiente del programa)
    this.meter = { gr: 0, input: 0, output: 0, count: 0 };
  }

  // Interpola a 2x: devuelve las dos fases (polifase del FIR con ganancia 2).
  upsample(state, x, phase) {
    const taps = FET_TAPS, n = taps.length, h = state.up;
    if (phase === 0) { state.upAt = (state.upAt + 1) % n; h[state.upAt] = x; }
    let acc = 0;
    for (let k = phase, j = state.upAt; k < n; k += 2, j = (j - 1 + n) % n) acc += taps[k] * h[j];
    return acc * 2;
  }

  downsample(state, y, emit) {
    const taps = FET_TAPS, n = taps.length, h = state.down;
    state.downAt = (state.downAt + 1) % n; h[state.downAt] = y;
    if (!emit) return 0;
    let acc = 0;
    for (let k = 0, j = state.downAt; k < n; k += 1, j = (j - 1 + n) % n) acc += taps[k] * h[j];
    return acc;
  }

  process(inputs, outputs, params) {
    const input = inputs[0], output = outputs[0];
    if (!input.length) return true;
    const rate = sampleRate * 2, all = params.all[0] > 0.5;
    const inGain = 10 ** (params.input[0] / 20), outGain = 10 ** ((params.output[0] - (all ? 3 : 0)) / 20), mix = params.mix[0];
    const ratio = all ? 20 : params.ratio[0], k = ratio - 1, threshold = all ? -28 : -24;
    // Coeficientes a 2x. El ataque se limita a < 2/ratio por paso para que el lazo de realimentación sea estable.
    const attackBase = 1 - Math.exp(-1 / (params.attack[0] * (all ? 0.6 : 1) * rate)), maxStep = 1.6 / ratio;
    const releaseTime = params.release[0] * (all ? 1.4 : 1), holdCoef = 1 - Math.exp(-1 / (0.35 * rate));
    const lowCoef = 1 - Math.exp(-2 * Math.PI * 140 / rate), dcCoef = Math.exp(-2 * Math.PI * 8 / sampleRate);
    const even = all ? 0.32 : 0.12, frames = input[0].length, channels = Math.min(2, output.length);
    const m = this.meter;
    for (let i = 0; i < frames; i += 1) {
      for (let phase = 0; phase < 2; phase += 1) {
        let level = 0;
        const ys = [0, 0];
        for (let c = 0; c < channels; c += 1) {
          const st = this.ch[c], raw = (input[c] || input[0])[i];
          if (phase === 0) { const a = Math.abs(raw); if (a > m.input) m.input = a; }
          let s = this.upsample(st, raw * inGain, phase);
          // Transformador de entrada: los graves (bajo 140 Hz) se saturan más, con algo de asimetría (pares).
          st.low += lowCoef * (s - st.low);
          const lowDrive = st.low * 1.6;
          s += (Math.tanh(lowDrive + 0.2 * lowDrive * lowDrive) / 1.6 - st.low) * 0.55;
          // Elemento FET: ganancia variable y asimetría (armónicos pares que crecen con el nivel).
          let v = s * 10 ** (-this.gr / 20);
          v = Math.tanh(v + even * v * v);
          // Transformador de salida: impares suaves.
          v = Math.tanh(v * 0.9) / 0.9;
          ys[c] = v;
          const a = Math.abs(v); if (a > level) level = a;
        }
        // Detector de realimentación sobre la salida.
        const outDb = 20 * Math.log10(level + 1e-9), target = Math.max(0, k * (outDb - threshold)) * (all ? 1.15 : 1);
        if (target > this.gr) {
          const urgency = 1 + Math.min(4, (target - this.gr) / 8);
          this.gr += Math.min(maxStep, attackBase * urgency) * (target - this.gr);
        } else {
          const release = releaseTime * (1 + this.hold / 8);
          this.gr += (1 - Math.exp(-1 / (release * rate))) * (target - this.gr);
        }
        this.hold += holdCoef * (this.gr - this.hold);
        for (let c = 0; c < channels; c += 1) {
          const st = this.ch[c], y = this.downsample(st, ys[c], phase === 1);
          if (phase !== 1) continue;
          // Quita la continua que deja la asimetría, aplica salida y mezcla con la seca alineada.
          const wet = y - st.dcIn + dcCoef * st.dcOut; st.dcIn = y; st.dcOut = wet;
          const dry = st.dry[st.dryAt]; st.dry[st.dryAt] = (input[c] || input[0])[i]; st.dryAt = (st.dryAt + 1) % st.dry.length;
          const out = wet * outGain * mix + dry * (1 - mix);
          output[c][i] = out;
          const a = Math.abs(out); if (a > m.output) m.output = a;
        }
      }
      if (this.gr > m.gr) m.gr = this.gr;
    }
    for (let c = channels; c < output.length; c += 1) output[c].set(output[0]);
    m.count += frames;
    if (m.count >= 1536) { this.port.postMessage({ gr: m.gr, input: m.input, output: m.output }); m.gr = 0; m.input = 0; m.output = 0; m.count = 0; }
    return true;
  }
}

registerProcessor("capzule-fet", CapzuleFet);

/* Nivelador óptico (estilo de los niveladores de válvulas con célula T4).
   1. Detector: lee la salida (realimentación) con un énfasis opcional de agudos, para que las «s» y los brillos compriman más.
   2. Célula óptica: la lámpara sigue la señal (ataque ~10 ms) y la fotorresistencia tiene dos memorias:
      una rápida (suelta en ~60 ms) y una lenta que suelta en 1–5 s según cuánto tiempo viene comprimiendo.
   3. Ganancia: codo muy ancho; Comp ≈ 3:1, Limit ≈ 10:1 (k = ratio − 1 por la realimentación).
   4. Salida: etapa de válvula suave (sobre todo 2.º armónico) y ganancia de salida. */
class CapzuleOpto extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    const p = (name, defaultValue, minValue, maxValue) => ({ name, defaultValue, minValue, maxValue, automationRate: "k-rate" });
    return [p("peak", 18, 0, 50), p("gain", 0, -30, 30), p("limit", 0, 0, 1), p("emphasis", 0, 0, 1)];
  }

  constructor() {
    super();
    this.fast = 0; this.slow = 0; this.hold = 0; this.gr = 0;
    this.scLow = 0; this.prev = [0, 0];
    this.dc = [0, 1].map(() => ({ x: 0, y: 0 }));
    this.meter = { gr: 0, output: 0, count: 0 };
  }

  process(inputs, outputs, params) {
    const input = inputs[0], output = outputs[0];
    if (!input.length) return true;
    const sr = sampleRate, coef = t => 1 - Math.exp(-1 / (t * sr));
    const scGain = 10 ** (params.peak[0] / 20), makeup = 10 ** (params.gain[0] / 20), k = params.limit[0] > 0.5 ? 9 : 2, emphasis = params.emphasis[0];
    const attack = coef(0.01), fastRelease = coef(0.06), slowAttack = coef(0.6), holdCoef = coef(2), emphasisCoef = 1 - Math.exp(-2 * Math.PI * 1500 / sr), dcCoef = Math.exp(-2 * Math.PI * 8 / sr);
    const channels = Math.min(2, output.length), m = this.meter, frames = input[0].length;
    for (let i = 0; i < frames; i += 1) {
      // Detector sobre la salida anterior (realimentación), con énfasis de agudos.
      const sc = channels > 1 ? (this.prev[0] + this.prev[1]) / 2 : this.prev[0];
      this.scLow += emphasisCoef * (sc - this.scLow);
      const light = Math.abs(sc + emphasis * 2.5 * (sc - this.scLow)) * scGain;
      this.fast += (light > this.fast ? attack : fastRelease) * (light - this.fast);
      const slowRelease = coef(1.2 * (1 + this.hold * 1.6));
      this.slow += (light > this.slow ? slowAttack : slowRelease) * (light - this.slow);
      const cell = 0.65 * this.fast + 0.35 * this.slow, over = 20 * Math.log10(cell + 1e-9);
      // Codo de 12 dB alrededor de 0 dB de luz.
      const soft = over < -6 ? 0 : over < 6 ? (over + 6) * (over + 6) / 24 : over;
      this.gr = Math.min(40, k * soft);
      this.hold += holdCoef * (Math.min(1, this.gr / 10) * 2 - this.hold);
      const g = 10 ** (-this.gr / 20);
      for (let c = 0; c < channels; c += 1) {
        const x = (input[c] || input[0])[i] * g;
        // Válvula: segundo armónico suave y un poco de tercero; acotado para señales grandes.
        const v = Math.max(-1.5, Math.min(1.5, x));
        const tube = v + 0.12 * v * v - 0.05 * v * v * v;
        this.prev[c] = tube;
        const d = this.dc[c], y = tube - d.x + dcCoef * d.y; d.x = tube; d.y = y;
        const out = y * makeup;
        output[c][i] = out;
        const a = Math.abs(out); if (a > m.output) m.output = a;
      }
      if (this.gr > m.gr) m.gr = this.gr;
    }
    for (let c = channels; c < output.length; c += 1) output[c].set(output[0]);
    m.count += frames;
    if (m.count >= 1536) { this.port.postMessage({ gr: m.gr, output: m.output }); m.gr = 0; m.output = 0; m.count = 0; }
    return true;
  }
}

registerProcessor("capzule-opto", CapzuleOpto);
