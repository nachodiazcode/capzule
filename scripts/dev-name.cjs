'use strict';
// En desarrollo macOS muestra el nombre del paquete de Electron («Electron») en la barra de menús.
// Lo renombra a «Capzule» y vuelve a firmar ad hoc (la firma original también es ad hoc). Idempotente.
const {execFileSync}=require('node:child_process'),path=require('node:path'),fs=require('node:fs');
if(process.platform!=='darwin')process.exit(0);
const app=path.join(__dirname,'..','node_modules','electron','dist','Electron.app'),plist=path.join(app,'Contents','Info.plist');
if(!fs.existsSync(plist))process.exit(0);
const buddy=(...cmd)=>execFileSync('/usr/libexec/PlistBuddy',cmd.flatMap(c=>['-c',c]).concat(plist),{encoding:'utf8'}).trim();
if(buddy('Print :CFBundleName')==='Capsule')process.exit(0);
buddy('Set :CFBundleName Capsule','Set :CFBundleDisplayName Capsule');
execFileSync('codesign',['--force','--deep','--sign','-',app],{stdio:'ignore'});
console.log('Electron de desarrollo renombrado a «Capsule».');
