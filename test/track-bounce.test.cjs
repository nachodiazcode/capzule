const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

class AudioBuffer {
  constructor({ length, numberOfChannels, sampleRate }) {
    this.length = length;
    this.numberOfChannels = numberOfChannels;
    this.sampleRate = sampleRate;
    this.duration = length / sampleRate;
    this.channels = Array.from({ length: numberOfChannels }, () => new Float32Array(length));
  }
  getChannelData(index) { return this.channels[index]; }
}

const context = { AudioBuffer, console };
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'controllers', 'sidebar.js'), 'utf8'), context);
const { bounceDryTrack } = context;

function pcm(rate, channels) {
  const data = channels.map((channel) => Float32Array.from(channel));
  return {
    sampleRate: rate,
    numberOfChannels: data.length,
    duration: data[0].length / rate,
    getChannelData: (index) => data[index]
  };
}

function clip(bufferId, start, dur, extra = {}) {
  return { kind: 'audio', bufferId, start, offset: 0, dur, gainDb: 0, muted: false, ...extra };
}

test('copia una toma mono a estéreo y conserva su frecuencia', () => {
  const buffer = pcm(8000, [[0.5, 0.25, -0.5, 0.125]]);
  const audio = bounceDryTrack([clip('a', 0, 4 / 8000)], () => buffer, 0.5);
  assert.equal(audio.sampleRate, 8000);
  assert.equal(audio.length, 4);
  assert.deepEqual(Array.from(audio.getChannelData(0)), [0.5, 0.25, -0.5, 0.125]);
  assert.deepEqual(Array.from(audio.getChannelData(1)), [0.5, 0.25, -0.5, 0.125]);
});

test('empieza en la primera toma y deja el hueco en silencio', () => {
  const buffers = new Map([
    ['a', pcm(8000, [[1, 2, 3, 4]])],
    ['b', pcm(8000, [[5, 6, 7, 8]])]
  ]);
  const audio = bounceDryTrack([
    clip('a', 10, 4 / 8000),
    clip('b', 10.001, 4 / 8000)
  ], (id) => buffers.get(id), 1);
  assert.equal(audio.length, 12);
  assert.deepEqual(Array.from(audio.getChannelData(0).slice(0, 4)), [1, 2, 3, 4]);
  assert.deepEqual(Array.from(audio.getChannelData(0).slice(4, 8)), [0, 0, 0, 0]);
  assert.deepEqual(Array.from(audio.getChannelData(0).slice(8, 12)), [5, 6, 7, 8]);
});

test('respeta el offset, la ganancia de la toma y la suma si se pisan', () => {
  const source = pcm(8000, [[0, 10, 20, 30, 40, 50, 60, 70]]);
  const cut = bounceDryTrack([clip('a', 0, 3 / 8000, { offset: 2 / 8000 })], () => source, 0.5);
  assert.deepEqual(Array.from(cut.getChannelData(0)), [20, 30, 40]);

  const half = bounceDryTrack([clip('a', 0, 4 / 8000, { gainDb: 20 * Math.log10(0.5) })], () => pcm(8000, [[1, 1, 1, 1]]), 0.5);
  for (const sample of half.getChannelData(0)) assert.ok(Math.abs(sample - 0.5) < 1e-5);

  const stacked = bounceDryTrack([
    clip('a', 0, 4 / 8000),
    clip('b', 0, 4 / 8000)
  ], () => pcm(8000, [[0.25, 0.25, 0.25, 0.25]]), 0.5);
  for (const sample of stacked.getChannelData(0)) assert.ok(Math.abs(sample - 0.5) < 1e-6);
});

test('si las tomas no comparten frecuencia, remuestrea a 48 kHz', () => {
  const buffers = new Map([
    ['a', pcm(8000, [[0, 1, 0, 0, 0, 0, 0, 0]])],
    ['b', pcm(16000, [new Array(16).fill(0)])]
  ]);
  const audio = bounceDryTrack([
    clip('a', 0, 0.001),
    clip('b', 0, 0.001)
  ], (id) => buffers.get(id), 0.5);
  assert.equal(audio.sampleRate, 48000);
  assert.equal(audio.length, 48);
  assert.ok(Math.abs(audio.getChannelData(0)[3] - 0.5) < 1e-4);
  assert.ok(Math.abs(audio.getChannelData(0)[6] - 1) < 1e-4);
});

test('un estéreo no copia el canal izquierdo al derecho', () => {
  const audio = bounceDryTrack([clip('a', 0, 2 / 8000)], () => pcm(8000, [[1, 0], [0, 1]]), 0.5);
  assert.deepEqual(Array.from(audio.getChannelData(0)), [1, 0]);
  assert.deepEqual(Array.from(audio.getChannelData(1)), [0, 1]);
});

test('sin audio devuelve null y una pista enorme se niega antes de reservar memoria', () => {
  assert.equal(bounceDryTrack([], () => null, 0.5), null);
  const huge = {
    sampleRate: 8000,
    numberOfChannels: 1,
    duration: 20 * 60 + 1,
    getChannelData() { throw new Error('no debía leer muestras'); }
  };
  assert.throws(() => bounceDryTrack([clip('a', 0, huge.duration)], () => huge, 0.5), /20 minutos/);
});

test('el botón G queda cableado al guardado de ArtisanMusic', () => {
  const root = path.join(__dirname, '..');
  const sidebar = fs.readFileSync(path.join(root, 'scripts', 'sidebar.cjs'), 'utf8');
  const header = fs.readFileSync(path.join(root, 'src', 'controllers', 'sidebar.js'), 'utf8');
  const main = fs.readFileSync(path.join(root, 'src', 'controllers', 'artisan-main.cjs'), 'utf8');
  const preload = fs.readFileSync(path.join(root, 'src', 'controllers', 'videolyrics-preload.cjs'), 'utf8');
  const library = fs.readFileSync(path.join(root, 'src', 'controllers', 'capzule-ia.js'), 'utf8');
  assert.match(sidebar, /saveTrackForArtisan\(track\)/);
  assert.match(header, /data-act="\$\{act\}"/);
  assert.match(header, /action\('keep', 'G'/);
  assert.match(main, /capzule-artisan-keep/);
  assert.match(preload, /keep:payload=>ipcRenderer\.invoke\('capzule-artisan-keep'/);
  assert.match(library, /remember\(item,blob\)/);
  assert.match(library, /return \{toggle,prompt:\(\)=>get\('prompt'\),remember\}/);
});
