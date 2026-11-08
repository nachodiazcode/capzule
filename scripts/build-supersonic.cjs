'use strict';
const { spawnSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.join(__dirname, '..');
const source = path.join(root, 'src', 'models', 'supersonic-dsp.cpp');
const sdk = process.env.WASI_SDK_PATH;
const compiler = process.env.CAPZULE_WASM_CXX || (sdk ? path.join(sdk, 'bin', 'clang++') : 'clang++');
const linker = process.env.CAPZULE_WASM_LD || (sdk ? path.join(sdk, 'bin', 'wasm-ld') : 'wasm-ld');
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'capzule-supersonic-'));
const object = path.join(temporary, 'supersonic.o');
const wasm = path.join(temporary, 'supersonic.wasm');
const exportNames = [
  'capzule_init', 'capzule_input', 'capzule_output', 'capzule_controls',
  'capzule_max_frames', 'capzule_configure', 'capzule_process',
];

function run(command, args) {
  const result = spawnSync(command, args, { stdio: 'inherit' });
  if (result.error) throw Error(`No se pudo ejecutar ${command}: ${result.error.message}`);
  if (result.status !== 0) throw Error(`${command} terminó con código ${result.status}`);
}

function unsignedLeb128(value) {
  const bytes = [];
  do {
    let byte = value & 0x7f;
    value >>>= 7;
    if (value) byte |= 0x80;
    bytes.push(byte);
  } while (value);
  return Buffer.from(bytes);
}

try {
  run(compiler, [
    '--target=wasm32', '-std=c++17', '-O3', '-Wall', '-Wextra', '-Werror',
    '-ffreestanding', '-fno-exceptions', '-fno-rtti', '-fno-builtin',
    '-c', source, '-o', object,
  ]);
  run(linker, [
    '--no-entry', '--strip-all', '--export-memory', '--initial-memory=262144',
    '--max-memory=262144', ...exportNames.map(name => `--export=${name}`), object, '-o', wasm,
  ]);
  const name = Buffer.from('capzule-source-sha256');
  const hash = crypto.createHash('sha256').update(fs.readFileSync(source)).digest();
  const section = Buffer.concat([unsignedLeb128(name.length), name, hash]);
  const result = Buffer.concat([fs.readFileSync(wasm), Buffer.from([0]), unsignedLeb128(section.length), section]);
  for (const destination of [
    path.join(root, 'src', 'models', 'supersonic-dsp.wasm'),
    path.join(root, 'ui', 'supersonic-dsp.wasm'),
  ]) fs.writeFileSync(destination, result);
  console.log(`Super-Sonic: ${result.length} bytes de WebAssembly generados`);
} catch (error) {
  console.error(`No se pudo compilar el Super-Sonic: ${error.message}`);
  process.exitCode = 1;
} finally {
  for (const file of [object, wasm]) if (fs.existsSync(file)) fs.unlinkSync(file);
  fs.rmdirSync(temporary);
}
