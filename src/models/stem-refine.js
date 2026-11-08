'use strict';
// Después de HTDemucs, reparte la mezcla original con la pista que el modelo ya eligió.
// La fase sale de la grabación, así que la voz y los instrumentos suenan menos a reconstrucción.
// La batería se mezcla poco: sus golpes ya salían bien y un espectro largo los redondea.

const fsp = require('node:fs/promises');
const path = require('node:path');
const { isMainThread, parentPort, workerData } = require('node:worker_threads');

const FFT = 4096;
const HOP = 1024;
const MASK_POWER = 1.5;
const BLEND = { vocals: 0.8, guitar: 0.75, piano: 0.85, bass: 0.5, drums: 0.3, other: 0.7 };

function fft(re, im, inverse) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i += 1) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const reT = re[i]; re[i] = re[j]; re[j] = reT;
      const imT = im[i]; im[i] = im[j]; im[j] = imT;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (inverse ? 2 : -2) * Math.PI / len;
    const wlenRe = Math.cos(ang);
    const wlenIm = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let wRe = 1;
      let wIm = 0;
      const half = len >> 1;
      for (let j = 0; j < half; j += 1) {
        const uRe = re[i + j];
        const uIm = im[i + j];
        const vRe = re[i + j + half] * wRe - im[i + j + half] * wIm;
        const vIm = re[i + j + half] * wIm + im[i + j + half] * wRe;
        re[i + j] = uRe + vRe;
        im[i + j] = uIm + vIm;
        re[i + j + half] = uRe - vRe;
        im[i + j + half] = uIm - vIm;
        const nextRe = wRe * wlenRe - wIm * wlenIm;
        wIm = wRe * wlenIm + wIm * wlenRe;
        wRe = nextRe;
      }
    }
  }
  if (inverse) {
    for (let i = 0; i < n; i += 1) { re[i] /= n; im[i] /= n; }
  }
}

function refineStems(mix, stems, options = {}) {
  const fftSize = options.fftSize || FFT;
  const hop = options.hop || HOP;
  const power = options.power == null ? MASK_POWER : options.power;
  const channels = mix.length;
  const count = stems.length;
  const length = mix[0].length;
  for (const stem of stems) {
    if (stem.length !== channels || stem[0].length !== length) throw Error('Las pistas no miden lo mismo que la mezcla');
  }
  const window = new Float32Array(fftSize);
  for (let n = 0; n < fftSize; n += 1) window[n] = Math.sin(Math.PI * (n + 0.5) / fftSize);
  const weight = new Float32Array(length);
  const out = stems.map(() => Array.from({ length: channels }, () => new Float32Array(length)));
  const mixRe = Array.from({ length: channels }, () => new Float32Array(fftSize));
  const mixIm = Array.from({ length: channels }, () => new Float32Array(fftSize));
  const stemRe = stems.map(() => Array.from({ length: channels }, () => new Float32Array(fftSize)));
  const stemIm = stems.map(() => Array.from({ length: channels }, () => new Float32Array(fftSize)));
  const shaped = new Float32Array(count);
  const frames = Math.ceil((length + fftSize) / hop);
  for (let frame = 0; frame < frames; frame += 1) {
    if (options.shouldCancel?.()) { const error = Error('Separación cancelada'); error.cancelled = true; throw error; }
    const start = frame * hop - fftSize / 2;
    for (let c = 0; c < channels; c += 1) {
      const re = mixRe[c];
      const im = mixIm[c];
      const src = mix[c];
      for (let n = 0; n < fftSize; n += 1) {
        const at = start + n;
        re[n] = at >= 0 && at < length ? src[at] * window[n] : 0;
        im[n] = 0;
      }
      fft(re, im, false);
      for (let s = 0; s < count; s += 1) {
        const sre = stemRe[s][c];
        const sim = stemIm[s][c];
        const stem = stems[s][c];
        for (let n = 0; n < fftSize; n += 1) {
          const at = start + n;
          sre[n] = at >= 0 && at < length ? stem[at] * window[n] : 0;
          sim[n] = 0;
        }
        fft(sre, sim, false);
      }
    }
    for (let bin = 0; bin < fftSize; bin += 1) {
      let total = 0;
      for (let s = 0; s < count; s += 1) {
        let energy = 0;
        for (let c = 0; c < channels; c += 1) energy += stemRe[s][c][bin] * stemRe[s][c][bin] + stemIm[s][c][bin] * stemIm[s][c][bin];
        const share = energy > 0 ? energy * Math.sqrt(energy) : 0;
        shaped[s] = power === 1.5 ? share : (energy > 0 ? energy ** power : 0);
        total += shaped[s];
      }
      const norm = total > 1e-20 ? total : 1;
      for (let s = 0; s < count; s += 1) {
        const mask = total > 1e-20 ? shaped[s] / norm : (s === count - 1 ? 1 : 0);
        for (let c = 0; c < channels; c += 1) {
          stemRe[s][c][bin] = mixRe[c][bin] * mask;
          stemIm[s][c][bin] = mixIm[c][bin] * mask;
        }
      }
    }
    for (let s = 0; s < count; s += 1) {
      for (let c = 0; c < channels; c += 1) {
        fft(stemRe[s][c], stemIm[s][c], true);
        const dst = out[s][c];
        const re = stemRe[s][c];
        for (let n = 0; n < fftSize; n += 1) {
          const at = start + n;
          if (at >= 0 && at < length) dst[at] += re[n] * window[n];
        }
      }
    }
    for (let n = 0; n < fftSize; n += 1) {
      const at = start + n;
      if (at >= 0 && at < length) weight[at] += window[n] * window[n];
    }
    if (options.onFrame && frame % 24 === 0) options.onFrame(frame, frames);
  }
  for (let s = 0; s < count; s += 1) {
    const blend = options.blend ? options.blend[s] : 1;
    const keep = 1 - blend;
    for (let c = 0; c < channels; c += 1) {
      const dst = out[s][c];
      const model = stems[s][c];
      for (let i = 0; i < length; i += 1) {
        const wiener = weight[i] > 1e-8 ? dst[i] / weight[i] : 0;
        const sample = blend === 1 ? wiener : model[i] * keep + wiener * blend;
        dst[i] = Number.isFinite(sample) ? sample : model[i];
      }
    }
  }
  return out;
}

function readWav(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.byteLength < 44 || view.getUint32(0, false) !== 0x52494646 || view.getUint32(8, false) !== 0x57415645) {
    throw Error('La pista no es un WAV');
  }
  let offset = 12;
  let format = 1;
  let channels = 1;
  let rate = 44100;
  let bits = 16;
  let dataOffset = -1;
  let dataBytes = 0;
  while (offset + 8 <= view.byteLength) {
    const id = view.getUint32(offset, false);
    const size = view.getUint32(offset + 4, true);
    const start = offset + 8;
    if (id === 0x666d7420) {
      format = view.getUint16(start, true);
      channels = view.getUint16(start + 2, true);
      rate = view.getUint32(start + 4, true);
      bits = view.getUint16(start + 14, true);
    } else if (id === 0x64617461) {
      dataOffset = start;
      dataBytes = Math.min(size, view.byteLength - start);
      break;
    }
    offset = start + size + (size & 1);
  }
  if (dataOffset < 0 || channels < 1 || channels > 2) throw Error('WAV de pistas no soportado');
  const width = bits / 8;
  const frames = Math.floor(dataBytes / (channels * width));
  const out = Array.from({ length: channels }, () => new Float32Array(frames));
  let pos = dataOffset;
  for (let i = 0; i < frames; i += 1) {
    for (let c = 0; c < channels; c += 1) {
      let sample = 0;
      if (format === 3 && bits === 32) sample = view.getFloat32(pos, true);
      else if (format === 1 && bits === 16) sample = view.getInt16(pos, true) / 32768;
      else if (format === 1 && bits === 24) {
        const b0 = view.getUint8(pos);
        const b1 = view.getUint8(pos + 1);
        const b2 = view.getUint8(pos + 2);
        let v = b0 | (b1 << 8) | (b2 << 16);
        if (v & 0x800000) v |= ~0xffffff;
        sample = v / 8388608;
      } else if (format === 1 && bits === 32) sample = view.getInt32(pos, true) / 2147483648;
      else throw Error('Ese WAV no es PCM de 16, 24 o 32 bits');
      out[c][i] = sample;
      pos += width;
    }
  }
  return { sampleRate: rate, channels: out };
}

function writeWav(channels, sampleRate) {
  const count = channels.length;
  const frames = channels[0].length;
  const interleaved = new Float32Array(frames * count);
  for (let i = 0; i < frames; i += 1) {
    for (let c = 0; c < count; c += 1) interleaved[i * count + c] = channels[c][i];
  }
  const dataBytes = interleaved.byteLength;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(3, 20);
  buf.writeUInt16LE(count, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * count * 4, 28);
  buf.writeUInt16LE(count * 4, 32);
  buf.writeUInt16LE(32, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataBytes, 40);
  Buffer.from(interleaved.buffer, interleaved.byteOffset, dataBytes).copy(buf, 44);
  return buf;
}

async function refineFiles(dir, ids, hooks = {}) {
  const mix = readWav(await fsp.readFile(path.join(dir, 'mix.wav')));
  const decoded = [];
  for (const id of ids) {
    const wav = readWav(await fsp.readFile(path.join(dir, `${id}.wav`)));
    if (wav.sampleRate !== mix.sampleRate) throw Error(`«${id}» no está a ${mix.sampleRate} Hz`);
    if (Math.abs(wav.channels[0].length - mix.channels[0].length) > mix.sampleRate) throw Error(`«${id}» no dura lo que la mezcla`);
    const length = Math.min(wav.channels[0].length, mix.channels[0].length);
    decoded.push(wav.channels.map(channel => channel.length === length ? channel : channel.subarray(0, length)));
  }
  const length = decoded[0][0].length;
  const mixChannels = mix.channels.map(channel => channel.length === length ? channel : channel.subarray(0, length));
  const blend = ids.map(id => BLEND[id] == null ? 0.7 : BLEND[id]);
  const refined = refineStems(mixChannels, decoded, {
    blend,
    shouldCancel: hooks.shouldCancel,
    onFrame: (frame, frames) => hooks.onProgress?.(frame / frames)
  });
  for (let index = 0; index < ids.length; index += 1) {
    if (hooks.shouldCancel?.()) { const error = Error('Separación cancelada'); error.cancelled = true; throw error; }
    const tmp = path.join(dir, `${ids[index]}.refining.wav`);
    await fsp.writeFile(tmp, writeWav(refined[index], mix.sampleRate));
    await fsp.rename(tmp, path.join(dir, `${ids[index]}.wav`));
  }
}

function startWorker() {
  let cancelled = false;
  parentPort.on('message', message => { if (message?.type === 'cancel') cancelled = true; });
  refineFiles(workerData.dir, workerData.ids, {
    shouldCancel: () => cancelled,
    onProgress: fraction => parentPort.postMessage({ type: 'progress', fraction })
  }).then(() => parentPort.postMessage({ type: 'done' })).catch(error => {
    parentPort.postMessage({ type: 'error', message: error?.message || 'No se pudieron ajustar las pistas', cancelled: !!error?.cancelled });
  });
}

if (!isMainThread && workerData?.dir) startWorker();

module.exports = { FFT, HOP, MASK_POWER, BLEND, fft, refineStems, readWav, writeWav, refineFiles };
