const { test } = require('node:test');
const assert = require('node:assert/strict');
const { buildRequest, MODELS, clampDuration } = require('../src/models/artisan-core.js');

test('una canción con voz pide una toma seca en español y el modelo que cabe en el M1', () => {
  const request = buildRequest({ caption: 'balada con guitarra', lyrics: '[Chorus]\nhola', bpm: 92, duration: 45, language: 'es', instrumental: 'no', seed: 7 });
  assert.equal(request.lm_model, MODELS.lm);
  assert.equal(request.synth_model, MODELS.synth);
  assert.match(request.lm_model, /\.gguf$/);
  assert.match(request.synth_model, /\.gguf$/);
  assert.equal(request.output_format, 'wav24');
  assert.equal(request.solver, 'euler');
  assert.equal(request.inference_steps, 8);
  assert.equal(request.shift, 3);
  assert.equal(request.vocal_language, 'es');
  assert.equal(request.bpm, 92);
  assert.equal(request.duration, 45);
  assert.equal(request.seed, 7);
  assert.match(request.caption, /single dry lead vocal/);
  assert.match(request.caption, /canto en español/);
  assert.match(request.caption, /balada con guitarra/);
  assert.equal(request.lyrics, '[Chorus]\nhola');
  assert.equal(request.timesignature, '4');
  assert.equal(request.use_cot_caption, false);
  assert.equal(request.lm_temperature, 0.7);
  assert.equal(request.task_type, 'text2music');
});

test('sin letra no deja al modelo inventar, y el tempo vacío queda libre', () => {
  const request = buildRequest({ caption: 'indie rock, guitarras', language: 'es' });
  assert.match(request.lyrics, /\[Verso\]/);
  assert.match(request.lyrics, /\[Estribillo\]/);
  assert.doesNotMatch(request.lyrics, /indie rock/);
  assert.equal(request.bpm, 0);
  assert.equal(request.use_cot_caption, false);
  assert.match(request.caption, /indie rock, guitarras/);
});

test('una letra suelta se parte en verso y estribillo', () => {
  const request = buildRequest({ lyrics: 'primera línea\nsegunda línea\ntercera línea', language: 'es', instrumental: 'no' });
  assert.match(request.lyrics, /^\[Verso\]\nprimera línea\nsegunda línea/);
  assert.match(request.lyrics, /\[Estribillo\]\ntercera línea$/);
});

test('instrumental apaga la voz y la duración queda entre 30 y 120 segundos', () => {
  const request = buildRequest({ caption: 'solo piano', instrumental: 'yes', duration: 400, bpm: 10 });
  assert.equal(request.lyrics, '[Instrumental]');
  assert.equal(request.vocal_language, '');
  assert.match(request.caption, /no vocals/);
  assert.equal(request.duration, 120);
  assert.equal(request.bpm, 0);
  assert.equal(clampDuration('no'), 30);
  assert.equal(clampDuration(10), 30);
});
