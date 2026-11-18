"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { spawnSync } = require("node:child_process");

const CapzuleMedia = require("../src/models/media-core.js");
const CapzuleScore = require("../src/models/score-core.js");
const CapzuleStem = require("../src/models/stem-core.js");
const CapzuleCover = require("../src/models/cover-core.js");

const LOS_TRES_DIR = path.join(__dirname, "..", "Biblioteca", "los_tres");
const FULL_MIDI_PATH = path.join(LOS_TRES_DIR, "Un Amor Violento - Los Tres (Partitura Completa).mid");
const GUITAR1_MIDI_PATH = path.join(LOS_TRES_DIR, "Un Amor Violento - Los Tres (Guitarra 1).mid");
const MUSICXML_PATH = path.join(LOS_TRES_DIR, "Un Amor Violento - Los Tres (Partitura Guitarra).musicxml");

test("MIDI: Un Amor Violento (Partitura Completa) contiene las 4 pistas, 118 BPM, 101 compases, aro y solo de Ángel Parra", { skip: !fs.existsSync(FULL_MIDI_PATH) }, () => {
  assert.ok(fs.existsSync(FULL_MIDI_PATH), "Debe existir el MIDI completo en Biblioteca/los_tres");
  const bytes = fs.readFileSync(FULL_MIDI_PATH);
  const session = CapzuleMedia.parseMidiSession(bytes, "Fallback");

  assert.equal(session.bpm, 118);
  assert.deepEqual(session.timeSig, [4, 4]);
  assert.equal(session.lengthBeats, 408, "101 compases + resonancia del calderón final = 408 pulsos");
  assert.equal(session.markers.length, 11, "11 marcadores estructurales de sección");
  assert.equal(session.tracks.length, 4, "Guitarra 1, Guitarra Jazz/Solo, Contrabajo y Batería");

  const [gtr1, gtrJazz, bass, drums] = session.tracks;
  assert.match(gtr1.name, /Guitarra 1/i);
  assert.match(gtrJazz.name, /Angel Parra|Guitarra Jazz/i);
  assert.match(bass.name, /Contrabajo/i);
  assert.equal(drums.isDrums, true);

  // Verificar golpes de aro (sticks) en la batería
  const aroHits = drums.notes.filter((n) => n.drum === "Aro");
  assert.ok(aroHits.length > 40, "Los versos llevan acompañamiento de aro (sticks)");

  // Verificar que el solo de guitarra jazz (cc. 57–72 → beats 224..288) tiene fraseo denso
  const soloNotes = gtrJazz.notes.filter((n) => n.beat >= 224 && n.beat < 288);
  assert.ok(soloNotes.length >= 65, `Solo de 16 compases debe tener fraseo completo (encontradas: ${soloNotes.length})`);

  // Verificar séptima menor G natural (MIDI 67 o 55) en el acorde final A7 con calderón (compás 100–101)
  const endingNotes = [...gtr1.notes, ...gtrJazz.notes].filter((n) => n.beat >= 396);
  assert.ok(
    endingNotes.some((n) => n.midi % 12 === 7),
    "El acorde final A7 con calderón incluye Sol natural (7ma menor)"
  );
});

test("MIDI y MusicXML: Guitarra 1 conserva el arpegio exacto y carga tablatura de guitarra/contrabajo en CapzuleScore", async () => {
  const gtr1Bytes = new Uint8Array(fs.readFileSync(GUITAR1_MIDI_PATH));
  const single = CapzuleMedia.parseMidiSession(gtr1Bytes, "Guitarra 1");
  assert.equal(single.tracks.length, 1);
  assert.equal(single.bpm, 118);

  // Primeros 5 ataques del riff de Guitarra 1: A2 (45), C#4 (61), E4 (64), A4 (69), F#4 (66)
  const firstFive = single.tracks[0].notes.slice(0, 5).map((n) => n.midi);
  assert.deepEqual(firstFive, [45, 61, 64, 69, 66]);

  // Partitura interactiva desde el MIDI completo (si está presente en la carpeta local del usuario)
  if (fs.existsSync(FULL_MIDI_PATH)) {
    const fullBytes = new Uint8Array(fs.readFileSync(FULL_MIDI_PATH));
    const midiScore = await CapzuleScore.parseFile("Un Amor Violento.mid", fullBytes);
    assert.equal(midiScore.tracks.length, 3, "Excluye canal 10 de batería y genera 3 tablaturas melódicas");
    assert.equal(midiScore.tracks[0].tuning.length, 6);
    assert.equal(midiScore.tracks[1].tuning.length, 6);
    assert.equal(midiScore.tracks[2].tuning.length, 4, "Contrabajo detectado automáticamente en 4 cuerdas");
  }

  // MusicXML exportado de Guitarra 1 (si está presente)
  if (fs.existsSync(MUSICXML_PATH)) {
    const xmlBytes = new Uint8Array(fs.readFileSync(MUSICXML_PATH));
    const xmlScore = await CapzuleScore.parseFile("Un Amor Violento (Partitura Guitarra).musicxml", xmlBytes);
    assert.equal(xmlScore.measures.length, 101);
    assert.equal(xmlScore.measures[0].tempo, 118);
    assert.equal(xmlScore.tracks.length, 1);
    assert.equal(xmlScore.tracks[0].tuning.length, 6);
  }
});

test("Arrastrar archivos .mid con MIME audio/midi entra directo como MIDI sin disparar separación de stems", () => {
  const fakeMidiFile = { name: "Un Amor Violento.mid", type: "audio/midi" };
  assert.equal(CapzuleMedia.kindOf(fakeMidiFile), "midi");
  assert.equal(CapzuleStem.isPromptAudioFile(fakeMidiFile), false);
  assert.equal(CapzuleStem.shouldPromptAudioDrop([fakeMidiFile]), false);
});

test("CapzuleCover: Auto-Sync recupera desfases positivos y negativos entre cámara y micrófono USB", () => {
  const sr = 8000;
  const durSec = 10;
  const total = sr * durSec;
  const pulses = [0.8, 1.45, 2.1, 2.95, 3.6, 4.4, 5.15, 6.05, 6.85, 7.7, 8.4];

  const synthSignal = (shiftSec) => {
    const buf = new Float32Array(total);
    for (const p of pulses) {
      const idx = Math.round((p - shiftSec) * sr);
      for (let k = 0; k < 480; k += 1) {
        const at = idx + k;
        if (at >= 0 && at < total) {
          const env = Math.exp(-k / 95);
          buf[at] += Math.sin(k * 0.42) * env * 0.85;
        }
      }
    }
    return buf;
  };

  const ref = synthSignal(0);
  const camLate = synthSignal(0.42); // la cámara empezó 0.42 s después → transiente en p - 0.42s → clip se corre +0.42 s
  const resPos = CapzuleCover.computeAutoSyncOffset(ref, sr, camLate, sr);
  assert.equal(resPos.valid, true);
  assert.ok(Math.abs(resPos.offsetSec - 0.42) <= 0.025, `Esperado ~+0.42s, obtenido ${resPos.offsetSec}s`);
  const clipLate = CapzuleCover.applySyncOffsetToClip({ videoId: "v1", start: 0, offset: 0, dur: durSec }, durSec, resPos.offsetSec, 0.5);
  assert.ok(Math.abs(CapzuleMedia.videoTimeAt(clipLate, 2.0 / 0.5, 0.5) - (2.0 - 0.42)) <= 0.03);

  const camEarly = synthSignal(-0.31); // la cámara empezó 0.31 s antes → transiente en p + 0.31s → offset -0.31 s (recorte inicial)
  const resNeg = CapzuleCover.computeAutoSyncOffset(ref, sr, camEarly, sr);
  assert.equal(resNeg.valid, true);
  assert.ok(Math.abs(resNeg.offsetSec - -0.31) <= 0.025, `Esperado ~-0.31s, obtenido ${resNeg.offsetSec}s`);
  const clipEarly = CapzuleCover.applySyncOffsetToClip({ videoId: "v1", start: 0, offset: 0, dur: durSec }, durSec, resNeg.offsetSec, 0.5);
  assert.ok(Math.abs(CapzuleMedia.videoTimeAt(clipEarly, 2.0 / 0.5, 0.5) - (2.0 + 0.31)) <= 0.03);
});

test("CapzuleCover: Preset de letra de Amor Violento (33 versos), SRT y línea de tiempo deduplicada de subtítulos", () => {
  const cues = CapzuleCover.alignCoverLyrics(CapzuleCover.AMOR_VIOLENTO_PRESET.lyricsText, 205);
  assert.equal(cues.length, 33, "Los 33 versos de Amor Violento quedan alineados");
  for (let i = 1; i < cues.length; i += 1) {
    assert.ok(cues[i].start >= cues[i - 1].end, "Cues monotónicos sin solapamiento");
  }

  const srt = [
    "1",
    "00:00:16,200 --> 00:00:19,800",
    "El amor tendrá que esperar",
    "",
    "2",
    "00:00:20,100 --> 00:00:23,900",
    "Un buen rato para descansar",
  ].join("\n");
  const srtCues = CapzuleCover.alignCoverLyrics(srt, 120);
  assert.equal(srtCues.length, 2);
  assert.equal(srtCues[0].start, 16.2);
  assert.equal(srtCues[1].text, "Un buen rato para descansar");

  const timeline = CapzuleCover.buildOverlayTimeline(205, {
    titleText: "Amor Violento",
    subtitleText: "Los Tres · Cover",
    titleStyle: "session",
    titleTiming: "intro",
    lyricStyle: "cinema_yellow",
    lyricCues: cues,
  });
  assert.ok(timeline && timeline.frames.length > 10);
  assert.ok(timeline.sequence.length > timeline.frames.length, "Reutiliza el fotograma transparente entre versos");
});

test("CapzuleCover: Filtros FFmpeg 16:9 / 9:16 / 1:1 (fill, blur, fit) son 100% válidos en FFmpeg real", (t) => {
  const ffmpegBin = ["/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg"].find((p) => fs.existsSync(p));
  if (!ffmpegBin) {
    t.skip("FFmpeg no instalado en este entorno");
    return;
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "capzule-cover-test-"));
  try {
    const combos = [
      { aspect: "youtube", fitMode: "fill", look: "warm70s", zoom: 1.15, panX: -0.2, panY: 0.1 },
      { aspect: "reels", fitMode: "blur", look: "midnight", zoom: 1.1 },
      { aspect: "square", fitMode: "fit", look: "unplugged", fadeIn: 0.05, fadeOut: 0.05 },
    ];

    for (const cfg of combos) {
      const seg = CapzuleCover.buildSegmentVideoFilter("[0:v]", "[vseg]", cfg, 24, { width: 320, height: 180 });
      const post = CapzuleCover.buildMasterPostFilter(cfg, 0.25);
      const graph = `${seg};[vseg]${post}[vout]`;
      const outMp4 = path.join(tmpDir, `${cfg.aspect}-${cfg.fitMode}.mp4`);

      const res = spawnSync(
        ffmpegBin,
        [
          "-y",
          "-f",
          "lavfi",
          "-i",
          "testsrc=size=320x240:rate=24:duration=0.25",
          "-filter_complex",
          graph,
          "-map",
          "[vout]",
          "-c:v",
          "libx264",
          "-pix_fmt",
          "yuv420p",
          outMp4,
        ],
        { encoding: "utf8" }
      );
      assert.equal(res.status, 0, `FFmpeg falló en ${cfg.aspect}/${cfg.fitMode}: ${res.stderr}`);
      assert.ok(fs.statSync(outMp4).size > 200);
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("UI/UX V2.5.0: transporte, pedalera, esquina de scroll, títulos de toma y nombre de paquete Capsule están alineados", () => {
  const rootDir = path.join(__dirname, "..");
  const indexHtml = fs.readFileSync(path.join(rootDir, "ui", "index.html"), "utf8");
  const clipsCss = fs.readFileSync(path.join(rootDir, "ui", "clips.css"), "utf8");
  const pedalCss = fs.readFileSync(path.join(rootDir, "ui", "pedalboard.css"), "utf8");
  const clipsJs = fs.readFileSync(path.join(rootDir, "ui", "clips.js"), "utf8");
  const pkgCjs = fs.readFileSync(path.join(rootDir, "scripts", "package.cjs"), "utf8");
  const mainCjs = fs.readFileSync(path.join(rootDir, "src", "controllers", "main.cjs"), "utf8");

  assert.ok(indexHtml.includes('id="btnOpenCoverBar"'), "Botón rápido Cover en barra de transporte");
  assert.ok(indexHtml.includes("<span>Interfaz</span>"), "Botón de interfaz de audio con etiqueta clara");
  assert.ok(indexHtml.includes(">V2.5.0</span>"), "Badge V2.5.0 en barra de transporte");
  assert.ok(!indexHtml.includes(">Audio…</button>"), "No muestra el texto ambiguo Audio…");
  assert.ok(clipsCss.includes("::-webkit-scrollbar-corner"), "Esquina de barras de desplazamiento estilizada en oscuro");
  assert.ok(pedalCss.includes("#pedalTarget{display:none!important}"), "Oculta el nombre de pista duplicado en la pedalera");
  assert.ok(clipsJs.includes("formatClipDisplayTitle"), "Formatea títulos heredados como Pista 1 1 -> Guitarra 1 · Toma 1");
  assert.ok(pkgCjs.includes("name:'Capsule'") && pkgCjs.includes("appVersion:'2.5.0'"), "Paquete macOS nombrado Capsule V2.5.0");
  assert.ok(
    mainCjs.indexOf("{label:'Ventana'") < mainCjs.indexOf("{label:'Ayuda'"),
    "Menú Ventana antecede a Ayuda según las guías de macOS"
  );
});

test("UI/UX Responsive (Tablet + Móvil), Capzule Cover, Mastering, EQ y Selector de Secciones", () => {
  const rootDir = path.join(__dirname, "..");
  const coverJs = fs.readFileSync(path.join(rootDir, "ui", "cover.js"), "utf8");
  const coverCss = fs.readFileSync(path.join(rootDir, "ui", "cover.css"), "utf8");
  const mstJs = fs.readFileSync(path.join(rootDir, "ui", "mastering.js"), "utf8");
  const mstCss = fs.readFileSync(path.join(rootDir, "ui", "mastering.css"), "utf8");
  const chCss = fs.readFileSync(path.join(rootDir, "ui", "channel-skin.css"), "utf8");
  const editJs = fs.readFileSync(path.join(rootDir, "ui", "editing.js"), "utf8");
  const clipsCss = fs.readFileSync(path.join(rootDir, "ui", "clips.css"), "utf8");
  const mainCjs = fs.readFileSync(path.join(rootDir, "src", "controllers", "main.cjs"), "utf8");

  // NAV FIT: la barra superior compacta por niveles y nunca oculta el logo, Cover ni MASTERIZAR
  assert.ok(editJs.includes("function initNavFit") && clipsCss.includes(".nf8 #btnOpenMastering") && clipsCss.includes(".nf5 .logo-word"), "NAV FIT compacta la barra por niveles");
  assert.ok(!coverCss.includes("#btnOpenCoverBar {\n    display: none"), "Cover nunca se oculta en la barra superior");

  // Capzule Cover: diálogo centrado, pestañas del inspector y barra inferior fija de exportación
  assert.ok(coverJs.includes('data-cvr="tab"') && coverJs.includes("cvr-export-dock"), "Capzule Cover incluye pestañas y barra fija de exportación");
  assert.ok(coverCss.includes("max-width: none !important") && coverCss.includes("inset: 0"), "Capzule Cover anula el límite de 540px y se centra");

  // Capsule Mastering: diálogo centrado, escala LED y restablecimiento por doble clic
  assert.ok(mstJs.includes("mst-ticks") && mstJs.includes('data-default="0"'), "Mastering incluye marcas LED y doble clic de retorno a 0");
  assert.ok(mstCss.includes("max-width: none !important") && mstCss.includes("inset: 0"), "Mastering se centra a ancho completo de estudio");

  // Sonido & EQ + Responsive Móvil/Tablet + Selector rápido de secciones
  assert.ok(chCss.includes("@media (max-width: 600px)") && chCss.includes("writing-mode: horizontal-tb"), "EQ se adapta a deslizadores táctiles horizontales en móvil");
  assert.ok(clipsCss.includes("@media (max-width: 999px)") && clipsCss.includes("@media (max-width: 600px)"), "Transporte y pistas incluyen breakpoints para tablet y móvil");
  assert.ok(editJs.includes("initStudioSectionSwitcher") && editJs.includes("pedalsDockToggle"), "Barra inferior incluye selector rápido de secciones con exclusión mutua");
  assert.ok(mainCjs.includes("minWidth:360"), "BrowserWindow soporta redimensionamiento hasta tamaño móvil (360px)");
});


