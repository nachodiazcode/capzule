// Reproducible desktop adaptation; base remains an exact public snapshot.
const fs=require('node:fs'),path=require('node:path');
const {resolveSrc,copyToUi}=require('./mvc-paths.cjs');
const ui=path.join(__dirname,'..','ui'),original=path.join(__dirname,'..','base');
let html=fs.readFileSync(path.join(original,'index.html'),'utf8');
html=html.replace(/<!-- This site is hosted on Netlify[\s\S]*?-->/,'').replace(/<script async src="\/\.netlify[\s\S]*?<\/script>/,'');
html=html.replace('Capzule Web 0.7.0 — Guitar DAW','Capzule Desktop 0.8.5').replace('<link rel="stylesheet" href="desktop.css">','<link rel="stylesheet" href="desktop.css"><link rel="stylesheet" href="desktop-extra.css">');
html=html.replace('<script src="app.js">','<script src="analysis-core.js"></script><script src="app.js">');
html=html.replace('Capzule Web 0.7.0 · se guarda solo en este navegador','Capzule Desktop 0.8.5 · guardado local en este Mac').replace('title="Cerrar sesión">Salir','title="Guardar la sesión en este Mac">Guardar');
html=html.replace('PRISMA EQ · 7 BANDAS','PRISMA EQ · PARAMÉTRICO').replace('✨ EQ INTELIGENTE','ANALIZAR Y PROPONER');
html=html.replace('<div class="prisma-sliders-row" id="eqSliders"></div>',`<div class="prisma-sliders-row" id="eqSliders"></div><div class="desktop-eq-actions"><label>Salida EQ <input id="eqOutputGain" type="range" min="-12" max="12" step="0.1" value="0"><span id="eqOutputValue">0.0 dB</span></label><button id="eqReset">Restablecer EQ</button></div>
<div class="desktop-assistant"><h4>ASISTENTE LOCAL · DSP + REGLAS</h4><p>Sin proveedor de IA conectado · nada sale de este Mac.</p><label>Aplicación del EQ <select id="assistantPurpose"><option value="auto">Según el objetivo</option><option value="corrective">Correctiva · revisar excesos</option><option value="tonal">Tonal · dar carácter</option></select></label><p class="channel-help">Correctiva: revisa posibles problemas. Tonal: elige brillo, cuerpo o suavidad. Compara siempre dentro de la mezcla.</p><label>Instrumento para el balance <select id="assistantRole"><option value="general">Elegir instrumento…</option><option value="kick">Bombo</option><option value="drums">Batería y percusión</option><option value="lead">Voz principal</option><option value="backing">Coros y dobles</option><option value="bass">Bajo</option><option value="acoustic">Guitarra acústica</option><option value="electric">Guitarra eléctrica</option></select></label><button type="button" id="assistantBalance">Guía de balance antes del EQ</button><textarea id="assistantGoal" rows="2" placeholder="Ej. Más brillo, pero sin agudos molestos"></textarea><div><select id="assistantMode"><option value="proposal">Mostrar propuesta</option><option value="explicit">Aplicar por instrucción explícita</option><option value="manual">Manual</option></select><button id="assistantAnalyze">Analizar y proponer</button></div><p>Alcance: pista seleccionada. Ctrl/⌘Z deshace. No incluye comparación A/B igualada.</p></div>`);
html=html.replace('<button id="btnLiveMic"', '<button id="desktopAudio" class="btn" title="Elegir interfaz de audio">Audio…</button><button id="btnLiveMic"');
html=html.replace('</body>',`<dialog id="desktopAudioDialog"><h3>Dispositivos de audio</h3><label>Entrada <select id="desktopInput"></select></label><label>Canal mono <select id="desktopMono"><option value="0">Entrada 1</option><option value="1">Entrada 2</option></select></label><label>Salida <select id="desktopOutput"></select></label><p id="desktopAudioInfo"></p><p>Direct Monitor de la UM2 es físico. E activa la escucha por software, sin Play ni R.</p><button id="desktopAudioApply">Aplicar</button><button id="desktopAudioClose">Cerrar</button></dialog></body>`);
html=html.replace('<footer class="console-footer">',`<section id="desktopPedalboard"><div class="pedalboard-toolbar"><strong>PEDALERA</strong><label>Pista <select id="pedalTrack"></select></label><label>USB / entrada mono <select id="pedalInput"></select></label><span id="pedalTarget"></span><button id="pedalHide" title="Ocultar pedalera · ⌘⇧P">Ocultar</button></div><div id="pedalCards"></div></section><footer class="console-footer">`);
html=html.replace('<button id="desktopAudioApply">','<button id="desktopAudioRefresh">Autorizar micrófono y actualizar</button><button id="desktopAudioApply">');
html=html.replace('<script src="app.js">','<script src="features.js"></script><script src="app.js">').replaceAll('Capzule Web 0.7.0','Capzule Desktop 0.8.5');
html=html.replace(/<div id="arrangeEmpty"[^>]*>[\s\S]*?<\/div>/,'');
html=require('./transport.cjs')(html);
const audioDialog=html.match(/<dialog id="desktopAudioDialog">[\s\S]*?<\/dialog>/)[0];html=html.replace(audioDialog,'').replace('<script src="analysis-core.js">',audioDialog+'<script src="analysis-core.js">');
let js=fs.readFileSync(path.join(original,'app.js'),'utf8');
js=js.replace('  $("arrangeEmpty").classList.toggle("hidden", clips > 0);','');
js=js.replace('const VERSION = "0.7.0"','const VERSION = "0.8.5"');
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
// Clear remembered live monitoring; opening a session never opens microphone automatically.
js=js.replace('track.fx = { ...defaultFx(), ...(track.fx || {}) };','track.fx = { ...defaultFx(), ...(track.fx || {}) }; track.monitor=false;');
js=js.replace('Capzule Web ${VERSION}','Capzule Desktop ${VERSION}').replaceAll('se guarda solo en este navegador','guardado local en este Mac');
js=js.replace('    monitor: false,','    monitor: false, inputChannel: Number(desktopAudio.mono)||0,');
js=js.replace('    const vol = header.querySelector(".track-vol-slider");',`    const inputRow=document.createElement('label');inputRow.className='track-input-row';inputRow.innerHTML='USB / MONO <select aria-label="Entrada mono de '+escapeHtml(track.name)+'">'+inputChoices(track)+'</select>';inputRow.querySelector('select').onchange=event=>setTrackInput(track,Number(event.target.value));header.querySelector('.track-body').appendChild(inputRow);\n    const vol = header.querySelector(".track-vol-slider");`);
// Desktop chooses device + a single mono channel instead of downmixing UM2 inputs.
js=js.replace('audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },','audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount:{ideal:2}, ...(desktopAudio.input?{deviceId:{exact:desktopAudio.input}}:{}) },');
js=js.replace('e.input = e.ctx.createMediaStreamSource(stream);',`e.rawInput=e.ctx.createMediaStreamSource(stream);const count=stream.getAudioTracks()[0]?.getSettings().channelCount || e.rawInput.channelCount || 1;e.inputChannelCount=count;const mono=selectedInputChannel(project.tracks.find(t=>t.arm)||selectedTrack());if(mono>=count){stream.getTracks().forEach(t=>t.stop());throw Error('El dispositivo no ofrece esa entrada mono');}e.inputSplit=e.ctx.createChannelSplitter(count);e.input=e.ctx.createGain();e.rawInput.connect(e.inputSplit);e.recordInputChannel=undefined;e.captureConnected=false;e.monitorRoutes=new Map();`);
js=js.replace('await e.ctx.audioWorklet.addModule("recorder-worklet.js");','if(!e.recorderReady){await e.ctx.audioWorklet.addModule("recorder-worklet.js");e.recorderReady=true;}');
js=js.replace('  A.input.disconnect();\n  A.input = null;', '  A.input.disconnect();\n  A.rawInput?.disconnect();A.inputSplit?.disconnect();A.recNode?.disconnect();\n  A.input = null;');
js=js.replace('status(error?.name === "NotAllowedError" ? "El navegador no dio permiso para la entrada de audio" : "No se pudo abrir la entrada de audio", true);','e.stream?.getTracks().forEach(t=>t.stop());e.input=null;status(error?.name === "NotAllowedError" ? "Permite el micrófono para Capzule en Ajustes del Sistema → Privacidad" : `No se pudo abrir la entrada: ${error.message}`, true);');
js=js.replace('function renderRack()','function renderRackBase()').replace('function buildEqSliders()','function legacyBuildEqSliders()').replace('async function smartEq(){return desktopSmartEq();}','async function legacySmartEq(){return desktopSmartEq();}');
js=js.replace('A = buildEngine(ctx, true);','A = buildEngine(ctx, true); if(desktopAudio.output && ctx.setSinkId)ctx.setSinkId(desktopAudio.output).catch(error=>status(`Salida no disponible: ${error.message}`,true));');
js=js.replace('button.addEventListener("click", (event) => {\n        event.stopPropagation();','button.addEventListener("click", async (event) => {\n        event.stopPropagation();').replace('if (track.monitor && !A?.input) ensureInput();','if(track.monitor && !A?.input && !await ensureInput())track.monitor=false;');
{const from=js.indexOf('function routeInput()'),to=js.indexOf('function latencySeconds()',from);js=js.slice(0,from)+`function routeInput(){return desktopRouteInput();}\n\n`+js.slice(to);}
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
copyToUi('features.js',ui);fs.writeFileSync(path.join(ui,'index.html'),html);fs.writeFileSync(path.join(ui,'app.js'),js);

for(const file of ["capzule-ia.js","capzule-ia.css"])copyToUi(file,ui);
{const target=path.join(ui,"index.html");let page=fs.readFileSync(target,"utf8");page=page.replace("</head>",'<link rel="stylesheet" href="capzule-ia.css"></head>').replace("</body>",'<script src="capzule-ia.js"></script></body>');fs.writeFileSync(target,page);}

for(const file of ["videolyrics-core.js","videolyrics.js","videolyrics.css"])copyToUi(file,ui);
{const target=path.join(ui,"index.html");let page=fs.readFileSync(target,"utf8");page=page.replace("</head>",'<link rel="stylesheet" href="videolyrics.css"></head>').replace("</body>",'<script src="videolyrics-core.js"></script><script src="videolyrics.js"></script></body>');fs.writeFileSync(target,page);}

const fontDir=path.join(__dirname,'..','assets','fonts'),fontUi=path.join(ui,'assets','fonts');
fs.mkdirSync(fontUi,{recursive:true});
for(const file of fs.readdirSync(fontDir))if(file.endsWith('.woff2'))fs.copyFileSync(path.join(fontDir,file),path.join(fontUi,file));
for(const file of ['live-core.js','live.js','live.css'])copyToUi(file,ui);
{const target=path.join(ui,'index.html');let page=fs.readFileSync(target,'utf8');page=page.replace('</head>','<link rel="stylesheet" href="live.css"></head>').replace('</body>','<script src="live-core.js"></script><script src="live.js"></script></body>');fs.writeFileSync(target,page);}

