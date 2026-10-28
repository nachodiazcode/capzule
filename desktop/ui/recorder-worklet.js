/* Capzule Web: graba la entrada en PCM (sin compresión) en el hilo de audio.
   Empieza y termina en tiempos exactos del AudioContext ("at"), así la toma
   sabe a qué instante pertenece cada muestra. */
class CapzuleRecorder extends AudioWorkletProcessor {
  constructor() {
    super();
    this.on = false;
    this.startAt = 0;
    this.stopAt = Infinity;
    this.first = null;
    this.chunks = [];
    this.peak = 0;
    this.port.onmessage = (event) => {
      const message = event.data;
      if (message.cmd === "start") {
        this.on = true;
        this.startAt = message.at;
        this.stopAt = Infinity;
        this.first = null;
        this.chunks = [];
      } else if (message.cmd === "stop") {
        this.stopAt = message.at;
      }
    };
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
      this.chunks.push(channel.slice(from, to));
    }

    if (blockEnd >= this.stopAt) {
      this.on = false;
      const chunks = this.chunks;
      this.chunks = [];
      this.port.postMessage({ cmd: "done", first: this.first, chunks }, chunks.map((chunk) => chunk.buffer));
    }
    return true;
  }
}

registerProcessor("capzule-recorder", CapzuleRecorder);
