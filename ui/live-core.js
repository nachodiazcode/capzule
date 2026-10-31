// Live Session: perfiles de cámara para un hub USB caliente, filtros de luz y el título del cover.
(function (root) {
  'use strict';

  const AUDIO_BITS = 256000;
  const PROFILES = Object.freeze([
    Object.freeze({ id: 'hub', name: 'Estable', detail: '540p · 24 fps', width: 960, height: 540, fps: 24, bits: 6000000 }),
    Object.freeze({ id: 'cover', name: 'Nítida', detail: '720p · 24 fps', width: 1280, height: 720, fps: 24, bits: 10000000 })
  ]);

  // Tres looks, no un catálogo. Suave es el de cámara: piel pareja y luz de frente, sin deformar la cara.
  const FILTERS = Object.freeze([
    Object.freeze({ id: 'natural', name: 'Natural', brightness: 1.08, contrast: 1.02, saturate: 1, sepia: 0.02, hue: 0, vignette: 0.08, smooth: 0, blur: 0, swatch: Object.freeze(['#f4efe8', '#b9a496']), key: Object.freeze({ x: 0.5, y: 0.2, r: 0.82, color: Object.freeze([255, 248, 240]), alpha: 0.14 }) }),
    Object.freeze({ id: 'soft', name: 'Suave', brightness: 1.18, contrast: 0.92, saturate: 0.96, sepia: 0.05, hue: 3, vignette: 0.06, smooth: 0.32, blur: 0.012, swatch: Object.freeze(['#ffe7dc', '#e2ad9b']), key: Object.freeze({ x: 0.5, y: 0.26, r: 0.74, color: Object.freeze([255, 238, 226]), alpha: 0.3 }) }),
    Object.freeze({ id: 'warm', name: 'Cálido', brightness: 1.1, contrast: 1, saturate: 1.05, sepia: 0.12, hue: 6, vignette: 0.16, smooth: 0.1, blur: 0.008, swatch: Object.freeze(['#ffd7a8', '#d4844a']), key: Object.freeze({ x: 0.34, y: 0.28, r: 0.68, color: Object.freeze([255, 190, 120]), alpha: 0.24 }) })
  ]);
  const FILTER_ALIASES = Object.freeze({
    off: 'natural', window: 'natural',
    studio: 'soft', stage: 'soft', darkroom: 'soft',
    gold: 'warm'
  });

  const FONTS = Object.freeze([
    Object.freeze({ id: 'bebas', name: 'Cartel', family: 'Capzule Bebas', file: 'assets/fonts/bebas-neue.woff2' }),
    Object.freeze({ id: 'playfair', name: 'Serif', family: 'Capzule Playfair', file: 'assets/fonts/playfair-display.woff2' }),
    Object.freeze({ id: 'oswald', name: 'Compacta', family: 'Capzule Oswald', file: 'assets/fonts/oswald.woff2' }),
    Object.freeze({ id: 'outfit', name: 'Limpia', family: 'Capzule Outfit', file: 'assets/fonts/outfit.woff2' })
  ]);

  function clamp(value, min, max) {
    const n = Number(value);
    if (!Number.isFinite(n)) return min;
    return Math.min(max, Math.max(min, n));
  }

  function byId(list, id) {
    return list.find(item => item.id === id) || list[0];
  }

  function profileById(id) { return byId(PROFILES, id === 'sharp' ? 'cover' : id); }
  function filterById(id) { return byId(FILTERS, FILTER_ALIASES[id] || id); }
  function fontById(id) { return byId(FONTS, id); }

  function cssFilter(filter, exposure) {
    const grade = typeof filter === 'string' ? filterById(filter) : filter;
    const lift = clamp(exposure, -1, 1);
    const brightness = clamp(grade.brightness * (1 + lift * 0.55), 0.4, 2.2);
    const contrast = clamp(grade.contrast, 0.5, 1.4);
    const saturate = clamp(grade.saturate, 0, 2);
    const sepia = clamp(grade.sepia, 0, 1);
    const hue = clamp(grade.hue, -30, 30);
    return `brightness(${brightness.toFixed(3)}) contrast(${contrast.toFixed(3)}) saturate(${saturate.toFixed(3)}) sepia(${sepia.toFixed(3)}) hue-rotate(${hue}deg)`;
  }

  function exposureLabel(exposure) {
    const n = Math.round(clamp(exposure, -1, 1) * 100);
    return n > 0 ? `+${n}` : String(n);
  }

  function cameraConstraints(profileId, deviceId, strict = true) {
    const profile = profileById(profileId);
    const video = {
      width: strict ? { ideal: profile.width, max: profile.width } : { ideal: profile.width },
      height: strict ? { ideal: profile.height, max: profile.height } : { ideal: profile.height },
      frameRate: strict ? { ideal: profile.fps, max: profile.fps } : { ideal: profile.fps },
      aspectRatio: { ideal: 16 / 9 }
    };
    if (deviceId) video.deviceId = { exact: deviceId };
    return { audio: false, video };
  }

  function micConstraints(deviceId, reduceNoise) {
    const audio = {
      echoCancellation: !!reduceNoise,
      noiseSuppression: !!reduceNoise,
      autoGainControl: false,
      channelCount: { ideal: reduceNoise ? 1 : 2 }
    };
    if (deviceId) audio.deviceId = { exact: deviceId };
    return { audio, video: false };
  }

  function cameraScore(label) {
    const name = String(label || '').toLowerCase();
    if (/iphone|continuity|continuidad/.test(name)) return 30;
    if (/facetime|macbook|integrada|built-in|isight/.test(name)) return 5;
    return 10;
  }

  function preferCamera(devices) {
    const cameras = (devices || []).filter(device => device && device.kind === 'videoinput');
    return cameras.slice().sort((a, b) => cameraScore(b.label) - cameraScore(a.label) || String(a.label || '').localeCompare(String(b.label || ''), 'es'))[0] || null;
  }

  function frameRect(srcW, srcH, dstW, dstH, fit) {
    if (!(srcW > 0 && srcH > 0 && dstW > 0 && dstH > 0)) return { x: 0, y: 0, w: dstW || 0, h: dstH || 0 };
    const scale = (fit === 'contain' ? Math.min : Math.max)(dstW / srcW, dstH / srcH);
    const w = srcW * scale;
    const h = srcH * scale;
    return { x: (dstW - w) / 2, y: (dstH - h) / 2, w, h };
  }

  function wrapWords(text, size, maxWidth, measure) {
    const words = String(text || '').split(/\s+/).filter(Boolean);
    const lines = [];
    let current = '';
    for (const word of words) {
      const next = current ? `${current} ${word}` : word;
      if (current && measure(next, size) > maxWidth) {
        lines.push(current);
        current = word;
      } else current = next;
    }
    if (current) lines.push(current);
    return lines;
  }

  function layoutTitle({ title, artist, width, place, measure }) {
    const text = String(title || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    const who = String(artist || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!text && !who) return null;
    if (!(width > 0) || typeof measure !== 'function') throw Error('Falta el ancho del cuadro');
    const maxWidth = width * 0.86;
    let size = Math.round(width * (place === 'center' ? 0.09 : 0.072));
    const min = Math.max(16, Math.round(width * 0.034));
    let lines = wrapWords(text, size, maxWidth, measure);
    while (size > min && (lines.length > 2 || lines.some(line => measure(line, size) > maxWidth))) {
      size -= 2;
      lines = wrapWords(text, size, maxWidth, measure);
    }
    if (lines.length > 2) lines = [lines[0], lines.slice(1).join(' ')];
    return {
      lines: lines.filter(Boolean),
      artist: who,
      size,
      artistSize: Math.max(12, Math.round(size * 0.42)),
      place: place === 'center' ? 'center' : 'bottom',
      maxWidth
    };
  }

  function fileName(title, ext) {
    const clean = String(title || 'Live Session').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
    const suffix = ext === 'webm' ? 'webm' : 'mp4';
    return `Capzule ${clean || 'Live Session'}.${suffix}`;
  }

  function clock(seconds) {
    const total = Math.max(0, Math.floor(Number(seconds) || 0));
    const minutes = Math.floor(total / 60);
    return `${minutes}:${String(total % 60).padStart(2, '0')}`;
  }

  function gain(value) { return clamp(value, 0, 1.5); }

  function stalled(gaps, frameMs) {
    if (!Array.isArray(gaps) || gaps.length < 12 || !(frameMs > 0)) return false;
    const limit = frameMs * 2.2;
    let slow = 0;
    for (const gap of gaps) if (gap > limit) slow += 1;
    return slow >= 5;
  }

  function meterLevel(samples) {
    if (!samples || !samples.length) return 0;
    let sum = 0;
    for (let i = 0; i < samples.length; i++) {
      const x = (samples[i] - 128) / 128;
      sum += x * x;
    }
    return Math.min(1, Math.sqrt(sum / samples.length) * 3.2);
  }

  function keyColor(key) {
    if (!key) return '';
    return `rgba(${key.color[0]},${key.color[1]},${key.color[2]},${clamp(key.alpha, 0, 0.6)})`;
  }

  const api = {
    AUDIO_BITS, PROFILES, FILTERS, FONTS, clamp, profileById, filterById, fontById, cssFilter, exposureLabel,
    cameraConstraints, micConstraints, preferCamera, frameRect, layoutTitle, fileName, clock, gain,
    stalled, meterLevel, keyColor
  };
  root.LiveCore = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
