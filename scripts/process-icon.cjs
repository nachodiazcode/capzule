const {app, BrowserWindow} = require('electron');
const path = require('node:path');
const fs = require('node:fs');

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 1024,
    height: 1024,
    show: false,
    useContentSize: true,
    webPreferences: {
      webSecurity: false,
      offscreen: true
    }
  });

  await win.loadFile(path.join(__dirname, 'icon-canvas.html'));
  
  for (let i = 0; i < 50; i++) {
    const title = win.getTitle();
    if (title.startsWith('READY')) {
      console.log('Title:', title);
      break;
    }
    await new Promise(r => setTimeout(r, 100));
  }

  const image = await win.webContents.capturePage({x: 0, y: 0, width: 1024, height: 1024});
  const outPath = path.join(__dirname, '..', 'assets', 'Capzule_1024.png');
  fs.writeFileSync(outPath, image.toPNG());
  console.log('Saved to', outPath, 'size:', fs.statSync(outPath).size);
  app.quit();
});
