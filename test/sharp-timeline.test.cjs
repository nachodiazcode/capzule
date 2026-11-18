const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const clips = fs.readFileSync(path.join(__dirname, '../src/controllers/clips.js'), 'utf8');
const timeline = fs.readFileSync(path.join(__dirname, '../src/controllers/timeline.js'), 'utf8');
const slice = clips.slice(clips.indexOf('function sharpSlice'), clips.indexOf('function arrangeView'));
const heightFn = timeline.slice(timeline.indexOf('function clampTrackHeight'), timeline.indexOf('function applyTrackHeight'));

const ctx = {};
vm.runInNewContext(`${slice}\n${heightFn}\nglobalThis.sharpSlice=sharpSlice;globalThis.sliceCoversView=sliceCoversView;globalThis.clampTrackHeight=clampTrackHeight;`, ctx);

test('una onda corta se dibuja entera y nítida', () => {
  const slice = ctx.sharpSlice(1000, 0, 0, 800, 2);
  assert.equal(slice.origin, 0);
  assert.equal(slice.sliceW, 1000);
  assert.equal(slice.paintRatio, 2);
  assert.ok(slice.sliceW * slice.paintRatio <= 7680);
  assert.equal(ctx.sliceCoversView(slice, 0, 1000, 0, 800), true);
});

test('una onda larga se recorta a la vista sin pasar de 7680 px de dispositivo', () => {
  const slice = ctx.sharpSlice(20000, 0, 5000, 1200, 2);
  assert.ok(slice.origin > 0 && slice.origin < 5000);
  assert.ok(slice.origin + slice.sliceW > 6200);
  assert.ok(slice.sliceW < 20000);
  assert.ok(slice.sliceW * slice.paintRatio <= 7680.01);
  assert.equal(ctx.sliceCoversView(slice, 0, 20000, 5000, 1200), true);
  assert.equal(ctx.sliceCoversView(slice, 0, 20000, slice.origin + slice.sliceW + 400, 200), false);
});

test('el alto de pista se queda entre 52 y 140 y el valor por defecto es 104', () => {
  assert.equal(ctx.clampTrackHeight(104), 104);
  assert.equal(ctx.clampTrackHeight(40), 52);
  assert.equal(ctx.clampTrackHeight(180), 140);
  assert.equal(ctx.clampTrackHeight(72.4), 72);
  assert.equal(ctx.clampTrackHeight('no'), 104);
});

const followSrc = timeline.slice(timeline.indexOf('function followScrollDecision'), timeline.indexOf('// Motor visual'));
vm.runInNewContext(`${followSrc}\nglobalThis.followScrollDecision=followScrollDecision;`, ctx);

test('al mover el scroll durante la reproducción la vista no salta de vuelta', () => {
  const parked = ctx.followScrollDecision({ follow: true, holdUntil: 0 }, 1000, 2000, 0, 1000, true);
  assert.equal(parked.follow, false);
  assert.equal(parked.scrollLeft, null);
  const still = ctx.followScrollDecision(parked, 1200, 2100, 800, 1000, false);
  assert.equal(still.follow, false);
  assert.equal(still.scrollLeft, null);
});

test('si nadie mueve la vista el cabezal sigue pasando de página', () => {
  const page = ctx.followScrollDecision({ follow: true, holdUntil: 0 }, 1000, 980, 0, 1000, false);
  assert.equal(page.follow, true);
  assert.equal(page.scrollLeft, 980 - 50);
  const held = ctx.followScrollDecision({ follow: true, holdUntil: 0 }, 1000, 400, 0, 1000, false);
  assert.equal(held.scrollLeft, null);
});

test('la regla y las ondas ya no estiran un bitmap de 8192', () => {
  const wave = clips.slice(clips.indexOf('drawWave=function'), clips.indexOf('function refreshVisibleWaves'));
  const ruler = timeline.slice(timeline.indexOf('drawRuler=function'), timeline.indexOf('function paintSongEnd'));
  assert.equal(wave.includes('MAX_CANVAS_PX'), false);
  assert.equal(wave.includes('sharpSlice'), true);
  assert.equal(ruler.includes('8192'), false);
  assert.equal(ruler.includes('rulerPaint'), true);
  assert.equal(ruler.includes('paintSongEnd'), true);
});
