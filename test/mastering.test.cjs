const { test } = require('node:test');
const assert = require('node:assert/strict');
const mastering = require('../src/models/mastering-core.js');

function buildStereoPremix(sr = 48000, seconds = 4.0) {
  const n = Math.floor(sr * seconds);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    const t = i / sr;
    const env = 0.65 + 0.35 * Math.sin(2 * Math.PI * 1.2 * t);
    // Bajo fuera de fase a 70 Hz para comprobar que el modo Vinilo lo vuelve 100% mono en fase!
    const subL = 0.11 * Math.sin(2 * Math.PI * 70 * t);
    const subR = -0.09 * Math.sin(2 * Math.PI * 70 * t + 0.9);
    const body = 0.08 * Math.sin(2 * Math.PI * 220 * t) + 0.06 * Math.sin(2 * Math.PI * 880 * t);
    const stereoHighL = 0.04 * Math.sin(2 * Math.PI * 3520 * t) + 0.02 * Math.sin(2 * Math.PI * 9200 * t);
    const stereoHighR = 0.04 * Math.cos(2 * Math.PI * 3520 * t) + 0.02 * Math.sin(2 * Math.PI * 9600 * t);
    L[i] = env * (subL + body + stereoHighL);
    R[i] = env * (subR + body + stereoHighR);
  }
  return { L, R, sr };
}

function parseWavHeader(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const riff = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  const wave = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
  return {
    riff,
    wave,
    channels: view.getUint16(22, true),
    sampleRate: view.getUint32(24, true),
    bitsPerSample: view.getUint16(34, true),
    dataBytes: view.getUint32(40, true)
  };
}

test('Masterizar para Apple Music entrega 48 kHz / 24-bit, sonoridad ~ -16 LUFS y techo <= -1.0 dBTP', () => {
  const { L, R, sr } = buildStereoPremix(48000, 4.5);
  const out = mastering.processMaster(L, R, sr, 'apple_music');

  assert.equal(out.sampleRate, 48000);
  assert.equal(out.bitDepth, 24);
  assert.ok(Math.abs(out.metricsAfter.lufs - (-16.0)) <= 0.65, `LUFS Apple Music fuera de rango: ${out.metricsAfter.lufs}`);
  assert.ok(out.metricsAfter.truePeakDb <= -0.95, `True Peak excedió el techo de -1.0 dBTP: ${out.metricsAfter.truePeakDb}`);

  const hdr = parseWavHeader(out.wavBytes);
  assert.equal(hdr.riff, 'RIFF');
  assert.equal(hdr.wave, 'WAVE');
  assert.equal(hdr.channels, 2);
  assert.equal(hdr.sampleRate, 48000);
  assert.equal(hdr.bitsPerSample, 24);
});

test('Masterizar para Álbum Vinilo Analógico vuelve 100% mono los graves < 150 Hz y respeta techo <= -1.5 dBTP', () => {
  const { L, R, sr } = buildStereoPremix(48000, 4.5);
  const out = mastering.processMaster(L, R, sr, 'vinyl');

  assert.ok(out.metricsBefore.lowBassCorrelation < 0.2, `La mezcla de prueba debía tener graves fuera de fase: ${out.metricsBefore.lowBassCorrelation}`);
  assert.ok(out.metricsAfter.lowBassCorrelation >= 0.98, `El filtro elíptico de vinilo debe dejar graves <150 Hz en fase mono (>0.98), fue: ${out.metricsAfter.lowBassCorrelation}`);
  assert.ok(Math.abs(out.metricsAfter.lufs - (-13.0)) <= 0.75, `LUFS Vinilo fuera de rango: ${out.metricsAfter.lufs}`);
  assert.ok(out.metricsAfter.truePeakDb <= -1.45, `True Peak Vinilo excedió -1.5 dBTP: ${out.metricsAfter.truePeakDb}`);
  assert.equal(out.bitDepth, 24);
  assert.equal(out.sampleRate, 48000);
});

test('Masterizar para CD (Red Book) convierte a 44.1 kHz / 16-bit con TPDF Dither, ~ -10 LUFS y techo <= -0.3 dBTP', () => {
  const { L, R, sr } = buildStereoPremix(48000, 4.5);
  const out = mastering.processMaster(L, R, sr, 'cd');

  assert.equal(out.sampleRate, 44100);
  assert.equal(out.bitDepth, 16);
  assert.equal(out.dither, true);
  assert.ok(Math.abs(out.left.length - Math.round(4.5 * 44100)) <= 2);
  assert.ok(Math.abs(out.metricsAfter.lufs - (-10.0)) <= 0.8, `LUFS CD fuera de rango: ${out.metricsAfter.lufs}`);
  assert.ok(out.metricsAfter.truePeakDb <= -0.25, `True Peak CD excedió -0.3 dBTP: ${out.metricsAfter.truePeakDb}`);

  const hdr = parseWavHeader(out.wavBytes);
  assert.equal(hdr.riff, 'RIFF');
  assert.equal(hdr.channels, 2);
  assert.equal(hdr.sampleRate, 44100);
  assert.equal(hdr.bitsPerSample, 16);
  assert.equal(hdr.dataBytes, out.left.length * 4);
});
