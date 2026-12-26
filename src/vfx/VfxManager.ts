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
  private flashLight: THREE.PointLight;
  private flashTimer = 0;

  private readonly sparkGeo = new THREE.BoxGeometry(0.024, 0.024, 0.28);
  private readonly petalGeo = new THREE.OctahedronGeometry(0.082, 0);
  private readonly casingGeo = new THREE.CylinderGeometry(0.016, 0.016, 0.064, 8);
  private readonly smokeTex = createSoftSmokeTexture();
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
   * Soft billowy gunsmoke sprites expanding & drifting upward (no raw sphere blobs!).
   */
  public spawnSmokePuff(pos: THREE.Vector3, count = 4, baseScale = 0.28): void {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.smokeTex,
        color: 0xc2d4e8,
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
