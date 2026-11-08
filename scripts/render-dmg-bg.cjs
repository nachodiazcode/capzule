const {app, BrowserWindow} = require('electron');
const path = require('node:path');
const fs = require('node:fs');

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 660,
    height: 400,
    show: false,
    useContentSize: true,
    webPreferences: {
      offscreen: true
    }
  });

  const htmlPath = path.join(__dirname, 'dmg-bg.html');
  await win.loadFile(htmlPath);
  // Wait a small tick for fonts/rendering
  await new Promise(r => setTimeout(r, 600));

  const image = await win.webContents.capturePage({x: 0, y: 0, width: 660, height: 400});
  const outPath = process.argv[2] || path.join(__dirname, 'background.png');
  fs.writeFileSync(outPath, image.toPNG());
  console.log('Saved background to', outPath);
  app.quit();
});
