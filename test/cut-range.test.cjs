const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const app = fs.readFileSync(path.join(__dirname, '../base/app.js'), 'utf8');
const slice = app.slice(app.indexOf('function clipBeats'), app.indexOf('function pieceTooSmall'))
  + app.slice(app.indexOf('function pieceTooSmall'), app.indexOf('function splitTracksAt'));

function setup() {
  let n = 0;
  const ctx = {
    spb: () => 0.5,
    nextId: () => `c${++n}`,
    structuredClone: global.structuredClone,
    project: { tracks: [] },
    ui: { sel: new Set() }
  };
  vm.runInNewContext(`${slice}\nglobalThis.cutTimeRange = cutTimeRange; globalThis.clipEnd = clipEnd; globalThis.timeAfterCut = timeAfterCut; globalThis.shiftCycleAfterCut = shiftCycleAfterCut;`, ctx);
  return ctx;
}

function audio(start, dur, offset = 0) {
  return { id: `a${start}`, kind: 'audio', start, dur, offset, bufferId: 'b' };
}

test('cortar un tramo saca ese audio y cierra el hueco', () => {
  const ctx = setup();
  const clip = audio(0, 4, 0);
  const later = audio(10, 1, 0);
  const track = { name: 'Guitarra', clips: [clip, later] };
  ctx.project.tracks = [track];
  assert.equal(ctx.cutTimeRange([track], 2, 4), true);
  assert.equal(track.clips.length, 3);
  assert.equal(clip.dur, 1);
  assert.equal(clip.offset, 0);
  assert.equal(clip.start, 0);
  const right = track.clips[1];
  assert.equal(right.start, 2);
  assert.equal(right.offset, 2);
  assert.equal(right.dur, 2);
  assert.equal(later.start, 8);
});

test('un tramo que cubre una toma entera la borra y acerca lo que sigue', () => {
  const ctx = setup();
  const gone = audio(2, 1, 0.2);
  const after = audio(6, 1, 0);
  const track = { name: 'Voz', clips: [gone, after] };
  ctx.project.tracks = [track];
  ctx.cutTimeRange([track], 1, 5);
  assert.equal(track.clips.length, 1);
  assert.equal(track.clips[0], after);
  assert.equal(after.start, 2);
});

test('cortar el tramo adelanta el minuto en todas las pistas', () => {
  const ctx = setup();
  const guitar = audio(0, 8, 0);
  const drums = audio(0, 8, 0);
  const later = audio(20, 1, 0);
  ctx.project.tracks = [
    { name: 'Guitarra', clips: [guitar] },
    { name: 'Batería', clips: [drums, later] }
  ];
  ctx.project.cycle = { on: true, start: 10, end: 14 };
  assert.equal(ctx.cutTimeRange(ctx.project.tracks, 2, 4), true);
  ctx.shiftCycleAfterCut(2, 4);
  const endOf = (track) => Math.max(...track.clips.map((clip) => ctx.clipEnd(clip)));
  assert.equal(endOf(ctx.project.tracks[0]), 14);
  assert.equal(endOf(ctx.project.tracks[1]), 20);
  assert.equal(later.start, 18);
  assert.equal(ctx.project.cycle.start, 8);
  assert.equal(ctx.project.cycle.end, 12);
  assert.equal(ctx.timeAfterCut(20, 2, 4), 18);
  assert.equal(ctx.timeAfterCut(3, 2, 4), 2);
  assert.equal(ctx.timeAfterCut(1, 2, 4), 1);
});

test('cortar un silencio entre tomas también cierra ese espacio', () => {
  const ctx = setup();
  const first = audio(0, 1, 0);
  const second = audio(8, 1, 0);
  const track = { name: 'Pista', clips: [first, second] };
  ctx.project.tracks = [track];
  assert.equal(ctx.cutTimeRange([track], 4, 6), true);
  assert.equal(first.start, 0);
  assert.equal(second.start, 6);
});
