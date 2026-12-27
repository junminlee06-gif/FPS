import * as THREE from 'three';

interface TracerEffect {
  group: THREE.Group;
  coreMat: THREE.MeshBasicMaterial;
  haloMat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
}

interface SparkParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  gravity: number;
  life: number;
  maxLife: number;
  bounce: boolean;
  alignVelocity: boolean;
}

interface SmokeSprite {
  sprite: THREE.Sprite;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
  maxOpacity: number;
  rotSpeed: number;
}

interface ShockwaveRing {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  maxScale: number;
}

interface SlashArcEffect {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  life: number;
  maxLife: number;
  spinSpeed: number;
}

interface BulletDecalEffect {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  emberMesh: THREE.Mesh;
  emberMat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
  emberLife: number;
}

function createBulletHoleTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;

  ctx.clearRect(0, 0, size, size);

  // Outer gunpowder soot & fractured granite halo
  const soot = ctx.createRadialGradient(cx, cx, 6, cx, cx, cx * 0.9);
  soot.addColorStop(0, 'rgba(10, 12, 16, 0.96)');
  soot.addColorStop(0.24, 'rgba(18, 22, 28, 0.88)');
  soot.addColorStop(0.5, 'rgba(34, 38, 46, 0.45)');
  soot.addColorStop(1, 'rgba(16, 20, 26, 0)');
  ctx.fillStyle = soot;
  ctx.fillRect(0, 0, size, size);

  // Radial fracture cracks in stone
  ctx.save();
  ctx.translate(cx, cx);
  ctx.strokeStyle = 'rgba(12, 14, 18, 0.72)';
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + (i % 2) * 0.25;
    const len = 24 + (i % 3) * 14;
    ctx.lineWidth = i % 2 === 0 ? 2.1 : 1.3;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 8, Math.sin(a) * 8);
    ctx.lineTo(Math.cos(a + 0.08) * (len * 0.55), Math.sin(a + 0.08) * (len * 0.55));
    ctx.lineTo(Math.cos(a - 0.05) * len, Math.sin(a - 0.05) * len);
    ctx.stroke();
  }
  ctx.restore();

  // Deep pitch-black bullet core crater + subtle chipped bright rim
  ctx.beginPath();
  ctx.arc(cx, cx, 13, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(4, 5, 8, 0.98)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(155, 168, 186, 0.35)';
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSoftSmokeTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;

  ctx.clearRect(0, 0, size, size);
  // Multi-lobe organic cloud wisp puff (zero harsh sphere edges!)
  const lobes = [
    { x: cx, y: cx, r: cx * 0.85, a: 0.55 },
    { x: cx - 18, y: cx - 10, r: cx * 0.55, a: 0.42 },
    { x: cx + 16, y: cx - 8, r: cx * 0.52, a: 0.4 },
    { x: cx + 6, y: cx + 14, r: cx * 0.54, a: 0.38 },
  ];
  for (const l of lobes) {
    const g = ctx.createRadialGradient(l.x, l.y, 2, l.x, l.y, l.r);
    g.addColorStop(0, `rgba(235, 242, 250, ${l.a})`);
    g.addColorStop(0.5, `rgba(190, 206, 224, ${l.a * 0.48})`);
    g.addColorStop(1, 'rgba(150, 170, 195, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCrescentSlashMaterial(colorHex: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: 1 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        // Tapered leading edge + soft trailing dissolve!
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        float ang = atan(p.y, p.x);
        float radialGlow = smoothstep(0.58, 0.92, r) * smoothstep(1.0, 0.92, r);
        float coreEdge = smoothstep(0.84, 0.94, r) * smoothstep(1.0, 0.93, r);
        float arcTaper = smoothstep(-1.35, 0.1, ang) * smoothstep(1.35, 0.35, ang);
        vec3 col = mix(uColor, vec3(1.0), coreEdge * 0.78);
        float alpha = (radialGlow * 0.85 + coreEdge * 0.6) * arcTaper * uOpacity;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

export class VfxManager {
  private tracers: TracerEffect[] = [];
  private sparks: SparkParticle[] = [];
  private smokeSprites: SmokeSprite[] = [];
  private rings: ShockwaveRing[] = [];
  private slashArcs: SlashArcEffect[] = [];
  private decals: BulletDecalEffect[] = [];
  private readonly maxDecals = 48;
  private flashLight: THREE.PointLight;
  private flashTimer = 0;

  private readonly sparkGeo = new THREE.BoxGeometry(0.024, 0.024, 0.28);
  private readonly rubbleGeo = new THREE.DodecahedronGeometry(0.036, 0);
  private readonly dropletGeo = new THREE.BoxGeometry(0.0045, 0.0045, 0.072);
  private readonly petalGeo = new THREE.OctahedronGeometry(0.082, 0);
  private readonly casingGeo = new THREE.CylinderGeometry(0.016, 0.016, 0.064, 8);
  private readonly decalGeo = new THREE.PlaneGeometry(0.22, 0.22);
  private readonly emberGeo = new THREE.PlaneGeometry(0.09, 0.09);
  private readonly smokeTex = createSoftSmokeTexture();
  private readonly bulletHoleTex = createBulletHoleTexture();
  private readonly tempLookTarget = new THREE.Vector3();

  constructor(private readonly scene: THREE.Scene) {
    this.flashLight = new THREE.PointLight(0xffcf88, 0, 15, 1.7);
    this.scene.add(this.flashLight);
  }

  public triggerFlash(pos: THREE.Vector3, color: number, intensity = 9, duration = 0.09): void {
    this.flashLight.position.copy(pos);
    this.flashLight.color.setHex(color);
    this.flashLight.intensity = intensity;
    this.flashTimer = duration;
  }

  /**
   * Dual-layer incandescent core + luminous outer aura bullet tracer!
   */
  public spawnBulletTracer(start: THREE.Vector3, end: THREE.Vector3, color: number, thickness = 0.022): void {
    const dir = new THREE.Vector3().subVectors(end, start);
    const len = dir.length();
    if (len < 0.05) return;

    const group = new THREE.Group();
    const coreGeo = new THREE.CylinderGeometry(thickness * 0.22, thickness * 0.45, len, 6);
    coreGeo.rotateX(Math.PI / 2);
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const haloGeo = new THREE.CylinderGeometry(thickness * 0.7, thickness * 1.45, len, 6);
    haloGeo.rotateX(Math.PI / 2);
    const haloMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.56,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    group.add(new THREE.Mesh(coreGeo, coreMat), new THREE.Mesh(haloGeo, haloMat));
    group.position.copy(start).addScaledVector(dir, 0.5);
    group.lookAt(end);
    this.scene.add(group);
    this.tracers.push({ group, coreMat, haloMat, life: 0.13, maxLife: 0.13 });
  }

  /**
   * Spawns dynamic barrel flash, wispy gunsmoke clouds, and hot muzzle sparks for enemy & player shots!
   */
  public spawnMuzzleBurst(pos: THREE.Vector3, color: number): void {
    this.triggerFlash(pos, color, 8.5, 0.07);
    this.spawnSmokePuff(pos, 3, 0.24);
    this.spawnSparks(pos, 5, color, 6.2, false);
  }

  /**
   * Delicate rising hot-barrel heat smoke wisp after gunfire!
   */
  public spawnBarrelHeatWisp(pos: THREE.Vector3): void {
    const mat = new THREE.SpriteMaterial({
      map: this.smokeTex,
      color: 0xd0e2f4,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.position.copy(pos);
    const s0 = 0.055 + Math.random() * 0.03;
    sprite.scale.setScalar(s0);
    mat.rotation = Math.random() * Math.PI * 2;
    this.scene.add(sprite);

    this.smokeSprites.push({
      sprite,
      vel: new THREE.Vector3((Math.random() - 0.5) * 0.18, 0.58 + Math.random() * 0.35, (Math.random() - 0.5) * 0.18),
      life: 0.62,
      maxLife: 0.62,
      startScale: s0,
      endScale: s0 * 3.8,
      maxOpacity: 0.18,
      rotSpeed: (Math.random() - 0.5) * 2.2,
    });
  }

  /**
   * Persistent CoD bullet-hole scorch decal + surface-specific stone rubble or wet cobblestone water splash!
   */
  public spawnImpactDecal(
    point: THREE.Vector3,
    normal: THREE.Vector3,
    isWaterFloor = false,
    overcharged = false,
  ): void {
    const n = normal.clone().normalize();
    const hitWater = isWaterFloor || (n.y > 0.72 && point.y < 0.28);

    // 1. Place pooled scorch crater decal oriented flat along surface normal
    if (this.decals.length >= this.maxDecals) {
      const oldest = this.decals.shift()!;
      this.scene.remove(oldest.mesh);
      this.scene.remove(oldest.emberMesh);
      oldest.mat.dispose();
      oldest.emberMat.dispose();
    }

    const mat = new THREE.MeshBasicMaterial({
      map: this.bulletHoleTex,
      transparent: true,
      opacity: hitWater ? 0.62 : 0.94,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const mesh = new THREE.Mesh(this.decalGeo, mat);
    mesh.position.copy(point).addScaledVector(n, 0.016);
    this.tempLookTarget.copy(mesh.position).add(n);
    mesh.lookAt(this.tempLookTarget);
    mesh.rotateZ(Math.random() * Math.PI * 2);
    const sz = (overcharged ? 1.32 : 0.88 + Math.random() * 0.34) * (hitWater ? 0.85 : 1);
    mesh.scale.setScalar(sz);
    this.scene.add(mesh);

    // Brief cooling hot ember center inside the bullet crater
    const emberMat = new THREE.MeshBasicMaterial({
      map: this.smokeTex,
      color: overcharged ? 0x72e6ff : 0xff9a3c,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    });
    const emberMesh = new THREE.Mesh(this.emberGeo, emberMat);
    emberMesh.position.copy(point).addScaledVector(n, 0.02);
    emberMesh.quaternion.copy(mesh.quaternion);
    emberMesh.scale.setScalar(overcharged ? 1.5 : 1.0);
    this.scene.add(emberMesh);

    this.decals.push({
      mesh,
      mat,
      emberMesh,
      emberMat,
      life: 24,
      maxLife: 24,
      emberLife: overcharged ? 1.15 : 0.72,
    });

    // 2. Surface-specific impact debris!
    if (hitWater) {
      this.spawnWaterSplash(point, overcharged ? 1.35 : 1.0);
      this.spawnSparks(point, overcharged ? 10 : 5, overcharged ? 0x8cecff : 0xffd284, 6.2, false);
    } else {
      // Granite / Masonry chips + stone dust puff + directional hot ricochet sparks
      this.spawnSmokePuff(point.clone().addScaledVector(n, 0.08), 3, 0.24, 0x9aa4b2);
      this.spawnSparks(point, overcharged ? 14 : 9, overcharged ? 0x8aeaff : 0xffcf78, 8.2, false);
      for (let i = 0; i < 6; i++) {
        const chipMat = new THREE.MeshStandardMaterial({
          color: 0x3b424f,
          roughness: 0.88,
          metalness: 0.08,
          transparent: true,
          opacity: 1,
        });
        const chip = new THREE.Mesh(this.rubbleGeo, chipMat);
        chip.position.copy(point).addScaledVector(n, 0.05);
        chip.scale.setScalar(0.55 + Math.random() * 0.85);
        const vel = n
          .clone()
          .multiplyScalar(2.4 + Math.random() * 3.6)
          .add(new THREE.Vector3((Math.random() - 0.5) * 4.2, 1.4 + Math.random() * 2.8, (Math.random() - 0.5) * 4.2));
        this.scene.add(chip);
        this.sparks.push({
          mesh: chip,
          vel,
          rotVel: new THREE.Vector3(Math.random() * 16, Math.random() * 16, Math.random() * 16),
          gravity: 16.5,
          life: 0.55 + Math.random() * 0.35,
          maxLife: 0.9,
          bounce: true,
          alignVelocity: false,
        });
      }
    }
  }

  /**
   * Wet cobblestone rainwater splash plume + expanding puddle ripple (for floor hits & CoD Tactical Slides!).
   */
  public spawnWaterSplash(pos: THREE.Vector3, scale = 1.0): void {
    const ringPos = new THREE.Vector3(pos.x, Math.max(0.03, pos.y + 0.02), pos.z);
    this.spawnShockwaveRing(ringPos, 0x96dcff, 1.45 * scale, 0.28, true);

    const dropCount = Math.round(9 * scale);
    for (let i = 0; i < dropCount; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xdaf4ff : 0x7ec8ee,
        transparent: true,
        opacity: 0.82,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const drop = new THREE.Mesh(this.dropletGeo, mat);
      drop.position.set(pos.x + (Math.random() - 0.5) * 0.14, Math.max(0.05, pos.y + 0.04), pos.z + (Math.random() - 0.5) * 0.14);
      const ang = Math.random() * Math.PI * 2;
      const radialSpd = (1.1 + Math.random() * 2.4) * scale;
      const vel = new THREE.Vector3(
        Math.cos(ang) * radialSpd,
        (2.8 + Math.random() * 3.8) * scale,
        Math.sin(ang) * radialSpd,
      );
      this.scene.add(drop);
      this.sparks.push({
        mesh: drop,
        vel,
        rotVel: new THREE.Vector3(0, 0, 0),
        gravity: 15.5,
        life: 0.34 + Math.random() * 0.18,
        maxLife: 0.52,
        bounce: false,
        alignVelocity: true,
      });
    }
  }

  /**
   * Differentiated CoD-grade enemy hit impact VFX (body mist, gold headshot burst, cyan armor ricochet, crimson kill cloud).
   */
  public spawnEnemyHitBurst(pos: THREE.Vector3, kind: 'normal' | 'crit' | 'armor' | 'kill'): void {
    if (kind === 'armor') {
      this.triggerFlash(pos, 0x76d4ff, 6.5, 0.06);
      this.spawnSparks(pos, 16, 0x8ae4ff, 10.2, false);
      this.spawnSmokePuff(pos, 2, 0.22, 0x92c8e8);
      return;
    }
    if (kind === 'crit') {
      this.triggerFlash(pos, 0xffe49c, 8.5, 0.08);
      this.spawnSparks(pos, 18, 0xffd978, 9.8, false);
      this.spawnSparks(pos, 7, 0x9eeeff, 6.2, true);
      this.spawnShockwaveRing(pos, 0xffe296, 1.35, 0.2, false);
      this.spawnSmokePuff(pos, 3, 0.28, 0x9a3648);
      return;
    }
    if (kind === 'kill') {
      this.triggerFlash(pos, 0xff7088, 9.5, 0.1);
      this.spawnSparks(pos, 16, 0xff8c66, 9.2, false);
      this.spawnSparks(pos, 12, 0xa8eaff, 6.6, true);
      this.spawnSmokePuff(pos, 5, 0.38, 0x8c2838);
      return;
    }
    // Standard crisp flesh/cloth impact burst
    this.spawnSparks(pos, 10, 0xffcc78, 7.6, false);
    this.spawnSmokePuff(pos, 2, 0.24, 0x7e2836);
  }

  public spawnSparks(pos: THREE.Vector3, count: number, color: number, speed = 7.5, silverPetals = false): void {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 3 === 0 && !silverPetals ? 0xfff6dc : color,
        transparent: true,
        opacity: 1,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(silverPetals ? this.petalGeo : this.sparkGeo, mat);
      mesh.position.copy(pos);

      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.72;
      const spd = speed * (0.45 + Math.random() * 0.85);
      const vel = new THREE.Vector3(
        Math.sin(phi) * Math.cos(theta) * spd,
        Math.cos(phi) * spd * 0.85 + 1.4,
        Math.sin(phi) * Math.sin(theta) * spd,
      );

      this.scene.add(mesh);
      this.sparks.push({
        mesh,
        vel,
        rotVel: new THREE.Vector3(Math.random() * 12, Math.random() * 12, Math.random() * 12),
        gravity: silverPetals ? 2.4 : 14.5,
        life: silverPetals ? 0.85 : 0.36 + Math.random() * 0.24,
        maxLife: silverPetals ? 0.85 : 0.6,
        bounce: !silverPetals,
        alignVelocity: !silverPetals,
      });
    }
  }

  /**
   * Soft billowy gunsmoke / impact dust sprites expanding & drifting upward (no raw sphere blobs!).
   */
  public spawnSmokePuff(pos: THREE.Vector3, count = 4, baseScale = 0.28, colorHex = 0xc2d4e8): void {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.smokeTex,
        color: colorHex,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.position.copy(pos).add(
        new THREE.Vector3((Math.random() - 0.5) * 0.12, (Math.random() - 0.5) * 0.08, (Math.random() - 0.5) * 0.12),
      );
      const s0 = baseScale * (0.75 + Math.random() * 0.45);
      sprite.scale.setScalar(s0);
      mat.rotation = Math.random() * Math.PI * 2;
      this.scene.add(sprite);

      this.smokeSprites.push({
        sprite,
        vel: new THREE.Vector3((Math.random() - 0.5) * 0.65, 0.75 + Math.random() * 0.65, (Math.random() - 0.5) * 0.65),
        life: 0.56 + Math.random() * 0.25,
        maxLife: 0.72,
        startScale: s0,
        endScale: s0 * 3.4,
        maxOpacity: 0.32,
        rotSpeed: (Math.random() - 0.5) * 1.8,
      });
    }
  }

  public spawnSpentCasings(origin: THREE.Vector3, rightDir: THREE.Vector3, count = 6): void {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: 0xe2bc66,
        metalness: 0.94,
        roughness: 0.2,
        transparent: true,
        opacity: 1,
      });
      const mesh = new THREE.Mesh(this.casingGeo, mat);
      mesh.position.copy(origin);
      const vel = rightDir
        .clone()
        .multiplyScalar(-1.3 - Math.random() * 1.4)
        .add(new THREE.Vector3((Math.random() - 0.5) * 1.1, 1.5 + Math.random() * 1.4, (Math.random() - 0.5) * 1.1));
      this.scene.add(mesh);
      this.sparks.push({
        mesh,
        vel,
        rotVel: new THREE.Vector3(16 + Math.random() * 10, 12, 18),
        gravity: 14.5,
        life: 1.5,
        maxLife: 1.5,
        bounce: true,
        alignVelocity: false,
      });
    }
  }

  public spawnShockwaveRing(
    pos: THREE.Vector3,
    color: number,
    maxScale = 5.5,
    duration = 0.36,
    horizontal = false,
  ): void {
    const geo = new THREE.RingGeometry(0.72, 1.0, 32);
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(pos);
    if (horizontal) {
      mesh.rotation.x = -Math.PI / 2;
    }
    mesh.scale.setScalar(0.25);
    this.scene.add(mesh);
    this.rings.push({ mesh, life: duration, maxLife: duration, maxScale });
  }

  public spawnSlashArc(
    pos: THREE.Vector3,
    quaternion: THREE.Quaternion,
    tiltZ: number,
    color = 0xa8e8ff,
    radius = 1.72,
  ): void {
    const geo = new THREE.PlaneGeometry(radius * 2.1, radius * 2.1);
    const mat = createCrescentSlashMaterial(color);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(pos);
    mesh.quaternion.copy(quaternion);
    mesh.rotateX(Math.PI / 2);
    mesh.rotateY(tiltZ);
    this.scene.add(mesh);
    this.slashArcs.push({ mesh, mat, life: 0.24, maxLife: 0.24, spinSpeed: 5.2 });
  }

  public update(dt: number, cameraPos: THREE.Vector3): void {
    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      if (this.flashTimer <= 0) {
        this.flashLight.intensity = 0;
      }
    }

    for (let i = this.decals.length - 1; i >= 0; i--) {
      const d = this.decals[i];
      d.life -= dt;
      if (d.emberLife > 0) {
        d.emberLife = Math.max(0, d.emberLife - dt);
        d.emberMat.opacity = Math.min(1, d.emberLife * 1.4);
        d.emberMesh.visible = d.emberLife > 0;
      }
      if (d.life <= 0) {
        this.scene.remove(d.mesh);
        this.scene.remove(d.emberMesh);
        d.mat.dispose();
        d.emberMat.dispose();
        this.decals.splice(i, 1);
      } else if (d.life < 3) {
        d.mat.opacity = Math.min(d.mat.opacity, d.life / 3);
      }
    }

    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.life -= dt;
      if (t.life <= 0) {
        this.scene.remove(t.group);
        for (const child of t.group.children) {
          if (child instanceof THREE.Mesh) child.geometry.dispose();
        }
        t.coreMat.dispose();
        t.haloMat.dispose();
        this.tracers.splice(i, 1);
      } else {
        const p = t.life / t.maxLife;
        t.coreMat.opacity = p;
        t.haloMat.opacity = p * 0.58;
      }
    }

    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.scene.remove(s.mesh);
        (s.mesh.material as THREE.Material).dispose();
        this.sparks.splice(i, 1);
        continue;
      }

      s.vel.y -= s.gravity * dt;
      s.mesh.position.addScaledVector(s.vel, dt);

      if (s.alignVelocity && s.vel.lengthSq() > 0.05) {
        this.tempLookTarget.copy(s.mesh.position).add(s.vel);
        s.mesh.lookAt(this.tempLookTarget);
      } else {
        s.mesh.rotation.x += s.rotVel.x * dt;
        s.mesh.rotation.y += s.rotVel.y * dt;
        s.mesh.rotation.z += s.rotVel.z * dt;
      }

      if (s.bounce && s.mesh.position.y < 0.04) {
        s.mesh.position.y = 0.04;
        s.vel.y = Math.abs(s.vel.y) * 0.42;
        s.vel.x *= 0.72;
        s.vel.z *= 0.72;
      }

      const ratio = s.life / s.maxLife;
      const mat = s.mesh.material as THREE.MeshBasicMaterial | THREE.MeshStandardMaterial;
      mat.opacity = Math.min(1, ratio * 1.4);
    }

    for (let i = this.smokeSprites.length - 1; i >= 0; i--) {
      const sm = this.smokeSprites[i];
      sm.life -= dt;
      if (sm.life <= 0) {
        this.scene.remove(sm.sprite);
        sm.sprite.material.dispose();
        this.smokeSprites.splice(i, 1);
        continue;
      }
      const p = 1 - sm.life / sm.maxLife;
      sm.sprite.position.addScaledVector(sm.vel, dt);
      sm.vel.multiplyScalar(Math.max(0, 1 - dt * 1.8));
      const scale = THREE.MathUtils.lerp(sm.startScale, sm.endScale, p);
      sm.sprite.scale.setScalar(scale);
      sm.sprite.material.rotation += sm.rotSpeed * dt;
      sm.sprite.material.opacity = Math.sin(p * Math.PI) * sm.maxOpacity;
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      if (r.life <= 0) {
        this.scene.remove(r.mesh);
        r.mesh.geometry.dispose();
        (r.mesh.material as THREE.Material).dispose();
        this.rings.splice(i, 1);
        continue;
      }
      const p = 1 - r.life / r.maxLife;
      const scale = 0.25 + p * r.maxScale;
      r.mesh.scale.setScalar(scale);
      if (Math.abs(r.mesh.rotation.x) < 0.1) {
        r.mesh.lookAt(cameraPos);
      }
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - p) * 0.85;
    }

    for (let i = this.slashArcs.length - 1; i >= 0; i--) {
      const a = this.slashArcs[i];
      a.life -= dt;
      if (a.life <= 0) {
        this.scene.remove(a.mesh);
        a.mesh.geometry.dispose();
        a.mat.dispose();
        this.slashArcs.splice(i, 1);
        continue;
      }
      const p = 1 - a.life / a.maxLife;
      a.mesh.rotateZ(a.spinSpeed * dt);
      a.mesh.scale.setScalar(0.9 + p * 0.45);
      a.mat.uniforms.uOpacity.value = (1 - p) * 0.95;
    }
  }
}
