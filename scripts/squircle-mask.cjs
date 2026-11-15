'use strict';
const { app, BrowserWindow } = require('electron');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');

function buildIco(pngEntries) {
  // Standard Windows ICO container with embedded RGBA PNG frames (Vista/10/11+).
  const count = pngEntries.length;
  const header = Buffer.alloc(6 + count * 16);
  header.writeUInt16LE(0, 0);     // Reserved
  header.writeUInt16LE(1, 2);     // Type 1 = ICO
  header.writeUInt16LE(count, 4); // Image count

  let offset = header.length;
  pngEntries.forEach(({ size, buffer }, idx) => {
    const base = 6 + idx * 16;
    header.writeUInt8(size >= 256 ? 0 : size, base);
    header.writeUInt8(size >= 256 ? 0 : size, base + 1);
    header.writeUInt8(0, base + 2);      // Palette
    header.writeUInt8(0, base + 3);      // Reserved
    header.writeUInt16LE(1, base + 4);   // Color planes
    header.writeUInt16LE(32, base + 6);  // Bits per pixel
    header.writeUInt32LE(buffer.length, base + 8);
    header.writeUInt32LE(offset, base + 12);
    offset += buffer.length;
  });

  return Buffer.concat([header, ...pngEntries.map(e => e.buffer)]);
}

app.whenReady().then(async () => {
  const rootDir = path.join(__dirname, '..');
  const inputPath = process.argv[2] || path.join(rootDir, 'assets', 'raw_icon.jpg');
  const outPath = process.argv[3] || path.join(rootDir, 'assets', 'Capzule_1024.png');
  const iconsetDir = path.join(rootDir, 'assets', 'Capzule.iconset');
  const icnsPath = path.join(rootDir, 'assets', 'Capzule.icns');
  const icoPath = path.join(rootDir, 'assets', 'Capzule.ico');
  const baseIconPath = path.join(rootDir, 'base', 'assets', 'icon.png');

  const rawB64 = fs.readFileSync(inputPath).toString('base64');
  const mime = inputPath.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg';

  const win = new BrowserWindow({
    width: 1024,
    height: 1024,
    show: false,
    transparent: true,
    frame: false,
    useContentSize: true,
    webPreferences: {
      offscreen: true,
      contextIsolation: false,
      nodeIntegration: false
    }
  });

  const html = `<!DOCTYPE html>
<html>
<body style="margin:0;padding:0;overflow:hidden;background:transparent;">
<canvas id="master" width="1024" height="1024"></canvas>
<script>
  // Exact Apple kCACornerCurveContinuous (macOS Big Sur / Sonoma / Sequoia) squircle
  function traceSquircle(ctx, cx, cy, halfSize) {
    const x = cx - halfSize;
    const y = cy - halfSize;
    const s = halfSize * 2;
    const r = s * 0.225; // 185.4px on 824x824 Apple HIG grid
    const p = Math.min(halfSize, 1.528665 * r);
    const a = 1.088493 * r;
    const b = 0.837311 * r;
    const c = 0.631494 * r;
    const d = 0.074911 * r;
    const e = 0.372824 * r;
    const f = 0.169060 * r;

    ctx.beginPath();
    // Top straight edge -> Top-Right continuous corner
    ctx.moveTo(x + p, y);
    ctx.lineTo(x + s - p, y);
    ctx.bezierCurveTo(x + s - a, y, x + s - b, y, x + s - c, y + d);
    ctx.bezierCurveTo(x + s - e, y + f, x + s - f, y + e, x + s - d, y + c);
    ctx.bezierCurveTo(x + s, y + b, x + s, y + a, x + s, y + p);

    // Right straight edge -> Bottom-Right continuous corner
    ctx.lineTo(x + s, y + s - p);
    ctx.bezierCurveTo(x + s, y + s - a, x + s, y + s - b, x + s - d, y + s - c);
    ctx.bezierCurveTo(x + s - f, y + s - e, x + s - e, y + s - f, x + s - c, y + s - d);
    ctx.bezierCurveTo(x + s - b, y + s, x + s - a, y + s, x + s - p, y + s);

    // Bottom straight edge -> Bottom-Left continuous corner
    ctx.lineTo(x + p, y + s);
    ctx.bezierCurveTo(x + a, y + s, x + b, y + s, x + c, y + s - d);
    ctx.bezierCurveTo(x + e, y + s - f, x + f, y + s - e, x + d, y + s - c);
    ctx.bezierCurveTo(x, y + s - b, x, y + s - a, x, y + s - p);

    // Left straight edge -> Top-Left continuous corner
    ctx.lineTo(x, y + p);
    ctx.bezierCurveTo(x, y + a, x, y + b, x + d, y + c);
    ctx.bezierCurveTo(x + f, y + e, x + e, y + f, x + c, y + d);
    ctx.bezierCurveTo(x + b, y, x + a, y, x + p, y);
    ctx.closePath();
  }

  window.__renderIcons = () => new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const c = document.getElementById('master');
      const ctx = c.getContext('2d');
      ctx.clearRect(0, 0, 1024, 1024);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      // Apple macOS HIG Grid: 824x824 squircle centered on 1024x1024 artboard (100px margin)
      const cx = 512;
      const cy = 512;
      const bodySize = 824;
      const half = bodySize / 2;

      // 1. Ambient & contact macOS drop shadows in outer transparent margin
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.48)';
      ctx.shadowBlur = 28;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 13;
      traceSquircle(ctx, cx, cy, half);
      ctx.fillStyle = '#141619';
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.30)';
      ctx.shadowBlur = 9;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 4;
      traceSquircle(ctx, cx, cy, half);
      ctx.fillStyle = '#141619';
      ctx.fill();
      ctx.restore();

      // 2. Clip inside exact continuous-curvature squircle
      ctx.save();
      traceSquircle(ctx, cx, cy, half);
      ctx.clip();

      // Obsidian base coat
      ctx.fillStyle = '#17191d';
      ctx.fillRect(0, 0, 1024, 1024);

      // Crop outer 22px from 1024x1024 source so chassis brushed metal fills edge-to-edge
      // while keeping both top and bottom jewel indicator LEDs comfortably inside.
      const crop = 22;
      ctx.drawImage(
        img,
        crop, crop, img.width - crop * 2, img.height - crop * 2,
        cx - half, cy - half, bodySize, bodySize
      );

      // Subtle studio vignette + warm champagne aura around central vacuum capsule
      const vignette = ctx.createRadialGradient(cx, cy, bodySize * 0.28, cx, cy, bodySize * 0.72);
      vignette.addColorStop(0, 'rgba(255, 196, 110, 0.04)');
      vignette.addColorStop(0.62, 'rgba(0, 0, 0, 0)');
      vignette.addColorStop(1, 'rgba(0, 0, 0, 0.34)');
      ctx.fillStyle = vignette;
      ctx.fillRect(cx - half, cy - half, bodySize, bodySize);

      // Top-down subtle anodized sheen
      const sheen = ctx.createLinearGradient(0, cy - half, 0, cy + half);
      sheen.addColorStop(0, 'rgba(255, 250, 240, 0.07)');
      sheen.addColorStop(0.22, 'rgba(255, 255, 255, 0)');
      sheen.addColorStop(0.82, 'rgba(0, 0, 0, 0)');
      sheen.addColorStop(1, 'rgba(0, 0, 0, 0.22)');
      ctx.fillStyle = sheen;
      ctx.fillRect(cx - half, cy - half, bodySize, bodySize);

      // Precision Apple Pro App inner bevel / champagne-platinum rim highlight
      traceSquircle(ctx, cx, cy, half - 1.25);
      const rim = ctx.createLinearGradient(0, cy - half, 0, cy + half);
      rim.addColorStop(0, 'rgba(255, 248, 232, 0.42)');
      rim.addColorStop(0.18, 'rgba(226, 198, 148, 0.16)');
      rim.addColorStop(0.55, 'rgba(255, 255, 255, 0.05)');
      rim.addColorStop(0.85, 'rgba(0, 0, 0, 0.35)');
      rim.addColorStop(1, 'rgba(0, 0, 0, 0.65)');
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = rim;
      ctx.stroke();

      ctx.restore();

      // Progressive step-halving downsampler for razor-sharp small icons (16..512)
      function downsample(sourceCanvas, targetSize) {
        let cur = sourceCanvas;
        let curSize = cur.width;
        while (curSize / 2 >= targetSize && curSize > targetSize) {
          const nextSize = Math.max(targetSize, Math.floor(curSize / 2));
          const step = document.createElement('canvas');
          step.width = nextSize;
          step.height = nextSize;
          const sctx = step.getContext('2d');
          sctx.imageSmoothingEnabled = true;
          sctx.imageSmoothingQuality = 'high';
          sctx.drawImage(cur, 0, 0, nextSize, nextSize);
          cur = step;
          curSize = nextSize;
          if (curSize === targetSize) break;
        }
        if (curSize !== targetSize) {
          const out = document.createElement('canvas');
          out.width = targetSize;
          out.height = targetSize;
          const octx = out.getContext('2d');
          octx.imageSmoothingEnabled = true;
          octx.imageSmoothingQuality = 'high';
          octx.drawImage(cur, 0, 0, targetSize, targetSize);
          cur = out;
        }
        return cur.toDataURL('image/png').split(',')[1];
      }

      const sizes = [1024, 512, 256, 128, 64, 48, 32, 16];
      const result = {};
      for (const sz of sizes) {
        result[sz] = sz === 1024 ? c.toDataURL('image/png').split(',')[1] : downsample(c, sz);
      }
      resolve(result);
    };
    img.onerror = () => reject(new Error('Failed to load raw icon image'));
    img.src = 'data:${mime};base64,${rawB64}';
  });
</script>
</body>
</html>`;

  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
  const encodedBySize = await win.webContents.executeJavaScript('window.__renderIcons()', true);
  const buffers = {};
  for (const [sz, b64] of Object.entries(encodedBySize)) {
    buffers[Number(sz)] = Buffer.from(b64, 'base64');
  }

  // 1. Master 1024x1024 PNG
  fs.writeFileSync(outPath, buffers[1024]);

  // 2. macOS Capzule.iconset
  fs.mkdirSync(iconsetDir, { recursive: true });
  const iconsetMap = {
    'icon_16x16.png': 16,
    'icon_16x16@2x.png': 32,
    'icon_32x32.png': 32,
    'icon_32x32@2x.png': 64,
    'icon_128x128.png': 128,
    'icon_128x128@2x.png': 256,
    'icon_256x256.png': 256,
    'icon_256x256@2x.png': 512,
    'icon_512x512.png': 512,
    'icon_512x512@2x.png': 1024
  };
  for (const [filename, sz] of Object.entries(iconsetMap)) {
    fs.writeFileSync(path.join(iconsetDir, filename), buffers[sz]);
  }

  // 3. Compile native macOS .icns
  if (process.platform === 'darwin') {
    execFileSync('/usr/bin/iconutil', ['-c', 'icns', iconsetDir, '-o', icnsPath]);
  }

  // 4. Windows multi-resolution .ico (16, 32, 48, 256)
  const icoBuf = buildIco([16, 32, 48, 256].map(size => ({ size, buffer: buffers[size] })));
  fs.writeFileSync(icoPath, icoBuf);

  // 5. Web / Renderer favicon & app icon (512x512)
  fs.writeFileSync(baseIconPath, buffers[512]);

  console.log('Generated Capsule Mastering icons:', {
    master1024: fs.statSync(outPath).size,
    icns: fs.existsSync(icnsPath) ? fs.statSync(icnsPath).size : 0,
    ico: fs.statSync(icoPath).size,
    baseIcon512: fs.statSync(baseIconPath).size
  });

  app.quit();
});
