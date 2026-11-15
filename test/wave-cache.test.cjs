const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');

function extractFunction(source, name) {
  const start = source.indexOf(`function ${name}`);
  if (start < 0) throw new Error(`No está ${name}`);
  let i = source.indexOf('{', start), depth = 0;
  for (; i < source.length; i += 1) {
    if (source[i] === '{') depth += 1;
    else if (source[i] === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error(`No cerró ${name}`);
}

function audio(length, value) {
  const data = new Float32Array(length);
  data.fill(value);
  return { length, numberOfChannels: 1, sampleRate: 48000, getChannelData: () => data };
}

test('la onda se recalcula cuando el buffer crece y el caché era el de una toma corta', () => {
  const source = fs.readFileSync(path.join(__dirname, '../src/controllers/clips.js'), 'utf8');
  const levels = extractFunction(source, 'levelsOf');
  const short = audio(159791, 0.001);
  const full = audio(48000 * 10, 0.4);
  const context = { PEAK_STEP: 256, levelCache: new Map(), buffers: new Map([['b10', short]]) };
  vm.runInNewContext(`${levels}; globalThis.levelsOf = levelsOf;`, context);
  const stale = context.levelsOf('b10', 0);
  assert.equal(stale.peak.length, Math.ceil(short.length / 256));
  assert.ok(stale.peak[10] < 0.01);
  context.buffers.set('b10', full);
  const again = context.levelsOf('b10', 0);
  assert.equal(again.peak.length, Math.ceil(full.length / 256));
  assert.ok(again.peak[100] > 0.3);
});

test('deshacer no reutiliza el id de un buffer que ya existe', () => {
  const source = fs.readFileSync(path.join(__dirname, '../base/app.js'), 'utf8');
  const fn = extractFunction(source, 'loadProjectData');
  const context = {
    project: { nextId: 14, tracks: [], space: {}, cycle: {}, drums: {} },
    newProjectData: () => ({ nextId: 1, tracks: [], space: {}, cycle: {}, drums: { on: false } }),
    defaultFx: () => ({}),
    ui: { sel: new Set(), selTrack: 0 },
    A: null,
    T: { playing: false, recording: false },
    clamp: (v, min, max) => Math.min(max, Math.max(min, v)),
    syncEngine() {},
    refreshAll() {},
    reschedule() {},
  };
  vm.runInNewContext(`${fn}; globalThis.loadProjectData = loadProjectData;`, context);
  context.loadProjectData({ nextId: 10, tracks: [], space: {}, cycle: {}, drums: {} });
  assert.equal(context.project.nextId, 14);
});
