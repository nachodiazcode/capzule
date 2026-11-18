const {packager}=require('@electron/packager');
const {execFileSync}=require('node:child_process');
const path=require('node:path');const os=require('node:os');
packager({dir:path.join(__dirname,'..'),out:process.env.CAPZULE_OUTPUT || path.join(os.tmpdir(),'CapzuleDesktopBuild'),name:'Capsule',platform:'darwin',arch:'arm64',appBundleId:'cl.capzule.desktop',appVersion:'2.5.0',overwrite:true,prune:true,icon:path.join(__dirname,'..','assets','Capzule'),ignore:[/^\/dist($|\/)/,/^\/test($|\/)/,/^\/scripts\/(?!stems-engine\.sh$)/],extendInfo:{CFBundleName:'Capsule',CFBundleDisplayName:'Capsule',NSMicrophoneUsageDescription:'Capsule necesita el micrófono o tu interfaz de audio para escuchar y grabar instrumentos.',NSCameraUsageDescription:'Capsule usa la cámara del iPhone o del Mac para grabar el cover en Live Session.',NSAudioCaptureUsageDescription:'Capsule graba el sonido que está sonando en este Mac para el cover.',NSHumanReadableCopyright:'Capsule V2.5.0 — estudio local',LSMinimumSystemVersion:'12.0'}}).then(paths=>{
 if(process.platform==='darwin'){
  for(const dir of paths){
   const appPath=path.join(dir,'Capsule.app');
   execFileSync('codesign',['--force','--deep','--sign','-',appPath],{stdio:'ignore'});
  }
 }
 console.log(paths.join('\n'));
}).catch(error=>{console.error(error);process.exit(1)});
