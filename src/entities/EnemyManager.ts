import * as THREE from 'three';
import { ProceduralTextureSet } from '../engine/ProceduralTextures';
import { addAnimeOutline, createAnimePbrMaterial } from '../engine/StylizedMaterials';
import { EnemyArchetype, EnemyHudProjection, ProjectileData } from '../types';
import { VictorianPlaza } from '../world/VictorianPlaza';

export interface EnemyCallbacks {
  onFireProjectile: (proj: ProjectileData) => void;
  onMeleeStrike: (enemy: EnemyEntity, damage: number, range: number, parryable: boolean) => void;
  onShockwaveSlam: (pos: THREE.Vector3, radius: number, damage: number) => void;
  onBossPhaseTwo: (boss: EnemyEntity) => void;
  onEnemyTeleportVfx: (pos: THREE.Vector3) => void;
}

export interface EnemyEntity {
  id: number;
  archetype: EnemyArchetype;
  name: string;
  subtitle: string;
  root: THREE.Group;
  bodyGroup: THREE.Group;
  headGroup: THREE.Group;
  rightArm: THREE.Group;
  leftArm: THREE.Group;
  telegraphStar: THREE.Mesh;
  staggerRing: THREE.Mesh;
  floatingSwords: THREE.Group[];
  hitMeshes: THREE.Object3D[];
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  hp: number;
  maxHp: number;
  stagger: number;
  maxStagger: number;
  staggered: boolean;
  staggerTimer: number;
  alive: boolean;
  isMirage: boolean;
  monocleMarkTimer: number;
  bossPhase: 1 | 2;
  attackCooldown: number;
  telegraphTimer: number;
  telegraphDuration: number;
  pendingAttack:
    | 'none'
    | 'shoot'
    | 'lunge'
    | 'slam'
    | 'huntsmanSnipe'
    | 'huntsmanScatter'
    | 'bossVolley'
    | 'bossBlades'
    | 'bossWaltz';
  lungeDir: THREE.Vector3;
  lungeActiveTimer: number;
  strafeSign: number;
  strafeTimer: number;
  hitFlashTimer: number;
  animTime: number;
  radius: number;
  height: number;
}

export class EnemyManager {
  public readonly enemies: EnemyEntity[] = [];
  private nextId = 1;
  private readonly sharedGlintGeo = new THREE.OctahedronGeometry(0.32, 0);

  constructor(
    private readonly scene: THREE.Scene,
    private readonly textures: ProceduralTextureSet,
    private readonly plaza: VictorianPlaza,
  ) {}

  public clearAll(): void {
    for (const e of this.enemies) {
      this.scene.remove(e.root);
    }
    this.enemies.length = 0;
  }

  public getAliveCount(): number {
    return this.enemies.reduce((acc, e) => acc + (e.alive && !e.isMirage ? 1 : 0), 0);
  }

  public getActiveBoss(): EnemyEntity | null {
    return (
      this.enemies.find((e) => e.alive && !e.isMirage && (e.archetype === 'boss' || e.archetype === 'huntsman')) ??
      null
    );
  }

  public getAllHitMeshes(): THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    for (const e of this.enemies) {
      if (e.alive) out.push(...e.hitMeshes);
    }
    return out;
  }

  public findById(id: number): EnemyEntity | undefined {
    return this.enemies.find((e) => e.id === id);
  }

  public applyMonocleMarkAll(duration = 7.0): void {
    for (const e of this.enemies) {
      if (e.alive) {
        e.monocleMarkTimer = duration;
      }
    }
  }

  public spawnMirageDecoys(boss: EnemyEntity): void {
    for (const side of [-1, 1]) {
      const offsetX = boss.position.x + side * 6.5;
      const offsetZ = boss.position.z + (Math.random() - 0.5) * 4;
      const decoy = this.spawnEnemy('boss', offsetX, offsetZ, true);
      decoy.bossPhase = 2;
      this.plaza.resolveCircleCollision(decoy.position, decoy.radius);
    }
  }

  public spawnEnemy(archetype: EnemyArchetype, x: number, z: number, isMirage = false): EnemyEntity {
    const id = this.nextId++;
    const root = new THREE.Group();
    root.position.set(x, 0, z);

    const bodyGroup = new THREE.Group();
    root.add(bodyGroup);

    const headGroup = new THREE.Group();
    const rightArm = new THREE.Group();
    const leftArm = new THREE.Group();
    const hitMeshes: THREE.Object3D[] = [];
    const floatingSwords: THREE.Group[] = [];

    const isBoss = archetype === 'boss';
    const isHuntsman = archetype === 'huntsman';
    const isSentinel = archetype === 'sentinel';
    const scale = isBoss ? 1.24 : isSentinel ? 1.2 : isHuntsman ? 1.15 : 1.0;

    const goldMat = createAnimePbrMaterial({
      color: isMirage ? 0x9be8ff : 0xd8b162,
      roughness: 0.25,
      metalness: 0.9,
      emissive: isMirage ? 0x3ba8e6 : 0x000000,
      emissiveIntensity: isMirage ? 0.9 : 0,
      rimColor: 0xffe4a8,
      rimIntensity: 0.45,
    });

    const silverMat = createAnimePbrMaterial({
      color: 0xdde8f5,
      roughness: 0.2,
      metalness: 0.92,
      rimColor: 0x9be3ff,
      rimIntensity: 0.65,
    });

    const coatColor = isMirage
      ? 0x1c2c42
      : archetype === 'marksman'
        ? 0x1a2538
        : archetype === 'duelist'
          ? 0x3a1420
          : archetype === 'sentinel'
            ? 0x242e3f
            : isHuntsman
              ? 0x162b25 // Clockwork Huntsman deep Victorian emerald-charcoal leather
              : 0x260d17; // Lady Cinder deep velvet obsidian-crimson

    const accentColor = isMirage
      ? 0x62caff
      : archetype === 'marksman'
        ? 0xc9a259
        : archetype === 'duelist'
          ? 0xb52b44
          : archetype === 'sentinel'
            ? 0x72d5ff
            : isHuntsman
              ? 0x45c4b0
              : 0x9e1f35;

    const coatMat = createAnimePbrMaterial({
      color: coatColor,
      roughness: 0.52,
      metalness: 0.2,
      emissive: isMirage ? 0x1c587a : 0x000000,
      emissiveIntensity: isMirage ? 0.65 : 0,
      rimColor: isBoss ? (isMirage ? 0x8be8ff : 0xff92a8) : isHuntsman ? 0x6ef0dc : 0x9cd8ff,
      rimIntensity: 0.72,
    });

    const clothMat = createAnimePbrMaterial({
      color: coatColor,
      roughness: 0.56,
      metalness: 0.14,
      emissive: isMirage ? 0x1c587a : 0x000000,
      emissiveIntensity: isMirage ? 0.65 : 0,
      rimColor: isBoss ? (isMirage ? 0x8be8ff : 0xff92a8) : isHuntsman ? 0x6ef0dc : 0x9cd8ff,
      rimIntensity: 0.76,
      clothWave: true,
      side: THREE.DoubleSide,
    });

    const accentMat = createAnimePbrMaterial({
      color: accentColor,
      roughness: 0.36,
      metalness: 0.38,
      emissive: isSentinel || isMirage ? 0x3ebfff : isHuntsman ? 0x1b6e66 : isBoss ? 0x3d0914 : 0x000000,
      emissiveIntensity: isSentinel || isMirage ? 0.95 : isHuntsman ? 0.7 : isBoss ? 0.4 : 0,
      rimColor: 0xffe1a8,
      rimIntensity: 0.55,
    });

    const hairColor =
      archetype === 'marksman'
        ? 0x2b3040
        : archetype === 'duelist'
          ? 0xe0e8f5
          : isHuntsman
            ? 0x1f242c
            : archetype === 'sentinel'
              ? 0x384457
              : 0xeaf0f8;

    const hairMat = createAnimePbrMaterial({
      color: hairColor,
      roughness: 0.32,
      metalness: 0.16,
      rimColor: 0xd6eeff,
      rimIntensity: 0.85,
      hairHalo: true,
    });

    const faceTex = this.textures.animeFaces[archetype];
    const faceMat = createAnimePbrMaterial({
      color: isMirage ? 0xb5ecff : 0xffffff,
      map: faceTex,
      roughness: 0.44,
      metalness: 0.04,
      rimColor: 0xffead4,
      rimIntensity: 0.35,
    });

    const registerHitMesh = (mesh: THREE.Object3D, hitbox: 'head' | 'body' | 'core') => {
      mesh.userData.enemyId = id;
      mesh.userData.hitbox = hitbox;
      hitMeshes.push(mesh);
    };

    // Subtle grounding contact shadow disc right under character boots for crisp anchoring on wet stone!
    const contactShadow = new THREE.Mesh(
      new THREE.CircleGeometry(isBoss ? 1.05 : 0.68, 20),
      new THREE.MeshBasicMaterial({
        color: 0x03050a,
        transparent: true,
        opacity: isMirage ? 0.25 : 0.52,
        depthWrite: false,
      }),
    );
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.y = 0.032;
    root.add(contactShadow);

    // === LOWER BODY (Billowing Victorian Cloth Shader!) ===
    if (isBoss) {
      const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.94, 1.18, 20, 6), clothMat);
      skirt.position.y = 0.6;
      skirt.castShadow = !isMirage;
      addAnimeOutline(skirt, 1.035);
      bodyGroup.add(skirt);
      registerHitMesh(skirt, 'body');

      const bustle = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.78, 0.52, 16), accentMat);
      bustle.position.y = 0.88;
      bodyGroup.add(bustle);

      const hemGold = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.045, 8, 32), goldMat);
      hemGold.rotation.x = Math.PI / 2;
      hemGold.position.y = 0.08;
      bodyGroup.add(hemGold);
    } else {
      for (const lx of [-0.15, 0.15]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.068, 0.86, 10), coatMat);
        leg.position.set(lx, 0.43, 0);
        leg.castShadow = true;
        bodyGroup.add(leg);
        registerHitMesh(leg, 'body');
      }

      const coatSkirt = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24, 0.5, 0.86, 14, 6, true, -Math.PI * 0.82, Math.PI * 1.64),
        clothMat,
      );
      coatSkirt.position.y = 0.66;
      coatSkirt.rotation.y = Math.PI;
      coatSkirt.castShadow = true;
      bodyGroup.add(coatSkirt);
    }

    // Flowing Victorian Shoulder Mantle / Wind-Blown Cape on Duelist, Huntsman & Lady Cinder!
    if (archetype === 'duelist' || isHuntsman || isBoss) {
      const cape = new THREE.Mesh(new THREE.PlaneGeometry(isBoss ? 1.15 : 0.76, isBoss ? 1.38 : 1.05, 6, 8), clothMat);
      cape.position.set(0, 0.96, -0.32);
      cape.rotation.x = 0.16;
      bodyGroup.add(cape);
    }

    // === TORSO ===
    const torsoH = isSentinel ? 0.82 : 0.7;
    const torsoW = isSentinel ? 0.36 : isHuntsman ? 0.28 : 0.25;
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(torsoW * 1.15, torsoW * 0.78, torsoH, 12), coatMat);
    torso.position.y = 1.24;
    torso.castShadow = !isMirage;
    addAnimeOutline(torso, 1.04);
    bodyGroup.add(torso);
    registerHitMesh(torso, 'body');

    const vest = new THREE.Mesh(new THREE.BoxGeometry(torsoW * 1.2, torsoH * 0.72, 0.16), accentMat);
    vest.position.set(0, 1.25, 0.17);
    bodyGroup.add(vest);
    registerHitMesh(vest, isSentinel ? 'core' : 'body');

    if (isSentinel) {
      const core = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.16, 1),
        new THREE.MeshStandardMaterial({
          color: 0xd8f8ff,
          emissive: 0x5cd2ff,
          emissiveIntensity: 2.8,
          roughness: 0.1,
        }),
      );
      core.position.set(0, 1.32, 0.27);
      bodyGroup.add(core);
      registerHitMesh(core, 'core');
    }

    if (isHuntsman) {
      // Diagonal Victorian Brass Bandolier & Hovering Clockwork Gear Halo!
      const bandolier = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.78, 0.38), goldMat);
      bandolier.position.set(0, 1.26, 0.04);
      bandolier.rotation.z = 0.56;
      bodyGroup.add(bandolier);

      const gearGroup = new THREE.Group();
      const gearRing = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.045, 8, 16), goldMat);
      gearGroup.add(gearRing);
      for (let g = 0; g < 8; g++) {
        const a = (g / 8) * Math.PI * 2;
        const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.14, 0.06), goldMat);
        tooth.position.set(Math.cos(a) * 0.61, Math.sin(a) * 0.61, 0);
        tooth.rotation.z = a;
        gearGroup.add(tooth);
      }
      gearGroup.position.set(0, 1.78, -0.35);
      bodyGroup.add(gearGroup);
      floatingSwords.push(gearGroup); // Reuse floatingSwords array for spinning animation!
    }

    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.16, 12, 1, true), goldMat);
    collar.position.y = 1.62;
    bodyGroup.add(collar);

    for (const sx of [-1, 1]) {
      const shoulder = new THREE.Mesh(new THREE.SphereGeometry(isSentinel ? 0.2 : 0.135, 10, 10), goldMat);
      shoulder.position.set(sx * (torsoW + 0.1), 1.54, 0);
      bodyGroup.add(shoulder);
    }

    // === HEAD ===
    headGroup.position.set(0, 1.84, 0);
    bodyGroup.add(headGroup);

    const headRadius = isSentinel ? 0.21 : 0.19;
    const headMesh = new THREE.Mesh(new THREE.SphereGeometry(headRadius, 18, 16), faceMat);
    headMesh.rotation.y = -Math.PI / 2;
    headMesh.scale.set(0.95, 1.06, 0.98);
    headMesh.castShadow = !isMirage;
    addAnimeOutline(headMesh, 1.045);
    headGroup.add(headMesh);
    registerHitMesh(headMesh, 'head');

    const headHitProxy = new THREE.Mesh(
      new THREE.SphereGeometry(headRadius * 1.38, 10, 8),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    headGroup.add(headHitProxy);
    registerHitMesh(headHitProxy, 'head');

    if (!isSentinel) {
      const hairCap = new THREE.Mesh(
        new THREE.SphereGeometry(headRadius * 1.07, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.62),
        hairMat,
      );
      hairCap.position.y = 0.03;
      addAnimeOutline(hairCap, 1.03);
      headGroup.add(hairCap);

      for (const side of [-1, 1]) {
        const lock = new THREE.Mesh(new THREE.ConeGeometry(0.065, isBoss ? 0.56 : 0.34, 6), hairMat);
        lock.position.set(side * 0.16, isBoss ? -0.14 : -0.05, 0.06);
        lock.rotation.z = side * 0.18;
        lock.rotation.x = Math.PI;
        headGroup.add(lock);
      }

      const backHair = new THREE.Mesh(new THREE.ConeGeometry(isBoss ? 0.26 : 0.2, isBoss ? 0.78 : 0.44, 8), hairMat);
      backHair.position.set(0, isBoss ? -0.22 : -0.1, -0.14);
      backHair.rotation.x = Math.PI - 0.18;
      addAnimeOutline(backHair, 1.03);
      headGroup.add(backHair);
    }

    // Archetype Headgear
    if (archetype === 'marksman' || isHuntsman) {
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(isHuntsman ? 0.4 : 0.32, isHuntsman ? 0.4 : 0.32, 0.03, 14), coatMat);
      brim.position.y = 0.18;
      headGroup.add(brim);
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.24, 12), coatMat);
      crown.position.y = 0.3;
      addAnimeOutline(crown, 1.04);
      headGroup.add(crown);
      const hatBand = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.045, 12), goldMat);
      hatBand.position.y = 0.21;
      headGroup.add(hatBand);
      if (isHuntsman) {
        // Plume feather + clockwork monocle glow on Huntsman's hat
        const plume = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.36, 5), accentMat);
        plume.position.set(0.22, 0.38, -0.05);
        plume.rotation.z = -0.5;
        headGroup.add(plume);
      }
    } else if (archetype === 'duelist') {
      const ribbon = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.024, 6, 16), accentMat);
      ribbon.rotation.x = Math.PI / 2 - 0.3;
      ribbon.position.y = 0.14;
      headGroup.add(ribbon);
    } else if (archetype === 'sentinel') {
      const halo = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.025, 8, 24), goldMat);
      halo.position.set(0, 0.18, -0.1);
      headGroup.add(halo);
    } else if (isBoss) {
      const crownRing = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.022, 8, 20), goldMat);
      crownRing.rotation.x = Math.PI / 2;
      crownRing.position.y = 0.18;
      headGroup.add(crownRing);
      for (let s = 0; s < 5; s++) {
        const a = (s / 4 - 0.5) * Math.PI * 0.85;
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.024, s === 2 ? 0.22 : 0.14, 4), goldMat);
        spike.position.set(Math.sin(a) * 0.2, 0.27, Math.cos(a) * 0.2);
        headGroup.add(spike);
      }
    }

    // === ARMS & WEAPONS ===
    rightArm.position.set(-torsoW - 0.12, 1.48, 0);
    leftArm.position.set(torsoW + 0.12, 1.48, 0);
    bodyGroup.add(rightArm, leftArm);

    for (const arm of [rightArm, leftArm]) {
      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.056, 0.58, 8), coatMat);
      sleeve.position.y = -0.26;
      arm.add(sleeve);
    }

    if (archetype === 'marksman') {
      const gun = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.09, 0.58), silverMat);
      gun.position.set(0, -0.45, 0.26);
      rightArm.add(gun);
      rightArm.rotation.x = -1.25;
    } else if (isHuntsman) {
      // Twin-Barrel Victorian Hunting Pistol + Off-Hand Clockwork Sabre
      const twinGun = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.1, 0.72), silverMat);
      twinGun.position.set(0, -0.45, 0.34);
      rightArm.add(twinGun);
      rightArm.rotation.x = -1.25;
      const offGun = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 0.5), goldMat);
      offGun.position.set(0, -0.45, 0.22);
      leftArm.add(offGun);
      leftArm.rotation.x = -0.9;
    } else if (archetype === 'duelist') {
      const rapier = new THREE.Mesh(
        new THREE.BoxGeometry(0.025, 0.035, 1.15),
        createAnimePbrMaterial({
          color: 0xffd2dc,
          emissive: 0xff3b5c,
          emissiveIntensity: 1.4,
          roughness: 0.15,
          metalness: 0.9,
        }),
      );
      rapier.position.set(0, -0.46, 0.55);
      rightArm.add(rapier);
      rightArm.rotation.x = -0.6;
    } else if (archetype === 'sentinel') {
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 2.2, 8), goldMat);
      shaft.position.set(0, -0.1, 0.24);
      shaft.rotation.x = 0.25;
      rightArm.add(shaft);
      const axeBlade = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.52, 0.34), silverMat);
      axeBlade.position.set(0, 0.85, 0.52);
      rightArm.add(axeBlade);
    } else if (isBoss) {
      for (const arm of [rightArm, leftArm]) {
        const rev = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.085, 0.44), silverMat);
        rev.position.set(0, -0.45, 0.22);
        arm.add(rev);
      }

      const crystalBladeMat = new THREE.MeshStandardMaterial({
        color: 0xdcf6ff,
        emissive: 0x76d6ff,
        emissiveIntensity: 2.1,
        roughness: 0.08,
        metalness: 0.85,
        transparent: true,
        opacity: isMirage ? 0.55 : 0.9,
      });

      const swordCount = isMirage ? 4 : 6;
      for (let i = 0; i < swordCount; i++) {
        const sw = new THREE.Group();
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.028, 1.25, 0.045), crystalBladeMat);
        const guard = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, 0.05), goldMat);
        guard.position.y = -0.46;
        sw.add(blade, guard);
        bodyGroup.add(sw);
        floatingSwords.push(sw);
      }
    }

    // === PARRY TELEGRAPH GLINT STAR ===
    const glintMat = new THREE.MeshBasicMaterial({
      color: 0xffd15c,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const telegraphStar = new THREE.Mesh(this.sharedGlintGeo, glintMat);
    telegraphStar.position.set(0, 1.72, 0.48);
    bodyGroup.add(telegraphStar);

    // === STAGGER EXECUTION HALO RING ===
    const staggerRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.72, 0.042, 8, 28),
      new THREE.MeshBasicMaterial({
        color: 0x9be8ff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    staggerRing.rotation.x = Math.PI / 2;
    staggerRing.position.y = 1.1;
    bodyGroup.add(staggerRing);

    root.scale.setScalar(scale);
    this.scene.add(root);

    const stats = this.getArchetypeStats(archetype);
    const hp = isMirage ? 40 : stats.hp;
    const entity: EnemyEntity = {
      id,
      archetype,
      name: isMirage ? '유리 환영 분신' : stats.name,
      subtitle: stats.subtitle,
      root,
      bodyGroup,
      headGroup,
      rightArm,
      leftArm,
      telegraphStar,
      staggerRing,
      floatingSwords,
      hitMeshes,
      position: root.position,
      velocity: new THREE.Vector3(),
      hp,
      maxHp: hp,
      stagger: 0,
      maxStagger: stats.stagger,
      staggered: false,
      staggerTimer: 0,
      alive: true,
      isMirage,
      monocleMarkTimer: 0,
      bossPhase: 1,
      attackCooldown: 1.0 + Math.random() * 0.9,
      telegraphTimer: 0,
      telegraphDuration: 0.55,
      pendingAttack: 'none',
      lungeDir: new THREE.Vector3(),
      lungeActiveTimer: 0,
      strafeSign: Math.random() > 0.5 ? 1 : -1,
      strafeTimer: 1.5 + Math.random() * 2,
      hitFlashTimer: 0,
      animTime: Math.random() * 10,
      radius: isBoss ? 0.85 : isSentinel ? 0.72 : isHuntsman ? 0.65 : 0.55,
      height: 2.15 * scale,
    };

    this.enemies.push(entity);
    return entity;
  }

  private getArchetypeStats(a: EnemyArchetype): { name: string; subtitle: string; hp: number; stagger: number } {
    switch (a) {
      case 'marksman':
        return { name: '황금 가면 저격수', subtitle: 'Gilded Marksman', hp: 105, stagger: 70 };
      case 'duelist':
        return { name: '진홍의 마리오네트', subtitle: 'Crimson Blade Duelist', hp: 130, stagger: 65 };
      case 'sentinel':
        return { name: '실버리움 기사 인형', subtitle: 'Aegis Automaton', hp: 255, stagger: 120 };
      case 'huntsman':
        return {
          name: '시계태엽 사냥꾼 크로노스',
          subtitle: '은빛 탄환의 추적자 · Clockwork Huntsman',
          hp: 760,
          stagger: 165,
        };
      case 'boss':
        return {
          name: '레이디 신더',
          subtitle: '유리구두의 공작부인 · The Glass Slipper Duchess',
          hp: 1450,
          stagger: 220,
        };
    }
  }

  public applyDamage(
    enemy: EnemyEntity,
    damage: number,
    staggerDamage: number,
    callbacks: EnemyCallbacks,
  ): { killed: boolean; newlyStaggered: boolean; bossPhaseChanged: boolean } {
    if (!enemy.alive) return { killed: false, newlyStaggered: false, bossPhaseChanged: false };

    enemy.hp = Math.max(0, enemy.hp - damage);
    enemy.hitFlashTimer = 0.12;

    let bossPhaseChanged = false;
    if (enemy.archetype === 'boss' && !enemy.isMirage && enemy.bossPhase === 1 && enemy.hp > 0 && enemy.hp <= enemy.maxHp * 0.5) {
      enemy.bossPhase = 2;
      bossPhaseChanged = true;
      this.spawnMirageDecoys(enemy);
      callbacks.onBossPhaseTwo(enemy);
    }

    let newlyStaggered = false;
    if (!enemy.staggered && !enemy.isMirage && enemy.hp > 0) {
      enemy.stagger = Math.min(enemy.maxStagger, enemy.stagger + staggerDamage);
      if (enemy.stagger >= enemy.maxStagger) {
        enemy.staggered = true;
        enemy.staggerTimer = enemy.archetype === 'boss' || enemy.archetype === 'huntsman' ? 4.8 : 5.5;
        enemy.telegraphTimer = 0;
        enemy.pendingAttack = 'none';
        enemy.lungeActiveTimer = 0;
        newlyStaggered = true;
      }
    }

    if (enemy.hp <= 0) {
      enemy.alive = false;
      this.scene.remove(enemy.root);

      // If real Lady Cinder falls, shatter any remaining Mirage decoys cleanly!
      if (enemy.archetype === 'boss' && !enemy.isMirage) {
        for (const other of this.enemies) {
          if (other.alive && other.isMirage) {
            other.alive = false;
            this.scene.remove(other.root);
          }
        }
      }
      return { killed: true, newlyStaggered: false, bossPhaseChanged };
    }

    return { killed: false, newlyStaggered, bossPhaseChanged };
  }

  public forceParryStagger(enemy: EnemyEntity): void {
    if (!enemy.alive || enemy.isMirage) return;
    enemy.telegraphTimer = 0;
    enemy.pendingAttack = 'none';
    enemy.lungeActiveTimer = 0;
    if (enemy.archetype === 'boss' || enemy.archetype === 'huntsman') {
      enemy.stagger = Math.min(enemy.maxStagger, enemy.stagger + 115);
      if (enemy.stagger >= enemy.maxStagger) {
        enemy.staggered = true;
        enemy.staggerTimer = 5.2;
      }
    } else {
      enemy.stagger = enemy.maxStagger;
      enemy.staggered = true;
      enemy.staggerTimer = 5.5;
    }
  }

  public findBestExecutionTarget(playerPos: THREE.Vector3, lookDir: THREE.Vector3): EnemyEntity | null {
    let best: EnemyEntity | null = null;
    let bestScore = Infinity;

    for (const e of this.enemies) {
      if (!e.alive || !e.staggered || e.isMirage) continue;
      const toEnemy = new THREE.Vector3().subVectors(e.position, playerPos);
      toEnemy.y = 0;
      const dist = toEnemy.length();
      if (dist > 6.8) continue;
      toEnemy.normalize();
      const dot = toEnemy.dot(new THREE.Vector3(lookDir.x, 0, lookDir.z).normalize());
      if (dot < 0.42) continue;
      const score = dist * (1.4 - dot);
      if (score < bestScore) {
        bestScore = score;
        best = e;
      }
    }
    return best;
  }

  public update(dt: number, playerPos: THREE.Vector3, callbacks: EnemyCallbacks): void {
    for (const e of this.enemies) {
      if (!e.alive) continue;
      e.animTime += dt;
      if (e.monocleMarkTimer > 0) e.monocleMarkTimer = Math.max(0, e.monocleMarkTimer - dt);

      if (e.hitFlashTimer > 0) {
        e.hitFlashTimer = Math.max(0, e.hitFlashTimer - dt);
        e.bodyGroup.scale.set(1.06, 0.96, 1.06);
      } else {
        e.bodyGroup.scale.set(1, 1, 1);
      }

      // Orbit Lady Cinder's Crystal Rapiers OR Spin Huntsman's Clockwork Gear Halo!
      if (e.archetype === 'huntsman' && e.floatingSwords.length > 0) {
        e.floatingSwords[0].rotation.z += dt * 2.2;
      } else if (e.floatingSwords.length > 0) {
        const fanSpeed = e.bossPhase === 2 ? 2.6 : 1.1;
        e.floatingSwords.forEach((sw, idx) => {
          const spread = (idx - (e.floatingSwords.length - 1) / 2) * 0.44;
          const hover = Math.sin(e.animTime * 3.1 + idx) * 0.14;
          sw.position.set(
            Math.sin(spread) * 1.45,
            1.65 + Math.cos(spread) * 0.55 + hover,
            -0.55 + Math.sin(e.animTime * fanSpeed + idx) * 0.12,
          );
          sw.rotation.z = -spread * 0.95;
          sw.rotation.x = e.pendingAttack === 'bossBlades' ? 0.65 : 0.12;
        });
      }

      const toPlayer = new THREE.Vector3().subVectors(playerPos, e.position);
      const horizDist = Math.hypot(toPlayer.x, toPlayer.z);
      const targetYaw = Math.atan2(toPlayer.x, toPlayer.z);

      const ringMat = e.staggerRing.material as THREE.MeshBasicMaterial;
      if (e.staggered) {
        e.staggerTimer -= dt;
        e.bodyGroup.position.y = -0.22;
        e.bodyGroup.rotation.x = 0.28;
        ringMat.opacity = 0.72 + Math.sin(e.animTime * 11) * 0.24;
        e.staggerRing.rotation.z += dt * 3.2;
        (e.telegraphStar.material as THREE.MeshBasicMaterial).opacity = 0;

        if (e.staggerTimer <= 0) {
          e.staggered = false;
          e.stagger = 0;
          e.bodyGroup.position.y = 0;
          e.bodyGroup.rotation.x = 0;
        }
        continue;
      } else {
        ringMat.opacity = 0;
        e.bodyGroup.rotation.x = THREE.MathUtils.lerp(e.bodyGroup.rotation.x, 0, Math.min(1, dt * 8));
        e.bodyGroup.position.y = Math.abs(Math.sin(e.animTime * 4.5)) * 0.06;
      }

      let deltaYaw = targetYaw - e.root.rotation.y;
      while (deltaYaw > Math.PI) deltaYaw -= Math.PI * 2;
      while (deltaYaw < -Math.PI) deltaYaw += Math.PI * 2;
      e.root.rotation.y += deltaYaw * Math.min(1, dt * 8.5);

      if (e.lungeActiveTimer > 0) {
        e.lungeActiveTimer -= dt;
        const lungeSpd = e.archetype === 'boss' ? 19.5 : 15.5;
        e.position.addScaledVector(e.lungeDir, lungeSpd * dt);
        this.plaza.resolveCircleCollision(e.position, e.radius);

        if (horizDist < (e.archetype === 'boss' ? 2.65 : 2.2)) {
          e.lungeActiveTimer = 0;
          callbacks.onMeleeStrike(e, e.archetype === 'boss' ? 22 : 16, 3.0, true);
        }
        continue;
      }

      const glintMat = e.telegraphStar.material as THREE.MeshBasicMaterial;
      if (e.telegraphTimer > 0) {
        e.telegraphTimer -= dt;
        const p = 1 - e.telegraphTimer / e.telegraphDuration;
        glintMat.opacity = Math.min(1, 0.35 + p * 0.85);
        glintMat.color.setHex(
          e.pendingAttack === 'huntsmanSnipe'
            ? 0x62f2ff
            : e.pendingAttack === 'lunge' || e.pendingAttack === 'bossWaltz'
              ? 0xffd566
              : 0xff5a76,
        );
        e.telegraphStar.scale.setScalar(0.55 + Math.sin(p * Math.PI) * 1.55);
        e.telegraphStar.rotation.z += dt * 11;
        e.telegraphStar.rotation.y += dt * 7;
        e.rightArm.rotation.x = THREE.MathUtils.lerp(e.rightArm.rotation.x, -1.9, Math.min(1, dt * 10));

        if (e.telegraphTimer <= 0) {
          glintMat.opacity = 0;
          this.executePendingAttack(e, playerPos, callbacks);
        }
        continue;
      } else {
        glintMat.opacity = 0;
        e.rightArm.rotation.x = THREE.MathUtils.lerp(
          e.rightArm.rotation.x,
          e.archetype === 'marksman' || e.archetype === 'huntsman' ? -1.2 : -0.45,
          Math.min(1, dt * 7),
        );
      }

      e.strafeTimer -= dt;
      if (e.strafeTimer <= 0) {
        e.strafeTimer = 1.4 + Math.random() * 1.8;
        e.strafeSign *= -1;
      }

      const forward = new THREE.Vector3(toPlayer.x, 0, toPlayer.z).normalize();
      const right = new THREE.Vector3(-forward.z, 0, forward.x);

      let moveSpeed = 3.8;
      const moveVec = new THREE.Vector3();

      if (e.archetype === 'marksman') {
        moveSpeed = 3.4;
        if (horizDist > 16) moveVec.add(forward);
        else if (horizDist < 9.5) moveVec.addScaledVector(forward, -0.8);
        moveVec.addScaledVector(right, e.strafeSign * 0.85);
      } else if (e.archetype === 'huntsman') {
        moveSpeed = 5.6;
        if (horizDist > 18) moveVec.add(forward);
        else if (horizDist < 10.5) moveVec.addScaledVector(forward, -0.75);
        moveVec.addScaledVector(right, e.strafeSign * 1.0);
      } else if (e.archetype === 'duelist') {
        moveSpeed = 5.4;
        if (horizDist > 5.8) moveVec.add(forward);
        moveVec.addScaledVector(right, e.strafeSign * 0.72);
      } else if (e.archetype === 'sentinel') {
        moveSpeed = 2.65;
        if (horizDist > 3.6) moveVec.add(forward);
        moveVec.addScaledVector(right, e.strafeSign * 0.25);
      } else {
        moveSpeed = e.bossPhase === 2 ? 6.2 : 4.7;
        if (horizDist > 13.5) moveVec.add(forward);
        else if (horizDist < 6.5) moveVec.addScaledVector(forward, -0.55);
        moveVec.addScaledVector(right, e.strafeSign * 0.95);
      }

      if (moveVec.lengthSq() > 0.01) {
        moveVec.normalize();
        e.position.addScaledVector(moveVec, moveSpeed * dt);
      }

      for (const other of this.enemies) {
        if (other === e || !other.alive) continue;
        const dx = e.position.x - other.position.x;
        const dz = e.position.z - other.position.z;
        const dSq = dx * dx + dz * dz;
        const minSep = e.radius + other.radius + 0.85;
        if (dSq < minSep * minSep && dSq > 1e-4) {
          const d = Math.sqrt(dSq);
          e.position.x += (dx / d) * (minSep - d) * dt * 4;
          e.position.z += (dz / d) * (minSep - d) * dt * 4;
        }
      }

      this.plaza.resolveCircleCollision(e.position, e.radius);

      e.attackCooldown -= dt;
      if (e.attackCooldown <= 0) {
        this.beginAttackTelegraph(e, horizDist, callbacks);
      }
    }
  }

  private beginAttackTelegraph(e: EnemyEntity, dist: number, callbacks: EnemyCallbacks): void {
    if (e.archetype === 'marksman') {
      e.pendingAttack = 'shoot';
      e.telegraphDuration = 0.56;
      e.telegraphTimer = e.telegraphDuration;
      e.attackCooldown = 2.15 + Math.random() * 0.7;
    } else if (e.archetype === 'duelist') {
      if (dist < 10.5) {
        e.pendingAttack = 'lunge';
        e.telegraphDuration = 0.48;
        e.telegraphTimer = e.telegraphDuration;
        e.attackCooldown = 1.9 + Math.random() * 0.6;
      } else {
        e.attackCooldown = 0.4;
      }
    } else if (e.archetype === 'sentinel') {
      if (dist < 5.6) {
        e.pendingAttack = 'slam';
        e.telegraphDuration = 0.72;
        e.telegraphTimer = e.telegraphDuration;
        e.attackCooldown = 2.6;
      } else {
        e.pendingAttack = 'shoot';
        e.telegraphDuration = 0.65;
        e.telegraphTimer = e.telegraphDuration;
        e.attackCooldown = 2.8;
      }
    } else if (e.archetype === 'huntsman') {
      const roll = Math.random();
      if (roll < 0.34) {
        // Quick clockwork smoke flank-step!
        callbacks.onEnemyTeleportVfx(e.position.clone().add(new THREE.Vector3(0, 1.2, 0)));
        const angle = Math.atan2(e.position.z, e.position.x) + (Math.random() > 0.5 ? 1.15 : -1.15);
        e.position.set(Math.cos(angle) * 14.5, 0, Math.sin(angle) * 14.5);
        this.plaza.resolveCircleCollision(e.position, e.radius);
        callbacks.onEnemyTeleportVfx(e.position.clone().add(new THREE.Vector3(0, 1.2, 0)));
      }
      if (roll < 0.52) {
        e.pendingAttack = 'huntsmanSnipe';
        e.telegraphDuration = 0.7;
      } else {
        e.pendingAttack = 'huntsmanScatter';
        e.telegraphDuration = 0.52;
      }
      e.telegraphTimer = e.telegraphDuration;
      e.attackCooldown = 1.85;
    } else {
      // BOSS: Lady Cinder (or Mirage Decoy)
      const roll = Math.random();
      if (!e.isMirage && e.bossPhase === 2 && roll < 0.24) {
        callbacks.onEnemyTeleportVfx(e.position.clone().add(new THREE.Vector3(0, 1.2, 0)));
        const angle = Math.random() * Math.PI * 2;
        e.position.set(Math.cos(angle) * 14, 0, Math.sin(angle) * 14);
        this.plaza.resolveCircleCollision(e.position, e.radius);
        callbacks.onEnemyTeleportVfx(e.position.clone().add(new THREE.Vector3(0, 1.2, 0)));
      }

      if (e.isMirage) {
        e.pendingAttack = 'shoot';
        e.telegraphDuration = 0.62;
        e.attackCooldown = 2.8;
      } else if (dist < 13 && roll < 0.42) {
        e.pendingAttack = 'bossWaltz';
        e.telegraphDuration = e.bossPhase === 2 ? 0.52 : 0.62;
        e.attackCooldown = e.bossPhase === 2 ? 1.55 : 2.15;
      } else if (roll < 0.74) {
        e.pendingAttack = 'bossVolley';
        e.telegraphDuration = 0.54;
        e.attackCooldown = e.bossPhase === 2 ? 1.55 : 2.15;
      } else {
        e.pendingAttack = 'bossBlades';
        e.telegraphDuration = 0.64;
        e.attackCooldown = e.bossPhase === 2 ? 1.55 : 2.15;
      }
      e.telegraphTimer = e.telegraphDuration;
    }
  }

  private executePendingAttack(e: EnemyEntity, playerPos: THREE.Vector3, callbacks: EnemyCallbacks): void {
    const attack = e.pendingAttack;
    e.pendingAttack = 'none';

    const origin = e.position.clone().add(new THREE.Vector3(0, e.height * 0.72, 0));
    const target = playerPos.clone().add(new THREE.Vector3(0, -0.15, 0));
    const dir = new THREE.Vector3().subVectors(target, origin).normalize();

    if (attack === 'shoot') {
      this.spawnEnemyProjectile(
        origin,
        dir,
        e.archetype === 'sentinel' ? 23 : 27,
        e.isMirage ? 8 : e.archetype === 'sentinel' ? 16 : 12,
        e.isMirage ? 0x8be8ff : e.archetype === 'sentinel' ? 0x76d6ff : 0xff627a,
        e.id,
        callbacks,
      );
    } else if (attack === 'huntsmanSnipe') {
      // High-velocity glowing emerald-cyan clockwork sniper round (massive payoff when deflected with F!)
      this.spawnEnemyProjectile(origin, dir, 35, 22, 0x56f5d8, e.id, callbacks, true);
    } else if (attack === 'huntsmanScatter') {
      // 3-round fanned silver buckshot spread
      for (const offset of [-0.11, 0, 0.11]) {
        const shotDir = dir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), offset);
        this.spawnEnemyProjectile(origin, shotDir, 26, 13, 0xffcc66, e.id, callbacks);
      }
    } else if (attack === 'lunge' || attack === 'bossWaltz') {
      e.lungeDir.set(playerPos.x - e.position.x, 0, playerPos.z - e.position.z).normalize();
      e.lungeActiveTimer = attack === 'bossWaltz' ? 0.44 : 0.36;
    } else if (attack === 'slam') {
      callbacks.onShockwaveSlam(e.position.clone(), 5.8, 20);
    } else if (attack === 'bossVolley') {
      const shots = e.bossPhase === 2 ? 5 : 3;
      const spreadStep = 0.085;
      for (let i = 0; i < shots; i++) {
        const offset = (i - (shots - 1) / 2) * spreadStep;
        const shotDir = dir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), offset);
        this.spawnEnemyProjectile(origin, shotDir, 25, 13, 0xff5a7a, e.id, callbacks);
      }
    } else if (attack === 'bossBlades') {
      const count = e.bossPhase === 2 ? 4 : 3;
      for (let i = 0; i < count; i++) {
        const sideOffset = (i - (count - 1) / 2) * 1.1;
        const right = new THREE.Vector3(-dir.z, 0, dir.x);
        const startPos = origin.clone().addScaledVector(right, sideOffset).add(new THREE.Vector3(0, 0.55, 0));
        const bladeDir = new THREE.Vector3().subVectors(target, startPos).normalize();
        this.spawnEnemyProjectile(startPos, bladeDir, 24, 15, 0x9ceeff, e.id, callbacks, true);
      }
    }
  }

  private spawnEnemyProjectile(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    speed: number,
    damage: number,
    color: number,
    ownerId: number,
    callbacks: EnemyCallbacks,
    isCrystalBlade = false,
  ): void {
    const group = new THREE.Group();
    group.position.copy(origin);

    const core = new THREE.Mesh(
      isCrystalBlade ? new THREE.ConeGeometry(0.08, 0.85, 4) : new THREE.SphereGeometry(0.11, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
    );
    if (isCrystalBlade) core.rotation.x = Math.PI / 2;
    group.add(core);

    const aura = new THREE.Mesh(
      isCrystalBlade ? new THREE.ConeGeometry(0.16, 1.05, 4) : new THREE.SphereGeometry(0.22, 8, 8),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    if (isCrystalBlade) aura.rotation.x = Math.PI / 2;
    group.add(aura);

    group.lookAt(origin.clone().add(dir));
    this.scene.add(group);

    callbacks.onFireProjectile({
      mesh: group,
      position: group.position,
      velocity: dir.clone().multiplyScalar(speed),
      fromPlayer: false,
      deflected: false,
      damage,
      staggerDamage: 45,
      parryable: true,
      life: 4.5,
      ownerId,
      color,
    });
  }

  public projectHudBars(camera: THREE.Camera, width: number, height: number): EnemyHudProjection[] {
    const out: EnemyHudProjection[] = [];
    const worldHead = new THREE.Vector3();

    for (const e of this.enemies) {
      if (!e.alive) continue;
      // Dedicated top boss bar handles real boss/huntsman; still show world badge if Monocle marked!
      if ((e.archetype === 'boss' || e.archetype === 'huntsman') && !e.isMirage && e.monocleMarkTimer <= 0) {
        continue;
      }
      worldHead.copy(e.position);
      worldHead.y += e.height + 0.38;
      const dist = camera.position.distanceTo(worldHead);
      worldHead.project(camera);

      const visible =
        worldHead.z >= -1 &&
        worldHead.z <= 1 &&
        Math.abs(worldHead.x) <= 0.92 &&
        Math.abs(worldHead.y) <= 0.9 &&
        dist < 38;
      out.push({
        id: e.id,
        name: e.name,
        archetype: e.archetype,
        screenX: (worldHead.x * 0.5 + 0.5) * width,
        screenY: (-worldHead.y * 0.5 + 0.5) * height,
        visible,
        hpRatio: e.hp / e.maxHp,
        staggerRatio: e.stagger / e.maxStagger,
        staggered: e.staggered,
        telegraphing: e.telegraphTimer > 0,
        isMirage: e.isMirage,
        marked: e.monocleMarkTimer > 0,
        distance: dist,
      });
    }
    return out;
  }
}
