/* Studio DAW track headers — Logic Pro structural ergonomics with Capzule dark obsidian palette, Outfit typography & strict safety margins. */
const TRACK_ICONS = [
  {
    id: 'wave',
    label: 'Onda / Audio',
    svg: `<svg class="track-waveform-icon" viewBox="0 0 26 18" width="22" height="15" aria-hidden="true"><circle cx="1.2" cy="9" r="0.9" fill="currentColor" opacity="0.7"/><rect x="3.2" y="7" width="1.5" height="4" rx="0.75" fill="currentColor" opacity="0.85"/><rect x="5.8" y="4.5" width="1.5" height="9" rx="0.75" fill="currentColor"/><rect x="8.4" y="6.5" width="1.5" height="5" rx="0.75" fill="currentColor" opacity="0.9"/><rect x="11" y="2" width="1.6" height="14" rx="0.8" fill="currentColor"/><rect x="13.6" y="4" width="1.6" height="10" rx="0.8" fill="currentColor"/><rect x="16.2" y="6" width="1.5" height="6" rx="0.75" fill="currentColor" opacity="0.9"/><rect x="18.8" y="4.5" width="1.5" height="9" rx="0.75" fill="currentColor"/><rect x="21.4" y="7" width="1.5" height="4" rx="0.75" fill="currentColor" opacity="0.85"/><circle cx="24.8" cy="9" r="0.9" fill="currentColor" opacity="0.7"/></svg>`
  },
  {
    id: 'guitar',
    label: 'Guitarra',
    svg: `<svg class="track-waveform-icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M19.5 3.5L21 5l-2 2-1.5-1.5 2-2zM17.5 5.5l-5.2 5.2c-.8-.3-1.8-.2-2.6.5-.7.7-.8 1.6-.6 2.4-1.2.1-2.4.6-3.3 1.5-1.9 1.9-1.9 4.9 0 6.8 1.9 1.9 4.9 1.9 6.8 0 .9-.9 1.4-2.1 1.5-3.3.8.2 1.7.1 2.4-.6.7-.8.8-1.8.5-2.6l5.2-5.2-1.2-1.2z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="9.2" cy="18.5" r="1.2" fill="currentColor"/></svg>`
  },
  {
    id: 'acoustic',
    label: 'Acústica',
    svg: `<svg class="track-waveform-icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M18.8 3.2l2 2-5.4 5.4c.6 1 .5 2.4-.4 3.3-.6.6-1.4.8-2.2.8.1 1.2-.3 2.5-1.3 3.5-2.1 2.1-5.4 2.1-7.5 0s-2.1-5.4 0-7.5c1-1 2.3-1.4 3.5-1.3 0-.8.2-1.6.8-2.2.9-.9 2.3-1 3.3-.4l5.4-5.4z" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round"/><circle cx="10.2" cy="14.2" r="1.6" fill="none" stroke="currentColor" stroke-width="1.3"/><line x1="6.8" y1="16.4" x2="8.6" y2="18.2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>`
  },
  {
    id: 'bass',
    label: 'Bajo',
    svg: `<svg class="track-waveform-icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M19.8 2.8l1.6 1.6-6.2 6.2c.5.9.4 2.1-.4 2.9-.5.5-1.2.7-1.9.7.1 1.2-.4 2.5-1.3 3.4-1.9 1.9-5 1.9-6.9 0-1.9-1.9-1.9-5 0-6.9.9-.9 2.2-1.4 3.4-1.3 0-.7.2-1.4.7-1.9.8-.8 2-.9 2.9-.4l6.2-6.2z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><line x1="7.5" y1="15.2" x2="9.8" y2="17.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><line x1="9.2" y1="13.5" x2="11.5" y2="15.8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>`
  },
  {
    id: 'doublebass',
    label: 'Contrabajo',
    svg: `<svg class="track-waveform-icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 2.2v4.6M10.5 3.4h3M9.2 6.8h5.6c.9 0 1.5.8 1.2 1.7-.3.9-.8 1.5-1.5 1.9 1.3.7 2.2 2 2.2 3.7 0 2.5-2.1 4.4-4.7 4.4s-4.7-1.9-4.7-4.4c0-1.7.9-3 2.2-3.7-.7-.4-1.2-1-1.5-1.9-.3-.9.3-1.7 1.2-1.7zM12 18.5v3.3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M9.8 13.2c.3.8.3 1.6 0 2.4M14.2 13.2c-.3.8-.3 1.6 0 2.4" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>`
  },
  {
    id: 'mic',
    label: 'Mic / Voz',
    svg: `<svg class="track-waveform-icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><rect x="8.5" y="3" width="7" height="11" rx="3.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M5.5 10.5a6.5 6.5 0 0 0 13 0M12 17v4M8.5 21h7" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><line x1="8.8" y1="8.2" x2="15.2" y2="8.2" stroke="currentColor" stroke-width="1.2" opacity="0.75"/></svg>`
  },
  {
    id: 'keys',
    label: 'Teclado',
    svg: `<svg class="track-waveform-icon" viewBox="0 0 24 24" width="19" height="17" aria-hidden="true"><rect x="2.5" y="4.5" width="19" height="15" rx="2" fill="none" stroke="currentColor" stroke-width="1.55"/><line x1="7.2" y1="4.5" x2="7.2" y2="19.5" stroke="currentColor" stroke-width="1.2"/><line x1="12" y1="4.5" x2="12" y2="19.5" stroke="currentColor" stroke-width="1.2"/><line x1="16.8" y1="4.5" x2="16.8" y2="19.5" stroke="currentColor" stroke-width="1.2"/><rect x="5.6" y="4.5" width="2.8" height="8.5" rx="0.5" fill="currentColor"/><rect x="10.6" y="4.5" width="2.8" height="8.5" rx="0.5" fill="currentColor"/><rect x="15.4" y="4.5" width="2.8" height="8.5" rx="0.5" fill="currentColor"/></svg>`
  },
  {
    id: 'synth',
    label: 'Synth',
    svg: `<svg class="track-waveform-icon" viewBox="0 0 24 24" width="19" height="17" aria-hidden="true"><rect x="2.5" y="4" width="19" height="16" rx="2.2" fill="none" stroke="currentColor" stroke-width="1.55"/><circle cx="6.8" cy="8.2" r="1.4" fill="currentColor"/><circle cx="11.2" cy="8.2" r="1.4" fill="currentColor"/><path d="M14.8 9.2l1.4-2.2 1.5 2.2 1.4-2.2" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/><line x1="2.5" y1="12.5" x2="21.5" y2="12.5" stroke="currentColor" stroke-width="1.2"/><line x1="7.2" y1="12.5" x2="7.2" y2="20" stroke="currentColor" stroke-width="1.2"/><line x1="12" y1="12.5" x2="12" y2="20" stroke="currentColor" stroke-width="1.2"/><line x1="16.8" y1="12.5" x2="16.8" y2="20" stroke="currentColor" stroke-width="1.2"/></svg>`
  },
  {
    id: 'drums',
    label: 'Batería',
    svg: `<svg class="track-waveform-icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="14.8" r="5.2" fill="none" stroke="currentColor" stroke-width="1.6"/><ellipse cx="6.2" cy="10.2" rx="3.2" ry="1.3" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M3 10.2v3.6c0 .7 1.4 1.3 3.2 1.3M15.2 6.8h6M18.2 6.8v9.5" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round"/><line x1="5.2" y1="4.2" x2="11.5" y2="8.4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><line x1="14.5" y1="4.2" x2="8.8" y2="8.4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>`
  },
  {
    id: 'strings',
    label: 'Cuerdas',
    svg: `<svg class="track-waveform-icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M16.5 3.5c-1.8 1.8-2.2 3.8-1.4 5.2-.9-.2-2 .1-2.8.9-1.2 1.2-1.2 3.1 0 4.2l-1.5 1.5c-1.1-1.2-3-1.2-4.2 0-1.6 1.6-1.6 4.1 0 5.7s4.1 1.6 5.7 0c1.2-1.2 1.2-3.1 0-4.2l1.5-1.5c1.1 1.2 3 1.2 4.2 0 .8-.8 1.1-1.9.9-2.8 1.4.8 3.4.4 5.2-1.4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><line x1="4" y1="4" x2="20" y2="20" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"/></svg>`
  }
];

function inferTrackIconId(track) {
  if (track.icon && TRACK_ICONS.some(i => i.id === track.icon)) return track.icon;
  const n = String(track.name || '').toLowerCase();
  if (n.includes('contrabajo') || n.includes('upright')) return 'doublebass';
  if (n.includes('bajo') || n.includes('bass')) return 'bass';
  if (n.includes('acúst') || n.includes('acust')) return 'acoustic';
  if (n.includes('guitar') || n.includes('gtr')) return 'guitar';
  if (n.includes('voz') || n.includes('vocal') || n.includes('mic') || n.includes('coro')) return 'mic';
  if (n.includes('synth') || n.includes('sinte') || n.includes('pad')) return 'synth';
  if (n.includes('tecla') || n.includes('piano') || n.includes('key') || n.includes('organ')) return 'keys';
  if (n.includes('bater') || n.includes('drum') || n.includes('bombo') || n.includes('caja') || n.includes('oh')) return 'drums';
  if (n.includes('cuerda') || n.includes('viol') || n.includes('cell') || n.includes('string')) return 'strings';
  return 'wave';
}

function getTrackIconSvg(iconId) {
  return (TRACK_ICONS.find(i => i.id === iconId) || TRACK_ICONS[0]).svg;
}

function sanitizeTrackTitle(track, index) {
  let raw = String(track.name || `Pista ${index + 1}`).trim();
  const hadRepeatedCopy = /(\s*\(copia(?:\s*\d+)?\)){2,}/i.test(raw) || /Half-time pesado\s*\(copia\)/i.test(raw);
  if (hadRepeatedCopy) {
    const base = raw
      .replace(/(\s*\(copia(?:\s*\d+)?\))+$/i, '')
      .replace(/\s*·\s*Half-time pesado$/i, '')
      .replace(/\s+\d+$/, '')
      .trim() || 'Pista';
    raw = index === 0 ? base : `${base} ${index + 1}`;
    track.name = raw;
  } else if (/·\s*Half-time pesado$/i.test(raw)) {
    raw = raw.replace(/\s*·\s*Half-time pesado$/i, '').trim() || `Pista ${index + 1}`;
    track.name = raw;
  }
  return raw;
}

function desktopTrackHeader(track, index) {
  const cleanTitle = sanitizeTrackTitle(track, index);
  const name = escapeHtml(cleanTitle);
  const iconId = inferTrackIconId(track);
  const iconObj = TRACK_ICONS.find(i => i.id === iconId) || TRACK_ICONS[0];
  const action = (act, label, title, active) =>
    `<button type="button" class="btn-track-action ${act === 'monitor' ? 'mon' : act === 'delete' ? 'del' : act}${active ? ' active' : ''}" data-act="${act}" title="${title}" aria-label="${title} · ${name}" ${act === 'fx' || act === 'delete' || act === 'keep' ? '' : `aria-pressed="${!!active}"`}>${label}</button>`;
  const hasFx = (track.fx.eqOn && (track.fx.eq.some(Boolean) || track.fx.hpf)) || track.fx.driveOn || track.fx.compOn || track.fx.chorusOn || track.fx.delaySend > 0 || track.fx.reverbSend > 0;
  const panAngle = (track.pan || 0) * 135;
  const curInputLabel = `Entrada ${(Number(track.inputChannel) || 0) + 1}`;
  return `<span class="track-color-indicator" style="background:${escapeHtml(track.color)}"></span><div class="track-num-col"><span class="track-index">${index + 1}</span></div><button type="button" class="track-icon-badge" data-icon="${iconObj.id}" title="Cambiar icono (${iconObj.label}) · ${name}" aria-label="Cambiar icono de ${name}">${iconObj.svg}</button><div class="track-body"><div class="track-main-stack">
<div class="track-top"><span class="track-name-badge" title="${name} · Doble clic para renombrar">${name}</span></div>
<div class="track-controls"><div class="track-btn-cluster"><div class="track-ms-group">${action('mute', 'M', 'Silenciar', track.mute)}${action('solo', 'S', 'Solo', track.solo)}</div><div class="track-rec-group">${action('arm', 'R', 'Armar para grabar', track.arm)}${action('monitor', 'E', 'Escuchar entrada', track.monitor)}${action('keep', 'G', 'Guardar solo esta pista en ArtisanMusic', false)}</div></div><div class="track-fader-unit" title="Volumen · doble clic para 0 dB"><div class="track-fader-track"><div class="track-meter-bg"></div><div class="track-meter-fill"></div></div><input class="track-vol-slider" type="range" min="-60" max="6" step="0.1" value="${track.volumeDb}" aria-label="Volumen de ${name}"><span class="track-db">${track.volumeDb <= -60 ? '−∞' : fmtDb(track.volumeDb)}</span></div></div>
<div class="track-sub-row track-top-tools${hasFx ? ' has-fx' : ''}"><div class="track-input-row" title="Entrada mono"><button type="button" class="track-input-btn" aria-label="Entrada mono de ${name}"><span class="track-input-label">${curInputLabel}</span></button><select tabindex="-1" aria-hidden="true">${inputChoices(track)}</select></div>${action('fx', 'FX', 'Canal y efectos', hasFx)}</div>
</div><div class="track-pan-rotary" title="Panorama · arrastra o gira rueda, doble clic para centrar"><div class="pan-knob-dial" style="--pan-angle:${panAngle}deg"><svg class="pan-knob-svg" viewBox="0 0 30 30" aria-hidden="true"><path d="M 6.2 23.8 A 12.2 12.2 0 1 1 23.8 23.8" fill="none" stroke="#14181f" stroke-width="2.8" stroke-linecap="round"/></svg><div class="pan-knob-body"><div class="pan-knob-notch"></div></div></div><input class="track-pan" type="range" min="-1" max="1" step="0.01" value="${track.pan}" aria-label="Panorama de ${name}" title="Panorama · doble clic para centrar"><div class="pan-scale-labels"><span class="pan-l">L</span><output class="pan-readout">${panText(track.pan)}</output><span class="pan-r">R</span></div></div></div>`;
}

function closeTrackInputMenus() {
  document.querySelectorAll('.track-input-menu, .track-icon-menu').forEach(el => el.remove());
  document.querySelectorAll('.track-input-row.open, .track-icon-badge.open, .ruler-mode.open').forEach(el => el.classList.remove('open'));
}

function initTrackIconMenu(header, track) {
  const badge = header.querySelector('.track-icon-badge');
  if (!badge || !track) return;
  const openMenu = (event) => {
    event.preventDefault();
    event.stopPropagation();
    const wasOpen = badge.classList.contains('open');
    closeTrackInputMenus();
    if (wasOpen) return;
    badge.classList.add('open');
    const rect = badge.getBoundingClientRect();
    const menu = document.createElement('div');
    menu.className = 'track-icon-menu';
    menu.setAttribute('role', 'listbox');
    menu.style.setProperty('--track-color', track.color || '#4f8fd6');
    const curId = inferTrackIconId(track);
    menu.innerHTML = `<div class="track-icon-menu-header">ICONO DE PISTA</div><div class="track-icon-menu-grid"></div>`;
    const grid = menu.querySelector('.track-icon-menu-grid');
    TRACK_ICONS.forEach((item) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      const isSelected = item.id === curId;
      btn.className = `track-icon-option${isSelected ? ' selected' : ''}`;
      btn.setAttribute('role', 'option');
      btn.setAttribute('aria-selected', String(isSelected));
      btn.innerHTML = `<span class="track-icon-option-glyph">${item.svg}</span><span class="track-icon-option-label">${escapeHtml(item.label)}</span>`;
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        track.icon = item.id;
        badge.dataset.icon = item.id;
        badge.innerHTML = item.svg;
        badge.title = `Cambiar icono (${item.label}) · ${track.name}`;
        if (typeof commit === 'function') commit('icono de pista');
        closeTrackInputMenus();
      });
      grid.appendChild(btn);
    });
    document.body.appendChild(menu);
    const mRect = menu.getBoundingClientRect();
    const topPos = Math.min(Math.round(rect.bottom + 5), Math.max(8, window.innerHeight - mRect.height - 10));
    menu.style.left = `${Math.round(rect.left)}px`;
    menu.style.top = `${topPos}px`;
    const onOutside = (e) => {
      if (!menu.contains(e.target) && !badge.contains(e.target)) {
        closeTrackInputMenus();
        window.removeEventListener('pointerdown', onOutside, true);
        window.removeEventListener('keydown', onKey, true);
      }
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        closeTrackInputMenus();
        window.removeEventListener('pointerdown', onOutside, true);
        window.removeEventListener('keydown', onKey, true);
      }
    };
    window.addEventListener('pointerdown', onOutside, true);
    window.addEventListener('keydown', onKey, true);
  };
  badge.addEventListener('pointerdown', openMenu);
  badge.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); });
}

function initTrackInputMenu(header) {
  const row = header.querySelector('.track-input-row');
  const btn = row?.querySelector('.track-input-btn');
  const labelSpan = row?.querySelector('.track-input-label');
  const select = row?.querySelector('select');
  if (!row || !btn || !select) return;
  const syncLabel = () => {
    const selOpt = select.options[select.selectedIndex] || select.options[0];
    if (selOpt && labelSpan) labelSpan.textContent = selOpt.textContent;
  };
  syncLabel();
  select.addEventListener('change', syncLabel);
  const openMenu = (event) => {
    event.preventDefault();
    event.stopPropagation();
    const wasOpen = row.classList.contains('open');
    closeTrackInputMenus();
    if (wasOpen) return;
    row.classList.add('open');
    const rect = btn.getBoundingClientRect();
    const menu = document.createElement('div');
    menu.className = 'track-input-menu';
    menu.setAttribute('role', 'listbox');
    menu.style.left = `${Math.round(rect.left)}px`;
    menu.style.top = `${Math.round(rect.bottom + 4)}px`;
    menu.style.width = `${Math.round(rect.width + 25)}px`;
    [...select.options].forEach((opt) => {
      const item = document.createElement('button');
      item.type = 'button';
      const isSelected = String(opt.value) === String(select.value);
      item.className = `track-input-option${isSelected ? ' selected' : ''}`;
      item.setAttribute('role', 'option');
      item.setAttribute('aria-selected', String(isSelected));
      item.innerHTML = `<svg class="track-input-check" viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="M2.2 6.3L4.8 8.9L9.8 3.3" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg><span>${escapeHtml(opt.textContent)}</span>`;
      item.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (String(select.value) !== String(opt.value)) {
          select.value = opt.value;
          syncLabel();
          if (typeof select.onchange === 'function') select.onchange({ target: select });
          else select.dispatchEvent(new Event('change', { bubbles: true }));
        }
        closeTrackInputMenus();
      });
      menu.appendChild(item);
    });
    document.body.appendChild(menu);
    const onOutside = (e) => {
      if (!menu.contains(e.target) && !row.contains(e.target)) {
        closeTrackInputMenus();
        window.removeEventListener('pointerdown', onOutside, true);
        window.removeEventListener('keydown', onKey, true);
      }
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        closeTrackInputMenus();
        window.removeEventListener('pointerdown', onOutside, true);
        window.removeEventListener('keydown', onKey, true);
      }
    };
    window.addEventListener('pointerdown', onOutside, true);
    window.addEventListener('keydown', onKey, true);
  };
  btn.addEventListener('pointerdown', openMenu);
  btn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); });
}

function initTrackPanKnob(header, track) {
  initTrackIconMenu(header, track);
  initTrackInputMenu(header);
  const rotary = header.querySelector('.track-pan-rotary');
  const panInput = header.querySelector('.track-pan');
  const dial = header.querySelector('.pan-knob-dial');
  if (!rotary || !panInput) return;
  const updateRotation = () => {
    const val = parseFloat(panInput.value) || 0;
    if (dial) dial.style.setProperty('--pan-angle', `${val * 135}deg`);
  };
  panInput.addEventListener('input', updateRotation);
  rotary.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || event.target.tagName === 'INPUT') return;
    event.stopPropagation();
    event.preventDefault();
    rotary.setPointerCapture(event.pointerId);
    const startY = event.clientY;
    const startX = event.clientX;
    const startVal = parseFloat(panInput.value) || 0;
    const onPointerMove = (e) => {
      const dy = startY - e.clientY;
      const dx = e.clientX - startX;
      const delta = (dy + dx * 0.5) / 80;
      const next = Math.max(-1, Math.min(1, Math.round((startVal + delta) * 100) / 100));
      if (next !== parseFloat(panInput.value)) {
        panInput.value = String(next);
        panInput.dispatchEvent(new Event('input', { bubbles: true }));
      }
    };
    const onPointerUp = (e) => {
      rotary.removeEventListener('pointermove', onPointerMove);
      rotary.removeEventListener('pointerup', onPointerUp);
      rotary.removeEventListener('pointercancel', onPointerUp);
      try { rotary.releasePointerCapture(e.pointerId); } catch (_) {}
      panInput.dispatchEvent(new Event('change', { bubbles: true }));
    };
    rotary.addEventListener('pointermove', onPointerMove);
    rotary.addEventListener('pointerup', onPointerUp);
    rotary.addEventListener('pointercancel', onPointerUp);
  });
  rotary.addEventListener('wheel', (event) => {
    event.stopPropagation();
    event.preventDefault();
    const cur = parseFloat(panInput.value) || 0;
    const delta = event.deltaY < 0 ? 0.05 : -0.05;
    const next = Math.max(-1, Math.min(1, Math.round((cur + delta) * 100) / 100));
    if (next !== cur) {
      panInput.value = String(next);
      panInput.dispatchEvent(new Event('input', { bubbles: true }));
      panInput.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }, { passive: false });
}

// Audio seco de una pista: tomas, ganancia de cada toma y los huecos entre ellas.
// Empieza en la primera toma. No usa el fader, el mute ni los efectos.
function bounceDryTrack(clips, getBuffer, secondsPerBeat) {
  if (!Number.isFinite(secondsPerBeat) || secondsPerBeat <= 0) throw Error('El tempo de la sesión no sirve para guardar la pista');
  const list = [];
  let origin = Infinity;
  let sharedRate = 0;
  let sameRate = true;
  for (const clip of clips) {
    const buffer = getBuffer(clip.bufferId);
    if (!buffer || !Number.isFinite(buffer.sampleRate)) continue;
    const offset = Math.max(0, Number(clip.offset) || 0);
    const play = Math.min(Math.max(0, Number(clip.dur) || 0), Math.max(0, buffer.duration - offset));
    if (play <= 0 || !Number.isFinite(clip.start)) continue;
    if (!sharedRate) sharedRate = buffer.sampleRate;
    else if (buffer.sampleRate !== sharedRate) sameRate = false;
    origin = Math.min(origin, clip.start);
    const gainDb = Number(clip.gainDb) || 0;
    list.push({ buffer, offset, play, start: clip.start, gain: gainDb <= -60 ? 0 : 10 ** (gainDb / 20) });
  }
  if (!list.length) return null;
  const rate = sameRate ? sharedRate : 48000;
  if (!Number.isFinite(rate) || rate < 8000 || rate > 192000) throw Error('La pista tiene un audio que no se puede guardar');
  let endSec = 0;
  for (const item of list) {
    item.startSec = Math.max(0, (item.start - origin) * secondsPerBeat);
    endSec = Math.max(endSec, item.startSec + item.play);
  }
  if (!(endSec > 0)) return null;
  if (endSec > 20 * 60 + 0.05) throw Error('La pista pasa de 20 minutos');
  const samples = Math.ceil(endSec * rate);
  let audio;
  try {
    audio = new AudioBuffer({ length: samples, numberOfChannels: 2, sampleRate: rate });
  } catch {
    throw Error('La pista es demasiado grande para guardarla ahora');
  }
  const left = audio.getChannelData(0);
  const right = audio.getChannelData(1);
  for (const item of list) {
    const srcL = item.buffer.getChannelData(0);
    const srcR = item.buffer.numberOfChannels > 1 ? item.buffer.getChannelData(1) : srcL;
    const destStart = Math.round(item.startSec * rate);
    if (item.buffer.sampleRate === rate) mixSameRate(left, right, srcL, srcR, destStart, Math.round(item.offset * rate), Math.round(item.play * rate), item.gain);
    else mixResample(left, right, srcL, srcR, destStart, item.offset, item.play, item.buffer.sampleRate, rate, item.gain);
  }
  return audio;
}

function mixSameRate(left, right, srcL, srcR, destStart, srcStart, count, gain) {
  let d0 = destStart;
  let s0 = srcStart;
  let n = count;
  if (d0 < 0) { s0 -= d0; n += d0; d0 = 0; }
  if (s0 < 0) { d0 -= s0; n += s0; s0 = 0; }
  n = Math.min(n, left.length - d0, srcL.length - s0);
  if (n <= 0) return;
  for (let i = 0; i < n; i += 1) {
    left[d0 + i] += srcL[s0 + i] * gain;
    right[d0 + i] += srcR[s0 + i] * gain;
  }
}

function mixResample(left, right, srcL, srcR, destStart, offsetSec, playSec, srcRate, dstRate, gain) {
  const count = Math.round(playSec * dstRate);
  const step = srcRate / dstRate;
  let srcPos = offsetSec * srcRate;
  const last = srcL.length - 1;
  if (last < 0) return;
  for (let i = 0; i < count; i += 1) {
    const d = destStart + i;
    if (d >= left.length) break;
    if (d >= 0 && srcPos >= 0 && srcPos <= last) {
      const i0 = Math.floor(srcPos);
      const frac = srcPos - i0;
      const i1 = Math.min(i0 + 1, last);
      left[d] += (srcL[i0] * (1 - frac) + srcL[i1] * frac) * gain;
      right[d] += (srcR[i0] * (1 - frac) + srcR[i1] * frac) * gain;
    }
    srcPos += step;
  }
}

async function saveTrackForArtisan(track) {
  if (saveTrackForArtisan.busy) {
    status('Sigo guardando la pista anterior…');
    return;
  }
  if (T.recording) {
    status('Detén la grabación antes de guardar la pista', true);
    return;
  }
  const name = String(track?.name || 'Pista').trim().slice(0, 60) || 'Pista';
  const clips = (track?.clips || []).filter((clip) => clip.kind === 'audio' && !clip.muted && buffers.get(clip.bufferId));
  if (!clips.length) {
    status(`«${name}» no tiene audio para guardar`);
    return;
  }
  if (!window.capzuleArtisan?.keep || typeof encodeWav24 !== 'function') {
    status('ArtisanMusic no está conectado', true);
    return;
  }
  saveTrackForArtisan.busy = true;
  status(`Guardando «${name}»…`, true);
  try {
    await new Promise((resolve) => setTimeout(resolve, 30));
    const audio = bounceDryTrack(clips, (id) => buffers.get(id), spb());
    if (!audio) {
      status(`«${name}» no tiene audio para guardar`);
      return;
    }
    const blob = encodeWav24(audio);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const saved = await window.capzuleArtisan.keep({ audio: bytes });
    const item = {
      id: saved.id,
      title: name,
      tags: 'Pista guardada',
      lyrics: '',
      bpm: project.bpm || 0,
      instrumental: true,
      duration: audio.duration,
      keyscale: '',
      date: new Date().toISOString()
    };
    if (typeof CapzuleIA !== 'undefined' && CapzuleIA.remember) CapzuleIA.remember(item, blob);
    status(`«${name}» quedó en ArtisanMusic · ${Math.round(audio.duration)} s · 24 bits`);
  } catch (error) {
    status(error?.message || 'No se pudo guardar la pista', true);
  } finally {
    saveTrackForArtisan.busy = false;
  }
}
