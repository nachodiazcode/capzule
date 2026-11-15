const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');

function extractFunction(source, name) {
  const start = source.indexOf(`function ${name}`);
  if (start < 0) throw new Error(`No está ${name}`);
  let i = source.indexOf('{', start), depth = 0;
  for (; i < source.length; i += 1) {
    const ch = source[i];
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error(`No cerró ${name}`);
}

function loadUndo() {
  const source = fs.readFileSync(path.join(__dirname, '../ui/app.js'), 'utf8');
  const calls = {sync: 0, refresh: 0, status: ''};
  const context = {
    calls,
    project: null,
    undoHistory: null,
    A: {live: true},
    ui: {sel: new Set(), selTrack: 1},
    T: {playing: false, recording: false},
    newProjectData: () => ({space: {}, cycle: {}, drums: {on: false}, tracks: []}),
    defaultFx: () => ({eq: []}),
    clamp: (v, min, max) => Math.min(max, Math.max(min, v)),
    syncEngine() { calls.sync += 1; },
    refreshAll() { calls.refresh += 1; },
    reschedule() {},
    scheduleSave() {},
    status(message) { calls.status = message; },
  };
  vm.runInNewContext(`${extractFunction(source, 'undoRedo')}\n${extractFunction(source, 'loadProjectData')}\nglobalThis.api={undoRedo,loadProjectData};`, context);
  return {api: context.api, context, calls};
}

test('⌘Z que quita una pista deja encendida la escucha de las que siguen', () => {
  const {api, context, calls} = loadUndo();
  const guitar = {id: 'g', name: 'Guitarra', monitor: true, fx: {eq: [1]}};
  const extra = {id: 'n', name: 'Pista 2', monitor: false, fx: {}};
  context.project = {tracks: [guitar, extra], space: {}, cycle: {}, drums: {on: false}};
  context.undoHistory = {
    undo: [{snap: JSON.stringify({tracks: [guitar], space: {}, cycle: {}, drums: {on: false}}), label: 'agregar pista'}],
    redo: [],
    last: JSON.stringify(context.project),
  };
  api.undoRedo(false);
  assert.equal(context.project.tracks.length, 1);
  assert.equal(context.project.tracks[0].id, 'g');
  assert.equal(context.project.tracks[0].monitor, true);
  assert.equal(calls.sync, 1);
  assert.match(calls.status, /agregar pista/);
});

test('abrir una sesión no enciende el monitoreo guardado', () => {
  const {api, context} = loadUndo();
  context.project = {tracks: [], space: {}, cycle: {}, drums: {on: false}};
  api.loadProjectData({tracks: [{id: 'g', name: 'Guitarra', monitor: true, fx: {}}], space: {}, cycle: {}, drums: {}});
  assert.equal(context.project.tracks[0].monitor, false);
});
