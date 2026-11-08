const { test } = require('node:test');
const assert = require('node:assert/strict');
const { findBreaths } = require('../src/models/breath-core.js');

function render(rate, seconds, draw) {
  const n = Math.floor(rate * seconds);
  const x = new Float32Array(n);
  let seed = 17;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 * 2 - 1; };
  for (let i = 0; i < n; i++) x[i] = draw(i / rate, rnd);
  return x;
}

test('separa un soplido bajo que viene antes del canto', () => {
  const rate = 16000;
  const x = render(rate, 1.2, (t, rnd) => t >= 0.25 && t < 0.45 ? rnd() * 0.06 : t >= 0.5 && t < 1.05 ? Math.sin(2 * Math.PI * 220 * t) * 0.4 : 0);
  const found = findBreaths(x, rate);
  assert.equal(found.length, 1);
  assert.ok(found[0].from > 0.18 && found[0].from < 0.35, `from ${found[0].from}`);
  assert.ok(found[0].to > 0.4 && found[0].to < 0.55, `to ${found[0].to}`);
});

test('no corta el canto ni una ese entre dos vocales', () => {
  const rate = 16000;
  const sung = render(rate, 0.8, t => Math.sin(2 * Math.PI * 196 * t) * 0.35);
  assert.deepEqual(findBreaths(sung, rate), []);
  const word = render(rate, 0.7, (t, rnd) => {
    if (t < 0.22 || t >= 0.32) return Math.sin(2 * Math.PI * 220 * t) * 0.35;
    return rnd() * 0.22;
  });
  assert.deepEqual(findBreaths(word, rate), []);
});

test('encuentra los dos respiros de una frase y deja afuera un ruido largo', () => {
  const rate = 16000;
  const phrase = (t, rnd) => {
    const breath = (t >= 0.1 && t < 0.28) || (t >= 0.85 && t < 1.05);
    const note = (t >= 0.32 && t < 0.75) || (t >= 1.1 && t < 1.5);
    if (breath) return rnd() * 0.05;
    if (note) return Math.sin(2 * Math.PI * 247 * t) * 0.4;
    return 0;
  };
  const found = findBreaths(render(rate, 1.7, phrase), rate);
  assert.equal(found.length, 2);
  assert.deepEqual(findBreaths(render(rate, 1.5, (_t, rnd) => rnd() * 0.2), rate), []);
});
