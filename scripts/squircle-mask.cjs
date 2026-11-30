'use strict';
const { app, BrowserWindow } = require('electron');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');

function buildIco(pngEntries) {
  const count = pngEntries.length;
  const header = Buffer.alloc(6 + count * 16);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(count, 4);

  let offset = header.length;
  pngEntries.forEach(({ size, buffer }, idx) => {
    const base = 6 + idx * 16;
    header.writeUInt8(size >= 256 ? 0 : size, base);
    header.writeUInt8(size >= 256 ? 0 : size, base + 1);
    header.writeUInt8(0, base + 2);
    header.writeUInt8(0, base + 3);
    header.writeUInt16LE(1, base + 4);
    header.writeUInt16LE(32, base + 6);
    header.writeUInt32LE(buffer.length, base + 8);
    header.writeUInt32LE(offset, base + 12);
    offset += buffer.length;
  });

  return Buffer.concat([header, ...pngEntries.map((e) => e.buffer)]);
}

app.whenReady().then(async () => {
  const rootDir = path.join(__dirname, '..');
  const outPath = process.argv[2] || path.join(rootDir, 'assets', 'Capzule_1024.png');
  const iconsetDir = path.join(rootDir, 'assets', 'Capzule.iconset');
  const icnsPath = path.join(rootDir, 'assets', 'Capzule.icns');
  const icoPath = path.join(rootDir, 'assets', 'Capzule.ico');
  const baseIconPath = path.join(rootDir, 'base', 'assets', 'icon.png');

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
      nodeIntegration: false,
    },
  });

  const html = `<!DOCTYPE html>
<html>
<body style="margin:0;padding:0;overflow:hidden;background:transparent;">
<canvas id="hi" width="2048" height="2048"></canvas>
<script>
  // Exact Apple kCACornerCurveContinuous (macOS Sequoia / Sonoma) squircle
  function traceSquircle(ctx, cx, cy, halfSize, cornerRatio = 0.225) {
    const x = cx - halfSize;
    const y = cy - halfSize;
    const s = halfSize * 2;
    const r = s * cornerRatio;
    const p = Math.min(halfSize, 1.528665 * r);
    const a = 1.088493 * r;
    const b = 0.837311 * r;
    const c = 0.631494 * r;
    const d = 0.074911 * r;
    const e = 0.372824 * r;
    const f = 0.169060 * r;

    ctx.beginPath();
    ctx.moveTo(x + p, y);
    ctx.lineTo(x + s - p, y);
    ctx.bezierCurveTo(x + s - a, y, x + s - b, y, x + s - c, y + d);
    ctx.bezierCurveTo(x + s - e, y + f, x + s - f, y + e, x + s - d, y + c);
    ctx.bezierCurveTo(x + s, y + b, x + s, y + a, x + s, y + p);

    ctx.lineTo(x + s, y + s - p);
    ctx.bezierCurveTo(x + s, y + s - a, x + s, y + s - b, x + s - d, y + s - c);
    ctx.bezierCurveTo(x + s - f, y + s - e, x + s - e, y + s - f, x + s - c, y + s - d);
    ctx.bezierCurveTo(x + s - b, y + s, x + s - a, y + s, x + s - p, y + s);

    ctx.lineTo(x + p, y + s);
    ctx.bezierCurveTo(x + a, y + s, x + b, y + s, x + c, y + s - d);
    ctx.bezierCurveTo(x + e, y + s - f, x + f, y + s - e, x + d, y + s - c);
    ctx.bezierCurveTo(x, y + s - b, x, y + s - a, x, y + s - p);

    ctx.lineTo(x, y + p);
    ctx.bezierCurveTo(x, y + a, x, y + b, x + d, y + c);
    ctx.bezierCurveTo(x + f, y + e, x + e, y + f, x + c, y + d);
    ctx.bezierCurveTo(x + b, y, x + a, y, x + p, y);
    ctx.closePath();
  }

  // Smooth parametric EQ curve models (normalized x in [0, 1], returns gain in [-1, 1])
  function bell(x, center, width, gain) {
    const d = (x - center) / width;
    return gain / (1 + d * d * 2.2);
  }
  function highShelf(x, center, steepness, gain) {
    return gain / (1 + Math.exp(-(x - center) * steepness));
  }
  function lowShelf(x, center, steepness, gain) {
    return gain / (1 + Math.exp((x - center) * steepness));
  }

  // Primary luminous violet/lavender shelf+bell curve (inspired directly by reference EQ)
  function violetEq(t) {
    return (
      -0.14 * Math.exp(-Math.pow((t - 0.13) / 0.16, 2)) +
      highShelf(t, 0.45, 7.6, 0.88) +
      bell(t, 0.74, 0.25, 0.12) -
      0.06
    );
  }

  // Secondary composite cyan-blue sum curve (creates the layered translucent dual-curve depth)
  function cyanCompositeEq(t) {
    return (
      lowShelf(t, 0.18, 9.5, 0.18) -
      bell(t, 0.29, 0.13, 0.20) +
      highShelf(t, 0.41, 7.0, 0.96) +
      bell(t, 0.63, 0.21, 0.12) -
      0.06
    );
  }

  window.__renderIcons = () => {
    const hi = document.getElementById('hi');
    const ctx = hi.getContext('2d');
    const S = 2; // 2x supersampling over 1024x1024 Apple HIG grid
    ctx.clearRect(0, 0, 2048, 2048);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const cx = 512 * S;
    const cy = 512 * S;
    const bodySize = 824 * S;
    const half = bodySize / 2;

    // 1. Apple macOS ambient & contact drop shadows
    ctx.save();
    ctx.shadowColor = 'rgba(4, 7, 16, 0.52)';
    ctx.shadowBlur = 28 * S;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 13 * S;
    traceSquircle(ctx, cx, cy, half);
    ctx.fillStyle = '#0e1320';
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.shadowColor = 'rgba(4, 7, 16, 0.32)';
    ctx.shadowBlur = 9 * S;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 4 * S;
    traceSquircle(ctx, cx, cy, half);
    ctx.fillStyle = '#0e1320';
    ctx.fill();
    ctx.restore();

    // 2. Outer metallic dark-titanium chassis squircle
    ctx.save();
    traceSquircle(ctx, cx, cy, half);
    ctx.clip();

    const chassisGrad = ctx.createLinearGradient(0, cy - half, 0, cy + half);
    chassisGrad.addColorStop(0, '#273147');
    chassisGrad.addColorStop(0.18, '#1a2234');
    chassisGrad.addColorStop(0.65, '#111726');
    chassisGrad.addColorStop(1, '#0a0e18');
    ctx.fillStyle = chassisGrad;
    ctx.fillRect(cx - half, cy - half, bodySize, bodySize);

    // Subtle radial ambient glow on the outer bezel
    const bezelAura = ctx.createRadialGradient(cx + 80 * S, cy - 110 * S, 20 * S, cx, cy, half * 1.15);
    bezelAura.addColorStop(0, 'rgba(167, 139, 250, 0.20)');
    bezelAura.addColorStop(0.55, 'rgba(56, 189, 248, 0.06)');
    bezelAura.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = bezelAura;
    ctx.fillRect(cx - half, cy - half, bodySize, bodySize);

    // 3. Recessed glass Studio EQ display screen (sleek narrow titanium bezel)
    const pad = 24 * S;
    const screenHalf = half - pad;
    const sx = cx - screenHalf;
    const sy = cy - screenHalf;
    const sw = screenHalf * 2;
    const sh = screenHalf * 2;

    ctx.save();
    traceSquircle(ctx, cx, cy, screenHalf, 0.212);
    ctx.clip();

    // Deep midnight-slate studio analyzer background
    const screenBg = ctx.createLinearGradient(0, sy, 0, sy + sh);
    screenBg.addColorStop(0, '#1c2438');
    screenBg.addColorStop(0.48, '#141b2b');
    screenBg.addColorStop(1, '#0d121e');
    ctx.fillStyle = screenBg;
    ctx.fillRect(sx, sy, sw, sh);

    // Subtle atmospheric purple/cyan glow behind the curve crest
    const glowViolet = ctx.createRadialGradient(
      sx + sw * 0.64, sy + sh * 0.38, 20 * S,
      sx + sw * 0.58, sy + sh * 0.45, sw * 0.68
    );
    glowViolet.addColorStop(0, 'rgba(168, 85, 247, 0.28)');
    glowViolet.addColorStop(0.5, 'rgba(99, 102, 241, 0.11)');
    glowViolet.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = glowViolet;
    ctx.fillRect(sx, sy, sw, sh);

    // Logarithmic studio frequency & dB gridlines
    const baselineY = sy + sh * 0.685; // 0 dB reference horizon centered optically
    const ampScale = sh * 0.44;

    // Horizontal dB lines
    const dbOffsets = [-0.72, -0.36, 0, 0.34];
    for (const off of dbOffsets) {
      const gy = Math.round(baselineY + off * ampScale) + 0.5;
      ctx.beginPath();
      ctx.moveTo(sx, gy);
      ctx.lineTo(sx + sw, gy);
      ctx.lineWidth = off === 0 ? 2.2 * S : 1.2 * S;
      ctx.strokeStyle = off === 0 ? 'rgba(186, 206, 235, 0.20)' : 'rgba(148, 163, 184, 0.075)';
      ctx.stroke();
    }

    // Vertical logarithmic frequency lines (100, 300, 1k, 3k, 10k feel)
    const freqStops = [0.15, 0.31, 0.50, 0.69, 0.86];
    for (let i = 0; i < freqStops.length; i++) {
      const gx = Math.round(sx + sw * freqStops[i]) + 0.5;
      const major = i === 2 || i === 3;
      ctx.beginPath();
      ctx.moveTo(gx, sy);
      ctx.lineTo(gx, sy + sh);
      ctx.lineWidth = (major ? 1.8 : 1.1) * S;
      ctx.strokeStyle = major ? 'rgba(186, 206, 235, 0.13)' : 'rgba(148, 163, 184, 0.065)';
      ctx.stroke();
    }

    // Subtle left darker analyzer zone (like the active band bandwidth highlight in the reference!)
    const bandZoneX1 = sx + sw * 0.31;
    const bandZoneX2 = sx + sw * 0.69;
    const zoneGrad = ctx.createLinearGradient(bandZoneX1, 0, bandZoneX2, 0);
    zoneGrad.addColorStop(0, 'rgba(167, 139, 250, 0.02)');
    zoneGrad.addColorStop(0.5, 'rgba(167, 139, 250, 0.065)');
    zoneGrad.addColorStop(1, 'rgba(167, 139, 250, 0.02)');
    ctx.fillStyle = zoneGrad;
    ctx.fillRect(bandZoneX1, sy, bandZoneX2 - bandZoneX1, sh);

    // Helper to sample curve points across the screen width with slight inset margins on right/left or edge-to-edge
    const plotLeft = sx - 4 * S;
    const plotRight = sx + sw + 4 * S;
    const plotW = plotRight - plotLeft;
    const N = 320;

    const mapX = (t) => plotLeft + t * plotW;
    const mapY = (val) => baselineY - val * ampScale;

    // 4. Secondary sky-blue / slate-cyan composite EQ curve + translucent area fill
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const x = mapX(t);
      const y = mapY(cyanCompositeEq(t));
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.lineTo(plotRight, baselineY);
    ctx.lineTo(plotLeft, baselineY);
    ctx.closePath();
    const cyanFill = ctx.createLinearGradient(0, sy + sh * 0.22, 0, baselineY + sh * 0.14);
    cyanFill.addColorStop(0, 'rgba(125, 211, 252, 0.30)');
    cyanFill.addColorStop(0.65, 'rgba(56, 189, 248, 0.14)');
    cyanFill.addColorStop(1, 'rgba(56, 189, 248, 0.02)');
    ctx.fillStyle = cyanFill;
    ctx.fill();

    // Cyan curve stroke
    ctx.beginPath();
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const x = mapX(t);
      const y = mapY(cyanCompositeEq(t));
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.lineWidth = 5.5 * S;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(147, 197, 253, 0.68)';
    ctx.shadowColor = 'rgba(56, 189, 248, 0.45)';
    ctx.shadowBlur = 12 * S;
    ctx.stroke();
    ctx.restore();

    // 5. Primary signature Amethyst-Violet Parametric EQ Curve + luminous shaded area
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const x = mapX(t);
      const y = mapY(violetEq(t));
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.lineTo(plotRight, baselineY);
    ctx.lineTo(plotLeft, baselineY);
    ctx.closePath();

    const violetFill = ctx.createLinearGradient(0, sy + sh * 0.22, 0, baselineY + sh * 0.08);
    violetFill.addColorStop(0, 'rgba(182, 158, 252, 0.76)');
    violetFill.addColorStop(0.52, 'rgba(148, 118, 238, 0.62)');
    violetFill.addColorStop(0.92, 'rgba(129, 98, 224, 0.48)');
    violetFill.addColorStop(1, 'rgba(109, 80, 210, 0.22)');
    ctx.fillStyle = violetFill;
    ctx.fill();
    ctx.restore();

    // Crisp baseline glow separator under the filled EQ region
    ctx.save();
    const baseGlow = ctx.createLinearGradient(sx, 0, sx + sw, 0);
    baseGlow.addColorStop(0, 'rgba(96, 165, 250, 0.18)');
    baseGlow.addColorStop(0.45, 'rgba(167, 139, 250, 0.48)');
    baseGlow.addColorStop(1, 'rgba(196, 181, 253, 0.55)');
    ctx.strokeStyle = baseGlow;
    ctx.lineWidth = 3 * S;
    ctx.beginPath();
    ctx.moveTo(sx, baselineY);
    ctx.lineTo(sx + sw, baselineY);
    ctx.stroke();
    ctx.restore();

    // Violet curve outer bloom + crisp luminous crest stroke
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const x = mapX(t);
      const y = mapY(violetEq(t));
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    const crestStroke = ctx.createLinearGradient(sx, 0, sx + sw, 0);
    crestStroke.addColorStop(0, '#7dd3fc');
    crestStroke.addColorStop(0.34, '#a78bfa');
    crestStroke.addColorStop(0.68, '#ddd6fe');
    crestStroke.addColorStop(1, '#c4b5fd');
    ctx.lineWidth = 8.5 * S;
    ctx.strokeStyle = crestStroke;
    ctx.shadowColor = 'rgba(168, 85, 247, 0.72)';
    ctx.shadowBlur = 20 * S;
    ctx.stroke();
    ctx.restore();

    // 6. Luminous EQ Control Nodes (Band handles)
    function drawEqNode(tPos, curveFn, radius, coreLight, coreMid, glowRgb) {
      const nx = mapX(tPos);
      const ny = mapY(curveFn(tPos));

      // Soft outer halo (exact dreamy glow from reference screenshot)
      const halo = ctx.createRadialGradient(nx, ny, radius * 0.3, nx, ny, radius * 3.1);
      halo.addColorStop(0, 'rgba(' + glowRgb + ', 0.62)');
      halo.addColorStop(0.42, 'rgba(' + glowRgb + ', 0.24)');
      halo.addColorStop(1, 'rgba(' + glowRgb + ', 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(nx, ny, radius * 3.1, 0, Math.PI * 2);
      ctx.fill();

      // Frosted translucent ring
      ctx.beginPath();
      ctx.arc(nx, ny, radius * 1.48, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(' + glowRgb + ', 0.20)';
      ctx.fill();
      ctx.lineWidth = 2.2 * S;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
      ctx.stroke();

      // Luminous pastel pearl core
      const core = ctx.createRadialGradient(
        nx - radius * 0.25, ny - radius * 0.28, radius * 0.1,
        nx, ny, radius
      );
      core.addColorStop(0, '#ffffff');
      core.addColorStop(0.45, coreLight);
      core.addColorStop(1, coreMid);
      ctx.beginPath();
      ctx.arc(nx, ny, radius, 0, Math.PI * 2);
      ctx.fillStyle = core;
      ctx.shadowColor = 'rgba(' + glowRgb + ', 0.85)';
      ctx.shadowBlur = 10 * S;
      ctx.fill();
      ctx.shadowBlur = 0;
    }

    // Secondary subtle low-mid cyan node
    drawEqNode(0.28, cyanCompositeEq, 15 * S, '#e0f2fe', '#7dd3fc', '56, 189, 248');

    // Hero high-mid lavender-violet node on the rising slope (matches the reference dot!)
    drawEqNode(0.54, violetEq, 23 * S, '#f3e8ff', '#d8b4fe', '192, 132, 252');

    // 7. Subtle studio glass reflection & inner shadow inside the screen
    const glassGlare = ctx.createLinearGradient(0, sy, 0, sy + sh * 0.46);
    glassGlare.addColorStop(0, 'rgba(255, 255, 255, 0.085)');
    glassGlare.addColorStop(0.55, 'rgba(255, 255, 255, 0.018)');
    glassGlare.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = glassGlare;
    ctx.fillRect(sx, sy, sw, sh * 0.46);

    // Screen inner bezel border
    traceSquircle(ctx, cx, cy, screenHalf - 1 * S, 0.212);
    const screenRim = ctx.createLinearGradient(0, sy, 0, sy + sh);
    screenRim.addColorStop(0, 'rgba(15, 23, 42, 0.85)');
    screenRim.addColorStop(0.5, 'rgba(148, 163, 184, 0.14)');
    screenRim.addColorStop(1, 'rgba(196, 181, 253, 0.26)');
    ctx.lineWidth = 2.4 * S;
    ctx.strokeStyle = screenRim;
    ctx.stroke();

    ctx.restore(); // end screen clip

    // 8. Outer Apple Pro App squircle bevel highlight
    traceSquircle(ctx, cx, cy, half - 1.4 * S);
    const outerRim = ctx.createLinearGradient(0, cy - half, 0, cy + half);
    outerRim.addColorStop(0, 'rgba(226, 232, 255, 0.42)');
    outerRim.addColorStop(0.22, 'rgba(167, 139, 250, 0.20)');
    outerRim.addColorStop(0.55, 'rgba(255, 255, 255, 0.06)');
    outerRim.addColorStop(0.85, 'rgba(0, 0, 0, 0.38)');
    outerRim.addColorStop(1, 'rgba(0, 0, 0, 0.68)');
    ctx.lineWidth = 2.6 * S;
    ctx.strokeStyle = outerRim;
    ctx.stroke();

    ctx.restore(); // end outer squircle clip

    // Progressive step-halving downsampler from 2048 -> 1024 -> 512 -> ... -> 16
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
      result[sz] = downsample(hi, sz);
    }
    return result;
  };
</script>
</body>
</html>`;

  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
  const encodedBySize = await win.webContents.executeJavaScript('window.__renderIcons()', true);
  const buffers = {};
  for (const [sz, b64] of Object.entries(encodedBySize)) {
    buffers[Number(sz)] = Buffer.from(b64, 'base64');
  }

  fs.writeFileSync(outPath, buffers[1024]);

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
    'icon_512x512@2x.png': 1024,
  };
  for (const [filename, sz] of Object.entries(iconsetMap)) {
    fs.writeFileSync(path.join(iconsetDir, filename), buffers[sz]);
  }

  if (process.platform === 'darwin') {
    execFileSync('/usr/bin/iconutil', ['-c', 'icns', iconsetDir, '-o', icnsPath]);
  }

  const icoBuf = buildIco([16, 32, 48, 256].map((size) => ({ size, buffer: buffers[size] })));
  fs.writeFileSync(icoPath, icoBuf);

  fs.writeFileSync(baseIconPath, buffers[512]);

  console.log('Generated Capsule Parametric EQ icons:', {
    master1024: fs.statSync(outPath).size,
    icns: fs.existsSync(icnsPath) ? fs.statSync(icnsPath).size : 0,
    ico: fs.statSync(icoPath).size,
    baseIcon512: fs.statSync(baseIconPath).size,
  });

  app.quit();
});
