// Live Session: cámara, luz, sonido del Mac y título del cover en la misma grabación.
(function () {
  'use strict';
  const Core = globalThis.LiveCore;
  if (!Core) return;

  const state = {
    profile: 'hub', filter: 'soft', exposure: 0.2, fit: 'cover', place: 'bottom', font: 'bebas',
    deviceId: '', micId: '', desktopOn: false, monitor: false, reduceNoise: false,
    desktopGain: 0.9, micGain: 1, title: '', artist: ''
  };
  let panel, cameraStream, micStream, deskStream, audio, mix, session, take;
  let deskGain, micGain, monitorGain, deskAnalyser, micAnalyser;
  let recording = false, openingCamera = false, replacing = false, raf = 0, startedAt = 0;
  let gaps = [], lastFrame = 0, warnedStall = false;
  const meterBins = new Uint8Array(1024);
  const buffers = { base: null, blur: null };

  function bufferContext(key, width, height) {
    if (!buffers[key]) buffers[key] = document.createElement('canvas');
    const canvas = buffers[key];
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    return ctx;
  }

  function q(sel) { return panel.querySelector(sel); }
  function setStatus(text, warn) {
    const node = q('[data-act=status]');
    node.textContent = text;
    node.classList.toggle('is-warn', !!warn);
  }
  function markDesktop(on) {
    const button = q('[data-act=desktop]');
    if (!button) return;
    button.classList.toggle('is-on', !!on);
    button.setAttribute('aria-label', on ? 'Sonido del Mac activo' : 'Sonido del Mac');
  }
  function markRecord(on) {
    q('[data-act=record]').setAttribute('aria-label', on ? 'Detener' : 'Grabar');
  }
  function persist() {
    try { localStorage.setItem('capzule.live', JSON.stringify(state)); } catch { /* la sesión sigue en memoria */ }
  }
  function restore() {
    try {
      const saved = JSON.parse(localStorage.getItem('capzule.live') || '{}');
      if (!saved || typeof saved !== 'object') return;
      const profileId = saved.profile === 'sharp' ? 'cover' : saved.profile;
      if (Core.PROFILES.some(item => item.id === profileId)) state.profile = profileId;
      if (typeof saved.filter === 'string') state.filter = Core.filterById(saved.filter).id;
      if (Core.FONTS.some(item => item.id === saved.font)) state.font = saved.font;
      state.exposure = Core.clamp(saved.exposure, -1, 1);
      state.fit = saved.fit === 'contain' ? 'contain' : 'cover';
      state.place = saved.place === 'center' ? 'center' : 'bottom';
      state.desktopGain = Core.gain(saved.desktopGain ?? state.desktopGain);
      state.micGain = Core.gain(saved.micGain ?? state.micGain);
      state.monitor = !!saved.monitor;
      state.reduceNoise = !!saved.reduceNoise;
      for (const key of ['deviceId', 'micId', 'title', 'artist']) if (typeof saved[key] === 'string') state[key] = saved[key].slice(0, key === 'title' ? 80 : 60);
    } catch { /* se usan los valores de un cuarto oscuro */ }
  }

  function profile() { return Core.profileById(state.profile); }
  function grade() { return Core.filterById(state.filter); }
  function font() { return Core.fontById(state.font); }

  function fillSelect(select, options, value, empty) {
    select.replaceChildren();
    if (!options.length && empty) select.add(new Option(empty, ''));
    for (const option of options) select.add(option);
    if ([...select.options].some(option => option.value === value)) select.value = value;
  }

  async function loadFonts() {
    await Promise.all(Core.FONTS.map(async item => {
      try {
        const face = new FontFace(item.family, `url(${item.file})`);
        await face.load();
        document.fonts.add(face);
      } catch { /* el título cae a la tipografía del sistema */ }
    }));
  }

  function canvasSize() {
    const item = profile();
    const canvas = q('canvas');
    if (canvas.width !== item.width || canvas.height !== item.height) {
      canvas.width = item.width;
      canvas.height = item.height;
    }
    return canvas;
  }

  function draw() {
    const canvas = canvasSize();
    const ctx = canvas.getContext('2d');
    const video = q('video');
    const item = profile();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (video.readyState >= 2 && video.videoWidth) {
      paintCamera(ctx, video, grade(), state.exposure);
      paintLight(ctx, canvas.width, canvas.height, grade());
    }
    const layout = Core.layoutTitle({
      title: state.title, artist: state.artist, width: canvas.width, place: state.place,
      measure: (line, size) => { ctx.font = `400 ${size}px "${font().family}", sans-serif`; return ctx.measureText(line).width; }
    });
    paintTitle(ctx, canvas.width, canvas.height, layout, font().family);
    const now = performance.now();
    if (lastFrame) {
      gaps.push(now - lastFrame);
      if (gaps.length > 24) gaps.shift();
    }
    lastFrame = now;
    if (!warnedStall && Core.stalled(gaps, 1000 / item.fps)) {
      warnedStall = true;
      setStatus('La cámara se está trabando. Quédate en Estable o deja enfriar el hub unos minutos.', true);
    }
  }

  function paintCamera(ctx, video, filter, exposure) {
    const width = ctx.canvas.width;
    const height = ctx.canvas.height;
    const rect = Core.frameRect(video.videoWidth, video.videoHeight, width, height, state.fit);
    const base = bufferContext('base', width, height);
    base.clearRect(0, 0, width, height);
    base.filter = Core.cssFilter(filter, exposure);
    base.drawImage(video, rect.x, rect.y, rect.w, rect.h);
    base.filter = 'none';
    ctx.drawImage(buffers.base, 0, 0);
    if (!(filter.smooth > 0)) return;
    const radius = Math.max(2, Math.round(width * (filter.blur || 0.01)));
    const blur = bufferContext('blur', width, height);
    blur.filter = `blur(${radius}px)`;
    blur.clearRect(0, 0, width, height);
    blur.drawImage(buffers.base, 0, 0);
    blur.filter = 'none';
    ctx.save();
    ctx.globalAlpha = filter.smooth;
    ctx.drawImage(buffers.blur, 0, 0);
    ctx.restore();
  }

  function paintLight(ctx, width, height, filter) {
    if (filter.key) {
      const key = filter.key;
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const x = key.x * width, y = key.y * height, radius = key.r * width;
      const light = ctx.createRadialGradient(x, y, radius * 0.04, x, y, radius);
      light.addColorStop(0, Core.keyColor(key));
      light.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = light;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    }
    if (filter.vignette > 0) {
      ctx.save();
      const shade = ctx.createRadialGradient(width / 2, height / 2, width * 0.28, width / 2, height / 2, width * 0.72);
      shade.addColorStop(0, 'rgba(0,0,0,0)');
      shade.addColorStop(1, `rgba(0,0,0,${filter.vignette})`);
      ctx.fillStyle = shade;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    }
  }

  function paintTitle(ctx, width, height, layout, family) {
    if (!layout) return;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (layout.place === 'bottom') {
      const scrim = ctx.createLinearGradient(0, height * 0.62, 0, height);
      scrim.addColorStop(0, 'rgba(0,0,0,0)');
      scrim.addColorStop(1, 'rgba(0,0,0,0.62)');
      ctx.fillStyle = scrim;
      ctx.fillRect(0, height * 0.62, width, height * 0.38);
    }
    const lineH = layout.size * 1.08;
    const block = layout.lines.length * lineH + (layout.artist ? layout.artistSize * 1.7 : 0);
    let y = layout.place === 'center' ? height / 2 - block / 2 : height - 28 - block;
    const x = width / 2;
    ctx.shadowColor = 'rgba(0,0,0,.7)';
    ctx.shadowBlur = Math.max(8, width * 0.012);
    if (layout.artist) {
      y += layout.artistSize;
      ctx.font = `400 ${layout.artistSize}px "${family}", sans-serif`;
      ctx.fillStyle = 'rgba(255,255,255,.86)';
      ctx.fillText(layout.artist, x, y);
      y += layout.artistSize * 0.85;
    }
    ctx.font = `400 ${layout.size}px "${family}", sans-serif`;
    ctx.fillStyle = '#fff';
    for (const line of layout.lines) {
      y += lineH / 2;
      ctx.fillText(line, x, y, layout.maxWidth);
      y += lineH / 2;
    }
    ctx.restore();
  }

  function loop() {
    raf = requestAnimationFrame(loop);
    draw();
    paintMeters();
    if (recording) q('[data-act=timer]').textContent = Core.clock((performance.now() - startedAt) / 1000);
  }
  function ensureLoop() { if (!raf) loop(); }
  function stopLoop() { cancelAnimationFrame(raf); raf = 0; }

  function stopStream(stream) {
    stream?.getTracks().forEach(track => track.stop());
  }

  async function listDevices() {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const cameras = devices.filter(device => device.kind === 'videoinput');
    const mics = devices.filter(device => device.kind === 'audioinput');
    fillSelect(q('[data-act=camera]'), cameras.map((device, index) => new Option(device.label || `Cámara ${index + 1}`, device.deviceId)), state.deviceId, 'Sin cámara');
    fillSelect(q('[data-act=mic]'), [new Option('Sin micrófono', ''), ...mics.map((device, index) => new Option(device.label || `Micrófono ${index + 1}`, device.deviceId))], state.micId);
    return { cameras, mics };
  }

  function describeCamera(track) {
    const settings = track?.getSettings?.() || {};
    const size = settings.width && settings.height ? `${settings.width}×${settings.height}` : `${profile().width}×${profile().height}`;
    const fps = Math.round(settings.frameRate || profile().fps);
    q('[data-act=actual]').textContent = `${size} · ${fps} fps`;
    return { size, fps, label: track?.label || '' };
  }

  async function startStream(deviceId) {
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia(Core.cameraConstraints(state.profile, deviceId, true));
    } catch (error) {
      // El iPhone a veces no ofrece 540p. Se pide esa resolución y, si no puede, se acepta la más cercana.
      if (error?.name !== 'OverconstrainedError' && error?.name !== 'ConstraintError') throw error;
      stream = await navigator.mediaDevices.getUserMedia(Core.cameraConstraints(state.profile, deviceId, false));
    }
    replacing = true;
    stopStream(cameraStream);
    cameraStream = stream;
    const video = q('video');
    video.srcObject = stream;
    await video.play();
    replacing = false;
    const track = stream.getVideoTracks()[0];
    state.deviceId = track.getSettings().deviceId || deviceId || '';
    track.addEventListener('ended', () => {
      if (replacing) return;
      setStatus('Se desconectó la cámara. Si el hub se calentó, déjalo enfriar y vuelve a abrirla.', true);
    });
    warnedStall = false;
    gaps = [];
    lastFrame = 0;
    persist();
    ensureLoop();
    return track;
  }

  async function openCamera() {
    if (openingCamera || recording) return;
    openingCamera = true;
    q('[data-act=open-camera]').disabled = true;
    try {
      let listed = await listDevices();
      let id = listed.cameras.some(device => device.deviceId === state.deviceId && device.label) ? state.deviceId : '';
      if (!id) {
        const preferred = Core.preferCamera(listed.cameras.filter(device => device.label));
        id = preferred?.deviceId || '';
      }
      if (!listed.cameras.some(device => device.label)) {
        const track = await startStream('');
        listed = await listDevices();
        const preferred = Core.preferCamera(listed.cameras);
        const current = track.getSettings().deviceId;
        if (preferred?.deviceId && preferred.deviceId !== current && /iphone|continuity|continuidad/i.test(preferred.label || '')) {
          await startStream(preferred.deviceId);
        }
      } else {
        await startStream(id);
      }
      await listDevices();
      const info = describeCamera(cameraStream.getVideoTracks()[0]);
      const iphone = /iphone|continuity|continuidad/i.test(info.label) || /iphone|continuity|continuidad/i.test(q('[data-act=camera]').selectedOptions[0]?.textContent || '');
      setStatus(iphone
        ? `iPhone en ${info.size} a ${info.fps} fps. Estable es el modo que menos calienta el cable.`
        : 'No aparece el iPhone. Conéctalo al hub con un cable de datos, desbloquéalo, pulsa Confiar y actualiza las cámaras.');
      q('[data-act=record]').disabled = false;
    } catch (error) {
      q('[data-act=record]').disabled = !cameraStream;
      setStatus(error?.name === 'NotAllowedError'
        ? 'Permite la cámara para Capzule en Ajustes del Sistema → Privacidad y seguridad → Cámara.'
        : `No se pudo abrir la cámara: ${error.message}`, true);
    } finally {
      openingCamera = false;
      q('[data-act=open-camera]').disabled = false;
    }
  }

  async function ensureAudio() {
    if (!audio) audio = new AudioContext({ latencyHint: 'interactive' });
    if (audio.state === 'suspended') await audio.resume();
    if (!mix) {
      mix = audio.createMediaStreamDestination();
      deskGain = audio.createGain();
      micGain = audio.createGain();
      monitorGain = audio.createGain();
      deskAnalyser = audio.createAnalyser();
      micAnalyser = audio.createAnalyser();
      deskAnalyser.fftSize = 1024;
      micAnalyser.fftSize = 1024;
      deskGain.connect(deskAnalyser);
      micGain.connect(micAnalyser);
      deskGain.connect(mix);
      micGain.connect(mix);
      micGain.connect(monitorGain);
      monitorGain.connect(audio.destination);
    }
    deskGain.gain.value = state.desktopOn ? Core.gain(state.desktopGain) : 0;
    micGain.gain.value = state.micId ? Core.gain(state.micGain) : 0;
    monitorGain.gain.value = state.monitor && state.micId ? Core.gain(state.micGain) : 0;
    return audio;
  }

  function setAudioGain(param, value) {
    if (!param || !audio) return;
    const now = audio.currentTime;
    param.cancelScheduledValues(now);
    param.setTargetAtTime(value, now, 0.015);
  }

  async function toggleDesktop() {
    if (recording) return;
    if (state.desktopOn) {
      stopStream(deskStream);
      deskStream = null;
      state.desktopOn = false;
      markDesktop(false);
      setAudioGain(deskGain, 0);
      persist();
      return;
    }
    try {
      if (globalThis.capzuleLive?.permissions) {
        const access = await capzuleLive.permissions();
        if (access.screen === 'denied') {
          setStatus('macOS bloqueó la grabación de pantalla y audio. Actívala para Capzule (en desarrollo puede figurar como Electron) y vuelve a abrir la app.', true);
          return;
        }
      }
      await ensureAudio();
      const stream = await navigator.mediaDevices.getDisplayMedia({ audio: true, video: { width: 64, height: 64, frameRate: 2 } });
      const audioTrack = stream.getAudioTracks()[0];
      if (!audioTrack) {
        stopStream(stream);
        throw Error('macOS no entregó el audio del sistema. Revisa Grabación de pantalla y audio del sistema, y vuelve a abrir Capzule.');
      }
      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack) {
        try { await videoTrack.applyConstraints({ width: 32, height: 32, frameRate: 1 }); } catch { /* el tap de audio sigue vivo aunque el cuadro no baje */ }
      }
      stopStream(deskStream);
      deskStream = stream;
      const source = audio.createMediaStreamSource(stream);
      source.connect(deskGain);
      state.desktopOn = true;
      setAudioGain(deskGain, Core.gain(state.desktopGain));
      markDesktop(true);
      audioTrack.addEventListener('ended', () => {
        state.desktopOn = false;
        markDesktop(false);
        setStatus('Se cortó el sonido del Mac.', true);
      });
      setStatus('El sonido del Mac entra en la grabación. No se vuelve a escuchar por Capzule: sigue saliendo por tus audífonos o parlantes.');
      persist();
      ensureLoop();
    } catch (error) {
      setStatus(error?.name === 'NotAllowedError'
        ? 'Permite la grabación de pantalla y audio del sistema para Capzule. Si macOS acaba de dar el permiso, cierra la app y ábrela de nuevo.'
        : error.message, true);
    }
  }

  async function openMic() {
    if (recording) return;
    stopStream(micStream);
    micStream = null;
    setAudioGain(micGain, 0);
    setAudioGain(monitorGain, 0);
    if (!state.micId) { persist(); return; }
    try {
      await ensureAudio();
      micStream = await navigator.mediaDevices.getUserMedia(Core.micConstraints(state.micId, state.reduceNoise));
      audio.createMediaStreamSource(micStream).connect(micGain);
      setAudioGain(micGain, Core.gain(state.micGain));
      setAudioGain(monitorGain, state.monitor ? Core.gain(state.micGain) : 0);
      persist();
      ensureLoop();
    } catch (error) {
      state.micId = '';
      q('[data-act=mic]').value = '';
      setStatus(error?.name === 'NotAllowedError'
        ? 'Permite el micrófono para Capzule en Ajustes del Sistema → Privacidad y seguridad → Micrófono.'
        : `No se pudo abrir el micrófono: ${error.message}`, true);
    }
  }

  function paintMeters() {
    paintMeter(deskAnalyser, '[data-meter=desk]');
    paintMeter(micAnalyser, '[data-meter=mic]');
  }
  function paintMeter(analyser, sel) {
    const bar = q(sel);
    if (!bar || !analyser) return;
    analyser.getByteTimeDomainData(meterBins);
    bar.firstElementChild.style.width = `${Math.round(Core.meterLevel(meterBins) * 100)}%`;
  }

  function mimeChoice() {
    const types = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1.4d401f,mp4a.40.2', 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
    const mime = types.find(type => MediaRecorder.isTypeSupported(type));
    if (!mime) return null;
    return { mime, ext: mime.includes('mp4') ? 'mp4' : 'webm' };
  }

  function blobFromSession() {
    const current = session;
    if (!current) return Promise.resolve(null);
    return new Promise((resolve, reject) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        current.picture.getVideoTracks().forEach(track => track.stop());
        resolve(new Blob(current.chunks, { type: current.choice.mime }));
      };
      if (current.rec.state === 'inactive') { finish(); return; }
      current.rec.addEventListener('stop', finish, { once: true });
      current.rec.addEventListener('error', () => {
        if (settled) return;
        settled = true;
        current.picture.getVideoTracks().forEach(track => track.stop());
        reject(Error('La grabación se interrumpió.'));
      }, { once: true });
      current.rec.stop();
    });
  }

  function idleRecordingControls() {
    recording = false;
    session = null;
    panel.classList.remove('is-recording');
    markRecord(false);
    for (const name of ['camera', 'profile', 'desktop', 'mic']) q(`[data-act=${name}]`).disabled = false;
    q('[data-act=timer]').textContent = Core.clock((performance.now() - startedAt) / 1000);
  }

  async function startRecording() {
    if (recording || take) {
      if (take) setStatus('Guarda o descarta la toma anterior antes de grabar otra.');
      return;
    }
    if (!cameraStream) { setStatus('Abre la cámara antes de grabar.'); return; }
    const choice = mimeChoice();
    if (!choice) { setStatus('Este Mac no tiene un códec de video disponible para grabar.', true); return; }
    await ensureAudio();
    draw();
    const picture = q('canvas').captureStream(profile().fps);
    const stream = new MediaStream([...picture.getVideoTracks(), ...mix.stream.getAudioTracks()]);
    const chunks = [];
    const rec = new MediaRecorder(stream, { mimeType: choice.mime, videoBitsPerSecond: profile().bits, audioBitsPerSecond: Core.AUDIO_BITS });
    rec.ondataavailable = event => { if (event.data?.size) chunks.push(event.data); };
    rec.onerror = () => setStatus('La grabación se interrumpió.', true);
    session = { rec, chunks, choice, picture };
    rec.start(1000);
    recording = true;
    startedAt = performance.now();
    panel.classList.add('is-recording');
    markRecord(true);
    q('[data-act=camera]').disabled = true;
    q('[data-act=profile]').disabled = true;
    q('[data-act=desktop]').disabled = true;
    q('[data-act=mic]').disabled = true;
    const sound = state.desktopOn || state.micId ? 'Cámara, luz y sonido van en la misma toma.' : 'La toma va sin sonido del Mac ni micrófono.';
    setStatus(`Grabando. ${sound}`);
  }

  async function toggleRecord() {
    if (!recording) { await startRecording(); return; }
    const choice = session.choice;
    let blob = null;
    try { blob = await blobFromSession(); }
    finally { idleRecordingControls(); }
    if (!blob?.size) { setStatus('La toma salió vacía. Vuelve a grabar.', true); return; }
    take = { blob, ext: choice.ext };
    q('[data-act=save]').hidden = false;
    q('[data-act=discard]').hidden = false;
    setStatus(`Toma lista (${q('[data-act=timer]').textContent}). Guárdala antes de grabar otra.`);
    if (!panel.hidden) await saveTake(false);
  }

  async function saveTake(automatic) {
    if (!take || !globalThis.capzuleLive) {
      if (take) setStatus('La toma está en memoria. Ábrela desde Capzule Desktop para guardarla.', true);
      return false;
    }
    const name = Core.fileName(state.title, take.ext);
    try {
      const choice = automatic ? await capzuleLive.autosave(name) : await capzuleLive.beginSave(name);
      if (!choice || choice.canceled) return false;
      const response = await fetch('capzule://studio/live-save', { method: 'POST', body: take.blob });
      if (!response.ok) throw Error(await response.text());
      const saved = await response.json();
      take = null;
      q('[data-act=save]').hidden = true;
      q('[data-act=discard]').hidden = true;
      setStatus(`Video guardado en ${saved.path}`);
      if (typeof status === 'function') status('Live Session guardó el video');
      return true;
    } catch (error) {
      setStatus(`No se pudo guardar el video: ${error.message}`, true);
      return false;
    }
  }

  function discardTake() {
    take = null;
    q('[data-act=save]').hidden = true;
    q('[data-act=discard]').hidden = true;
    q('[data-act=timer]').textContent = '0:00';
    setStatus('Toma descartada.');
  }

  async function finishForQuit() {
    if (recording && session) {
      const choice = session.choice;
      const blob = await blobFromSession();
      idleRecordingControls();
      if (blob?.size) take = { blob, ext: choice.ext };
    }
    if (take) {
      const saved = await saveTake(true);
      if (!saved) throw Error('La toma de Live Session sigue sin guardarse. La ventana sigue abierta.');
    }
  }

  function syncControls() {
    q('[data-act=profile]').value = state.profile;
    q('[data-act=fit]').value = state.fit;
    q('[data-act=exposure]').value = String(state.exposure);
    q('[data-act=exposure-value]').textContent = Core.exposureLabel(state.exposure);
    q('[data-act=title]').value = state.title;
    q('[data-act=artist]').value = state.artist;
    q('[data-act=font]').value = state.font;
    q('[data-act=place]').value = state.place;
    q('[data-act=desk-gain]').value = String(state.desktopGain);
    q('[data-act=mic-gain]').value = String(state.micGain);
    q('[data-act=monitor]').checked = state.monitor;
    q('[data-act=noise]').checked = state.reduceNoise;
    q('[data-act=font]').className = `live-font-${state.font}`;
    for (const button of q('[data-act=filters]').querySelectorAll('button')) {
      const on = button.dataset.filter === state.filter;
      button.classList.toggle('is-on', on);
      button.setAttribute('aria-pressed', String(on));
    }
  }

  function build() {
    restore();
    panel = document.createElement('section');
    panel.id = 'livePanel';
    panel.hidden = true;
    panel.tabIndex = -1;
    panel.setAttribute('aria-label', 'Live Session');
    const looks = Core.FILTERS.map(item => `<button type="button" data-filter="${item.id}"><i style="background:linear-gradient(145deg,${item.swatch[0]},${item.swatch[1]})"></i><span>${item.name}</span></button>`).join('');
    panel.innerHTML = `
      <div class="live-stage">
        <canvas width="960" height="540" aria-label="Vista de la cámara"></canvas>
        <video class="live-camera-src" playsinline muted></video>
        <header class="live-header">
          <button type="button" class="live-close" aria-label="Cerrar Live Session">×</button>
          <span class="live-timer" data-act="timer">0:00</span>
          <span class="live-badge" data-act="actual">Estable · 540p</span>
          <span class="live-rec-dot"><i></i>REC</span>
          <span class="live-header-spacer"></span>
          <button type="button" class="live-text-button" data-act="save" hidden>Guardar</button>
          <button type="button" class="live-text-button" data-act="discard" hidden>Descartar</button>
          <button type="button" class="live-text-button" data-act="settings" aria-expanded="false">Ajustes</button>
        </header>
        <div class="live-dock">
          <p class="live-status" data-act="status" role="status"></p>
          <div class="live-filters" data-act="filters">${looks}</div>
          <div class="live-transport">
            <button type="button" class="live-icon" data-act="desktop" aria-label="Sonido del Mac"><span>Mac</span></button>
            <button type="button" class="live-rec" data-act="record" disabled aria-label="Grabar"><i></i></button>
            <button type="button" class="live-icon" data-act="open-camera" aria-label="Abrir cámara"><span>Cámara</span></button>
          </div>
        </div>
        <aside class="live-sheet" data-act="sheet" hidden>
          <h2 class="live-sheet-title">Ajustes</h2>
          <section class="live-card">
            <h3>EFECTO</h3>
            <p class="live-help">La intensidad de la luz. El efecto elegido está abajo, sobre la imagen.</p>
            <label>Luz del cuarto <span data-act="exposure-value"></span>
              <input data-act="exposure" type="range" min="-1" max="1" step="0.01">
            </label>
          </section>
          <section class="live-card">
            <h3>CÁMARA</h3>
            <p class="live-help">El iPhone por el hub va mejor en Estable. Nítida pide 720p si el cable sigue fluido.</p>
            <div class="live-row">
              <select data-act="camera" aria-label="Cámara"></select>
              <button type="button" data-act="refresh">Actualizar</button>
            </div>
            <label>Salida
              <select data-act="profile">${Core.PROFILES.map(item => `<option value="${item.id}">${item.name} · ${item.detail}</option>`).join('')}</select>
            </label>
            <label>Encuadre
              <select data-act="fit"><option value="cover">Llenar</option><option value="contain">Ver todo</option></select>
            </label>
          </section>
          <section class="live-card">
            <h3>SONIDO</h3>
            <p class="live-help">Lo que suena en el Mac entra en la toma. Audífonos, para que el micrófono no lo vuelva a grabar.</p>
            <label>Nivel del Mac
              <span class="live-meter" data-meter="desk"><span></span></span>
              <input data-act="desk-gain" type="range" min="0" max="1.5" step="0.01">
            </label>
            <label>Micrófono
              <select data-act="mic" aria-label="Micrófono"></select>
            </label>
            <label>Nivel del micrófono
              <span class="live-meter" data-meter="mic"><span></span></span>
              <input data-act="mic-gain" type="range" min="0" max="1.5" step="0.01">
            </label>
            <label class="live-check"><input data-act="monitor" type="checkbox"> Escucharme</label>
            <label class="live-check"><input data-act="noise" type="checkbox"> Menos ruido de cuarto</label>
          </section>
          <section class="live-card">
            <h3>TÍTULO</h3>
            <label>Canción <input data-act="title" type="text" maxlength="80" placeholder="Nombre del tema"></label>
            <label>Artista <input data-act="artist" type="text" maxlength="60" placeholder="Tu nombre"></label>
            <label>Tipografía
              <select data-act="font">${Core.FONTS.map(item => `<option value="${item.id}">${item.name}</option>`).join('')}</select>
            </label>
            <label>Posición
              <select data-act="place"><option value="bottom">Abajo</option><option value="center">Centro</option></select>
            </label>
          </section>
        </aside>
      </div>`;
    document.body.append(panel);
    if (typeof makeFloating === 'function') makeFloating(panel, q('.live-header'), 'capzule.live.panel');
    q('.live-close').onclick = () => toggle(false);
    q('[data-act=settings]').onclick = () => {
      const sheet = q('[data-act=sheet]');
      sheet.hidden = !sheet.hidden;
      q('[data-act=settings]').setAttribute('aria-expanded', String(!sheet.hidden));
    };
    q('[data-act=open-camera]').onclick = () => openCamera();
    q('[data-act=refresh]').onclick = async () => { await listDevices(); setStatus('Lista de cámaras actualizada.'); };
    q('[data-act=camera]').onchange = async event => {
      state.deviceId = event.target.value;
      persist();
      if (cameraStream) await startStream(state.deviceId).then(track => describeCamera(track)).catch(error => setStatus(error.message, true));
    };
    q('[data-act=profile]').onchange = async event => {
      state.profile = event.target.value;
      persist();
      canvasSize();
      if (cameraStream) await startStream(state.deviceId).then(track => describeCamera(track)).catch(error => setStatus(error.message, true));
    };
    q('[data-act=fit]').onchange = event => { state.fit = event.target.value; persist(); };
    q('[data-act=exposure]').oninput = event => {
      state.exposure = Number(event.target.value);
      q('[data-act=exposure-value]').textContent = Core.exposureLabel(state.exposure);
      persist();
    };
    q('[data-act=filters]').onclick = event => {
      const button = event.target.closest('button');
      if (!button) return;
      state.filter = button.dataset.filter;
      syncControls();
      persist();
    };
    q('[data-act=desktop]').onclick = () => toggleDesktop();
    q('[data-act=desk-gain]').oninput = event => {
      state.desktopGain = Core.gain(event.target.value);
      if (state.desktopOn) setAudioGain(deskGain, state.desktopGain);
      persist();
    };
    q('[data-act=mic]').onchange = event => { state.micId = event.target.value; openMic(); };
    q('[data-act=mic-gain]').oninput = event => {
      state.micGain = Core.gain(event.target.value);
      if (state.micId) setAudioGain(micGain, state.micGain);
      if (state.monitor && state.micId) setAudioGain(monitorGain, state.micGain);
      persist();
    };
    q('[data-act=monitor]').onchange = event => {
      state.monitor = event.target.checked;
      setAudioGain(monitorGain, state.monitor && state.micId ? Core.gain(state.micGain) : 0);
      persist();
    };
    q('[data-act=noise]').onchange = event => { state.reduceNoise = event.target.checked; persist(); if (state.micId) openMic(); };
    for (const name of ['title', 'artist']) q(`[data-act=${name}]`).oninput = event => { state[name] = event.target.value; persist(); };
    q('[data-act=font]').onchange = event => { state.font = event.target.value; syncControls(); persist(); };
    q('[data-act=place]').onchange = event => { state.place = event.target.value; persist(); };
    q('[data-act=record]').onclick = () => toggleRecord().catch(error => setStatus(error.message, true));
    q('[data-act=save]').onclick = () => saveTake(false);
    q('[data-act=discard]').onclick = discardTake;
    panel.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || recording) return;
      const sheet = q('[data-act=sheet]');
      if (!sheet.hidden) {
        sheet.hidden = true;
        q('[data-act=settings]').setAttribute('aria-expanded', 'false');
        event.stopPropagation();
        return;
      }
      event.stopPropagation();
      toggle(false);
    });
    navigator.mediaDevices?.addEventListener?.('devicechange', () => { if (!panel.hidden) listDevices(); });
    syncControls();
    listDevices().catch(error => setStatus(error.message, true));
    loadFonts();
  }

  function releasePreview() {
    if (recording) return;
    stopStream(cameraStream);
    cameraStream = null;
    stopStream(micStream);
    micStream = null;
    stopStream(deskStream);
    deskStream = null;
    state.desktopOn = false;
    if (panel) {
      markDesktop(false);
      q('[data-act=record]').disabled = true;
    }
    stopLoop();
  }

  function toggle(force) {
    if (!panel) return;
    const show = force === undefined ? panel.hidden : !!force;
    if (!show && recording) {
      panel.hidden = false;
      setStatus('Detén la grabación antes de cerrar Live Session.');
      return;
    }
    panel.hidden = !show;
    if (show) {
      panel.focus();
      ensureLoop();
      listDevices();
      if (!cameraStream) openCamera();
    } else releasePreview();
  }

  const previousShutdown = globalThis.desktopShutdown;
  if (typeof previousShutdown === 'function') {
    globalThis.desktopShutdown = async function () {
      await finishForQuit();
      return previousShutdown();
    };
  }

  build();
  globalThis.LiveSession = { toggle, open: () => toggle(true), close: () => toggle(false) };
})();
