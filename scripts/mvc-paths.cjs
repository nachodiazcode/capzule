'use strict';
const fs = require('node:fs');
const path = require('node:path');

function resolveSrc(file) {
  const root = path.join(__dirname, '..');
  const candidates = [
    path.join(root, 'src', 'models', file),
    path.join(root, 'src', 'views', file),
    path.join(root, 'src', 'controllers', file),
    path.join(root, 'src', file)
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return path.join(root, 'src', file);
}

function copyToUi(file, uiDir) {
  const src = resolveSrc(file);
  const dest = path.join(uiDir, file);
  fs.copyFileSync(src, dest);
}

module.exports = { resolveSrc, copyToUi };
