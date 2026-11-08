'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const rig = require('../src/models/rig-core.js');

const root = path.join(__dirname, '..');
const source = path.join(root, 'src', 'models', 'supersonic-dsp.cpp');
const binary = fs.readFileSync(path.join(root, 'src', 'models', 'supersonic-dsp.wasm'));
const wasmModule = new WebAssembly.Module(binary);
const names = ['channel', 'fat', 'vintageVolume', 'vintageTreble', 'vintageBass',
  'gain', 'gain2', 'treble', 'bass', 'middle', 'master'];

function model(rate = 48000, settings = {}) {
  const dsp = new WebAssembly.Instance(wasmModule).exports;
  assert.equal(dsp.capzule_init(rate), 1);
  const values = { ...rig.makeBlock('amp', 'supersonic').p, ...settings };
  const controls = new Float32Array(dsp.memory.buffer, dsp.capzule_controls(), names.length);
  names.forEach((name, index) => { controls[index] = values[name]; });
  assert.equal(dsp.capzule_configure(), 1);
  const size = dsp.capzule_max_frames();
  return {
    dsp, controls, size,
    input: [0, 1].map(channel => new Float32Array(dsp.memory.buffer, dsp.capzule_input(channel), size)),
    output: [0, 1].map(channel => new Float32Array(dsp.memory.buffer, dsp.capzule_output(channel), size)),
  };
}

function render(settings = {}, { rate = 48000, seconds = 0.4, frequency = 196, amplitude = 0.1, chunks = [128] } = {}) {
  const state = model(rate, settings), frames = Math.round(rate * seconds), result = new Float32Array(frames);
  let at = 0, chunk = 0;
  while (at < frames) {
    const count = Math.min(chunks[chunk++ % chunks.length], frames - at);
    for (let i = 0; i < count; i++)
      state.input[0][i] = amplitude * Math.sin(2 * Math.PI * frequency * (at + i) / rate);
    assert.equal(state.dsp.capzule_process(count, 1), 1);
    result.set(state.output[0].subarray(0, count), at);
    at += count;
  }
  return result;
}

function rms(samples) {
  let sum = 0;
  const start = Math.floor(samples.length / 2);
  for (let i = start; i < samples.length; i++) sum += samples[i] * samples[i];
  return Math.sqrt(sum / (samples.length - start));
}

function db(samples) { return 20 * Math.log10(rms(samples) + 1e-12); }

test('WebAssembly is generated from the current C++ source and is self-contained', () => {
  const digest = crypto.createHash('sha256').update(fs.readFileSync(source)).digest();
  const sections = WebAssembly.Module.customSections(wasmModule, 'capzule-source-sha256');
  assert.equal(sections.length, 1);
  assert.deepEqual(Buffer.from(sections[0]), digest);
  assert.deepEqual(fs.readFileSync(path.join(root, 'ui', 'supersonic-dsp.wasm')), binary);
  assert.deepEqual(WebAssembly.Module.imports(wasmModule), []);
});

test('desktop adaptation includes the DSP and prepares it for exports', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'capzule-rig-test-'));
  const files = ['capture-core.js', 'capture-worklet.js', 'rig-core.js', 'rig.js', 'rig-ui.js',
    'rig-worklet.js', 'supersonic-worklet.js', 'supersonic-dsp.wasm', 'ds1-worklet.js', 'ds1-dsp.wasm', 'rig.css', 'pedalboard.css'];
  try {
    const html = fs.readFileSync(path.join(root, 'ui', 'index.html'), 'utf8');
    const base = fs.readFileSync(path.join(root, 'base', 'app.js'), 'utf8');
    const result = require('../scripts/rig.cjs')(html, base, dir);
    const running = fs.readFileSync(path.join(root, 'ui', 'app.js'), 'utf8');
    for (const text of ['await rigPrepareProjectAmps(ctx,project.tracks);',
      'if(rigSupersonicFailures.has(ctx))throw rigSupersonicFailures.get(ctx);',
      'No se pudo exportar la mezcla']) {
      assert.ok(result.js.includes(text), text);
      assert.ok(running.includes(text), text);
    }
    for (const file of ['supersonic-worklet.js', 'supersonic-dsp.wasm', 'ds1-worklet.js', 'ds1-dsp.wasm', 'rig.js'])
      assert.deepEqual(fs.readFileSync(path.join(dir, file)), fs.readFileSync(path.join(root, 'ui', file)));
  } finally {
    for (const file of files) {
      const target = path.join(dir, file);
      if (fs.existsSync(target)) fs.unlinkSync(target);
    }
    fs.rmdirSync(dir);
  }
});

test('validates sample rate, controls, frame count and input', () => {
  for (const rate of [44100, 48000, 96000]) assert.ok(model(rate));
  const invalid = new WebAssembly.Instance(wasmModule).exports;
  assert.equal(invalid.capzule_init(4000), 0);
  const state = model();
  assert.equal(state.dsp.capzule_init(48000), 0);
  assert.equal(state.dsp.capzule_process(0, 1), 0);
  assert.equal(state.dsp.capzule_process(state.size + 1, 1), 0);
  assert.equal(state.dsp.capzule_process(128, 3), 0);
  state.controls[2] = NaN;
  assert.equal(state.dsp.capzule_configure(), 0);
  state.controls[2] = 5;
  assert.equal(state.dsp.capzule_configure(), 1);
  state.input[0][0] = NaN;
  assert.equal(state.dsp.capzule_process(1, 1), 0);
});

test('silence stays silent and output is finite and bounded at common sample rates', () => {
  for (const rate of [44100, 48000, 96000]) {
    for (const channel of [0, 1]) {
      const silent = render({ channel }, { rate, amplitude: 0 });
      assert.equal(rms(silent), 0);
      const loud = render({ channel, gain: 10, gain2: 10, vintageVolume: 10, master: 10 }, { rate, amplitude: 1 });
      assert.ok(loud.every(Number.isFinite));
      assert.ok(Math.max(...loud) < 0.75 && Math.min(...loud) > -0.75);
      assert.ok(rms(loud) > 0.02);
    }
  }
});

test('the signal is invariant to audio block boundaries', () => {
  const options = { seconds: 0.2, chunks: [128] };
  const regular = render({ channel: 1 }, options);
  const irregular = render({ channel: 1 }, { ...options, chunks: [1, 17, 256, 511] });
  assert.deepEqual(irregular, regular);
});

test('stereo channels are independent and mono is duplicated consistently', () => {
  const state = model();
  for (let i = 0; i < 128; i++) {
    state.input[0][i] = Math.sin(i / 7) * 0.2;
    state.input[1][i] = 0;
  }
  assert.equal(state.dsp.capzule_process(128, 2), 1);
  assert.ok(state.output[0].some(value => Math.abs(value) > 1e-6));
  assert.ok(state.output[1].every(value => value === 0));
  assert.equal(state.dsp.capzule_process(128, 1), 1);
  assert.deepEqual(state.output[1].slice(0, 128), state.output[0].slice(0, 128));
});

test('all combinations of control endpoints remain stable during live changes', () => {
  const state = model();
  for (let mask = 0; mask < 2 ** names.length; mask++) {
    for (let i = 0; i < names.length; i++)
      state.controls[i] = mask & (1 << i) ? (i < 2 ? 1 : 10) : 0;
    assert.equal(state.dsp.capzule_configure(), 1, `controls ${mask}`);
    for (let i = 0; i < 128; i++) state.input[0][i] = 0.1 * Math.sin((mask * 128 + i) / 17);
    assert.equal(state.dsp.capzule_process(128, 1), 1, `audio ${mask}`);
    for (const value of state.output[0].subarray(0, 128))
      assert.ok(Number.isFinite(value) && Math.abs(value) < 0.8, `unstable output at ${mask}`);
  }
});

test('both channels respond to their volume and gain controls', () => {
  assert.equal(rms(render({ vintageVolume: 0 })), 0);
  assert.equal(rms(render({ channel: 1, master: 0 })), 0);
  assert.equal(rms(render({ channel: 1, gain: 0 })), 0);
  assert.ok(db(render({ vintageVolume: 10 })) - db(render({ vintageVolume: 3 })) > 8);
  assert.ok(db(render({ channel: 1, master: 10 })) - db(render({ channel: 1, master: 3 })) > 8);
  assert.ok(db(render({ channel: 1, gain: 9 })) - db(render({ channel: 1, gain: 2 })) > 8);
  assert.ok(db(render({ channel: 1, gain2: 9 })) - db(render({ channel: 1, gain2: 2 })) > 6);
});

test('schematic-derived tone controls interact and Fat changes the Vintage voice', () => {
  const at = (settings, frequency) => db(render(settings, { frequency, amplitude: 0.02 }));
  assert.ok(at({ vintageBass: 10 }, 100) - at({ vintageBass: 0 }, 100) > 6);
  assert.ok(at({ vintageTreble: 10 }, 3000) - at({ vintageTreble: 0 }, 3000) > 8);
  assert.ok(at({ channel: 1, bass: 10 }, 100) - at({ channel: 1, bass: 0 }, 100) > 6);
  assert.ok(at({ channel: 1, treble: 10 }, 3000) - at({ channel: 1, treble: 0 }, 3000) > 6);
  assert.ok(at({ channel: 1, middle: 10 }, 500) - at({ channel: 1, middle: 0 }, 500) > 6);
  assert.ok(at({ fat: 0 }, 6000) - at({ fat: 1 }, 6000) > 2);
  assert.ok(Math.abs(at({ channel: 1, fat: 0 }, 3000) - at({ channel: 1, fat: 1 }, 3000)) < 0.01);
});

test('2x oversampling suppresses the 9 kHz third-harmonic alias', () => {
  const rate = 48000, frequency = 9000;
  const samples = render({ channel: 1, gain: 10, gain2: 10, master: 10 },
    { rate, seconds: 1, frequency, amplitude: 0.15 }).slice(rate / 2);
  const magnitude = target => {
    let real = 0, imaginary = 0;
    for (let i = 0; i < samples.length; i++) {
      const phase = 2 * Math.PI * target * i / rate;
      real += samples[i] * Math.cos(phase);
      imaginary += samples[i] * Math.sin(phase);
    }
    return Math.hypot(real, imaginary) / samples.length;
  };
  const fundamental = magnitude(frequency), alias = magnitude(21000);
  assert.ok(fundamental > 0.01);
  assert.ok(20 * Math.log10(alias / fundamental) < -25);
});
