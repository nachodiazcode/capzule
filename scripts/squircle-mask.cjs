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
      offscreen: true,
      webSecurity: false
    }
  });

  const inputPath = process.argv[2] || path.join(__dirname, '..', 'assets', 'raw_fullbleed.jpg');
  const outPath = process.argv[3] || path.join(__dirname, '..', 'assets', 'Capzule_1024.png');

  const html = `<!DOCTYPE html>
  <html>
  <body style="margin:0;padding:0;overflow:hidden;background:transparent;">
    <canvas id="c" width="1024" height="1024"></canvas>
    <script>
      const img = new Image();
      img.src = "file://${path.resolve(inputPath)}";
      img.onload = () => {
        const c = document.getElementById('c');
        const ctx = c.getContext('2d');

        // Rounded squircle path (standard macOS curve, radius 224)
        const r = 224;
        const w = 1024;
        const h = 1024;

        ctx.clearRect(0, 0, w, h);
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(r, 0);
        ctx.lineTo(w - r, 0);
        ctx.quadraticCurveTo(w, 0, w, r);
        ctx.lineTo(w, h - r);
        ctx.quadraticCurveTo(w, h, w - r, h);
        ctx.lineTo(r, h);
        ctx.quadraticCurveTo(0, h, 0, h - r);
        ctx.lineTo(0, r);
        ctx.quadraticCurveTo(0, 0, r, 0);
        ctx.closePath();
        ctx.clip();

        // Draw full-bleed image to fill the entire squircle
        ctx.drawImage(img, 0, 0, w, h);

        // Subtle inner rim highlight (Apple standard icon polish)
        ctx.lineWidth = 2;
        const rimGrad = ctx.createLinearGradient(0, 0, 0, h);
        rimGrad.addColorStop(0, 'rgba(255, 255, 255, 0.28)');
        rimGrad.addColorStop(0.3, 'rgba(255, 255, 255, 0.08)');
        rimGrad.addColorStop(0.7, 'rgba(0, 0, 0, 0.2)');
        rimGrad.addColorStop(1, 'rgba(0, 0, 0, 0.6)');
        ctx.strokeStyle = rimGrad;
        ctx.stroke();

        ctx.restore();
        document.title = "READY";
      };
      img.onerror = () => { document.title = "ERROR"; };
    </script>
  </body>
  </html>`;

  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));

  for (let i = 0; i < 50; i++) {
    if (win.getTitle() === 'READY') break;
    await new Promise(r => setTimeout(r, 100));
  }

  const image = await win.webContents.capturePage({x: 0, y: 0, width: 1024, height: 1024});
  fs.writeFileSync(outPath, image.toPNG());
  console.log('Saved masked squircle icon to', outPath, 'size:', fs.statSync(outPath).size);
  app.quit();
});
