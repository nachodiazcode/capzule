const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const stemCore = require('../src/models/stem-core.js');

test('shouldPromptAudioDrop detecta WAV, MP3 y M4A para preguntar dividir vs solo escuchar, e ignora videos', () => {
  assert.equal(stemCore.isPromptAudioFile({ name: 'cancion.mp3', type: 'audio/mpeg' }), true);
  assert.equal(stemCore.isPromptAudioFile({ name: 'mezcla_final.WAV', type: '' }), true);
  assert.equal(stemCore.isPromptAudioFile({ name: 'amor-violento-guitarra.m4a', type: 'audio/x-m4a' }), true);
  assert.equal(stemCore.isPromptAudioFile({ name: 'nota-de-voz.M4A', type: '' }), true);
  assert.equal(stemCore.isPromptAudioFile({ name: 'cover.mp4', type: 'video/mp4' }), false);
  assert.equal(stemCore.isPromptAudioFile({ name: 'cover.mov', type: 'video/quicktime' }), false);

  assert.equal(stemCore.shouldPromptAudioDrop([{ name: 'backing.mp3', type: 'audio/mpeg' }]), true);
  assert.equal(stemCore.shouldPromptAudioDrop([{ name: 'backing.wav', type: 'audio/wav' }]), true);
  assert.equal(stemCore.shouldPromptAudioDrop([{ name: 'amor-violento-guitarra.m4a', type: '' }]), true);
  assert.equal(stemCore.shouldPromptAudioDrop([{ name: 'cover.mp4', type: 'video/mp4' }]), false);
  assert.equal(stemCore.shouldPromptAudioDrop([]), false);
});

test('stems.js incluye la pregunta exacta y ejecuta escuchar o dividir según la elección del usuario', async () => {
  const code = fs.readFileSync(path.join(__dirname, '..', 'src', 'controllers', 'stems.js'), 'utf8');
  assert.ok(
    code.includes('¿Quieres dividir la pista o quieres colocarla solo para escucharla?'),
    'Debe mostrar la pregunta exacta solicitada por el usuario'
  );

  let importedCalls = [];
  let separatedCalls = [];
  let nextChoice = 'listen';

  const sandbox = {
    CapzuleStem: stemCore,
    CapzuleMedia: { kindOf: (f) => (/\.mp4$/i.test(f.name) ? 'video' : 'audio') },
    T: { recording: false },
    window: { addEventListener() {}, capzuleStems: { run: async () => ({ stems: [] }) } },
    document: {
      getElementById: () => null,
      createElement: () => ({
        addEventListener() {},
        querySelector: () => ({ textContent: '' }),
        showModal() {}
      }),
      body: { appendChild() {} }
    },
    escapeHtml: (s) => String(s),
    status() {},
    importFiles: async (files, idx, beat) => { importedCalls.push({ files, idx, beat }); },
    Promise,
    setTimeout
  };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);

  // Sobrescribir el diálogo interactivo en el sandbox para simular clic del usuario
  sandbox.askAudioDropChoice = async () => nextChoice;
  sandbox.separateFiles = async (files, mode) => { separatedCalls.push({ files, mode }); };

  // 1) Usuario elige «Colocarla solo para escucharla»
  nextChoice = 'listen';
  await sandbox.handleDroppedFiles([{ name: 'pista.wav', type: 'audio/wav' }], 1, 8);
  assert.equal(importedCalls.length, 1);
  assert.equal(importedCalls[0].idx, 1);
  assert.equal(importedCalls[0].beat, 8);
  assert.equal(separatedCalls.length, 0);

  // 2) Usuario elige «Dividir la pista»
  nextChoice = 'separate';
  await sandbox.handleDroppedFiles([{ name: 'cancion.mp3', type: 'audio/mpeg' }], 0, 0);
  assert.equal(separatedCalls.length, 1);
  assert.equal(separatedCalls[0].files[0].name, 'cancion.mp3');

  // 3) Un archivo de video pasa directo a importFiles (donde media.js lo captura como cover) sin preguntar stems
  nextChoice = 'cancel';
  await sandbox.handleDroppedFiles([{ name: 'mi_cover.mp4', type: 'video/mp4' }], 0, 4);
  assert.equal(importedCalls.length, 2);
  assert.equal(importedCalls[1].files[0].name, 'mi_cover.mp4');
});
