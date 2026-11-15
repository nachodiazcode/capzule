const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 1280,
    height: 850,
    show: false,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false
    }
  });

  const indexPath = path.join(__dirname, '../ui/index.html');
  await win.loadFile(indexPath);

  await win.webContents.executeJavaScript(`
    new Promise(resolve => {
      // Select guitar track if available, or set instrument to guitar
      if (typeof openRig === 'function') openRig();
      else document.getElementById('rigDialog')?.show();
      setTimeout(resolve, 800);
    });
  `);

  // Capture Marshall Dookie
  let img = await win.capturePage();
  fs.writeFileSync(path.join(__dirname, 'preview-dookie.png'), img.toPNG());
  console.log('Saved preview-dookie.png');

  // Switch to Slash
  await win.webContents.executeJavaScript(`
    new Promise(resolve => {
      const sel = document.querySelector('.amp-model-select');
      if (sel) {
        sel.value = 'brit100';
        sel.dispatchEvent(new Event('change'));
      }
      setTimeout(resolve, 500);
    });
  `);
  img = await win.capturePage();
  fs.writeFileSync(path.join(__dirname, 'preview-slash.png'), img.toPNG());
  console.log('Saved preview-slash.png');

  // Switch to Vox
  await win.webContents.executeJavaScript(`
    new Promise(resolve => {
      const sel = document.querySelector('.amp-model-select');
      if (sel) {
        sel.value = 'voxac30';
        sel.dispatchEvent(new Event('change'));
      }
      setTimeout(resolve, 500);
    });
  `);
  img = await win.capturePage();
  fs.writeFileSync(path.join(__dirname, 'preview-vox.png'), img.toPNG());
  console.log('Saved preview-vox.png');

  // Switch to Orange
  await win.webContents.executeJavaScript(`
    new Promise(resolve => {
      const sel = document.querySelector('.amp-model-select');
      if (sel) {
        sel.value = 'orange';
        sel.dispatchEvent(new Event('change'));
      }
      setTimeout(resolve, 500);
    });
  `);
  img = await win.capturePage();
  fs.writeFileSync(path.join(__dirname, 'preview-orange.png'), img.toPNG());
  console.log('Saved preview-orange.png');

  // Switch to Mesa
  await win.webContents.executeJavaScript(`
    new Promise(resolve => {
      const sel = document.querySelector('.amp-model-select');
      if (sel) {
        sel.value = 'cali';
        sel.dispatchEvent(new Event('change'));
      }
      setTimeout(resolve, 500);
    });
  `);
  img = await win.capturePage();
  fs.writeFileSync(path.join(__dirname, 'preview-mesa.png'), img.toPNG());
  console.log('Saved preview-mesa.png');

  // Switch to Pedal slot 1 (BOSS pedal)
  await win.webContents.executeJavaScript(`
    new Promise(resolve => {
      const node = document.querySelector('.rig-node.slot-stomp');
      if (node) node.click();
      setTimeout(resolve, 500);
    });
  `);
  img = await win.capturePage();
  fs.writeFileSync(path.join(__dirname, 'preview-boss-pedal.png'), img.toPNG());
  console.log('Saved preview-boss-pedal.png');

  app.quit();
});
