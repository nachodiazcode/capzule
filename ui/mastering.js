/* Consola de Masterización de Estudio ($2M Mastering Suite — Capsule Mastering 2.1.4).
   Permite masterizar, comparar en vivo (A/B Original vs Master) y exportar para:
   - Apple Music (Apple Digital Masters · -16 LUFS · -1.0 dBTP · 48 kHz / 24-bit)
   - Álbum Vinilo Analógico (-13 LUFS · -1.5 dBTP · Graves <150 Hz Mono · Cinta · 48 kHz / 24-bit)
   - CD Red Book (-10 LUFS · -0.3 dBTP · 44.1 kHz / 16-bit + Dithering TPDF)
   Libera todos los buffers temporales al cerrar la ventana para cuidar la RAM. */
"use strict";

const masteringState = {
  dlg: null,
  busy: false,
  profileId: "apple_music",
  warmthDb: 0,
  airDb: 0,
  stereoWidth: 1.0,
  abMode: "master", // 'master' | 'orig'
  levelMatch: false,
  source: null, // { left, right, sampleRate, duration }
  current: null, // resultado de processMaster (con skipWav: true hasta exportar)
  preview: {
    playing: false,
    offsetSec: 0,
    startedAt: 0,
    origSrc: null,
    mastSrc: null,
    origGain: null,
    mastGain: null,
    raf: 0,
  },
};

const MASTER_SVGS = {
  apple_music: `<svg viewBox="0 0 28 28" aria-hidden="true"><circle cx="14" cy="14" r="11" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M11.5 18.5V10.2l7-1.6v8.1" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="10" cy="18.7" r="1.9" fill="currentColor"/><circle cx="17" cy="16.9" r="1.9" fill="currentColor"/></svg>`,
  vinyl: `<svg viewBox="0 0 28 28" aria-hidden="true"><circle cx="14" cy="14" r="11.5" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="14" cy="14" r="8" fill="none" stroke="currentColor" stroke-width="0.9" stroke-dasharray="3 2"/><circle cx="14" cy="14" r="4.2" fill="none" stroke="currentColor" stroke-width="1.3"/><circle cx="14" cy="14" r="1.4" fill="currentColor"/></svg>`,
  cd: `<svg viewBox="0 0 28 28" aria-hidden="true"><circle cx="14" cy="14" r="11.5" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="14" cy="14" r="3.6" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M7.5 9.5 11 12M17 16l3.5 2.5" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>`,
};

function ensureMasteringDialog() {
  if (masteringState.dlg) return masteringState.dlg;
  const dlg = document.createElement("dialog");
  dlg.id = "masteringDialog";
  dlg.className = "mst-dialog";
  dlg.setAttribute("aria-labelledby", "mstTitle");
  dlg.innerHTML = `
    <div class="mst-console">
      <header class="mst-header">
        <div class="mst-title-block">
          <span class="mst-kicker">CAPSULE V2.5.0 · SALA DE MASTERIZACIÓN</span>
          <h2 id="mstTitle">Consola de Masterización Analógica &amp; Digital</h2>
        </div>
        <div class="mst-header-actions">
          <button type="button" class="mst-smartmix-link" data-mst="smartmix" title="Ejecutar primero Mezcla Inteligente (⇧⌘M)">✨ Mezcla Inteligente</button>
          <button type="button" class="mst-close" data-mst="close" aria-label="Cerrar consola">×</button>
        </div>
      </header>
      <div class="mst-body" id="mstBody"></div>
      <footer class="mst-footer" id="mstFooter"></footer>
    </div>`;

  dlg.addEventListener("close", () => {
    stopMasteringPreview();
    // Liberar memoria RAM inmediatamente al cerrar la sala de masterización
    masteringState.source = null;
    masteringState.current = null;
  });

  dlg.addEventListener("click", (ev) => {
    if (ev.target === dlg) {
      dlg.close();
      return;
    }
    const el = ev.target.closest("[data-mst]");
    if (!el) return;
    const act = el.dataset.mst;
    if (act === "close") {
      dlg.close();
    } else if (act === "profile") {
      selectMasteringProfile(el.dataset.profile);
    } else if (act === "play") {
      toggleMasteringPreview();
    } else if (act === "ab") {
      setMasteringAbMode(el.dataset.mode);
    } else if (act === "export-wav") {
      exportMasteredWav();
    } else if (act === "export-mp4") {
      exportMasteredCoverMp4();
    } else if (act === "reset-trims") {
      masteringState.warmthDb = 0;
      masteringState.airDb = 0;
      masteringState.stereoWidth = 1.0;
      recomputeMaster();
    } else if (act === "smartmix") {
      dlg.close();
      if (typeof runSmartMix === "function") runSmartMix();
    } else if (act === "import-audio") {
      dlg.close();
      document.getElementById("btnImport")?.click();
    }
  });

  document.body.appendChild(dlg);
  masteringState.dlg = dlg;
  return dlg;
}

function stopMasteringPreview() {
  const p = masteringState.preview;
  cancelAnimationFrame(p.raf);
  p.raf = 0;
  for (const node of [p.origSrc, p.mastSrc]) {
    if (!node) continue;
    try { node.onended = null; node.stop(); node.disconnect(); } catch { /* ya parado */ }
  }
  for (const g of [p.origGain, p.mastGain]) {
    if (!g) continue;
    try { g.disconnect(); } catch { /* desconectado */ }
  }
  p.origSrc = null;
  p.mastSrc = null;
  p.origGain = null;
  p.mastGain = null;
  if (p.playing && A?.ctx) {
    const dur = masteringState.source?.duration || 1;
    p.offsetSec = (p.offsetSec + Math.max(0, A.ctx.currentTime - p.startedAt)) % dur;
  }
  p.playing = false;
  updateMasteringTransportUi();
}

function applyAbGains() {
  const p = masteringState.preview;
  if (!p.origGain || !p.mastGain || !A?.ctx) return;
  const isMaster = masteringState.abMode === "master";
  let mastGainVal = isMaster ? 1 : 0;
  if (isMaster && masteringState.levelMatch && masteringState.current) {
    const diffDb = (masteringState.current.metricsBefore.lufs || -16) - (masteringState.current.metricsAfter.lufs || -16);
    mastGainVal = dbToGain(clamp(diffDb, -18, 6));
  }
  const now = A.ctx.currentTime;
  p.origGain.gain.setTargetAtTime(isMaster ? 0 : 1, now, 0.015);
  p.mastGain.gain.setTargetAtTime(mastGainVal, now, 0.015);
}

function startMasteringPreview(fromSec) {
  if (!masteringState.source || !masteringState.current) return;
  stopMasteringPreview();
  const e = ensureLive();
  const ctx = e.ctx;
  const src = masteringState.source;
  const cur = masteringState.current;
  const startOffset = clamp(fromSec ?? masteringState.preview.offsetSec ?? 0, 0, Math.max(0, src.duration - 0.1));

  // Construir AudioBuffers ligeros solo mientras suena la preescucha A/B
  const origBuf = ctx.createBuffer(2, src.left.length, src.sampleRate);
  origBuf.copyToChannel(src.left, 0);
  origBuf.copyToChannel(src.right, 1);

  const mastBuf = ctx.createBuffer(2, cur.left.length, cur.sampleRate);
  mastBuf.copyToChannel(cur.left, 0);
  mastBuf.copyToChannel(cur.right, 1);

  const origSrc = ctx.createBufferSource();
  origSrc.buffer = origBuf;
  const mastSrc = ctx.createBufferSource();
  mastSrc.buffer = mastBuf;

  const origGain = ctx.createGain();
  const mastGain = ctx.createGain();
  origSrc.connect(origGain);
  mastSrc.connect(mastGain);
  origGain.connect(ctx.destination);
  mastGain.connect(ctx.destination);

  const p = masteringState.preview;
  p.origSrc = origSrc;
  p.mastSrc = mastSrc;
  p.origGain = origGain;
  p.mastGain = mastGain;
  p.offsetSec = startOffset;
  p.startedAt = ctx.currentTime;
  p.playing = true;

  applyAbGains();
  origSrc.start(0, startOffset);
  mastSrc.start(0, Math.min(startOffset, Math.max(0, mastBuf.duration - 0.05)));

  mastSrc.onended = () => {
    if (p.mastSrc === mastSrc) {
      p.offsetSec = 0;
      stopMasteringPreview();
    }
  };

  const tick = () => {
    if (!p.playing || !A?.ctx) return;
    const pos = Math.min(src.duration, p.offsetSec + (A.ctx.currentTime - p.startedAt));
    const scrub = masteringState.dlg?.querySelector("#mstScrub");
    const timeLbl = masteringState.dlg?.querySelector("#mstTimeReadout");
    if (scrub && !scrub.matches(":active")) scrub.value = String(pos.toFixed(2));
    if (timeLbl) timeLbl.textContent = `${fmtClockSec(pos)} / ${fmtClockSec(src.duration)}`;
    p.raf = requestAnimationFrame(tick);
  };
  p.raf = requestAnimationFrame(tick);
  updateMasteringTransportUi();
}

function toggleMasteringPreview() {
  if (masteringState.preview.playing) stopMasteringPreview();
  else startMasteringPreview(masteringState.preview.offsetSec);
}

function setMasteringAbMode(mode) {
  masteringState.abMode = mode === "orig" ? "orig" : "master";
  applyAbGains();
  updateMasteringTransportUi();
}

function fmtClockSec(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function updateMasteringTransportUi() {
  const dlg = masteringState.dlg;
  if (!dlg) return;
  const playBtn = dlg.querySelector('[data-mst="play"]');
  if (playBtn) {
    playBtn.textContent = masteringState.preview.playing ? "■ Detener A/B" : "▶ Escuchar Master A/B";
    playBtn.classList.toggle("playing", masteringState.preview.playing);
  }
  dlg.querySelectorAll('[data-mst="ab"]').forEach((b) => {
    b.classList.toggle("active", b.dataset.mode === masteringState.abMode);
  });
}

async function selectMasteringProfile(profileId) {
  if (!CapzuleMastering.PROFILES[profileId] || masteringState.busy) return;
  masteringState.profileId = profileId;
  await recomputeMaster();
}

async function recomputeMaster() {
  if (!masteringState.source || masteringState.busy) return;
  const wasPlaying = masteringState.preview.playing;
  const resumeAt = wasPlaying && A?.ctx
    ? masteringState.preview.offsetSec + Math.max(0, A.ctx.currentTime - masteringState.preview.startedAt)
    : masteringState.preview.offsetSec;
  if (wasPlaying) stopMasteringPreview();

  masteringState.busy = true;
  try {
    await new Promise((r) => setTimeout(r, 0));
    const src = masteringState.source;
    masteringState.current = CapzuleMastering.processMaster(
      src.left,
      src.right,
      src.sampleRate,
      masteringState.profileId,
      {
        warmthDb: masteringState.warmthDb,
        airDb: masteringState.airDb,
        stereoWidth: masteringState.stereoWidth,
        skipWav: true, // Ahorra ~40 MB de RAM durante la preescucha; el WAV se genera al exportar
      }
    );
    renderMasteringConsole();
    if (wasPlaying) startMasteringPreview(resumeAt);
  } finally {
    masteringState.busy = false;
  }
}

function renderMasteringConsole() {
  const dlg = ensureMasteringDialog();
  const body = dlg.querySelector("#mstBody");
  const foot = dlg.querySelector("#mstFooter");
  const cur = masteringState.current;
  const src = masteringState.source;
  if (!cur || !src) return;

  const p = cur.profile;
  const bef = cur.metricsBefore;
  const aft = cur.metricsAfter;
  const hasVideos = typeof CapzuleMedia !== "undefined" && CapzuleMedia.videoIdsIn(project.tracks).size > 0;

  const cardsHtml = Object.values(CapzuleMastering.PROFILES).map((prof) => {
    const active = prof.id === p.id;
    return `
      <button type="button" class="mst-card mst-card-${escapeHtml(prof.id)}${active ? " active" : ""}" data-mst="profile" data-profile="${escapeHtml(prof.id)}" aria-pressed="${active}">
        <div class="mst-card-top">
          <span class="mst-card-icon">${MASTER_SVGS[prof.id] || ""}</span>
          <span class="mst-card-badge">${escapeHtml(prof.badge)}</span>
        </div>
        <strong>${escapeHtml(prof.name)}</strong>
        <small>${escapeHtml(prof.subtitle)}</small>
        <ul class="mst-card-specs">
          ${prof.specs.map((sp) => `<li>${escapeHtml(sp)}</li>`).join("")}
        </ul>
      </button>`;
  }).join("");

  const lufsPct = (val) => clamp(((val + 30) / 26) * 100, 4, 100).toFixed(1);
  const tpPct = (val) => clamp(((val + 18) / 18) * 100, 4, 100).toFixed(1);
  const lowMonoText = aft.lowBassCorrelation >= 0.97
    ? `${aft.lowBassCorrelation.toFixed(2)} · 100% MONO SEGURO`
    : `${aft.lowBassCorrelation.toFixed(2)} · En fase`;

  body.innerHTML = `
    <div class="mst-cards-grid" role="radiogroup" aria-label="Destino de masterización">
      ${cardsHtml}
    </div>

    <div class="mst-rack-grid">
      <section class="mst-meters-panel">
        <div class="mst-panel-head">
          <strong>PUENTE DE MEDICIÓN · ITU-R BS.1770-4</strong>
          <span>${p.sampleRate / 1000} kHz · ${p.bitDepth}-bit${p.dither ? " + TPDF Dither" : " PCM"}</span>
        </div>
        <div class="mst-meter-rows">
          <div class="mst-meter-row">
            <div class="mst-meter-lbl">
              <span>Sonoridad Integrada (LUFS)</span>
              <strong><em class="dim">${bef.lufs > -99 ? bef.lufs.toFixed(1) : "—"}</em> → ${aft.lufs.toFixed(1)} LUFS <small>(meta ${p.targetLufs.toFixed(1)})</small></strong>
            </div>
            <div class="mst-bar-track"><i style="width:${lufsPct(aft.lufs)}%"></i></div>
            <div class="mst-ticks" aria-hidden="true"><span>−30</span><span>−24</span><span>−18</span><span>−14</span><span>−9</span><span>−4</span></div>
          </div>
          <div class="mst-meter-row">
            <div class="mst-meter-lbl">
              <span>Techo True Peak 4x (dBTP)</span>
              <strong><em class="dim">${bef.truePeakDb > -99 ? bef.truePeakDb.toFixed(2) : "—"}</em> → ${aft.truePeakDb.toFixed(2)} dBTP <small>(límite ${p.ceilingDb.toFixed(1)})</small></strong>
            </div>
            <div class="mst-bar-track mst-bar-tp"><i style="width:${tpPct(aft.truePeakDb)}%"></i></div>
            <div class="mst-ticks" aria-hidden="true"><span>−18</span><span>−14</span><span>−10</span><span>−6</span><span>−3</span><span>0 dBTP</span></div>
          </div>
        </div>
        <div class="mst-stats-strip">
          <div><span>Ganancia Master</span><strong>${cur.gainAppliedDb >= 0 ? "+" : "−"}${Math.abs(cur.gainAppliedDb).toFixed(1)} dB</strong></div>
          <div><span>Compresión Glue</span><strong>−${cur.compGrDb.toFixed(1)} dB</strong></div>
          <div><span>Limitador Lookahead</span><strong>−${cur.limiterGrDb.toFixed(1)} dB</strong></div>
          <div><span>Fase Graves &lt;150 Hz</span><strong class="ok">${escapeHtml(lowMonoText)}</strong></div>
        </div>
        <p class="mst-profile-desc">${escapeHtml(p.description)}</p>
      </section>

      <section class="mst-tone-panel">
        <div class="mst-panel-head">
          <strong>AJUSTE ANALÓGICO FINO · M/S</strong>
          <button type="button" class="mst-link-btn" data-mst="reset-trims">Restablecer</button>
        </div>
        <label class="mst-slider-row">
          <div><span>Calidez Graves (Mid 105 Hz)</span><output id="mstOutWarmth">${fmtDb(masteringState.warmthDb)}</output></div>
          <input type="range" id="mstWarmth" min="-3" max="3" step="0.2" data-default="0" value="${masteringState.warmthDb}">
        </label>
        <label class="mst-slider-row">
          <div><span>Aire de Seda (Side 11.5 kHz)</span><output id="mstOutAir">${fmtDb(masteringState.airDb)}</output></div>
          <input type="range" id="mstAir" min="-3" max="3" step="0.2" data-default="0" value="${masteringState.airDb}">
        </label>
        <label class="mst-slider-row">
          <div><span>Apertura Estéreo M/S</span><output id="mstOutWidth">${Math.round(masteringState.stereoWidth * 100)}%</output></div>
          <input type="range" id="mstWidth" min="0.8" max="1.25" step="0.02" data-default="1" value="${masteringState.stereoWidth}">
        </label>

        <div class="mst-ab-box">
          <div class="mst-ab-top">
            <button type="button" class="mst-play-btn" data-mst="play">▶ Escuchar Master A/B</button>
            <div class="mst-ab-switch" role="group" aria-label="Comparar Original vs Master">
              <button type="button" data-mst="ab" data-mode="orig" class="${masteringState.abMode === "orig" ? "active" : ""}">A · Mezcla</button>
              <button type="button" data-mst="ab" data-mode="master" class="${masteringState.abMode === "master" ? "active" : ""}">B · Master</button>
            </div>
          </div>
          <div class="mst-scrub-row">
            <input type="range" id="mstScrub" min="0" max="${src.duration.toFixed(2)}" step="0.05" value="${masteringState.preview.offsetSec.toFixed(2)}" aria-label="Posición de preescucha">
            <span id="mstTimeReadout">${fmtClockSec(masteringState.preview.offsetSec)} / ${fmtClockSec(src.duration)}</span>
          </div>
          <label class="mst-match-chk">
            <input type="checkbox" id="mstLevelMatch" ${masteringState.levelMatch ? "checked" : ""}>
            <span>Igualar sonoridad al comparar A/B (escuchar solo carácter tonal)</span>
          </label>
        </div>
      </section>
    </div>`;

  foot.innerHTML = `
    <div class="mst-foot-meta">
      <span>Duración: <b>${src.duration.toFixed(1)} s</b> · Formato final: <b>WAV ${p.bitDepth}-bit / ${(p.sampleRate / 1000).toFixed(1).replace(".0", "")} kHz</b></span>
    </div>
    <div class="mst-foot-actions">
      ${hasVideos ? `<button type="button" class="mst-btn mst-btn-video" data-mst="export-mp4">🎬 Exportar Cover MP4 Masterizado</button>` : ""}
      <button type="button" class="mst-btn mst-btn-gold" data-mst="export-wav">✦ Exportar Master ${escapeHtml(p.name)} (.wav)</button>
    </div>`;

  // Enlazar controles deslizantes con pista iluminada y doble clic al centro
  const paintMstRange = (inp) => {
    if (!inp) return;
    const min = Number(inp.min) || 0;
    const max = Number(inp.max) || 1;
    const val = Number(inp.value) || 0;
    const pct = clamp(((val - min) / Math.max(1e-6, max - min)) * 100, 0, 100);
    const neutral = inp.id === "mstWidth" ? 1.0 : 0;
    const zero = min < neutral && max > neutral ? ((neutral - min) / (max - min)) * 100 : 0;
    inp.style.setProperty("--a", `${Math.min(zero, pct).toFixed(1)}%`);
    inp.style.setProperty("--b", `${Math.max(zero, pct).toFixed(1)}%`);
  };
  const bindTrim = (id, outId, key, fmt, defVal) => {
    const inp = body.querySelector(`#${id}`);
    const out = body.querySelector(`#${outId}`);
    if (!inp) return;
    paintMstRange(inp);
    inp.title = "Doble clic para restablecer";
    inp.addEventListener("input", () => {
      masteringState[key] = Number(inp.value);
      if (out) out.textContent = fmt(masteringState[key]);
      paintMstRange(inp);
    });
    inp.addEventListener("change", () => recomputeMaster());
    inp.addEventListener("dblclick", () => {
      inp.value = String(defVal);
      masteringState[key] = defVal;
      if (out) out.textContent = fmt(defVal);
      paintMstRange(inp);
      recomputeMaster();
    });
  };
  bindTrim("mstWarmth", "mstOutWarmth", "warmthDb", (v) => fmtDb(v), 0);
  bindTrim("mstAir", "mstOutAir", "airDb", (v) => fmtDb(v), 0);
  bindTrim("mstWidth", "mstOutWidth", "stereoWidth", (v) => `${Math.round(v * 100)}%`, 1.0);

  const scrub = body.querySelector("#mstScrub");
  if (scrub) {
    scrub.addEventListener("input", () => {
      masteringState.preview.offsetSec = Number(scrub.value) || 0;
      const lbl = body.querySelector("#mstTimeReadout");
      if (lbl) lbl.textContent = `${fmtClockSec(masteringState.preview.offsetSec)} / ${fmtClockSec(src.duration)}`;
    });
    scrub.addEventListener("change", () => {
      if (masteringState.preview.playing) startMasteringPreview(Number(scrub.value) || 0);
    });
  }

  const matchChk = body.querySelector("#mstLevelMatch");
  if (matchChk) {
    matchChk.addEventListener("change", () => {
      masteringState.levelMatch = matchChk.checked;
      applyAbGains();
    });
  }
}

function buildMasterWavBlob() {
  const cur = masteringState.current;
  if (!cur) return null;
  const bytes = cur.profile.bitDepth === 16
    ? CapzuleMastering.encodeWav16Tpdf(cur.left, cur.right, cur.sampleRate)
    : CapzuleMastering.encodeWav24Stereo(cur.left, cur.right, cur.sampleRate);
  return new Blob([bytes], { type: "audio/wav" });
}

function exportMasteredWav() {
  const cur = masteringState.current;
  if (!cur) return;
  stopMasteringPreview();
  const blob = buildMasterWavBlob();
  if (!blob) return;
  const p = cur.profile;
  const stamp = new Date().toISOString().slice(0, 10);
  const fileName = `Capsule-${p.fileSuffix.replace(/\s+/g, "-")}-${stamp}.wav`;
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 25000);
  status(`✦ Master exportado: ${p.name} (${cur.metricsAfter.lufs.toFixed(1)} LUFS · ${cur.metricsAfter.truePeakDb.toFixed(2)} dBTP · ${p.bitDepth}-bit/${p.sampleRate} Hz)`);
}

async function exportMasteredCoverMp4() {
  const cur = masteringState.current;
  const src = masteringState.source;
  if (!cur || !src || typeof exportCoverVideo !== "function") return;
  stopMasteringPreview();
  const wavBlob = buildMasterWavBlob();
  const label = `Master ${cur.profile.name} (${cur.metricsAfter.lufs.toFixed(1)} LUFS)`;
  const suffix = cur.profile.name;
  masteringState.dlg?.close();
  await exportCoverVideo({
    wavBlob,
    durationSec: src.duration,
    label,
    suffix,
  });
}

async function openMastering(initialProfile) {
  if (typeof CapzuleMastering === "undefined") return;
  if (T.recording || T.pendingRec) {
    status("Detén la grabación antes de abrir la Sala de Masterización", true);
    return;
  }
  if (T.playing) stopTransport(false);
  if (initialProfile && CapzuleMastering.PROFILES[initialProfile]) {
    masteringState.profileId = initialProfile;
  }

  const dlg = ensureMasteringDialog();
  const body = dlg.querySelector("#mstBody");
  const foot = dlg.querySelector("#mstFooter");
  foot.innerHTML = "";
  body.innerHTML = `
    <div class="mst-loading">
      <div class="mst-spinner" aria-hidden="true"></div>
      <div>
        <strong>Renderizando mezcla maestra en alta resolución (48 kHz)…</strong>
        <p>Pasando todas las pistas, amplificadores, EQ y envíos por el bus estéreo hacia la consola de masterización.</p>
      </div>
    </div>`;
  if (!dlg.open) dlg.showModal();

  masteringState.busy = true;
  try {
    await new Promise((r) => setTimeout(r, 0));
    const rendered = await renderMix();
    if (!rendered) {
      body.innerHTML = `
        <div class="mst-empty">
          <div class="mst-empty-icon" aria-hidden="true">◎</div>
          <strong>Sala de Masterización lista</strong>
          <p>Todavía no hay tomas grabadas ni archivos en la sesión. Importa una canción o mezcla (.wav, .mp3, .m4a) o graba tus instrumentos para medir LUFS / True Peak y exportar tu master para Apple Music, Vinilo o CD.</p>
          <div class="mst-empty-actions">
            <button type="button" class="mst-btn mst-btn-gold" data-mst="import-audio">＋ Importar Audio o Mezcla…</button>
            <button type="button" class="mst-btn mst-btn-ghost" data-mst="close">Volver al estudio</button>
          </div>
        </div>`;
      status("Importa un audio o graba una toma para procesar el master");
      return;
    }
    const left = new Float32Array(rendered.getChannelData(0));
    const right = new Float32Array(rendered.numberOfChannels > 1 ? rendered.getChannelData(1) : left);
    masteringState.source = {
      left,
      right,
      sampleRate: rendered.sampleRate,
      duration: rendered.duration,
    };
    masteringState.preview.offsetSec = 0;
    masteringState.abMode = "master";
    masteringState.current = CapzuleMastering.processMaster(
      left,
      right,
      rendered.sampleRate,
      masteringState.profileId,
      {
        warmthDb: masteringState.warmthDb,
        airDb: masteringState.airDb,
        stereoWidth: masteringState.stereoWidth,
        skipWav: true,
      }
    );
    renderMasteringConsole();
    status(`Sala de Masterización lista · Perfil activo: ${masteringState.current.profile.name}`);
  } catch (error) {
    dlg.close();
    status(`No se pudo preparar la masterización: ${error?.message || "error"}`, true);
  } finally {
    masteringState.busy = false;
  }
}

document.getElementById("btnOpenMastering")?.addEventListener("click", () => openMastering());
document.getElementById("btnTransportSmartMix")?.addEventListener("click", () => {
  if (typeof runSmartMix === "function") runSmartMix();
});

