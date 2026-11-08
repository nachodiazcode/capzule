const SUPERSONIC_PARAMETERS = [
  ["channel", 0, 1], ["fat", 0, 1],
  ["vintageVolume", 5, 10], ["vintageTreble", 5, 10], ["vintageBass", 5, 10],
  ["gain", 6, 10], ["gain2", 4, 10], ["treble", 5, 10], ["bass", 5, 10],
  ["middle", 5, 10], ["master", 5, 10],
];

class CapzuleSupersonic extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return SUPERSONIC_PARAMETERS.map(([name, defaultValue, maxValue]) => ({
      name, defaultValue, minValue: 0, maxValue, automationRate: "k-rate",
    }));
  }

  constructor(options) {
    super();
    const module = options.processorOptions.module;
    const dsp = new WebAssembly.Instance(module).exports;
    if (!dsp.capzule_init(sampleRate)) throw Error("No se pudo iniciar el modelo Super-Sonic");
    const length = dsp.capzule_max_frames(), buffer = dsp.memory.buffer;
    this.dsp = dsp;
    this.length = length;
    this.controls = new Float32Array(buffer, dsp.capzule_controls(), SUPERSONIC_PARAMETERS.length);
    this.input = [0, 1].map(channel => new Float32Array(buffer, dsp.capzule_input(channel), length));
    this.output = [0, 1].map(channel => new Float32Array(buffer, dsp.capzule_output(channel), length));
  }

  fail(message) {
    this.port.postMessage({ type: "error", message });
    return false;
  }

  process(inputs, outputs, parameters) {
    const input = inputs[0], output = outputs[0];
    if (!output.length) return true;
    const frames = output[0].length;
    if (frames > this.length) return this.fail("El bloque de audio supera el tamaño admitido");
    for (let i = 0; i < SUPERSONIC_PARAMETERS.length; i++)
      this.controls[i] = parameters[SUPERSONIC_PARAMETERS[i][0]][0];
    if (!this.dsp.capzule_configure()) return this.fail("Los controles del Super-Sonic no son válidos");

    const channels = input.length === 1 ? 1 : 2;
    for (let channel = 0; channel < channels; channel++) {
      if (input.length) this.input[channel].set(input[channel]);
      else this.input[channel].fill(0, 0, frames);
    }
    if (!this.dsp.capzule_process(frames, channels))
      return this.fail("El modelo Super-Sonic no pudo procesar el audio");
    for (let channel = 0; channel < output.length; channel++)
      for (let frame = 0; frame < frames; frame++)
        output[channel][frame] = this.output[channel][frame];
    return true;
  }
}

registerProcessor("capzule-supersonic", CapzuleSupersonic);
