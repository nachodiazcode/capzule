'use strict';
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { Worker } = require('node:worker_threads');
const crypto = require('node:crypto');
const { MODEL_FILE, VOCAL_FILE, VOCAL_BYTES, MAX_SECONDS, STEMS, isAudioName, songTitle, trackName, humanProgress, splitArgs, vocalArgs, ffmpegArgs, orderStems } = require('../models/stem-core.js');

function register({ ipcMain, getWindow, app, dialog }) {
  let job = null;
  const stemIds = new Set([...STEMS.map(stem => stem.id), 'mix']);

  const authorized = event => {
    const win = getWindow();
    if (!win || event.sender !== win.webContents || !event.senderFrame?.url.startsWith('capzule://studio/')) throw Error('Origen no autorizado');
    return win;
  };
  const home = () => process.env.CAPZULE_STEMS_HOME || path.join(app.getPath('userData'), 'stems');
  const runtimeDir = () => path.join(home(), 'runtime');
  const modelsDir = () => path.join(home(), 'models');

  function walk(dir, name, found = []) {
    if (!fs.existsSync(dir)) return found;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full, name, found);
      else if (entry.name === name) found.push(full);
    }
    return found;
  }

  function binary() {
    return walk(runtimeDir(), 'stems-split')[0] || null;
  }

  function modelFile() {
    const file = path.join(modelsDir(), MODEL_FILE);
    try {
      if (fs.statSync(file).size > 90_000_000) return file;
    } catch { /* todavía no está */ }
    return null;
  }

  function vocalFile() {
    const file = path.join(modelsDir(), VOCAL_FILE);
    const part = `${file}.part`;
    try {
      if (!fs.existsSync(file) && fs.statSync(part).size === VOCAL_BYTES) fs.renameSync(part, file);
    } catch { /* no hay una descarga completa esperando */ }
    try {
      if (fs.statSync(file).size === VOCAL_BYTES) return file;
    } catch { /* la voz fina se baja la primera vez */ }
    return null;
  }

  function tool(name) {
    for (const dir of ['/opt/homebrew/bin', '/usr/local/bin']) {
      const file = path.join(dir, name);
      if (fs.existsSync(file)) return file;
    }
    return name;
  }

  function stopJob() {
    if (!job) return;
    job.cancelled = true;
    const worker = job.worker;
    if (worker) {
      try { worker.postMessage({ type: 'cancel' }); } catch { /* el ajuste ya terminó */ }
      try { worker.terminate(); } catch { /* el ajuste ya terminó */ }
    }
    const child = job.process;
    if (!child?.pid) return;
    try { process.kill(-child.pid, 'SIGTERM'); }
    catch { try { child.kill('SIGTERM'); } catch { /* el proceso ya terminó */ } }
  }

  function refineOut(event, dir) {
    const ids = STEMS.map(stem => stem.id);
    const script = path.join(__dirname, '..', 'models', 'stem-refine.js');
    return new Promise((resolve, reject) => {
      const worker = new Worker(script, { workerData: { dir, ids } });
      if (job) job.worker = worker;
      let settled = false;
      const finish = error => {
        if (settled) return;
        settled = true;
        if (job) job.worker = null;
        if (error) reject(error);
        else resolve();
      };
      worker.on('message', message => {
        if (message.type === 'progress') tell(event, `Ajustando las pistas contra la mezcla, ${Math.min(99, Math.round((message.fraction || 0) * 100))}%`);
        else if (message.type === 'done') finish();
        else if (message.type === 'error') {
          const error = Error(message.message || 'No se pudieron ajustar las pistas');
          error.cancelled = !!message.cancelled;
          finish(error);
        }
      });
      worker.once('error', finish);
      worker.once('exit', code => { if (!settled && code !== 0) finish(Error('El ajuste de pistas se detuvo')); });
    });
  }

  function tell(event, message) {
    if (message) event.sender.send('capzule-stems-progress', { message });
  }

  function run(event, command, args, phase, cwd) {
    return new Promise((resolve, reject) => {
      const child = spawn(command, args, {
        cwd,
        detached: true,
        env: { ...process.env, STEMS_HOME: home(), PATH: `/opt/homebrew/bin:/usr/local/bin:${process.env.PATH || ''}` }
      });
      if (job) job.process = child;
      let carry = '';
      let err = '';
      let lastLine = Date.now();
      const take = chunk => {
        err = (err + chunk.toString()).slice(-4000);
        carry += chunk.toString();
        const parts = carry.split(/\r|\n/);
        carry = parts.pop() || '';
        for (const line of parts) {
          const message = humanProgress(line);
          if (!message) continue;
          lastLine = Date.now();
          tell(event, message);
        }
      };
      const pulse = setInterval(() => {
        if (Date.now() - lastLine > 7000) tell(event, phase);
      }, 8000);
      const finish = () => clearInterval(pulse);
      child.stdout.on('data', take);
      child.stderr.on('data', take);
      child.once('error', error => { finish(); reject(error.code === 'ENOENT' ? Error(`No encuentro ${path.basename(command)}`) : error); });
      child.once('close', code => {
        finish();
        if (job?.cancelled) reject(Error('Separación cancelada'));
        else if (code === 0) resolve();
        else {
          const tail = err.trim().split(/\r|\n/).map(line => line.trim()).filter(Boolean).slice(-4).join(' ');
          reject(Error((humanProgress(tail) || tail || `El separador terminó con código ${code}`).slice(0, 300)));
        }
      });
    });
  }

  function assertAudio(file) {
    let resolved;
    try { resolved = fs.realpathSync(file); }
    catch { throw Error('No encuentro ese archivo'); }
    const stat = fs.statSync(resolved);
    if (!stat.isFile()) throw Error('Eso no es un archivo de audio');
    if (!isAudioName(resolved)) throw Error('Capzule separa mp3, wav, aiff, flac y m4a');
    return resolved;
  }

  function durationSeconds(file) {
    return new Promise(resolve => {
      const child = spawn(tool('ffprobe'), ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], {
        env: { ...process.env, PATH: `/opt/homebrew/bin:/usr/local/bin:${process.env.PATH || ''}` }
      });
      let out = '';
      child.stdout.on('data', chunk => { out += chunk; });
      child.once('error', () => resolve(0));
      child.once('close', code => {
        const value = Number(String(out).trim());
        resolve(code === 0 && Number.isFinite(value) ? value : 0);
      });
    });
  }

  async function installerScript() {
    const packed = path.join(__dirname, '..', '..', 'scripts', 'stems-engine.sh');
    const insideAsar = packed.includes(`${path.sep}app.asar${path.sep}`);
    if (!insideAsar && fs.existsSync(packed)) return packed;
    let text;
    try { text = fs.readFileSync(packed, 'utf8'); }
    catch { return null; }
    const copy = path.join(home(), 'stems-engine.sh');
    await fsp.writeFile(copy, text, { mode: 0o755 });
    return copy;
  }

  async function ensureEngine(event) {
    const coreReady = !!(binary() && modelFile());
    if (coreReady && vocalFile()) return;
    const script = await installerScript();
    if (!script) {
      if (coreReady) return;
      throw Error('Falta el instalador del separador');
    }
    tell(event, coreReady ? 'Descargando el modelo fino de voz.' : 'Descargando el separador. La primera vez son unos 150 MB.');
    try {
      await run(event, '/bin/bash', [script], 'Sigue descargando el separador…', path.dirname(script));
    } catch (error) {
      if (job?.cancelled || /cancelad/i.test(error.message || '')) throw error;
      if (coreReady) return;
      throw error;
    }
    if (!binary() || !modelFile()) throw Error('El separador no quedó instalado');
  }

  async function separateVocals(event, exe, mix, dir) {
    const model = vocalFile();
    if (!model) return false;
    const vocalDir = path.join(dir, 'vocal');
    await fsp.rm(vocalDir, { recursive: true, force: true });
    await fsp.mkdir(vocalDir, { recursive: true });
    tell(event, 'Primero la voz, con el modelo más limpio.');
    try {
      await run(event, exe, vocalArgs(model, mix, vocalDir, 'gpu'), 'Sigue en la GPU, separando la voz…', path.dirname(exe));
    } catch (error) {
      if (job?.cancelled || /cancelad/i.test(error.message || '')) throw Error('Separación cancelada');
      await fsp.rm(vocalDir, { recursive: true, force: true });
      await fsp.mkdir(vocalDir, { recursive: true });
      tell(event, 'La voz sigue en el procesador.');
      await run(event, exe, vocalArgs(model, mix, vocalDir, 'cpu'), 'Sigue en el procesador, separando la voz…', path.dirname(exe));
    }
    const produced = path.join(vocalDir, 'vocals.wav');
    try { await fsp.access(produced); } catch { return false; }
    return produced;
  }

  function jobDir(id) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(id || ''))) throw Error('Separación desconocida');
    const dir = path.join(home(), 'jobs', id);
    const resolved = path.resolve(dir);
    if (!resolved.startsWith(path.resolve(home()) + path.sep)) throw Error('Separación desconocida');
    return resolved;
  }

  function stemFile(id, stem) {
    if (!stemIds.has(stem)) throw Error('Pista desconocida');
    const file = path.join(jobDir(id), 'out', `${stem}.wav`);
    if (!file.startsWith(jobDir(id) + path.sep)) throw Error('Pista desconocida');
    return file;
  }

  async function separateFile(event, payload) {
    if (job) throw Error('Ya se está separando una canción');
    job = { cancelled: false, process: null };
    const id = crypto.randomUUID();
    const dir = path.join(home(), 'jobs', id);
    let ok = false;
    try {
      await ensureEngine(event);
      if (job.cancelled) throw Error('Separación cancelada');
      await fsp.mkdir(path.join(dir, 'out'), { recursive: true });
      let source;
      let name;
      if (typeof payload === 'string') {
        source = assertAudio(payload);
        name = path.basename(source);
      } else {
        name = String(payload?.name || 'cancion.wav');
        if (!isAudioName(name)) throw Error('Ese archivo no es audio');
        const audio = Buffer.from(payload.audio || []);
        if (!audio.length) throw Error('El archivo llegó vacío');
        source = path.join(dir, `source${path.extname(name).toLowerCase() || '.wav'}`);
        await fsp.writeFile(source, audio);
      }
      const seconds = await durationSeconds(source);
      if (seconds > MAX_SECONDS) throw Error(`Esa canción dura ${Math.ceil(seconds / 60)} minutos. En este Mac el límite son 15, para que quepa en la memoria.`);
      const title = songTitle(name);
      const minutes = seconds ? Math.max(1, Math.round(seconds / 60)) : 0;
      tell(event, minutes ? `Leyendo «${title}». Dura unos ${minutes} min y tarda un poco más.` : `Leyendo «${title}».`);
      const mix = path.join(dir, 'mix.wav');
      await run(event, tool('ffmpeg'), ffmpegArgs(source, mix), 'Leyendo la canción…');
      if (job.cancelled) throw Error('Separación cancelada');
      const out = path.join(dir, 'out');
      const model = modelFile();
      const exe = binary();
      let cleanVocals = '';
      try {
        cleanVocals = await separateVocals(event, exe, mix, dir) || '';
      } catch (error) {
        if (job?.cancelled || /cancelad/i.test(error.message || '')) throw Error('Separación cancelada');
        tell(event, 'Sigo sin el modelo fino de voz.');
        cleanVocals = '';
      }
      if (job.cancelled) throw Error('Separación cancelada');
      tell(event, 'Ahora guitarra, piano, bajo, batería y el resto. Cada tramo se promedia dos veces.');
      try {
        await run(event, exe, splitArgs(model, mix, out, 'gpu'), 'Sigue en la GPU. Cada tramo se promedia dos veces: tarda cerca del triple.', path.dirname(exe));
      } catch (error) {
        if (job.cancelled || /cancelad/i.test(error.message)) throw Error('Separación cancelada');
        await fsp.rm(out, { recursive: true, force: true });
        await fsp.mkdir(out, { recursive: true });
        tell(event, 'Sigo en el procesador. Cada tramo se promedia dos veces.');
        await run(event, exe, splitArgs(model, mix, out, 'cpu'), 'Sigue en el procesador. Cada tramo se promedia dos veces.', path.dirname(exe));
      }
      await fsp.copyFile(mix, path.join(out, 'mix.wav'));
      if (cleanVocals) {
        await fsp.copyFile(cleanVocals, path.join(out, 'vocals.wav'));
        await fsp.rm(path.join(dir, 'vocal'), { recursive: true, force: true });
        tell(event, 'La voz fina reemplazó a la del modelo de seis pistas.');
      }
      if (job.cancelled) throw Error('Separación cancelada');
      tell(event, 'Ajustando cada pista contra la grabación original…');
      try {
        await refineOut(event, out);
      } catch (error) {
        if (job?.cancelled || error.cancelled || /cancelad/i.test(error.message || '')) throw Error('Separación cancelada');
        tell(event, 'Sigo con las pistas del modelo.');
      }
      const produced = (await fsp.readdir(out)).filter(file => file.endsWith('.wav')).map(file => file.slice(0, -4));
      const stems = [
        ...orderStems(produced).map(stem => ({ ...stem, track: trackName(stem.label, title), muted: false })),
        { id: 'mix', label: 'Mezcla', track: trackName('Mezcla', title), muted: true }
      ];
      ok = true;
      return { id, title, stems };
    } finally {
      job = null;
      if (!ok) await fsp.rm(dir, { recursive: true, force: true }).catch(() => {});
    }
  }

  ipcMain.handle('capzule-stems-cancel', event => {
    authorized(event);
    stopJob();
    return true;
  });

  ipcMain.handle('capzule-stems-status', event => {
    authorized(event);
    const missing = [];
    if (!binary()) missing.push('stems-split');
    if (!modelFile()) missing.push(MODEL_FILE);
    if (!vocalFile()) missing.push(VOCAL_FILE);
    return { ready: missing.length === 0, missing, home: home() };
  });

  ipcMain.handle('capzule-stems-pick', async event => {
    const win = authorized(event);
    const choice = await dialog.showOpenDialog(win, {
      title: 'Separar canción en pistas',
      properties: ['openFile'],
      filters: [{ name: 'Audio', extensions: ['mp3', 'wav', 'aiff', 'aif', 'flac', 'm4a', 'mp4', 'ogg', 'opus', 'aac', 'caf'] }]
    });
    if (choice.canceled || !choice.filePaths?.[0]) return null;
    return { path: choice.filePaths[0], name: path.basename(choice.filePaths[0]) };
  });

  ipcMain.handle('capzule-stems-read', async (event, id, stem) => {
    authorized(event);
    const audio = await fsp.readFile(stemFile(id, stem));
    return { id, stem, audio };
  });

  ipcMain.handle('capzule-stems-remove', async (event, id) => {
    authorized(event);
    await fsp.rm(jobDir(id), { recursive: true, force: true });
    return true;
  });

  ipcMain.handle('capzule-stems-separate', (event, payload) => {
    authorized(event);
    return separateFile(event, payload);
  });

  app.on('before-quit', () => {
    stopJob();
  });
}

module.exports = register;
