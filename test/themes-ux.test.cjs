'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const rootDir = path.join(__dirname, '..');

test('Tema Claro (Studio Porcelain) y UX: cascada final en index.html y cobertura integral de paneles', () => {
  const indexHtml = fs.readFileSync(path.join(rootDir, 'ui', 'index.html'), 'utf8');
  const themesCss = fs.readFileSync(path.join(rootDir, 'ui', 'themes.css'), 'utf8');
  const channelSkinJs = fs.readFileSync(path.join(rootDir, 'ui', 'channel-skin.js'), 'utf8');
  const peqJs = fs.readFileSync(path.join(rootDir, 'ui', 'peq.js'), 'utf8');
  const drumkitJs = fs.readFileSync(path.join(rootDir, 'ui', 'drumkit.js'), 'utf8');

  // 1. themes.css se carga al final del <head> para dominar sobre todos los módulos
  const themesPos = indexHtml.lastIndexOf('href="themes.css"');
  const headEnd = indexHtml.indexOf('</head>');
  assert.ok(themesPos > 0 && themesPos < headEnd, 'themes.css está enlazado en <head>');
  for (const sheet of ['pedalboard.css', 'channel-skin.css', 'rig.css', 'cover.css', 'mastering.css', 'mobile.css']) {
    const pos = indexHtml.indexOf(`href="${sheet}"`);
    assert.ok(pos > 0 && themesPos > pos, `themes.css se carga después de ${sheet}`);
  }

  // 2. Cobertura integral del tema Claro en todos los docks, menús y diálogos
  const requiredClaroTargets = [
    'header.desktop-transport',
    '.clock-display',
    '.track-header-row',
    '.track-icon-option.selected',
    '.track-input-option.selected',
    '.context-menu',
    '#sidebarOptions',
    '#desktopPedalboard .pedalboard-toolbar',
    '.fx-card',
    '#gearSection',
    '#desktopMixer',
    '#desktopScore',
    '.console-footer',
    '#desktopAudioDialog',
    '#historyPanel',
    '#peqPanel',
    '#drumPanel',
    '#rigDialog',
    '#capaDialog',
    '.mst-dialog',
    '.smx-dialog',
    '.cvr-dialog',
    '#mediaPreview',
    '#capzuleIaPanel',
    '#capzuleVideoPanel',
    '#mobileTrackMenu',
  ];
  for (const selector of requiredClaroTargets) {
    assert.ok(
      themesCss.includes('[data-studio-theme="claro"]') && themesCss.includes(selector),
      `themes.css estiliza ${selector} para el tema Claro`
    );
  }

  // 3. Canvases adaptados dinámicamente al tema Claro
  assert.ok(channelSkinJs.includes("studioTheme==='claro'"), 'channel-skin.js adapta la curva EQ al tema Claro');
  assert.ok(peqJs.includes("studioTheme==='claro'"), 'peq.js adapta el analizador Studio EQ al tema Claro');
  assert.ok(drumkitJs.includes("studioTheme==='claro'"), 'drumkit.js adapta el patrón de batería al tema Claro');
});

test('Controlador de temas (themes.js): previsualización en vivo sin cerrar el popover, accesibilidad radio y repintado de canvases', () => {
  const themesJs = fs.readFileSync(path.join(rootDir, 'ui', 'themes.js'), 'utf8');
  const storage = new Map();
  let rulerCalls = 0;
  let eqCalls = 0;
  let peqCalls = 0;
  let hidePopoverCalls = 0;
  const dispatched = [];

  const makeChoice = (id) => {
    const listeners = {};
    const attrs = {};
    const classes = new Set();
    return {
      dataset: { studioThemeChoice: id },
      focused: false,
      classList: {
        toggle(cls, on) {
          if (on) classes.add(cls);
          else classes.delete(cls);
        },
        contains(cls) {
          return classes.has(cls);
        },
      },
      setAttribute(k, v) {
        attrs[k] = String(v);
      },
      getAttribute(k) {
        return attrs[k];
      },
      addEventListener(type, fn) {
        listeners[type] = fn;
      },
      focus() {
        this.focused = true;
      },
      trigger(type, ev = {}) {
        listeners[type]?.({ preventDefault() {}, ...ev });
      },
    };
  };

  const buttons = ['oscuro', 'claro', 'morado', 'protools', 'logic', 'gold'].map(makeChoice);
  const bodyDataset = {};
  const sandbox = {
    localStorage: {
      getItem: (k) => storage.get(k) || null,
      setItem: (k, v) => storage.set(k, String(v)),
    },
    CustomEvent: class CustomEvent {
      constructor(type, init) {
        this.type = type;
        this.detail = init?.detail;
      }
    },
    window: {
      dispatchEvent(ev) {
        dispatched.push(ev);
      },
    },
    document: {
      readyState: 'complete',
      body: { dataset: bodyDataset },
      querySelectorAll(sel) {
        return sel === '[data-studio-theme-choice]' ? buttons : [];
      },
      getElementById(id) {
        if (id === 'transportOptions') {
          return {
            hidePopover() {
              hidePopoverCalls += 1;
            },
          };
        }
        return null;
      },
    },
    drawRuler() {
      rulerCalls += 1;
    },
    drawEq() {
      eqCalls += 1;
    },
    PeqUI: {
      isOpen: () => true,
      refresh() {
        peqCalls += 1;
      },
    },
    status() {},
  };

  vm.runInNewContext(themesJs, sandbox);

  assert.equal(buttons[1].getAttribute('role'), 'radio', 'Cada botón de tema declara role="radio"');

  // Al hacer clic en "Claro" desde el popover, aplica el tema, repinta los canvases y mantiene el popover abierto
  const beforeRuler = rulerCalls;
  const beforeEq = eqCalls;
  const beforePeq = peqCalls;
  buttons[1].trigger('click');
  assert.equal(bodyDataset.studioTheme, 'claro');
  assert.equal(storage.get('capzule.studioTheme'), 'claro');
  assert.equal(buttons[1].getAttribute('aria-checked'), 'true');
  assert.equal(hidePopoverCalls, 0, 'Previsualizar temas con clic no cierra #transportOptions abruptamente');
  assert.equal(rulerCalls, beforeRuler + 1);
  assert.equal(eqCalls, beforeEq + 1);
  assert.equal(peqCalls, beforePeq + 1);
  assert.equal(dispatched.at(-1)?.type, 'capzule:themechange');
  assert.equal(dispatched.at(-1)?.detail?.theme, 'claro');

  // Navegación por teclado con flechas dentro del radiogroup
  buttons[1].trigger('keydown', { key: 'ArrowRight' });
  assert.equal(bodyDataset.studioTheme, 'morado');
  assert.equal(buttons[2].focused, true);

  // Llamada directa desde el menú nativo (sin keepOpen) sí oculta el popover si estaba abierto
  sandbox.applyStudioTheme('claro');
  assert.equal(bodyDataset.studioTheme, 'claro');
  assert.equal(hidePopoverCalls, 1);
});
