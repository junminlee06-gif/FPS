import * as THREE from 'three';

interface TracerEffect {
  mesh: THREE.Mesh;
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
}

interface ShockwaveRing {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  maxScale: number;
}

interface SlashArcEffect {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  spinSpeed: number;
}

export class VfxManager {
  private tracers: TracerEffect[] = [];
  private sparks: SparkParticle[] = [];
  private rings: ShockwaveRing[] = [];
  private slashArcs: SlashArcEffect[] = [];
  private flashLight: THREE.PointLight;
  private flashTimer = 0;

  private readonly sparkGeo = new THREE.BoxGeometry(0.055, 0.055, 0.2);
  private readonly petalGeo = new THREE.OctahedronGeometry(0.09, 0);
  private readonly casingGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.068, 6);
  private readonly smokeGeo = new THREE.SphereGeometry(0.14, 6, 6);

  constructor(private readonly scene: THREE.Scene) {
    this.flashLight = new THREE.PointLight(0xffcf88, 0, 14, 1.8);
    this.scene.add(this.flashLight);
  }

  public triggerFlash(pos: THREE.Vector3, color: number, intensity = 9, duration = 0.09): void {
    this.flashLight.position.copy(pos);
    this.flashLight.color.setHex(color);
    this.flashLight.intensity = intensity;
    this.flashTimer = duration;
  }

  public spawnBulletTracer(start: THREE.Vector3, end: THREE.Vector3, color: number, thickness = 0.022): void {
    const dir = new THREE.Vector3().subVectors(end, start);
    const len = dir.length();
    if (len < 0.05) return;

    const geo = new THREE.CylinderGeometry(thickness * 0.5, thickness, len, 6);
    geo.rotateX(Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(start).addScaledVector(dir, 0.5);
    mesh.lookAt(end);
    this.scene.add(mesh);
    this.tracers.push({ mesh, life: 0.11, maxLife: 0.11 });
  }

  public spawnSparks(pos: THREE.Vector3, count: number, color: number, speed = 7.5, silverPetals = false): void {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color,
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
        gravity: silverPetals ? 2.4 : 13.5,
        life: silverPetals ? 0.85 : 0.42 + Math.random() * 0.25,
        maxLife: silverPetals ? 0.85 : 0.65,
        bounce: !silverPetals,
      });
    }
  }

  public spawnSmokePuff(pos: THREE.Vector3, count = 4): void {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xcbd8e8,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.smokeGeo, mat);
      mesh.position.copy(pos);
      mesh.scale.setScalar(0.5 + Math.random() * 0.6);
      this.scene.add(mesh);
      this.sparks.push({
        mesh,
        vel: new THREE.Vector3((Math.random() - 0.5) * 0.8, 0.9 + Math.random() * 0.7, (Math.random() - 0.5) * 0.8),
        rotVel: new THREE.Vector3(0, 0, 0),
        gravity: -0.4,
        life: 0.48,
        maxLife: 0.48,
        bounce: false,
      });
    }
  }

  public spawnSpentCasings(origin: THREE.Vector3, rightDir: THREE.Vector3, count = 6): void {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: 0xd9b15f,
        metalness: 0.92,
        roughness: 0.22,
        transparent: true,
        opacity: 1,
      });
      const mesh = new THREE.Mesh(this.casingGeo, mat);
      mesh.position.copy(origin);
      const vel = rightDir
        .clone()
        .multiplyScalar(-1.4 - Math.random() * 1.4)
        .add(new THREE.Vector3((Math.random() - 0.5) * 1.2, 1.5 + Math.random() * 1.5, (Math.random() - 0.5) * 1.2));
      this.scene.add(mesh);
      this.sparks.push({
        mesh,
        vel,
        rotVel: new THREE.Vector3(16 + Math.random() * 10, 12, 18),
        gravity: 14,
        life: 1.5,
        maxLife: 1.5,
        bounce: true,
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
    const geo = new THREE.RingGeometry(0.68, 1.0, 32);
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
    radius = 1.65,
  ): void {
    const geo = new THREE.RingGeometry(radius * 0.72, radius, 28, 1, -Math.PI * 0.42, Math.PI * 0.84);
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.94,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(pos);
    mesh.quaternion.copy(quaternion);
    mesh.rotateX(Math.PI / 2);
    mesh.rotateY(tiltZ);
    this.scene.add(mesh);
    this.slashArcs.push({ mesh, life: 0.22, maxLife: 0.22, spinSpeed: 4.5 });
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
        this.scene.remove(t.mesh);
        t.mesh.geometry.dispose();
        (t.mesh.material as THREE.Material).dispose();
        this.tracers.splice(i, 1);
      } else {
        (t.mesh.material as THREE.MeshBasicMaterial).opacity = t.life / t.maxLife;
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
      s.mesh.rotation.x += s.rotVel.x * dt;
      s.mesh.rotation.y += s.rotVel.y * dt;
      s.mesh.rotation.z += s.rotVel.z * dt;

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
        (a.mesh.material as THREE.Material).dispose();
        this.slashArcs.splice(i, 1);
        continue;
      }
      const p = 1 - a.life / a.maxLife;
      a.mesh.rotateZ(a.spinSpeed * dt);
      a.mesh.scale.setScalar(1 + p * 0.35);
      (a.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - p) * 0.92;
    }
  }
}
