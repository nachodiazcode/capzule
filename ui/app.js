/* Capzule Web 0.7.0 — estudio en el navegador.
   Cada pista tiene su canal (trim, pasa altos, Prisma EQ, drive, envíos, paneo y fader).
   Lo que se exporta pasa por la misma cadena que lo que se escucha. */
"use strict";

const VERSION = "2.5.0";
const $ = (id) => document.getElementById(id);
const EQ_FREQS = [60, 150, 400, 1000, 2500, 6000, 14000];
const EQ_LABELS = ["60 Hz", "150 Hz", "400 Hz", "1 kHz", "2.5 kHz", "6 kHz", "14 kHz"];
const VOICES = ["Bombo", "Caja", "Charles", "Aro", "Tom"];
const COLORS = ["#4f8fd6", "#d65f4f", "#5fb46a", "#d6a94f", "#9a6fd6", "#4fc1c9", "#d66fa8", "#8fb44f"];
let ROW = 104;                 // alto de una pista (px), igual que en el CSS
const MIN_BARS = 16;
const RULER_H = 42, STRIP_H = 14;
const PEAK_STEP = 256;        // muestras por punto de la forma de onda

const DRUM_PRESETS = {};

//==============================================================================
// Utilidades

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mod = (v, m) => ((v % m) + m) % m;
const dbToGain = (db) => (db <= -60 ? 0 : 10 ** (db / 20));
const gainToDb = (g) => (g > 1e-6 ? 20 * Math.log10(g) : -120);
const fmtDb = (db, digits = 1) => `${db > 0 ? "+" : db < 0 ? "−" : ""}${Math.abs(db).toFixed(digits)} dB`;
const spb = () => 60 / project.bpm;                 // segundos por negra
const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

let statusTimer = 0;
function status(text, sticky = false) {
  $("footerStatusText").textContent = text;
  clearTimeout(statusTimer);
  if (!sticky) statusTimer = setTimeout(() => { $("footerStatusText").textContent = idleStatus(); }, 6000);
}
function idleStatus() {
  return T.recording ? "● Grabando" : T.playing ? "Reproduciendo" : "Listo";
}

/** El papel de la pista por su nombre: decide el pasa altos, el EQ inteligente y si admite drive. */
function roleOf(track) {
  const n = (track?.name || "").toLowerCase();
  if (/voz|vocal|voice|coro|canto|cantante/.test(n)) return "voz";
  if (/bajo|bass/.test(n)) return "bajo";
  if (/bater|drum|bombo|caja|kick|snare|perc/.test(n)) return "bateria";
  if (/guitar|gtr|charango|cuatro|tiple|riff/.test(n)) return "guitarra";
  return "otro";
}

//==============================================================================
// Proyecto

function defaultFx() {
  return { trim: 0, hpf: 0, eq: [0, 0, 0, 0, 0, 0, 0], eqOn: true, eqFreq: [...EQ_FREQS], eqQ: Array(7).fill(1), eqEnabled: Array(7).fill(true), eqOutput: 0, compOn: false, compThreshold: -18, compRatio: 3, driveOn: false, drive: 0.3, tone: 0.6, driveLevel: 0, chorusOn: false, chorusRate: 0.48, chorusDepth: 0.72, chorusMix: 0.46, delaySend: 0, reverbSend: 0 };
}

function emptySteps() {
  return Object.fromEntries(VOICES.map((voice) => [voice, Array(16).fill(0)]));
}

function newProjectData() {
  return {
    version: 2,
    bpm: 120,
    tracks: [],
    drums: { on: false, volumeDb: -6, pattern: "", steps: emptySteps() },
    cycle: { on: false, start: 0, end: 16 },
    countIn: 1,
    metronome: false,
    masterDb: 0,
    space: { delayTime: 0.375, feedback: 0.3, size: 0.5 },
    nextId: 1,
  };
}

let project = newProjectData();
const buffers = new Map();          // id -> AudioBuffer (las tomas lo comparten)
const peaksCache = new Map();       // id -> Float32Array (pico cada PEAK_STEP muestras)

const ui = {
  selTrack: 0,
  sel: new Set(),                   // ids de tomas seleccionadas
  pxPerBeat: 48,
  playBeat: 0,
  clipLatched: false,
};

function nextId(prefix = "") {
  return `${prefix}${project.nextId++}`;
}

function makeTrack(name) {
  const index = project.tracks.length;
  return {
    id: nextId("t"),
    name,
    color: COLORS[index % COLORS.length],
    volumeDb: 0,
    pan: 0,
    mute: false,
    solo: false,
    arm: false,
    monitor: false, inputChannel: Number(desktopAudio.mono)||0,
    fx: defaultFx(),
    clips: [],
  };
}

function clipBeats(clip) {
  return clip.kind === "audio" ? clip.dur / spb() : clip.length;
}
function clipEnd(clip) {
  return clip.start + clipBeats(clip);
}

function contentEndBeats() {
  let end = 0;
  for (const track of project.tracks) for (const clip of track.clips) end = Math.max(end, clipEnd(clip));
  return end;
}

function songBeats() {
  const content = contentEndBeats();
  const cycleEnd = project.cycle.end || 0;
  let recEnd = 0;
  if (T.recording && T.rec && A) {
    const liveBeats = T.rec.beat + Math.max(0, (A.ctx.currentTime - T.rec.t0) / spb());
    recEnd = Math.ceil((liveBeats + 12) / 32) * 32;
  } else if (T.pendingRec) {
    const pendingBeats = (T.pendingRec.beat || 0) + Math.max(0, ((T.pendingRec.stopAt || 0) - (T.pendingRec.t0 || 0)) / spb());
    recEnd = Math.ceil((pendingBeats + 12) / 32) * 32;
  }
  return Math.max(MIN_BARS * 4, Math.ceil(Math.max(content, cycleEnd, recEnd) / 4) * 4 + 8);
}

function selectedTrack() {
  return project.tracks[ui.selTrack] || null;
}

function findClip(id) {
  for (const track of project.tracks) {
    const clip = track.clips.find((item) => item.id === id);
    if (clip) return { track, clip };
  }
  return null;
}

function selectedClips() {
  const out = [];
  for (const track of project.tracks) for (const clip of track.clips) if (ui.sel.has(clip.id)) out.push({ track, clip });
  return out;
}

//==============================================================================
// Deshacer / rehacer: fotos del proyecto (el audio va por referencia, no se copia)

const undoHistory = { undo: [], redo: [], last: null };

function commit(label) {
  const snap = JSON.stringify(project);
  if (snap === undoHistory.last) return;
  if (undoHistory.last !== null) {
    undoHistory.undo.push({ snap: undoHistory.last, label });
    if (undoHistory.undo.length > 30) undoHistory.undo.shift();
    undoHistory.redo = [];
  }
  undoHistory.last = snap;
  scheduleSave();
}

function resetHistory() {
  undoHistory.undo = [];
  undoHistory.redo = [];
  undoHistory.last = JSON.stringify(project);
}

function undoRedo(redo) {
  const from = redo ? undoHistory.redo : undoHistory.undo;
  const to = redo ? undoHistory.undo : undoHistory.redo;
  const step = from.pop();
  if (!step) {
    status(redo ? "Nada que rehacer" : "Nada que deshacer");
    return;
  }
  to.push({ snap: undoHistory.last, label: step.label });
  undoHistory.last = step.snap;
  loadProjectData(JSON.parse(step.snap), {keepMonitor:true});
  status(`${redo ? "Rehacer" : "Deshacer"}: ${step.label}`);
  scheduleSave();
}

function loadProjectData(data, options) {
  const issued = typeof project === "undefined" ? 0 : (project?.nextId || 0);
  project = { ...newProjectData(), ...data };
  if ((project.nextId || 0) < issued) project.nextId = issued;
  project.space = { ...newProjectData().space, ...(data.space || {}) };
  project.cycle = { ...newProjectData().cycle, ...(data.cycle || {}) };
  project.drums = { ...newProjectData().drums, ...(data.drums || {}), on: false };
  project.tracks.forEach((track) => { track.fx = { ...defaultFx(), ...(track.fx || {}) }; if(!options?.keepMonitor) track.monitor=false; });
  ui.sel.clear();
  ui.selTrack = clamp(ui.selTrack, 0, Math.max(0, project.tracks.length - 1));
  if (A) syncEngine(A);
  refreshAll();
  if (T.playing && !T.recording) reschedule();
}

//==============================================================================
// Guardado en el navegador (IndexedDB): el proyecto y el audio, sin salir del equipo

const store = { db: null, savedBuffers: new Map(), timer: 0 };

function openDb() {
  if (store.db) return Promise.resolve(store.db);
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("capzule-web", 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("project");
      request.result.createObjectStore("buffers");
    };
    request.onsuccess = () => { store.db = request.result; resolve(store.db); };
    request.onerror = () => reject(request.error);
  });
}

function dbOp(storeName, mode, run) {
  return openDb().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const request = run(tx.objectStore(storeName));
    tx.oncomplete = () => resolve(request?.result);
    tx.onerror = () => reject(tx.error);
  }));
}

function collectReferencedBufferIds() {
  const used = new Set();
  const scan = (proj) => {
    if (!proj?.tracks) return;
    for (const t of proj.tracks) {
      for (const c of t.clips || []) if (c.bufferId) used.add(c.bufferId);
    }
  };
  scan(project);
  if (typeof undoHistory !== "undefined") {
    for (const item of undoHistory.undo || []) {
      try { scan(JSON.parse(item.snap)); } catch {}
    }
    for (const item of undoHistory.redo || []) {
      try { scan(JSON.parse(item.snap)); } catch {}
    }
  }
  return used;
}

function pruneOrphanBuffers() {
  const used = collectReferencedBufferIds();
  for (const id of buffers.keys()) {
    if (!used.has(id)) {
      buffers.delete(id);
      peaksCache.delete(id);
      store.savedBuffers?.delete(id);
      if (typeof levelCache !== "undefined") {
        levelCache.delete(id + ":0");
        levelCache.delete(id + ":1");
      }
      dbOp("buffers", "readwrite", (s) => s.delete(id)).catch(() => {});
    }
  }
}

function scheduleSave() {
  clearTimeout(store.timer);
  store.timer = setTimeout(saveNow, 700);
}

async function saveNow() {
  try {
    pruneOrphanBuffers();
    const used = collectReferencedBufferIds();
    for (const [id, buffer] of buffers) {
      if (!used.has(id) || store.savedBuffers.get(id) === buffer.length) continue;
      const channels = [];
      for (let c = 0; c < buffer.numberOfChannels; c += 1) channels.push(buffer.getChannelData(c).slice());
      await dbOp("buffers", "readwrite", (s) => s.put({ sampleRate: buffer.sampleRate, channels }, id));
      store.savedBuffers.set(id, buffer.length);
      if (buffer.length > 96000) await new Promise((resolve) => setTimeout(resolve, 0));
    }
    await dbOp("project", "readwrite", (s) => s.put(JSON.stringify(project), "current"));
    return true;
  } catch (error) {
    status(`No se pudo guardar en este Mac (${error?.name || "error"}): exporta la mezcla para no perderla`, true);
    return false;
  }
}

async function restoreSaved() {
  try {
    const text = await dbOp("project", "readonly", (s) => s.get("current"));
    if (!text) return false;
    const data = JSON.parse(text);
    const used = new Set();
    for (const track of data.tracks || []) for (const clip of track.clips || []) if (clip.bufferId) used.add(clip.bufferId);
    for (const id of used) {
      const saved = await dbOp("buffers", "readonly", (s) => s.get(id));
      if (!saved) continue;
      const buffer = new AudioBuffer({ length: saved.channels[0].length, numberOfChannels: saved.channels.length, sampleRate: saved.sampleRate });
      saved.channels.forEach((channel, c) => buffer.copyToChannel(channel, c));
      buffers.set(id, buffer);
      store.savedBuffers.set(id, buffer.length);
    }
    // El audio que ya no usa ninguna toma se borra
    const keys = await dbOp("buffers", "readonly", (s) => s.getAllKeys());
    for (const key of keys || []) if (!used.has(key)) await dbOp("buffers", "readwrite", (s) => s.delete(key));
    loadProjectData(data);
    resetHistory();
    return true;
  } catch {
    return false;
  }
}

//==============================================================================
// Motor de audio: el mismo grafo en vivo y al exportar

let A = null;                       // motor en vivo

function driveCurve(amount) {
  const curve = new Float32Array(1024);
  const k = 1 + amount * 30;
  const norm = Math.tanh(k);
  for (let i = 0; i < curve.length; i += 1) {
    const x = (i / (curve.length - 1)) * 2 - 1;
    curve[i] = Math.tanh(x * k) / norm;
  }
  return curve;
}

function makeImpulse(ctx, seconds) {
  const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  let seed = 12345;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let channel = 0; channel < 2; channel += 1) {
    const data = buffer.getChannelData(channel);
    for (let i = 0; i < length; i += 1) data[i] = (rnd() * 2 - 1) * (1 - i / length) ** 2.6 * 0.6;
  }
  return buffer;
}

function buildEngine(ctx, live) {
  const e = { ctx, live, strips: new Map() };
  e.master = ctx.createGain();
  e.drumBus = ctx.createGain();
  e.drumBus.connect(e.master);

  // Eco y sala compartidos (envíos de cada pista)
  e.delayIn = ctx.createGain();
  e.delay = ctx.createDelay(2);
  e.feedback = ctx.createGain();
  e.delayTone = ctx.createBiquadFilter();
  e.delayTone.type = "lowpass";
  e.delayTone.frequency.value = 4500;
  e.delay.connect(e.delayTone);
  e.delayTone.connect(e.feedback);
  e.feedback.connect(e.delay);
  e.verbIn = ctx.createGain();
  e.verb = ctx.createConvolver();
  if (!live) {
    e.delayIn.connect(e.delay);
    e.delayTone.connect(e.master);
    e.verbIn.connect(e.verb);
    e.verb.connect(e.master);
  } else {
    e.delayWired = false;
    e.verbWired = false;
  }

  if (live) {
    e.splitter = ctx.createChannelSplitter(2);
    e.meterL = ctx.createAnalyser();
    e.meterR = ctx.createAnalyser();
    e.meterL.fftSize = e.meterR.fftSize = 512;
    e.master.connect(e.splitter);
    e.splitter.connect(e.meterL, 0);
    e.splitter.connect(e.meterR, 1);
    e.metro = ctx.createGain();
    e.metro.gain.value = 0.5;
    e.metro.connect(ctx.destination);           // el clic no va a la mezcla
  }
  e.master.connect(ctx.destination);
  applySpace(e);
  syncEngine(e);
  return e;
}

function buildStrip(e, track) {
  const ctx = e.ctx;
  const s = { input: ctx.createGain() };
  s.trim = ctx.createGain();
  s.hpf = ctx.createBiquadFilter();
  s.hpf.type = "highpass";              // 12 dB/oct
  s.hpf.Q.value = Math.SQRT1_2;
  s.eq = EQ_FREQS.map((freq, i) => {
    const filter = ctx.createBiquadFilter();
    filter.type = i === 0 ? "lowshelf" : i === EQ_FREQS.length - 1 ? "highshelf" : "peaking";
    filter.frequency.value = freq;
    filter.Q.value = 1.0;
    return filter;
  });
  s.eqOut = ctx.createGain();s.comp=ctx.createDynamicsCompressor();
  s.drivePre = ctx.createGain();
  s.shaper = ctx.createWaveShaper();
  s.shaper.oversample = "none";
  s.tone = ctx.createBiquadFilter();
  s.tone.type = "lowpass";
  s.driveOut = ctx.createGain();
  s.fader = ctx.createGain();
  s.pan = ctx.createStereoPanner();
  s.delaySend = ctx.createGain();
  s.reverbSend = ctx.createGain();

  s.rigIn = ctx.createGain();
  s.rigOut = ctx.createGain();
  s.input.connect(s.rigIn);
  let chain = s.rigOut;
  for (const node of [s.trim, s.hpf, ...s.eq, s.eqOut, s.comp, s.drivePre, s.shaper, s.tone, s.driveOut, s.fader, s.pan]) {
    chain.connect(node);
    chain = node;
  }
  s.pan.connect(e.master);
  s.pan.connect(s.delaySend);
  s.pan.connect(s.reverbSend);
  s.delaySend.connect(e.delayIn);
  s.reverbSend.connect(e.verbIn);
  if (e.live) {
    s.meter = ctx.createAnalyser();
    s.meter.fftSize = 256;
    s.pan.connect(s.meter);
  }
  applyStrip(e, s, track);
  return s;
}

function audible(track) {
  if (track.mute) return false;
  const anySolo = project.tracks.some((item) => item.solo);
  return !anySolo || track.solo;
}

function setParam(param, value, ctx, immediate) {
  if (immediate) param.value = value;
  else param.setTargetAtTime(value, ctx.currentTime, 0.015);
}

function applyStrip(e, s, track) {
  const ctx = e.ctx;
  const fx = track.fx;
  const now = !e.live;                      // offline: valores fijos desde el principio
  setParam(s.trim.gain, dbToGain(fx.trim), ctx, now);
  setParam(s.hpf.frequency, fx.hpf > 0 ? fx.hpf : 10, ctx, now);
  s.eq.forEach((filter,i)=>{setParam(filter.frequency,clamp((fx.eqFreq||EQ_FREQS)[i],20,Math.min(20000,ctx.sampleRate*0.49)),ctx,now);setParam(filter.Q,clamp((fx.eqQ||Array(7).fill(1))[i],0.2,12),ctx,now);setParam(filter.gain,fx.eqOn&&(fx.eqEnabled||[])[i]!==false?fx.eq[i]:0,ctx,now)});setParam(s.eqOut.gain,dbToGain(fx.eqOn?(fx.eqOutput||0):0),ctx,now);
setParam(s.comp.threshold,fx.compOn?(fx.compThreshold??-18):0,ctx,now);setParam(s.comp.ratio,fx.compOn?(fx.compRatio??3):1,ctx,now);setParam(s.comp.knee,fx.compOn?6:0,ctx,now);setParam(s.comp.attack,.015,ctx,now);setParam(s.comp.release,.15,ctx,now);
  // Drive: nunca en voces
  const drive = fx.driveOn && roleOf(track) !== "voz";
  s.shaper.curve = drive ? driveCurve(fx.drive) : null;
  const wantOs = drive ? "2x" : "none";
  if (s.shaper.oversample !== wantOs) s.shaper.oversample = wantOs;
  setParam(s.drivePre.gain, 1, ctx, now);
  setParam(s.tone.frequency, drive ? 1200 + fx.tone * 10000 : 20000, ctx, now);
  setParam(s.driveOut.gain, drive ? dbToGain(fx.driveLevel) * (0.7 - fx.drive * 0.25) : 1, ctx, now);
  setParam(s.fader.gain, audible(track) ? dbToGain(track.volumeDb) : 0, ctx, now);
  setParam(s.pan.pan, track.pan, ctx, now);
  setParam(s.delaySend.gain, fx.delaySend * 0.8, ctx, now);
  setParam(s.reverbSend.gain, fx.reverbSend * 0.8, ctx, now);
  rigApply(e, s, track);
}

function applySpace(e) {
  const sp = project.space;
  const ctx = e.ctx;
  const now = !e.live;
  setParam(e.delay.delayTime, sp.delayTime, ctx, now);
  setParam(e.feedback.gain, sp.feedback, ctx, now);
  const size = 0.5 + sp.size * 2.5;
  if (e.live) {
    const needVerb = project.tracks.some((t) => audible(t) && (t.fx?.reverbSend || 0) > 0.001);
    if (!needVerb) {
      if (e.verbWired) { try { e.verbIn.disconnect(e.verb); e.verb.disconnect(); } catch {} e.verbWired = false; }
    } else {
      if (!e.verbSize || Math.abs(e.verbSize - size) > 0.2) { e.verb.buffer = makeImpulse(ctx, size); e.verbSize = size; }
      if (!e.verbWired) { e.verbIn.connect(e.verb); e.verb.connect(e.master); e.verbWired = true; }
    }
    const needDelay = project.tracks.some((t) => audible(t) && (t.fx?.delaySend || 0) > 0.001);
    if (!needDelay) {
      if (e.delayWired) { try { e.delayIn.disconnect(e.delay); e.delayTone.disconnect(e.master); } catch {} e.delayWired = false; }
    } else if (!e.delayWired) {
      e.delayIn.connect(e.delay); e.delayTone.connect(e.master); e.delayWired = true;
    }
  } else if (!e.verbSize || Math.abs(e.verbSize - size) > 0.2) {
    e.verb.buffer = makeImpulse(ctx, size);
    e.verbSize = size;
  }
  setParam(e.master.gain, dbToGain(project.masterDb), ctx, now);
  setParam(e.drumBus.gain, project.drums.on ? dbToGain(project.drums.volumeDb) : 0, ctx, now);
}

/** Crea los canales que faltan, quita los de pistas borradas y aplica los ajustes. */
function syncEngine(e) {
  const ids = new Set(project.tracks.map((track) => track.id));
  for (const [id, strip] of e.strips) {
    if (ids.has(id)) continue;
    strip.pan.disconnect();
    strip.input.disconnect();
    e.strips.delete(id);
  }
  for (const track of project.tracks) {
    if (!e.strips.has(track.id)) e.strips.set(track.id, buildStrip(e, track));
    else applyStrip(e, e.strips.get(track.id), track);
  }
  applySpace(e);
  if (e.live) routeInput();
}

function ensureLive() {
  if (A) {
    if (A.ctx.state === "suspended") A.ctx.resume();
    return A;
  }
  const ctx = new AudioContext({ latencyHint: "interactive" });
  A = buildEngine(ctx, true); rigPrepare(ctx).then(ok=>{if(ok&&A?.ctx===ctx)syncEngine(A)}); if(desktopAudio.output && ctx.setSinkId)ctx.setSinkId(desktopAudio.output).catch(error=>status(`Salida no disponible: ${error.message}`,true));
  clearTimeout(T.idleTimer);
  cancelAnimationFrame(T.raf);
  T.raf = requestAnimationFrame(frame);     // medidores aunque no suene
  $("footerEngine").textContent = `Capsule V${VERSION} · ${Math.round(ctx.sampleRate / 100) / 10} kHz · guardado local en este Mac`;
  return A;
}

//==============================================================================
// Sonidos: batería, clic y el sintetizador de la demo

function drumHit(ctx, dest, voice, when, velocity = 1, sources) {
  const add = (node) => { if (sources) { sources.add(node); node.onended = () => sources.delete(node); } };
  if (voice === "Bombo" || voice === "Tom") {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.setValueAtTime(voice === "Bombo" ? 150 : 220, when);
    osc.frequency.exponentialRampToValueAtTime(voice === "Bombo" ? 48 : 90, when + 0.12);
    gain.gain.setValueAtTime(velocity * (voice === "Bombo" ? 0.9 : 0.45), when);
    gain.gain.exponentialRampToValueAtTime(0.001, when + 0.28);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(when);
    osc.stop(when + 0.3);
    add(osc);
    return;
  }
  const length = voice === "Caja" ? 0.18 : 0.05;
  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * length), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let seed = voice.length * 7919 + 17;
  for (let i = 0; i < data.length; i += 1) {
    seed = (seed * 16807) % 2147483647;
    data[i] = ((seed / 2147483647) * 2 - 1) * (1 - i / data.length);
  }
  const noise = ctx.createBufferSource();
  noise.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = voice === "Charles" ? "highpass" : "bandpass";
  filter.frequency.value = voice === "Charles" ? 7000 : 1800;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(velocity * (voice === "Charles" ? 0.18 : 0.45), when);
  gain.gain.exponentialRampToValueAtTime(0.001, when + length);
  noise.connect(filter);
  filter.connect(gain);
  gain.connect(dest);
  noise.start(when);
  add(noise);
}

function metroClick(ctx, dest, when, downbeat, sources) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.frequency.value = downbeat ? 1800 : 1200;
  gain.gain.setValueAtTime(downbeat ? 0.5 : 0.28, when);
  gain.gain.exponentialRampToValueAtTime(0.001, when + 0.04);
  osc.connect(gain);
  gain.connect(dest);
  osc.start(when);
  osc.stop(when + 0.05);
  if (sources) { sources.add(osc); osc.onended = () => sources.delete(osc); }
}

/** Cuerda pulsada simple para las tomas de la demo (notas, no audio). */
function pluck(ctx, dest, freq, when, dur, level, sources) {
  const out = ctx.createGain();
  const color = ctx.createBiquadFilter();
  color.type = "lowpass";
  color.frequency.setValueAtTime(Math.min(9000, freq * 14), when);
  color.frequency.exponentialRampToValueAtTime(Math.max(300, freq * 3), when + Math.max(0.2, dur));
  color.connect(out);
  out.connect(dest);
  out.gain.setValueAtTime(0.0001, when);
  out.gain.exponentialRampToValueAtTime(0.22 * level, when + 0.006);
  out.gain.exponentialRampToValueAtTime(0.0001, when + 0.05 + Math.max(0.15, dur));
  for (const [ratio, type, detune] of [[1, "sawtooth", 0], [2, "triangle", 7], [1, "triangle", -6]]) {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq * ratio, when);
    osc.detune.setValueAtTime(detune, when);
    osc.connect(color);
    osc.start(when);
    osc.stop(when + 0.1 + Math.max(0.15, dur));
    if (sources) { sources.add(osc); osc.onended = () => sources.delete(osc); }
  }
}

//==============================================================================
// Transporte: tramos (el ciclo salta al principio) y un programador con anticipación

const T = { playing: false, recording: false, segs: [], nextStep: 0, timer: 0, raf: 0, sources: new Set(), stopAt: 0, rec: null };

function cycleValid() {
  return project.cycle.end - project.cycle.start >= 0.25;
}

function segTime(seg, beat) {
  return seg.time + (beat - seg.beat) * spb();
}

function addSegment(beat, time) {
  const cycle = project.cycle.on && cycleValid() && beat < project.cycle.end - 1e-6;
  const seg = { beat, time, end: cycle ? project.cycle.end : (T.recording ? Infinity : songBeats()), cycle };
  T.segs.push(seg);
  if (T.segs.length > 4) T.segs.shift();
  scheduleAudioClips(A, seg, T.sources);
  return seg;
}

/** Las tomas de audio que caen en un tramo, desde el punto justo (también a mitad de una toma). */
function scheduleAudioClips(e, seg, sources) {
  const ctx = e.ctx;
  const now = e.live ? ctx.currentTime : 0;
  for (const track of project.tracks) {
    const strip = e.strips.get(track.id);
    if (!strip) continue;
    for (const clip of track.clips) {
      if (clip.kind !== "audio" || clip.muted || clip.cameraAudioMuted) continue;
      const buffer = buffers.get(clip.bufferId);
      if (!buffer) continue;
      const from = Math.max(clip.start, seg.beat);
      const to = Math.min(clipEnd(clip), seg.end);
      if (to - from <= 1e-6) continue;
      let when = segTime(seg, from);
      let offset = clip.offset + (from - clip.start) * spb();
      let dur = (to - from) * spb();
      if (when < now) {
        offset += now - when;
        dur -= now - when;
        when = now;
      }
      dur = Math.min(dur, buffer.duration - offset);
      if (dur <= 0.004) continue;
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      const gain = ctx.createGain();
      const g = dbToGain(clip.gainDb || 0);
      const ramp = Math.min(0.004, dur / 3);       // anti-clic en cada corte
      gain.gain.setValueAtTime(0, when);
      gain.gain.linearRampToValueAtTime(g, when + ramp);
      gain.gain.setValueAtTime(g, when + dur - ramp);
      gain.gain.linearRampToValueAtTime(0, when + dur);
      source.connect(gain);
      gain.connect(strip.input);
      source.start(when, offset, dur);
      if (sources) { sources.add(source); source.onended = () => sources.delete(source); }
    }
  }
}

/** Batería, clic y notas de la demo en un paso de semicorchea. */
function scheduleStep(e, beat, when, sources, withClick) {
  const ctx = e.ctx;
  const stepIndex = Math.round(mod(beat, 4) * 4) % 16;
  if (project.drums.on) {
    for (const voice of VOICES) if (project.drums.steps[voice]?.[stepIndex]) drumHit(ctx, e.drumBus, voice, when, 1, sources);
  }
  if (withClick && project.metronome && Math.abs(beat - Math.round(beat)) < 1e-6) {
    metroClick(ctx, e.metro, when, mod(Math.round(beat), 4) === 0, sources);
  }
  for (const track of project.tracks) {
    const strip = e.strips.get(track.id);
    if (!strip) continue;
    for (const clip of track.clips) {
      if (clip.kind !== "synth" || clip.muted) continue;
      const local = beat - clip.start;
      if (local < -1e-6 || local >= clip.length - 1e-6) continue;
      for (const note of clip.notes) {
        const nb = note.beat - (clip.noteOffset || 0);
        if (nb >= local - 1e-6 && nb < local + 0.25 - 1e-6 && nb < clip.length) {
          const nWhen = when + (nb - local) * spb(), nGain = (note.vel ?? 1) * dbToGain(clip.gainDb || 0); if (note.drum && typeof midiDrumHit === "function") midiDrumHit(ctx, strip.input, note.drum, nWhen, nGain, sources); else pluck(ctx, strip.input, note.freq, nWhen, note.dur * spb(), nGain, sources);
        }
      }
    }
  }
}

function pump() {
  if (!T.playing || !A) return;
  const ctx = A.ctx;
  const horizon = ctx.currentTime + (document.hidden ? 1.6 : 0.2);
  for (let guard = 0; guard < 2000; guard += 1) {
    const seg = T.segs[T.segs.length - 1];
    if (T.recording && !seg.cycle) {
      seg.end = Infinity;
      T.stopAt = 0;
    }
    if (T.nextStep >= seg.end - 1e-6) {
      const endTime = segTime(seg, seg.end);
      if (seg.cycle) {
        addSegment(project.cycle.start, endTime);
        T.nextStep = project.cycle.start;
        if (T.rec) T.rec.passes.push({ time: endTime, beat: project.cycle.start });
        continue;
      }
      if (!T.recording && !T.stopAt) T.stopAt = endTime;
      break;
    }
    const when = segTime(seg, T.nextStep);
    if (when > horizon) break;
    scheduleStep(A, T.nextStep, when, T.sources, true);
    T.nextStep += 0.25;
  }
  if (!T.recording && T.stopAt && ctx.currentTime >= T.stopAt) {
    stopTransport(true);
    seek(0);
  }
}

function currentBeat() {
  if (!T.playing || !A || !T.segs.length) return ui.playBeat;
  const now = A.ctx.currentTime;
  let seg = T.segs[0];
  for (const s of T.segs) if (s.time <= now) seg = s;
  const beat = seg.beat + (now - seg.time) / spb();
  return clamp(beat, seg.beat, seg.end);
}

function playFrom(beat, startTime) {
  const e = ensureLive();
  stopSources();
  T.segs = [];
  T.stopAt = 0;
  const t0 = startTime ?? e.ctx.currentTime + 0.012;
  addSegment(beat, t0);
  T.nextStep = Math.ceil(beat * 4 - 1e-6) / 4;
  T.playing = true;
  clearInterval(T.timer);
  T.timer = setInterval(pump, 25);
  pump();
  $("btnPlay").classList.add("playing");
  clearTimeout(T.idleTimer);
  cancelAnimationFrame(T.raf);
  T.raf = requestAnimationFrame(frame);
}

function play() {
  if (T.playing) return;
  playFrom(ui.playBeat);
  status("Reproduciendo");
}

function stopSources() {
  for (const source of T.sources) {
    try { source.stop(); } catch { /* ya terminó */ }
  }
  T.sources.clear();
}

function stopTransport(keepPosition) {
  if (T.recording) finishRecording();
  if (T.playing) ui.playBeat = keepPosition ? currentBeat() : ui.playBeat;
  T.playing = false;
  clearInterval(T.timer);
  stopSources();
  $("btnPlay").classList.remove("playing");
  paintPlayhead();
}

function togglePlay() {
  if (T.playing) stopTransport(true);
  else play();
}

function stopButton() {
  if (T.playing || T.recording) stopTransport(true);
  else seek(0);
}

/** Tras editar mientras suena: vuelve a programar desde donde va. */
function reschedule() {
  if (!T.playing || T.recording) return;
  playFrom(currentBeat());
}

function seek(beat) {
  const was = T.playing && !T.recording;
  ui.playBeat = clamp(beat, 0, songBeats());
  if (was) playFrom(ui.playBeat);
  paintPlayhead();
}

//==============================================================================
// Entrada (micrófono / interfaz) y grabación en PCM

// Entrada compartida para grabar y escuchar; E siempre reanuda el motor.
// Optimizado para Capsule Mastering: bajo consumo de RAM/CPU al grabar 2 o más pistas simultáneas.
let desktopInputOpening=null;

function getChannelMeter(e,ch){
 if(!e?.inputSplit||ch<0||ch>=(e.inputChannelCount||0))return null;
 e.channelMeters ||= new Map();
 let an=e.channelMeters.get(ch);
 if(!an&&typeof e.ctx?.createAnalyser==='function'){
  an=e.ctx.createAnalyser();
  an.fftSize=512;
  try{e.inputSplit.connect(an,ch)}catch{}
  e.channelMeters.set(ch,an);
 }
 return an||null;
}

async function ensureInput(target){
 const e=ensureLive();
 try{
  if(e.ctx.state!=='running')await e.ctx.resume();
  const maxWanted=Math.max(
   2,
   target?selectedInputChannel(target)+1:0,
   ...(project?.tracks||[]).map(t=>selectedInputChannel(t)+1)
  );
  if(e.input && maxWanted>(e.inputChannelCount||0) && (e.requestedChannelIdeal||8)<maxWanted && !T?.recording){
   try{stopInput()}catch{}
  }
  if(!e.input){
   if(!desktopInputOpening)desktopInputOpening=openDesktopInput(e,maxWanted).finally(()=>{desktopInputOpening=null});
   await desktopInputOpening;
  }
  const track=target||project.tracks.find(t=>t.arm)||selectedTrack();
  const channel=selectedInputChannel(track);
  if(channel<0||channel>=e.inputChannelCount)throw Error(`Entrada ${channel+1} no disponible. Elige una entrada válida en la pista o revisa Audio…`);
  getChannelMeter(e,channel);
  if(!target){
   for(const armed of project.tracks.filter(t=>t.arm)){
    const ch=selectedInputChannel(armed);
    if(ch<0||ch>=e.inputChannelCount)throw Error(`Entrada ${ch+1} de la pista "${armed.name}" no está disponible. Elige una entrada entre 1 y ${e.inputChannelCount} o revisa Audio…`);
    getChannelMeter(e,ch);
   }
  }
  routeInput();
  if(typeof wakeAudioMeters==='function')wakeAudioMeters();
  return true;
 }catch(error){
  status(error?.name==='NotAllowedError'?'Permite el micrófono para Capzule en Ajustes del Sistema → Privacidad':`No se pudo activar la entrada: ${error.message}`,true);
  return false;
 }
}

async function openDesktopInput(e,minChannels=2){
 let stream;
 const idealChannels=Math.min(32,Math.max(8,minChannels));
 const btRe=/(airpods|bluetooth|hands-free|beats|wh-|wf-|bose|jbl|anker|soundcore|earbuds|headset)/i;
 const localRe=/(built-in|macbook|imac|mac mini|mac studio|mac pro|interno|integrado|usb|scarlett|behringer|steinberg|focusrite|apollo|audient|volt|motu|shure|rode|yeti|presonus|m-audio|ssl|rme)/i;
 const pickNonBtInput=async()=>{
  if(typeof navigator.mediaDevices?.enumerateDevices!=='function')return '';
  try{
   const devices=await navigator.mediaDevices.enumerateDevices();
   const inputs=devices.filter(d=>d.kind==='audioinput'&&d.deviceId);
   const alt=inputs.find(d=>d.deviceId!=='default'&&d.label&&!btRe.test(d.label)&&localRe.test(d.label))||inputs.find(d=>d.deviceId!=='default'&&d.label&&!btRe.test(d.label));
   return alt?.deviceId||'';
  }catch{return ''}
 };
 try{
  let chosenId=desktopAudio.input||'';
  let btAvoided=false;
  if(!chosenId&&typeof navigator.mediaDevices?.enumerateDevices==='function'){
   try{
    const devices=await navigator.mediaDevices.enumerateDevices();
    const inputs=devices.filter(d=>d.kind==='audioinput'&&d.deviceId);
    const def=inputs.find(d=>d.deviceId==='default')||inputs[0];
    if(def?.label&&btRe.test(def.label)){
     const altId=await pickNonBtInput();
     if(altId){chosenId=altId;btAvoided=true}
    }
   }catch{}
  }
  const baseAudio={echoCancellation:false,noiseSuppression:false,autoGainControl:false,latency:{ideal:0},sampleRate:{ideal:e.ctx?.sampleRate||48000},channelCount:{ideal:idealChannels}};
  try{
   stream=await navigator.mediaDevices.getUserMedia({audio:{...baseAudio,...(chosenId?{deviceId:{exact:chosenId}}:{})}});
  }catch(firstErr){
   if(!btAvoided)throw firstErr;
   btAvoided=false;
   stream=await navigator.mediaDevices.getUserMedia({audio:baseAudio});
  }
  if(!desktopAudio.input&&!btAvoided&&btRe.test(stream.getAudioTracks()[0]?.label||'')){
   const altId=await pickNonBtInput();
   if(altId){
    try{
     const altStream=await navigator.mediaDevices.getUserMedia({audio:{...baseAudio,deviceId:{exact:altId}}});
     stream.getTracks().forEach(t=>t.stop());
     stream=altStream;btAvoided=true;
    }catch{}
   }
  }
  const raw=e.ctx.createMediaStreamSource(stream),settings=stream.getAudioTracks()[0]?.getSettings?.()||{};
  const count=Math.max(1,Math.min(32,settings.channelCount||raw.channelCount||1));
  if(!e.recorderReady){await e.ctx.audioWorklet.addModule('recorder-worklet.js');e.recorderReady=true}
  e.stream=stream;e.rawInput=raw;e.inputChannelCount=count;e.requestedChannelIdeal=idealChannels;
  e.inputSplit=e.ctx.createChannelSplitter(count);e.input=e.ctx.createGain();raw.connect(e.inputSplit);
  e.inputLatency=settings.latency||0;e.inputMeter=e.ctx.createAnalyser();e.inputMeter.fftSize=512;
  e.channelMeters=new Map();
  // Precrea solo las 2 primeras entradas estéreo/mono habituales; el resto se crea bajo demanda.
  for(let ch=0;ch<Math.min(count,2);ch++)getChannelMeter(e,ch);
  e.recNode=new AudioWorkletNode(e.ctx,'capzule-recorder',{numberOfInputs:1,numberOfOutputs:1,channelCount:1,channelCountMode:'explicit'});
  e.inputSilence=e.ctx.createGain();e.inputSilence.gain.value=0;e.recNode.connect(e.inputSilence);e.inputSilence.connect(e.ctx.destination);
  e.recNode.port.onmessage=event=>{if(event.data.cmd==='done')onTakeDone('__primary',event.data)};
  e.recordInputChannel=undefined;e.captureConnected=false;e.monitorRoutes=new Map();e.extraRecorders=new Map();
  $('btnLiveMic').classList.add('active');
  const activeLabel=stream.getAudioTracks()[0]?.label||'interfaz';
  status(btAvoided?`Entrada activa: ${activeLabel} (micrófono Bluetooth evitado para mantener audio estéreo 48 kHz).`:`Entrada activa: ${activeLabel}. E controla la escucha de cada pista.`);
 }catch(error){
  stream?.getTracks().forEach(t=>t.stop());
  for(const key of ['rawInput','inputSplit','input','recNode','inputSilence']){try{e[key]?.disconnect()}catch{}e[key]=null}
  if(e.extraRecorders){for(const [,rec] of e.extraRecorders){try{rec.node.disconnect()}catch{}}e.extraRecorders.clear()}
  if(e.channelMeters){for(const m of e.channelMeters.values()){try{m.disconnect()}catch{}}e.channelMeters.clear()}
  e.stream=null;throw error;
 }
}

function setupRecorders(targets,t0){
 const e=A;if(!e)return[];
 e.extraRecorders ||= new Map();
 const validIds=new Set((project?.tracks||[]).map(t=>t.id));
 const activeExtraIds=new Set(targets.slice(1).map(t=>t.id));
 for(const [tid,rec] of e.extraRecorders){
  if(!validIds.has(tid)||!activeExtraIds.has(tid)){
   try{rec.node.port.postMessage({cmd:'reset'})}catch{}
   try{rec.node.disconnect()}catch{}
   try{e.inputSplit.disconnect(rec.node,rec.channel,0)}catch{}
   e.extraRecorders.delete(tid);
  }
 }
 const active=[];
 targets.forEach((track,idx)=>{
  const channel=Math.min(selectedInputChannel(track),(e.inputChannelCount||1)-1);
  getChannelMeter(e,channel);
  if(idx===0){
   if(e.recNode){
    if(e.recordInputChannel!==channel){
     if(e.recordInputChannel!==undefined)try{e.inputSplit.disconnect(e.input,e.recordInputChannel,0)}catch{}
     if(channel<e.inputChannelCount)e.inputSplit.connect(e.input,channel);
     e.recordInputChannel=channel;
    }
    e.recNode.port.onmessage=event=>{if(event.data.cmd==='done')onTakeDone(track.id,event.data)};
    try{e.recNode.port.postMessage({cmd:'start',at:t0})}catch{}
    active.push(e.recNode);
   }
  }else{
   try{
    let entry=e.extraRecorders.get(track.id);
    if(!entry){
     const extraNode=new AudioWorkletNode(e.ctx,'capzule-recorder',{numberOfInputs:1,numberOfOutputs:1,channelCount:1,channelCountMode:'explicit'});
     if(channel<e.inputChannelCount)e.inputSplit.connect(extraNode,channel,0);
     extraNode.connect(e.inputSilence||e.ctx.destination);
     entry={node:extraNode,channel};
     e.extraRecorders.set(track.id,entry);
    }else if(entry.channel!==channel){
     try{e.inputSplit.disconnect(entry.node,entry.channel,0)}catch{}
     if(channel<e.inputChannelCount)e.inputSplit.connect(entry.node,channel,0);
     entry.channel=channel;
    }
    entry.node.port.onmessage=event=>{if(event.data.cmd==='done')onTakeDone(track.id,event.data)};
    entry.node.port.postMessage({cmd:'start',at:t0});
    active.push(entry.node);
   }catch(err){
    console.error('No se pudo iniciar grabador extra para '+track.name,err);
   }
  }
 });
 return active;
}

function stopRecorders(stopMsg){
 const e=A;if(!e)return;
 try{e.recNode?.port?.postMessage(stopMsg)}catch{}
 if(e.extraRecorders){
  for(const [,rec] of e.extraRecorders){
   try{rec.node.port.postMessage(stopMsg)}catch{}
  }
 }
}

function teardownDesktopInput(e=A){
 if(!e)return;
 if(e.extraRecorders){
  for(const [,rec] of e.extraRecorders){
   try{rec.node.port.postMessage({cmd:'reset'})}catch{}
   try{rec.node.disconnect()}catch{}
  }
  e.extraRecorders.clear();
 }
 if(e.channelMeters){
  for(const m of e.channelMeters.values()){try{m.disconnect()}catch{}}
  e.channelMeters.clear();
 }
 if(e.monitorRoutes){
  for(const [,r] of e.monitorRoutes){try{e.inputSplit?.disconnect(r.input,r.channel,0)}catch{}}
  e.monitorRoutes.clear();
 }
 e.recordInputChannel=undefined;
 e.captureConnected=false;
}

async function desktopToggleMonitor(track=selectedTrack()){
 if(!track){status('Crea o selecciona una pista para escuchar la guitarra.',true);return}
 track.monitor=!track.monitor;
 if(track.monitor&&!await ensureInput(track))track.monitor=false;
 if(A)syncEngine(A);
 commit('Escuchar entrada');renderTracks();renderRack();syncTransportUi();
 $('btnLiveMic').classList.toggle('active',track.monitor);
 if(track.monitor)status(`Escuchando ${track.name} · Entrada ${selectedInputChannel(track)+1}. Ajusta M/S y el volumen si no suena.`);
}

function stopInput() {
  if (!A?.input) return;
  if (T.recording) stopTransport(true);
  A.stream.getTracks().forEach((track) => track.stop());
  A.input.disconnect();
  A.rawInput?.disconnect();A.inputSplit?.disconnect();A.recNode?.disconnect();A.inputSilence?.disconnect();if(typeof teardownDesktopInput==="function")teardownDesktopInput(A);
  A.input = null;
  A.stream = null;
  $("btnLiveMic").classList.remove("active");
  status("Entrada apagada");
}

/** La entrada suena por las pistas armadas que tienen E (escuchar) encendido. */
function routeInput(){return desktopRouteInput();}

function latencySeconds() {
  return (A.ctx.outputLatency || 0) + (A.ctx.baseLatency || 0) + (A.inputLatency || 0);
}

async function startRecording() {
  const armed = project.tracks.filter((item) => item.arm);
  let targets = armed;
  if (!targets.length) {
    const sel = selectedTrack();
    if (!sel) return;
    sel.arm = true;
    targets = [sel];
    renderTracks();
  }
  if (!(await ensureInput())) return;
  const ctx = A.ctx;
  const fromBeat = T.playing ? currentBeat() : ui.playBeat;
  const bars = T.playing || !project.countInOn ? 0 : project.countIn;
  const countSeconds = bars * 4 * spb();
  const t0 = ctx.currentTime + 0.12 + countSeconds;

  // Cuenta previa: el clic suena aunque el metrónomo esté apagado
  for (let k = 1; k <= bars * 4; k += 1) metroClick(ctx, A.metro, t0 - k * spb(), (bars * 4 - k) % 4 === 0, T.sources);

  T.rec = {
    targets: targets.map((t) => ({ id: t.id, name: t.name, channel: typeof selectedInputChannel === "function" ? selectedInputChannel(t) : (t.inputChannel || 0) })),
    trackId: targets[0].id,
    beat: fromBeat,
    t0,
    passes: [{ time: t0, beat: fromBeat }],
    latency: latencySeconds(),
    cycle: project.cycle.on && cycleValid()
  };

  if (typeof setupRecorders === "function") {
    setupRecorders(targets, t0);
  } else if (A?.recNode) {
    A.recNode.port.postMessage({ cmd: "start", at: t0 });
  }

  T.recording = true;
  playFrom(fromBeat, t0);
  $("btnRecord").classList.add("recording");
  $("playheadLine").classList.add("recording");
  const trackNames = targets.map((t) => `"${t.name}"`).join(", ");
  const statusMsg = targets.length > 1
    ? (bars ? `Cuenta previa de ${bars} ${bars === 1 ? "compás" : "compases"}… luego graba en ${targets.length} pistas (${trackNames})` : `● Grabando en ${targets.length} pistas (${trackNames})`)
    : (bars ? `Cuenta previa de ${bars} ${bars === 1 ? "compás" : "compases"}… luego graba en "${targets[0].name}"` : `● Grabando en "${targets[0].name}"`);
  status(statusMsg, true);
  if (bars) setTimeout(() => { if (T.recording) status(targets.length > 1 ? `● Grabando en ${targets.length} pistas (${trackNames})` : `● Grabando en "${targets[0].name}"`, true); }, (t0 - ctx.currentTime) * 1000);
}

function finishRecording() {
  if (!T.recording) return;
  T.recording = false;
  const stopAt = A.ctx.currentTime;
  T.rec.stopAt = stopAt;
  const stopMsg = { cmd: "stop", at: stopAt + T.rec.latency + 0.02 };
  if (typeof stopRecorders === "function") {
    stopRecorders(stopMsg);
  } else if (A?.recNode) {
    A.recNode.port.postMessage(stopMsg);
  }
  T.pendingRec = {
    ...T.rec,
    results: new Map(),
    expected: (T.rec.targets || [{ id: T.rec.trackId }]).length
  };
  const currentPending = T.pendingRec;
  setTimeout(() => {
    if (T.pendingRec === currentPending && currentPending.results.size > 0) {
      finalizeMultitrackRecording(currentPending);
    }
  }, 1500);
  T.rec = null;
  $("btnRecord").classList.remove("recording");
  $("playheadLine").classList.remove("recording");
}

function onTakeDone(trackId, message) {
  const pending = T.pendingRec;
  if (!pending) return;
  const resolvedId = (trackId === "__primary" ? pending.targets?.[0]?.id : trackId) || pending.targets?.[0]?.id || pending.trackId;
  pending.results.set(resolvedId, message);
  if (pending.results.size >= pending.expected) {
    finalizeMultitrackRecording(pending);
  }
}

/** Arma las tomas: una por vuelta del ciclo (apiladas, suena la última), alineadas con la latencia. */
function takeRecorded(message) {
  if (T.pendingRec) {
    const trackId = T.pendingRec.targets?.[0]?.id || T.pendingRec.trackId;
    onTakeDone(trackId, message);
  }
}

function finalizeMultitrackRecording(pending) {
  if (T.pendingRec === pending) T.pendingRec = null;
  const passes = pending.passes.filter((pass) => pass.time < pending.stopAt);
  const createdClips = [];
  const trackSummaries = [];

  const targets = pending.targets || (pending.trackId ? [{ id: pending.trackId, name: project.tracks.find((t) => t.id === pending.trackId)?.name || "Pista" }] : []);

  for (const target of targets) {
    const track = project.tracks.find((item) => item.id === target.id);
    const message = pending.results.get(target.id);
    if (!track || !message || message.first === null || !message.chunks?.length) continue;
    const length = message.chunks.reduce((sum, chunk) => sum + chunk.length, 0);
    if (length <= 0) continue;
    const buffer = new AudioBuffer({ length: Math.max(1, length), numberOfChannels: 1, sampleRate: A.ctx.sampleRate });
    const data = buffer.getChannelData(0);
    let at = 0;
    for (const chunk of message.chunks) { data.set(chunk, at); at += chunk.length; }
    message.chunks.length = 0;
    pending.results.delete(target.id);
    const bufferId = nextId("b");
    buffers.set(bufferId, buffer);

    const takes = [];
    const secPerBeat = typeof spb === "function" ? spb() : 60 / Math.max(1, project.bpm || 120);
    passes.forEach((pass, j) => {
      const end = j + 1 < passes.length ? passes[j + 1].time : pending.stopAt;
      const rawOffset = pass.time - message.first + pending.latency;
      const lateSec = Math.max(0, -rawOffset);
      const offset = Math.max(0, rawOffset);
      const dur = Math.min(end - pass.time - lateSec, buffer.duration - offset);
      if (dur < 0.1) return;
      const startBeat = pass.beat + lateSec / secPerBeat;
      takes.push({ id: nextId("c"), kind: "audio", bufferId, start: startBeat, offset, dur, gainDb: 0, muted: false, name: `${track.name} · Toma ${clipCount(track) + takes.length + 1}`, take: null });
    });
    if (!takes.length) continue;
    if (takes.length > 1) {
      const group = nextId("g");
      takes.forEach((clip, i) => {
        clip.take = { group, number: i + 1 };
        clip.muted = i + 1 < takes.length;
        clip.name = `Toma ${i + 1}`;
      });
    }
    track.clips.push(...takes);
    createdClips.push(...takes);
    peakOf(bufferId);
    trackSummaries.push(track.name);
  }

  if (!createdClips.length) {
    status(pending?.results && [...pending.results.values()].every(m => !m || m.first === null) ? "Se detuvo antes de recibir audio: revisa que la entrada elegida tenga señal y vuelve a grabar" : "No llegó audio de la entrada", true);
    return;
  }

  ui.sel = new Set(createdClips.map((c) => c.id));
  commit(trackSummaries.length > 1 ? `grabar pistas (${trackSummaries.join(", ")})` : "grabar");
  refreshAll();
  const latencyMs = Math.round(pending.latency * 1000);
  if (trackSummaries.length > 1) {
    status(`● Grabadas ${trackSummaries.length} pistas por separado (${trackSummaries.join(", ")}) · latencia compensada ${latencyMs} ms`);
  } else {
    const clip = createdClips[createdClips.length - 1];
    const buf = buffers.get(clip?.bufferId);
    status(createdClips.length > 1
      ? `${createdClips.length} tomas apiladas en "${trackSummaries[0]}": suena la última · latencia compensada ${latencyMs} ms`
      : `Toma guardada en "${trackSummaries[0]}" · ${buf ? buf.duration.toFixed(1) : ""} s en PCM · latencia compensada ${latencyMs} ms`);
  }
  if (typeof promptSaveRecording === "function") void promptSaveRecording(createdClips);
}

function clipCount(track) {
  return track.clips.length;
}

//==============================================================================
// Importar audio

async function importFiles(files, trackIndex, beat) {
  const e = ensureLive();
  let target = trackIndex;
  let placed = 0;
  for (const file of files) {
    try {
      const buffer = await e.ctx.decodeAudioData(await file.arrayBuffer());
      const bufferId = nextId("b");
      buffers.set(bufferId, buffer);
      peakOf(bufferId);
      let track = project.tracks[target];
      if (!track || (placed > 0 && trackIndex == null)) {
        track = makeTrack(file.name.replace(/\.[^.]+$/, "").slice(0, 32));
        project.tracks.push(track);
        target = project.tracks.length - 1;
      }
      track.clips.push({ id: nextId("c"), kind: "audio", bufferId, start: beat ?? ui.playBeat, offset: 0, dur: buffer.duration, gainDb: 0, muted: false, name: file.name.replace(/\.[^.]+$/, ""), take: null });
      placed += 1;
      if (trackIndex != null) target += 1;
    } catch {
      status(`No se pudo leer "${file.name}" (formato no soportado por el navegador)`, true);
    }
  }
  if (placed) {
    syncEngine(e);
    commit("importar audio");
    refreshAll();
    reschedule();
    status(`${placed} ${placed === 1 ? "archivo importado" : "archivos importados"}`);
  }
}

//==============================================================================
// Edición de tomas

function gridStep() {
  return parseFloat($("gridSnapSelect").value) || 0;
}

function snap(beat, free) {
  const step = gridStep();
  if (free || !step) return beat;
  return Math.round(beat / step) * step;
}

function splitAt(beat) {
  const targets = selectedClips().filter(({ clip }) => beat > clip.start + 1e-3 && beat < clipEnd(clip) - 1e-3);
  if (!targets.length) {
    const track = selectedTrack();
    const under = track?.clips.find((clip) => !clip.muted && beat > clip.start + 1e-3 && beat < clipEnd(clip) - 1e-3);
    if (under) targets.push({ track, clip: under });
  }
  if (!targets.length) {
    status("Pon el cabezal sobre una toma para dividirla (⌘T)");
    return;
  }
  const seconds = [];
  for (const { track, clip } of targets) {
    const right = structuredClone(clip);
    right.id = nextId("c");
    const cut = beat - clip.start;
    if (clip.kind === "audio") {
      right.offset = clip.offset + cut * spb();
      right.dur = clip.dur - cut * spb();
      clip.dur = cut * spb();
    } else {
      right.noteOffset = (clip.noteOffset || 0) + cut;
      right.length = clip.length - cut;
      clip.length = cut;
    }
    right.start = beat;
    track.clips.push(right);
    seconds.push(right.id);
  }
  ui.sel = new Set(seconds);
  commit("dividir");
  renderLanes();
  reschedule();
}

// X: un clic divide en ese punto. Arrastrar saca ese tiempo de la canción y adelanta lo que sigue.
let cutArmed = false;
let cancelCutGesture = null;

function trimClipEnd(clip, beat) {
  if (clip.kind === "audio") clip.dur = Math.max(0, (beat - clip.start) * spb());
  else clip.length = Math.max(0, beat - clip.start);
}

function trimClipStart(clip, beat) {
  const cut = beat - clip.start;
  if (clip.kind === "audio") {
    clip.offset += cut * spb();
    clip.dur -= cut * spb();
  } else {
    clip.noteOffset = (clip.noteOffset || 0) + cut;
    clip.length -= cut;
  }
  clip.start = beat;
}

function pieceTooSmall(clip) {
  return clip.kind === "audio" ? clip.dur < 0.03 : clip.length < 0.05;
}

function cutTimeRange(tracks, startBeat, endBeat) {
  const span = endBeat - startBeat;
  if (!(span > 0) || span * spb() < 0.02) return false;
  let changed = false;
  for (const track of tracks) {
    const next = [];
    for (const clip of track.clips) {
      const c0 = clip.start;
      const c1 = clipEnd(clip);
      if (c1 <= startBeat + 1e-4) { next.push(clip); continue; }
      if (c0 >= endBeat - 1e-4) { clip.start -= span; next.push(clip); changed = true; continue; }
      changed = true;
      const keepLeft = c0 < startBeat - 1e-4;
      const keepRight = c1 > endBeat + 1e-4;
      if (keepLeft && keepRight) {
        const right = structuredClone(clip);
        right.id = nextId("c");
        trimClipEnd(clip, startBeat);
        trimClipStart(right, endBeat);
        right.start = startBeat;
        if (!pieceTooSmall(clip)) next.push(clip);
        if (!pieceTooSmall(right)) next.push(right);
      } else if (keepLeft) {
        trimClipEnd(clip, startBeat);
        if (!pieceTooSmall(clip)) next.push(clip);
      } else if (keepRight) {
        trimClipStart(clip, endBeat);
        clip.start = startBeat;
        if (!pieceTooSmall(clip)) next.push(clip);
      }
    }
    track.clips = next;
  }
  if (changed) {
    const live = new Set(project.tracks.flatMap((track) => track.clips.map((clip) => clip.id)));
    ui.sel = new Set([...ui.sel].filter((id) => live.has(id)));
  }
  return changed;
}

function timeAfterCut(beat, startBeat, endBeat) {
  if (beat >= endBeat) return beat - (endBeat - startBeat);
  if (beat > startBeat) return startBeat;
  return beat;
}

function shiftCycleAfterCut(startBeat, endBeat) {
  const cycle = project.cycle;
  if (!cycle || !(endBeat > startBeat)) return;
  const start = timeAfterCut(cycle.start, startBeat, endBeat);
  const end = timeAfterCut(cycle.end, startBeat, endBeat);
  cycle.start = Math.min(start, end);
  cycle.end = Math.max(start, end);
  if (!(cycle.end > cycle.start + 0.01)) cycle.on = false;
}

function splitTracksAt(tracks, beat) {
  const rights = [];
  for (const track of tracks) {
    for (const clip of [...track.clips]) {
      if (!(beat > clip.start + 1e-3 && beat < clipEnd(clip) - 1e-3)) continue;
      const right = structuredClone(clip);
      right.id = nextId("c");
      const cut = beat - clip.start;
      if (clip.kind === "audio") {
        right.offset = clip.offset + cut * spb();
        right.dur = clip.dur - cut * spb();
        clip.dur = cut * spb();
      } else {
        right.noteOffset = (clip.noteOffset || 0) + cut;
        right.length = clip.length - cut;
        clip.length = cut;
      }
      right.start = beat;
      track.clips.push(right);
      rights.push(right.id);
    }
  }
  if (rights.length) ui.sel = new Set(rights);
  return rights.length;
}

function hideCutShade() {
  const shade = $("cutShade");
  if (!shade) return;
  shade.classList.add("hidden");
}

function showCutShade(a, b, trackIndex) {
  const shade = $("cutShade");
  if (!shade) return;
  const start = Math.min(a, b);
  const end = Math.max(a, b);
  shade.classList.remove("hidden");
  shade.style.left = `${start * ui.pxPerBeat}px`;
  shade.style.width = `${Math.max(1, (end - start) * ui.pxPerBeat)}px`;
  if (trackIndex == null) {
    shade.style.top = "0";
    shade.style.height = "100%";
  } else {
    const lane = $("trackLanesList")?.children[trackIndex];
    shade.style.top = lane ? `${lane.offsetTop}px` : "0";
    shade.style.height = lane ? `${lane.offsetHeight}px` : "100%";
  }
}

function finishCut() {
  cutArmed = false;
  document.body.classList.remove("cut-armed");
  hideCutShade();
  if (cancelCutGesture) cancelCutGesture();
}

function armCut() {
  if (T.recording) { status("Detén la grabación para cortar", true); return; }
  if (cutArmed) { finishCut(); status("Corte cancelado"); return; }
  cutArmed = true;
  document.body.classList.add("cut-armed");
  status("Arrastra el tiempo que sale de la canción. Un clic divide. X cancela.");
}

function beatFromCutEvent(event, useRuler) {
  const el = useRuler ? $("rulerCanvas") : $("timelineGrid");
  return Math.max(0, (event.clientX - el.getBoundingClientRect().left) / ui.pxPerBeat);
}

function beginCutGesture(event, trackIndex) {
  if (T.recording) { status("Detén la grabación para cortar", true); return; }
  hideMenu();
  const useRuler = trackIndex == null;
  const origin = beatFromCutEvent(event, useRuler);
  let last = origin;
  let moved = false;
  let dropped = false;
  const move = (ev) => {
    if (dropped) return;
    if (!moved && Math.abs(ev.clientX - event.clientX) < 4 && Math.abs(ev.clientY - event.clientY) < 4) return;
    moved = true;
    last = beatFromCutEvent(ev, useRuler);
    showCutShade(origin, last, null);
  };
  const up = () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    cancelCutGesture = null;
    hideCutShade();
    if (dropped) return;
    finishCut();
    if (!moved) {
      const tracks = trackIndex == null ? project.tracks : [project.tracks[trackIndex]].filter(Boolean);
      const count = splitTracksAt(tracks, origin);
      if (!count) { status("Ahí no hay una toma para dividir", true); return; }
      commit("dividir");
      renderLanes();
      reschedule();
      status("Dividido · ⌘Z para deshacer");
      return;
    }
    const start = Math.min(origin, last);
    const end = Math.max(origin, last);
    if (!cutTimeRange(project.tracks, start, end)) { status("Ese tramo no corta nada", true); return; }
    shiftCycleAfterCut(start, end);
    const beatNow = T.playing ? currentBeat() : ui.playBeat;
    commit("cortar tramo");
    refreshAll();
    seek(timeAfterCut(beatNow, start, end));
    status(`La canción se acortó ${((end - start) * spb()).toFixed(2)} s · ⌘Z para deshacer`);
  };
  cancelCutGesture = () => {
    dropped = true;
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    cancelCutGesture = null;
    hideCutShade();
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
}

function repeatSelection() {
  const items = selectedClips();
  if (!items.length) return;
  const first = Math.min(...items.map(({ clip }) => clip.start));
  const last = Math.max(...items.map(({ clip }) => clipEnd(clip)));
  const copies = [];
  for (const { track, clip } of items) {
    const copy = structuredClone(clip);
    copy.id = nextId("c");
    copy.start = clip.start + (last - first);
    track.clips.push(copy);
    copies.push(copy.id);
  }
  ui.sel = new Set(copies);
  commit("repetir");
  refreshAll();
  reschedule();
}

function deleteSelection() {
  const items = selectedClips();
  if (!items.length) {
    const track = selectedTrack();
    if (track && project.tracks.length > 1) deleteTrack(ui.selTrack);
    return;
  }
  for (const { track, clip } of items) track.clips = track.clips.filter((item) => item !== clip);
  ui.sel.clear();
  commit(items.length > 1 ? "borrar tomas" : "borrar toma");
  refreshAll();
  reschedule();
}

function nudge(direction, fine) {
  const items = selectedClips();
  const step = fine ? 0.001 / spb() : (gridStep() || 0.25);
  if (!items.length) {
    seek(Math.max(0, ui.playBeat + direction * (gridStep() || 1)));
    return;
  }
  const first = Math.min(...items.map(({ clip }) => clip.start));
  const delta = Math.max(direction * step, -first);
  for (const { clip } of items) clip.start += delta;
  commit("empujar");
  renderLanes();
  reschedule();
}

function chooseTake(track, chosen) {
  for (const clip of track.clips) {
    if (clip.take && chosen.take && clip.take.group === chosen.take.group && clip.start < clipEnd(chosen) && clipEnd(clip) > chosen.start) {
      clip.muted = clip !== chosen;
    }
  }
  chosen.muted = false;
  commit("elegir toma");
  renderLanes();
  reschedule();
  status(`Suena la toma ${chosen.take?.number ?? ""}`);
}

function deleteTrack(index) {
  if (project.tracks.length < 2) {
    status("El proyecto siempre tiene al menos una pista");
    return;
  }
  const [gone] = project.tracks.splice(index, 1);
  ui.selTrack = clamp(index, 0, project.tracks.length - 1);
  if (A) syncEngine(A);
  commit("borrar pista");
  refreshAll();
  reschedule();
  status(`Pista "${gone.name}" borrada · ⌘Z para deshacer`);
}

function addTrack(name) {
  const track = makeTrack(name || `Pista ${project.tracks.length + 1}`);
  project.tracks.push(track);
  ui.selTrack = project.tracks.length - 1;
  if (A) syncEngine(A);
  commit("agregar pista");
  refreshAll();
  requestAnimationFrame(()=>{const hl=$("trackHeadersList"),tl=$("timelineScrollArea");if(hl)hl.scrollTop=hl.scrollHeight;if(tl)tl.scrollTop=tl.scrollHeight;});
  return track;
}

//==============================================================================
// Medir: render de la pista (sin EQ ni efectos), espectro, RMS y loudness

/** La pista sola, antes del Prisma EQ: tomas (con su ganancia) y opcionalmente el trim. Mono, 48 kHz. */
async function renderTrackDry(track, withTrim, maxSeconds = 90) {
  const clips = track.clips.filter((clip) => !clip.muted);
  if (!clips.length) return null;
  const startBeat = Math.min(...clips.map((clip) => clip.start));
  const endBeat = Math.max(...clips.map(clipEnd));
  const seconds = Math.min(maxSeconds, (endBeat - startBeat) * spb() + 0.5);
  const rate = 48000;
  const ctx = new OfflineAudioContext(1, Math.ceil(rate * seconds), rate);
  const sink = ctx.createGain();
  sink.gain.value = withTrim ? dbToGain(track.fx.trim) : 1;
  sink.connect(ctx.destination);
  const fakeEngine = { ctx, live: false, strips: new Map([[track.id, { input: sink }]]) };
  const saved = project.tracks;
  project.tracks = [track];
  scheduleAudioClips(fakeEngine, { beat: startBeat, time: 0, end: endBeat }, null);
  const savedDrums = project.drums.on;
  project.drums.on = false;
  for (let beat = Math.ceil(startBeat * 4) / 4; beat < endBeat; beat += 0.25) {
    if ((beat - startBeat) * spb() > seconds) break;
    scheduleStep(fakeEngine, beat, (beat - startBeat) * spb(), null, false);
  }
  project.drums.on = savedDrums;
  project.tracks = saved;
  const rendered = await ctx.startRendering();
  return { samples: rendered.getChannelData(0), rate };
}

/** RMS solo donde hay música (ventanas de 400 ms sobre −50 dBFS) y pico. */
function measureLevel(samples, rate) {
  const win = Math.max(1, Math.floor(rate * 0.4));
  let sum = 0, count = 0, peak = 0;
  for (let w = 0; w < samples.length; w += win) {
    const n = Math.min(win, samples.length - w);
    let ws = 0;
    for (let i = 0; i < n; i += 1) {
      const x = samples[w + i];
      ws += x * x;
      const a = Math.abs(x);
      if (a > peak) peak = a;
    }
    if (ws / n > 1e-5) { sum += ws; count += n; }
  }
  return { rmsDb: count ? 10 * Math.log10(sum / count) : -120, peakDb: gainToDb(peak), active: count / rate };
}

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i += 1) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const angle = (-2 * Math.PI) / len;
    const wr = Math.cos(angle), wi = Math.sin(angle);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k += 1) {
        const ar = re[i + k], ai = im[i + k];
        const br = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci;
        const bi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        re[i + k] = ar + br; im[i + k] = ai + bi;
        re[i + k + len / 2] = ar - br; im[i + k + len / 2] = ai - bi;
        const t = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = t;
      }
    }
  }
}

/** Espectro promedio (FFT 8192, Hann) solo en los tramos que suenan. */
function averageSpectrum(samples, rate) {
  const N = 8192, hop = 4096;
  const power = new Float64Array(N / 2);
  const window = new Float32Array(N);
  for (let i = 0; i < N; i += 1) window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1));
  let frames = 0;
  const re = new Float64Array(N), im = new Float64Array(N);
  for (let start = 0; start + N <= samples.length; start += hop) {
    let energy = 0;
    for (let i = 0; i < N; i += 1) energy += samples[start + i] ** 2;
    if (energy / N < 1e-5) continue;            // silencio: no cuenta
    for (let i = 0; i < N; i += 1) { re[i] = samples[start + i] * window[i]; im[i] = 0; }
    fft(re, im);
    for (let k = 0; k < N / 2; k += 1) power[k] += re[k] * re[k] + im[k] * im[k];
    frames += 1;
  }
  if (!frames) return null;
  const binHz = rate / N;
  const level = (f, widthOct = 1 / 3) => {
    const lo = Math.max(1, Math.floor((f * 2 ** (-widthOct / 2)) / binHz));
    const hi = Math.min(N / 2 - 1, Math.ceil((f * 2 ** (widthOct / 2)) / binHz));
    let p = 0;
    for (let k = lo; k <= hi; k += 1) p += power[k];
    return 10 * Math.log10(p / (hi - lo + 1) / frames + 1e-20);
  };
  return { level, frames };
}

/** Recta de la pendiente tonal (dB contra octavas), robusta: descarta lo que sobresale. */
function tiltLine(level) {
  const points = [];
  for (let f = 50; f <= 12000; f *= 2 ** (1 / 6)) points.push({ x: Math.log2(f), y: level(f, 1 / 3) });
  let use = points;
  let a = 0, b = 0;
  for (let pass = 0; pass < 3; pass += 1) {
    const n = use.length;
    const mx = use.reduce((s, p) => s + p.x, 0) / n;
    const my = use.reduce((s, p) => s + p.y, 0) / n;
    let num = 0, den = 0;
    for (const p of use) { num += (p.x - mx) * (p.y - my); den += (p.x - mx) ** 2; }
    b = den ? num / den : 0;
    a = my - b * mx;
    use = points.filter((p) => Math.abs(p.y - (a + b * p.x)) < 6);
    if (use.length < 6) break;
  }
  return (f) => a + b * Math.log2(f);
}

async function legacySmartEq(){return desktopSmartEq();}

async function autoGainStage() {
  if(T.recording){status("Detén la grabación antes de analizar",true);return;}
  const track = selectedTrack();
  if (!track) return;
  let level = null;
  let source = "";
  const dry = await renderTrackDry(track, false);
  if (dry) {
    level = measureLevel(dry.samples, dry.rate);
    source = `${level.active.toFixed(1)} s con música de sus tomas`;
  } else if (A?.input) {
    status("Toca fuerte, como en la canción, durante 3 segundos…", true);
    level = await measureInput(3);
    source = "3 s de la entrada en vivo";
  } else {
    $("gainReadout").textContent = "Sin tomas para medir: graba algo o activa la entrada y toca.";
    return;
  }
  if (level.rmsDb < -80) {
    $("gainReadout").textContent = "No se escuchó nada: revisa la entrada o la toma.";
    return;
  }
  let trim = -18 - level.rmsDb;
  let note = "";
  if (level.peakDb + trim > -1) {
    trim = -1 - level.peakDb;
    note = ` El pico manda: queda en ${(level.rmsDb + trim).toFixed(1)} dBFS RMS para no pasar −1 dBFS.`;
  }
  track.fx.trim = clamp(Math.round(trim * 10) / 10, -24, 24);
  if (A) syncEngine(A);
  commit("gain staging");
  renderRack();
  $("gainReadout").textContent = `Nivel medido. Ajuste de ganancia aplicado: ${fmtDb(track.fx.trim)}. Puedes revisarlo en Ajustes manuales.`;
  status(`Nivel ajustado en ${track.name}. ⌘Z para deshacer.`);
}

function measureInput(seconds) {
  return new Promise((resolve) => {
    const data = new Float32Array(A.inputMeter.fftSize);
    let sum = 0, count = 0, peak = 0;
    const timer = setInterval(() => {
      A.inputMeter.getFloatTimeDomainData(data);
      let ws = 0;
      for (const x of data) { ws += x * x; peak = Math.max(peak, Math.abs(x)); }
      if (ws / data.length > 1e-5) { sum += ws; count += data.length; }
    }, 40);
    setTimeout(() => {
      clearInterval(timer);
      resolve({ rmsDb: count ? 10 * Math.log10(sum / count) : -120, peakDb: gainToDb(peak), active: seconds });
    }, seconds * 1000);
  });
}

/** Loudness integrado (ITU-R BS.1770, ponderación K a 48 kHz, compuertas absoluta y relativa). */
function integratedLufs(buffer) {
  const rate = buffer.sampleRate;
  const filtered = [];
  for (let c = 0; c < buffer.numberOfChannels; c += 1) {
    const x = buffer.getChannelData(c);
    const y = new Float32Array(x.length);
    const stages = [
      { b: [1.53512485958697, -2.69169618940638, 1.19839281085285], a: [-1.69065929318241, 0.73248077421585] },
      { b: [1, -2, 1], a: [-1.99004745483398, 0.99007225036621] },
    ];
    let input = x;
    for (const { b, a } of stages) {
      let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
      for (let i = 0; i < input.length; i += 1) {
        const v = b[0] * input[i] + b[1] * x1 + b[2] * x2 - a[0] * y1 - a[1] * y2;
        x2 = x1; x1 = input[i]; y2 = y1; y1 = v;
        y[i] = v;
      }
      input = y.slice();
    }
    filtered.push(input);
  }
  const block = Math.floor(rate * 0.4), hop = Math.floor(rate * 0.1);
  const loud = [];
  for (let start = 0; start + block <= filtered[0].length; start += hop) {
    let z = 0;
    for (const ch of filtered) {
      let s = 0;
      for (let i = start; i < start + block; i += 1) s += ch[i] * ch[i];
      z += s / block;
    }
    loud.push(z);
  }
  const lk = (z) => -0.691 + 10 * Math.log10(z + 1e-20);
  const abs = loud.filter((z) => lk(z) > -70);
  if (!abs.length) return -Infinity;
  const relGate = lk(abs.reduce((s, z) => s + z, 0) / abs.length) - 10;
  const gated = abs.filter((z) => lk(z) > relGate);
  return lk(gated.reduce((s, z) => s + z, 0) / gated.length);
}

//==============================================================================
// Exportar: la misma cadena que en vivo, renderizada sin prisa

function encodeWav24(buffer) {
  const channels = buffer.numberOfChannels, rate = buffer.sampleRate, samples = buffer.length;
  const out = new Uint8Array(44 + samples * channels * 3);
  const view = new DataView(out.buffer);
  const write = (offset, text) => { for (let i = 0; i < text.length; i += 1) out[offset + i] = text.charCodeAt(i); };
  write(0, "RIFF"); view.setUint32(4, 36 + samples * channels * 3, true); write(8, "WAVE");
  write(12, "fmt "); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, channels, true);
  view.setUint32(24, rate, true); view.setUint32(28, rate * channels * 3, true); view.setUint16(32, channels * 3, true); view.setUint16(34, 24, true);
  write(36, "data"); view.setUint32(40, samples * channels * 3, true);
  const data = [];
  for (let c = 0; c < channels; c += 1) data.push(buffer.getChannelData(c));
  let offset = 44;
  for (let i = 0; i < samples; i += 1) {
    for (let c = 0; c < channels; c += 1) {
      const v = Math.round(clamp(data[c][i], -1, 1) * 8388607);
      out[offset] = v & 255; out[offset + 1] = (v >> 8) & 255; out[offset + 2] = (v >> 16) & 255;
      offset += 3;
    }
  }
  return new Blob([out], { type: "audio/wav" });
}

function recordingFileName(track, clip) {
  const raw = `${track?.name || "Pista"} - ${clip?.name || "Toma"}`.replace(/[\\/:*?"<>|]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  return `${raw || "Grabacion"}.wav`;
}

function clipsToSave(explicit) {
  const audio = (list) => (list || []).filter((clip) => clip && clip.kind === "audio" && clip.bufferId && buffers.get(clip.bufferId));
  const given = audio(explicit);
  if (given.length) return given;
  const selected = audio(project.tracks.flatMap((track) => track.clips.filter((clip) => ui.sel?.has(clip.id))));
  if (selected.length) return selected;
  const all = audio(project.tracks.flatMap((track) => track.clips));
  return all.length ? [all[all.length - 1]] : [];
}

let saveRecordingBusy = false;
async function promptSaveRecording(explicit) {
  if (saveRecordingBusy) return;
  if (T.recording) { status("Detén la grabación para guardarla en una carpeta", true); return; }
  const clips = clipsToSave(explicit);
  if (!clips.length) { status("No hay una grabación para guardar", true); return; }
  const items = [];
  const seen = new Set();
  for (const clip of clips) {
    if (seen.has(clip.bufferId)) continue;
    seen.add(clip.bufferId);
    const track = project.tracks.find((item) => item.clips.includes(clip));
    items.push({ buffer: buffers.get(clip.bufferId), name: recordingFileName(track, clip) });
  }
  if (!items.length) { status("No hay una grabación para guardar", true); return; }
  saveRecordingBusy = true;
  try {
    if (typeof saveNow === "function") void saveNow();
    const bridge = globalThis.capzuleFiles;
    if (!bridge?.pickWav || !bridge?.writeWav) {
      for (const item of items) {
        const blob = encodeWav24(item.buffer);
        const link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = item.name;
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 30000);
      }
      status(items.length === 1 ? "Grabación guardada en la carpeta que elegiste" : `${items.length} grabaciones guardadas`);
      return;
    }
    const picked = await bridge.pickWav({ names: items.map((item) => item.name) });
    if (picked?.canceled || !picked.files?.length) return;
    status(items.length === 1 ? "Guardando la grabación…" : "Guardando las grabaciones…", true);
    let saved = 0;
    for (let i = 0; i < items.length; i += 1) {
      const file = picked.files[i];
      if (!file?.path) break;
      const bytes = new Uint8Array(await encodeWav24(items[i].buffer).arrayBuffer());
      const wrote = await bridge.writeWav({ path: file.path, bytes });
      if (wrote?.canceled) break;
      saved += 1;
    }
    if (saved) status(saved === 1 ? "Grabación guardada en la carpeta que elegiste" : `${saved} grabaciones guardadas en la misma carpeta`);
  } catch (error) {
    status(`No se pudo guardar la grabación: ${error?.message || "error"}`, true);
  } finally {
    saveRecordingBusy = false;
  }
}

async function renderMix() {
  let endBeat = contentEndBeats();
  if (!endBeat && project.drums.on && VOICES.some((voice) => project.drums.steps[voice].some(Boolean))) endBeat = 16;
  if (!endBeat) return null;
  endBeat = Math.ceil(endBeat / 4) * 4;
  const rate = 48000;
  const seconds = endBeat * spb() + 2.5;                // colas del eco y la sala
  const ctx = new OfflineAudioContext(2, Math.ceil(rate * seconds), rate);
  await rigPrepare(ctx);
  await rigPrepareProjectAmps(ctx,project.tracks);
  const e = buildEngine(ctx, false);
  const seg = { beat: 0, time: 0, end: endBeat };
  scheduleAudioClips(e, seg, null);
  for (let beat = 0; beat < endBeat; beat += 0.25) scheduleStep(e, beat, beat * spb(), null, false);
  const rendered = await ctx.startRendering();
  await new Promise(resolve=>setTimeout(resolve,0));
  if(rigSupersonicFailures.has(ctx))throw rigSupersonicFailures.get(ctx);
  return rendered;
}

async function exportMix() {
  if (T.recording) return;
  status("Exportando la mezcla…", true);
  let rendered;
  try { rendered = await renderMix(); }
  catch(error) { console.error("No se pudo exportar la mezcla",error); status(`No se pudo exportar: ${error.message}`,true); return; }
  if (!rendered) {
    status("No hay nada que exportar: graba, importa o programa la batería");
    return;
  }
  let peak = 0;
  for (let c = 0; c < rendered.numberOfChannels; c += 1) {
    const d = rendered.getChannelData(c);
    for (let i = 0; i < d.length; i += 1) { const a = Math.abs(d[i]); if (a > peak) peak = a; }
  }
  const peakDb = gainToDb(peak);
  const lufs = integratedLufs(rendered);
  const blob = encodeWav24(rendered);
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `Capzule-mezcla-${new Date().toISOString().slice(0, 10)}.wav`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  const advice = peakDb > -0.1
    ? `<li class="warn">El pico llega a <b>${peakDb.toFixed(1)} dBFS</b>: hay recorte. Baja el master unos ${(peakDb + 1).toFixed(1)} dB y vuelve a exportar.</li>`
    : peakDb > -1
      ? `<li>Pico a ${peakDb.toFixed(1)} dBFS: queda muy justo para MP3/streaming; mejor dejar −1 dBFS.</li>`
      : `<li>Pico a <b>${peakDb.toFixed(1)} dBFS</b>: con margen, sin recortes.</li>`;
  showReport("EXPORTADO", `<p>${link.download} · ${rendered.duration.toFixed(1)} s · 48 kHz · 24 bits · ${(blob.size / 1048576).toFixed(1)} MB</p>
    <ul>
      <li>Loudness integrado: <b>${Number.isFinite(lufs) ? lufs.toFixed(1) : "—"} LUFS</b> (las plataformas normalizan cerca de −14).</li>
      ${advice}
      <li>Pasó por la misma cadena que escuchas: trim, pasa altos, Prisma EQ, drive, envíos, paneo, faders y master. Sin compresor de master.</li>
    </ul>`, null);
  status(`Mezcla exportada · ${Number.isFinite(lufs) ? lufs.toFixed(1) : "—"} LUFS · pico ${peakDb.toFixed(1)} dBFS`);
}

//==============================================================================
// Informes y menú contextual

let reportAction = null;
function showReport(title, html, onApply) {
  $("smartEqModalTitle").textContent = title;
  $("smartEqModalContent").innerHTML = html;
  reportAction = onApply;
  $("btnApplySmartEq").classList.toggle("hidden", !onApply);
  $("smartEqModal").classList.remove("hidden");
}

function closeModals() {
  $("smartEqModal").classList.add("hidden");
  $("helpModal").classList.add("hidden");
  hideMenu();
}

function showMenu(x, y, items) {
  const menu = $("contextMenu");
  menu.innerHTML = "";
  for (const item of items) {
    if (item === "-") {
      menu.appendChild(Object.assign(document.createElement("div"), { className: "menu-sep" }));
      continue;
    }
    const row = document.createElement("button");
    row.type = "button";
    row.className = `menu-item${item.checked ? " checked" : ""}${item.danger ? " danger" : ""}`;
    row.disabled = !!item.disabled;
    row.innerHTML = `<span>${escapeHtml(item.label)}</span><kbd>${escapeHtml(item.keys || "")}</kbd>`;
    row.addEventListener("click", () => { hideMenu(); item.run(); });
    menu.appendChild(row);
  }
  menu.classList.remove("hidden");
  const rect = menu.getBoundingClientRect();
  menu.style.left = `${Math.min(x, window.innerWidth - rect.width - 8)}px`;
  menu.style.top = `${Math.min(y, window.innerHeight - rect.height - 8)}px`;
}

function hideMenu() {
  $("contextMenu").classList.add("hidden");
}

function clipMenu(event, track, clip) {
  event.preventDefault();
  if (!ui.sel.has(clip.id)) ui.sel = new Set([clip.id]);
  renderLanes();
  const count = ui.sel.size;
  const items = [];
  const stack = clip.take ? track.clips.filter((item) => item.take?.group === clip.take.group && item.start < clipEnd(clip) && clipEnd(item) > clip.start)
    .sort((a, b) => a.take.number - b.take.number) : [];
  for (const take of stack) items.push({ label: `Toma ${take.take.number}`, checked: !take.muted, run: () => chooseTake(track, take) });
  if (stack.length) items.push("-");
  items.push({ label: "Dividir en el cabezal", keys: "⌘T", run: () => splitAt(ui.playBeat) });
  items.push({ label: "Repetir a continuación", keys: "⌘R", run: repeatSelection });
  items.push({ label: clip.muted ? "Activar" : "Silenciar", run: () => { for (const { clip: c } of selectedClips()) c.muted = !clip.muted; commit("silenciar toma"); renderLanes(); reschedule(); } });
  items.push({ label: "Normalizar a −18 dBFS RMS", run: () => normalizeClips() });
  items.push({ label: "Ganancia de la toma a 0 dB", disabled: !(clip.gainDb), run: () => { for (const { clip: c } of selectedClips()) c.gainDb = 0; commit("ganancia de toma"); renderLanes(); reschedule(); } });
  items.push({ label: "Renombrar…", disabled: count > 1, run: () => {
    const name = prompt("Nombre de la toma", clip.name);
    if (name && name.trim()) { clip.name = name.trim(); commit("renombrar toma"); renderLanes(); }
  } });
  items.push("-");
  items.push({ label: count > 1 ? `Borrar ${count} tomas` : "Borrar toma", keys: "⌫", danger: true, run: deleteSelection });
  showMenu(event.clientX, event.clientY, items);
}

async function normalizeClips() {
  const notes = [];
  for (const { clip } of selectedClips()) {
    if (clip.kind !== "audio") continue;
    const buffer = buffers.get(clip.bufferId);
    const from = Math.floor(clip.offset * buffer.sampleRate);
    const to = Math.min(buffer.length, Math.floor((clip.offset + clip.dur) * buffer.sampleRate));
    const level = measureLevel(buffer.getChannelData(0).subarray(from, to), buffer.sampleRate);
    if (level.rmsDb < -80) continue;
    let gain = -18 - level.rmsDb;
    if (level.peakDb + gain > -1) gain = -1 - level.peakDb;
    clip.gainDb = Math.round(clamp(gain, -30, 24) * 10) / 10;
    notes.push(`${clip.name}: ${fmtDb(clip.gainDb)}`);
  }
  if (!notes.length) {
    status("Nada que normalizar (las tomas de la demo son notas, no audio)");
    return;
  }
  commit("normalizar");
  renderLanes();
  reschedule();
  status(`Normalizado a −18 dBFS RMS (sin pasar −1 dBFS de pico): ${notes.join(" · ")}`);
}

//==============================================================================
// Dibujo: pistas, tomas, regla

function peakOf(bufferId) {
  const buffer = buffers.get(bufferId);
  if (!buffer) return null;
  const count = Math.ceil(buffer.length / PEAK_STEP);
  const cached = peaksCache.get(bufferId);
  if (cached && cached.length === count) return cached;
  const data = buffer.getChannelData(0);
  const peaks = new Float32Array(count);
  for (let p = 0; p < peaks.length; p += 1) {
    let m = 0;
    const end = Math.min(data.length, (p + 1) * PEAK_STEP);
    for (let i = p * PEAK_STEP; i < end; i += 1) { const a = Math.abs(data[i]); if (a > m) m = a; }
    peaks[p] = m;
  }
  peaksCache.set(bufferId, peaks);
  return peaks;
}

function inkOf(hex) {
  const n = parseInt(hex.slice(1), 16);
  const mix = (channel) => Math.max(0, Math.round(channel * 0.38));
  return `rgb(${mix((n >> 16) & 255)}, ${mix((n >> 8) & 255)}, ${mix(n & 255)})`;
}

function refreshAll() {
  renderTracks();
  renderLanes();
  renderRack();
  renderDrums();
  syncTransportUi();
  drawRuler();
}

function syncTransportUi() {
  $("bpmInput").value = String(project.bpm);
  $("btnLoop").classList.toggle("active", project.cycle.on);
  $("btnMetronome").classList.toggle("active", project.metronome);
  $("countInSelect").value = String(project.countIn);
  $("masterVolume").value = String(project.masterDb);
  $("masterVolumeDb").textContent = fmtDb(project.masterDb);
  const armed = project.tracks.filter((track) => track.arm).length;
  $("armedDisplay").textContent = armed > 1 ? `REC ${armed} pistas` : `REC ${armed}/1`;
  $("armedDisplay").classList.toggle("hot", armed > 0);
}

function selectTrack(index) {
  if (ui.selTrack === index) return;
  const oldIndex = ui.selTrack;
  ui.selTrack = index;
  const headers = $("trackHeadersList")?.querySelectorAll(".track-header-row");
  if (headers && headers[oldIndex]) headers[oldIndex].classList.remove("selected");
  if (headers && headers[index]) headers[index].classList.add("selected");
  const lanes = $("trackLanesList")?.querySelectorAll(".track-lane-row");
  if (lanes && lanes[oldIndex]) lanes[oldIndex].classList.remove("selected");
  if (lanes && lanes[index]) lanes[index].classList.add("selected");
  $("activeTrackTag").textContent = selectedTrack() ? `${ui.selTrack + 1}: ${selectedTrack().name}` : "—";
  renderRack();
}

function renderTracks() {
  if (typeof invalidateMeterFillsCache === "function") invalidateMeterFillsCache();
  const headers = $("trackHeadersList");
  headers.innerHTML = "";
  const n = project.tracks.length;
  $("trackCountLabel").textContent=String(n);
  project.tracks.forEach((track, index) => {
    const header = document.createElement("div");
    header.className = `track-header-row${index === ui.selTrack ? " selected" : ""}${track.arm ? " armed" : ""}`;
    header.innerHTML=desktopTrackHeader(track,index);initTrackPanKnob(header,track);
    header.addEventListener("pointerdown", () => selectTrack(index));
    header.querySelector(".track-name-badge").addEventListener("dblclick", (event) => renameTrack(event.target, track));
    header.querySelectorAll("[data-act]").forEach((button) => {
      button.addEventListener("click", async (event) => {
        event.stopPropagation();
        const act = button.dataset.act;
        if (act === "fx") { ui.selTrack = index; openGear("tab-studio-fx", true); refreshAll(); return; }
        if (act === "delete") { deleteTrack(index); return; }
        if (act === "keep") { saveTrackForArtisan(track); return; }
        if (act === "arm") {
          if (event.altKey) {
            const next = !track.arm;
            project.tracks.forEach((item) => { item.arm = false; });
            track.arm = next;
          } else {
            track.arm = !track.arm;
          }
        } else if (act === "monitor") {
          await desktopToggleMonitor(track);return;
        } else {
          track[act] = !track[act];
        }
        if (A) syncEngine(A);
        commit(act === "arm" ? "armar" : act === "monitor" ? "escuchar entrada" : act === "mute" ? "mute" : "solo");
        renderTracks();
        syncTransportUi();
      });
    });
    header.querySelector(".track-input-row select").onchange=event=>setTrackInput(track,Number(event.target.value));
    const vol = header.querySelector(".track-vol-slider");
    vol.addEventListener("input", () => {
      track.volumeDb = parseFloat(vol.value);
      header.querySelector(".track-db").textContent = track.volumeDb <= -60 ? "−∞" : fmtDb(track.volumeDb);
      if (A) applyStrip(A, A.strips.get(track.id), track);
    });
    vol.addEventListener("change", () => commit(`volumen de ${track.name}`));
    vol.addEventListener("dblclick", () => { vol.value = "0"; vol.dispatchEvent(new Event("input")); commit(`volumen de ${track.name}`); });
    const pan = header.querySelector(".track-pan");
    pan.addEventListener("input", () => {
      track.pan = parseFloat(pan.value);
      pan.title = `Panorama ${panText(track.pan)}`;header.querySelector(".pan-readout").textContent=panText(track.pan);const kd=header.querySelector(".pan-knob-dial");if(kd)kd.style.setProperty("--pan-angle",(track.pan*135)+"deg");
      if (A) applyStrip(A, A.strips.get(track.id), track);
    });
    pan.addEventListener("change", () => commit(`paneo de ${track.name}`));
    pan.addEventListener("dblclick", () => { pan.value = "0"; pan.dispatchEvent(new Event("input")); commit(`paneo de ${track.name}`); });
    headers.appendChild(header);
  });
  const filler = document.createElement("div");
  filler.className = "track-header-filler";
  headers.appendChild(filler);
  $("activeTrackTag").textContent = selectedTrack() ? `${ui.selTrack + 1}: ${selectedTrack().name}` : "—";
}

function panText(pan) {
  const p = Math.round(Math.abs(pan) * 100);
  return p === 0 ? "C" : `${pan < 0 ? "L" : "R"}${p}`;
}

function renameTrack(element, track) {
  const input = document.createElement("input");
  input.className = "track-name-edit";
  input.value = track.name;
  element.replaceWith(input);
  input.focus();
  input.select();
  const done = (save) => {
    if (save && input.value.trim()) {
      track.name = input.value.trim().slice(0, 40);
      if (A) syncEngine(A);                 // el papel puede cambiar (voz: sin drive)
      commit("renombrar pista");
    }
    refreshAll();
  };
  input.addEventListener("keydown", (event) => {
    event.stopPropagation();
    if (event.key === "Enter") done(true);
    if (event.key === "Escape") done(false);
  });
  input.addEventListener("blur", () => done(true));
}

function renderLanes() {
  const lanes = $("trackLanesList");
  lanes.innerHTML = "";
  const width = songBeats() * ui.pxPerBeat;
  const grid = $("timelineGrid");
  grid.style.minWidth = `${width}px`;
  grid.style.setProperty("--beat", `${ui.pxPerBeat}px`);
  const clips = project.tracks.reduce((sum, track) => sum + track.clips.length, 0);


  project.tracks.forEach((track, index) => {
    const lane = document.createElement("div");
    lane.className = `track-lane-row${index === ui.selTrack ? " selected" : ""}`;
    lane.style.width = `${width}px`;
    lane.dataset.track = String(index);
    const ordered = [...track.clips].sort((a, b) => (a.muted === b.muted ? 0 : a.muted ? -1 : 1));   // las apagadas debajo
    for (const clip of ordered) lane.appendChild(clipElement(track, index, clip));
    lane.addEventListener("pointerdown", (event) => {
      if (cutArmed && event.button === 0) { event.preventDefault(); beginCutGesture(event, index); return; }
      if (event.target.closest(".audio-clip") || event.button !== 0) return;
      selectTrack(index);
      ui.sel.clear();
      seek(snap(event.offsetX / ui.pxPerBeat, event.shiftKey));
      renderLanes();
    });
    lane.addEventListener("dragover", (event) => { event.preventDefault(); lane.classList.add("drop"); });
    lane.addEventListener("dragleave", () => lane.classList.remove("drop"));
    lane.addEventListener("drop", (event) => {
      event.preventDefault();
      lane.classList.remove("drop");
      const files = [...event.dataTransfer.files].filter((file) => file.type.startsWith("audio/") || /\.(wav|aiff?|mp3|m4a|flac|ogg|webm)$/i.test(file.name));
      if (files.length) importFiles(files, index, snap(event.offsetX / ui.pxPerBeat, event.shiftKey));
    });
    lanes.appendChild(lane);
  });
  paintCycleShade();
  paintPlayhead();
}

function clipElement(track, trackIndex, clip) {
  const el = document.createElement("div");
  const selected = ui.sel.has(clip.id);
  el.className = `audio-clip${selected ? " selected" : ""}${clip.muted ? " muted" : ""}`;
  const widthPx = Math.max(6, clipBeats(clip) * ui.pxPerBeat);
  el.style.left = `${clip.start * ui.pxPerBeat}px`;
  el.style.width = `${widthPx}px`;
  el.style.background = clip.muted ? "#5a5f66" : track.color;
  el.style.color = inkOf(clip.muted ? "#5a5f66" : track.color);
  el.dataset.clip = clip.id;
  const badges = [];
  if (clip.take) badges.push(`Toma ${clip.take.number}${clip.muted ? " (apagada)" : ""}`);
  else if (clip.muted) badges.push("(silenciada)");
  if (clip.gainDb) badges.push(fmtDb(clip.gainDb));
  el.innerHTML = `<div class="clip-title-bar">${escapeHtml([clip.take ? "" : clip.name, ...badges].filter(Boolean).join(" · "))}</div>
    <canvas class="clip-waveform-canvas"></canvas><span class="clip-edge left"></span><span class="clip-edge right"></span>`;
  el.addEventListener("pointerdown", (event) => startClipDrag(event, track, trackIndex, clip));
  el.addEventListener("contextmenu", (event) => clipMenu(event, track, clip));
  const canvas = el.querySelector("canvas");
  requestAnimationFrame(() => drawWave(canvas, clip, widthPx, el.style.color));
  return el;
}

function drawWave(canvas, clip, widthPx, ink) {
  const width = Math.max(4, Math.floor(widthPx));
  const height = ROW - 22;
  const ratio = window.devicePixelRatio || 1;
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  const pen = canvas.getContext("2d");
  pen.scale(ratio, ratio);
  pen.fillStyle = ink;
  const mid = height / 2, half = height * 0.46;
  if (clip.kind === "audio") {
    const peaks = peakOf(clip.bufferId);
    const buffer = buffers.get(clip.bufferId);
    if (!peaks || !buffer) return;
    const g = dbToGain(clip.gainDb || 0);
    const secondsPerPx = clip.dur / width;
    for (let x = 0; x < width; x += 1) {
      const p0 = Math.floor(((clip.offset + x * secondsPerPx) * buffer.sampleRate) / PEAK_STEP);
      const p1 = Math.max(p0 + 1, Math.floor(((clip.offset + (x + 1) * secondsPerPx) * buffer.sampleRate) / PEAK_STEP));
      let m = 0;
      for (let p = p0; p < p1 && p < peaks.length; p += 1) if (peaks[p] > m) m = peaks[p];
      const len = Math.max(0.5, Math.min(1, m * g) * half);
      pen.fillRect(x, mid - len, 1, len * 2);
    }
  } else {
    // Notas de la demo: una barrita por nota
    const pxBeat = width / clip.length;
    for (const note of clip.notes) {
      const beat = note.beat - (clip.noteOffset || 0);
      if (beat < 0 || beat >= clip.length) continue;
      const y = height - 6 - ((Math.log2(note.freq / 70) / 3.5) * (height - 12));
      pen.fillRect(beat * pxBeat, clamp(y, 2, height - 4), Math.max(2, note.dur * pxBeat - 1), 3);
    }
  }
}

function paintPlayhead() {
  const beat = T.playing ? currentBeat() : ui.playBeat;
  $("playheadLine").style.left = `${beat * ui.pxPerBeat}px`;
  const bar = Math.floor(beat / 4) + 1;
  const quarter = Math.floor(mod(beat, 4)) + 1;
  const ticks = Math.floor(mod(beat, 1) * 100);
  const barsStr = `${String(bar).padStart(3, "0")}.${quarter}.${String(ticks).padStart(2, "0")}`;
  const counterBars = $("counterBars");
  if (counterBars && counterBars.textContent !== barsStr) counterBars.textContent = barsStr;
  const seconds = Math.max(0, beat * spb());
  const secStr = `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}.${Math.floor((seconds % 1) * 10)}`;
  const counterTime = $("counterTime");
  if (counterTime && counterTime.textContent !== secStr) counterTime.textContent = secStr;
}

function paintCycleShade() {
  const shade = $("cycleShade");
  const show = project.cycle.on && cycleValid();
  shade.classList.toggle("hidden", !show);
  if (show) {
    shade.style.left = `${project.cycle.start * ui.pxPerBeat}px`;
    shade.style.width = `${(project.cycle.end - project.cycle.start) * ui.pxPerBeat}px`;
  }
}

function drawRuler() {
  const canvas = $("rulerCanvas");
  const width = songBeats() * ui.pxPerBeat;
  const ratio = window.devicePixelRatio || 1;
  canvas.width = width * ratio;
  canvas.height = RULER_H * ratio;
  canvas.style.width = `${width}px`;
  canvas.style.height = `${RULER_H}px`;
  const pen = canvas.getContext("2d");
  pen.scale(ratio, ratio);
  pen.fillStyle = "#272b30";
  pen.fillRect(0, 0, width, RULER_H);
  pen.fillStyle = "#1d2024";
  pen.fillRect(0, 0, width, STRIP_H);
  if (cycleValid()) {
    const x1 = project.cycle.start * ui.pxPerBeat, x2 = project.cycle.end * ui.pxPerBeat;
    pen.fillStyle = project.cycle.on ? "rgba(61,155,233,0.75)" : "rgba(138,145,152,0.35)";
    pen.fillRect(x1, 2, x2 - x1, STRIP_H - 4);
    pen.fillStyle = project.cycle.on ? "#fff" : "#c8ccd0";
    pen.font = "700 9px Capzule Ubuntu, sans-serif";
    if (x2 - x1 > 48) pen.fillText(project.cycle.on ? "CICLO" : "ciclo (L)", x1 + 5, 11);
  }
  pen.font = "700 11px Capzule Ubuntu, sans-serif";
  const beats = songBeats();
  const labelEvery = ui.pxPerBeat * 4 < 34 ? 2 : 1;
  for (let beat = 0; beat <= beats; beat += 1) {
    const x = beat * ui.pxPerBeat;
    if (beat % 4 === 0) {
      pen.fillStyle = "#8a9198";
      pen.fillRect(x, STRIP_H + 12, 1, RULER_H - STRIP_H - 12);
      if ((beat / 4) % labelEvery === 0) {
        pen.fillStyle = "#d9dcdf";
        pen.fillText(String(beat / 4 + 1), x + 3, STRIP_H + 12);
      }
    } else {
      pen.fillStyle = "#3b4047";
      pen.fillRect(x, RULER_H - 8, 1, 8);
    }
  }
  pen.fillStyle = "#131517";
  pen.fillRect(0, STRIP_H, width, 1);
}

//==============================================================================
// Arrastrar tomas (mover, entre pistas, copiar con ⌥) y recortar los bordes

function startClipDrag(event, track, trackIndex, clip) {
  if (event.button !== 0) return;
  if (cutArmed) { event.preventDefault(); event.stopPropagation(); beginCutGesture(event, trackIndex); return; }
  event.stopPropagation();
  hideMenu();
  const el = event.currentTarget;
  const rect = el.getBoundingClientRect();
  const edge = event.clientX - rect.left < 7 ? "left" : rect.right - event.clientX < 7 ? "right" : null;
  ui.selTrack = trackIndex;

  let deselectOnClick = false;
  if (event.shiftKey || event.metaKey) {
    if (ui.sel.has(clip.id)) deselectOnClick = true;
    else ui.sel.add(clip.id);
  } else if (!ui.sel.has(clip.id)) {
    ui.sel = new Set([clip.id]);
  }
  renderTracks();
  renderLanes();
  renderRack();

  const x0 = event.clientX, y0 = event.clientY;
  const lanesTop = () => $("trackLanesList").getBoundingClientRect().top;
  const startRow = Math.floor((y0 - lanesTop()) / ROW);
  let moved = false, duplicated = false;
  let items = selectedClips().map(({ track: t, clip: c }) => ({ clip: c, from: project.tracks.indexOf(t), start: c.start, offset: c.offset, dur: c.dur, length: c.length, noteOffset: c.noteOffset || 0 }));
  const original = { start: clip.start, offset: clip.offset, dur: clip.dur, length: clip.length, noteOffset: clip.noteOffset || 0 };
  let frame = 0;

  const move = (ev) => {
    const dxBeats = (ev.clientX - x0) / ui.pxPerBeat;
    if (!moved && Math.abs(ev.clientX - x0) < 3 && Math.abs(ev.clientY - y0) < 3) return;
    moved = true;
    const free = ev.shiftKey;
    if (edge) {
      trimClip(clip, edge, original, dxBeats, free);
    } else {
      if (ev.altKey && !duplicated) {
        // ⌥: las originales se quedan y se mueven copias
        duplicated = true;
        items = items.map((item) => {
          const copy = structuredClone(item.clip);
          copy.id = nextId("c");
          project.tracks[item.from].clips.push(copy);
          return { ...item, clip: copy };
        });
        ui.sel = new Set(items.map((item) => item.clip.id));
      }
      const step = gridStep();
      let delta = free || !step ? dxBeats : Math.round(dxBeats / step) * step;
      delta = Math.max(delta, -Math.min(...items.map((item) => item.start)));
      let rows = Math.floor((ev.clientY - lanesTop()) / ROW) - startRow;
      const minFrom = Math.min(...items.map((item) => item.from)), maxFrom = Math.max(...items.map((item) => item.from));
      rows = clamp(rows, -minFrom, project.tracks.length - 1 - maxFrom);
      for (const item of items) {
        item.clip.start = item.start + delta;
        const target = project.tracks[item.from + rows];
        const current = project.tracks.find((t) => t.clips.includes(item.clip));
        if (current !== target) {
          current.clips = current.clips.filter((c) => c !== item.clip);
          target.clips.push(item.clip);
        }
      }
      ui.selTrack = clamp(trackIndex + rows, 0, project.tracks.length - 1);
    }
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => { renderLanes(); drawRuler(); });
  };
  const up = () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    if (moved) {
      commit(edge ? "recortar toma" : duplicated ? "copiar toma" : "mover toma");
      refreshAll();
      reschedule();
    } else if (deselectOnClick) {
      ui.sel.delete(clip.id);
      renderLanes();
    } else if (!event.shiftKey && !event.metaKey && ui.sel.size > 1) {
      ui.sel = new Set([clip.id]);
      renderLanes();
    }
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
}

function trimClip(clip, edge, original, dxBeats, free) {
  const minBeats = 0.05;
  if (edge === "left") {
    let newStart = snap(original.start + dxBeats, free);
    let delta = newStart - original.start;
    if (clip.kind === "audio") {
      delta = clamp(delta, -original.offset / spb(), original.dur / spb() - minBeats);
      clip.offset = original.offset + delta * spb();
      clip.dur = original.dur - delta * spb();
    } else {
      delta = clamp(delta, -original.noteOffset, original.length - minBeats);
      clip.noteOffset = original.noteOffset + delta;
      clip.length = original.length - delta;
    }
    clip.start = Math.max(0, original.start + delta);
  } else {
    const newEnd = snap(original.start + (clip.kind === "audio" ? original.dur / spb() : original.length) + dxBeats, free);
    if (clip.kind === "audio") {
      const buffer = buffers.get(clip.bufferId);
      clip.dur = clamp((newEnd - clip.start) * spb(), minBeats * spb(), buffer.duration - clip.offset);
    } else {
      clip.length = Math.max(minBeats, newEnd - clip.start);
    }
  }
}

//==============================================================================
// Regla: el ciclo se dibuja en la franja de arriba; abajo se mueve el cabezal

function wireRuler() {
  const canvas = $("rulerCanvas");
  canvas.addEventListener("pointerdown", (event) => {
    if (cutArmed && event.button === 0) { event.preventDefault(); beginCutGesture(event, null); return; }
    const beatAt = (ev) => Math.max(0, (ev.clientX - canvas.getBoundingClientRect().left) / ui.pxPerBeat);
    const y = event.offsetY;
    if (y > STRIP_H) {
      seek(beatAt(event));
      const move = (ev) => seek(beatAt(ev));
      const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      return;
    }
    if (T.recording) return;
    const anchor = snap(beatAt(event), event.shiftKey);
    const { start, end } = project.cycle;
    const x = beatAt(event);
    const near = 6 / ui.pxPerBeat;
    const mode = !cycleValid() ? "new" : Math.abs(x - start) < near ? "start" : Math.abs(x - end) < near ? "end" : x > start && x < end ? "move" : "new";
    let moved = false;
    const move = (ev) => {
      moved = true;
      const b = snap(beatAt(ev), ev.shiftKey);
      if (mode === "new") {
        project.cycle.start = Math.min(anchor, b);
        project.cycle.end = Math.max(anchor, b);
        if (cycleValid()) project.cycle.on = true;
      } else if (mode === "start") project.cycle.start = Math.min(b, end - 0.25);
      else if (mode === "end") project.cycle.end = Math.max(b, start + 0.25);
      else {
        const delta = Math.max(-start, b - anchor);
        project.cycle.start = start + delta;
        project.cycle.end = end + delta;
      }
      drawRuler();
      paintCycleShade();
      syncTransportUi();
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      if (!moved && mode === "move") toggleCycle();
      else if (moved) { commit("ciclo"); reschedule(); }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  });
}

function toggleCycle() {
  if (T.recording) {
    status("El ciclo no se cambia mientras se graba");
    return;
  }
  if (!cycleValid() || project.cycle.end <= 0) {
    const bar = Math.floor(ui.playBeat / 4) * 4;
    project.cycle.start = bar;
    project.cycle.end = bar + 16;
  }
  project.cycle.on = !project.cycle.on;
  commit("ciclo");
  drawRuler();
  paintCycleShade();
  syncTransportUi();
  reschedule();
  status(project.cycle.on ? `Ciclo: compás ${project.cycle.start / 4 + 1} al ${project.cycle.end / 4 + 1} · grabando en ciclo, cada vuelta es una toma` : "Ciclo apagado");
}

//==============================================================================
// Rack: el canal de la pista seleccionada

function formatParam(name, v) {
  if (name === "trim" || name === "driveLevel") return fmtDb(v);
  if (name === "hpf") return v < 20 ? "Apagado" : `${Math.round(v)} Hz`;
  if (name === "delayTime") return `${Math.round(v * 1000)} ms`;
  if (name === "size") return v < 0.34 ? "Chica" : v < 0.67 ? "Media" : "Grande";
  return `${Math.round(v * 100)}%`;
}

function knobValue(knob) {
  const name = knob.dataset.param;
  if (knob.dataset.scope === "space") return project.space[name];
  return selectedTrack()?.fx[name] ?? 0;
}

function setKnobView(knob, value) {
  const min = parseFloat(knob.dataset.min), max = parseFloat(knob.dataset.max);
  const t = (clamp(value, min, max) - min) / (max - min || 1);
  knob.querySelector(".knob-dial").style.transform = `rotate(${-140 + t * 280}deg)`;
  knob.parentElement.querySelector(".k-val").textContent = formatParam(knob.dataset.param, value);
}

function wireKnobs() {
  document.querySelectorAll(".rotary-knob").forEach((knob) => {
    knob.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      const min = parseFloat(knob.dataset.min), max = parseFloat(knob.dataset.max);
      const startY = event.clientY;
      const start = knobValue(knob);
      const move = (ev) => {
        const fine = ev.shiftKey ? 0.2 : 1;
        let v = clamp(start + ((startY - ev.clientY) / 160) * (max - min) * fine, min, max);
        if (knob.dataset.param === "trim" || knob.dataset.param === "driveLevel") v = Math.round(v * 10) / 10;
        if (knob.dataset.param === "hpf") v = v < 20 ? 0 : Math.round(v);
        if (knob.dataset.scope === "space") project.space[knob.dataset.param] = v;
        else if (selectedTrack()) selectedTrack().fx[knob.dataset.param] = v;
        setKnobView(knob, v);
        if (A) syncEngine(A);
        drawEq();
      };
      const up = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        commit("ajuste del canal");
        renderTracks();
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
    });
    knob.addEventListener("dblclick", () => {
      const defaults = { trim: 0, hpf: 0, driveLevel: 0, drive: 0.3, tone: 0.6, delaySend: 0, reverbSend: 0, delayTime: 0.375, feedback: 0.3, size: 0.5 };
      const v = defaults[knob.dataset.param] ?? 0;
      if (knob.dataset.scope === "space") project.space[knob.dataset.param] = v;
      else if (selectedTrack()) selectedTrack().fx[knob.dataset.param] = v;
      setKnobView(knob, v);
      if (A) syncEngine(A);
      commit("ajuste del canal");
      drawEq();
    });
  });
}

function legacyBuildEqSliders() {
  const row = $("eqSliders");
  row.innerHTML = EQ_LABELS.map((label, i) => `
    <div class="band-slider-col">
      <span class="band-freq">${label}</span>
      <input type="range" class="eq-slider" data-band="${i}" min="-12" max="12" step="0.5" value="0" title="Doble clic: 0 dB">
      <span class="band-val">0 dB</span>
    </div>`).join("");
  row.querySelectorAll(".eq-slider").forEach((slider) => {
    const band = parseInt(slider.dataset.band, 10);
    slider.addEventListener("input", () => {
      const track = selectedTrack();
      if (!track) return;
      track.fx.eq[band] = parseFloat(slider.value);
      slider.parentElement.querySelector(".band-val").textContent = fmtDb(track.fx.eq[band]);
      if (A) syncEngine(A);
      drawEq();
    });
    slider.addEventListener("change", () => commit("Prisma EQ"));
    slider.addEventListener("dblclick", () => { slider.value = "0"; slider.dispatchEvent(new Event("input")); commit("Prisma EQ"); });
  });
}

function renderRackBase() {
  const track = selectedTrack();
  $("activeTrackTag").textContent = track ? `${ui.selTrack + 1}: ${track.name}` : "—";
  if (!track) return;
  document.querySelectorAll(".rotary-knob").forEach((knob) => setKnobView(knob, knobValue(knob)));
  document.querySelectorAll(".eq-slider").forEach((slider) => {
    const band = parseInt(slider.dataset.band, 10);
    slider.value = String(track.fx.eq[band]);
    slider.parentElement.querySelector(".band-val").textContent = fmtDb(track.fx.eq[band]);
  });
  $("swPrismaEq").checked = track.fx.eqOn;
  const voice = roleOf(track) === "voz";
  $("swDrive").checked = track.fx.driveOn && !voice;
  $("swDrive").disabled = voice;
  $("driveNote").textContent = voice
    ? "La distorsión está desactivada para las pistas identificadas como voz."
    : track.fx.driveOn ? "La distorsión está encendida en esta pista." : "La distorsión está apagada. Enciéndela para escuchar su efecto.";
  drawEq();
}

/** La curva real: la respuesta de los filtros del canal (pasa altos + Prisma). */
function drawEq() {
  const canvas = $("prismaCurveCanvas");
  const pen = canvas.getContext("2d");
  const { width, height } = canvas;
  pen.clearRect(0, 0, width, height);
  const xOf = (f) => (Math.log10(f / 20) / Math.log10(20000 / 20)) * width;
  const yOf = (db) => height / 2 - db * (height / 30);
  pen.strokeStyle = "rgba(255,255,255,0.07)";
  pen.lineWidth = 1;
  for (const f of [50, 100, 200, 500, 1000, 2000, 5000, 10000]) { pen.beginPath(); pen.moveTo(xOf(f), 0); pen.lineTo(xOf(f), height); pen.stroke(); }
  pen.beginPath(); pen.moveTo(0, yOf(0)); pen.lineTo(width, yOf(0)); pen.stroke();
  const track = selectedTrack();
  if (!track) return;
  const n = 200;
  const freqs = new Float32Array(n);
  for (let i = 0; i < n; i += 1) freqs[i] = 20 * 1000 ** (i / (n - 1));
  const total = new Float32Array(n).fill(0);
  const filters=previewFilters(track);const mag=new Float32Array(n),phase=new Float32Array(n);total.fill(track.fx.eqOn?(track.fx.eqOutput||0):0);for(const filter of filters){filter.getFrequencyResponse(freqs,mag,phase);for(let i=0;i<n;i++)total[i]+=gainToDb(mag[i]);}
  pen.strokeStyle = track.fx.eqOn ? "#3d9be9" : "#5a5f66";
  pen.lineWidth = 2;
  pen.beginPath();
  for (let i = 0; i < n; i += 1) {
    const y = clamp(yOf(total[i]), 1, height - 1);
    if (i === 0) pen.moveTo(xOf(freqs[i]), y); else pen.lineTo(xOf(freqs[i]), y);
  }
  pen.stroke();
}

function renderDrums() {
  if (typeof cachedStepPads !== "undefined") {
    cachedStepPads = null;
    lastStepColumn = -1;
  }
  const table = $("stepSequencerTable");
  table.innerHTML = "";
  $("swDrums").checked = project.drums.on;
  $("drumPatternSelect").value = project.drums.pattern || "";
  $("drumVolume").value = String(project.drums.volumeDb);
  $("drumVolumeDb").textContent = fmtDb(project.drums.volumeDb);
  for (const voice of VOICES) {
    const row = document.createElement("div");
    row.className = "step-row";
    row.innerHTML = `<div class="step-row-label">${voice}</div>`;
    const pads = document.createElement("div");
    pads.className = "step-pads-row";
    project.drums.steps[voice].forEach((on, index) => {
      const pad = document.createElement("button");
      pad.type = "button";
      pad.className = `step-pad${on ? " active" : ""}`;
      pad.addEventListener("click", () => {
        project.drums.steps[voice][index] = project.drums.steps[voice][index] ? 0 : 1;
        pad.classList.toggle("active", !!project.drums.steps[voice][index]);
        const e = ensureLive();
        if (project.drums.steps[voice][index]) drumHit(e.ctx, e.drumBus, voice, e.ctx.currentTime, 0.8);
        commit("batería");
      });
      pads.appendChild(pad);
    });
    row.appendChild(pads);
    table.appendChild(row);
  }
}

function openGear(tab, forceOpen) { if (tab === "tab-drums") tab = "tab-studio-fx";
  const gear = $("gearSection");
  const button = document.querySelector(`.gear-tab-btn[data-tab="${tab}"]`);
  const open = !gear.classList.contains("is-closed");
  if (open && button.classList.contains("active") && !forceOpen) {
    gear.classList.add("is-closed");
    return;
  }
  gear.classList.remove("is-closed");
  button.click();
}

//==============================================================================
// Medidores y cabezal (cada cuadro)

const meterData = new Float32Array(2048);
function peakOfAnalyser(analyser) {
  if (!analyser) return 0;
  const size = Math.min(meterData.length, analyser.fftSize || 512);
  const data = meterData.subarray(0, size);
  analyser.getFloatTimeDomainData(data);
  let peak = 0;
  for (let i = 0; i < size; i += 1) { const a = Math.abs(data[i]); if (a > peak) peak = a; }
  return peak;
}

const meterLevels = new Map();
function meterHeight(peak) {
  const db = gainToDb(peak);
  return clamp((db + 60) / 60, 0, 1);
}

let cachedMeterFills = null;
const lastMeterHeights = new Map();
const lastMeterHots = new Map();
const lastMeterClips = new Map();
let cachedStepPads = null;
let lastStepColumn = -1;

function invalidateMeterFillsCache() {
  cachedMeterFills = null;
  lastMeterHeights.clear();
  lastMeterHots.clear();
  lastMeterClips.clear();
}

function frame() {
  clearTimeout(T.idleTimer);
  let maxMeterLevel = 0;
  if (A) {
    A._inputPeakByCh ||= new Map();
    A._inputPeakByCh.clear();
    const readInputCh = (ch) => {
      if (A._inputPeakByCh.has(ch)) return A._inputPeakByCh.get(ch);
      const an = (typeof getChannelMeter === "function" ? getChannelMeter(A, ch) : A.channelMeters?.get(ch)) || (ch === 0 ? A.inputMeter : null) || A.inputMeter;
      const p = an ? peakOfAnalyser(an) : 0;
      A._inputPeakByCh.set(ch, p);
      return p;
    };
    const left = peakOfAnalyser(A.meterL), right = peakOfAnalyser(A.meterR);
    const decay = (key, value) => { const v = Math.max(value, (meterLevels.get(key) || 0) * 0.85); meterLevels.set(key, v); if (v > maxMeterLevel) maxMeterLevel = v; return v; };
    const l = decay("L", left), r = decay("R", right);
    $("needleLeft").style.width = `${meterHeight(l) * 100}%`;
    $("needleRight").style.width = `${meterHeight(r) * 100}%`;
    $("needleLeft").classList.toggle("hot", l > 0.5);
    $("needleRight").classList.toggle("hot", r > 0.5);
    if (left >= 0.999 || right >= 0.999) ui.clipLatched = true;
    $("masterClipLed").classList.toggle("clip", ui.clipLatched);

    if (!cachedMeterFills || cachedMeterFills.length !== project.tracks.length) {
      cachedMeterFills = Array.from(document.querySelectorAll(".track-meter-fill"));
    }
    const fills = cachedMeterFills;
    project.tracks.forEach((track, index) => {
      const strip = A.strips.get(track.id);
      const fill = fills[index];
      if (!strip || !fill) return;
      let peak = peakOfAnalyser(strip.meter);
      if ((track.arm || T.recording) && !track.monitor && A.input) {
        const ch = typeof selectedInputChannel === "function" ? selectedInputChannel(track) : (track.inputChannel || 0);
        peak = Math.max(peak, readInputCh(ch));
      }
      const v = decay(track.id, peak);
      const h = Math.round(meterHeight(v) * 1000) / 10;
      const prevH = lastMeterHeights.get(track.id);
      if (prevH === undefined || Math.abs(h - prevH) >= 0.4 || (h === 0 && prevH > 0) || (prevH === 0 && h > 0)) {
        fill.style.width = `${h}%`;
        fill.style.height = `${h}%`;
        lastMeterHeights.set(track.id, h);
      }
      const isHot = v > 0.5;
      if (lastMeterHots.get(track.id) !== isHot) {
        fill.classList.toggle("hot", isHot);
        lastMeterHots.set(track.id, isHot);
      }
      const isClip = peak >= 0.999;
      if (lastMeterClips.get(track.id) !== isClip) {
        fill.classList.toggle("clip", isClip);
        lastMeterClips.set(track.id, isClip);
      }
    });
    const metroFlash = T.playing && project.metronome && mod(currentBeat(), 1) < 0.12;
    $("metronomePulse").classList.toggle("flash", metroFlash);
  }
  if (T.playing) {
    paintPlayhead();
    const beat = currentBeat();
    const stepCol = Math.floor(mod(beat, 4) * 4);
    if (stepCol !== lastStepColumn) {
      if (!cachedStepPads || cachedStepPads.length === 0) {
        cachedStepPads = Array.from(document.querySelectorAll(".step-pad"));
      }
      if (cachedStepPads.length) {
        for (let i = 0; i < cachedStepPads.length; i++) {
          const isCurrent = i % 16 === stepCol;
          if (cachedStepPads[i].classList.contains("current") !== isCurrent) {
            cachedStepPads[i].classList.toggle("current", isCurrent);
          }
        }
      }
      lastStepColumn = stepCol;
    }
    if (T.recording) {
      const neededWidth = songBeats() * ui.pxPerBeat;
      const gridEl = $("timelineGrid");
      if (gridEl && neededWidth > parseFloat(gridEl.style.minWidth || "0") + 0.5) {
        renderLanes();
        drawRuler();
      }
    }
    followPlayhead(beat);
  }
  if (T.playing || T.recording || A?.input || maxMeterLevel >= 5e-4) {
    T.raf = requestAnimationFrame(frame);
  } else if (A) {
    T.idleTimer = setTimeout(() => { T.raf = requestAnimationFrame(frame); }, 100);
  }
}

function followPlayhead(beat) {
  const area = $("timelineScrollArea");
  const x = beat * ui.pxPerBeat;
  if (x > area.scrollLeft + area.clientWidth * 0.92 || x < area.scrollLeft) area.scrollLeft = Math.max(0, x - area.clientWidth * 0.05);
}

//==============================================================================
// Proyectos: nuevo, demo

function noteList(pattern, scale, beats) {
  const notes = [];
  const cellBeats = pattern.length * 0.5;
  for (let start = 0; start + cellBeats <= beats; start += cellBeats) {
    pattern.forEach((degree, index) => notes.push({ beat: start + index * 0.5, freq: scale[degree], dur: 0.42 }));
  }
  return notes;
}

function newProject() {
  if (T.playing) stopTransport(false);
  const before = JSON.stringify(project);
  project = newProjectData();
  const track = makeTrack("Pista 1");
  track.arm = true;
  project.tracks.push(track);
  ui.sel.clear();
  ui.selTrack = 0;
  ui.playBeat = 0;
  if (A) { A.strips.forEach((s) => { s.pan.disconnect(); }); A.strips.clear(); syncEngine(A); }
  undoHistory.undo.push({ snap: before, label: "proyecto nuevo" });
  undoHistory.redo = [];
  undoHistory.last = JSON.stringify(project);
  scheduleSave();
  refreshAll();
  status("Proyecto nuevo · ⌘Z vuelve al anterior");
}

function loadDemo() {
  newProject();
  project.bpm = 158;
  project.drums.steps = emptySteps();
  project.drums.pattern = "";
  const beats = 32;
  project.tracks[0].name = "Guitarra rítmica";
  project.tracks[0].pan = -0.6;
  project.tracks[0].clips.push({ id: nextId("c"), kind: "synth", start: 0, length: beats, noteOffset: 0, gainDb: 0, muted: false, name: "Riff", take: null,
    notes: noteList([0, 0, 2, 3, 4, 3, 2, 0, 0, 2, 4, 7, 4, 3, 2, 0], [82.41, 98, 110, 123.47, 146.83, 164.81, 196, 220], beats) });
  const lead = makeTrack("Guitarra aguda");
  lead.pan = 0.6;
  lead.arm = false;
  lead.clips.push({ id: nextId("c"), kind: "synth", start: 0, length: beats, noteOffset: 0, gainDb: -3, muted: false, name: "Respuesta", take: null,
    notes: noteList([4, 3, 2, 4, 5, 4, 2, 0], [196, 220, 246.94, 261.63, 293.66, 329.63, 349.23, 392], beats) });
  project.tracks.push(lead);
  project.tracks[0].arm = false;
  const voice = makeTrack("Voz");
  voice.arm = true;
  voice.fx.hpf = 80;
  project.tracks.push(voice);
  ui.selTrack = 2;
  if (A) syncEngine(A);
  commit("demo");
  refreshAll();
  status("Demo a 158 BPM · la pista Voz está armada: activa la entrada y pulsa R");
}

//==============================================================================
// Teclado y botones

let taps = [];
function tapTempo() {
  const now = performance.now();
  taps = taps.filter((time) => now - time < 2000);
  taps.push(now);
  if (taps.length >= 2) {
    const gaps = taps.slice(1).map((time, index) => time - taps[index]);
    setBpm(60000 / (gaps.reduce((s, g) => s + g, 0) / gaps.length));
  }
}

function setBpm(value) {
  const beat = T.playing ? currentBeat() : ui.playBeat;
  project.bpm = clamp(Math.round(value), 40, 280);
  ui.playBeat = beat;
  $("bpmInput").value = String(project.bpm);
  commit("tempo");
  refreshAll();
  reschedule();
}

function onKey(event) {
  if (event.target.closest("input[type=text], input[type=number], input:not([type]), textarea, select")) return;
  if (!$("loginOverlay").classList.contains("hidden")) return;
  const key = event.key.toLowerCase();
  const cmd = event.metaKey || event.ctrlKey;
  if (event.key === "Escape") {
    if (cutArmed) { finishCut(); status("Corte cancelado"); return; }
    closeModals(); ui.sel.clear(); renderLanes(); return;
  }
  if (event.key === "?") { $("helpModal").classList.toggle("hidden"); return; }
  if (cmd && key === "z") { event.preventDefault(); undoRedo(event.shiftKey); return; }
  if (cmd && key === "t") { event.preventDefault(); splitAt(T.playing ? currentBeat() : ui.playBeat); return; }
  if (cmd && key === "r") { event.preventDefault(); repeatSelection(); return; }
  if (cmd && key === "s" && !event.shiftKey && !event.altKey) { event.preventDefault(); promptSaveRecording(); return; }
  if (cmd && key === "a") { event.preventDefault(); ui.sel = new Set(project.tracks.flatMap((t) => t.clips.map((c) => c.id))); renderLanes(); return; }
  if (cmd && event.altKey && key === "n") { event.preventDefault(); addTrack(); return; }
  if (cmd) return;
  if (event.code === "Space") { event.preventDefault(); togglePlay(); }
  else if (key === "r") { event.preventDefault(); T.recording ? stopTransport(true) : startRecording(); }
  else if (key === "l") toggleCycle();
  else if (key === "x" && !event.shiftKey && !event.altKey) { event.preventDefault(); armCut(); }
  else if (key === "c") { project.metronome = !project.metronome; commit("metrónomo"); syncTransportUi(); }
  else if (key === "m" || key === "s" || key === "a") {
    const track = selectedTrack();
    if (!track) return;
    if (key === "a") {
      if (event.altKey) {
        const next = !track.arm;
        project.tracks.forEach((t) => { t.arm = false; });
        track.arm = next;
      } else {
        track.arm = !track.arm;
      }
    }
    else track[key === "m" ? "mute" : "solo"] = !track[key === "m" ? "mute" : "solo"];
    if (A) syncEngine(A);
    commit(key === "m" ? "mute" : key === "s" ? "solo" : "armar");
    renderTracks();
    syncTransportUi();
  }
  else if (key === "e") openGear("tab-studio-fx");
  else if (key === "b") openGear("tab-drums");
  else if (key === "h") zoom(1.4);
  else if (key === "g") zoom(1 / 1.4);
  else if (event.key === "Home" || event.key === "Enter") seek(0);
  else if (event.key === "Backspace" || event.key === "Delete") { event.preventDefault(); deleteSelection(); }
  else if (event.key === "ArrowLeft" || event.key === "ArrowRight") { event.preventDefault(); nudge(event.key === "ArrowLeft" ? -1 : 1, event.altKey); }
  else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
    event.preventDefault();
    ui.selTrack = clamp(ui.selTrack + (event.key === "ArrowUp" ? -1 : 1), 0, project.tracks.length - 1);
    refreshAll();
  }
}

function zoom(factor) {
  ui.pxPerBeat = clamp(ui.pxPerBeat * factor, 8, 200);
  renderLanes();
  drawRuler();
}

function wireUi() {
  $("btnPlay").addEventListener("click", togglePlay);
  $("btnRewind").addEventListener("click", () => seek(0));
  $("btnStop").addEventListener("click", stopButton);
  $("btnRecord").addEventListener("click", () => (T.recording ? stopTransport(true) : startRecording()));
  $("btnLoop").addEventListener("click", toggleCycle);
  $("btnMetronome").addEventListener("click", () => { project.metronome = !project.metronome; commit("metrónomo"); syncTransportUi(); });
  $("bpmDown").addEventListener("click", () => setBpm(project.bpm - 1));
  $("bpmUp").addEventListener("click", () => setBpm(project.bpm + 1));
  $("bpmInput").addEventListener("change", () => setBpm(parseFloat($("bpmInput").value) || 120));
  $("btnTapTempo").addEventListener("click", tapTempo);
  $("countInSelect").addEventListener("change", () => { project.countIn = parseInt($("countInSelect").value, 10); commit("cuenta previa"); });
  $("masterVolume").addEventListener("input", () => {
    project.masterDb = parseFloat($("masterVolume").value);
    $("masterVolumeDb").textContent = fmtDb(project.masterDb);
    if (A) applySpace(A);
  });
  $("masterVolume").addEventListener("change", () => commit("master"));
  $("masterVolume").addEventListener("dblclick", () => { $("masterVolume").value = "0"; $("masterVolume").dispatchEvent(new Event("input")); commit("master"); });
  $("masterClipLed").addEventListener("click", () => { ui.clipLatched = false; });
  $("btnOpenFx").addEventListener("click", () => openGear("tab-studio-fx"));
  $("btnOpenDrums").addEventListener("click", () => openGear("tab-drums"));
  $("btnCloseGear").addEventListener("click", () => $("gearSection").classList.add("is-closed"));
  $("btnLiveMic").addEventListener("click", () => desktopToggleMonitor());
  $("btnImport").addEventListener("click", () => $("importFile").click());
  $("importFile").addEventListener("change", () => {
    const files = [...$("importFile").files];
    $("importFile").value = "";
    if (files.length) importFiles(files, ui.selTrack, ui.playBeat);
  });
  $("btnExportWav").addEventListener("click", exportMix);
  $("btnSaveRecording").addEventListener("click", () => promptSaveRecording());
  $("btnNewProject").addEventListener("click", newProject);
  $("btnDemo").addEventListener("click", loadDemo);
  $("btnHelp").addEventListener("click", () => $("helpModal").classList.toggle("hidden"));
  $("btnCloseHelp").addEventListener("click", () => $("helpModal").classList.add("hidden"));
  $("btnZoomIn").addEventListener("click", () => zoom(1.4));
  $("btnZoomOut").addEventListener("click", () => zoom(1 / 1.4));
  $("btnAddTrack").addEventListener("click", () => addTrack());
  $("btnSplitClip").addEventListener("click", () => splitAt(T.playing ? currentBeat() : ui.playBeat));
  $("btnDuplicateClip").addEventListener("click", repeatSelection);
  $("btnDeleteClip").addEventListener("click", deleteSelection);
  $("drumPatternSelect").addEventListener("change", () => {
    const key = $("drumPatternSelect").value;
    project.drums.steps = DRUM_PRESETS[key] ? structuredClone(DRUM_PRESETS[key]) : emptySteps();
    project.drums.pattern = key;
    commit("ritmo");
    renderDrums();
  });
  $("btnDrumClear").addEventListener("click", () => { project.drums.steps = emptySteps(); project.drums.pattern = ""; commit("limpiar batería"); renderDrums(); });
  $("swDrums").addEventListener("change", () => { project.drums.on = $("swDrums").checked; if (A) applySpace(A); commit("batería"); });
  $("drumVolume").addEventListener("input", () => {
    project.drums.volumeDb = parseFloat($("drumVolume").value);
    $("drumVolumeDb").textContent = fmtDb(project.drums.volumeDb);
    if (A) applySpace(A);
  });
  $("drumVolume").addEventListener("change", () => commit("volumen de la batería"));
  document.querySelectorAll(".gear-tab-btn").forEach((button) => {
    button.addEventListener("click", () => {
      document.querySelectorAll(".gear-tab-btn").forEach((item) => item.classList.remove("active"));
      document.querySelectorAll(".gear-tab-pane").forEach((item) => item.classList.remove("active"));
      button.classList.add("active");
      $(button.dataset.tab).classList.add("active");
    });
  });
  $("swPrismaEq").addEventListener("change", () => { const t = selectedTrack(); if (!t) return; t.fx.eqOn = $("swPrismaEq").checked; if (A) syncEngine(A); commit("Prisma EQ"); drawEq(); });
  $("swDrive").addEventListener("change", () => { const t = selectedTrack(); if (!t) return; t.fx.driveOn = $("swDrive").checked; if (A) syncEngine(A); commit("drive"); renderRack(); renderTracks(); });
  $("btnSmartEqTrigger").addEventListener("click", smartEq);
  $("btnAutoMinus18").addEventListener("click", autoGainStage);
  $("btnCloseSmartEqModal").addEventListener("click", () => $("smartEqModal").classList.add("hidden"));
  $("btnApplySmartEq").addEventListener("click", () => { $("smartEqModal").classList.add("hidden"); if (reportAction) reportAction(); });
  $("btnLogout").addEventListener("click", logout);
  document.addEventListener("keydown", onKey);
  document.addEventListener("pointerdown", (event) => { if (!event.target.closest("#contextMenu")) hideMenu(); });
  $("timelineScrollArea").addEventListener("scroll", () => {
    $("rulerScroll").scrollLeft = $("timelineScrollArea").scrollLeft;
    if ($("trackHeadersList").scrollTop !== $("timelineScrollArea").scrollTop) $("trackHeadersList").scrollTop = $("timelineScrollArea").scrollTop;
    if (typeof closeTrackInputMenus === "function") closeTrackInputMenus();
  });
  $("trackHeadersList").addEventListener("scroll", () => {
    if ($("timelineScrollArea").scrollTop !== $("trackHeadersList").scrollTop) $("timelineScrollArea").scrollTop = $("trackHeadersList").scrollTop;
    if (typeof closeTrackInputMenus === "function") closeTrackInputMenus();
  });
  $("trackHeadersList")?.addEventListener("wheel", (event) => {
    $("timelineScrollArea").scrollTop += event.deltaY;
  }, { passive: true });
  $("timelineScrollArea").addEventListener("wheel", (event) => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    zoom(event.deltaY < 0 ? 1.15 : 1 / 1.15);
  }, { passive: false });
  // Soltar archivos en el espacio vacío: pistas nuevas
  const area = $("timelineScrollArea");
  area.addEventListener("dragover", (event) => event.preventDefault());
  area.addEventListener("drop", (event) => {
    if (event.target.closest(".track-lane-row")) return;
    event.preventDefault();
    const files = [...event.dataTransfer.files];
    if (files.length) importFiles(files, null, 0);
  });
  window.addEventListener("beforeunload", () => { if (store.timer) saveNow(); });
}

//==============================================================================
// Sesión

async function unlock(user) {
  $("loginOverlay").classList.add("hidden");
  $("appRoot").classList.remove("app-locked");
  $("sessionUserName").textContent = user;
  $("footerUserName").textContent = user;
  clearInterval(loginTimer);
  const restored = await restoreSaved();
  if (!project.tracks.length) {
    const track = makeTrack("Guitarra");
    track.arm = true;
    project.tracks.push(track);
    resetHistory();
    refreshAll();
  }
  status(restored ? "Proyecto recuperado de este navegador" : "Listo · Demo para escuchar algo, o activa la entrada y pulsa R");
}

async function login(event) {
  event.preventDefault();
  $("loginError").classList.add("hidden");
  $("btnLoginSubmit").disabled = true;
  try {
    const response = await fetch("/.netlify/functions/login", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ user: $("loginUser").value.trim(), pass: $("loginPass").value }),
    });
    if (!response.ok) {
      $("loginError").querySelector("span").textContent = response.status === 401
        ? "Credenciales inválidas. Comprueba usuario y contraseña."
        : "No se pudo comprobar el acceso. Inténtalo de nuevo.";
      $("loginError").classList.remove("hidden");
      return;
    }
    const data = await response.json();
    $("loginPass").value = "";
    unlock(data.user);
  } catch {
    $("loginError").classList.remove("hidden");
  } finally {
    $("btnLoginSubmit").disabled = false;
  }
}

async function logout(){const ok=await saveNow();if(ok)status('Sesión guardada en este Mac');}

// Desktop 0.8: local profile, real parametric response and measured DSP proposals.
let desktopReady;
let loginTimer=0;
let eqPreviewContext,eqPreviewNodes;
const desktopAudio=(()=>{try{return JSON.parse(localStorage.getItem('capzule.audio'))||{input:'',output:'',mono:0}}catch{return {input:'',output:'',mono:0}}})();
function normalizedEq(fx){fx.eqFreq ||= [...EQ_FREQS];fx.eqQ ||= Array(7).fill(1);fx.eqEnabled ||= Array(7).fill(true);fx.eqOutput ||=0;return fx}
function previewFilters(track){
 if(!eqPreviewContext){eqPreviewContext=new OfflineAudioContext(1,128,48000);eqPreviewNodes=Array.from({length:8},()=>eqPreviewContext.createBiquadFilter())}
 const fx=normalizedEq(track.fx);const hp=eqPreviewNodes[0];hp.type='highpass';hp.frequency.value=fx.hpf||10;hp.Q.value=Math.SQRT1_2;
 for(let i=0;i<7;i++){const node=eqPreviewNodes[i+1];node.type=i===0?'lowshelf':i===6?'highshelf':'peaking';node.frequency.value=clamp(fx.eqFreq[i],20,20000);node.Q.value=clamp(fx.eqQ[i],0.2,12);node.gain.value=fx.eqOn && fx.eqEnabled[i]?clamp(fx.eq[i],-18,18):0}
 return eqPreviewNodes;
}
function buildEqSliders(){
 const row=$('eqSliders');row.innerHTML=EQ_FREQS.map((frequency,i)=>`<div class="band-slider-col"><label class="band-freq"><input aria-label="Activar banda de ${channelBandNames[i].toLowerCase()}" type="checkbox" class="eq-enable" data-band="${i}" checked> ${channelBandNames[i]}</label><input aria-label="Nivel de ${channelBandNames[i].toLowerCase()}" type="range" class="eq-slider" data-band="${i}" min="-18" max="18" step="0.1" value="0" title="Doble clic: 0 dB"><span class="band-val">0 dB</span></div>`).join('');
 $('eqAdvancedFields').innerHTML=EQ_FREQS.map((frequency,i)=>`<div class="eq-band-advanced"><strong>${channelBandNames[i]}</strong><label>Frecuencia (Hz) <input aria-label="Frecuencia banda ${i+1}" class="eq-frequency" data-band="${i}" type="number" min="20" max="20000" step="1" value="${frequency}"></label><label>Ancho (Q) <input aria-label="Ancho banda ${i+1}" class="eq-quality" data-band="${i}" type="number" min="0.2" max="12" step="0.1" value="1" ${i===0||i===6?'disabled':''}></label></div>`).join('');
 document.querySelectorAll('#eqSliders input,#eqAdvancedFields input').forEach(input=>{
  const apply=()=>{const track=selectedTrack();if(!track)return;const fx=normalizedEq(track.fx),band=Number(input.dataset.band);if(input.classList.contains('eq-enable'))fx.eqEnabled[band]=input.checked;else{const value=Number(input.value);if(!Number.isFinite(value))return;if(input.classList.contains('eq-frequency'))fx.eqFreq[band]=clamp(value,20,20000);else if(input.classList.contains('eq-quality'))fx.eqQ[band]=clamp(value,0.2,12);else fx.eq[band]=clamp(value,-18,18)}if(A)syncEngine(A);row.querySelectorAll('.band-val')[band].textContent=fmtDb(fx.eq[band]);drawEq()};
  input.addEventListener('input',apply);input.addEventListener('change',()=>{apply();commit('EQ paramétrico')});
  if(input.classList.contains('eq-slider'))input.addEventListener('dblclick',()=>{input.value=0;apply();commit('Restablecer banda EQ')});
 });
}
function renderRack(){renderRackBase();const track=selectedTrack();if(!track)return;const fx=normalizedEq(track.fx);document.querySelectorAll('.eq-frequency').forEach((e,i)=>e.value=fx.eqFreq[i]);document.querySelectorAll('.eq-quality').forEach((e,i)=>e.value=fx.eqQ[i]);document.querySelectorAll('.eq-enable').forEach((e,i)=>e.checked=fx.eqEnabled[i]);$('eqOutputGain').value=fx.eqOutput;$('eqOutputValue').textContent=fmtDb(fx.eqOutput);renderPedals();renderDesktopChannel()}
function measureInWorker(samples,rate){return new Promise((resolve,reject)=>{const worker=new Worker('analysis-worker.js');const timeout=setTimeout(()=>{worker.terminate();reject(Error('El análisis excedió 20 segundos'))},20000);worker.onmessage=event=>{clearTimeout(timeout);worker.terminate();event.data.ok?resolve(event.data.result):reject(Error(event.data.error))};worker.onerror=error=>{clearTimeout(timeout);worker.terminate();reject(Error(error.message))};worker.postMessage({samples,rate},[samples.buffer])})}
let analysisBusy=false;
function eqFingerprint(track){return JSON.stringify({fx:track.fx,clips:track.clips,bpm:project.bpm})}
function desktopBalanceHtml(){
 const guide=CapzuleAnalysis.balanceGuide($('assistantRole')?.value);
 return `<h4>Primero el balance · ${escapeHtml(guide.label)}</h4><p>${escapeHtml(guide.advice)}</p><details><summary>Orden de trabajo y alcance</summary><p>Prepara las familias de instrumentos y revisa la suma en el master.</p><ol>${guide.steps.map(step=>`<li><b>${escapeHtml(step.label)}</b>: ${escapeHtml(step.advice)}</li>`).join('')}</ol><ul>${guide.notes.map(note=>`<li>${escapeHtml(note)}</li>`).join('')}</ul></details>`;
}
async function desktopSmartEq(forceProposal=false){
 if(T.recording){status('Detén la grabación antes de analizar. La escucha E puede seguir activa.',true);return}
 if(analysisBusy){status('Ya hay un análisis en curso');return}
 const track=selectedTrack();if(!track)return;const mode=$('assistantMode').value;if(mode==='manual'&&!forceProposal){status('Modo manual: no se generan ni aplican ajustes');return}
 normalizedEq(track.fx);const fingerprint=eqFingerprint(track),id=track.id;const goal=$('assistantGoal').value.trim();const purpose=$('assistantPurpose').value;
 if(CapzuleAnalysis.intent(goal)==='desconocido'){showReport('ASISTENTE LOCAL','<p>No entendí ese objetivo. Prueba «más brillo», «más cálida» o «suavizar agudos». No hay un modelo de lenguaje configurado.</p>',null);return}
 analysisBusy=true;showReport('ASISTENTE LOCAL · MIDIENDO','<p>Renderizando hasta 30 segundos de la pista. El análisis espectral se realiza en segundo plano.</p>',null);
 try{
  const dry=await renderTrackDry(track,true,30);if(!dry){showReport('ASISTENTE LOCAL','<p>Graba o importa una toma antes de analizar esta pista.</p>',null);return}
  const analysis=await measureInWorker(dry.samples,dry.rate);const proposal=CapzuleAnalysis.propose(analysis,track.fx.eqFreq,track.fx.eq,goal,{purpose});const changeList=proposal.changes.map(change=>`<li>B${change.band+1} · ${Math.round(change.frequency)} Hz: <b>${fmtDb(change.before)} → ${fmtDb(change.after)}</b><br>${escapeHtml(change.reason)}</li>`).join('');
  const apply=()=>{const target=project.tracks.find(t=>t.id===id);if(T.recording){status('No se aplica el análisis durante una grabación',true);return}if(!target||eqFingerprint(target)!==fingerprint){status('La pista cambió desde el análisis. Genera otra propuesta para respetar tus ajustes manuales.',true);return}for(const change of proposal.changes){if(!Number.isInteger(change.band)||change.band<0||change.band>6||!Number.isFinite(change.after)||Math.abs(change.after)>18){status('Propuesta inválida',true);return}}for(const change of proposal.changes){target.fx.eq[change.band]=change.after;target.fx.eqEnabled[change.band]=true}target.fx.eqOn=true;if(A)syncEngine(A);commit('Propuesta del asistente local');renderRack();status(`Propuesta aplicada en ${target.name}. ⌘Z para deshacer.`)};
  const html=`${desktopBalanceHtml()}<p><b>Objetivo: ${escapeHtml(track.name)}</b> · ${escapeHtml(goal||'Equilibrar')}<br>Muestra: ${(analysis.duration||0).toFixed(1)} s · RMS activo ${analysis.level.rmsDb.toFixed(1)} dBFS · pico ${analysis.level.peakDb.toFixed(1)} dBFS.</p><ul>${proposal.notes.map(note=>`<li>${escapeHtml(note)}</li>`).join('')}</ul><h4>EQ ${escapeHtml(proposal.label)} · parámetros propuestos</h4>${changeList?`<ul>${changeList}</ul>`:'<p>Sin cambios propuestos. Mantén los ajustes manuales.</p>'}<p>Rechaza cerrando esta ventana. Aplicar no modifica los archivos originales. Sin A/B igualada: no se estima una compensación de loudness.</p>`;
  if(!forceProposal && mode==='explicit' && proposal.changes.length){apply();closeModals()}else showReport('PROPUESTA · ANÁLISIS LOCAL',html,proposal.changes.length?apply:null);
 }catch(error){showReport('NO SE PUDO ANALIZAR',`<p>${escapeHtml(error.message)}</p>`,null)}finally{analysisBusy=false}
}
async function smartEq(){return desktopSmartEq(true)}
async function openDesktopAudio(){
 const devices=await navigator.mediaDevices.enumerateDevices();for(const [kind,id,key] of [['audioinput','desktopInput','input'],['audiooutput','desktopOutput','output']]){const select=$(id);select.replaceChildren(new Option('Predeterminada del sistema',''));devices.filter(d=>d.kind===kind).forEach((device,i)=>select.add(new Option(device.label||`${kind==='audioinput'?'Entrada':'Salida'} ${i+1}`,device.deviceId)));select.value=desktopAudio[key]||''}
 $('desktopMono').innerHTML=selectedTrack()?inputChoices(selectedTrack()):'<option value=0>Entrada 1</option><option value=1>Entrada 2</option>';$('desktopMono').value=String(selectedInputChannel(selectedTrack()));$('desktopAudioInfo').textContent=A?`${A.ctx.sampleRate} Hz · latencia informada ${(latencySeconds()*1000).toFixed(1)} ms (sin calibración física).`:'Autoriza el micrófono si no aparecen los nombres de tus dispositivos.';$('desktopAudioDialog').showModal();
}
async function optimizeSessionMemory(){
 if(T.recording||T.pendingRec){status('Espera a que termine la grabación antes de optimizar la RAM',true);return}
 const beforeBuffers=buffers.size;
 if(undoHistory.undo.length>10)undoHistory.undo.splice(0,undoHistory.undo.length-10);
 undoHistory.redo.length=0;
 await pruneOrphanBuffers();
 if(typeof levelCache!=='undefined'&&levelCache?.clear)levelCache.clear();
 if(typeof mediaPrune==='function')await mediaPrune();
 if(typeof mediaStore!=='undefined'&&mediaStore?.urls){
  for(const [vid,url] of mediaStore.urls){
   if(typeof mediaPreview!=='undefined'&&mediaPreview?.currentId===vid)continue;
   URL.revokeObjectURL(url);mediaStore.urls.delete(vid);
  }
 }
 if(A?.strips&&$('desktopPedalboard')?.hidden){
  for(const strip of A.strips.values()){
   if(strip.fxMeters){Object.values(strip.fxMeters).forEach(m=>{try{m.disconnect()}catch{}});strip.fxMeters=null}
  }
 }
 if(typeof Capa!=='undefined'&&Capa?.releaseIdleRam)Capa.releaseIdleRam();
 renderLanes();
 const freed=Math.max(0,beforeBuffers-buffers.size);
 status(freed?`✓ Memoria RAM optimizada: ${freed} ${freed===1?'buffer liberado':'buffers liberados'} y cachés gráficas limpiadas`:'✓ Memoria RAM optimizada: cachés de ondas y video depuradas');
}
async function desktopShutdown(){
 if(T.recording)finishRecording();const limit=performance.now()+10000;while(T.pendingRec){if(performance.now()>limit)throw Error('La toma todavía no termina de guardarse. Espera y vuelve a cerrar.');await new Promise(resolve=>setTimeout(resolve,50))}
 if(T.playing)stopTransport(false);if(A?.input)stopInput();if(!await saveNow())throw Error('No se pudo guardar la sesión. La ventana seguirá abierta.');return true;
}
function bootDesktop(){
 buildEqSliders();wireKnobs();wireRuler();wireUi();setupDesktopFeatures();setupDesktopChannel();refreshAll();
 $('loginOverlay').classList.add('hidden');$('appRoot').classList.remove('app-locked');$('sessionUserName').textContent='LOCAL';$('footerUserName').textContent='Este Mac';
 $('eqReset').onclick=()=>{const track=selectedTrack();if(!track)return;const fx=defaultFx();for(const key of ['eq','eqFreq','eqQ','eqEnabled','eqOutput'])track.fx[key]=fx[key];if(A)syncEngine(A);commit('Restablecer EQ');renderRack()};
 $('eqOutputGain').oninput=event=>{const track=selectedTrack();if(!track)return;track.fx.eqOutput=Number(event.target.value);$('eqOutputValue').textContent=fmtDb(track.fx.eqOutput);if(A)syncEngine(A);drawEq()};$('eqOutputGain').onchange=()=>{commit('Salida EQ');drawEq()};
 $('assistantBalance').onclick=()=>showReport('BALANCE ANTES DEL EQ',desktopBalanceHtml(),null);
 $('assistantAnalyze').onclick=()=>desktopSmartEq();$('assistantMode').onchange=()=>{$('assistantAnalyze').textContent=$('assistantMode').value==='explicit'?'Analizar y aplicar ajustes':'Analizar y mostrar sugerencia'};
 $('desktopAudio').onclick=openDesktopAudio;$('desktopAudioClose').onclick=()=>$('desktopAudioDialog').close();$('desktopAudioApply').onclick=async()=>{if(T.recording){status('Detén la grabación antes de cambiar dispositivos',true);return}const wasActive=!!A?.input;if(wasActive)stopInput();desktopAudio.input=$('desktopInput').value;desktopAudio.output=$('desktopOutput').value;desktopAudio.mono=Number($('desktopMono').value);if(selectedTrack())selectedTrack().inputChannel=desktopAudio.mono;localStorage.setItem('capzule.audio',JSON.stringify(desktopAudio));try{const e=ensureLive();if(desktopAudio.output){if(!e.ctx.setSinkId)throw Error('Este motor no permite elegir salida; usa Ajustes de Sonido de macOS');await e.ctx.setSinkId(desktopAudio.output)}else if(e.ctx.setSinkId)await e.ctx.setSinkId('');if(wasActive)await ensureInput();renderTracks();renderRack();$('desktopAudioDialog').close();status('Dispositivos actualizados')}catch(error){status(error.message,true)}};
 desktopReady=unlock('Este Mac').then(()=>{
  if(!project.tracks.length){
   const track=makeTrack('Guitarra');
   project.tracks.push(track);
   ui.selTrack=0;
   resetHistory();
  }
  if(selectedTrack())selectedTrack().arm=false;
  refreshAll();
  renderPedals();
  renderRack();
  $('footerEngine').textContent='Capsule V2.5.0 · guardado local en este Mac';
  status('Capsule V2.5.0 listo · E escucha la entrada sin grabar');
 });
}
bootDesktop();
