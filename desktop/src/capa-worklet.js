/* CAPA: envía la entrada mono en bloques de 2048 muestras con su posición absoluta (currentFrame).
   El hilo principal guarda los últimos segundos en un buffer circular: así una capa puede empezar antes del pisotón. */
class CapaTap extends AudioWorkletProcessor {
  constructor() {
    super();
    this.size = 2048;
    this.buf = new Float32Array(this.size);
    this.fill = 0;
    this.frame = 0;
  }

  flush() {
    if (!this.fill) return;
    const data = this.fill === this.size ? this.buf : this.buf.slice(0, this.fill);
    this.port.postMessage({ frame: this.frame, data }, [data.buffer]);
    this.buf = new Float32Array(this.size);
    this.fill = 0;
  }

  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (!channel) { this.flush(); return true; }
    if (this.fill && currentFrame !== this.frame + this.fill) this.flush();
    if (!this.fill) this.frame = currentFrame;
    this.buf.set(channel, this.fill);
    this.fill += channel.length;
    if (this.fill + 128 > this.size) this.flush();
    return true;
  }
}

registerProcessor("capa-tap", CapaTap);
