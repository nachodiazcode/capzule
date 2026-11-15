'use strict';
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const { MODELS, buildRequest } = require('../models/artisan-core.js');

function register({ ipcMain, getWindow, app }) {
  let job = null;
  const authorized = event => {
    const win = getWindow();
    if (!win || event.sender !== win.webContents || !event.senderFrame?.url.startsWith('capzule://studio/')) throw Error('Origen no autorizado');
    return win;
  };
  const home = () => process.env.CAPZULE_ARTISAN_HOME || path.join(app.getPath('userData'), 'artisan');
  const modelsDir = () => path.join(home(), 'models');
  const songsDir = () => path.join(home(), 'songs');
  const engineDir = () => path.join(home(), 'acestep.cpp');

  async function cleanStaleJobs() {
    try {
      const entries = await fsp.readdir(home(), { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isDirectory() && entry.name.startsWith('job-')) {
          await fsp.rm(path.join(home(), entry.name), { recursive: true, force: true }).catch(() => {});
        }
      }
    } catch {}
  }
  cleanStaleJobs();

  function binary(name) {
    const candidates = [
      path.join(engineDir(), 'build', name),
      path.join(engineDir(), 'build', 'bin', name)
    ];
    return candidates.find(file => fs.existsSync(file)) || null;
  }

  function missingParts() {
    const missing = [];
    if (!binary('ace-lm')) missing.push('ace-lm');
    if (!binary('ace-synth')) missing.push('ace-synth');
    for (const file of MODELS.files) if (!fs.existsSync(path.join(modelsDir(), file))) missing.push(file);
    return missing;
  }

  function songFile(id) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(id || ''))) throw Error('Canción desconocida');
    const dir = path.resolve(songsDir());
    const file = path.resolve(dir, `${id}.wav`);
    if (file !== path.join(dir, `${id}.wav`)) throw Error('Canción desconocida');
    return file;
  }

  function tell(event, message) {
    if (!event.sender.isDestroyed()) event.sender.send('capzule-artisan-progress', { message });
  }

  function humanProgress(line) {
    if (!line || /ggml_|compile_pipeline|kernel_|th_max|th_width|0x[0-9a-f]{4,}/i.test(line)) return '';
    const step = line.match(/Step\s+(\d+)\s*\/\s*(\d+)/i);
    if (step) return `Cantando, paso ${step[1]} de ${step[2]}`;
    if (/\[VAE\]|VAE-Decode|Tiled decode/i.test(line)) return 'Armando el audio en la GPU';
    if (/\[Ace-LM\]|LM-Phase|Escribiendo/i.test(line)) return 'Escribiendo la letra y la estructura';
    if (/\[DiT\]|Solver/i.test(line)) return 'Cantando la melodía';
    if (/FATAL|error|fail/i.test(line)) return line.slice(0, 160);
    return '';
  }

  function run(event, binaryPath, args, phase) {
    return new Promise((resolve, reject) => {
      const child = spawn(binaryPath, args, { cwd: path.dirname(binaryPath) });
      job.process = child;
      let err = '';
      let lastLine = 0;
      const take = chunk => {
        const text = String(chunk);
        err = (err + text).slice(-6000);
        for (const line of text.split(/\r?\n/)) {
          const clean = line.trim();
          const message = humanProgress(clean);
          if (message) {
            lastLine = Date.now();
            tell(event, message);
          }
        }
      };
      const pulse = setInterval(() => {
        if (Date.now() - lastLine > 7000) tell(event, phase);
      }, 8000);
      const finish = () => clearInterval(pulse);
      child.stdout.on('data', take);
      child.stderr.on('data', take);
      child.once('error', error => { finish(); reject(error); });
      child.once('close', code => {
        finish();
        if (job?.cancelled) reject(Error('Generación cancelada'));
        else if (code === 0) resolve();
        else reject(Error((err.trim().split('\n').slice(-6).join(' ') || `El motor terminó con código ${code}`).slice(0, 500)));
      });
    });
  }

  ipcMain.handle('capzule-artisan-cancel', event => {
    authorized(event);
    if (job) { job.cancelled = true; job.process?.kill('SIGTERM'); }
    return true;
  });

  ipcMain.handle('capzule-artisan-status', event => {
    authorized(event);
    const missing = missingParts();
    return { ready: missing.length === 0, missing, home: home() };
  });

  ipcMain.handle('capzule-artisan-read', async (event, id) => {
    authorized(event);
    const file = songFile(id);
    const audio = await fsp.readFile(file);
    return { id, audio };
  });

  ipcMain.handle('capzule-artisan-remove', async (event, id) => {
    authorized(event);
    await fsp.rm(songFile(id), { force: true });
    return true;
  });

  ipcMain.handle('capzule-artisan-keep', async (event, payload) => {
    authorized(event);
    const audio = payload?.audio;
    const size = audio?.byteLength || 0;
    if (size < 44) throw Error('La pista no tiene audio');
    if (size > 1024 * 1024 * 1024) throw Error('La pista pesa demasiado para guardarla');
    const bytes = Buffer.isBuffer(audio) ? audio : Buffer.from(audio.buffer, audio.byteOffset || 0, audio.byteLength);
    if (bytes.subarray(0, 4).toString('ascii') !== 'RIFF') throw Error('La pista no tiene audio');
    const id = crypto.randomUUID();
    await fsp.mkdir(songsDir(), { recursive: true });
    await fsp.writeFile(songFile(id), bytes);
    return { id };
  });

  ipcMain.handle('capzule-artisan-generate', async (event, payload) => {
    authorized(event);
    if (job) throw Error('Ya se está creando una canción');
    const missing = missingParts();
    if (missing.length) throw Error(`Falta el motor de ArtisanMusic: ${missing.join(', ')}`);
    const request = buildRequest(payload || {});
    request.seed = request.seed >= 0 ? request.seed : Math.floor(Math.random() * 1e9);
    const dir = await fsp.mkdtemp(path.join(home(), 'job-'));
    job = { cancelled: false, process: null };
    try {
      await fsp.mkdir(songsDir(), { recursive: true });
      const requestPath = path.join(dir, 'request.json');
      await fsp.writeFile(requestPath, JSON.stringify(request));
      tell(event, 'Escribiendo la letra y la estructura. En este M1 puede tardar varios minutos.');
      await run(event, binary('ace-lm'), ['--models', modelsDir(), '--device', 'MTL0', '--request', requestPath], 'Sigue escribiendo la canción…');
      if (job.cancelled) throw Error('Generación cancelada');
      const plannedPath = path.join(dir, 'request0.json');
      tell(event, 'Cantando y mezclando. La voz sale en un WAV sin comprimir.');
      await run(event, binary('ace-synth'), ['--models', modelsDir(), '--device', 'MTL0', '--vae-chunk', '256', '--vae-overlap', '32', '--request', plannedPath], 'Sigue en la GPU, armando el audio…');
      const wavPath = path.join(dir, 'request00.wav');
      if (!fs.existsSync(wavPath)) throw Error('El motor no escribió el audio');
      const id = crypto.randomUUID();
      await fsp.copyFile(wavPath, songFile(id));
      const planned = JSON.parse(await fsp.readFile(plannedPath, 'utf8'));
      const audio = await fsp.readFile(wavPath);
      return {
        id,
        lyrics: typeof planned.lyrics === 'string' ? planned.lyrics : request.lyrics,
        bpm: Number(planned.bpm) || request.bpm || 0,
        duration: Number(planned.duration) || request.duration,
        keyscale: planned.keyscale || '',
        seed: request.seed,
        audio
      };
    } finally {
      job = null;
      await fsp.rm(dir, { recursive: true, force: true }).catch(() => {});
    }
  });
}

module.exports = register;
