'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const rootDir = path.join(__dirname, '..');

test('UI Móvil Responsive: bundle ui/, lista blanca de protocolo y ocultación de columna de nombres en ≤ 640px', () => {
  const indexHtml = fs.readFileSync(path.join(rootDir, 'ui', 'index.html'), 'utf8');
  const mobileCss = fs.readFileSync(path.join(rootDir, 'ui', 'mobile.css'), 'utf8');
  const mobileJs = fs.readFileSync(path.join(rootDir, 'ui', 'mobile-ui.js'), 'utf8');
  const clipsJs = fs.readFileSync(path.join(rootDir, 'ui', 'clips.js'), 'utf8');
  const mainCjs = fs.readFileSync(path.join(rootDir, 'src', 'controllers', 'main.cjs'), 'utf8');

  // 1. Carga ordenada en index.html
  const clipsCssPos = indexHtml.indexOf('href="clips.css"');
  const mobileCssPos = indexHtml.indexOf('href="mobile.css"');
  assert.ok(clipsCssPos > 0 && mobileCssPos > clipsCssPos, 'mobile.css debe cargarse después de clips.css');

  const clipsJsPos = indexHtml.indexOf('src="clips.js"');
  const mobileJsPos = indexHtml.indexOf('src="mobile-ui.js"');
  assert.ok(clipsJsPos > 0 && mobileJsPos > clipsJsPos, 'mobile-ui.js debe cargarse después de clips.js');

  // 2. Archivos permitidos en el protocolo capzule://studio/
  assert.ok(mainCjs.includes("'mobile-ui.js'") && mainCjs.includes("'mobile.css'"), 'main.cjs permite mobile-ui.js y mobile.css');

  // 3. Reglas clave de diseño móvil: sin columna de nombres de pistas y línea de tiempo al 100%
  assert.ok(mobileCss.includes('@media (max-width: 640px)'), 'mobile.css define el breakpoint móvil de 640px');
  assert.ok(
    mobileCss.includes('body.theme-desktop .header-corner.desktop-sidebar-heading') &&
      mobileCss.includes('body.theme-desktop .track-headers-column') &&
      mobileCss.includes('display: none !important'),
    'Oculta .header-corner.desktop-sidebar-heading y .track-headers-column en móvil con especificidad suficiente'
  );
  assert.ok(
    mobileCss.includes('grid-template-columns: minmax(0, 1fr) !important'),
    'Expande .arrange-frame al 100% del ancho disponible en móvil'
  );
  assert.ok(
    mobileCss.includes('#mobileTrackMenu') &&
      mobileCss.includes('.mobile-hold-ring') &&
      mobileCss.includes('.mobile-lane-badge'),
    'Incluye estilos para el menú interactivo flotante, halo de pulsación larga e insignia mínima'
  );

  // 4. Seguridad de caché de medidores de app.js: nunca reutilizar .track-meter-fill fuera de #trackHeadersList
  assert.ok(!mobileCss.includes('.track-meter-fill') && !mobileJs.includes('track-meter-fill'), 'Usa .mtm-meter-fill sin contaminar cachedMeterFills');

  // 5. Delegación táctil en clips.js
  assert.ok(clipsJs.includes('__capzuleMobileLanePointerDown'), 'clips.js delega pointerdown táctil/móvil para evitar saltos al desplazar');
});

/* Mini DOM ligero para validar la lógica interactiva de mobile-ui.js en Node puro */
function createMiniDom() {
  class MiniClassList {
    constructor(owner) {
      this._owner = owner;
      this._set = new Set();
    }
    _syncFromString(str) {
      this._set = new Set(String(str || '').split(/\s+/).filter(Boolean));
    }
    _toString() {
      return [...this._set].join(' ');
    }
    add(...names) {
      names.forEach((n) => n && this._set.add(n));
    }
    remove(...names) {
      names.forEach((n) => this._set.delete(n));
    }
    contains(n) {
      return this._set.has(n);
    }
    toggle(n, force) {
      const on = force === undefined ? !this._set.has(n) : Boolean(force);
      if (on) this._set.add(n);
      else this._set.delete(n);
      return on;
    }
  }

  class MiniElement {
    constructor(tag, doc) {
      this.tagName = String(tag || 'div').toUpperCase();
      this.ownerDocument = doc;
      this.id = '';
      this.dataset = {};
      this.attributes = new Map();
      this.children = [];
      this.parentElement = null;
      this.hidden = false;
      this.value = '';
      this.maxLength = 524288;
      this.title = '';
      this.type = '';
      this.scrollLeft = 0;
      this._text = '';
      this._innerHTML = '';
      this._listeners = new Map();
      this._classList = new MiniClassList(this);
      this.style = {
        _props: new Map(),
        setProperty(k, v) { this._props.set(k, String(v)); },
        getPropertyValue(k) { return this._props.get(k) || ''; }
      };
    }
    get className() { return this._classList._toString(); }
    set className(v) { this._classList._syncFromString(v); }
    get classList() { return this._classList; }
    get isConnected() {
      let cur = this;
      while (cur) {
        if (cur === this.ownerDocument.body) return true;
        cur = cur.parentElement;
      }
      return false;
    }
    get textContent() {
      if (this.children.length) return this.children.map((c) => c.textContent).join('');
      return this._text;
    }
    set textContent(v) {
      this.children = [];
      this._text = String(v ?? '');
      this._innerHTML = this._text;
    }
    get innerHTML() { return this._innerHTML; }
    set innerHTML(html) {
      this._innerHTML = String(html ?? '');
      this._text = '';
      this.children = parseHtmlFragment(this._innerHTML, this.ownerDocument, this);
    }
    setAttribute(k, v) {
      const val = String(v);
      this.attributes.set(k, val);
      if (k === 'id') this.id = val;
      else if (k === 'class') this.className = val;
      else if (k === 'hidden') this.hidden = true;
      else if (k.startsWith('data-')) {
        const camel = k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
        this.dataset[camel] = val;
      }
    }
    getAttribute(k) { return this.attributes.get(k) ?? null; }
    appendChild(child) {
      if (child.parentElement) child.parentElement.removeChild(child);
      child.parentElement = this;
      this.children.push(child);
      return child;
    }
    append(...nodes) { nodes.forEach((n) => this.appendChild(n)); }
    prepend(...nodes) {
      for (let i = nodes.length - 1; i >= 0; i--) {
        const child = nodes[i];
        if (child.parentElement) child.parentElement.removeChild(child);
        child.parentElement = this;
        this.children.unshift(child);
      }
    }
    after(node) {
      if (!this.parentElement) return;
      const idx = this.parentElement.children.indexOf(this);
      if (node.parentElement) node.parentElement.removeChild(node);
      node.parentElement = this.parentElement;
      this.parentElement.children.splice(idx + 1, 0, node);
    }
    replaceWith(node) {
      if (!this.parentElement) return;
      const idx = this.parentElement.children.indexOf(this);
      if (idx >= 0) {
        if (node.parentElement) node.parentElement.removeChild(node);
        node.parentElement = this.parentElement;
        this.parentElement.children.splice(idx, 1, node);
        this.parentElement = null;
      }
    }
    removeChild(child) {
      const idx = this.children.indexOf(child);
      if (idx >= 0) {
        this.children.splice(idx, 1);
        child.parentElement = null;
      }
      return child;
    }
    remove() {
      if (this.parentElement) this.parentElement.removeChild(this);
    }
    getBoundingClientRect() {
      return this._rect || { left: 0, top: 80, right: 360, bottom: 184, width: 360, height: 104 };
    }
    focus() { this.ownerDocument.activeElement = this; }
    select() {}
    matches(sel) { return matchesAnySelector(this, sel); }
    closest(sel) {
      let cur = this;
      while (cur) {
        if (cur.matches && cur.matches(sel)) return cur;
        cur = cur.parentElement;
      }
      return null;
    }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
    querySelectorAll(sel) {
      const trimmed = sel.trim();
      if (trimmed.startsWith(':scope > ')) {
        const directSel = trimmed.slice(9).trim();
        return this.children.filter((c) => c.matches(directSel));
      }
      const out = [];
      const walk = (node) => {
        for (const ch of node.children) {
          if (ch.matches(trimmed)) out.push(ch);
          walk(ch);
        }
      };
      walk(this);
      return out;
    }
    addEventListener(type, fn, opts) {
      const capture = typeof opts === 'boolean' ? opts : Boolean(opts?.capture);
      if (!this._listeners.has(type)) this._listeners.set(type, []);
      this._listeners.get(type).push({ fn, capture });
    }
    removeEventListener(type, fn, opts) {
      const capture = typeof opts === 'boolean' ? opts : Boolean(opts?.capture);
      const arr = this._listeners.get(type);
      if (!arr) return;
      this._listeners.set(type, arr.filter((it) => !(it.fn === fn && it.capture === capture)));
    }
    click() {
      const ev = createDomEvent('click', { bubbles: true, cancelable: true });
      this.dispatchEvent(ev);
    }
    dispatchEvent(ev) {
      ev.target = ev.target || this;
      const chain = [];
      let cur = this;
      while (cur) {
        chain.push(cur);
        cur = cur.parentElement;
      }
      const win = this.ownerDocument.defaultView;
      const fullChain = [...chain, this.ownerDocument, win].filter(Boolean);

      // Fase captura
      for (let i = fullChain.length - 1; i >= 1; i--) {
        if (ev._stopped) break;
        invokeListeners(fullChain[i], ev, true);
      }
      // Objetivo
      if (!ev._stopped) {
        invokeListeners(this, ev, true);
        if (!ev._stoppedImmediate) invokeListeners(this, ev, false);
        if (!ev._stopped && typeof this[`on${ev.type}`] === 'function') {
          this[`on${ev.type}`](ev);
        }
      }
      // Fase burbuja
      if (ev.bubbles) {
        for (let i = 1; i < fullChain.length; i++) {
          if (ev._stopped) break;
          invokeListeners(fullChain[i], ev, false);
        }
      }
      return !ev.defaultPrevented;
    }
  }

  function invokeListeners(node, ev, capture) {
    const list = node._listeners?.get(ev.type);
    if (!list) return;
    ev.currentTarget = node;
    for (const item of [...list]) {
      if (item.capture !== capture) continue;
      item.fn.call(node, ev);
      if (ev._stoppedImmediate) break;
    }
  }

  function matchesSingleCompound(el, compound) {
    let rest = compound.trim();
    if (!rest) return false;
    // Manejar :not(...)
    let notSel = null;
    rest = rest.replace(/:not\(([^)]+)\)/g, (_, inner) => {
      notSel = inner;
      return '';
    });
    if (notSel && matchesSingleCompound(el, notSel)) return false;

    // Atributos [attr] o [attr="val"]
    const attrRe = /\[([a-zA-Z0-9_-]+)(?:="([^"]*)")?\]/g;
    let m;
    while ((m = attrRe.exec(rest))) {
      const attr = m[1];
      const expected = m[2];
      const hasAttr = attr === 'hidden' ? el.hidden : (el.attributes.has(attr) || (attr.startsWith('data-') && el.dataset[attr.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] !== undefined));
      if (!hasAttr) return false;
      if (expected !== undefined) {
        const actual = attr.startsWith('data-')
          ? el.dataset[attr.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())]
          : el.getAttribute(attr);
        if (String(actual) !== expected) return false;
      }
    }
    rest = rest.replace(attrRe, '');

    // IDs y clases
    const idMatch = rest.match(/#([a-zA-Z0-9_-]+)/);
    if (idMatch && el.id !== idMatch[1]) return false;
    rest = rest.replace(/#[a-zA-Z0-9_-]+/g, '');

    const classes = [...rest.matchAll(/\.([a-zA-Z0-9_-]+)/g)].map((x) => x[1]);
    for (const cls of classes) {
      if (!el.classList.contains(cls)) return false;
    }
    rest = rest.replace(/\.[a-zA-Z0-9_-]+/g, '').trim();

    if (rest && el.tagName !== rest.toUpperCase()) return false;
    return true;
  }

  function matchesAnySelector(el, selGroup) {
    return selGroup.split(',').some((sel) => {
      const parts = sel.trim().split(/\s+/);
      let cur = el;
      for (let i = parts.length - 1; i >= 0; i--) {
        if (!cur) return false;
        if (i === parts.length - 1) {
          if (!matchesSingleCompound(cur, parts[i])) return false;
          cur = cur.parentElement;
        } else {
          while (cur && !matchesSingleCompound(cur, parts[i])) cur = cur.parentElement;
          if (!cur) return false;
          cur = cur.parentElement;
        }
      }
      return true;
    });
  }

  const voidTags = new Set(['INPUT', 'IMG', 'BR', 'HR', 'META', 'LINK', 'CIRCLE', 'PATH', 'RECT']);
  function parseHtmlFragment(html, doc, parent) {
    const rootChildren = [];
    const stack = [{ children: rootChildren, el: parent }];
    const tokenRe = /<!--[\s\S]*?-->|<\/([a-zA-Z0-9-]+)\s*>|<([a-zA-Z0-9-]+)([^>]*?)(\/?)>|([^<]+)/g;
    let tok;
    while ((tok = tokenRe.exec(html))) {
      if (tok[1]) {
        if (stack.length > 1) stack.pop();
      } else if (tok[2]) {
        const tag = tok[2];
        const attrStr = tok[3] || '';
        const selfClose = Boolean(tok[4]) || voidTags.has(tag.toUpperCase());
        const el = new MiniElement(tag, doc);
        const attrPairRe = /([a-zA-Z0-9_:-]+)(?:="([^"]*)")?/g;
        let am;
        while ((am = attrPairRe.exec(attrStr))) {
          const k = am[1];
          const v = am[2] !== undefined ? am[2] : '';
          el.setAttribute(k, v);
          if (k === 'value') el.value = v;
          if (k === 'type') el.type = v;
        }
        const top = stack[stack.length - 1];
        el.parentElement = top.el;
        top.children.push(el);
        if (!selfClose) stack.push({ children: el.children, el });
      } else if (tok[5]) {
        const txt = tok[5];
        const top = stack[stack.length - 1];
        if (top.el && !top.children.length) top.el._text += txt;
      }
    }
    return rootChildren;
  }

  function createDomEvent(type, init = {}) {
    return {
      type,
      bubbles: Boolean(init.bubbles),
      cancelable: Boolean(init.cancelable),
      button: init.button ?? 0,
      clientX: init.clientX ?? 0,
      clientY: init.clientY ?? 0,
      pointerType: init.pointerType || 'touch',
      shiftKey: Boolean(init.shiftKey),
      key: init.key || '',
      defaultPrevented: false,
      _stopped: false,
      _stoppedImmediate: false,
      preventDefault() { if (this.cancelable) this.defaultPrevented = true; },
      stopPropagation() { this._stopped = true; },
      stopImmediatePropagation() { this._stopped = true; this._stoppedImmediate = true; }
    };
  }

  const doc = {
    readyState: 'complete',
    activeElement: null,
    documentElement: { clientHeight: 740 },
    _listeners: new Map(),
    createElement: (tag) => new MiniElement(tag, doc),
    getElementById(id) { return this.body.querySelector(`#${id}`); },
    querySelector(sel) { return this.body.querySelector(sel); },
    querySelectorAll(sel) { return this.body.querySelectorAll(sel); },
    addEventListener: MiniElement.prototype.addEventListener,
    removeEventListener: MiniElement.prototype.removeEventListener
  };
  doc.body = new MiniElement('body', doc);
  doc.body.className = 'theme-desktop';

  const win = {
    innerWidth: 360,
    innerHeight: 740,
    _listeners: new Map(),
    matchMedia: () => ({ matches: true, addEventListener() {} }),
    addEventListener: MiniElement.prototype.addEventListener,
    removeEventListener: MiniElement.prototype.removeEventListener,
    dispatchEvent(ev) {
      invokeListeners(win, ev, true);
      if (!ev._stoppedImmediate) invokeListeners(win, ev, false);
      return !ev.defaultPrevented;
    }
  };
  doc.defaultView = win;

  return { doc, win, createDomEvent };
}

test('MobileStudioUI: riel sin nombres, pulsación larga en pista/toma, controles en vivo y tap sin salto al hacer scroll', async () => {
  const { doc, win, createDomEvent } = createMiniDom();

  // Montar estructura mínima del estudio
  doc.body.innerHTML = `
    <header class="transport desktop-transport">
      <div class="clock-display" id="transportClock" data-mode="basic">
        <div class="clock-pane clock-pane-bpm"><span id="clockBpmDisplay">120</span></div>
      </div>
      <input id="bpmInput" value="120">
      <input id="masterVolume" value="0">
      <div id="transportOptions"><header class="session-panel-heading"><h2>Controles</h2></header></div>
    </header>
    <section class="arranger-section">
      <select id="rulerMode"><option value="bars">bars</option><option value="both">both</option><option value="time">time</option></select>
      <div id="timelineScrollArea" class="timeline-scroll-area">
        <div id="trackLanesList">
          <div class="track-lane-row selected" data-track="0"></div>
          <div class="track-lane-row" data-track="1"><div class="audio-clip" data-clip="c1"><span class="clip-title-bar">Un Amor Violento</span></div></div>
        </div>
      </div>
    </section>
  `;

  const commits = [];
  const seeks = [];
  let openedRig = 0;
  let openedGear = null;

  const project = {
    tracks: [
      { id: 't1', name: 'guitar', icon: 'guitar', color: '#4f8fd6', mute: false, solo: false, arm: false, monitor: false, volumeDb: 0, pan: 0, clips: [], fx: {}, rig: { blocks: [{ on: true }] } },
      { id: 't2', name: 'Pista 3', icon: 'drums', color: '#d65f4f', mute: true, solo: false, arm: false, monitor: false, volumeDb: -3.5, pan: -0.25, clips: [{ id: 'c1', name: 'Un Amor Violento', start: 0, dur: 16, muted: false }], fx: {} }
    ]
  };
  const ui = { selTrack: 0, sel: new Set(), pxPerBeat: 24, playBeat: 4 };

  const sandbox = {
    window: win,
    document: doc,
    navigator: { vibrate() {} },
    performance: { now: () => Date.now() },
    Event: function (type, init) { return createDomEvent(type, init); },
    PointerEvent: function (type, init) { return createDomEvent(type, init); },
    setTimeout,
    clearTimeout,
    requestAnimationFrame: (fn) => setTimeout(fn, 0),
    cancelAnimationFrame: (id) => clearTimeout(id),
    project,
    ui,
    T: { playing: false, recording: false },
    COLORS: ['#4f8fd6', '#d65f4f', '#5fb46a'],
    TRACK_ICONS: [
      { id: 'guitar', label: 'Guitarra', svg: '<svg class="track-waveform-icon"></svg>' },
      { id: 'vocals', label: 'Voz', svg: '<svg class="track-waveform-icon"></svg>' }
    ],
    lastMeterHeights: new Map([['t1', 64], ['t2', 20]]),
    clamp: (v, lo, hi) => Math.min(hi, Math.max(lo, v)),
    escapeHtml: (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    fmtDb: (v) => `${Number(v) >= 0 ? '+' : ''}${Number(v).toFixed(1)} dB`,
    panText: (p) => (Math.abs(p) < 0.02 ? 'C' : p < 0 ? `L${Math.round(-p * 100)}` : `R${Math.round(p * 100)}`),
    snap: (b) => Math.round(b),
    seek: (b) => seeks.push(b),
    commit: (label) => commits.push(label),
    renderTracks() {},
    renderLanes() {},
    renderRack() {},
    refreshAll() {},
    reschedule() {},
    syncTransportUi() {},
    drawRuler() {},
    selectedClips: () => {
      const out = [];
      for (const t of project.tracks) for (const c of t.clips) if (ui.sel.has(c.id)) out.push({ track: t, clip: c });
      return out;
    },
    selectTrack: (idx) => { ui.selTrack = idx; },
    openRig: () => { openedRig++; },
    openGear: (tab) => { openedGear = tab; }
  };
  win.document = doc;

  const code = fs.readFileSync(path.join(rootDir, 'src', 'controllers', 'mobile-ui.js'), 'utf8');
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);

  // Esperar inicialización asíncrona (setTimeout 0)
  await new Promise((r) => setTimeout(r, 15));
  assert.ok(win.MobileStudioUI, 'Expone window.MobileStudioUI');
  assert.equal(win.MobileStudioUI.isMobile(), true, 'Detecta vista móvil en 360px');

  // 1. Verificar rieles mínimos sin texto del nombre de pista visible
  const badges = doc.querySelectorAll('.mobile-lane-badge');
  assert.equal(badges.length, 2, 'Crea una insignia mínima por cada pista');
  assert.ok(!badges[0].textContent.includes('guitar'), 'No renderiza el nombre de la pista dentro del carril móvil');
  assert.ok(badges[1].innerHTML.includes('mobile-lane-pill m'), 'Muestra indicador compacto M en pista silenciada');
  assert.ok(doc.getElementById('mobileAddTrackBtn'), 'Inyecta botón flotante + Pista para móvil');
  assert.ok(doc.getElementById('mobileTimelineTools'), 'Inyecta barra compacta de zoom/regla para móvil');
  assert.ok(doc.getElementById('mobileSessionBpm'), 'Inyecta controles móviles de Tempo y Master en Controles de sesión');

  // 2. Tap vs Scroll en carril móvil: un desplazamiento NO mueve el cabezal; un tap limpio SÍ lo mueve
  const lane0 = doc.querySelectorAll('.track-lane-row')[0];
  const downScroll = createDomEvent('pointerdown', { bubbles: true, clientX: 120, clientY: 100, pointerType: 'touch' });
  assert.equal(win.__capzuleMobileLanePointerDown(downScroll, lane0, 0), true);
  win.dispatchEvent(createDomEvent('pointermove', { clientX: 90, clientY: 100, pointerType: 'touch' }));
  win.dispatchEvent(createDomEvent('pointerup', { clientX: 90, clientY: 100, pointerType: 'touch' }));
  assert.equal(seeks.length, 0, 'Al arrastrar para hacer scroll horizontal no salta el cabezal');

  const downTap = createDomEvent('pointerdown', { bubbles: true, clientX: 96, clientY: 100, pointerType: 'touch' });
  win.__capzuleMobileLanePointerDown(downTap, lane0, 0);
  win.dispatchEvent(createDomEvent('pointerup', { clientX: 96, clientY: 100, pointerType: 'touch' }));
  assert.deepEqual(seeks, [4], 'Un toque corto limpio mueve el cabezal al compás tocado');

  // 3. Pulsación larga (~360 ms) sobre una pista/clip abre el menú interactivo flotante por encima
  const clipEl = doc.querySelector('.audio-clip');
  clipEl.dispatchEvent(createDomEvent('pointerdown', { bubbles: true, cancelable: true, clientX: 150, clientY: 160, pointerType: 'touch' }));

  await new Promise((r) => setTimeout(r, 120));
  assert.ok(doc.querySelector('.mobile-hold-ring'), 'Muestra el anillo visual de pulsación durante el hold');

  await new Promise((r) => setTimeout(r, 280));
  assert.equal(win.MobileStudioUI.isOpen(), true, 'Abre #mobileTrackMenu tras mantener presionado ~360ms');
  assert.equal(ui.selTrack, 1, 'Selecciona automáticamente la pista presionada');

  const menu = doc.getElementById('mobileTrackMenu');
  assert.ok(menu.querySelector('.mtm-name-text').textContent.includes('Pista 3'), 'Muestra el nombre de la pista en el menú flotante');
  const clipBox = menu.querySelector('.mtm-clip-box');
  assert.equal(clipBox.hidden, false, 'Al mantener presionado sobre una toma muestra también acciones rápidas de la toma');

  // 4. Interacción en vivo dentro del menú flotante sin cerrarlo: Mute, Solo, Arm, Volumen, Panorama y Renombrado
  const muteBtn = menu.querySelector('button[data-tact="mute"]');
  assert.ok(muteBtn.classList.contains('active'), 'Refleja estado inicial Mute activo de Pista 3');
  await muteBtn.onclick();
  assert.equal(project.tracks[1].mute, false, 'Desactiva Mute en tiempo real');
  assert.equal(win.MobileStudioUI.isOpen(), true, 'Mantiene el menú abierto al alternar M/S/R');

  const soloBtn = menu.querySelector('button[data-tact="solo"]');
  await soloBtn.onclick();
  assert.equal(project.tracks[1].solo, true, 'Activa Solo en tiempo real');

  const volRange = menu.querySelector('#mtmVolRange');
  volRange.value = '2.5';
  volRange.dispatchEvent(createDomEvent('change'));
  assert.equal(project.tracks[1].volumeDb, 2.5, 'Ajusta volumen de la pista desde el fader táctil');
  menu.querySelector('#mtmVolReset').onclick();
  assert.equal(project.tracks[1].volumeDb, 0, 'Tocar la píldora de dB restablece el volumen a 0.0 dB');

  menu.querySelector('#mtmPanReset').onclick();
  assert.equal(project.tracks[1].pan, 0, 'Tocar la píldora de panorama centra la pista en C');

  // Renombrar pista en línea desde el menú móvil
  menu.querySelector('.mtm-name-btn').onclick();
  const renameInput = menu.querySelector('.mtm-name-input');
  assert.ok(renameInput, 'Abre campo editable en línea al tocar el nombre');
  renameInput.value = 'Bajo Eléctrico';
  renameInput.dispatchEvent(createDomEvent('keydown', { key: 'Enter' }));
  assert.equal(project.tracks[1].name, 'Bajo Eléctrico', 'Guarda el nuevo nombre de pista');
  assert.equal(menu.querySelector('.mtm-name-text').textContent, 'Bajo Eléctrico');

  // Abrir Efectos y Amps desde el menú cierra el overlay y abre el Rig
  menu.querySelector('button[data-open="rig"]').onclick();
  assert.equal(openedRig, 1, 'Abre Efectos y Amps de la pista seleccionada');
  assert.equal(win.MobileStudioUI.isOpen(), false, 'Cierra el menú flotante al abrir un módulo de estudio');
});
