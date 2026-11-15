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

  // Open rig dialog and set amp to crunch (Dookie)
  await win.webContents.executeJavaScript(`
    new Promise(resolve => {
      openRig();
      setTimeout(() => {
        const sel = document.querySelector('.amp-model-select');
        if (sel) {
          sel.value = 'crunch';
          sel.dispatchEvent(new Event('change'));
        }
        setTimeout(resolve, 600);
      }, 500);
    });
  `);
  let img = await win.capturePage();
  fs.writeFileSync(path.join(__dirname, 'final-dookie.png'), img.toPNG());
  console.log('Saved final-dookie.png');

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
  fs.writeFileSync(path.join(__dirname, 'final-slash.png'), img.toPNG());
  console.log('Saved final-slash.png');

  // Switch to Vox AC30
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
  fs.writeFileSync(path.join(__dirname, 'final-vox.png'), img.toPNG());
  console.log('Saved final-vox.png');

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
  fs.writeFileSync(path.join(__dirname, 'final-orange.png'), img.toPNG());
  console.log('Saved final-orange.png');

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
  fs.writeFileSync(path.join(__dirname, 'final-mesa.png'), img.toPNG());
  console.log('Saved final-mesa.png');

  // Add BOSS DS-1 pedal in slot 1 and view it
  await win.webContents.executeJavaScript(`
    new Promise(resolve => {
      const node = document.querySelector('.rig-node.slot-stomp');
      if (node) node.click();
      setTimeout(() => {
        // Click on Distorsión tile in catalog
        const distTile = Array.from(document.querySelectorAll('.rig-tile')).find(t => t.textContent.includes('Distorsión'));
        if (distTile) distTile.click();
        setTimeout(resolve, 600);
      }, 500);
    });
  `);
  img = await win.capturePage();
  fs.writeFileSync(path.join(__dirname, 'final-boss-ds1.png'), img.toPNG());
  console.log('Saved final-boss-ds1.png');

  // Restore amp to Dookie so it is the default open
  await win.webContents.executeJavaScript(`
    new Promise(resolve => {
      const ampNode = document.querySelector('.rig-node.slot-amp');
      if (ampNode) ampNode.click();
      setTimeout(() => {
        const sel = document.querySelector('.amp-model-select');
        if (sel) {
          sel.value = 'crunch';
          sel.dispatchEvent(new Event('change'));
        }
        setTimeout(resolve, 500);
      }, 400);
    });
  `);

  app.quit();
});
