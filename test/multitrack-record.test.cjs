const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const audioInputSrc = fs.readFileSync(path.join(__dirname, '../src/controllers/audio-input.js'), 'utf8');

class MockAudioBuffer {
  constructor({ length, numberOfChannels, sampleRate }) {
    this.length = length;
    this.numberOfChannels = numberOfChannels;
    this.sampleRate = sampleRate;
    this.duration = length / sampleRate;
    this.data = Array.from({ length: numberOfChannels }, () => new Float32Array(length));
  }
  getChannelData(c) { return this.data[c]; }
}

function setupMultitrackEnv() {
  const track1 = { id: 't-voice', name: 'Voz', arm: true, inputChannel: 0, clips: [] };
  const track2 = { id: 't-guitar', name: 'Guitarra', arm: true, inputChannel: 1, clips: [] };

  const connections = [];
  const postedMessages = [];

  class MockPort {
    constructor(nodeName) { this.nodeName = nodeName; this.onmessage = null; }
    postMessage(msg) { postedMessages.push({ node: this.nodeName, msg }); }
  }

  function createMockNode(name) {
    const port = new MockPort(name);
    return {
      name,
      port,
      connect(dest, outCh, inCh) { connections.push({ from: name, dest, outCh, inCh }); },
      disconnect() {}
    };
  }

  const primaryRecNode = createMockNode('primaryRecNode');
  const inputSplit = createMockNode('inputSplit');
  const input = createMockNode('input');
  const inputSilence = createMockNode('inputSilence');

  let extraNodeCounter = 0;
  function MockAudioWorkletNode(ctx, name, options) {
    extraNodeCounter++;
    return createMockNode(`extraRecNode_${extraNodeCounter}`);
  }

  const e = {
    ctx: { state: 'running', sampleRate: 48000, destination: {} },
    input,
    inputSplit,
    inputChannelCount: 4,
    recNode: primaryRecNode,
    inputSilence,
    recordInputChannel: undefined,
    extraRecorders: new Map()
  };

  const project = { tracks: [track1, track2] };
  const committed = [];
  let nextIdCounter = 0;
  const buffers = new Map();

  const context = {
    A: e,
    T: { rec: null, pendingRec: null, recording: false },
    ui: { sel: new Set() },
    project,
    buffers,
    AudioBuffer: MockAudioBuffer,
    AudioWorkletNode: MockAudioWorkletNode,
    selectedInputChannel: (t) => t.inputChannel,
    nextId: (prefix) => `${prefix}_${++nextIdCounter}`,
    clipCount: (t) => t.clips.length,
    peakOf: () => {},
    commit: (desc) => { committed.push(desc); },
    refreshAll: () => {},
    status: () => {}
  };

  vm.runInNewContext(audioInputSrc + '; globalThis.setupRecorders = setupRecorders; globalThis.stopRecorders = stopRecorders;', context);

  // Cargar lógica de finalización de base/app.js
  const baseApp = fs.readFileSync(path.join(__dirname, '../base/app.js'), 'utf8');
  const finCode = baseApp.slice(
    baseApp.indexOf('function onTakeDone'),
    baseApp.indexOf('async function importFiles')
  ) + '; globalThis.onTakeDone = onTakeDone; globalThis.finalizeMultitrackRecording = finalizeMultitrackRecording;';
  vm.runInNewContext(finCode, context);

  return { context, track1, track2, connections, postedMessages, committed, buffers, e };
}

test('setupRecorders arma el grabador primario y crea un nodo extra conectado a la entrada mono correspondiente', () => {
  const env = setupMultitrackEnv();
  const targets = [env.track1, env.track2];
  const active = env.context.setupRecorders(targets, 10.5);

  assert.equal(active.length, 2, 'debe retornar dos grabadores activos');
  // track 1 está en inputChannel 0 y usa e.recNode
  assert.equal(env.e.recordInputChannel, 0);
  // track 2 está en inputChannel 1 y crea un nodo extra conectado a la salida 1 de inputSplit
  const splitConn = env.connections.find((c) => c.from === 'inputSplit' && c.outCh === 1);
  assert.ok(splitConn, 'el nodo extra de guitarra debe conectarse al canal 1 de inputSplit');
  assert.equal(splitConn.dest.name, 'extraRecNode_1');

  // Ambos grabadores deben recibir mensaje cmd: "start" a las 10.5 s
  const startMsgs = env.postedMessages.filter((m) => m.msg.cmd === 'start');
  assert.equal(startMsgs.length, 2);
  assert.equal(startMsgs[0].msg.at, 10.5);
  assert.equal(startMsgs[1].msg.at, 10.5);
});

test('stopRecorders envía cmd: "stop" a todos los grabadores en la misma marca de tiempo', () => {
  const env = setupMultitrackEnv();
  env.context.setupRecorders([env.track1, env.track2], 5.0);
  env.context.stopRecorders({ cmd: 'stop', at: 12.34 });

  const stopMsgs = env.postedMessages.filter((m) => m.msg.cmd === 'stop');
  assert.equal(stopMsgs.length, 2);
  assert.equal(stopMsgs[0].msg.at, 12.34);
  assert.equal(stopMsgs[1].msg.at, 12.34);
});

test('finalizeMultitrackRecording guarda tomas separadas para cada pista en un único commit', () => {
  const env = setupMultitrackEnv();
  const pending = {
    targets: [
      { id: env.track1.id, name: env.track1.name, channel: 0 },
      { id: env.track2.id, name: env.track2.name, channel: 1 }
    ],
    t0: 10,
    stopAt: 14,
    passes: [{ time: 10, beat: 4 }],
    latency: 0.05,
    results: new Map(),
    expected: 2
  };
  env.context.T.pendingRec = pending;

  // Chunk de 48000 muestras para voz y 48000 muestras para guitarra
  const voiceChunk = new Float32Array(48000).fill(0.2);
  const guitarChunk = new Float32Array(48000).fill(0.8);

  env.context.onTakeDone(env.track1.id, { cmd: 'done', first: 10, chunks: [voiceChunk] });
  assert.equal(env.track1.clips.length, 0, 'no finaliza hasta que lleguen todas las pistas');

  env.context.onTakeDone(env.track2.id, { cmd: 'done', first: 10, chunks: [guitarChunk] });

  // Ahora ambas pistas deben tener clips
  assert.equal(env.track1.clips.length, 1, 'Voz debe tener 1 clip');
  assert.equal(env.track2.clips.length, 1, 'Guitarra debe tener 1 clip');

  const voiceClip = env.track1.clips[0];
  const guitarClip = env.track2.clips[0];

  assert.notEqual(voiceClip.bufferId, guitarClip.bufferId, 'cada pista debe tener su propio buffer separado');
  assert.equal(voiceClip.start, 4);
  assert.equal(guitarClip.start, 4);

  const voiceBuf = env.buffers.get(voiceClip.bufferId);
  const guitarBuf = env.buffers.get(guitarClip.bufferId);

  assert.ok(Math.abs(voiceBuf.getChannelData(0)[0] - 0.2) < 1e-6);
  assert.ok(Math.abs(guitarBuf.getChannelData(0)[0] - 0.8) < 1e-6);

  // Debe haber un único commit con ambas pistas
  assert.equal(env.committed.length, 1);
  assert.match(env.committed[0], /grabar pistas \(Voz, Guitarra\)/);
});

test('en la app generada, el botón arm y atajo A no desmarcan otras pistas a menos que se use Alt', () => {
  const appJs = fs.readFileSync(path.join(__dirname, '../ui/app.js'), 'utf8');
  assert.match(appJs, /if \(event\.altKey\)/);
  assert.match(appJs, /track\.arm = !track\.arm;/);
  assert.match(appJs, /REC \$\{armed\} pistas/);
  assert.doesNotMatch(appJs, /status\(rec && message\.first === null/, 'no debe referenciar rec ni message fuera de alcance');
});

test('finalizeMultitrackRecording conserva la toma aunque el primer bloque llegue después de t0 + latency', () => {
  const env = setupMultitrackEnv();
  const pending = {
    targets: [
      { id: env.track1.id, name: env.track1.name, channel: 0 },
      { id: env.track2.id, name: env.track2.name, channel: 1 }
    ],
    t0: 10,
    stopAt: 15,
    passes: [{ time: 10, beat: 0 }],
    latency: 0,
    results: new Map(),
    expected: 2
  };
  env.context.T.pendingRec = pending;

  const chunk1 = new Float32Array(96000).fill(0.3);
  const chunk2 = new Float32Array(96000).fill(0.6);
  // El primer bloque llega 20ms después de t0 con latency=0 (rawOffset negativo)
  env.context.onTakeDone(env.track1.id, { cmd: 'done', first: 10.02, chunks: [chunk1] });
  env.context.onTakeDone(env.track2.id, { cmd: 'done', first: 10.05, chunks: [chunk2] });

  assert.equal(env.track1.clips.length, 1, 'Voz conserva su toma pese a rawOffset negativo');
  assert.equal(env.track2.clips.length, 1, 'Guitarra conserva su toma pese a rawOffset negativo');
  assert.equal(env.track1.clips[0].offset, 0);
  assert.ok(env.track1.clips[0].start > 0);
});

test('achicar la ventana no detiene la grabación ni limita el largo del timeline', () => {
  const baseApp = fs.readFileSync(path.join(__dirname, '../base/app.js'), 'utf8');
  const timelineJs = fs.readFileSync(path.join(__dirname, '../src/controllers/timeline.js'), 'utf8');

  let currentTime = 0;
  let stopped = false;
  let clientWidth = 1400;

  const ctxObj = {
    MIN_BARS: 16,
    clamp: (v, lo, hi) => Math.max(lo, Math.min(hi, v)),
    mod: (a, b) => ((a % b) + b) % b,
    spb: () => 0.5, // 120 BPM
    ui: { pxPerBeat: 14, playBeat: 0, selTrack: 0 },
    project: { bpm: 120, tracks: [{ id: 't1', clips: [] }], cycle: { on: false, start: 0, end: 16 }, drums: { on: false, steps: {} }, metronome: false },
    A: { get ctx() { return { currentTime }; }, strips: new Map(), metro: {}, drumBus: {} },
    document: { hidden: false },
    $: (id) => (id === 'timelineScrollArea' ? { get clientWidth() { return clientWidth; } } : null),
    scheduleAudioClips: () => {},
    scheduleStep: () => {},
    stopTransport: () => { stopped = true; },
    seek: () => {}
  };

  const songSlice = baseApp.slice(baseApp.indexOf('function clipBeats'), baseApp.indexOf('function selectedTrack'));
  const transportSlice = baseApp.slice(baseApp.indexOf('const T = {'), baseApp.indexOf('function playFrom'));
  const timelineSlice = timelineJs.slice(timelineJs.indexOf('const baseSongBeats'), timelineJs.indexOf('function rulerTime'));

  vm.runInNewContext(
    `${songSlice}\n${transportSlice}\n${timelineSlice}\nglobalThis.T = T; globalThis.addSegment = addSegment; globalThis.pump = pump; globalThis.currentBeat = currentBeat; globalThis.songBeats = songBeats;`,
    ctxObj
  );

  // Iniciar grabación con ventana grande y luego achicar ventana drásticamente (p.ej. 320px de área visible)
  ctxObj.T.recording = true;
  ctxObj.T.playing = true;
  ctxObj.T.rec = { beat: 0, t0: 0, passes: [{ time: 0, beat: 0 }] };
  const seg = ctxObj.addSegment(0, 0);
  assert.equal(seg.end, Infinity, 'el tramo de grabación sin ciclo no debe tener tope en songBeats()');

  // Achicar la ventana en plena grabación y avanzar hasta 120 segundos (240 pulsos = compás 61, muy pasado el borde inicial)
  clientWidth = 320;
  for (let t = 0; t <= 120; t += 0.1) {
    currentTime = t;
    ctxObj.pump();
  }

  assert.equal(stopped, false, 'pump() nunca debe detener la grabación al achicar la ventana o pasar el borde visible');
  assert.ok(ctxObj.currentBeat() >= 239, 'el cabezal sigue avanzando más allá del compás 16/60');
  assert.ok(ctxObj.songBeats() > 248, 'songBeats() crece dinámicamente por delante de la grabación aunque la ventana sea pequeña');
});

test('guardar la grabación pregunta el archivo una sola vez', () => {
  const appJs = fs.readFileSync(path.join(__dirname, '../base/app.js'), 'utf8');
  const fn = appJs.slice(appJs.indexOf('async function promptSaveRecording'), appJs.indexOf('async function renderMix'));
  assert.equal((fn.match(/\.pickWav\(/g) || []).length, 1, 'la ventana del archivo se abre una sola vez por guardado');
  assert.match(fn, /pickWav\(\{\s*names:/);

  const main = fs.readFileSync(path.join(__dirname, '../src/controllers/main.cjs'), 'utf8');
  const handler = main.slice(main.indexOf("ipcMain.handle('capzule-save-wav-pick'"), main.indexOf("ipcMain.handle('capzule-save-wav-write'"));
  assert.equal((handler.match(/showSaveDialog/g) || []).length, 1);
  assert.match(handler, /files\.push/);
});
