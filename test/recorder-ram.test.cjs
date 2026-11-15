const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadRecorderClass(relPath) {
  const code = fs.readFileSync(path.join(__dirname, '..', relPath), 'utf8');
  let Registered = null;
  const sandbox = {
    Float32Array,
    Math,
    currentTime: 0,
    sampleRate: 48000,
    AudioWorkletProcessor: class {
      constructor() {
        this.port = { onmessage: null, postMessage() {} };
      }
    },
    registerProcessor(_name, cls) {
      Registered = cls;
    }
  };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  return { Registered, sandbox };
}

test('grabación simultánea de 2 pistas usa slabs contiguos (mínima RAM) y conserva cada muestra exacta', () => {
  const baseRec = fs.readFileSync(path.join(__dirname, '..', 'base', 'recorder-worklet.js'), 'utf8');
  const uiRec = fs.readFileSync(path.join(__dirname, '..', 'ui', 'recorder-worklet.js'), 'utf8');
  assert.equal(uiRec, baseRec, 'ui/recorder-worklet.js debe coincidir exactamente con base/recorder-worklet.js');

  const { Registered: CapzuleRecorder, sandbox } = loadRecorderClass('ui/recorder-worklet.js');
  const recTrack1 = new CapzuleRecorder();
  const recTrack2 = new CapzuleRecorder();
  let done1 = null, done2 = null;
  recTrack1.port.postMessage = (msg) => { done1 = msg; };
  recTrack2.port.postMessage = (msg) => { done2 = msg; };

  const sr = 48000;
  const blocks = 1500; // 1500 * 128 = 192,000 muestras (~4 s a 48 kHz; cruzaría múltiples slabs de 65,536)
  recTrack1.port.onmessage({ data: { cmd: 'start', at: 0 } });
  recTrack2.port.onmessage({ data: { cmd: 'start', at: 0 } });

  const expected1 = new Float32Array(blocks * 128);
  const expected2 = new Float32Array(blocks * 128);
  const blockBuf1 = new Float32Array(128);
  const blockBuf2 = new Float32Array(128);

  for (let b = 0; b < blocks; b += 1) {
    sandbox.currentTime = (b * 128) / sr;
    for (let i = 0; i < 128; i += 1) {
      const idx = b * 128 + i;
      const v1 = Math.fround(Math.sin(idx * 0.031) * 0.7);
      const v2 = Math.fround(Math.cos(idx * 0.017) * 0.5);
      blockBuf1[i] = v1;
      blockBuf2[i] = v2;
      expected1[idx] = v1;
      expected2[idx] = v2;
    }
    recTrack1.process([[blockBuf1]]);
    recTrack2.process([[blockBuf2]]);
  }

  const stopAt = (blocks * 128) / sr;
  recTrack1.port.onmessage({ data: { cmd: 'stop', at: stopAt } });
  recTrack2.port.onmessage({ data: { cmd: 'stop', at: stopAt } });
  sandbox.currentTime = stopAt + 128 / sr;
  recTrack1.process([[blockBuf1]]);
  recTrack2.process([[blockBuf2]]);

  assert.ok(done1 && done2, 'Ambos grabadores deben emitir su toma al detenerse');
  // Antes: 1500 ArrayBuffers por pista. Con slabs de 65536: solo 3 slabs para 192,000 muestras (< 5 chunks!)
  assert.ok(done1.chunks.length <= 4, `Demasiados bloques en pista 1: ${done1.chunks.length}`);
  assert.ok(done2.chunks.length <= 4, `Demasiados bloques en pista 2: ${done2.chunks.length}`);

  const join = (chunks) => {
    const total = chunks.reduce((s, c) => s + c.length, 0);
    const out = new Float32Array(total);
    let off = 0;
    for (const c of chunks) { out.set(c, off); off += c.length; }
    return out;
  };
  const got1 = join(done1.chunks);
  const got2 = join(done2.chunks);
  assert.equal(got1.length, expected1.length);
  assert.equal(got2.length, expected2.length);
  for (let i = 0; i < expected1.length; i += 97) {
    assert.equal(got1[i], expected1[i]);
    assert.equal(got2[i], expected2[i]);
  }
});
