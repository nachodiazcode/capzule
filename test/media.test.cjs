const { test } = require('node:test');
const assert = require('node:assert/strict');
const media = require('../src/models/media-core.js');

test('kindOf separa audio de video por tipo y por extensión', () => {
  assert.equal(media.kindOf({ name: 'Tema.mp3', type: 'audio/mpeg' }), 'audio');
  assert.equal(media.kindOf({ name: 'Tema.MP3', type: '' }), 'audio');
  assert.equal(media.kindOf({ name: 'cover.mp4', type: 'video/mp4' }), 'video');
  assert.equal(media.kindOf({ name: 'cover.MOV', type: '' }), 'video');
  assert.equal(media.kindOf({ name: 'voz.m4a', type: 'audio/x-m4a' }), 'audio');
  assert.equal(media.kindOf({ name: 'toma.webm', type: '' }), 'audio');
  assert.equal(media.kindOf({ name: 'notas.txt', type: 'text/plain' }), '');
  assert.equal(media.isMedia({ name: 'foto.png', type: 'image/png' }), false);
});

test('videoTimeAt respeta inicio, recorte y largo del clip', () => {
  const clip = { videoId: 'v1', start: 4, offset: 10, dur: 20 };
  assert.equal(media.videoTimeAt(clip, 4, 0.5), 10);
  assert.equal(media.videoTimeAt(clip, 8, 0.5), 12);
  assert.equal(media.videoTimeAt(clip, 3.9, 0.5), null);
  assert.equal(media.videoTimeAt(clip, 44, 0.5), null);
  assert.equal(media.videoTimeAt({ start: 0, offset: 0, dur: 5 }, 1, 0.5), null);
});

test('pickVideoClip salta pistas mudas, clips silenciados y respeta el solo', () => {
  const a = { videoId: 'a', start: 0, offset: 0, dur: 100, muted: false };
  const b = { videoId: 'b', start: 0, offset: 0, dur: 100, muted: false };
  const tracks = [{ mute: false, solo: false, clips: [a] }, { mute: false, solo: false, clips: [b] }];
  assert.equal(media.pickVideoClip(tracks, 2, 0.5).clip, a);
  tracks[0].mute = true;
  assert.equal(media.pickVideoClip(tracks, 2, 0.5).clip, b);
  tracks[0].mute = false;
  tracks[1].solo = true;
  assert.equal(media.pickVideoClip(tracks, 2, 0.5).clip, b);
  b.muted = true;
  assert.equal(media.pickVideoClip(tracks, 2, 0.5), null);
  assert.deepEqual([...media.videoIdsIn(tracks)].sort(), ['a', 'b']);
});

test('syncPlan corrige la deriva sin saltos chicos', () => {
  assert.deepEqual(media.syncPlan(10, 10.02, false), { seek: null, rate: 1 });
  assert.deepEqual(media.syncPlan(10, 10.5, false), { seek: 10.5, rate: 1 });
  assert.deepEqual(media.syncPlan(10, 11, true), { seek: 11, rate: 1 });
  const ahead = media.syncPlan(10.1, 10, true);
  assert.equal(ahead.seek, null);
  assert.ok(ahead.rate < 1 && ahead.rate >= 0.92);
  assert.equal(media.clock(125.7), '2:05');
});

test('kindOf reconoce MKV y videoSegments arma la lista exacta de cortes para exportar covers', () => {
  assert.equal(media.kindOf({ name: 'cover_camara.mkv', type: '' }), 'video');
  // 120 BPM => spb = 0.5 s/beat. Clip 1: beat 0..4 (0..2 s, offset 5 s), hueco negro 2..3 s, Clip 2: beat 6..12 (3..6 s, offset 10 s)
  const tracks = [{
    mute: false,
    solo: false,
    clips: [
      { kind: 'audio', videoId: 'vidA', start: 0, offset: 5, dur: 2, muted: false },
      { kind: 'audio', videoId: 'vidA', start: 6, offset: 10, dur: 3, muted: false }
    ]
  }];
  const segs = media.videoSegments(tracks, 6, 0.5);
  assert.equal(segs.length, 3);
  assert.equal(segs[0].kind, 'video');
  assert.equal(segs[0].videoId, 'vidA');
  assert.ok(Math.abs(segs[0].sourceStart - 5) < 1e-6);
  assert.ok(Math.abs(segs[0].dur - 2) < 1e-6);
  assert.equal(segs[1].kind, 'black');
  assert.ok(Math.abs(segs[1].dur - 1) < 1e-6);
  assert.equal(segs[2].kind, 'video');
  assert.ok(Math.abs(segs[2].sourceStart - 10) < 1e-6);
  assert.ok(Math.abs(segs[2].dur - 3) < 1e-6);
});

