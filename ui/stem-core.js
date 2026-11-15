'use strict';
// Seis pistas de una canción ya grabada. HTDemucs 6s en stems.cpp, Metal, M1 de 8 GB.
// El modelo entrega la grabación partida, no una versión nueva.
(function (root) {
  const MODEL_FILE = 'htdemucs_6s-27M-v1.0-F32.gguf';
  // Voz de KimberleyJSN (MIT), en F16 para que quepa en el M1 de 8 GB. Una pasada, sin shifts.
  const VOCAL_FILE = 'mel_band_roformer_kim-0.2B-v1.0-F16.gguf';
  const VOCAL_BYTES = 456987072;
  const MAX_SECONDS = 15 * 60;
  const STEMS = [
    { id: 'vocals', label: 'Voz' },
    { id: 'guitar', label: 'Guitarra' },
    { id: 'piano', label: 'Piano' },
    { id: 'bass', label: 'Bajo' },
    { id: 'drums', label: 'Batería' },
    { id: 'other', label: 'Resto' }
  ];
  const AUDIO = /\.(mp3|wav|aiff?|flac|m4a|mp4|m4v|mov|webm|ogg|opus|aac|caf)$/i;
  const PROMPT_AUDIO = /\.(wav|mp3|aiff?|flac|m4a|ogg|opus|aac|caf)$/i;
  const VIDEO_EXT = /\.(mp4|m4v|mov|mkv)$/i;

  function isAudioName(name) {
    return AUDIO.test(String(name || ''));
  }

  function isPromptAudioFile(file) {
    if (!file) return false;
    const name = String(file.name || '');
    const type = String(file.type || '').toLowerCase();
    if (type.startsWith('video/') || VIDEO_EXT.test(name)) return false;
    if (/\.(mid|midi)$/i.test(name) || type.includes('midi')) return false;
    if (PROMPT_AUDIO.test(name)) return true;
    if (type.startsWith('audio/')) return true;
    return false;
  }

  function shouldPromptAudioDrop(files) {
    const list = [...(files || [])];
    return list.length > 0 && list.some(isPromptAudioFile);
  }

  function songTitle(name) {
    const base = String(name || '').split(/[/\\]/).pop() || '';
    const stripped = base.replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/\s+/g, ' ').trim();
    return (stripped || 'Canción').slice(0, 48);
  }

  function trackName(label, title) {
    const full = `${label} · ${songTitle(title)}`;
    return full.length <= 36 ? full : full.slice(0, 36).trim();
  }

  function humanProgress(line) {
    const clean = String(line || '').trim();
    if (!clean || /ggml_|compile_pipeline|kernel_|th_max|th_width|0x[0-9a-f]{4,}/i.test(clean)) return '';
    const install = clean.match(/^\[stems-install\]\s*(.+)$/);
    if (install) return install[1] === 'ENGINE_READY' ? 'Separador listo' : install[1];
    const segment = clean.match(/segment\s+(\d+)\s*\/\s*(\d+)/i);
    if (segment) return `Separando, tramo ${segment[1]} de ${segment[2]}`;
    if (/separated in/i.test(clean)) return 'Pistas listas. Entrando a la sesión.';
    if (/\d+\s+stems/i.test(clean)) return 'Modelo cargado. Empieza la separación.';
    if (/error|fail|fatal|exception/i.test(clean)) return clean.replace(/^\[stems\]\s*/i, '').slice(0, 180);
    return '';
  }

  // Dos pasadas desplazadas y más solape: el motor promedia y cose menos los bordes.
  // shifts 1 no promedia; hace falta 2 o más. El coste es cerca del triple de una pasada.
  const SHIFTS = 2;
  const OVERLAP = 0.5;

  function splitArgs(model, input, outDir, device) {
    return ['--model', model, '--input', input, '--out', outDir, '--device', device || 'gpu', '--float32', '--shifts', String(SHIFTS), '--overlap', String(OVERLAP), '--seed', '1'];
  }

  function vocalArgs(model, input, outDir, device) {
    return ['--model', model, '--input', input, '--out', outDir, '--device', device || 'gpu', '--float32', '--stems', 'vocals'];
  }

  function ffmpegArgs(input, output) {
    return ['-hide_banner', '-loglevel', 'error', '-y', '-i', input, '-ac', '2', '-ar', '44100', '-c:a', 'pcm_f32le', output];
  }

  function orderStems(ids) {
    const have = new Set(ids);
    const missing = STEMS.filter(stem => !have.has(stem.id)).map(stem => stem.label);
    if (missing.length) {
      const error = new Error(`Faltan pistas: ${missing.join(', ')}`);
      error.missing = missing;
      throw error;
    }
    return STEMS.map(stem => ({ id: stem.id, label: stem.label }));
  }

  const api = {
    MODEL_FILE, VOCAL_FILE, VOCAL_BYTES, MAX_SECONDS, STEMS, SHIFTS, OVERLAP, isAudioName, isPromptAudioFile, shouldPromptAudioDrop, songTitle, trackName, humanProgress, splitArgs, vocalArgs, ffmpegArgs, orderStems
  };
  root.CapzuleStem = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
