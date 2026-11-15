/* Reglas puras de la importación y edición de audio y video (covers). Sin DOM: se prueban con node --test. */
(function (root) {
  const AUDIO = /\.(wav|aiff?|mp3|m4a|flac|ogg|opus|aac|caf|webm)$/i;
  const VIDEO = /\.(mp4|m4v|mov|mkv|webm)$/i;
  const MIDI = /\.(mid|midi)$/i;
  // Pasado este tamaño el video no se lee entero en la ventana: se le saca el audio con FFmpeg.
  const BIG_VIDEO = 250 * 1024 * 1024;

  function kindOf(file) {
    const name = String(file?.name || '');
    const type = String(file?.type || '');
    if (MIDI.test(name) || type === 'audio/midi' || type === 'audio/x-midi' || type === 'application/x-midi') return 'midi';
    if (type.startsWith('video/')) return 'video';
    if (type.startsWith('audio/')) return 'audio';
    if (/\.webm$/i.test(name)) return 'audio';
    if (VIDEO.test(name)) return 'video';
    if (AUDIO.test(name)) return 'audio';
    return '';
  }

  function isMedia(file) {
    return kindOf(file) !== '';
  }

  function baseName(name) {
    return String(name || '').replace(/\.[^.]+$/, '').trim() || 'Video';
  }

  // Segundo del video que corresponde al cabezal: respeta el inicio, el recorte (offset) y el largo del clip.
  function videoTimeAt(clip, beat, secondsPerBeat) {
    if (!clip || !clip.videoId) return null;
    const into = (beat - clip.start) * secondsPerBeat;
    if (into < 0 || into >= clip.dur) return null;
    return (clip.offset || 0) + into;
  }

  // El video que se ve: la primera pista que suena y tiene un clip con video bajo el cabezal.
  function pickVideoClip(tracks, beat, secondsPerBeat) {
    const list = Array.isArray(tracks) ? tracks : [];
    const anySolo = list.some(track => track.solo);
    for (const track of list) {
      if (track.mute || (anySolo && !track.solo)) continue;
      for (const clip of track.clips || []) {
        if (!clip.videoId || clip.muted) continue;
        const time = videoTimeAt(clip, beat, secondsPerBeat);
        if (time !== null) return { track, clip, time };
      }
    }
    return null;
  }

  function videoIdsIn(tracks) {
    const ids = new Set();
    for (const track of tracks || []) for (const clip of track.clips || []) if (clip.videoId) ids.add(clip.videoId);
    return ids;
  }

  // Construye la lista exacta de tramos de video (respetando cortes, silencios, solo/mute y offsets)
  // para exportar el cover en MP4 sincronizado con la nueva mezcla o masterización.
  function videoSegments(tracks, totalSeconds, secondsPerBeat) {
    const spb = Math.max(1e-6, Number(secondsPerBeat) || 0.5);
    const endSec = Math.max(0, Number(totalSeconds) || 0);
    if (endSec <= 0.02) return [];
    const list = Array.isArray(tracks) ? tracks : [];
    const anySolo = list.some(track => track.solo);
    const cuts = [0, endSec];
    for (const track of list) {
      if (track.mute || (anySolo && !track.solo)) continue;
      for (const clip of track.clips || []) {
        if (!clip.videoId || clip.muted || !(clip.dur > 0)) continue;
        const s = Math.max(0, clip.start * spb);
        const e = Math.min(endSec, s + clip.dur);
        if (s < endSec) cuts.push(s);
        if (e > 0 && e < endSec) cuts.push(e);
      }
    }
    cuts.sort((a, b) => a - b);
    const unique = [cuts[0]];
    for (let i = 1; i < cuts.length; i += 1) {
      if (cuts[i] - unique[unique.length - 1] > 1e-3) unique.push(cuts[i]);
    }
    const raw = [];
    for (let i = 0; i + 1 < unique.length; i += 1) {
      const from = unique[i];
      const to = unique[i + 1];
      const dur = to - from;
      if (dur < 0.015) continue;
      const midBeat = ((from + to) * 0.5) / spb;
      const hit = pickVideoClip(list, midBeat, spb);
      if (hit) {
        const sourceStart = Math.max(0, (hit.clip.offset || 0) + (from - hit.clip.start * spb));
        raw.push({ kind: 'video', videoId: hit.clip.videoId, from, to, dur, sourceStart });
      } else {
        raw.push({ kind: 'black', videoId: null, from, to, dur, sourceStart: 0 });
      }
    }
    const merged = [];
    for (const seg of raw) {
      const prev = merged[merged.length - 1];
      if (prev && prev.kind === seg.kind && prev.videoId === seg.videoId) {
        if (seg.kind === 'black' || Math.abs((prev.sourceStart + prev.dur) - seg.sourceStart) < 0.02) {
          prev.to = seg.to;
          prev.dur = prev.to - prev.from;
          continue;
        }
      }
      merged.push({ ...seg });
    }
    return merged;
  }

  // Corrección suave de la deriva entre el video y el audio que suena.
  function syncPlan(videoTime, wantTime, playing) {
    const drift = videoTime - wantTime;
    if (!playing) return Math.abs(drift) > 0.04 ? { seek: wantTime, rate: 1 } : { seek: null, rate: 1 };
    if (Math.abs(drift) > 0.3) return { seek: wantTime, rate: 1 };
    return { seek: null, rate: Math.min(1.08, Math.max(0.92, 1 - drift * 0.8)) };
  }

  function clock(seconds) {
    const total = Math.max(0, Math.floor(seconds || 0));
    const m = Math.floor(total / 60);
    const s = String(total % 60).padStart(2, '0');
    return `${m}:${s}`;
  }

  function gmProgramLabel(prog, ch) {
    if (ch === 9) return 'Batería MIDI';
    const p = Number(prog) || 0;
    if (p <= 7) return 'Piano';
    if (p <= 15) return 'Vibráfono / Percusión';
    if (p <= 23) return 'Órgano';
    if (p === 24) return 'Guitarra Clásica';
    if (p === 25) return 'Guitarra Acústica';
    if (p === 26) return 'Guitarra Jazz';
    if (p <= 31) return 'Guitarra Eléctrica';
    if (p === 32) return 'Contrabajo';
    if (p <= 39) return 'Bajo';
    if (p <= 47) return 'Cuerdas';
    if (p <= 55) return 'Coro / Ensamble';
    if (p <= 63) return 'Bronces';
    if (p <= 79) return 'Vientos';
    return 'Sintetizador';
  }

  function gmDrumVoice(pitch) {
    const p = Number(pitch) || 0;
    if (p === 35 || p === 36) return 'Bombo';
    if (p === 37) return 'Aro';
    if (p === 38 || p === 39 || p === 40) return 'Caja';
    if (p === 42 || p === 44 || p === 46) return 'Charles';
    if (p === 49 || p === 52 || p === 55 || p === 57) return 'Plato';
    if (p === 51 || p === 53 || p === 59) return 'Ride';
    if (p >= 41 && p <= 50) return 'Tom';
    return 'Charles';
  }

  // Lector Standard MIDI File (SMF Formato 0 y 1) multipista con cero dependencias y ~0 MB de RAM.
  function parseMidiSession(input, fallbackTitle = 'Partitura MIDI') {
    const u8 = input instanceof Uint8Array
      ? input
      : input instanceof ArrayBuffer
        ? new Uint8Array(input)
        : ArrayBuffer.isView(input)
          ? new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
          : new Uint8Array(0);
    if (u8.length < 18 || u8[0] !== 0x4d || u8[1] !== 0x54 || u8[2] !== 0x68 || u8[3] !== 0x64) {
      throw Error('El archivo no es un MIDI estándar válido (MThd)');
    }
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const hdrLen = dv.getUint32(4, false);
    const format = dv.getUint16(8, false);
    const nTracks = dv.getUint16(10, false);
    const rawDiv = dv.getInt16(12, false);
    const tpq = rawDiv > 0 ? rawDiv : 480;

    let pos = 8 + hdrLen;
    let initialBpm = 0;
    let beatsPerBar = 4;
    let beatType = 4;
    const markers = [];
    const rawTracks = [];
    const utf8 = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8') : null;
    const decodeStr = (sub) => (utf8 ? utf8.decode(sub) : String.fromCharCode(...sub)).replace(/\0+/g, '').trim();

    for (let t = 0; t < nTracks && pos + 8 <= u8.length; t += 1) {
      while (pos + 8 <= u8.length && !(u8[pos] === 0x4d && u8[pos + 1] === 0x54 && u8[pos + 2] === 0x72 && u8[pos + 3] === 0x6b)) {
        const skipLen = dv.getUint32(pos + 4, false);
        pos += 8 + skipLen;
      }
      if (pos + 8 > u8.length) break;
      const trkLen = dv.getUint32(pos + 4, false);
      const end = Math.min(u8.length, pos + 8 + trkLen);
      let p = pos + 8;
      pos = end;

      const readVar = () => {
        let val = 0;
        for (let k = 0; k < 4 && p < end; k += 1) {
          const b = u8[p++];
          val = (val << 7) | (b & 0x7f);
          if ((b & 0x80) === 0) break;
        }
        return val;
      };

      let tick = 0;
      let running = 0;
      let trackName = '';
      const progByCh = new Map();
      const panByCh = new Map();
      const openNotes = new Map();
      const notes = [];

      const closeNote = (ch, pitch, atTick) => {
        const key = (ch << 8) | pitch;
        const stack = openNotes.get(key);
        if (!stack || !stack.length) return;
        const started = stack.shift();
        const durTicks = Math.max(Math.round(tpq * 0.06), atTick - started.tick);
        notes.push({
          ch,
          midi: pitch,
          beat: started.tick / tpq,
          dur: durTicks / tpq,
          vel: started.vel,
        });
      };

      while (p < end) {
        tick += readVar();
        if (p >= end) break;
        let status = u8[p];
        if (status < 0x80) {
          if (!running) { p += 1; continue; }
          status = running;
        } else {
          p += 1;
          if (status < 0xf0) running = status;
        }

        if (status === 0xff) {
          if (p >= end) break;
          const metaType = u8[p++];
          const len = readVar();
          const dataEnd = Math.min(end, p + len);
          const slice = u8.subarray(p, dataEnd);
          p = dataEnd;
          if (metaType === 0x03 && !trackName) {
            trackName = decodeStr(slice);
          } else if (metaType === 0x06 || metaType === 0x07) {
            const label = decodeStr(slice);
            if (label) markers.push({ beat: tick / tpq, label });
          } else if (metaType === 0x51 && slice.length === 3 && !initialBpm) {
            const mpqn = (slice[0] << 16) | (slice[1] << 8) | slice[2];
            if (mpqn > 0) initialBpm = Math.round((60000000 / mpqn) * 10) / 10;
          } else if (metaType === 0x58 && slice.length >= 2) {
            beatsPerBar = slice[0] || 4;
            beatType = Math.pow(2, slice[1] || 2) || 4;
          } else if (metaType === 0x2f) {
            break;
          }
          continue;
        }

        if (status === 0xf0 || status === 0xf7) {
          const len = readVar();
          p = Math.min(end, p + len);
          continue;
        }
        if (status >= 0xf1) continue;

        const kind = status & 0xf0;
        const ch = status & 0x0f;
        const d1 = p < end ? u8[p++] : 0;
        const d2 = (kind === 0xc0 || kind === 0xd0) ? 0 : (p < end ? u8[p++] : 0);

        if (kind === 0x90 && d2 > 0) {
          const key = (ch << 8) | d1;
          let stack = openNotes.get(key);
          if (!stack) { stack = []; openNotes.set(key, stack); }
          stack.push({ tick, vel: Math.max(0.12, Math.min(1, d2 / 112)) });
        } else if (kind === 0x80 || (kind === 0x90 && d2 === 0)) {
          closeNote(ch, d1, tick);
        } else if (kind === 0xc0) {
          if (!progByCh.has(ch)) progByCh.set(ch, d1);
        } else if (kind === 0xb0 && d1 === 10) {
          panByCh.set(ch, Math.max(-0.75, Math.min(0.75, Math.round(((d2 - 64) / 64) * 100) / 100)));
        }
      }

      for (const [key, stack] of openNotes.entries()) {
        const ch = (key >> 8) & 0x0f;
        const pitch = key & 0xff;
        while (stack.length) closeNote(ch, pitch, tick + Math.round(tpq * 0.5));
      }

      rawTracks.push({ trackName, notes, progByCh, panByCh });
    }

    const sessionTracks = [];
    if (format === 0 && rawTracks.length === 1) {
      const only = rawTracks[0];
      const byCh = new Map();
      for (const n of only.notes) {
        if (!byCh.has(n.ch)) byCh.set(n.ch, []);
        byCh.get(n.ch).push(n);
      }
      for (const [ch, list] of [...byCh.entries()].sort((a, b) => a[0] - b[0])) {
        const prog = only.progByCh.get(ch) ?? 24;
        sessionTracks.push({
          name: ch === 9 ? 'Batería MIDI' : gmProgramLabel(prog, ch),
          channel: ch,
          program: prog,
          pan: only.panByCh.get(ch) ?? 0,
          isDrums: ch === 9,
          notes: list,
        });
      }
    } else {
      for (const rt of rawTracks) {
        if (!rt.notes.length) continue;
        const chCounts = new Map();
        for (const n of rt.notes) chCounts.set(n.ch, (chCounts.get(n.ch) || 0) + 1);
        const mainCh = [...chCounts.entries()].sort((a, b) => b[1] - a[1])[0][0];
        const prog = rt.progByCh.get(mainCh) ?? 24;
        sessionTracks.push({
          name: rt.trackName || gmProgramLabel(prog, mainCh),
          channel: mainCh,
          program: prog,
          pan: rt.panByCh.get(mainCh) ?? 0,
          isDrums: mainCh === 9,
          notes: rt.notes,
        });
      }
    }

    if (!sessionTracks.length) {
      throw Error('El archivo MIDI no contiene notas musicales');
    }

    let maxBeat = 0;
    for (const tr of sessionTracks) {
      tr.notes.sort((a, b) => a.beat - b.beat || a.midi - b.midi);
      tr.notes = tr.notes.map((n) => {
        const endBeat = n.beat + n.dur;
        if (endBeat > maxBeat) maxBeat = endBeat;
        const freq = 440 * Math.pow(2, (n.midi - 69) / 12);
        return tr.isDrums
          ? { beat: n.beat, dur: Math.min(0.5, n.dur), midi: n.midi, freq, vel: n.vel, drum: gmDrumVoice(n.midi) }
          : { beat: n.beat, dur: n.dur, midi: n.midi, freq, vel: n.vel };
      });
    }

    const barBeats = Math.max(1, (beatsPerBar * 4) / beatType);
    const lengthBeats = Math.max(barBeats, Math.ceil(maxBeat / barBeats) * barBeats);
    const title = rawTracks[0]?.trackName
      ? rawTracks[0].trackName.replace(/\s*\(Conductor\)\s*$/i, '').trim() || fallbackTitle
      : fallbackTitle;

    return {
      title,
      bpm: Math.max(40, Math.min(280, Math.round(initialBpm || 120))),
      timeSig: [beatsPerBar, beatType],
      tpq,
      markers,
      lengthBeats,
      tracks: sessionTracks,
    };
  }

  const api = { AUDIO, VIDEO, MIDI, BIG_VIDEO, kindOf, isMedia, baseName, videoTimeAt, pickVideoClip, videoIdsIn, videoSegments, syncPlan, clock, parseMidiSession };
  root.CapzuleMedia = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
