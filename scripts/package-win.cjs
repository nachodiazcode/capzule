// Empaqueta Capzule Desktop para Windows (x64) y lo comprime en un .zip listo para copiar a un PC.
// Uso: node scripts/package-win.cjs  (salida en dist/ o en CAPZULE_OUTPUT)
const {packager}=require('@electron/packager');
const path=require('node:path');
const out=process.env.CAPZULE_OUTPUT||path.join(__dirname,'..','dist');
packager({
 dir:path.join(__dirname,'..'),out,name:'Capzule Desktop',executableName:'Capzule',platform:'win32',arch:'x64',
 appVersion:'2.1.4',overwrite:true,prune:true,
 icon:path.join(__dirname,'..','assets','Capzule.ico'),
 ignore:[/^\/dist($|\/)/,/^\/test($|\/)/,/^\/scripts\/(?!stems-engine\.sh$)/]
}).then(paths=>console.log(paths.join('\n'))).catch(error=>{console.error(error);process.exit(1)});
