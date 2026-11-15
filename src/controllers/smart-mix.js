/* Controlador de Mezcla Inteligente (Edición → Mezcla Inteligente · ⇧⌘M).
   Mide secuencialmente cada pista con memoria mínima, detecta el estilo musical
   según lo capturado, aplica la mezcla completa en un solo paso reversible (⌘Z)
   y permite cambiar el carácter del estilo al instante sin volver a medir. */
"use strict";

let smartMixBusy = false;
let smartMixDialogEl = null;
let smartMixLastContext = null;

function ensureSmartMixDialog() {
  if (smartMixDialogEl) return smartMixDialogEl;
  const dlg = document.createElement("dialog");
  dlg.id = "smartMixDialog";
  dlg.className = "smx-dialog";
  dlg.setAttribute("aria-labelledby", "smxTitle");
  dlg.innerHTML = `
    <div class="smx-shell">
      <header class="smx-head">
        <div class="smx-brand">
          <span class="smx-kicker">CAPSULE MASTERING · CONSOLA AUTOMÁTICA</span>
          <h2 id="smxTitle">Mezcla Inteligente</h2>
        </div>
        <button type="button" class="smx-close" data-smx="close" aria-label="Cerrar">×</button>
      </header>
      <div class="smx-body" id="smxBody"></div>
      <footer class="smx-foot" id="smxFoot"></footer>
    </div>`;
  dlg.addEventListener("click", (ev) => {
    if (ev.target === dlg) dlg.close();
    const btn = ev.target.closest("[data-smx]");
    if (!btn) return;
    const act = btn.dataset.smx;
    if (act === "close" || act === "done") {
      dlg.close();
    } else if (act === "play") {
      if (T.playing) stopTransport(false);
      else play();
      updateSmartMixPlayBtn();
    } else if (act === "undo") {
      undoRedo(false);
      smartMixLastContext = null;
      dlg.close();
    } else if (act === "master") {
      dlg.close();
      if (typeof openMastering === "function") openMastering();
    } else if (act === "style") {
      const styleId = btn.dataset.styleId;
      applySmartMixStyleOverride(styleId);
    }
  });
  document.body.appendChild(dlg);
  smartMixDialogEl = dlg;
  return dlg;
}

function updateSmartMixPlayBtn() {
  const btn = smartMixDialogEl?.querySelector('[data-smx="play"]');
  if (!btn) return;
  btn.textContent = T.playing ? "■ Detener escucha" : "▶ Escuchar mezcla";
  btn.classList.toggle("is-playing", Boolean(T.playing));
}

function trackRigHints(track) {
  const rig = track?.fx?.rig;
  const rigOn = Boolean(rig && rig.on !== false);
  const rigInstrument = rigOn ? rig.instrument || "" : "";
  const ampKind = rigOn && rig.amp && rig.amp.on !== false ? rig.amp.kind : "";
  const hasAmpRig = Boolean(ampKind);
  const highGainAmps = new Set(["crunch", "brit100", "cali", "orange"]);
  const hasDistStomp = Boolean(rigOn && Array.isArray(rig.stomps) && rig.stomps.some((s) => s && s.on !== false && ["bossds1", "dist", "od", "sd"].includes(s.kind)));
  const hasHighGain = highGainAmps.has(ampKind) || hasDistStomp || Boolean(track?.fx?.driveOn && (track?.fx?.drive || 0) >= 0.45);
  return {
    name: track?.name || "",
    rigInstrument,
    hasAmpRig,
    hasHighGain,
    driveOn: Boolean(track?.fx?.driveOn),
  };
}

function formatPanLabel(pan) {
  if (!pan || Math.abs(pan) < 0.04) return "Centro";
  return pan < 0 ? `${Math.round(-pan * 100)}% L` : `${Math.round(pan * 100)}% R`;
}

function renderSmartMixResult(plan, detectedStyle) {
  const dlg = ensureSmartMixDialog();
  const body = dlg.querySelector("#smxBody");
  const foot = dlg.querySelector("#smxFoot");
  const styles = Object.values(CapzuleSmartMix.STYLES);
  const confPct = Math.round((detectedStyle?.confidence || 0.85) * 100);

  const stylePills = styles.map((st) => {
    const active = st.id === plan.style.id;
    const isAuto = st.id === detectedStyle?.id;
    return `<button type="button" class="smx-style-pill${active ? " active" : ""}" data-smx="style" data-style-id="${escapeHtml(st.id)}">
      <span>${escapeHtml(st.badge)}</span>${isAuto ? '<small>Detectado</small>' : ""}
    </button>`;
  }).join("");

  const rows = plan.tracks.map((tp) => {
    const eqHighlights = tp.fx.eq
      .map((g, i) => ({ g, f: CapzuleSmartMix.EQ_FREQS[i] }))
      .filter((x) => Math.abs(x.g) >= 0.8)
      .slice(0, 3)
      .map((x) => `${x.g > 0 ? "+" : "−"}${Math.abs(x.g).toFixed(1)} dB @ ${x.f >= 1000 ? `${x.f / 1000}k` : `${x.f}Hz`}`)
      .join(" · ") || "Plano";

    return `<tr>
      <td>
        <div class="smx-track-cell">
          <strong>${escapeHtml(tp.trackName)}</strong>
          <span class="smx-role-tag">${escapeHtml(tp.roleLabel)}</span>
        </div>
      </td>
      <td class="num">${fmtDb(tp.fx.trim)}</td>
      <td class="num">${tp.fx.hpf} Hz</td>
      <td><span class="smx-eq-summary">${escapeHtml(eqHighlights)}</span></td>
      <td class="num">${tp.fx.compOn ? `${tp.fx.compRatio.toFixed(1)}:1` : "Off"}</td>
      <td class="num">${escapeHtml(formatPanLabel(tp.pan))}</td>
      <td class="num"><strong>${fmtDb(tp.volumeDb)}</strong></td>
    </tr>`;
  }).join("");

  body.innerHTML = `
    <section class="smx-hero">
      <div class="smx-hero-main">
        <div class="smx-detected-row">
          <span class="smx-badge">ESTILO CAPTURADO · ${confPct}% CONFIANZA</span>
          <span class="smx-tempo-tag">${Math.round(project.bpm)} BPM · Eco ${Math.round(plan.space.delayTime * 1000)} ms · Techo Master ${fmtDb(plan.masterDb)}</span>
        </div>
        <h3>${escapeHtml(plan.style.label)}</h3>
        <p>${escapeHtml(plan.style.summary)}</p>
        ${detectedStyle?.reasons?.length ? `<p class="smx-reasons">${escapeHtml(detectedStyle.reasons.join(" "))}</p>` : ""}
      </div>
      <div class="smx-style-switcher" role="group" aria-label="Cambiar carácter de mezcla">
        ${stylePills}
      </div>
    </section>
    <div class="smx-table-wrap">
      <table class="smx-table">
        <thead>
          <tr>
            <th>Pista / Instrumento</th>
            <th>Trim</th>
            <th>HPF</th>
            <th>Escultura EQ</th>
            <th>Comp</th>
            <th>Paneo</th>
            <th>Fader</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
    <p class="smx-note">✓ Mezcla aplicada sin alterar tus grabaciones originales (cero saturación en voces y margen listo para masterizar). Pulsa <kbd>⌘Z</kbd> en cualquier momento para deshacer.</p>`;

  foot.innerHTML = `
    <button type="button" class="smx-btn smx-btn-ghost" data-smx="undo">↶ Deshacer mezcla</button>
    <div class="smx-foot-right">
      <button type="button" class="smx-btn smx-btn-play" data-smx="play">${T.playing ? "■ Detener escucha" : "▶ Escuchar mezcla"}</button>
      <button type="button" class="smx-btn smx-btn-gold" data-smx="master">✦ Masterizar ahora…</button>
      <button type="button" class="smx-btn smx-btn-primary" data-smx="done">Conservar mezcla</button>
    </div>`;
}

function applySmartMixStyleOverride(styleId) {
  if (!smartMixLastContext || !CapzuleSmartMix.STYLES[styleId]) return;
  const { analyses, detectedStyle, baseSnapshot } = smartMixLastContext;
  // Restaurar estado previo a la mezcla inteligente para recalcular limpiamente sin apilar commits en el historial
  if (baseSnapshot) {
    loadProjectData(JSON.parse(baseSnapshot), {keepMonitor:true});
  }
  const chosenStyle = {
    ...CapzuleSmartMix.STYLES[styleId],
    confidence: detectedStyle.confidence,
    reasons: detectedStyle.reasons,
  };
  const plan = CapzuleSmartMix.buildSmartMixPlan(project.tracks, analyses, {
    bpm: project.bpm,
    drumsOn: Boolean(project.drums?.on),
    style: chosenStyle,
  });
  CapzuleSmartMix.applySmartMixPlan(project, plan);
  if (A) syncEngine(A);
  // Actualizar el último snapshot del historial si ya hicimos commit de esta sesión de Mezcla Inteligente
  undoHistory.last = JSON.stringify(project);
  scheduleSave();
  refreshAll();
  renderSmartMixResult(plan, detectedStyle);
  status(`Mezcla Inteligente ajustada al perfil «${plan.style.label}»`);
}

async function runSmartMix() {
  if (typeof CapzuleSmartMix === "undefined") return;
  if (T.recording || T.pendingRec) {
    status("Detén la grabación antes de ejecutar la Mezcla Inteligente", true);
    return;
  }
  if (smartMixBusy) return;

  const candidates = project.tracks.filter((t) => !t.mute && t.clips.some((c) => !c.muted));
  if (!candidates.length) {
    status("Graba o importa al menos una pista activa antes de usar Mezcla Inteligente", true);
    showReport(
      "MEZCLA INTELIGENTE",
      "<p>No hay pistas con tomas activas en la sesión. Graba tus instrumentos o arrastra tus pistas primero, y luego abre <b>Edición → Mezcla Inteligente (⇧⌘M)</b>.</p>",
      null
    );
    return;
  }

  smartMixBusy = true;
  const dlg = ensureSmartMixDialog();
  const body = dlg.querySelector("#smxBody");
  const foot = dlg.querySelector("#smxFoot");
  foot.innerHTML = "";
  body.innerHTML = `
    <div class="smx-progress">
      <div class="smx-spinner" aria-hidden="true"></div>
      <div>
        <strong id="smxStepTitle">Escuchando y midiendo las pistas capturadas…</strong>
        <p id="smxStepSub">Analizando espectro, rango dinámico y transientes con baja huella de RAM.</p>
      </div>
    </div>`;
  if (!dlg.open) dlg.showModal();

  try {
    const analyses = [];
    let alreadyHasLeadVocal = false;

    for (let i = 0; i < candidates.length; i += 1) {
      const track = candidates[i];
      const stepEl = dlg.querySelector("#smxStepTitle");
      if (stepEl) stepEl.textContent = `Midiendo pista ${i + 1} de ${candidates.length}: «${track.name}»…`;
      await new Promise((resolve) => setTimeout(resolve, 0));

      // Render seco de hasta 24 s en mono (48 kHz) → ~4.4 MB temporales liberados al instante
      let dry = await renderTrackDry(track, false, 24);
      if (!dry?.samples?.length) continue;
      const hints = { ...trackRigHints(track), alreadyHasLeadVocal };
      const analysis = CapzuleSmartMix.analyzeTrackAudio(dry.samples, dry.rate, hints);
      dry = null; // liberar referencia inmediatamente para el GC
      if (analysis.silent) continue;
      if (analysis.role === "voz") alreadyHasLeadVocal = true;
      analyses.push({
        ...analysis,
        trackId: track.id,
        hasHighGain: hints.hasHighGain,
      });
    }

    if (!analyses.length) {
      dlg.close();
      showReport("MEZCLA INTELIGENTE", "<p>Las tomas están en silencio (-60 dBFS): no se detectó señal musical para mezclar.</p>", null);
      return;
    }

    const baseSnapshot = JSON.stringify(project);
    const detectedStyle = CapzuleSmartMix.detectSessionStyle(analyses, {
      bpm: project.bpm,
      drumsOn: Boolean(project.drums?.on),
    });
    const plan = CapzuleSmartMix.buildSmartMixPlan(project.tracks, analyses, {
      bpm: project.bpm,
      drumsOn: Boolean(project.drums?.on),
      style: detectedStyle,
    });

    CapzuleSmartMix.applySmartMixPlan(project, plan);
    if (A) syncEngine(A);
    commit(`Mezcla inteligente · ${plan.style.label}`);
    refreshAll();

    smartMixLastContext = { analyses, detectedStyle, baseSnapshot };
    renderSmartMixResult(plan, detectedStyle);
    status(`✦ Mezcla Inteligente lista: ${plan.style.label} (${plan.tracks.length} ${plan.tracks.length === 1 ? "pista" : "pistas"}) · ⌘Z deshace`);
  } catch (error) {
    dlg.close();
    status(`No se pudo completar la Mezcla Inteligente: ${error?.message || "error"}`, true);
  } finally {
    smartMixBusy = false;
  }
}
