const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: { nodeIntegration: true, contextIsolation: false } });
  const src = path.join(__dirname, '../assets/amps/vox_ac30_isolated.png');
  const b64 = fs.readFileSync(src).toString('base64');

  await win.loadURL('about:blank');
  const knobCenters = await win.webContents.executeJavaScript(`
    new Promise(resolve => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = img.width;
        c.height = img.height;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const data = ctx.getImageData(0, 0, img.width, img.height).data;

        // Scan row y = 336 (vertical middle of faceplate)
        const yMid = 343;
        const blackX = [];
        for (let x = 160; x <= 863; x++) {
          const idx = (yMid * img.width + x) * 4;
          const r = data[idx], g = data[idx+1], b = data[idx+2];
          // black knob: r < 40, g < 40, b < 40
          if (r < 40 && g < 40 && b < 40) blackX.push(x);
        }

        // Group into clusters
        const clusters = [];
        let curr = [];
        for (const x of blackX) {
          if (curr.length === 0 || x === curr[curr.length - 1] + 1) {
            curr.push(x);
          } else {
            if (curr.length > 5) clusters.push(curr);
            curr = [x];
          }
        }
        if (curr.length > 5) clusters.push(curr);

        const centers = clusters.map(c => Math.round(c.reduce((a, b) => a + b, 0) / c.length));
        resolve({ yMid, clustersCount: clusters.length, centers });
      };
      img.src = 'data:image/png;base64,' + '${b64}';
    });
  `);

  console.log('Knob detection:', knobCenters);
  app.quit();
});
