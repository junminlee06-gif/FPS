import * as THREE from 'three';

export interface ProceduralTextureSet {
  cobblestoneDiffuse: THREE.CanvasTexture;
  cobblestoneRoughness: THREE.CanvasTexture;
  cobblestoneNormal: THREE.CanvasTexture;
  puddleMask: THREE.CanvasTexture;
  masonryDiffuse: THREE.CanvasTexture;
  masonryNormal: THREE.CanvasTexture;
  facadeWindows: THREE.CanvasTexture;
  stainedGlass: THREE.CanvasTexture;
  clockDial: THREE.CanvasTexture;
  silverFiligree: THREE.CanvasTexture;
  silverFiligreeNormal: THREE.CanvasTexture;
  walnutWood: THREE.CanvasTexture;
  walnutNormal: THREE.CanvasTexture;
  animeFaces: {
    marksman: THREE.CanvasTexture;
    duelist: THREE.CanvasTexture;
    sentinel: THREE.CanvasTexture;
    huntsman: THREE.CanvasTexture;
    boss: THREE.CanvasTexture;
  };
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function configureRepeat(tex: THREE.CanvasTexture, rx: number, ry: number, srgb = true): THREE.CanvasTexture {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rx, ry);
  tex.anisotropy = 16;
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function seededNoise(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

/**
 * Converts a grayscale height canvas into a true Tangent-Space Normal Map using a 3x3 Sobel filter.
 * This lets HDR IBL + point lights catch crisp micro-bevels across cobblestones, masonry, engraved silver, and walnut grips.
 */
function heightCanvasToNormalCanvas(heightCanvas: HTMLCanvasElement, strength = 2.6): HTMLCanvasElement {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const srcCtx = heightCanvas.getContext('2d')!;
  const src = srcCtx.getImageData(0, 0, w, h).data;

  const [outCanvas, outCtx] = makeCanvas(w, h);
  const outImg = outCtx.createImageData(w, h);
  const dst = outImg.data;

  const sample = (x: number, y: number): number => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return src[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);

      const idx = (y * w + x) * 4;
      dst[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }

  outCtx.putImageData(outImg, 0, 0);
  return outCanvas;
}

function createCobblestoneTextures(): {
  diffuse: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
  puddleMask: THREE.CanvasTexture;
} {
  const size = 512;
  const [cDiff, ctxD] = makeCanvas(size, size);
  const [cRough, ctxR] = makeCanvas(size, size);
  const [cHeight, ctxH] = makeCanvas(size, size);
  const [cPuddle, ctxP] = makeCanvas(size, size);

  // Deep wet dark-slate mortar bed
  ctxD.fillStyle = '#0a0d14';
  ctxD.fillRect(0, 0, size, size);
  ctxR.fillStyle = '#242424';
  ctxR.fillRect(0, 0, size, size);
  ctxH.fillStyle = '#242424';
  ctxH.fillRect(0, 0, size, size);
  ctxP.fillStyle = '#000000';
  ctxP.fillRect(0, 0, size, size);

  // Irregular weathered Victorian granite flagstones (non-uniform widths, flat chiseled tops, subtle micro-grain!)
  const rows = 12;
  const rowH = size / rows;

  for (let row = 0; row < rows; row++) {
    let curX = -((row * 53) % 72);
    let idx = 0;
    while (curX < size + 48) {
      const seed = seededNoise(idx * 13.7 + row * 29.1, row * 11.3 + idx * 3.7);
      const seed2 = seededNoise(idx * 7.3 + 41, row * 17.9 + 19);
      const stoneW = 36 + Math.floor(seed * 34); // varied slab widths!
      const x = curX;
      const y = row * rowH;
      const pad = 2.0 + seed2 * 1.1;
      const bw = stoneW - pad * 2;
      const bh = rowH - pad * 2;

      const puddleVal =
        Math.sin((x / size) * Math.PI * 2) * Math.cos((y / size) * Math.PI * 2) +
        0.5 * Math.sin(((x + y) / size) * Math.PI * 4);
      const wetness = Math.max(0, Math.min(1, (puddleVal + 0.12) * 0.82));

      // Deep weathered basalt/granite coloration with subtle mossy & warm stone tint variance
      const darkFactor = 1.0 - wetness * 0.36;
      const baseLum = Math.floor((30 + seed * 24) * darkFactor);
      const rCol = baseLum + (seed2 > 0.7 ? 5 : 0);
      const gCol = baseLum + 3 + (seed2 < 0.25 ? 4 : 0);
      const bCol = Math.floor(baseLum * 1.2 + 5);

      const drawSlab = (ox: number) => {
        const sx = x + ox + pad;
        const sy = y + pad;
        const grad = ctxD.createLinearGradient(sx, sy, sx + bw, sy + bh);
        grad.addColorStop(0, `rgb(${rCol + 5}, ${gCol + 5}, ${bCol + 6})`);
        grad.addColorStop(0.55, `rgb(${rCol}, ${gCol}, ${bCol})`);
        grad.addColorStop(1, `rgb(${Math.max(8, rCol - 6)}, ${Math.max(10, gCol - 5)}, ${Math.max(12, bCol - 5)})`);
        ctxD.fillStyle = grad;
        ctxD.beginPath();
        ctxD.roundRect(sx, sy, bw, bh, 3);
        ctxD.fill();

        // Subtle stone weather streaks & hairline cracks
        if (seed > 0.66) {
          ctxD.strokeStyle = 'rgba(6, 9, 14, 0.45)';
          ctxD.lineWidth = 1;
          ctxD.beginPath();
          ctxD.moveTo(sx + bw * 0.25, sy + 2);
          ctxD.lineTo(sx + bw * (0.45 + seed2 * 0.3), sy + bh - 2);
          ctxD.stroke();
        }

        // Flat chiseled slab top in heightmap (crisp mortar edges WITHOUT bubble-tile dome glare!)
        const slabH = Math.floor(175 + seed * 42);
        ctxH.fillStyle = `rgb(${slabH - 38},${slabH - 38},${slabH - 38})`;
        ctxH.beginPath();
        ctxH.roundRect(sx, sy, bw, bh, 3);
        ctxH.fill();

        ctxH.fillStyle = `rgb(${slabH},${slabH},${slabH})`;
        ctxH.beginPath();
        ctxH.roundRect(sx + 2.5, sy + 2.5, Math.max(4, bw - 5), Math.max(4, bh - 5), 2);
        ctxH.fill();

        // Natural matte-damp roughness on granite tops (0.46..0.72), glossy only in puddles!
        const rVal = Math.floor((1 - wetness) * (128 + seed * 56) + wetness * (32 + seed * 24));
        ctxR.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
        ctxR.beginPath();
        ctxR.roundRect(sx, sy, bw, bh, 3);
        ctxR.fill();
      };

      drawSlab(0);
      // Tile seamlessly across horizontal wrap boundary!
      if (x < 0) drawSlab(size);
      if (x + stoneW > size) drawSlab(-size);

      curX += stoneW;
      idx++;
    }
  }

  // Organic fine stone speckle micro-grain over albedo & height so slabs feel carved, not plastic
  for (let i = 0; i < 2400; i++) {
    const gx = seededNoise(i * 1.7, 9.1) * size;
    const gy = seededNoise(3.3, i * 2.9) * size;
    const bright = i % 2 === 0;
    ctxD.fillStyle = bright ? 'rgba(130,150,180,0.06)' : 'rgba(4,6,10,0.12)';
    ctxD.fillRect(gx, gy, 2, 2);
    ctxH.fillStyle = bright ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.08)';
    ctxH.fillRect(gx, gy, 2, 2);
  }

  // Smooth large-scale organic rainwater puddles across the plaza floor
  const puddleCenters: [number, number, number][] = [
    [0.24, 0.28, 0.25],
    [0.72, 0.22, 0.22],
    [0.5, 0.56, 0.28],
    [0.18, 0.78, 0.23],
    [0.82, 0.74, 0.24],
  ];
  for (const [px, py, pr] of puddleCenters) {
    const g = ctxP.createRadialGradient(px * size, py * size, size * 0.03, px * size, py * size, pr * size);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.55, 'rgba(210,210,210,0.68)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctxP.fillStyle = g;
    ctxP.fillRect(0, 0, size, size);
  }

  // Moderate Sobel normal strength (1.45) for crisp mortar seams without pillow distortion!
  const normalCanvas = heightCanvasToNormalCanvas(cHeight, 1.45);

  return {
    diffuse: configureRepeat(new THREE.CanvasTexture(cDiff), 12, 12, true),
    roughness: configureRepeat(new THREE.CanvasTexture(cRough), 12, 12, false),
    normal: configureRepeat(new THREE.CanvasTexture(normalCanvas), 12, 12, false),
    puddleMask: configureRepeat(new THREE.CanvasTexture(cPuddle), 3, 3, false),
  };
}

function createMasonryTextures(): { diffuse: THREE.CanvasTexture; normal: THREE.CanvasTexture } {
  const size = 512;
  const [cD, ctxD] = makeCanvas(size, size);
  const [cH, ctxH] = makeCanvas(size, size);

  ctxD.fillStyle = '#151a24';
  ctxD.fillRect(0, 0, size, size);
  ctxH.fillStyle = '#222222';
  ctxH.fillRect(0, 0, size, size);

  const rows = 8;
  const cols = 4;
  const rh = size / rows;
  const cw = size / cols;

  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * (cw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const n = seededNoise(c * 5.2 + r, r * 11.7);
      const x = c * cw + off;
      const y = r * rh;
      const base = Math.floor(38 + n * 24);
      ctxD.fillStyle = `rgb(${base + 2}, ${base + 7}, ${base + 16})`;
      ctxD.fillRect(x + 2, y + 2, cw - 4, rh - 4);

      // Subtle weathered rain streak patina
      ctxD.fillStyle = `rgba(10, 14, 22, ${0.14 + n * 0.14})`;
      ctxD.fillRect(x + 2, y + rh - 14, cw - 4, 12);

      if (r % 4 === 0) {
        ctxD.fillStyle = 'rgba(206, 168, 96, 0.32)';
        ctxD.fillRect(x + 2, y + 4, cw - 4, 4);
      }

      const bv = Math.floor(175 + n * 65);
      ctxH.fillStyle = `rgb(${bv},${bv},${bv})`;
      ctxH.fillRect(x + 3, y + 3, cw - 6, rh - 6);
    }
  }

  return {
    diffuse: configureRepeat(new THREE.CanvasTexture(cD), 2, 2, true),
    normal: configureRepeat(new THREE.CanvasTexture(heightCanvasToNormalCanvas(cH, 2.8)), 2, 2, false),
  };
}

function createFacadeWindowsTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const [canvas, ctx] = makeCanvas(w, h);

  ctx.fillStyle = '#1c222f';
  ctx.fillRect(0, 0, w, h);

  // Subtle ashlar stone horizontal courses
  ctx.fillStyle = 'rgba(255, 255, 255, 0.025)';
  for (let y = 0; y < h; y += 22) {
    ctx.fillRect(0, y, w, 1);
  }

  // Ornate Victorian cornices with antique gold trim
  for (let row = 0; row < 3; row++) {
    const y = row * (h / 3);
    ctx.fillStyle = '#131722';
    ctx.fillRect(0, y, w, 18);
    ctx.fillStyle = 'rgba(212, 174, 98, 0.48)';
    ctx.fillRect(0, y + 15, w, 3);
  }

  const cols = 4;
  const rows = 3;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const seed = seededNoise(c * 13.7, r * 29.1);
      const cx = (c + 0.5) * (w / cols);
      const top = r * (h / rows) + 34;
      const winW = 58;
      const winH = 104;

      // Sculpted limestone keystone surround
      ctx.fillStyle = '#2d3648';
      ctx.beginPath();
      ctx.roundRect(cx - winW * 0.5 - 7, top - 7, winW + 14, winH + 14, [32, 32, 2, 2]);
      ctx.fill();

      const lit = seed > 0.34;
      const grad = ctx.createLinearGradient(cx, top, cx, top + winH);
      if (lit) {
        if (seed > 0.84) {
          grad.addColorStop(0, '#b2eeff');
          grad.addColorStop(0.5, '#4c8cb8');
          grad.addColorStop(1, '#1a2f46');
        } else {
          grad.addColorStop(0, '#fff0c4');
          grad.addColorStop(0.45, '#e29640');
          grad.addColorStop(1, '#582c10');
        }
      } else {
        grad.addColorStop(0, '#121826');
        grad.addColorStop(1, '#090c13');
      }

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect(cx - winW * 0.5, top, winW, winH, [26, 26, 0, 0]);
      ctx.fill();

      // Interior draped velvet curtain silhouettes on lit rooms!
      if (lit) {
        ctx.fillStyle = 'rgba(22, 12, 16, 0.42)';
        ctx.beginPath();
        ctx.moveTo(cx - winW * 0.5, top);
        ctx.quadraticCurveTo(cx - winW * 0.12, top + winH * 0.45, cx - winW * 0.5, top + winH);
        ctx.closePath();
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(cx + winW * 0.5, top);
        ctx.quadraticCurveTo(cx + winW * 0.12, top + winH * 0.45, cx + winW * 0.5, top + winH);
        ctx.closePath();
        ctx.fill();
      }

      // Gothic arched mullions
      ctx.strokeStyle = '#141822';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(cx, top);
      ctx.lineTo(cx, top + winH);
      ctx.moveTo(cx - winW * 0.5, top + winH * 0.4);
      ctx.lineTo(cx + winW * 0.5, top + winH * 0.4);
      ctx.moveTo(cx - winW * 0.5, top + winH * 0.72);
      ctx.lineTo(cx + winW * 0.5, top + winH * 0.72);
      ctx.stroke();
    }
  }

  return configureRepeat(new THREE.CanvasTexture(canvas), 1, 1, true);
}

function createStainedGlassTexture(): THREE.CanvasTexture {
  const size = 512;
  const [canvas, ctx] = makeCanvas(size, size);
  const cx = size / 2;
  const cy = size / 2;

  ctx.fillStyle = '#0d121d';
  ctx.fillRect(0, 0, size, size);

  const bgGrad = ctx.createRadialGradient(cx, cy, 18, cx, cy, size * 0.48);
  bgGrad.addColorStop(0, '#fff5cc');
  bgGrad.addColorStop(0.26, '#a0ebff');
  bgGrad.addColorStop(0.54, '#d99e46');
  bgGrad.addColorStop(0.8, '#8a2338');
  bgGrad.addColorStop(1, '#121826');
  ctx.fillStyle = bgGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.46, 0, Math.PI * 2);
  ctx.fill();

  const petals = 12;
  ctx.strokeStyle = '#12151e';
  ctx.lineWidth = 7;
  for (let i = 0; i < petals; i++) {
    const a = (i / petals) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * size * 0.46, cy + Math.sin(a) * size * 0.46);
    ctx.stroke();

    const midA = a + Math.PI / petals;
    const px = cx + Math.cos(midA) * size * 0.3;
    const py = cy + Math.sin(midA) * size * 0.3;
    ctx.beginPath();
    ctx.arc(px, py, 32, 0, Math.PI * 2);
    ctx.stroke();
  }

  for (const r of [0.16, 0.32, 0.46]) {
    ctx.beginPath();
    ctx.arc(cx, cy, size * r, 0, Math.PI * 2);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createClockDialTexture(): THREE.CanvasTexture {
  const size = 512;
  const [canvas, ctx] = makeCanvas(size, size);
  const cx = size / 2;
  const cy = size / 2;

  ctx.clearRect(0, 0, size, size);

  const faceGrad = ctx.createRadialGradient(cx, cy, 20, cx, cy, size * 0.46);
  faceGrad.addColorStop(0, '#fff7dc');
  faceGrad.addColorStop(0.68, '#e6ba6c');
  faceGrad.addColorStop(1, '#7c5624');

  ctx.fillStyle = faceGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.46, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#1b1d24';
  ctx.lineWidth = 18;
  ctx.stroke();

  ctx.strokeStyle = '#d4af63';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.42, 0, Math.PI * 2);
  ctx.stroke();

  const numerals = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
  ctx.fillStyle = '#191512';
  ctx.font = 'bold 34px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  numerals.forEach((num, idx) => {
    const a = (idx / 12) * Math.PI * 2 - Math.PI / 2;
    const x = cx + Math.cos(a) * size * 0.34;
    const y = cy + Math.sin(a) * size * 0.34;
    ctx.fillText(num, x, y);
  });

  ctx.strokeStyle = 'rgba(25, 21, 18, 0.4)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.22, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createSilverFiligreeTextures(): { diffuse: THREE.CanvasTexture; normal: THREE.CanvasTexture } {
  const size = 512;
  const [cD, ctxD] = makeCanvas(size, size);
  const [cH, ctxH] = makeCanvas(size, size);

  const grad = ctxD.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, '#f4f8fe');
  grad.addColorStop(0.5, '#bccad9');
  grad.addColorStop(1, '#e1ebf6');
  ctxD.fillStyle = grad;
  ctxD.fillRect(0, 0, size, size);

  ctxH.fillStyle = '#d4d4d4';
  ctxH.fillRect(0, 0, size, size);

  // Fine Art Nouveau scrollwork carved deeply into metal heightmap for realistic engraved specular glints!
  for (let y = 32; y < size; y += 64) {
    ctxD.strokeStyle = 'rgba(26, 36, 52, 0.62)';
    ctxD.lineWidth = 3.5;
    ctxH.strokeStyle = '#383838';
    ctxH.lineWidth = 5;

    for (const ctx of [ctxD, ctxH]) {
      ctx.beginPath();
      for (let x = 0; x <= size; x += 8) {
        const wave = Math.sin((x / size) * Math.PI * 6) * 18;
        if (x === 0) ctx.moveTo(x, y + wave);
        else ctx.lineTo(x, y + wave);
      }
      ctx.stroke();
    }

    // Ornate fleur-de-lis & spiral medallions
    for (let i = 0; i < 6; i++) {
      const mx = (i + 0.5) * (size / 6);
      ctxD.strokeStyle = 'rgba(208, 168, 88, 0.52)';
      ctxD.lineWidth = 2.4;
      ctxD.beginPath();
      ctxD.arc(mx, y, 16, 0, Math.PI * 2);
      ctxD.stroke();

      ctxH.strokeStyle = '#ffffff';
      ctxH.lineWidth = 3;
      ctxH.beginPath();
      ctxH.arc(mx, y, 16, 0, Math.PI * 2);
      ctxH.stroke();
    }
  }

  return {
    diffuse: configureRepeat(new THREE.CanvasTexture(cD), 2, 1, true),
    normal: configureRepeat(new THREE.CanvasTexture(heightCanvasToNormalCanvas(cH, 3.0)), 2, 1, false),
  };
}

function createWalnutTextures(): { diffuse: THREE.CanvasTexture; normal: THREE.CanvasTexture } {
  const size = 256;
  const [cD, ctxD] = makeCanvas(size, size);
  const [cH, ctxH] = makeCanvas(size, size);

  ctxD.fillStyle = '#3d2417';
  ctxD.fillRect(0, 0, size, size);
  ctxH.fillStyle = '#cccccc';
  ctxH.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 3) {
    const shade = Math.floor(24 + Math.sin(y * 0.14) * 14 + seededNoise(y, 3.1) * 12);
    ctxD.fillStyle = `rgb(${shade + 32}, ${shade + 10}, ${shade})`;
    ctxD.fillRect(0, y, size, 3);
  }

  // Deep diamond checkering grip pattern carved into normal map
  ctxD.strokeStyle = 'rgba(15, 8, 5, 0.52)';
  ctxD.lineWidth = 1.6;
  ctxH.strokeStyle = '#252525';
  ctxH.lineWidth = 2.4;
  for (let i = -size; i < size * 2; i += 14) {
    for (const ctx of [ctxD, ctxH]) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + size, size);
      ctx.moveTo(i + size, 0);
      ctx.lineTo(i, size);
      ctx.stroke();
    }
  }

  return {
    diffuse: configureRepeat(new THREE.CanvasTexture(cD), 1, 1, true),
    normal: configureRepeat(new THREE.CanvasTexture(heightCanvasToNormalCanvas(cH, 2.8)), 1, 1, false),
  };
}

function createAnimeFaceTexture(variant: 'marksman' | 'duelist' | 'sentinel' | 'huntsman' | 'boss'): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const [canvas, ctx] = makeCanvas(w, h);

  if (variant === 'sentinel') ctx.fillStyle = '#dde4ee';
  else if (variant === 'boss') ctx.fillStyle = '#f3e5df';
  else ctx.fillStyle = '#ecd7cc';
  ctx.fillRect(0, 0, w, h);

  const cx = w * 0.5;
  const eyeY = h * 0.48;

  if (variant !== 'sentinel' && variant !== 'huntsman') {
    for (const bx of [cx - 72, cx + 72]) {
      const blush = ctx.createRadialGradient(bx, eyeY + 34, 4, bx, eyeY + 34, 44);
      blush.addColorStop(0, 'rgba(218, 128, 134, 0.3)');
      blush.addColorStop(1, 'rgba(218, 128, 134, 0)');
      ctx.fillStyle = blush;
      ctx.fillRect(0, 0, w, h);
    }
  }

  const drawAnimeEye = (ex: number, ey: number, irisTop: string, irisBot: string, flip: number) => {
    ctx.save();
    ctx.translate(ex, ey);
    ctx.scale(flip, 1);

    ctx.fillStyle = '#f9fbff';
    ctx.beginPath();
    ctx.ellipse(0, 0, 34, 22, 0, 0, Math.PI * 2);
    ctx.fill();

    const ig = ctx.createLinearGradient(0, -18, 0, 18);
    ig.addColorStop(0, irisTop);
    ig.addColorStop(1, irisBot);
    ctx.fillStyle = ig;
    ctx.beginPath();
    ctx.ellipse(0, 2, 18, 20, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#120d16';
    ctx.beginPath();
    ctx.ellipse(0, 3, 7.5, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-6, -7, 5.5, 0, Math.PI * 2);
    ctx.arc(7, 7, 2.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#16141d';
    ctx.lineWidth = 6.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-36, -4);
    ctx.quadraticCurveTo(0, -28, 38, -10);
    ctx.stroke();

    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-22, 19);
    ctx.quadraticCurveTo(0, 24, 24, 17);
    ctx.stroke();

    ctx.strokeStyle = variant === 'boss' ? '#7b7f8c' : '#2a2632';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-34, -36);
    ctx.quadraticCurveTo(2, -45, 34, -32);
    ctx.stroke();

    ctx.restore();
  };

  if (variant === 'marksman') {
    ctx.fillStyle = '#242b3b';
    ctx.beginPath();
    ctx.moveTo(cx - 120, eyeY - 22);
    ctx.quadraticCurveTo(cx, eyeY - 54, cx + 120, eyeY - 22);
    ctx.lineTo(cx + 106, eyeY + 26);
    ctx.quadraticCurveTo(cx, eyeY + 12, cx - 106, eyeY + 26);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#d4af63';
    ctx.lineWidth = 4;
    ctx.stroke();
    drawAnimeEye(cx - 58, eyeY, '#ffd166', '#d97706', 1);
    drawAnimeEye(cx + 58, eyeY, '#ffd166', '#d97706', -1);
  } else if (variant === 'duelist') {
    drawAnimeEye(cx - 56, eyeY, '#ff6b8b', '#9e1c36', 1);
    drawAnimeEye(cx + 56, eyeY, '#ff6b8b', '#9e1c36', -1);
    ctx.strokeStyle = '#c9a259';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx - 95, eyeY + 32);
    ctx.quadraticCurveTo(cx - 72, eyeY + 46, cx - 50, eyeY + 34);
    ctx.stroke();
  } else if (variant === 'sentinel') {
    ctx.strokeStyle = '#c9a259';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(cx, h * 0.16);
    ctx.lineTo(cx, h * 0.84);
    ctx.stroke();

    for (const ex of [cx - 58, cx + 58]) {
      ctx.fillStyle = '#111926';
      ctx.beginPath();
      ctx.ellipse(ex, eyeY, 32, 18, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#9be3ff';
      ctx.beginPath();
      ctx.arc(ex, eyeY, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#d4af63';
      ctx.lineWidth = 4;
      ctx.stroke();
    }
  } else if (variant === 'huntsman') {
    const maskG = ctx.createLinearGradient(cx - 115, eyeY - 40, cx + 115, eyeY + 75);
    maskG.addColorStop(0, '#cfd8e4');
    maskG.addColorStop(0.5, '#8f8468');
    maskG.addColorStop(1, '#c8a962');
    ctx.fillStyle = maskG;
    ctx.beginPath();
    ctx.moveTo(cx - 118, eyeY - 36);
    ctx.quadraticCurveTo(cx, eyeY - 66, cx + 118, eyeY - 36);
    ctx.lineTo(cx + 106, eyeY + 28);
    ctx.lineTo(cx, eyeY + 88);
    ctx.lineTo(cx - 106, eyeY + 28);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#d4af63';
    ctx.lineWidth = 5;
    ctx.stroke();

    drawAnimeEye(cx + 56, eyeY, '#8be2ff', '#255c82', -1);

    ctx.fillStyle = '#0d1c28';
    ctx.beginPath();
    ctx.arc(cx - 56, eyeY, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#d4af63';
    ctx.lineWidth = 6;
    ctx.stroke();

    const lensGrad = ctx.createRadialGradient(cx - 56, eyeY, 4, cx - 56, eyeY, 26);
    lensGrad.addColorStop(0, '#e8fbff');
    lensGrad.addColorStop(0.45, '#59d8ff');
    lensGrad.addColorStop(1, '#0c4f6b');
    ctx.fillStyle = lensGrad;
    ctx.beginPath();
    ctx.arc(cx - 56, eyeY, 25, 0, Math.PI * 2);
    ctx.fill();
  } else {
    drawAnimeEye(cx - 58, eyeY, '#ff9f43', '#c0182b', 1);
    const maskGrad = ctx.createLinearGradient(cx, eyeY - 60, cx + 120, eyeY + 60);
    maskGrad.addColorStop(0, '#eef4fb');
    maskGrad.addColorStop(0.5, '#8a96aa');
    maskGrad.addColorStop(1, '#d7e2ee');
    ctx.fillStyle = maskGrad;
    ctx.beginPath();
    ctx.moveTo(cx - 8, eyeY - 38);
    ctx.quadraticCurveTo(cx + 68, eyeY - 66, cx + 124, eyeY - 18);
    ctx.quadraticCurveTo(cx + 106, eyeY + 42, cx + 22, eyeY + 38);
    ctx.quadraticCurveTo(cx + 4, eyeY + 12, cx - 8, eyeY - 38);
    ctx.fill();
    ctx.strokeStyle = '#252b38';
    ctx.lineWidth = 3;
    ctx.stroke();
    drawAnimeEye(cx + 58, eyeY, '#ffbe55', '#d92638', -1);
  }

  if (variant !== 'sentinel') {
    if (variant !== 'huntsman') {
      ctx.strokeStyle = 'rgba(130, 88, 78, 0.55)';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(cx, eyeY + 38);
      ctx.lineTo(cx - 4, eyeY + 54);
      ctx.stroke();
    }
    ctx.strokeStyle = variant === 'boss' ? '#9e2a3b' : '#9c5f5c';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(cx - 22, eyeY + 86);
    ctx.quadraticCurveTo(cx, eyeY + 94, cx + 22, eyeY + 86);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextures(): ProceduralTextureSet {
  const cobble = createCobblestoneTextures();
  const masonry = createMasonryTextures();
  const filigree = createSilverFiligreeTextures();
  const walnut = createWalnutTextures();

  return {
    cobblestoneDiffuse: cobble.diffuse,
    cobblestoneRoughness: cobble.roughness,
    cobblestoneNormal: cobble.normal,
    puddleMask: cobble.puddleMask,
    masonryDiffuse: masonry.diffuse,
    masonryNormal: masonry.normal,
    facadeWindows: createFacadeWindowsTexture(),
    stainedGlass: createStainedGlassTexture(),
    clockDial: createClockDialTexture(),
    silverFiligree: filigree.diffuse,
    silverFiligreeNormal: filigree.normal,
    walnutWood: walnut.diffuse,
    walnutNormal: walnut.normal,
    animeFaces: {
      marksman: createAnimeFaceTexture('marksman'),
      duelist: createAnimeFaceTexture('duelist'),
      sentinel: createAnimeFaceTexture('sentinel'),
      huntsman: createAnimeFaceTexture('huntsman'),
      boss: createAnimeFaceTexture('boss'),
    },
  };
}
