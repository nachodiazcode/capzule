/* Capzule Mastering: graba la entrada en PCM (sin compresión) en el hilo de audio.
   Usa bloques preasignados (slabs de 65536 muestras ≈ 1,36 s a 48 kHz) para evitar miles de
   pequeñas reservas de memoria por segundo y mantener fría la RAM al grabar varias pistas. */
const SLAB_SAMPLES = 65536;

class CapzuleRecorder extends AudioWorkletProcessor {
  constructor() {
    super();
    this.on = false;
    this.startAt = 0;
    this.stopAt = Infinity;
    this.first = null;
    this.chunks = [];
    this.slab = null;
    this.slabOffset = 0;
    this.peak = 0;
    this.port.onmessage = (event) => {
      const message = event.data;
      if (!message) return;
      if (message.cmd === "start") {
        this.on = true;
        this.startAt = message.at;
        this.stopAt = Infinity;
        this.first = null;
        this.chunks = [];
        this.slab = new Float32Array(SLAB_SAMPLES);
        this.slabOffset = 0;
      } else if (message.cmd === "stop") {
        this.stopAt = message.at;
      } else if (message.cmd === "reset") {
        this.on = false;
        this.chunks = [];
        this.slab = null;
        this.slabOffset = 0;
      }
    };
  }

  appendSamples(channel, from, to) {
    let cursor = from;
    while (cursor < to) {
      if (!this.slab) {
        this.slab = new Float32Array(SLAB_SAMPLES);
        this.slabOffset = 0;
      }
      const space = SLAB_SAMPLES - this.slabOffset;
      const take = Math.min(space, to - cursor);
      this.slab.set(channel.subarray(cursor, cursor + take), this.slabOffset);
      this.slabOffset += take;
      cursor += take;
      if (this.slabOffset >= SLAB_SAMPLES) {
        this.chunks.push(this.slab);
        this.slab = null;
        this.slabOffset = 0;
      }
    }
  }

  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (!this.on || !channel) return true;

    const blockStart = currentTime;
    const blockEnd = blockStart + channel.length / sampleRate;
    let from = 0;
    let to = channel.length;
    if (blockStart < this.startAt) from = Math.min(channel.length, Math.ceil((this.startAt - blockStart) * sampleRate));
    if (blockEnd > this.stopAt) to = Math.max(0, Math.floor((this.stopAt - blockStart) * sampleRate));

    if (to > from) {
      if (this.first === null) this.first = blockStart + from / sampleRate;
      this.appendSamples(channel, from, to);
    }

    if (blockEnd >= this.stopAt) {
      this.on = false;
      if (this.slab && this.slabOffset > 0) {
        this.chunks.push(this.slab.slice(0, this.slabOffset));
      }
      this.slab = null;
      this.slabOffset = 0;
      const chunks = this.chunks;
      this.chunks = [];
      this.port.postMessage({ cmd: "done", first: this.first, chunks }, chunks.map((chunk) => chunk.buffer));
    }
    return true;
  }
}

registerProcessor("capzule-recorder", CapzuleRecorder);
