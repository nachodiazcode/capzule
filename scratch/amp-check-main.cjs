// Diagnóstico temporal: renderiza una señal a través de la cadena de efectos con amplificador
// usando OfflineAudioContext dentro de la app real, y reporta niveles por etapa.
'use strict';
const { app, BrowserWindow, protocol, session } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const ROOT = path.join(__dirname, '..', 'ui');
const ORIGIN = 'capzule://studio';
app.setPath('userData', path.join(app.getPath('temp'), 'capzule-amp-check'));
app.setName('Capzule Amp Check');
protocol.registerSchemesAsPrivileged([{ scheme: 'capzule', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);
function contentType(file) {
  if (file.endsWith('.js')) return 'text/javascript';
  if (file.endsWith('.css')) return 'text/css';
  if (file.endsWith('.png')) return 'image/png';
  if (file.endsWith('.woff2')) return 'font/woff2';
  if (file.endsWith('.ttf')) return 'font/ttf';
  return 'text/html';
}
app.whenReady().then(async () => {
  protocol.handle('capzule', async request => {
    const url = new URL(request.url);
    const file = decodeURIComponent(url.pathname).replace(/^\//, '') || 'index.html';
    if (url.host !== 'studio') return new Response('Not found', { status: 404 });
    try {
      const bytes = await fs.readFile(path.join(ROOT, file));
      return new Response(bytes, { headers: { 'Content-Type': contentType(file), 'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self'; worker-src 'self'; connect-src 'self' blob:; object-src 'none'" } });
    } catch { return new Response('Not found', { status: 404 }); }
  });
  const ses = session.defaultSession;
  ses.setPermissionCheckHandler(() => false);
  ses.setPermissionRequestHandler((_c, _p, cb) => cb(false));
  const win = new BrowserWindow({ show: false, webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true } });
  win.webContents.on('console-message', (_e, level, message, line, sourceId) => {
    console.log(`[renderer:${level}] ${message} (${path.basename(sourceId || '')}:${line})`);
  });
  const watchdog = setTimeout(() => { console.error('AMP_CHECK timeout'); app.exit(1); }, 90000); watchdog.unref();
  try {
    await win.loadURL(ORIGIN + '/');
    const result = await win.webContents.executeJavaScript(`(async()=>{
      await desktopReady;
      const rate=48000,len=rate; // 1 s
      const make=()=>{const ctx=new OfflineAudioContext(2,len,rate);return ctx};
      const sine=ctx=>{const b=ctx.createBuffer(1,len,rate),d=b.getChannelData(0);for(let i=0;i<len;i++)d[i]=Math.sin(i*2*Math.PI*220/rate)*0.2;return b};
      const rms=b=>{const d=b.getChannelData(0);let s=0;for(let i=0;i<d.length;i++)s+=d[i]*d[i];return 20*Math.log10(Math.sqrt(s/d.length)+1e-12)};
      const render=async rig=>{
        const ctx=make();
        const track=JSON.parse(JSON.stringify(project.tracks[0]));
        track.id='ampcheck';track.mute=false;track.volumeDb=0;track.pan=0;
        track.fx.rig=rig;
        const strip=buildStrip({ctx,live:false,master:ctx.destination,delayIn:ctx.createGain(),verbIn:ctx.createGain()},track);
        const src=ctx.createBufferSource();src.buffer=sine(ctx);src.connect(strip.input);src.start();
        const out=await ctx.startRendering();
        return rms(out);
      };
      const report={};
      report.sinRig=await render(null);
      const rig=CapzuleRig.preset('crunch'); // amplificador crunch + gabinete
      rig.on=true;
      report.withAmp=await render(rig);
      // etapa por etapa: solo amp, sin cab ni racks
      const soloAmp=CapzuleRig.emptyRig('guitar');soloAmp.on=true;
      soloAmp.cab.on=false;soloAmp.racks=[null,null];
      report.ampOnly=await render(soloAmp);
      const onlyCab=CapzuleRig.emptyRig('guitar');onlyCab.on=true;onlyCab.amp.on=false;onlyCab.racks=[null,null];
      report.cabOnly=await render(onlyCab);
      // probar todos los modelos de ampli
      report.byAmp={};
      for(const kind of CapzuleRig.gearFor(CapzuleRig.AMPS,'guitar')){
        const r=CapzuleRig.emptyRig('guitar');r.on=true;r.amp=CapzuleRig.makeBlock('amp',kind);r.cab.on=false;r.racks=[null,null];
        try{report.byAmp[kind]=await render(r)}catch(e){report.byAmp[kind]='ERROR: '+e.message}
      }
      // Flujo real de UI: pista nueva sin rig → abrir Amplificadores → clic en una baldosa de amp
      const t2=makeTrack('Prueba amps');project.tracks.push(t2);ui.selTrack=project.tracks.length-1;
      RigUI.openAmps();
      const state1=RigUI.state().rig;
      report.uiFlow={rigOnTrasAbrir:state1?.on,ampOnTrasAbrir:state1?.amp?.on,cabOnTrasAbrir:state1?.cab?.on};
      const tiles=[...document.querySelectorAll('#rigCatalog .rig-tile')];
      report.uiFlow.baldosas=tiles.length;
      tiles[4]?.click(); // p.ej. crunch
      const state2=RigUI.state().rig;
      report.uiFlow.ampKindTrasClic=state2?.amp?.kind;
      report.uiFlow.ampOnTrasClic=state2?.amp?.on;
      report.uiFlow.cabOnTrasClic=state2?.cab?.on;
      report.uiFlow.nivelTrasClic=state2?await render(JSON.parse(JSON.stringify(state2))):null;
      const power=document.querySelector('.power-sw');
      report.uiFlow.hayBotonPower=!!power;
      if(power){power.click();const state3=RigUI.state().rig;report.uiFlow.ampOnTrasPower=state3?.amp?.on;report.uiFlow.nivelTrasPower=state3?await render(JSON.parse(JSON.stringify(state3))):null}
      document.getElementById('rigDialog')?.close();
      project.tracks.pop();ui.selTrack=0;
      // Matriz Super-Sonic: vintage y burn en varios niveles
      report.supersonic={};
      const ss=(label,mods)=>{const r=CapzuleRig.emptyRig('guitar');r.amp=CapzuleRig.makeBlock('amp','supersonic',mods);r.cab.on=false;r.racks=[null,null];return render(r).then(v=>report.supersonic[label]=v)};
      await ss('vintage@5',{});await ss('vintage@10',{vintageVolume:10});await ss('vintage@2',{vintageVolume:2});
      await ss('burn@5/5',{channel:1,gain:5,gain2:5,master:5});await ss('burn@10/10/10',{channel:1,gain:10,gain2:10,master:10});
      return report;
    })()`, true);
    console.log('AMP_CHECK_RESULT ' + JSON.stringify(result, null, 1));
    app.exit(0);
  } catch (error) {
    console.error('AMP_CHECK_FAILED', error);
    app.exit(1);
  }
});
