const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: { nodeIntegration: true, contextIsolation: false } });
  const src = path.join(__dirname, '../assets/amps/vox_ac30_isolated.png');
  const outPath = path.join(__dirname, '../assets/amps/vox_ac30_chassis.png');
  const b64 = fs.readFileSync(src).toString('base64');

  await win.loadURL('about:blank');
  await win.webContents.executeJavaScript(`
    new Promise(resolve => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = img.width;
        c.height = img.height;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0);

        // Knob centers to clean:
        // [268, 393, 442, 490, 539, 588, 638, 685], y = 343
        const knobXs = [268, 393, 442, 490, 539, 588, 638, 685];
        const yMid = 343;

        // Sample a clean patch of burgundy (e.g. at x = 320, y = 343)
        // Draw smooth radial gradients or sample vertical texture so it looks 100% natural
        for (const x of knobXs) {
          // Fill a circle of radius 15 with the local burgundy color
          const grad = ctx.createRadialGradient(x, yMid, 0, x, yMid, 15);
          grad.addColorStop(0, '#75132d');
          grad.addColorStop(0.6, '#6b1029');
          grad.addColorStop(1, '#5a0c20');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(x, yMid, 14, 0, Math.PI * 2);
          ctx.fill();
        }

        // Also clean the red pilot light at x = 788, y = 343 so we can place an interactive glowing jewel
        const jewelGrad = ctx.createRadialGradient(788, 343, 0, 788, 343, 14);
        jewelGrad.addColorStop(0, '#75132d');
        jewelGrad.addColorStop(1, '#5a0c20');
        ctx.fillStyle = jewelGrad;
        ctx.beginPath();
        ctx.arc(788, 343, 13, 0, Math.PI * 2);
        ctx.fill();

        // Also clean the power switch at x = 728, y = 343
        ctx.beginPath();
        ctx.arc(728, 343, 12, 0, Math.PI * 2);
        ctx.fill();

        const dataUrl = c.toDataURL('image/png');
        const buf = Buffer.from(dataUrl.split(',')[1], 'base64');
        const fs = require('fs');
        fs.writeFileSync('${outPath}', buf);
        resolve();
      };
      img.src = 'data:image/png;base64,' + '${b64}';
    });
  `);

  console.log('Saved assets/amps/vox_ac30_chassis.png');
  app.quit();
});
