// Reproducible desktop adaptation; base remains an exact public snapshot.
const fs=require('node:fs'),path=require('node:path');
const {resolveSrc,copyToUi}=require('./mvc-paths.cjs');
const ui=path.join(__dirname,'..','ui'),original=path.join(__dirname,'..','base');
let html=fs.readFileSync(path.join(original,'index.html'),'utf8');
html=html.replace(/<!-- This site is hosted on Netlify[\s\S]*?-->/,'').replace(/<script async src="\/\.netlify[\s\S]*?<\/script>/,'');
html=html.replace('Capzule Web 0.7.0 — Guitar DAW','Capsule V2.5.0').replace('<link rel="stylesheet" href="desktop.css">','<link rel="stylesheet" href="desktop.css"><link rel="stylesheet" href="desktop-extra.css">');
html=html.replace('<body class="theme-desktop">','<body class="theme-desktop"><script>try{var t=localStorage.getItem("capzule.studioTheme");if(t&&t!=="oscuro")document.body.dataset.studioTheme=t}catch(e){}</script>');
html=html.replace('<script src="app.js">','<script src="analysis-core.js"></script><script src="app.js">');
html=html.replace('Capzule Web 0.7.0 · se guarda solo en este navegador','Capsule V2.5.0 · guardado local en este Mac').replace('title="Cerrar sesión">Salir','title="Guardar la sesión en este Mac">Guardar');
html=html.replace('PRISMA EQ · 7 BANDAS','PRISMA EQ · PARAMÉTRICO').replace('✨ EQ INTELIGENTE','ANALIZAR Y PROPONER');
html=html.replace('<div class="prisma-sliders-row" id="eqSliders"></div>',`<div class="prisma-sliders-row" id="eqSliders"></div><div class="desktop-eq-actions"><label>Salida EQ <input id="eqOutputGain" type="range" min="-12" max="12" step="0.1" value="0"><span id="eqOutputValue">0.0 dB</span></label><button id="eqReset">Restablecer EQ</button></div>
<div class="desktop-assistant"><h4>ASISTENTE LOCAL · DSP + REGLAS</h4><p>Sin proveedor de IA conectado · nada sale de este Mac.</p><label>Aplicación del EQ <select id="assistantPurpose"><option value="auto">Según el objetivo</option><option value="corrective">Correctiva · revisar excesos</option><option value="tonal">Tonal · dar carácter</option></select></label><p class="channel-help">Correctiva: revisa posibles problemas. Tonal: elige brillo, cuerpo o suavidad. Compara siempre dentro de la mezcla.</p><label>Instrumento para el balance <select id="assistantRole"><option value="general">Elegir instrumento…</option><option value="kick">Bombo</option><option value="drums">Batería y percusión</option><option value="lead">Voz principal</option><option value="backing">Coros y dobles</option><option value="bass">Bajo</option><option value="acoustic">Guitarra acústica</option><option value="electric">Guitarra eléctrica</option></select></label><button type="button" id="assistantBalance">Guía de balance antes del EQ</button><textarea id="assistantGoal" rows="2" placeholder="Ej. Más brillo, pero sin agudos molestos"></textarea><div><select id="assistantMode"><option value="proposal">Mostrar propuesta</option><option value="explicit">Aplicar por instrucción explícita</option><option value="manual">Manual</option></select><button id="assistantAnalyze">Analizar y proponer</button></div><p>Alcance: pista seleccionada. Ctrl/⌘Z deshace. No incluye comparación A/B igualada.</p></div>`);
html=html.replace('<button id="btnLiveMic"', '<button id="desktopAudio" class="btn" title="Configurar interfaz de audio USB, entradas y salidas"><svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M2.5 5h11M2.5 11h11" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><circle cx="6" cy="5" r="2" fill="#1f2631" stroke="currentColor" stroke-width="1.5"/><circle cx="10.5" cy="11" r="2" fill="#1f2631" stroke="currentColor" stroke-width="1.5"/></svg><span>Interfaz</span></button><button id="btnLiveMic"');
html=html.replace('</body>',require('./audio-dialog.cjs')+'</body>');
html=html.replace('<footer class="console-footer">',`<section id="desktopPedalboard"><div class="pedalboard-toolbar"><strong>PEDALERA</strong><label>Pista <select id="pedalTrack"></select></label><label>USB / entrada mono <select id="pedalInput"></select></label><span id="pedalTarget"></span><button id="pedalHide" title="Ocultar pedalera · ⌘⇧P">Ocultar</button></div><div id="pedalCards"></div></section><footer class="console-footer">`);
html=html.replace('<script src="app.js">','<script src="features.js"></script><script src="app.js">').replaceAll('Capzule Web 0.7.0','Capsule V2.5.0');
html=html.replace(/<div id="arrangeEmpty"[^>]*>[\s\S]*?<\/div>/,'');
html=html.replace('<input type="checkbox" id="swDrums" checked>','<input type="checkbox" id="swDrums">');
html=html.replace(/<option value="reptilia">[\s\S]*?<\/option>\s*<option value="ballad">[\s\S]*?<\/option>/,'');
html=require('./transport.cjs')(html);
const audioDialog=html.match(/<dialog id="desktopAudioDialog"[^>]*>[\s\S]*?<\/dialog>/)[0];html=html.replace(audioDialog,'').replace('<script src="analysis-core.js">',audioDialog+'<script src="analysis-core.js">');
let js=fs.readFileSync(path.join(original,'app.js'),'utf8');
// Customizable select options receive keyboard focus; leave their keys to the selector.
js=js.replace('event.target.matches("input[type=text], input[type=number], input:not([type]), textarea, select")','event.target.closest("input[type=text], input[type=number], input:not([type]), textarea, select")');
js=js.replace(/const DRUM_PRESETS = \{[\s\S]*?\n\};/,'const DRUM_PRESETS = {};');
js=js.replace('drums: { on: true, volumeDb: -6, pattern: "", steps: emptySteps() }','drums: { on: false, volumeDb: -6, pattern: "", steps: emptySteps() }');
js=js.replace('project.drums = { ...newProjectData().drums, ...(data.drums || {}) };','project.drums = { ...newProjectData().drums, ...(data.drums || {}), on: false };');
js=js.replace('project.drums.steps = structuredClone(DRUM_PRESETS.reptilia);','project.drums.steps = emptySteps();');
js=js.replace('project.drums.pattern = "reptilia";','project.drums.pattern = "";');
js=js.replace('  $("arrangeEmpty").classList.toggle("hidden", clips > 0);','');
js=js.replace('const VERSION = "0.7.0"','const VERSION = "2.5.0"');
js=js.replace('eqOn: true, driveOn:', 'eqOn: true, eqFreq: [...EQ_FREQS], eqQ: Array(7).fill(1), eqEnabled: Array(7).fill(true), eqOutput: 0, compOn: false, compThreshold: -18, compRatio: 3, driveOn:');
js=js.replace('s.drivePre = ctx.createGain();','s.eqOut = ctx.createGain();s.comp=ctx.createDynamicsCompressor();\n  s.drivePre = ctx.createGain();');
js=js.replace('...s.eq, s.drivePre','...s.eq, s.eqOut, s.comp, s.drivePre');
js=js.replace('s.eq.forEach((filter, i) => setParam(filter.gain, fx.eqOn ? fx.eq[i] : 0, ctx, now));',`s.eq.forEach((filter,i)=>{setParam(filter.frequency,clamp((fx.eqFreq||EQ_FREQS)[i],20,Math.min(20000,ctx.sampleRate*0.49)),ctx,now);setParam(filter.Q,clamp((fx.eqQ||Array(7).fill(1))[i],0.2,12),ctx,now);setParam(filter.gain,fx.eqOn&&(fx.eqEnabled||[])[i]!==false?fx.eq[i]:0,ctx,now)});setParam(s.eqOut.gain,dbToGain(fx.eqOn?(fx.eqOutput||0):0),ctx,now);`);
js=js.replace('  // Drive: nunca en voces',`setParam(s.comp.threshold,fx.compOn?(fx.compThreshold??-18):0,ctx,now);setParam(s.comp.ratio,fx.compOn?(fx.compRatio??3):1,ctx,now);setParam(s.comp.knee,fx.compOn?6:0,ctx,now);setParam(s.comp.attack,.015,ctx,now);setParam(s.comp.release,.15,ctx,now);\n  // Drive: nunca en voces`);
// Preview uses actual BiquadFilter responses even while transport is stopped.
let start=js.indexOf('  const strip = A?.strips.get(track.id);',js.indexOf('function drawEq()'));
let end=js.indexOf('  pen.strokeStyle = track.fx.eqOn',start);
js=js.slice(0,start)+`  const filters=previewFilters(track);const mag=new Float32Array(n),phase=new Float32Array(n);total.fill(track.fx.eqOn?(track.fx.eqOutput||0):0);for(const filter of filters){filter.getFrequencyResponse(freqs,mag,phase);for(let i=0;i<n;i++)total[i]+=gainToDb(mag[i]);}\n`+js.slice(end);
// Old smart EQ implementation had unsupported diagnoses. Route all calls through validated proposals.
start=js.indexOf('async function smartEq()');end=js.indexOf('async function autoGainStage()',start);
js=js.slice(0,start)+`async function smartEq(){return desktopSmartEq();}\n\n`+js.slice(end);
js=js.replace('async function autoGainStage() {','async function autoGainStage() {\n  if(T.recording){status("Detén la grabación antes de analizar",true);return;}');
// Persistence returns a result so window closing can detect failures.
js=js.replace('await dbOp("project", "readwrite", (s) => s.put(JSON.stringify(project), "current"));','await dbOp("project", "readwrite", (s) => s.put(JSON.stringify(project), "current"));\n    return true;');
js=js.replace('status(`No se pudo guardar en el navegador (${error?.name || "error"}): exporta la mezcla para no perderla`, true);','status(`No se pudo guardar en este Mac (${error?.name || "error"}): exporta la mezcla para no perderla`, true);\n    return false;');
// Al abrir la sesión no se enciende el micrófono solo. Deshacer y rehacer conservan la E.
js=js.replace('function loadProjectData(data) {','function loadProjectData(data, options) {');
js=js.replace('track.fx = { ...defaultFx(), ...(track.fx || {}) };','track.fx = { ...defaultFx(), ...(track.fx || {}) }; if(!options?.keepMonitor) track.monitor=false;');
js=js.replace('loadProjectData(JSON.parse(step.snap));','loadProjectData(JSON.parse(step.snap), {keepMonitor:true});');
js=js.replace('Capzule Web ${VERSION}','Capsule V${VERSION}').replaceAll('se guarda solo en este navegador','guardado local en este Mac');
js=js.replace('    monitor: false,','    monitor: false, inputChannel: Number(desktopAudio.mono)||0,');
js=js.replace('    const vol = header.querySelector(".track-vol-slider");',`    const inputRow=document.createElement('label');inputRow.className='track-input-row';inputRow.innerHTML='USB / MONO <select aria-label="Entrada mono de '+escapeHtml(track.name)+'">'+inputChoices(track)+'</select>';inputRow.querySelector('select').onchange=event=>setTrackInput(track,Number(event.target.value));header.querySelector('.track-body').appendChild(inputRow);\n    const vol = header.querySelector(".track-vol-slider");`);
// Desktop chooses device + a single mono channel instead of downmixing UM2 inputs.
js=js.replace('audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },','audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount:{ideal:2}, ...(desktopAudio.input?{deviceId:{exact:desktopAudio.input}}:{}) },');
js=js.replace('e.input = e.ctx.createMediaStreamSource(stream);',`e.rawInput=e.ctx.createMediaStreamSource(stream);const count=stream.getAudioTracks()[0]?.getSettings().channelCount || e.rawInput.channelCount || 1;e.inputChannelCount=count;const mono=selectedInputChannel(project.tracks.find(t=>t.arm)||selectedTrack());if(mono>=count){stream.getTracks().forEach(t=>t.stop());throw Error('El dispositivo no ofrece esa entrada mono');}e.inputSplit=e.ctx.createChannelSplitter(count);e.input=e.ctx.createGain();e.rawInput.connect(e.inputSplit);e.recordInputChannel=undefined;e.captureConnected=false;e.monitorRoutes=new Map();`);
js=js.replace('await e.ctx.audioWorklet.addModule("recorder-worklet.js");','if(!e.recorderReady){await e.ctx.audioWorklet.addModule("recorder-worklet.js");e.recorderReady=true;}');
js=js.replace('  A.input.disconnect();\n  A.input = null;', '  A.input.disconnect();\n  A.rawInput?.disconnect();A.inputSplit?.disconnect();A.recNode?.disconnect();\n  A.input = null;');
js=js.replace('status(error?.name === "NotAllowedError" ? "El navegador no dio permiso para la entrada de audio" : "No se pudo abrir la entrada de audio", true);','e.stream?.getTracks().forEach(t=>t.stop());e.input=null;status(error?.name === "NotAllowedError" ? "Permite el micrófono para Capzule en Ajustes del Sistema → Privacidad" : `No se pudo abrir la entrada: ${error.message}`, true);');
js=js.replace('function renderRack()','function renderRackBase()').replace('function buildEqSliders()','function legacyBuildEqSliders()').replace('async function smartEq(){return desktopSmartEq();}','async function legacySmartEq(){return desktopSmartEq();}');
js=js.replace('  e.delayIn.connect(e.delay);\n  e.delay.connect(e.delayTone);\n  e.delayTone.connect(e.feedback);\n  e.feedback.connect(e.delay);\n  e.delayTone.connect(e.master);\n  e.verbIn = ctx.createGain();\n  e.verb = ctx.createConvolver();\n  e.verbIn.connect(e.verb);\n  e.verb.connect(e.master);',`  e.delay.connect(e.delayTone);\n  e.delayTone.connect(e.feedback);\n  e.feedback.connect(e.delay);\n  e.verbIn = ctx.createGain();\n  e.verb = ctx.createConvolver();\n  if (!live) {\n    e.delayIn.connect(e.delay);\n    e.delayTone.connect(e.master);\n    e.verbIn.connect(e.verb);\n    e.verb.connect(e.master);\n  } else {\n    e.delayWired = false;\n    e.verbWired = false;\n  }`);
js=js.replace('e.meterL.fftSize = e.meterR.fftSize = 1024;','e.meterL.fftSize = e.meterR.fftSize = 512;');
js=js.replace('s.shaper.oversample = "4x";','s.shaper.oversample = "none";');
js=js.replace('    s.meter.fftSize = 512;','    s.meter.fftSize = 256;');
js=js.replace('  s.shaper.curve = drive ? driveCurve(fx.drive) : null;','  s.shaper.curve = drive ? driveCurve(fx.drive) : null;\n  const wantOs = drive ? "2x" : "none";\n  if (s.shaper.oversample !== wantOs) s.shaper.oversample = wantOs;');
js=js.replace(`  const size = 0.5 + sp.size * 2.5;\n  if (!e.verbSize || Math.abs(e.verbSize - size) > 0.2) {\n    e.verb.buffer = makeImpulse(ctx, size);\n    e.verbSize = size;\n  }\n  setParam(e.master.gain, dbToGain(project.masterDb), ctx, now);`,`  const size = 0.5 + sp.size * 2.5;\n  if (e.live) {\n    const needVerb = project.tracks.some((t) => audible(t) && (t.fx?.reverbSend || 0) > 0.001);\n    if (!needVerb) {\n      if (e.verbWired) { try { e.verbIn.disconnect(e.verb); e.verb.disconnect(); } catch {} e.verbWired = false; }\n    } else {\n      if (!e.verbSize || Math.abs(e.verbSize - size) > 0.2) { e.verb.buffer = makeImpulse(ctx, size); e.verbSize = size; }\n      if (!e.verbWired) { e.verbIn.connect(e.verb); e.verb.connect(e.master); e.verbWired = true; }\n    }\n    const needDelay = project.tracks.some((t) => audible(t) && (t.fx?.delaySend || 0) > 0.001);\n    if (!needDelay) {\n      if (e.delayWired) { try { e.delayIn.disconnect(e.delay); e.delayTone.disconnect(e.master); } catch {} e.delayWired = false; }\n    } else if (!e.delayWired) {\n      e.delayIn.connect(e.delay); e.delayTone.connect(e.master); e.delayWired = true;\n    }\n  } else if (!e.verbSize || Math.abs(e.verbSize - size) > 0.2) {\n    e.verb.buffer = makeImpulse(ctx, size);\n    e.verbSize = size;\n  }\n  setParam(e.master.gain, dbToGain(project.masterDb), ctx, now);`);
js=js.replace('const t0 = startTime ?? e.ctx.currentTime + 0.05;','const t0 = startTime ?? e.ctx.currentTime + 0.012;');
js=js.replace('A = buildEngine(ctx, true);','A = buildEngine(ctx, true); if(desktopAudio.output && ctx.setSinkId)ctx.setSinkId(desktopAudio.output).catch(error=>status(`Salida no disponible: ${error.message}`,true));');
js=js.replace('button.addEventListener("click", (event) => {\n        event.stopPropagation();','button.addEventListener("click", async (event) => {\n        event.stopPropagation();').replace('if (track.monitor && !A?.input) ensureInput();','if(track.monitor && !A?.input && !await ensureInput())track.monitor=false;');
{const from=js.indexOf('function routeInput()'),to=js.indexOf('function latencySeconds()',from);js=js.slice(0,from)+`function routeInput(){return desktopRouteInput();}\n\n`+js.slice(to);}
html=html.replace('title="Activar la entrada (micrófono o interfaz)"','title="Escuchar / dejar de escuchar la entrada de la pista seleccionada"');
// Centralize monitoring activation instead of only opening the microphone stream.
{const from=js.indexOf('async function ensureInput()'),to=js.indexOf('function stopInput()',from);if(from<0||to<0)throw Error('No se encontró la entrada de audio');js=js.slice(0,from)+fs.readFileSync(resolveSrc('audio-input.js'),'utf8')+'\n'+js.slice(to);}
js=js.replace('track.monitor = !track.monitor;\n          if(track.monitor && !A?.input && !await ensureInput())track.monitor=false;','await desktopToggleMonitor(track);return;');
js=js.replace('$("btnLiveMic").addEventListener("click", () => (A?.input ? stopInput() : ensureInput()));','$("btnLiveMic").addEventListener("click", () => desktopToggleMonitor());');
js=js.replace('A.rawInput?.disconnect();A.inputSplit?.disconnect();A.recNode?.disconnect();','A.rawInput?.disconnect();A.inputSplit?.disconnect();A.recNode?.disconnect();A.inputSilence?.disconnect();if(typeof teardownDesktopInput==="function")teardownDesktopInput(A);');
// Remove the legacy preset catalogue, leaving user steps and imported MIDI intact.
js=js.replace('project.drums.steps = structuredClone(DRUM_PRESETS.reptilia);','project.drums.steps = emptySteps();').replace('project.drums.pattern = "reptilia";','project.drums.pattern = "";');
html=html.replace(/(<select[^>]*id="drumPatternSelect"[^>]*>)[\s\S]*?<\/select>/,'$1<option value="">Patrón propio</option></select>');
// Desktop profile: no server authentication, no impersonation of web sessions.
start=js.indexOf('async function logout()');
js=js.slice(0,start)+`async function logout(){const ok=await saveNow();if(ok)status('Sesión guardada en este Mac');}\n`+fs.readFileSync(resolveSrc('renderer-extra.js'),'utf8');
({html,js}=require('./sidebar.cjs')(html,js));copyToUi('sidebar.js',ui);
({html,js}=require('./channel.cjs')({html,js}));copyToUi('channel.js',ui);
html=require('./capa.cjs')(html,ui);
html=require('./mixer.cjs')(html,ui);
html=require('./score.cjs')(html,ui);
({html,js}=require('./rig.cjs')(html,js,ui));
({html,js}=require('./clips.cjs')(html,js,ui));
copyToUi('features.js',ui);fs.copyFileSync(path.join(original,'recorder-worklet.js'),path.join(ui,'recorder-worklet.js'));fs.writeFileSync(path.join(ui,'index.html'),html);fs.writeFileSync(path.join(ui,'app.js'),js);

for(const file of ["capzule-ia.js","capzule-ia.css"])copyToUi(file,ui);
{const target=path.join(ui,"index.html");let page=fs.readFileSync(target,"utf8");page=page.replace("</head>",'<link rel="stylesheet" href="capzule-ia.css"></head>').replace("</body>",'<script src="capzule-ia.js"></script></body>');fs.writeFileSync(target,page);}

for(const file of ["videolyrics-core.js","videolyrics.js","videolyrics.css"])copyToUi(file,ui);
{const target=path.join(ui,"index.html");let page=fs.readFileSync(target,"utf8");page=page.replace("</head>",'<link rel="stylesheet" href="videolyrics.css"></head>').replace("</body>",'<script src="videolyrics-core.js"></script><script src="videolyrics.js"></script></body>');fs.writeFileSync(target,page);}

const fontDir=path.join(__dirname,'..','assets','fonts'),fontUi=path.join(ui,'assets','fonts');
fs.mkdirSync(fontUi,{recursive:true});
for(const file of fs.readdirSync(fontDir))if(/\.(woff2|ttf|txt)$/.test(file))fs.copyFileSync(path.join(fontDir,file),path.join(fontUi,file));
if(fs.existsSync(path.join(original,'assets','icon.png')))fs.copyFileSync(path.join(original,'assets','icon.png'),path.join(ui,'assets','icon.png'));

const ampsDir=path.join(__dirname,'..','assets','amps'),ampsUi=path.join(ui,'assets','amps');
if(fs.existsSync(ampsDir)){
  fs.mkdirSync(ampsUi,{recursive:true});
  for(const file of fs.readdirSync(ampsDir))fs.copyFileSync(path.join(ampsDir,file),path.join(ampsUi,file));
}
const pedalsDir=path.join(__dirname,'..','assets','pedals'),pedalsUi=path.join(ui,'assets','pedals');
if(fs.existsSync(pedalsDir)){
  fs.mkdirSync(pedalsUi,{recursive:true});
  for(const file of fs.readdirSync(pedalsDir))if(/\.(png|txt)$/i.test(file))fs.copyFileSync(path.join(pedalsDir,file),path.join(pedalsUi,file));
}
for(const file of ['live-core.js','live.js','live.css'])copyToUi(file,ui);
{const target=path.join(ui,'index.html');let page=fs.readFileSync(target,'utf8');page=page.replace('</head>','<link rel="stylesheet" href="live.css"></head>').replace('</body>','<script src="live-core.js"></script><script src="live.js"></script></body>');fs.writeFileSync(target,page);}
// Archivo → Abrir recientes: va al final para envolver la importación ya ampliada por media.js.
copyToUi('recent.js',ui);
{const target=path.join(ui,'index.html');let page=fs.readFileSync(target,'utf8');page=page.replace('</body>','<script src="recent.js"></script></body>');fs.writeFileSync(target,page);}


fs.copyFileSync(path.join(original,'desktop.css'),path.join(ui,'desktop.css'));
fs.copyFileSync(path.join(original,'styles.css'),path.join(ui,'styles.css'));
copyToUi('typography.css',ui);
{const target=path.join(ui,'index.html');let page=fs.readFileSync(target,'utf8').replace('</head>','<link rel="stylesheet" href="typography.css"></head>');page=page.replace('<link rel="stylesheet" href="themes.css">','');page=page.replace('</head>','<link rel="stylesheet" href="themes.css"></head>');fs.writeFileSync(target,page);}
