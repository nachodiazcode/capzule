const { test } = require('node:test');
const assert = require('node:assert/strict');
const smartMix = require('../src/models/smart-mix-core.js');

function synthSignal(sr, seconds, fn) {
  const n = Math.floor(sr * seconds);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i += 1) out[i] = fn(i / sr, i);
  return out;
}

test('Mezcla Inteligente detecta estilo Cantautor en sesión íntima voz + guitarra acústica y cuida la voz sin saturación', () => {
  const sr = 48000;
  // Voz suave (-26 dBFS) con algo de barro en 320 Hz
  const vSamples = synthSignal(sr, 4, (t) => {
    const env = 0.5 + 0.5 * Math.sin(t * Math.PI * 1.5);
    return env * (0.04 * Math.sin(2 * Math.PI * 220 * t) + 0.045 * Math.sin(2 * Math.PI * 330 * t) + 0.015 * Math.sin(2 * Math.PI * 1200 * t));
  });
  // Guitarra acústica rasgueada con transientes cada 0.35 s
  const gSamples = synthSignal(sr, 4, (t) => {
    const hit = Math.exp(-((t % 0.35) * 14));
    return hit * (0.18 * Math.sin(2 * Math.PI * 196 * t) + 0.12 * Math.sin(2 * Math.PI * 392 * t) + 0.08 * Math.sin(2 * Math.PI * 3200 * t));
  });

  const tracks = [
    { id: 't1', name: 'Voz Principal', mute: false, volumeDb: 0, pan: 0, fx: { driveOn: true, eq: [0, 0, 0, 0, 0, 0, 0] } },
    { id: 't2', name: 'Guitarra Acústica', mute: false, volumeDb: 0, pan: 0, fx: { driveOn: false, eq: [0, 0, 0, 0, 0, 0, 0] } }
  ];

  const a1 = { ...smartMix.analyzeTrackAudio(vSamples, sr, { name: tracks[0].name }), trackId: 't1' };
  const a2 = { ...smartMix.analyzeTrackAudio(gSamples, sr, { name: tracks[1].name }), trackId: 't2' };

  assert.equal(a1.role, 'voz');
  assert.equal(a2.role, 'guitarra_acustica');

  const plan = smartMix.buildSmartMixPlan(tracks, [a1, a2], { bpm: 96, drumsOn: false });
  assert.ok(['cantautor', 'balada_pop'].includes(plan.style.id), `Estilo inesperado: ${plan.style.id}`);

  const vPlan = plan.tracks.find((p) => p.trackId === 't1');
  const gPlan = plan.tracks.find((p) => p.trackId === 't2');

  // Gain staging sube la voz baja hacia -18 dBFS
  assert.ok(vPlan.fx.trim > 3, `Trim vocal esperado positivo, fue ${vPlan.fx.trim}`);
  // Regla de oro: jamás saturar la voz
  assert.equal(vPlan.fx.driveOn, false);
  // Voz al centro, guitarra ligeramente desplazada y con hueco en 2.5 kHz para la voz
  assert.equal(vPlan.pan, 0);
  assert.ok(Math.abs(gPlan.pan) > 0);
  assert.ok(gPlan.fx.eq[4] < 0, 'La guitarra debe abrir hueco en 2.5 kHz para la voz principal');

  const applied = smartMix.applySmartMixPlan({ tracks, space: {}, masterDb: 0 }, plan);
  assert.equal(applied, 2);
  assert.equal(tracks[0].fx.driveOn, false);
});

test('Mezcla Inteligente detecta Hard Rock con guitarras eléctricas saturadas + batería + bajo y abre las guitarras L/R', () => {
  const sr = 48000;
  // Guitarra eléctrica comprimida/distorsionada (bajo factor de cresta)
  const elec = synthSignal(sr, 3, (t) => Math.tanh(4 * Math.sin(2 * Math.PI * 164.8 * t) + 2 * Math.sin(2 * Math.PI * 1800 * t)) * 0.25);
  const bass = synthSignal(sr, 3, (t) => 0.3 * Math.sin(2 * Math.PI * 65.4 * t) + 0.05 * Math.sin(2 * Math.PI * 130.8 * t));
  const drums = synthSignal(sr, 3, (t) => {
    const hit = Math.exp(-((t % 0.25) * 35));
    return hit * (0.45 * Math.sin(2 * Math.PI * 60 * t) + 0.25 * Math.sin(2 * Math.PI * 5200 * t));
  });
  const vocal = synthSignal(sr, 3, (t) => (0.5 + 0.4 * Math.sin(t * 4)) * 0.12 * Math.sin(2 * Math.PI * 440 * t));

  const tracks = [
    { id: 'v', name: 'Voz', mute: false, fx: {} },
    { id: 'g1', name: 'Guitarra Eléctrica 1', mute: false, fx: {} },
    { id: 'g2', name: 'Guitarra Eléctrica 2', mute: false, fx: {} },
    { id: 'b', name: 'Pista 4', mute: false, fx: {} }, // sin nombre: debe inferir 'bajo' por sus graves!
    { id: 'd', name: 'Batería', mute: false, fx: {} }
  ];

  const analyses = [
    { ...smartMix.analyzeTrackAudio(vocal, sr, { name: 'Voz' }), trackId: 'v' },
    { ...smartMix.analyzeTrackAudio(elec, sr, { name: 'Guitarra Eléctrica 1', hasAmpRig: true }), trackId: 'g1', hasHighGain: true },
    { ...smartMix.analyzeTrackAudio(elec, sr, { name: 'Guitarra Eléctrica 2', hasAmpRig: true }), trackId: 'g2', hasHighGain: true },
    { ...smartMix.analyzeTrackAudio(bass, sr, { name: 'Pista 4' }), trackId: 'b' },
    { ...smartMix.analyzeTrackAudio(drums, sr, { name: 'Batería' }), trackId: 'd' }
  ];

  assert.equal(analyses[3].role, 'bajo', 'Debe reconocer el bajo por su espectro subgrave incluso llamado "Pista 4"');

  const plan = smartMix.buildSmartMixPlan(tracks, analyses, { bpm: 132, drumsOn: true });
  assert.equal(plan.style.id, 'hard_rock');

  const g1 = plan.tracks.find((p) => p.trackId === 'g1');
  const g2 = plan.tracks.find((p) => p.trackId === 'g2');
  const bPlan = plan.tracks.find((p) => p.trackId === 'b');
  assert.ok(g1.pan < -0.4 && g2.pan > 0.4, `Guitarras deben abrirse en estéreo simétrico: ${g1.pan} / ${g2.pan}`);
  assert.equal(bPlan.pan, 0);
  assert.equal(bPlan.fx.reverbSend, 0, 'El bajo se mantiene seco de reverb para no embarrar graves');
});
