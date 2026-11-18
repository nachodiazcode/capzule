const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const recent = require('../src/controllers/recent-main.cjs');

test('addEntries pone arriba lo recién abierto, sin repetidos y con un máximo', () => {
  let list = recent.addEntries([], ['/m/a.wav', '/m/b.mid'], 1);
  assert.deepEqual(list.map(e => e.path), ['/m/a.wav', '/m/b.mid']);
  list = recent.addEntries(list, ['/m/b.mid'], 2);
  assert.deepEqual(list.map(e => e.path), ['/m/b.mid', '/m/a.wav']);
  assert.equal(list[0].at, 2);
  for (let i = 0; i < 15; i++) list = recent.addEntries(list, [`/m/t${i}.mp3`], 10 + i);
  assert.equal(list.length, recent.LIMIT);
  assert.equal(list[0].path, '/m/t14.mp3');
});

test('solo acepta rutas absolutas de audio, MIDI o video', () => {
  assert.equal(recent.accepts('/m/toma.WAV'), true);
  assert.equal(recent.accepts('/m/cover.mov'), true);
  assert.equal(recent.accepts('/m/tema.midi'), true);
  assert.equal(recent.accepts('m/toma.wav'), false);
  assert.equal(recent.accepts('/m/notas.txt'), false);
  assert.equal(recent.accepts(42), false);
  assert.deepEqual(recent.clean([{ path: '/m/a.wav' }, { path: '/m/a.wav' }, { path: '../x.wav' }, null, { path: '/m/b.pdf' }]).map(e => e.path), ['/m/a.wav']);
  assert.equal(recent.typeOf('/m/cover.MOV'), 'video/quicktime');
  assert.equal(recent.typeOf('/m/tema.mid'), 'audio/midi');
});

test('labels distingue archivos con el mismo nombre por su carpeta', () => {
  assert.deepEqual(recent.labels([{ path: '/a/Voz/toma.wav' }, { path: '/a/Coros/toma.wav' }, { path: '/a/bajo.wav' }]), ['toma.wav — Voz', 'toma.wav — Coros', 'bajo.wav']);
});

test('el menú y el protocolo solo usan archivos de la lista que siguen en el disco', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'capzule-recent-'));
  try {
    const song = path.join(dir, 'tema.wav');
    const gone = path.join(dir, 'borrado.wav');
    const other = path.join(dir, 'ajeno.wav');
    fs.writeFileSync(song, 'RIFF1234');
    fs.writeFileSync(gone, 'RIFF');
    fs.writeFileSync(other, 'RIFF');
    const handlers = {};
    const webContents = {};
    let changes = 0;
    const api = recent({
      ipcMain: { handle: (name, fn) => { handlers[name] = fn; } },
      app: { getPath: () => dir },
      getWindow: () => ({ webContents }),
      onChange: () => { changes += 1; }
    });
    const event = { sender: webContents, senderFrame: { url: 'capzule://studio/' } };
    assert.throws(() => handlers['capzule-recent-add']({ sender: {}, senderFrame: { url: 'https://x' } }, [song]), /no autorizado/);
    assert.equal(handlers['capzule-recent-add'](event, [gone, song, path.join(dir, 'falta.wav'), '/etc/passwd']), 2);
    assert.equal(changes, 1);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'recent-files.json'), 'utf8')).map(e => e.path), [gone, song]);

    fs.unlinkSync(gone);
    const opened = [];
    const items = api.menu(file => opened.push(file));
    assert.deepEqual(items.map(i => i.label), ['tema.wav', undefined, 'Borrar menú']);
    items[0].click();
    assert.deepEqual(opened, [song]);

    const url = file => new URL(`capzule://studio/recent-file?path=${encodeURIComponent(file)}`);
    const ok = await api.serve(url(song));
    assert.equal(ok.status, 200);
    assert.equal(ok.headers.get('Content-Type'), 'audio/wav');
    assert.equal(await ok.text(), 'RIFF1234');
    assert.equal((await api.serve(url(other))).status, 404);
    assert.equal((await api.serve(url(gone))).status, 404);
    assert.deepEqual(api.list().map(e => e.path), [song]);

    items[2].click();
    assert.deepEqual(api.list(), []);
    assert.deepEqual(api.menu(() => {}).map(i => [i.label, i.enabled]), [['Sin archivos recientes', false], [undefined, undefined], ['Borrar menú', false]]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
