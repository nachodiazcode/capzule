'use strict';
// Clips: degradado y onda blanca rellena; se carga después de app.js para reemplazar el dibujo de la onda.
const fs=require('node:fs'),path=require('node:path');
const {copyToUi}=require('./mvc-paths.cjs');
module.exports=function clips(html,js,ui){
 // Grabar parte de inmediato: la cuenta previa solo corre si se activa (countInOn).
 const patch=(from,to,label)=>{if(js.split(from).length!==2)throw Error('Clips: no se encontró '+label);js=js.replace(from,to)};
 patch('  if (cmd && key === "e") { event.preventDefault(); exportMix(); return; }\n','','atajo ⌘E');
 patch('const bars = T.playing ? 0 : project.countIn;','const bars = T.playing || !project.countInOn ? 0 : project.countIn;','cuenta previa');
 patch('status("No llegó audio de la entrada");','status(pending?.results && [...pending.results.values()].every(m => !m || m.first === null) ? "Se detuvo antes de recibir audio: revisa que la entrada elegida tenga señal y vuelve a grabar" : "No llegó audio de la entrada", true);','mensaje sin audio');
 patch('if (clip.kind !== "audio" || clip.muted) continue;','if (clip.kind !== "audio" || clip.muted || clip.cameraAudioMuted) continue;','silencio independiente de cámara');
 patch('name: `${track.name} ${clipCount(track) + takes.length + 1}`','name: `${track.name} · Toma ${clipCount(track) + takes.length + 1}`','nombre de toma grabada');
 patch('pluck(ctx, strip.input, note.freq, when + (nb - local) * spb(), note.dur * spb(), dbToGain(clip.gainDb || 0), sources);','const nWhen = when + (nb - local) * spb(), nGain = (note.vel ?? 1) * dbToGain(clip.gainDb || 0); if (note.drum && typeof midiDrumHit === "function") midiDrumHit(ctx, strip.input, note.drum, nWhen, nGain, sources); else pluck(ctx, strip.input, note.freq, nWhen, note.dur * spb(), nGain, sources);','dinámica y batería MIDI');
 const app='<script src="app.js"></script>';if(!html.includes(app))throw Error('Clips: no se encontró app.js');
 html=html.replace('</head>','<link rel="stylesheet" href="clips.css"><link rel="stylesheet" href="channel-skin.css"><link rel="stylesheet" href="editing.css"><link rel="stylesheet" href="stems.css"><link rel="stylesheet" href="media.css"><link rel="stylesheet" href="peq.css"><link rel="stylesheet" href="drumkit.css"><link rel="stylesheet" href="smart-mix.css"><link rel="stylesheet" href="mastering.css"><link rel="stylesheet" href="cover.css"><link rel="stylesheet" href="mobile.css"></head>').replace(app,app+'<script src="clips.js"></script><script src="timeline.js"></script><script src="channel-skin.js"></script><script src="breath-core.js"></script><script src="editing.js"></script><script src="stem-core.js"></script><script src="stems.js"></script><script src="media-core.js"></script><script src="media.js"></script><script src="peq-core.js"></script><script src="peq.js"></script><script src="groove-core.js"></script><script src="drumkit.js"></script><script src="smart-mix-core.js"></script><script src="smart-mix.js"></script><script src="mastering-core.js"></script><script src="mastering.js"></script><script src="cover-core.js"></script><script src="cover.js"></script><script src="mobile-ui.js"></script>');
 // Barra de la pedalera: botones con icono y nombres claros (la lógica sigue en los mismos ids).
 const amp='<svg viewBox="0 0 20 16" aria-hidden="true"><rect x="1" y="2" width="18" height="12" rx="2"/><path d="M1 9h18"/><circle cx="5" cy="5.5" r="1"/><circle cx="9" cy="5.5" r="1"/><circle cx="13" cy="5.5" r="1"/></svg>';
 const loop='<svg viewBox="0 0 20 16" aria-hidden="true"><path d="M4 9a5 5 0 0 1 9-3l2 2M16 7a5 5 0 0 1-9 3l-2-2"/><path d="M15 4v4h-4M5 12V8h4"/></svg>';
 const fold='<svg viewBox="0 0 20 16" aria-hidden="true"><path d="M5 6l5 5 5-5"/></svg>';
 const toolbar='<button id="rigOpenPedals" title="Amplificador y gabinete de la pista">Rig</button><button id="capaOpen" title="Looper de 4 capas · ⌘L">CAPA looper</button><button id="pedalHide" title="Ocultar pedalera · ⌘⇧P">Ocultar</button>';
 if(!html.includes(toolbar))throw Error('Clips: no se encontró la barra de la pedalera');
 html=html.replace(toolbar,`<button id="rigOpenPedals" class="pb-btn pb-rig" title="Amplificadores, gabinetes y pedales de la pista · ⌘E">${amp}<span>Efectos</span></button><button id="capaOpen" class="pb-btn pb-capa" title="Looper de 4 capas · ⌘L">${loop}<span>Looper Capa</span></button><button id="pedalHide" class="pb-btn pb-fold" title="Plegar pedalera · ⌘⇧P" aria-label="Plegar pedalera">${fold}</button>`)
  .replace('id="capaTitle">CAPA<small>4 CAPAS · LOOPER','id="capaTitle">Capa<small>4 CAPAS · LOOPER');
 for(const file of ['clips.js','clips.css','timeline.js','channel-skin.js','channel-skin.css','breath-core.js','editing.js','editing.css','stem-core.js','stems.js','stems.css','media-core.js','media.js','media.css','peq-core.js','peq.js','peq.css','groove-core.js','drumkit.js','drumkit.css','sfz-core.js','smart-mix-core.js','smart-mix.js','smart-mix.css','mastering-core.js','mastering.js','mastering.css','cover-core.js','cover.js','cover.css','mobile-ui.js','mobile.css'])copyToUi(file,ui);
 return {html,js};
};
