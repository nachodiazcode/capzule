const { test } = require('node:test');
const assert = require('node:assert/strict');
const { MODEL_FILE, VOCAL_FILE, VOCAL_BYTES, STEMS, SHIFTS, OVERLAP, isAudioName, songTitle, trackName, humanProgress, splitArgs, vocalArgs, ffmpegArgs, orderStems, MAX_SECONDS } = require('../src/models/stem-core.js');

test('el separador pide las seis pistas en float, con dos pasadas y más solape', () => {
  assert.equal(MODEL_FILE, 'htdemucs_6s-27M-v1.0-F32.gguf');
  assert.equal(SHIFTS, 2);
  assert.equal(OVERLAP, 0.5);
  assert.deepEqual(STEMS.map(stem => stem.id), ['vocals', 'guitar', 'piano', 'bass', 'drums', 'other']);
  assert.deepEqual(splitArgs('/m/model.gguf', '/in/song.wav', '/out', 'gpu'), [
    '--model', '/m/model.gguf', '--input', '/in/song.wav', '--out', '/out', '--device', 'gpu', '--float32',
    '--shifts', '2', '--overlap', '0.5', '--seed', '1'
  ]);
  const decoded = ffmpegArgs('/in/a.mp3', '/out/a.wav');
  assert.equal(decoded[decoded.indexOf('-ac') + 1], '2');
  assert.equal(decoded[decoded.indexOf('-ar') + 1], '44100');
  assert.equal(decoded.at(-2), 'pcm_f32le');
  assert.equal(decoded.at(-1), '/out/a.wav');
  assert.equal(MAX_SECONDS, 900);
  assert.equal(VOCAL_FILE, 'mel_band_roformer_kim-0.2B-v1.0-F16.gguf');
  assert.equal(VOCAL_BYTES, 456987072);
  assert.deepEqual(vocalArgs('/m/voz.gguf', '/in/song.wav', '/out/vocal', 'gpu'), [
    '--model', '/m/voz.gguf', '--input', '/in/song.wav', '--out', '/out/vocal', '--device', 'gpu', '--float32', '--stems', 'vocals'
  ]);
});

test('acepta un mp3 y nombra las pistas en español', () => {
  assert.equal(isAudioName('Tema final.MP3'), true);
  assert.equal(isAudioName('notas.txt'), false);
  assert.equal(songTitle('/Users/nacho/Música/Tema final.mp3'), 'Tema final');
  assert.equal(trackName('Voz', 'Tema final.mp3'), 'Voz · Tema final');
  assert.equal(trackName('Batería', 'x'.repeat(80)).length <= 36, true);
});

test('el progreso esconde el registro de Metal y cuenta los tramos', () => {
  assert.equal(humanProgress('ggml_metal_library_compile_pipeline kernel_bin'), '');
  assert.equal(humanProgress('[stems] segment 4/19'), 'Separando, tramo 4 de 19');
  assert.equal(humanProgress('[stems] htdemucs_6s (6 stems, 1 model) on Metal: 30.0 s'), 'Modelo cargado. Empieza la separación.');
  assert.equal(humanProgress('[stems-install] Descargando htdemucs_6s-27M-v1.0-F32.gguf'), 'Descargando htdemucs_6s-27M-v1.0-F32.gguf');
  assert.match(humanProgress('error: no such file'), /no such file/);
});

test('exige las seis pistas y las entrega en el orden de la sesión', () => {
  const ordered = orderStems(['other', 'drums', 'bass', 'vocals', 'piano', 'guitar']);
  assert.deepEqual(ordered.map(stem => stem.label), ['Voz', 'Guitarra', 'Piano', 'Bajo', 'Batería', 'Resto']);
  assert.throws(() => orderStems(['vocals', 'drums']), /Faltan pistas/);
});
