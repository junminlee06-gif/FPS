import * as THREE from 'three';

export interface ProceduralTextureSet {
  cobblestoneDiffuse: THREE.CanvasTexture;
  cobblestoneRoughness: THREE.CanvasTexture;
  cobblestoneBump: THREE.CanvasTexture;
  masonryDiffuse: THREE.CanvasTexture;
  masonryBump: THREE.CanvasTexture;
  facadeWindows: THREE.CanvasTexture;
  stainedGlass: THREE.CanvasTexture;
  clockDial: THREE.CanvasTexture;
  silverFiligree: THREE.CanvasTexture;
  walnutWood: THREE.CanvasTexture;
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
  tex.anisotropy = 8;
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function seededNoise(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function createCobblestoneTextures(): {
  diffuse: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
} {
  const size = 512;
  const [cDiff, ctxD] = makeCanvas(size, size);
  const [cRough, ctxR] = makeCanvas(size, size);
  const [cBump, ctxB] = makeCanvas(size, size);

  // Mortar base (wet dark slate)
  ctxD.fillStyle = '#141923';
  ctxD.fillRect(0, 0, size, size);
  ctxR.fillStyle = '#242424'; // wet grooves
  ctxR.fillRect(0, 0, size, size);
  ctxB.fillStyle = '#181818';
  ctxB.fillRect(0, 0, size, size);

  const rows = 16;
  const rowH = size / rows;

  for (let row = 0; row < rows; row++) {
    const cols = 10;
    const colW = size / cols;
    const offset = (row % 2) * (colW * 0.5);

    for (let col = -1; col <= cols; col++) {
      const seed = seededNoise(col + row * 19.3, row * 7.1);
      const x = col * colW + offset;
      const y = row * rowH;
      const pad = 2.6;
      const bw = colW - pad * 2;
      const bh = rowH - pad * 2;

      // Subtle cool slate + mossy Victorian undertone
      const lum = Math.floor(38 + seed * 26);
      const blueTint = Math.floor(lum * 1.18);
      const warmTint = seed > 0.78 ? 10 : 0;
      ctxD.fillStyle = `rgb(${lum + warmTint}, ${lum + 4}, ${blueTint})`;

      ctxD.beginPath();
      ctxD.roundRect(x + pad, y + pad, bw, bh, 5);
      ctxD.fill();

      // Subtle stone highlight rim
      ctxD.strokeStyle = `rgba(175, 200, 230, ${0.08 + seed * 0.08})`;
      ctxD.lineWidth = 1.2;
      ctxD.stroke();

      // Bump height
      const bumpVal = Math.floor(150 + seed * 90);
      ctxB.fillStyle = `rgb(${bumpVal},${bumpVal},${bumpVal})`;
      ctxB.beginPath();
      ctxB.roundRect(x + pad + 1, y + pad + 1, bw - 2, bh - 2, 4);
      ctxB.fill();

      // Roughness (wet rain puddles = very glossy dark values, dry stone tops = mid gray)
      const puddleNoise = Math.sin(x * 0.025) * Math.cos(y * 0.025) + Math.sin((x + y) * 0.015);
      const isPuddle = puddleNoise > 0.35;
      const rVal = isPuddle ? Math.floor(18 + seed * 22) : Math.floor(80 + seed * 75);
      ctxR.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
      ctxR.beginPath();
      ctxR.roundRect(x + pad, y + pad, bw, bh, 4);
      ctxR.fill();
    }
  }

  // Add subtle rain sheen streaks over puddles
  const grad = ctxR.createRadialGradient(size * 0.35, size * 0.6, 10, size * 0.35, size * 0.6, size * 0.38);
  grad.addColorStop(0, 'rgba(10,10,10,0.75)');
  grad.addColorStop(1, 'rgba(10,10,10,0)');
  ctxR.fillStyle = grad;
  ctxR.fillRect(0, 0, size, size);

  return {
    diffuse: configureRepeat(new THREE.CanvasTexture(cDiff), 14, 14, true),
    roughness: configureRepeat(new THREE.CanvasTexture(cRough), 14, 14, false),
    bump: configureRepeat(new THREE.CanvasTexture(cBump), 14, 14, false),
  };
}

function createMasonryTextures(): { diffuse: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const size = 512;
  const [cD, ctxD] = makeCanvas(size, size);
  const [cB, ctxB] = makeCanvas(size, size);

  ctxD.fillStyle = '#1b202b';
  ctxD.fillRect(0, 0, size, size);
  ctxB.fillStyle = '#303030';
  ctxB.fillRect(0, 0, size, size);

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
      const base = Math.floor(42 + n * 24);
      ctxD.fillStyle = `rgb(${base + 2}, ${base + 6}, ${base + 15})`;
      ctxD.fillRect(x + 2, y + 2, cw - 4, rh - 4);

      // Subtle Art Nouveau carved horizontal trim every 4th row
      if (r % 4 === 0) {
        ctxD.fillStyle = 'rgba(196, 160, 92, 0.22)';
        ctxD.fillRect(x + 2, y + 4, cw - 4, 4);
      }

      const bv = Math.floor(170 + n * 60);
      ctxB.fillStyle = `rgb(${bv},${bv},${bv})`;
      ctxB.fillRect(x + 3, y + 3, cw - 6, rh - 6);
    }
  }

  return {
    diffuse: configureRepeat(new THREE.CanvasTexture(cD), 2, 2, true),
    bump: configureRepeat(new THREE.CanvasTexture(cB), 2, 2, false),
  };
}

function createFacadeWindowsTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const [canvas, ctx] = makeCanvas(w, h);

  // Dark Victorian limestone facade
  ctx.fillStyle = '#202633';
  ctx.fillRect(0, 0, w, h);

  // Horizontal cornices with muted antique gold lines
  for (let row = 0; row < 3; row++) {
    const y = row * (h / 3);
    ctx.fillStyle = '#171c26';
    ctx.fillRect(0, y, w, 16);
    ctx.fillStyle = 'rgba(201, 162, 89, 0.35)';
    ctx.fillRect(0, y + 14, w, 3);
  }

  // Tall arched Victorian windows
  const cols = 4;
  const rows = 3;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const seed = seededNoise(c * 13.7, r * 29.1);
      const cx = (c + 0.5) * (w / cols);
      const top = r * (h / rows) + 34;
      const winW = 58;
      const winH = 104;

      // Stone frame
      ctx.fillStyle = '#2d3546';
      ctx.beginPath();
      ctx.roundRect(cx - winW * 0.5 - 6, top - 6, winW + 12, winH + 12, [30, 30, 2, 2]);
      ctx.fill();

      // Lit vs dark Victorian interior
      const lit = seed > 0.36;
      const grad = ctx.createLinearGradient(cx, top, cx, top + winH);
      if (lit) {
        if (seed > 0.84) {
          // Liquid Silverium alchemical studio window
          grad.addColorStop(0, '#9be3ff');
          grad.addColorStop(0.6, '#487ca8');
          grad.addColorStop(1, '#1d3249');
        } else {
          // Warm Victorian gaslamp amber window
          grad.addColorStop(0, '#ffe3a3');
          grad.addColorStop(0.55, '#d68a38');
          grad.addColorStop(1, '#5d3214');
        }
      } else {
        grad.addColorStop(0, '#131926');
        grad.addColorStop(1, '#0b0e15');
      }

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect(cx - winW * 0.5, top, winW, winH, [26, 26, 0, 0]);
      ctx.fill();

      // Mullion crossbars
      ctx.strokeStyle = '#151922';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(cx, top);
      ctx.lineTo(cx, top + winH);
      ctx.moveTo(cx - winW * 0.5, top + winH * 0.42);
      ctx.lineTo(cx + winW * 0.5, top + winH * 0.42);
      ctx.moveTo(cx - winW * 0.5, top + winH * 0.72);
      ctx.lineTo(cx + winW * 0.5, top + winH * 0.72);
      ctx.stroke();

      // Ornate wrought-iron balcony railing silhouette at base
      ctx.strokeStyle = 'rgba(201, 162, 89, 0.45)';
      ctx.lineWidth = 2;
      ctx.strokeRect(cx - winW * 0.56, top + winH - 18, winW * 1.12, 20);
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
  bgGrad.addColorStop(0, '#fff2c2');
  bgGrad.addColorStop(0.28, '#9be3ff');
  bgGrad.addColorStop(0.55, '#c99342');
  bgGrad.addColorStop(0.8, '#7e2436');
  bgGrad.addColorStop(1, '#121826');
  ctx.fillStyle = bgGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.46, 0, Math.PI * 2);
  ctx.fill();

  // Art Nouveau Rose-Window petals
  const petals = 12;
  ctx.strokeStyle = '#141720';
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

  // Concentric iron rings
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
  faceGrad.addColorStop(0, '#fff5d6');
  faceGrad.addColorStop(0.7, '#e2b669');
  faceGrad.addColorStop(1, '#7a5624');

  ctx.fillStyle = faceGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.46, 0, Math.PI * 2);
  ctx.fill();

  // Ornate outer bezel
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

  // Inner Art Nouveau clockwork motif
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

function createSilverFiligreeTexture(): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);

  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, '#eef4fb');
  grad.addColorStop(0.5, '#b6c5d8');
  grad.addColorStop(1, '#dbe6f2');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Delicate engraved Victorian filigree scrollwork
  ctx.strokeStyle = 'rgba(28, 38, 56, 0.55)';
  ctx.lineWidth = 2.2;
  for (let y = 16; y < size; y += 32) {
    ctx.beginPath();
    for (let x = 0; x <= size; x += 8) {
      const wave = Math.sin((x / size) * Math.PI * 6) * 9;
      if (x === 0) ctx.moveTo(x, y + wave);
      else ctx.lineTo(x, y + wave);
    }
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(205, 167, 89, 0.42)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 8; i++) {
    ctx.beginPath();
    ctx.arc((i + 0.5) * 32, size * 0.5, 12, 0, Math.PI * 2);
    ctx.stroke();
  }

  return configureRepeat(new THREE.CanvasTexture(canvas), 2, 1, true);
}

function createWalnutTexture(): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);

  ctx.fillStyle = '#3d2417';
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 3) {
    const shade = Math.floor(24 + Math.sin(y * 0.14) * 14 + seededNoise(y, 3.1) * 12);
    ctx.fillStyle = `rgb(${shade + 32}, ${shade + 10}, ${shade})`;
    ctx.fillRect(0, y, size, 3);
  }

  // Diamond checkering grip pattern
  ctx.strokeStyle = 'rgba(15, 8, 5, 0.45)';
  ctx.lineWidth = 1.5;
  for (let i = -size; i < size * 2; i += 14) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + size, size);
    ctx.moveTo(i + size, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
  }

  return configureRepeat(new THREE.CanvasTexture(canvas), 1, 1, true);
}

/**
 * Generates crisp stylized anime-PBR face textures inspired by Silver Palace
 * (expressive eyes, Victorian masquerade half-masks, porcelain clockwork filigree)
 * mapped cleanly onto the front hemisphere of stylized character heads.
 */
function createAnimeFaceTexture(variant: 'marksman' | 'duelist' | 'sentinel' | 'huntsman' | 'boss'): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const [canvas, ctx] = makeCanvas(w, h);

  // Skin / porcelain base
  if (variant === 'sentinel') {
    ctx.fillStyle = '#dde4ee'; // gilded porcelain mask
  } else if (variant === 'boss') {
    ctx.fillStyle = '#f3e5df'; // alabaster anime porcelain skin
  } else {
    ctx.fillStyle = '#ecd7cc'; // stylized anime skin tone
  }
  ctx.fillRect(0, 0, w, h);

  // Subtle soft anime blush & jaw contour
  const cx = w * 0.5;
  const eyeY = h * 0.48;

  if (variant !== 'sentinel' && variant !== 'huntsman') {
    const blushL = ctx.createRadialGradient(cx - 72, eyeY + 34, 4, cx - 72, eyeY + 34, 44);
    blushL.addColorStop(0, 'rgba(218, 128, 134, 0.3)');
    blushL.addColorStop(1, 'rgba(218, 128, 134, 0)');
    ctx.fillStyle = blushL;
    ctx.fillRect(0, 0, w, h);

    const blushR = ctx.createRadialGradient(cx + 72, eyeY + 34, 4, cx + 72, eyeY + 34, 44);
    blushR.addColorStop(0, 'rgba(218, 128, 134, 0.3)');
    blushR.addColorStop(1, 'rgba(218, 128, 134, 0)');
    ctx.fillStyle = blushR;
    ctx.fillRect(0, 0, w, h);
  }

  // Draw crisp Silver Palace anime eyes
  const drawAnimeEye = (ex: number, ey: number, irisTop: string, irisBot: string, flip: number) => {
    ctx.save();
    ctx.translate(ex, ey);
    ctx.scale(flip, 1);

    // Sclera
    ctx.fillStyle = '#f9fbff';
    ctx.beginPath();
    ctx.ellipse(0, 0, 34, 22, 0, 0, Math.PI * 2);
    ctx.fill();

    // Iris gradient
    const ig = ctx.createLinearGradient(0, -18, 0, 18);
    ig.addColorStop(0, irisTop);
    ig.addColorStop(1, irisBot);
    ctx.fillStyle = ig;
    ctx.beginPath();
    ctx.ellipse(0, 2, 18, 20, 0, 0, Math.PI * 2);
    ctx.fill();

    // Pupil
    ctx.fillStyle = '#120d16';
    ctx.beginPath();
    ctx.ellipse(0, 3, 7.5, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    // Crisp anime catchlights
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-6, -7, 5.5, 0, Math.PI * 2);
    ctx.arc(7, 7, 2.8, 0, Math.PI * 2);
    ctx.fill();

    // Upper dramatic lash line
    ctx.strokeStyle = '#16141d';
    ctx.lineWidth = 6.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-36, -4);
    ctx.quadraticCurveTo(0, -28, 38, -10);
    ctx.stroke();

    // Lower subtle lash
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-22, 19);
    ctx.quadraticCurveTo(0, 24, 24, 17);
    ctx.stroke();

    // Expressive eyebrow
    ctx.strokeStyle = variant === 'boss' ? '#7b7f8c' : '#2a2632';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-34, -36);
    ctx.quadraticCurveTo(2, -45, 34, -32);
    ctx.stroke();

    ctx.restore();
  };

  if (variant === 'marksman') {
    drawAnimeEye(cx - 58, eyeY, '#f0b84a', '#9c4e18', 1);
    drawAnimeEye(cx + 58, eyeY, '#f0b84a', '#9c4e18', -1);

    // Ornate silver-and-gold Victorian Venetian eye mask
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

    // Re-draw glowing amber eyes through mask apertures
    drawAnimeEye(cx - 58, eyeY, '#ffd166', '#d97706', 1);
    drawAnimeEye(cx + 58, eyeY, '#ffd166', '#d97706', -1);
  } else if (variant === 'duelist') {
    drawAnimeEye(cx - 56, eyeY, '#ff6b8b', '#9e1c36', 1);
    drawAnimeEye(cx + 56, eyeY, '#ff6b8b', '#9e1c36', -1);

    // Sleek crimson-gold cheek crest
    ctx.strokeStyle = '#c9a259';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx - 95, eyeY + 32);
    ctx.quadraticCurveTo(cx - 72, eyeY + 46, cx - 50, eyeY + 34);
    ctx.stroke();
  } else if (variant === 'sentinel') {
    // Clockwork Porcelain Automaton face with glowing cyan Silverium optical lenses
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
    // Clockwork Huntsman: Ornate silver-gold half-beaked Venetian mask + glowing cyan clockwork monocle lens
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

    // Sharp exposed silver-ice eye on right side
    drawAnimeEye(cx + 56, eyeY, '#8be2ff', '#255c82', -1);

    // Glowing cyan clockwork sniper monocle over left eye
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
    // BOSS: Lady Cinder — glowing amber-crimson anime eyes + filigree silver half-mask over right eye
    drawAnimeEye(cx - 58, eyeY, '#ff9f43', '#c0182b', 1);
    drawAnimeEye(cx + 58, eyeY, '#ff9f43', '#c0182b', -1);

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

  // Subtle nose & delicate anime mouth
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

  return {
    cobblestoneDiffuse: cobble.diffuse,
    cobblestoneRoughness: cobble.roughness,
    cobblestoneBump: cobble.bump,
    masonryDiffuse: masonry.diffuse,
    masonryBump: masonry.bump,
    facadeWindows: createFacadeWindowsTexture(),
    stainedGlass: createStainedGlassTexture(),
    clockDial: createClockDialTexture(),
    silverFiligree: createSilverFiligreeTexture(),
    walnutWood: createWalnutTexture(),
    animeFaces: {
      marksman: createAnimeFaceTexture('marksman'),
      duelist: createAnimeFaceTexture('duelist'),
      sentinel: createAnimeFaceTexture('sentinel'),
      huntsman: createAnimeFaceTexture('huntsman'),
      boss: createAnimeFaceTexture('boss'),
    },
  };
}
