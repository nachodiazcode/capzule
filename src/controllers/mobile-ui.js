/* ==========================================================================
   CAPSULE MOBILE STUDIO CONTROLLER (mobile-ui.js)
   - Riel pegajoso minimalista sin nombres de pista en móvil (≤ 640 px).
   - Pulsación larga (~360 ms) con feedback visual sobre cualquier pista o toma
     para abrir el menú interactivo flotante por encima (#mobileTrackMenu).
   - Gestos táctiles: tap sin salto al desplazar, pellizco de 2 dedos para zoom,
     controles rápidos de regla/zoom, botón + Pista y Tempo/Master en móvil.
   ========================================================================== */
(() => {
  const MOBILE_QUERY = '(max-width: 640px)';
  const HOLD_MS = 360;
  const RING_DELAY_MS = 90;
  const MOVE_TOLERANCE_PX = 8;

  const mobileMq = typeof window.matchMedia === 'function' ? window.matchMedia(MOBILE_QUERY) : { matches: false };
  const isMobileUi = () => Boolean(mobileMq.matches || window.innerWidth <= 640);

  let activeMenuState = null;
  let meterRaf = 0;
  let suppressClickUntil = 0;

  function trackHasFx(track) {
    if (!track?.fx) return false;
    return Boolean(
      (track.fx.eqOn && ((track.fx.eq && track.fx.eq.some(Boolean)) || track.fx.hpf)) ||
      track.fx.driveOn ||
      track.fx.compOn ||
      track.fx.chorusOn ||
      track.fx.delaySend > 0 ||
      track.fx.reverbSend > 0
    );
  }

  function trackHasRig(track) {
    const blocks = track?.rig?.blocks;
    if (!Array.isArray(blocks) || !blocks.length) return false;
    return blocks.some((b) => b && b.enabled !== false && b.on !== false);
  }

  /* ------------------------------------------------------------------------
     1. Riel mínimo pegajoso en cada carril (color + icono + LEDs, sin nombre)
     ------------------------------------------------------------------------ */
  function syncMobileLaneRails() {
    const lanes = document.getElementById('trackLanesList');
    if (!lanes || typeof project === 'undefined' || !Array.isArray(project.tracks)) return;
    const rows = Array.from(lanes.children).filter((el) => el.classList.contains('track-lane-row'));
    const anySolo = project.tracks.some((t) => t.solo);

    rows.forEach((lane, index) => {
      const track = project.tracks[index];
      if (!track) return;
      lane.dataset.track = String(index);
      lane.classList.toggle('is-armed', Boolean(track.arm));
      lane.classList.toggle('is-muted-lane', Boolean(track.mute || (anySolo && !track.solo)));

      let rail = lane.querySelector(':scope > .mobile-track-rail');
      if (!rail) {
        rail = document.createElement('div');
        rail.className = 'mobile-track-rail';
        rail.innerHTML = `<span class="mobile-lane-accent" aria-hidden="true"></span><button type="button" class="mobile-lane-badge"></button>`;
        const badgeBtn = rail.querySelector('.mobile-lane-badge');
        badgeBtn.addEventListener('pointerdown', (e) => {
          e.stopPropagation();
        });
        badgeBtn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          const curIdx = Number(lane.dataset.track ?? index);
          const rect = badgeBtn.getBoundingClientRect();
          openMobileTrackMenu(curIdx, { y: rect.top + rect.height / 2 });
        });
        lane.prepend(rail);
      }

      const iconId = typeof inferTrackIconId === 'function' ? inferTrackIconId(track) : 'wave';
      const iconSvg = typeof getTrackIconSvg === 'function'
        ? getTrackIconSvg(iconId)
        : '<svg class="track-waveform-icon" viewBox="0 0 16 16"><circle cx="8" cy="8" r="5" fill="currentColor"/></svg>';
      const pills = [];
      if (track.mute) pills.push('<span class="mobile-lane-pill m">M</span>');
      if (track.solo) pills.push('<span class="mobile-lane-pill s">S</span>');
      if (track.arm) pills.push('<span class="mobile-lane-pill r">●</span>');
      if (track.monitor) pills.push('<span class="mobile-lane-pill e">E</span>');
      if (trackHasFx(track) || trackHasRig(track)) pills.push('<span class="mobile-lane-fx-dot"></span>');

      const sig = `${track.color}|${iconId}|${track.name}|${pills.join('')}`;
      const badge = rail.querySelector('.mobile-lane-badge');
      if (badge && badge.dataset.sig !== sig) {
        badge.dataset.sig = sig;
        const safeTitle = typeof sanitizeTrackTitle === 'function' ? sanitizeTrackTitle(track, index) : (track.name || `Pista ${index + 1}`);
        badge.setAttribute('aria-label', `Opciones de ${safeTitle}`);
        badge.title = `${safeTitle} · Toca o mantén presionada la pista para opciones`;
        badge.innerHTML = `${iconSvg}${pills.join('')}`;
      }
    });
  }

  /* ------------------------------------------------------------------------
     2. Herramientas flotantes del arreglador móvil (Zoom, Regla y + Pista)
     ------------------------------------------------------------------------ */
  function setupMobileArrangerTools() {
    const section = document.querySelector('.arranger-section');
    if (!section || document.getElementById('mobileAddTrackBtn')) return;

    const tools = document.createElement('div');
    tools.id = 'mobileTimelineTools';
    tools.setAttribute('role', 'toolbar');
    tools.setAttribute('aria-label', 'Zoom y regla');
    tools.innerHTML = `
      <button type="button" data-mtool="zoom-out" title="Alejar línea de tiempo" aria-label="Alejar">−</button>
      <button type="button" data-mtool="ruler" title="Cambiar modo de regla (Compases / Tiempo)" aria-label="Modo de regla">
        <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.8"/><path d="M8 4.8V8l2.3 1.4"/></svg>
      </button>
      <button type="button" data-mtool="zoom-in" title="Acercar línea de tiempo" aria-label="Acercar">+</button>
    `;
    tools.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-mtool]');
      if (!btn) return;
      e.stopPropagation();
      const action = btn.dataset.mtool;
      if (action === 'zoom-out') {
        document.getElementById('btnZoomOut')?.click();
      } else if (action === 'zoom-in') {
        document.getElementById('btnZoomIn')?.click();
      } else if (action === 'ruler') {
        const sel = document.getElementById('rulerMode');
        if (sel) {
          const order = ['bars', 'both', 'time'];
          const next = order[(order.indexOf(sel.value) + 1) % order.length];
          sel.value = next;
          sel.dispatchEvent(new Event('change', { bubbles: true }));
          const labels = { bars: 'Compases', both: 'Compases y tiempo', time: 'Tiempo' };
          if (typeof status === 'function') status(`Regla: ${labels[next] || next}`);
        }
      }
    });

    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.id = 'mobileAddTrackBtn';
    addBtn.title = 'Agregar nueva pista';
    addBtn.setAttribute('aria-label', 'Agregar nueva pista');
    addBtn.innerHTML = `<svg viewBox="0 0 14 14" aria-hidden="true"><path d="M7 2v10M2 7h10"/></svg><span>Pista</span>`;
    addBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (typeof addTrack === 'function') addTrack();
      else document.getElementById('btnAddTrack')?.click();
    });

    section.append(tools, addBtn);
  }

  /* ------------------------------------------------------------------------
     3. Pellizco táctil de 2 dedos para zoom suave en línea de tiempo
     ------------------------------------------------------------------------ */
  function setupTouchPinchZoom() {
    const area = document.getElementById('timelineScrollArea');
    if (!area || area.__mobilePinchWired) return;
    area.__mobilePinchWired = true;

    let pinch = null;
    const dist = (t0, t1) => Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
    const midX = (t0, t1) => (t0.clientX + t1.clientX) * 0.5;

    area.addEventListener('touchstart', (e) => {
      if (e.touches.length === 2) {
        const d = dist(e.touches[0], e.touches[1]);
        if (d > 12) {
          const rect = area.getBoundingClientRect();
          const offset = midX(e.touches[0], e.touches[1]) - rect.left;
          pinch = {
            startDist: d,
            startPx: ui.pxPerBeat,
            anchorBeat: (offset + area.scrollLeft) / ui.pxPerBeat
          };
        }
      }
    }, { passive: true });

    area.addEventListener('touchmove', (e) => {
      if (!pinch || e.touches.length !== 2) return;
      e.preventDefault();
      const d = Math.max(12, dist(e.touches[0], e.touches[1]));
      const rect = area.getBoundingClientRect();
      const offset = midX(e.touches[0], e.touches[1]) - rect.left;
      const nextPx = clamp(pinch.startPx * (d / pinch.startDist), 4, 240);
      if (Math.abs(nextPx - ui.pxPerBeat) > 0.15) {
        ui.pxPerBeat = nextPx;
        renderLanes();
        drawRuler();
        area.scrollLeft = Math.max(0, pinch.anchorBeat * ui.pxPerBeat - offset);
      }
    }, { passive: false });

    const endPinch = (e) => {
      if (!e.touches || e.touches.length < 2) pinch = null;
    };
    area.addEventListener('touchend', endPinch, { passive: true });
    area.addEventListener('touchcancel', endPinch, { passive: true });
  }

  /* ------------------------------------------------------------------------
     4. Reloj táctil y controles móviles de Tempo / Master en Sesión (•••)
     ------------------------------------------------------------------------ */
  function setupMobileTransportEnhancements() {
    const clock = document.getElementById('transportClock');
    if (clock && !clock.__mobileClockWired) {
      clock.__mobileClockWired = true;
      clock.addEventListener('click', (e) => {
        if (!isMobileUi()) return;
        if (e.target.closest('.clock-pane-bpm')) {
          e.preventDefault();
          e.stopPropagation();
          const pop = document.getElementById('transportOptions');
          try { pop?.showPopover?.(); } catch {}
          setTimeout(() => document.getElementById('mobileSessionBpm')?.focus(), 40);
        }
      }, true);
      clock.addEventListener('click', (e) => {
        if (e.target.closest('#btnClockMode, .clock-mode-opt, .clock-pane-bpm')) return;
        const nextMode = clock.dataset.mode === 'advanced' ? 'basic' : 'advanced';
        if (typeof window.__setClockMode === 'function') window.__setClockMode(nextMode);
        else clock.dataset.mode = nextMode;
        if (typeof paintPlayhead === 'function') paintPlayhead();
      });
    }

    const pop = document.getElementById('transportOptions');
    const heading = pop?.querySelector('.session-panel-heading');
    const bpmInput = document.getElementById('bpmInput');
    const masterSlider = document.getElementById('masterVolume');
    if (pop && heading && bpmInput && masterSlider && !document.getElementById('mobileSessionBpm')) {
      const row = document.createElement('div');
      row.className = 'mtm-session-mobile-row';
      row.innerHTML = `
        <div class="mtm-session-field">
          <span>Tempo (BPM)</span>
          <div class="mtm-bpm-stepper">
            <button type="button" data-mbpm="-1" aria-label="Bajar tempo">−</button>
            <input type="number" id="mobileSessionBpm" min="40" max="280" value="${escapeHtml(String(bpmInput.value || 120))}" aria-label="Tempo en BPM">
            <button type="button" data-mbpm="1" aria-label="Subir tempo">+</button>
          </div>
        </div>
        <div class="mtm-session-field">
          <span>Volumen Master</span>
          <div class="mtm-master-inline">
            <input type="range" id="mobileSessionMaster" min="-60" max="6" step="0.1" value="${escapeHtml(String(masterSlider.value || 0))}" aria-label="Volumen Master">
            <output id="mobileSessionMasterDb">${typeof fmtDb === 'function' ? fmtDb(Number(masterSlider.value) || 0) : '0.0 dB'}</output>
          </div>
        </div>
      `;
      heading.after(row);

      const mBpm = row.querySelector('#mobileSessionBpm');
      const mMaster = row.querySelector('#mobileSessionMaster');
      const mMasterOut = row.querySelector('#mobileSessionMasterDb');

      const pushBpm = (val) => {
        const clamped = clamp(Math.round(Number(val) || 120), 40, 280);
        bpmInput.value = String(clamped);
        mBpm.value = String(clamped);
        bpmInput.dispatchEvent(new Event('input', { bubbles: true }));
        bpmInput.dispatchEvent(new Event('change', { bubbles: true }));
      };
      row.querySelectorAll('button[data-mbpm]').forEach((b) => {
        b.addEventListener('click', () => pushBpm((Number(bpmInput.value) || 120) + Number(b.dataset.mbpm)));
      });
      mBpm.addEventListener('change', () => pushBpm(mBpm.value));
      bpmInput.addEventListener('input', () => { if (document.activeElement !== mBpm) mBpm.value = bpmInput.value; });

      mMaster.addEventListener('input', () => {
        masterSlider.value = mMaster.value;
        masterSlider.dispatchEvent(new Event('input', { bubbles: true }));
        if (mMasterOut && typeof fmtDb === 'function') {
          const v = Number(mMaster.value);
          mMasterOut.textContent = v <= -60 ? '−∞' : fmtDb(v);
        }
      });
      mMaster.addEventListener('change', () => masterSlider.dispatchEvent(new Event('change', { bubbles: true })));
      masterSlider.addEventListener('input', () => {
        mMaster.value = masterSlider.value;
        if (mMasterOut && typeof fmtDb === 'function') {
          const v = Number(masterSlider.value);
          mMasterOut.textContent = v <= -60 ? '−∞' : fmtDb(v);
        }
      });
    }
  }

  /* ------------------------------------------------------------------------
     5. Menú Interactivo Flotante de Pista (#mobileTrackMenu)
     ------------------------------------------------------------------------ */
  function ensureMenuDom() {
    let backdrop = document.getElementById('mobileTrackBackdrop');
    let menu = document.getElementById('mobileTrackMenu');
    if (backdrop && menu) return { backdrop, menu };

    backdrop = document.createElement('div');
    backdrop.id = 'mobileTrackBackdrop';
    backdrop.hidden = true;
    backdrop.addEventListener('pointerdown', (e) => {
      if (e.target === backdrop) {
        e.preventDefault();
        closeMobileTrackMenu();
      }
    });

    menu = document.createElement('section');
    menu.id = 'mobileTrackMenu';
    menu.hidden = true;
    menu.setAttribute('role', 'dialog');
    menu.setAttribute('aria-modal', 'true');
    menu.setAttribute('aria-label', 'Opciones interactivas de pista');

    document.body.append(backdrop, menu);
    return { backdrop, menu };
  }

  function stopMeterLoop() {
    if (meterRaf) {
      cancelAnimationFrame(meterRaf);
      meterRaf = 0;
    }
  }

  function startMeterLoop(trackId, fillEl) {
    stopMeterLoop();
    const tick = () => {
      if (!activeMenuState || !fillEl?.isConnected) {
        meterRaf = 0;
        return;
      }
      const h = (typeof lastMeterHeights !== 'undefined' && lastMeterHeights.get(trackId)) || 0;
      fillEl.style.width = `${clamp(h, 0, 100)}%`;
      meterRaf = requestAnimationFrame(tick);
    };
    meterRaf = requestAnimationFrame(tick);
  }

  function updatePanGroove(grooveEl, panVal) {
    if (!grooveEl) return;
    const pct = clamp((panVal + 1) * 50, 0, 100);
    const left = Math.min(50, pct);
    const right = Math.max(50, pct);
    grooveEl.style.setProperty('--pl', `${left.toFixed(1)}%`);
    grooveEl.style.setProperty('--pr', `${right.toFixed(1)}%`);
  }

  function closeMobileTrackMenu() {
    stopMeterLoop();
    activeMenuState = null;
    const backdrop = document.getElementById('mobileTrackBackdrop');
    const menu = document.getElementById('mobileTrackMenu');
    if (!menu || menu.hidden) return;
    backdrop?.classList.remove('is-open');
    menu.classList.remove('is-open');
    setTimeout(() => {
      if (!activeMenuState) {
        if (backdrop) backdrop.hidden = true;
        menu.hidden = true;
      }
    }, 170);
  }

  function openMobilePedalboard(index) {
    if (typeof selectTrack === 'function') selectTrack(index);
    const pb = document.getElementById('desktopPedalboard');
    if (pb && pb.hidden && typeof togglePedalboard === 'function') {
      togglePedalboard();
    } else if (pb) {
      pb.hidden = false;
      window.dispatchEvent(new Event('resize'));
    }
    if (typeof renderPedals === 'function') renderPedals();
  }

  function positionMenuOverTrack(menu, anchorY) {
    requestAnimationFrame(() => {
      if (!menu || menu.hidden) return;
      const mRect = menu.getBoundingClientRect();
      const vh = window.innerHeight || document.documentElement.clientHeight || 700;
      const targetY = Number.isFinite(anchorY) ? anchorY - mRect.height * 0.36 : (vh - mRect.height) * 0.5;
      const clampedTop = Math.round(clamp(targetY, 12, Math.max(12, vh - mRect.height - 12)));
      menu.style.top = `${clampedTop}px`;
    });
  }

  function openMobileTrackMenu(trackIndex, opts = {}) {
    if (typeof project === 'undefined' || !project.tracks?.length) return;
    const index = clamp(Number(trackIndex) || 0, 0, project.tracks.length - 1);
    const track = project.tracks[index];
    if (!track) return;

    if (typeof hideMenu === 'function') hideMenu();
    if (typeof closeTrackInputMenus === 'function') closeTrackInputMenus();
    if (typeof selectTrack === 'function') selectTrack(index);
    else {
      ui.selTrack = index;
      renderTracks();
      renderLanes();
      renderRack();
    }

    let targetClip = opts.clip || null;
    if (!targetClip && ui?.sel?.size) {
      targetClip = track.clips.find((c) => ui.sel.has(c.id)) || null;
    }
    if (targetClip && !ui.sel.has(targetClip.id)) {
      ui.sel = new Set([targetClip.id]);
      renderLanes();
    }

    const { backdrop, menu } = ensureMenuDom();
    activeMenuState = { trackId: track.id, index };

    const cleanTitle = typeof sanitizeTrackTitle === 'function' ? sanitizeTrackTitle(track, index) : (track.name || `Pista ${index + 1}`);
    const curIconId = typeof inferTrackIconId === 'function' ? inferTrackIconId(track) : 'wave';
    const curIconSvg = typeof getTrackIconSvg === 'function' ? getTrackIconSvg(curIconId) : '';
    const hasFx = trackHasFx(track);
    const hasRig = trackHasRig(track);
    const volText = track.volumeDb <= -60 ? '−∞' : fmtDb(track.volumeDb);
    const curPanText = typeof panText === 'function' ? panText(track.pan || 0) : 'C';
    const clipLabel = targetClip
      ? (typeof formatClipDisplayTitle === 'function' ? formatClipDisplayTitle(track, targetClip) : (targetClip.name || 'Toma seleccionada'))
      : '';
    const palette = typeof COLORS !== 'undefined' && Array.isArray(COLORS)
      ? COLORS
      : ['#4f8fd6', '#d65f4f', '#5fb46a', '#d6a94f', '#9a6fd6', '#4fc1c9', '#d66fa8', '#8fb44f'];
    const iconsList = typeof TRACK_ICONS !== 'undefined' && Array.isArray(TRACK_ICONS) ? TRACK_ICONS : [];
    const inputOptsHtml = typeof inputChoices === 'function'
      ? inputChoices(track)
      : '<option value="0">Entrada 1</option><option value="1">Entrada 2</option>';

    menu.style.setProperty('--track-color', track.color || '#4f8fd6');
    menu.innerHTML = `
      <div class="mtm-inner">
        <header class="mtm-header">
          <button type="button" class="mtm-icon-trigger" aria-expanded="false" title="Cambiar icono y color de la pista">
            <span class="mtm-cur-icon">${curIconSvg}</span>
            <svg class="mtm-icon-caret" viewBox="0 0 8 5" aria-hidden="true"><path d="M1 1l3 3 3-3"/></svg>
          </button>
          <div class="mtm-title-wrap">
            <span class="mtm-track-num">#${index + 1}</span>
            <button type="button" class="mtm-name-btn" title="Toca para renombrar la pista">
              <span class="mtm-name-text">${escapeHtml(cleanTitle)}</span>
              <svg class="mtm-edit-glyph" viewBox="0 0 16 16" aria-hidden="true"><path d="M11.4 2.6a1.5 1.5 0 0 1 2.1 2.1L5.6 12.6l-3 .7.7-3z"/></svg>
            </button>
          </div>
          <button type="button" class="mtm-close-btn" aria-label="Cerrar menú de pista">
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>
          </button>
        </header>

        <div class="mtm-appearance-drawer" hidden>
          <div class="mtm-color-row" role="radiogroup" aria-label="Color de pista">
            ${palette.map((c) => `<button type="button" class="mtm-color-swatch${String(track.color).toLowerCase() === c.toLowerCase() ? ' selected' : ''}" data-color="${escapeHtml(c)}" style="background:${escapeHtml(c)};color:${escapeHtml(c)}" aria-label="Color ${escapeHtml(c)}"></button>`).join('')}
          </div>
          ${iconsList.length ? `<div class="mtm-icon-grid" role="listbox" aria-label="Icono de instrumento">${iconsList.map((it) => `<button type="button" class="mtm-icon-choice${it.id === curIconId ? ' selected' : ''}" data-icon="${escapeHtml(it.id)}" title="${escapeHtml(it.label)}" aria-label="${escapeHtml(it.label)}">${it.svg}</button>`).join('')}</div>` : ''}
        </div>

        <div class="mtm-state-grid">
          <button type="button" class="mtm-state-btn is-mute${track.mute ? ' active' : ''}" data-tact="mute" aria-pressed="${Boolean(track.mute)}">
            <strong>M</strong><span>Silenciar</span>
          </button>
          <button type="button" class="mtm-state-btn is-solo${track.solo ? ' active' : ''}" data-tact="solo" aria-pressed="${Boolean(track.solo)}">
            <strong>S</strong><span>Solo</span>
          </button>
          <button type="button" class="mtm-state-btn is-arm${track.arm ? ' active' : ''}" data-tact="arm" aria-pressed="${Boolean(track.arm)}">
            <strong>● R</strong><span>Grabar</span>
          </button>
          <button type="button" class="mtm-state-btn is-mon${track.monitor ? ' active' : ''}" data-tact="monitor" aria-pressed="${Boolean(track.monitor)}">
            <strong>E</strong><span>Entrada</span>
          </button>
        </div>

        <div class="mtm-mix-box">
          <div class="mtm-slider-group">
            <div class="mtm-slider-head">
              <label for="mtmVolRange">Volumen</label>
              <button type="button" class="mtm-readout-pill" id="mtmVolReset" title="Toca para volver a 0.0 dB">${escapeHtml(volText)}</button>
            </div>
            <div class="mtm-fader-wrap">
              <div class="mtm-fader-groove"><div class="mtm-meter-fill"></div></div>
              <input id="mtmVolRange" class="mtm-range" type="range" min="-60" max="6" step="0.1" value="${Number(track.volumeDb) || 0}" aria-label="Volumen de ${escapeHtml(cleanTitle)}">
            </div>
          </div>

          <div class="mtm-slider-group">
            <div class="mtm-slider-head">
              <label for="mtmPanRange">Panorama</label>
              <button type="button" class="mtm-readout-pill" id="mtmPanReset" title="Toca para centrar (C)">${escapeHtml(curPanText)}</button>
            </div>
            <div class="mtm-pan-wrap">
              <span class="mtm-pan-end">L</span>
              <div class="mtm-pan-track-box">
                <div class="mtm-pan-groove"></div>
                <input id="mtmPanRange" class="mtm-range" type="range" min="-1" max="1" step="0.01" value="${Number(track.pan) || 0}" aria-label="Panorama de ${escapeHtml(cleanTitle)}">
              </div>
              <span class="mtm-pan-end">R</span>
            </div>
          </div>
        </div>

        <div class="mtm-tools-grid">
          <button type="button" class="mtm-tool-btn${hasRig ? ' has-active' : ''}" data-open="rig">
            <svg viewBox="0 0 16 16" aria-hidden="true"><rect x="1.5" y="2.5" width="13" height="11" rx="2"/><path d="M1.5 8.2h13"/><circle cx="5" cy="5.4" r="0.9" fill="currentColor"/><circle cx="8" cy="5.4" r="0.9" fill="currentColor"/><circle cx="11" cy="5.4" r="0.9" fill="currentColor"/></svg>
            <span>Efectos y Amps</span>
            ${hasRig ? '<i class="mtm-tool-dot" aria-hidden="true"></i>' : ''}
          </button>
          <button type="button" class="mtm-tool-btn${hasFx ? ' has-active' : ''}" data-open="eq">
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 13V3M8 13V3M12.5 13V3"/><circle cx="3.5" cy="6.2" r="1.6" fill="#1d2530"/><circle cx="8" cy="10" r="1.6" fill="#1d2530"/><circle cx="12.5" cy="5.2" r="1.6" fill="#1d2530"/></svg>
            <span>Canal y EQ</span>
            ${hasFx ? '<i class="mtm-tool-dot" aria-hidden="true"></i>' : ''}
          </button>
          <button type="button" class="mtm-tool-btn" data-open="pedals">
            <svg viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="2" width="10" height="12" rx="2.2"/><circle cx="6.2" cy="5.4" r="1"/><circle cx="9.8" cy="5.4" r="1"/><circle cx="8" cy="11" r="1.4"/></svg>
            <span>Pedalera</span>
          </button>
          <button type="button" class="mtm-tool-btn" data-open="keep">
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 2.5h8l2.5 2.5v8.5a1 1 0 0 1-1 1h-9.5a1 1 0 0 1-1-1v-10a1 1 0 0 1 1-1z"/><path d="M5.5 2.5v4h5v-4M5 14v-4.5h6V14"/></svg>
            <span>Guardar (G)</span>
          </button>
        </div>

        <label class="mtm-input-row">
          <span>Entrada USB / Mono</span>
          <select id="mtmInputSelect" aria-label="Entrada de grabación de ${escapeHtml(cleanTitle)}">${inputOptsHtml}</select>
        </label>

        <div class="mtm-clip-box"${targetClip ? '' : ' hidden'}>
          <div class="mtm-clip-head">
            <span>TOMA</span>
            <span class="mtm-clip-title">${escapeHtml(clipLabel || 'Toma seleccionada')}</span>
          </div>
          <div class="mtm-clip-actions">
            <button type="button" class="mtm-chip-btn" data-cact="split">✂ Dividir</button>
            <button type="button" class="mtm-chip-btn" data-cact="smart-cut">✦ Corte IA</button>
            <button type="button" class="mtm-chip-btn" data-cact="repeat">⎘ Repetir</button>
            <button type="button" class="mtm-chip-btn" data-cact="mute">${targetClip?.muted ? '◉ Activar' : '⊘ Silenciar'}</button>
            <button type="button" class="mtm-chip-btn danger" data-cact="delete">⌫ Borrar</button>
          </div>
        </div>

        <footer class="mtm-footer">
          <button type="button" class="mtm-foot-btn" data-fact="duplicate">⎘ Duplicar</button>
          <button type="button" class="mtm-foot-btn" data-fact="strip">✦ Sin silencios</button>
          <button type="button" class="mtm-foot-btn danger" data-fact="delete">⌫ Borrar</button>
        </footer>
      </div>
    `;

    // Cerrar
    menu.querySelector('.mtm-close-btn').onclick = () => closeMobileTrackMenu();

    // Cajón de icono + color
    const iconTrigger = menu.querySelector('.mtm-icon-trigger');
    const drawer = menu.querySelector('.mtm-appearance-drawer');
    iconTrigger.onclick = () => {
      const nextOpen = drawer.hidden;
      drawer.hidden = !nextOpen;
      iconTrigger.setAttribute('aria-expanded', String(nextOpen));
      positionMenuOverTrack(menu, opts.y);
    };

    menu.querySelectorAll('.mtm-color-swatch').forEach((sw) => {
      sw.onclick = () => {
        track.color = sw.dataset.color;
        menu.style.setProperty('--track-color', track.color);
        menu.querySelectorAll('.mtm-color-swatch').forEach((el) => el.classList.toggle('selected', el === sw));
        if (typeof commit === 'function') commit('color de pista');
        renderTracks();
        renderLanes();
      };
    });

    menu.querySelectorAll('.mtm-icon-choice').forEach((ic) => {
      ic.onclick = () => {
        track.icon = ic.dataset.icon;
        menu.querySelector('.mtm-cur-icon').innerHTML = ic.innerHTML;
        menu.querySelectorAll('.mtm-icon-choice').forEach((el) => el.classList.toggle('selected', el === ic));
        if (typeof commit === 'function') commit('icono de pista');
        renderTracks();
        syncMobileLaneRails();
      };
    });

    // Renombrar en línea
    const wireRename = () => {
      const wrap = menu.querySelector('.mtm-title-wrap');
      const nameBtn = wrap?.querySelector('.mtm-name-btn');
      if (!wrap || !nameBtn) return;
      nameBtn.onclick = () => {
        const input = document.createElement('input');
        input.type = 'text';
        input.className = 'mtm-name-input';
        input.value = track.name || '';
        input.maxLength = 40;
        nameBtn.replaceWith(input);
        input.focus();
        input.select();
        let finished = false;
        const finish = (save) => {
          if (finished) return;
          finished = true;
          if (save && input.value.trim()) {
            track.name = input.value.trim().slice(0, 40);
            if (typeof A !== 'undefined' && A) syncEngine(A);
            commit('renombrar pista');
            refreshAll();
          }
          const updated = typeof sanitizeTrackTitle === 'function' ? sanitizeTrackTitle(track, index) : track.name;
          const restored = document.createElement('button');
          restored.type = 'button';
          restored.className = 'mtm-name-btn';
          restored.title = 'Toca para renombrar la pista';
          restored.innerHTML = `<span class="mtm-name-text">${escapeHtml(updated)}</span><svg class="mtm-edit-glyph" viewBox="0 0 16 16" aria-hidden="true"><path d="M11.4 2.6a1.5 1.5 0 0 1 2.1 2.1L5.6 12.6l-3 .7.7-3z"/></svg>`;
          input.replaceWith(restored);
          wireRename();
        };
        input.addEventListener('keydown', (ev) => {
          ev.stopPropagation();
          if (ev.key === 'Enter') finish(true);
          else if (ev.key === 'Escape') finish(false);
        });
        input.addEventListener('blur', () => finish(true));
      };
    };
    wireRename();

    // Toggles en vivo: M, S, R, E (mantienen abierto el menú)
    menu.querySelectorAll('button[data-tact]').forEach((btn) => {
      btn.onclick = async () => {
        const act = btn.dataset.tact;
        if (act === 'monitor') {
          if (typeof desktopToggleMonitor === 'function') await desktopToggleMonitor(track);
          else track.monitor = !track.monitor;
        } else {
          track[act] = !track[act];
          if (typeof A !== 'undefined' && A) syncEngine(A);
          commit(act === 'arm' ? 'armar' : act === 'mute' ? 'mute' : 'solo');
          renderTracks();
          renderLanes();
          syncTransportUi();
        }
        syncMobileLaneRails();
        menu.querySelectorAll('button[data-tact]').forEach((b) => {
          const k = b.dataset.tact;
          const on = Boolean(track[k]);
          b.classList.toggle('active', on);
          b.setAttribute('aria-pressed', String(on));
        });
      };
    });

    // Volumen en tiempo real + medidor + toque para 0 dB
    const volRange = menu.querySelector('#mtmVolRange');
    const volReset = menu.querySelector('#mtmVolReset');
    const applyVol = (val, shouldCommit) => {
      track.volumeDb = clamp(Number(val) || 0, -60, 6);
      volRange.value = String(track.volumeDb);
      volReset.textContent = track.volumeDb <= -60 ? '−∞' : fmtDb(track.volumeDb);
      if (typeof A !== 'undefined' && A) applyStrip(A, A.strips.get(track.id), track);
      const hdrSlider = document.querySelectorAll('#trackHeadersList .track-vol-slider')[index];
      if (hdrSlider) hdrSlider.value = String(track.volumeDb);
      if (shouldCommit) {
        commit(`volumen de ${track.name}`);
        renderRack();
      }
    };
    volRange.addEventListener('input', () => applyVol(volRange.value, false));
    volRange.addEventListener('change', () => applyVol(volRange.value, true));
    volReset.onclick = () => applyVol(0, true);

    // Panorama en tiempo real + toque para centrar (C)
    const panRange = menu.querySelector('#mtmPanRange');
    const panReset = menu.querySelector('#mtmPanReset');
    const panGroove = menu.querySelector('.mtm-pan-groove');
    updatePanGroove(panGroove, Number(track.pan) || 0);
    const applyPan = (val, shouldCommit) => {
      track.pan = Math.round(clamp(Number(val) || 0, -1, 1) * 100) / 100;
      panRange.value = String(track.pan);
      panReset.textContent = panText(track.pan);
      updatePanGroove(panGroove, track.pan);
      if (typeof A !== 'undefined' && A) applyStrip(A, A.strips.get(track.id), track);
      const hdrPan = document.querySelectorAll('#trackHeadersList .track-pan')[index];
      if (hdrPan) hdrPan.value = String(track.pan);
      if (shouldCommit) {
        commit(`paneo de ${track.name}`);
        renderTracks();
        renderRack();
      }
    };
    panRange.addEventListener('input', () => applyPan(panRange.value, false));
    panRange.addEventListener('change', () => applyPan(panRange.value, true));
    panReset.onclick = () => applyPan(0, true);

    // Selector de entrada mono/USB
    const inputSelect = menu.querySelector('#mtmInputSelect');
    if (inputSelect) {
      const curCh = typeof selectedInputChannel === 'function' ? selectedInputChannel(track) : (Number(track.inputChannel) || 0);
      inputSelect.value = String(curCh);
      inputSelect.onchange = () => {
        const ch = Number(inputSelect.value) || 0;
        if (typeof setTrackInput === 'function') setTrackInput(track, ch);
        else track.inputChannel = ch;
        renderTracks();
      };
    }

    // Accesos de estudio
    menu.querySelectorAll('button[data-open]').forEach((btn) => {
      btn.onclick = () => {
        const target = btn.dataset.open;
        closeMobileTrackMenu();
        if (target === 'rig' && typeof openRig === 'function') openRig();
        else if (target === 'eq' && typeof openGear === 'function') openGear('tab-studio-fx', true);
        else if (target === 'pedals') openMobilePedalboard(index);
        else if (target === 'keep' && typeof saveTrackForArtisan === 'function') saveTrackForArtisan(track);
      };
    });

    // Acciones contextuales de la toma (clip)
    if (targetClip) {
      menu.querySelectorAll('button[data-cact]').forEach((btn) => {
        btn.onclick = () => {
          const cact = btn.dataset.cact;
          if (!ui.sel.has(targetClip.id)) ui.sel = new Set([targetClip.id]);
          if (cact === 'mute') {
            for (const { clip: c } of selectedClips()) c.muted = !targetClip.muted;
            commit('silenciar toma');
            renderLanes();
            reschedule();
            btn.textContent = targetClip.muted ? '◉ Activar' : '⊘ Silenciar';
            const titleSpan = menu.querySelector('.mtm-clip-title');
            if (titleSpan && typeof formatClipDisplayTitle === 'function') {
              titleSpan.textContent = formatClipDisplayTitle(track, targetClip);
            }
            return;
          }
          closeMobileTrackMenu();
          if (cact === 'split') splitAt(T.playing ? currentBeat() : ui.playBeat);
          else if (cact === 'smart-cut' && typeof smartCut === 'function') smartCut();
          else if (cact === 'repeat' && typeof repeatSelection === 'function') repeatSelection();
          else if (cact === 'delete' && typeof deleteSelection === 'function') deleteSelection();
        };
      });
    }

    // Pie: Duplicar, Quitar silencios, Borrar pista (confirmación táctil en 2 toques si tiene clips)
    const delBtn = menu.querySelector('button[data-fact="delete"]');
    let confirmTimer = 0;
    menu.querySelectorAll('button[data-fact]').forEach((btn) => {
      btn.onclick = () => {
        const fact = btn.dataset.fact;
        if (fact === 'duplicate') {
          closeMobileTrackMenu();
          if (typeof duplicateTrack === 'function') duplicateTrack(index);
        } else if (fact === 'strip') {
          closeMobileTrackMenu();
          ui.sel = new Set();
          if (typeof stripSilence === 'function') stripSilence();
        } else if (fact === 'delete') {
          if (project.tracks.length < 2) {
            closeMobileTrackMenu();
            deleteTrack(index);
            return;
          }
          if (track.clips.length > 0 && !delBtn.classList.contains('confirming')) {
            delBtn.classList.add('confirming');
            delBtn.textContent = '¿Borrar?';
            clearTimeout(confirmTimer);
            confirmTimer = setTimeout(() => {
              if (delBtn.isConnected) {
                delBtn.classList.remove('confirming');
                delBtn.textContent = '⌫ Borrar';
              }
            }, 2600);
            return;
          }
          clearTimeout(confirmTimer);
          closeMobileTrackMenu();
          deleteTrack(index);
        }
      };
    });

    backdrop.hidden = false;
    menu.hidden = false;
    positionMenuOverTrack(menu, opts.y);
    requestAnimationFrame(() => {
      backdrop.classList.add('is-open');
      menu.classList.add('is-open');
    });
    startMeterLoop(track.id, menu.querySelector('.mtm-meter-fill'));
  }

  /* ------------------------------------------------------------------------
     6. Gestos móviles sobre pistas:
        - Tap corto en hueco = seleccionar pista y mover cabezal (sin saltar al hacer scroll)
        - Mantener presionado (~360 ms) en cualquier parte del track/clip = abrir #mobileTrackMenu
     ------------------------------------------------------------------------ */
  function createHoldRing(x, y, color) {
    const ring = document.createElement('div');
    ring.className = 'mobile-hold-ring';
    ring.style.left = `${Math.round(x)}px`;
    ring.style.top = `${Math.round(y)}px`;
    ring.style.setProperty('--hold-color', color || '#5bb8ff');
    ring.innerHTML = `<svg viewBox="0 0 56 56" aria-hidden="true"><circle class="ring-bg" cx="28" cy="28" r="22"/><circle class="ring-fg" cx="28" cy="28" r="22"/></svg>`;
    document.body.appendChild(ring);
    return ring;
  }

  function setupMobileTrackGestures() {
    const lanes = document.getElementById('trackLanesList');
    const scrollArea = document.getElementById('timelineScrollArea');
    if (!lanes || lanes.__mobileHoldWired) return;
    lanes.__mobileHoldWired = true;

    // Delegado para clips.js: en móvil/touch el cabezal solo se mueve al soltar un tap limpio (no al hacer scroll ni long-press)
    window.__capzuleMobileLanePointerDown = function (event, lane, fallbackIndex) {
      if (!isMobileUi() && event.pointerType !== 'touch') return false;
      const x0 = event.clientX;
      const y0 = event.clientY;
      const shift = event.shiftKey;
      let canceled = false;

      const cancel = () => {
        canceled = true;
        cleanup();
      };
      const onMove = (ev) => {
        if (Math.hypot(ev.clientX - x0, ev.clientY - y0) > MOVE_TOLERANCE_PX) cancel();
      };
      const onUp = (ev) => {
        cleanup();
        if (canceled || performance.now() < suppressClickUntil) return;
        const idx = clamp(Number(lane.dataset.track ?? fallbackIndex) || 0, 0, project.tracks.length - 1);
        if (typeof selectTrack === 'function') selectTrack(idx);
        else {
          ui.selTrack = idx;
          renderTracks();
          renderRack();
        }
        ui.sel.clear();
        const area = document.getElementById('timelineScrollArea');
        if (area) {
          const rect = area.getBoundingClientRect();
          const beat = (ev.clientX - rect.left + area.scrollLeft) / ui.pxPerBeat;
          seek(snap(Math.max(0, beat), shift));
        }
        renderLanes();
      };
      const cleanup = () => {
        window.removeEventListener('pointermove', onMove, true);
        window.removeEventListener('pointerup', onUp, true);
        window.removeEventListener('pointercancel', cancel, true);
        scrollArea?.removeEventListener('scroll', cancel);
      };

      window.addEventListener('pointermove', onMove, true);
      window.addEventListener('pointerup', onUp, true);
      window.addEventListener('pointercancel', cancel, true);
      scrollArea?.addEventListener('scroll', cancel, { passive: true });
      return true;
    };

    // Detector de pulsación larga (long-press) en cualquier punto del carril o clip en móvil
    lanes.addEventListener('pointerdown', (event) => {
      if (!isMobileUi() && event.pointerType !== 'touch') return;
      if (event.button !== 0 && event.pointerType !== 'touch') return;
      if (event.target.closest('.mobile-lane-badge, .clip-edge')) return;

      const lane = event.target.closest('.track-lane-row');
      if (!lane) return;
      const trackIndex = clamp(Number(lane.dataset.track) || 0, 0, project.tracks.length - 1);
      const track = project.tracks[trackIndex];
      if (!track) return;

      const clipEl = event.target.closest('.audio-clip:not(.recording-live)');
      const heldClip = clipEl ? track.clips.find((c) => c.id === clipEl.dataset.clip) || null : null;

      const x0 = event.clientX;
      const y0 = event.clientY;
      let ringEl = null;
      let ringTimer = 0;
      let holdTimer = 0;

      const cleanup = () => {
        clearTimeout(ringTimer);
        clearTimeout(holdTimer);
        if (ringEl) {
          ringEl.remove();
          ringEl = null;
        }
        window.removeEventListener('pointermove', onMove, true);
        window.removeEventListener('pointerup', cleanup, true);
        window.removeEventListener('pointercancel', cleanup, true);
        scrollArea?.removeEventListener('scroll', cleanup);
      };

      const onMove = (ev) => {
        if (Math.hypot(ev.clientX - x0, ev.clientY - y0) > MOVE_TOLERANCE_PX) {
          cleanup();
          return;
        }
        if (clipEl) {
          // Evita que el micro-temblor del dedo (< 8 px) mueva la toma mientras se mantiene presionado
          ev.stopImmediatePropagation();
        }
      };

      ringTimer = setTimeout(() => {
        ringEl = createHoldRing(x0, y0, track.color);
      }, RING_DELAY_MS);

      holdTimer = setTimeout(() => {
        cleanup();
        suppressClickUntil = performance.now() + 550;
        try { navigator.vibrate?.(14); } catch {}
        if (clipEl) {
          // Termina limpiamente startClipDrag (sin movimiento no comete cambios)
          const EvCtor = typeof PointerEvent === 'function' ? PointerEvent : Event;
          window.dispatchEvent(new EvCtor('pointerup', { bubbles: true, cancelable: true }));
        }
        openMobileTrackMenu(trackIndex, { y: y0, clip: heldClip });
      }, HOLD_MS);

      window.addEventListener('pointermove', onMove, true);
      window.addEventListener('pointerup', cleanup, true);
      window.addEventListener('pointercancel', cleanup, true);
      scrollArea?.addEventListener('scroll', cleanup, { passive: true });
    }, true);

    // En vista móvil, clic derecho o pulsación contextual abre también el menú interactivo móvil
    lanes.addEventListener('contextmenu', (event) => {
      if (!isMobileUi()) return;
      const lane = event.target.closest('.track-lane-row');
      if (!lane) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (performance.now() < suppressClickUntil && activeMenuState) return;
      const trackIndex = clamp(Number(lane.dataset.track) || 0, 0, project.tracks.length - 1);
      const track = project.tracks[trackIndex];
      const clipEl = event.target.closest('.audio-clip:not(.recording-live)');
      const heldClip = clipEl && track ? track.clips.find((c) => c.id === clipEl.dataset.clip) || null : null;
      openMobileTrackMenu(trackIndex, { y: event.clientY, clip: heldClip });
    }, true);
  }

  /* ------------------------------------------------------------------------
     7. Inicialización y enlaces con el ciclo de renderizado de pistas
     ------------------------------------------------------------------------ */
  function hookRenderers() {
    if (typeof renderLanes === 'function' && !renderLanes.__mobileWrapped) {
      const prevRenderLanes = renderLanes;
      renderLanes = function (...args) {
        const res = prevRenderLanes.apply(this, args);
        syncMobileLaneRails();
        return res;
      };
      renderLanes.__mobileWrapped = true;
    }
    if (typeof renderTracks === 'function' && !renderTracks.__mobileWrapped) {
      const prevRenderTracks = renderTracks;
      renderTracks = function (...args) {
        const res = prevRenderTracks.apply(this, args);
        syncMobileLaneRails();
        return res;
      };
      renderTracks.__mobileWrapped = true;
    }
  }

  function initMobileStudioUi() {
    hookRenderers();
    setupMobileArrangerTools();
    setupTouchPinchZoom();
    setupMobileTransportEnhancements();
    setupMobileTrackGestures();
    syncMobileLaneRails();

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && activeMenuState) {
        closeMobileTrackMenu();
      }
    });

    if (typeof mobileMq.addEventListener === 'function') {
      mobileMq.addEventListener('change', (ev) => {
        if (!ev.matches && activeMenuState) closeMobileTrackMenu();
        syncMobileLaneRails();
      });
    }
  }

  window.MobileStudioUI = {
    openTrackMenu: openMobileTrackMenu,
    closeTrackMenu: closeMobileTrackMenu,
    syncRails: syncMobileLaneRails,
    isOpen: () => Boolean(activeMenuState && !document.getElementById('mobileTrackMenu')?.hidden),
    isMobile: isMobileUi
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initMobileStudioUi, { once: true });
  } else {
    setTimeout(initMobileStudioUi, 0);
  }
})();
