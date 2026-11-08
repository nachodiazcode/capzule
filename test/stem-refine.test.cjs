const { test } = require('node:test');
const assert = require('node:assert/strict');
const { fft, refineStems, readWav, writeWav } = require('../src/models/stem-refine.js');

function rms(data) {
  let sum = 0;
  for (const value of data) sum += value * value;
  return Math.sqrt(sum / data.length);
}

function tone(length, rate, freq, amp = 0.4) {
  const data = new Float32Array(length);
  for (let i = 0; i < length; i += 1) data[i] = Math.sin(2 * Math.PI * freq * i / rate) * amp;
  return data;
}

test('la FFT vuelve al impulso', () => {
  const re = new Float32Array(16);
  const im = new Float32Array(16);
  re[3] = 1;
  fft(re, im, false);
  fft(re, im, true);
  assert.ok(Math.abs(re[3] - 1) < 1e-6);
  for (let i = 0; i < re.length; i += 1) if (i !== 3) assert.ok(Math.abs(re[i]) < 1e-6);
});

test('dos tonos se separan y la suma reconstruye la mezcla', () => {
  const rate = 44100;
  const length = rate;
  const low = tone(length, rate, 440);
  const high = tone(length, rate, 880, 0.25);
  const mix = new Float32Array(length);
  for (let i = 0; i < length; i += 1) mix[i] = low[i] + high[i];
  const [gotLow, gotHigh] = refineStems([mix], [[low], [high]], { blend: [1, 1] });
  let error = 0;
  let lowBleed = 0;
  let highKeep = 0;
  for (let i = 2048; i < length - 2048; i += 1) {
    error += (gotLow[0][i] + gotHigh[0][i] - mix[i]) ** 2;
    lowBleed += (gotLow[0][i] - low[i]) ** 2;
    highKeep += gotHigh[0][i] ** 2;
  }
  const span = length - 4096;
  assert.ok(Math.sqrt(error / span) < 0.002, `la suma se aleja ${Math.sqrt(error / span)}`);
  assert.ok(Math.sqrt(lowBleed / span) < 0.08, 'el tono grave se contaminó');
  assert.ok(Math.sqrt(highKeep / span) > 0.15, 'el tono suave desapareció');
  assert.ok(rms(gotHigh[0]) > rms(low) * 0.3);
});

test('un silencio no se lleva la mezcla y el WAV float vuelve igual', () => {
  const rate = 8000;
  const mix = tone(rate, rate, 220, 0.5);
  const quiet = new Float32Array(rate);
  const [kept, empty] = refineStems([mix], [[mix], [quiet]], { blend: [1, 1] });
  assert.ok(rms(empty[0]) < 0.01);
  assert.ok(Math.abs(rms(kept[0]) - rms(mix)) < 0.02);
  const wav = writeWav(kept, rate);
  const back = readWav(wav);
  assert.equal(back.sampleRate, rate);
  assert.equal(back.channels[0].length, rate);
  let diff = 0;
  for (let i = 0; i < rate; i += 1) diff += (back.channels[0][i] - kept[0][i]) ** 2;
  assert.ok(Math.sqrt(diff / rate) < 1e-6);
});
