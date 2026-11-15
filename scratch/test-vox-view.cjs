const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 1300,
    height: 860,
    show: false,
    webPreferences: { nodeIntegration: true, contextIsolation: false }
  });

  await win.loadFile(path.join(__dirname, '../ui/index.html'));

  const info = await win.webContents.executeJavaScript(`
    new Promise(resolve => {
      openRig();
      setTimeout(() => {
        const sel = document.querySelector('.amp-model-select');
        if (sel) {
          sel.value = 'voxac30';
          sel.dispatchEvent(new Event('change'));
        }
        setTimeout(() => {
          const sections = Array.from(document.querySelectorAll('.vox-faceplate-burgundy > div')).map(el => ({
            cls: el.className,
            w: el.offsetWidth,
            h: el.offsetHeight,
            knobs: el.querySelectorAll('.rig-knob').length
          }));
          resolve(sections);
        }, 500);
      }, 500);
    });
  `);

  console.log('Sections Info:', info);

  const img = await win.capturePage();
  fs.writeFileSync(path.join(__dirname, 'final-vox-photoreal.png'), img.toPNG());
  console.log('Saved scratch/final-vox-photoreal.png');

  app.quit();
});
