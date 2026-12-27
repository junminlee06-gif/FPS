import * as THREE from 'three';
import { ProceduralTextureSet } from '../engine/ProceduralTextures';
import { addAnimeOutline, createAnimePbrMaterial } from '../engine/StylizedMaterials';
import { EnemyArchetype } from '../types';

export interface HumanoidRig {
  root: THREE.Group;
  pelvisGroup: THREE.Group;
  lowerBodyGroup: THREE.Group;
  upperBodyGroup: THREE.Group;
  headGroup: THREE.Group;

  // Lower body articulated joints
  leftHip: THREE.Group;
  leftKnee: THREE.Group;
  rightHip: THREE.Group;
  rightKnee: THREE.Group;
  coatTailBack: THREE.Group | null;
  coatTailLeft: THREE.Group | null;
  coatTailRight: THREE.Group | null;
  bossSkirtGroup: THREE.Group | null;

  // Upper body articulated joints
  rightShoulder: THREE.Group;
  rightElbow: THREE.Group;
  leftShoulder: THREE.Group;
  leftElbow: THREE.Group;
  capePivot: THREE.Group | null;
  hairTailPivot: THREE.Group | null;

  // Weapons, flashes & VFX anchors
  muzzleRight: THREE.Object3D;
  muzzleLeft: THREE.Object3D | null;
  muzzleFlashRight: THREE.Group | null;
  muzzleFlashLeft: THREE.Group | null;
  sniperLaser: THREE.Mesh | null;
  sniperLaserMat: THREE.MeshBasicMaterial | null;
  floatingSwords: THREE.Group[];
  telegraphStar: THREE.Sprite;
  staggerRing: THREE.Mesh;
  contactShadow: THREE.Mesh;
  hitMeshes: THREE.Object3D[];
  fadeMaterials: THREE.Material[];
}

export interface HumanoidAnimInput {
  archetype: EnemyArchetype;
  dt: number;
  animTime: number;
  localMoveX: number; // + right, - left relative to facing yaw
  localMoveZ: number; // + forward, - backward relative to facing yaw
  moveSpeed: number;
  staggered: boolean;
  dead: boolean;
  deathTimer: number;
  deathDir: number; // -1 or +1 sideways tumble variance
  telegraphing: boolean;
  telegraphProgress: number;
  pendingAttack: string;
  lungeActive: boolean;
  recoilTimer: number; // 0..0.32 after firing
  meleeSwingTimer: number; // 0..0.42 after melee strike
  hitFlinchTimer: number; // 0..0.22 on damage
  lastHitZone: 'head' | 'body' | 'core';
  bossPhase: 1 | 2;
  lowerYawOffset: number; // persistent smoothed lower-body yaw offset
  stridePhase: number; // persistent locomotion phase
}

export interface HumanoidAnimOutput {
  lowerYawOffset: number;
  stridePhase: number;
}

let cachedGlintTex: THREE.CanvasTexture | null = null;
function getParryGlintTexture(): THREE.CanvasTexture {
  if (cachedGlintTex) return cachedGlintTex;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;

  ctx.clearRect(0, 0, size, size);
  const core = ctx.createRadialGradient(cx, cx, 1, cx, cx, cx * 0.55);
  core.addColorStop(0, 'rgba(255, 255, 255, 1)');
  core.addColorStop(0.28, 'rgba(255, 242, 195, 0.92)');
  core.addColorStop(1, 'rgba(255, 210, 110, 0)');
  ctx.fillStyle = core;
  ctx.fillRect(0, 0, size, size);

  // Sharp horizontal & vertical anamorphic cinema lens-flare cross!
  ctx.save();
  ctx.translate(cx, cx);
  for (const [rx, ry, rot] of [
    [cx * 0.96, 5.5, 0],
    [cx * 0.72, 4.5, Math.PI / 2],
    [cx * 0.42, 3, Math.PI / 4],
    [cx * 0.42, 3, -Math.PI / 4],
  ]) {
    ctx.save();
    ctx.rotate(rot);
    const g = ctx.createLinearGradient(-rx, 0, rx, 0);
    g.addColorStop(0, 'rgba(255,220,130,0)');
    g.addColorStop(0.42, 'rgba(255,248,220,0.85)');
    g.addColorStop(0.5, 'rgba(255,255,255,1)');
    g.addColorStop(0.58, 'rgba(255,248,220,0.85)');
    g.addColorStop(1, 'rgba(255,220,130,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-rx, 0);
    ctx.lineTo(0, -ry);
    ctx.lineTo(rx, 0);
    ctx.lineTo(0, ry);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedGlintTex = tex;
  return tex;
}

let cachedMuzzleTex: THREE.CanvasTexture | null = null;
function getEnemyMuzzleFlashTexture(): THREE.CanvasTexture {
  if (cachedMuzzleTex) return cachedMuzzleTex;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;

  ctx.clearRect(0, 0, size, size);
  // Radial hot plasma core
  const rad = ctx.createRadialGradient(cx, cx, 2, cx, cx, cx);
  rad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  rad.addColorStop(0.22, 'rgba(255, 232, 165, 0.95)');
  rad.addColorStop(0.55, 'rgba(255, 155, 70, 0.42)');
  rad.addColorStop(1, 'rgba(255, 90, 30, 0)');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, size, size);

  // 6 sharp star rays
  ctx.save();
  ctx.translate(cx, cx);
  for (let i = 0; i < 6; i++) {
    ctx.rotate(Math.PI / 3);
    const g = ctx.createLinearGradient(0, -cx, 0, cx);
    g.addColorStop(0, 'rgba(255,180,90,0)');
    g.addColorStop(0.45, 'rgba(255,245,210,0.85)');
    g.addColorStop(0.5, 'rgba(255,255,255,1)');
    g.addColorStop(0.55, 'rgba(255,245,210,0.85)');
    g.addColorStop(1, 'rgba(255,180,90,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, -cx * 0.96);
    ctx.lineTo(5, 0);
    ctx.lineTo(0, cx * 0.96);
    ctx.lineTo(-5, 0);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedMuzzleTex = tex;
  return tex;
}

function createStarMuzzleFlash(colorHex: number): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({
    map: getEnemyMuzzleFlashTexture(),
    color: colorHex,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const p1 = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42), mat);
  const p2 = new THREE.Mesh(new THREE.PlaneGeometry(0.48, 0.24), mat);
  p2.rotation.y = Math.PI / 2;
  p2.position.z = 0.14;
  const p3 = new THREE.Mesh(new THREE.PlaneGeometry(0.48, 0.24), mat);
  p3.rotation.x = Math.PI / 2;
  p3.rotation.z = Math.PI / 2;
  p3.position.z = 0.14;
  g.add(p1, p2, p3);
  g.userData.flashMat = mat;
  g.visible = false;
  return g;
}

/**
 * Builds a real sculpted Victorian Victorian revolver carbine / pistol / rapier / halberd
 * with beveled geometry, barrels, cylinders, guards, and stocks (zero raw box weapons!).
 */
function buildSculptedCarbine(
  silverMat: THREE.Material,
  goldMat: THREE.Material,
  woodMat: THREE.Material,
  darkMat: THREE.Material,
  isTwinHuntsman: boolean,
): { group: THREE.Group; muzzle: THREE.Object3D; flash: THREE.Group } {
  const g = new THREE.Group();

  // Curved rifle walnut stock
  const stockShape = new THREE.Shape();
  stockShape.moveTo(-0.04, -0.02);
  stockShape.lineTo(0.22, -0.07);
  stockShape.lineTo(0.24, -0.15);
  stockShape.lineTo(0.03, -0.06);
  stockShape.lineTo(-0.04, -0.04);
  stockShape.closePath();
  const stockGeo = new THREE.ExtrudeGeometry(stockShape, {
    depth: 0.034,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 2,
  });
  stockGeo.translate(0, 0, -0.017);
  stockGeo.rotateY(Math.PI / 2); // +X becomes -Z rear, -X becomes +Z forward
  g.add(new THREE.Mesh(stockGeo, woodMat));

  // Beveled receiver + fluted cylinder
  const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.068, 0.14), darkMat);
  receiver.position.set(0, 0.01, 0.05);
  g.add(receiver);

  const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.078, 12), isTwinHuntsman ? goldMat : silverMat);
  cyl.rotation.x = Math.PI / 2;
  cyl.position.set(0, 0.024, 0.085);
  g.add(cyl);

  // Brass trigger guard loop
  const guard = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.0045, 6, 12), goldMat);
  guard.rotation.y = Math.PI / 2;
  guard.position.set(0, -0.032, 0.03);
  g.add(guard);

  // Long octagonal barrel(s) + wooden forend + brass barrel bands
  const barrelLen = isTwinHuntsman ? 0.64 : 0.56;
  const barrelZ = 0.12 + barrelLen * 0.5;
  if (isTwinHuntsman) {
    for (const bx of [-0.018, 0.018]) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.017, barrelLen, 8), silverMat);
      b.rotation.x = Math.PI / 2;
      b.position.set(bx, 0.032, barrelZ);
      g.add(b);
    }
    // Brass optical sniper scope tube
    const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.012, 0.28, 10), goldMat);
    scope.rotation.x = Math.PI / 2;
    scope.position.set(0, 0.072, 0.24);
    g.add(scope);
  } else {
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.02, barrelLen, 8), silverMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.032, barrelZ);
    g.add(barrel);
  }

  const forend = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.028, barrelLen * 0.55), woodMat);
  forend.position.set(0, 0.008, 0.14 + barrelLen * 0.26);
  g.add(forend);

  for (const bz of [0.24, 0.44, 0.1 + barrelLen]) {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.018, 10), goldMat);
    band.rotation.x = Math.PI / 2;
    band.position.set(0, 0.026, bz);
    g.add(band);
  }

  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.032, 0.14 + barrelLen);
  g.add(muzzle);

  const flash = createStarMuzzleFlash(isTwinHuntsman ? 0x6ef8e2 : 0xffaa52);
  flash.position.copy(muzzle.position);
  g.add(flash);

  return { group: g, muzzle, flash };
}

function buildSculptedDuellingPistol(
  silverMat: THREE.Material,
  goldMat: THREE.Material,
  woodMat: THREE.Material,
  flashColor: number,
): { group: THREE.Group; muzzle: THREE.Object3D; flash: THREE.Group } {
  const g = new THREE.Group();

  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.024, 0.13, 8), woodMat);
  grip.position.set(0, -0.055, -0.02);
  grip.rotation.x = -0.32;
  g.add(grip);

  const frame = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.055, 0.11), silverMat);
  frame.position.set(0, 0.01, 0.03);
  g.add(frame);

  const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.068, 12), goldMat);
  cyl.rotation.x = Math.PI / 2;
  cyl.position.set(0, 0.018, 0.06);
  g.add(cyl);

  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.017, 0.28, 8), silverMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.026, 0.22);
  g.add(barrel);

  const guard = new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.004, 6, 12), goldMat);
  guard.rotation.y = Math.PI / 2;
  guard.position.set(0, -0.024, 0.025);
  g.add(guard);

  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.026, 0.37);
  g.add(muzzle);

  const flash = createStarMuzzleFlash(flashColor);
  flash.position.copy(muzzle.position);
  g.add(flash);

  return { group: g, muzzle, flash };
}

function buildSculptedEnemyRapier(bladeMat: THREE.Material, goldMat: THREE.Material, gripMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  // Tapered diamond rapier blade pointing along +Z
  const blade = new THREE.Mesh(new THREE.ConeGeometry(0.026, 1.08, 4), bladeMat);
  blade.rotation.x = Math.PI / 2;
  blade.scale.set(0.45, 1, 1.15);
  blade.position.set(0, 0, 0.62);
  g.add(blade);

  // Curved Art Nouveau swept-hilt basket guard
  const bowCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.055, 0.08),
    new THREE.Vector3(0.052, 0.018, 0.04),
    new THREE.Vector3(0.04, -0.045, -0.04),
    new THREE.Vector3(0, -0.015, -0.09),
  ]);
  g.add(new THREE.Mesh(new THREE.TubeGeometry(bowCurve, 12, 0.006, 6, false), goldMat));
  const bow2 = new THREE.Mesh(new THREE.TubeGeometry(bowCurve, 12, 0.006, 6, false), goldMat);
  bow2.scale.x = -1;
  g.add(bow2);

  const quillon = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.16, 8), goldMat);
  quillon.position.set(0, 0, 0.08);
  g.add(quillon);

  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.015, 0.15, 8), gripMat);
  grip.rotation.x = Math.PI / 2;
  grip.position.set(0, 0, -0.01);
  g.add(grip);

  const pommel = new THREE.Mesh(new THREE.OctahedronGeometry(0.022, 0), goldMat);
  pommel.position.set(0, 0, -0.095);
  g.add(pommel);

  return g;
}

function buildSculptedHalberd(silverMat: THREE.Material, goldMat: THREE.Material, coreMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 2.35, 10), goldMat);
  shaft.position.set(0, 0.45, 0);
  g.add(shaft);

  // Curved crescent Gothic axe head (ExtrudeGeometry!)
  const axeShape = new THREE.Shape();
  axeShape.moveTo(0, 0.24);
  axeShape.quadraticCurveTo(0.28, 0.34, 0.38, 0.26);
  axeShape.quadraticCurveTo(0.28, 0.0, 0.38, -0.26);
  axeShape.quadraticCurveTo(0.24, -0.34, 0, -0.2);
  axeShape.closePath();
  const axeGeo = new THREE.ExtrudeGeometry(axeShape, {
    depth: 0.024,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.006,
    bevelSegments: 2,
  });
  axeGeo.translate(0, 0, -0.012);
  axeGeo.rotateY(Math.PI / 2);
  const axeMesh = new THREE.Mesh(axeGeo, silverMat);
  axeMesh.position.set(0, 1.25, 0.03);
  g.add(axeMesh);

  // Rear armor spike + top spear tip + Silverium crystal core
  const spearTip = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.46, 4), silverMat);
  spearTip.position.set(0, 1.82, 0);
  g.add(spearTip);

  const backSpike = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.24, 4), goldMat);
  backSpike.rotation.x = -Math.PI / 2;
  backSpike.position.set(0, 1.25, -0.14);
  g.add(backSpike);

  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.068, 0), coreMat);
  gem.position.set(0, 1.25, 0.06);
  g.add(gem);

  return g;
}

/**
 * Builds a complete, anatomically proportioned, articulated Silver-Palace Victorian humanoid rig
 * with separate Lower Body (hips, thighs, knees, boots, coat tails) and Upper Body
 * (sculpted corset/coat torso, lapels, cravat, neck, contoured anime head, multi-strand hair,
 * articulated shoulders/elbows/forearms/gloved hands, and sculpted Victorian weapons).
 */
export function buildVictorianHumanoidRig(
  id: number,
  archetype: EnemyArchetype,
  textures: ProceduralTextureSet,
  isMirage: boolean,
): HumanoidRig {
  const root = new THREE.Group();
  const pelvisGroup = new THREE.Group();
  pelvisGroup.position.y = 0.94;
  root.add(pelvisGroup);

  const lowerBodyGroup = new THREE.Group();
  const upperBodyGroup = new THREE.Group();
  upperBodyGroup.position.y = 0.04;
  pelvisGroup.add(lowerBodyGroup, upperBodyGroup);

  const hitMeshes: THREE.Object3D[] = [];
  const floatingSwords: THREE.Group[] = [];
  const fadeMaterials: THREE.Material[] = [];

  const isBoss = archetype === 'boss';
  const isHuntsman = archetype === 'huntsman';
  const isSentinel = archetype === 'sentinel';
  const scale = isBoss ? 1.22 : isSentinel ? 1.2 : isHuntsman ? 1.14 : 1.02;

  const trackMat = <T extends THREE.Material>(m: T): T => {
    fadeMaterials.push(m);
    return m;
  };

  // === MATERIALS ===
  const goldMat = trackMat(
    createAnimePbrMaterial({
      color: isMirage ? 0x9be8ff : 0xdcb464,
      roughness: 0.22,
      metalness: 0.92,
      emissive: isMirage ? 0x3ba8e6 : 0x000000,
      emissiveIntensity: isMirage ? 0.85 : 0,
      rimColor: 0xffe4a8,
      rimIntensity: 0.5,
    }),
  );

  const silverMat = trackMat(
    createAnimePbrMaterial({
      color: 0xd0dced,
      roughness: 0.2,
      metalness: 0.92,
      rimColor: 0x9be3ff,
      rimIntensity: 0.65,
    }),
  );

  const darkMetalMat = trackMat(
    createAnimePbrMaterial({
      color: 0x1a202c,
      roughness: 0.3,
      metalness: 0.85,
      rimColor: 0x8ab4d8,
      rimIntensity: 0.35,
    }),
  );

  const woodMat = trackMat(
    createAnimePbrMaterial({
      color: 0x5c3420,
      roughness: 0.54,
      metalness: 0.08,
      rimColor: 0xd8a878,
      rimIntensity: 0.25,
    }),
  );

  const coatColor = isMirage
    ? 0x1c2c42
    : archetype === 'marksman'
      ? 0x192336
      : archetype === 'duelist'
        ? 0x381320
        : archetype === 'sentinel'
          ? 0x222c3d
          : isHuntsman
            ? 0x152b24
            : 0x230b15;

  const accentColor = isMirage
    ? 0x62caff
    : archetype === 'marksman'
      ? 0xc49a4e
      : archetype === 'duelist'
        ? 0xb82843
        : archetype === 'sentinel'
          ? 0x6bd4ff
          : isHuntsman
            ? 0x3ec4ae
            : 0x9c1b33;

  const trouserColor = isMirage ? 0x142236 : isSentinel ? 0x1b2230 : 0x11151f;
  const bootColor = isMirage ? 0x182b42 : 0x0e0f14;

  const coatMat = trackMat(
    createAnimePbrMaterial({
      color: coatColor,
      roughness: 0.5,
      metalness: 0.18,
      emissive: isMirage ? 0x1c587a : 0x000000,
      emissiveIntensity: isMirage ? 0.6 : 0,
      rimColor: isBoss ? (isMirage ? 0x8be8ff : 0xff92a8) : isHuntsman ? 0x6ef0dc : 0x9cd8ff,
      rimIntensity: 0.72,
    }),
  );

  const clothMat = trackMat(
    createAnimePbrMaterial({
      color: coatColor,
      roughness: 0.54,
      metalness: 0.14,
      emissive: isMirage ? 0x1c587a : 0x000000,
      emissiveIntensity: isMirage ? 0.6 : 0,
      rimColor: isBoss ? (isMirage ? 0x8be8ff : 0xff92a8) : isHuntsman ? 0x6ef0dc : 0x9cd8ff,
      rimIntensity: 0.78,
      clothWave: true,
      side: THREE.DoubleSide,
    }),
  );

  const accentMat = trackMat(
    createAnimePbrMaterial({
      color: accentColor,
      roughness: 0.36,
      metalness: 0.34,
      emissive: isSentinel || isMirage ? 0x3ebfff : isHuntsman ? 0x165e56 : isBoss ? 0x360812 : 0x000000,
      emissiveIntensity: isSentinel || isMirage ? 0.9 : isHuntsman ? 0.55 : isBoss ? 0.38 : 0,
      rimColor: 0xffe1a8,
      rimIntensity: 0.5,
    }),
  );

  const silkMat = trackMat(
    createAnimePbrMaterial({
      color: isMirage ? 0xd2f4ff : 0xefe9dd,
      roughness: 0.62,
      metalness: 0.04,
      rimColor: 0xffffff,
      rimIntensity: 0.35,
    }),
  );

  const trouserMat = trackMat(
    createAnimePbrMaterial({
      color: trouserColor,
      roughness: 0.62,
      metalness: 0.1,
      rimColor: 0x7ca6d4,
      rimIntensity: 0.35,
    }),
  );

  const leatherMat = trackMat(
    createAnimePbrMaterial({
      color: bootColor,
      roughness: 0.32,
      metalness: 0.28,
      rimColor: 0x9bb8d6,
      rimIntensity: 0.45,
    }),
  );

  const skinMat = trackMat(
    createAnimePbrMaterial({
      color: isMirage ? 0xb5ecff : 0xf2dfd2,
      roughness: 0.48,
      metalness: 0.02,
      rimColor: 0xffebd6,
      rimIntensity: 0.32,
    }),
  );

  const hairColor =
    archetype === 'marksman'
      ? 0x262b3a
      : archetype === 'duelist'
        ? 0xe2eaf6
        : isHuntsman
          ? 0x1a2026
          : archetype === 'sentinel'
            ? 0x344054
            : 0xedf2fa;

  const hairMat = trackMat(
    createAnimePbrMaterial({
      color: hairColor,
      roughness: 0.3,
      metalness: 0.16,
      rimColor: 0xd6eeff,
      rimIntensity: 0.9,
      hairHalo: true,
    }),
  );

  const faceMat = trackMat(
    createAnimePbrMaterial({
      color: isMirage ? 0xb5ecff : 0xffffff,
      map: textures.animeFaces[archetype],
      roughness: 0.42,
      metalness: 0.04,
      rimColor: 0xffead4,
      rimIntensity: 0.35,
    }),
  );

  const registerHit = (mesh: THREE.Object3D, hitbox: 'head' | 'body' | 'core') => {
    mesh.userData.enemyId = id;
    mesh.userData.hitbox = hitbox;
    hitMeshes.push(mesh);
  };

  // Grounding contact shadow disc anchored at root Y=0
  const contactShadow = new THREE.Mesh(
    new THREE.CircleGeometry(isBoss ? 1.02 : 0.66, 20),
    new THREE.MeshBasicMaterial({
      color: 0x03050a,
      transparent: true,
      opacity: isMirage ? 0.25 : 0.56,
      depthWrite: false,
    }),
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.032;
  root.add(contactShadow);

  // =========================================================================
  // 1. LOWER BODY (Hips, Articulated Thighs -> Knees -> Calves -> Riding Boots, Coat-Tails)
  // =========================================================================
  const pelvisCore = new THREE.Mesh(
    new THREE.CylinderGeometry(isBoss ? 0.16 : isSentinel ? 0.24 : 0.19, isBoss ? 0.22 : isSentinel ? 0.23 : 0.2, 0.18, 12),
    trouserMat,
  );
  pelvisCore.position.y = -0.02;
  lowerBodyGroup.add(pelvisCore);
  registerHit(pelvisCore, 'body');

  // Sculpted Victorian leather waist belt + ornate gold buckle
  const belt = new THREE.Mesh(
    new THREE.CylinderGeometry(isBoss ? 0.175 : isSentinel ? 0.255 : 0.205, isBoss ? 0.185 : isSentinel ? 0.255 : 0.21, 0.068, 14),
    leatherMat,
  );
  belt.position.y = 0.045;
  lowerBodyGroup.add(belt);

  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.075, 0.04), goldMat);
  buckle.position.set(0, 0.045, isSentinel ? 0.25 : 0.205);
  lowerBodyGroup.add(buckle);

  // Sculpted Lathe profiles for anatomically tapered Thigh & Calf/Victorian Boot!
  const thighProfile = [
    new THREE.Vector2(0.062, -0.44),
    new THREE.Vector2(0.068, -0.34),
    new THREE.Vector2(0.088, -0.14),
    new THREE.Vector2(0.098, 0.0),
    new THREE.Vector2(0.082, 0.05),
  ];
  const thighGeo = new THREE.LatheGeometry(thighProfile, 12);

  const bootCalfProfile = [
    new THREE.Vector2(0.046, -0.45),
    new THREE.Vector2(0.052, -0.36),
    new THREE.Vector2(0.074, -0.15),
    new THREE.Vector2(0.078, -0.06),
    new THREE.Vector2(0.064, 0.02),
  ];
  const bootCalfGeo = new THREE.LatheGeometry(bootCalfProfile, 12);

  const buildLeg = (side: -1 | 1): { hip: THREE.Group; knee: THREE.Group } => {
    const hip = new THREE.Group();
    const hipX = side * (isSentinel ? 0.165 : isBoss ? 0.115 : 0.13);
    hip.position.set(hipX, -0.05, 0);
    lowerBodyGroup.add(hip);

    const thigh = new THREE.Mesh(thighGeo, trouserMat);
    thigh.scale.setScalar(isSentinel ? 1.18 : isBoss ? 0.88 : 1.0);
    thigh.castShadow = !isMirage;
    hip.add(thigh);
    registerHit(thigh, 'body');

    // Knee cap accent on Sentinel
    if (isSentinel) {
      const kneeGuard = new THREE.Mesh(new THREE.OctahedronGeometry(0.085, 1), goldMat);
      kneeGuard.position.set(0, -0.43, 0.065);
      hip.add(kneeGuard);
    }

    const knee = new THREE.Group();
    knee.position.set(0, -0.44, 0);
    hip.add(knee);

    // High Victorian leather riding boot shaft
    const calfBoot = new THREE.Mesh(bootCalfGeo, leatherMat);
    calfBoot.scale.setScalar(isSentinel ? 1.16 : isBoss ? 0.86 : 1.0);
    calfBoot.castShadow = !isMirage;
    knee.add(calfBoot);
    registerHit(calfBoot, 'body');

    // Gold boot cuff buckle trim
    const bootCuff = new THREE.Mesh(new THREE.TorusGeometry(0.076, 0.011, 6, 14), goldMat);
    bootCuff.rotation.x = Math.PI / 2;
    bootCuff.position.y = -0.08;
    knee.add(bootCuff);

    // Contoured Victorian boot vamp, toe box & heeled sole!
    const footVamp = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.062, 0.21), leatherMat);
    footVamp.position.set(0, -0.425, 0.065);
    knee.add(footVamp);

    const toeCap = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 6), leatherMat);
    toeCap.scale.set(0.95, 0.65, 1.3);
    toeCap.position.set(0, -0.432, 0.165);
    knee.add(toeCap);

    const heel = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.045, 0.062), goldMat);
    heel.position.set(0, -0.45, -0.025);
    knee.add(heel);

    return { hip, knee };
  };

  const leftLeg = buildLeg(1);
  const rightLeg = buildLeg(-1);

  // Articulated Victorian Coat-Tails OR Lady Cinder's Bustled Ballroom Gown!
  let coatTailBack: THREE.Group | null = null;
  let coatTailLeft: THREE.Group | null = null;
  let coatTailRight: THREE.Group | null = null;
  let bossSkirtGroup: THREE.Group | null = null;

  if (isBoss) {
    bossSkirtGroup = new THREE.Group();
    bossSkirtGroup.position.y = 0.02;
    lowerBodyGroup.add(bossSkirtGroup);

    // Sculpted hourglass Victorian ballgown bell profile (LatheGeometry!)
    const gownProfile = [
      new THREE.Vector2(0.84, -0.9),
      new THREE.Vector2(0.76, -0.68),
      new THREE.Vector2(0.58, -0.42),
      new THREE.Vector2(0.38, -0.18),
      new THREE.Vector2(0.2, 0.0),
    ];
    const gownMesh = new THREE.Mesh(new THREE.LatheGeometry(gownProfile, 24), clothMat);
    gownMesh.castShadow = !isMirage;
    addAnimeOutline(gownMesh, 1.03);
    bossSkirtGroup.add(gownMesh);
    registerHit(gownMesh, 'body');

    // Crimson velvet bustle overskirt & golden Art Nouveau lace hem ring
    const bustleProfile = [
      new THREE.Vector2(0.64, -0.5),
      new THREE.Vector2(0.52, -0.28),
      new THREE.Vector2(0.24, -0.02),
    ];
    const bustleMesh = new THREE.Mesh(new THREE.LatheGeometry(bustleProfile, 18, Math.PI * 0.22, Math.PI * 1.56), accentMat);
    bustleMesh.rotation.y = Math.PI;
    bossSkirtGroup.add(bustleMesh);

    const hemTrim = new THREE.Mesh(new THREE.TorusGeometry(0.83, 0.036, 8, 32), goldMat);
    hemTrim.rotation.x = Math.PI / 2;
    hemTrim.position.y = -0.89;
    bossSkirtGroup.add(hemTrim);
  } else {
    // Articulated split Victorian frock coat tails that swing independently with stride!
    const tailShape = new THREE.Shape();
    tailShape.moveTo(-0.18, 0);
    tailShape.lineTo(0.18, 0);
    tailShape.lineTo(0.29, -0.74);
    tailShape.lineTo(0, -0.82);
    tailShape.lineTo(-0.29, -0.74);
    tailShape.closePath();

    const backTailGeo = new THREE.ShapeGeometry(tailShape, 4);
    coatTailBack = new THREE.Group();
    coatTailBack.position.set(0, 0.02, -0.17);
    const backTailMesh = new THREE.Mesh(backTailGeo, clothMat);
    backTailMesh.castShadow = true;
    coatTailBack.add(backTailMesh);
    lowerBodyGroup.add(coatTailBack);

    const sideTailShape = new THREE.Shape();
    sideTailShape.moveTo(-0.14, 0);
    sideTailShape.lineTo(0.14, 0);
    sideTailShape.lineTo(0.22, -0.68);
    sideTailShape.lineTo(-0.18, -0.64);
    sideTailShape.closePath();
    const sideTailGeo = new THREE.ShapeGeometry(sideTailShape, 3);

    coatTailLeft = new THREE.Group();
    coatTailLeft.position.set(0.21, 0.02, -0.02);
    const lTailMesh = new THREE.Mesh(sideTailGeo, clothMat);
    lTailMesh.rotation.y = Math.PI / 2;
    coatTailLeft.add(lTailMesh);
    lowerBodyGroup.add(coatTailLeft);

    coatTailRight = new THREE.Group();
    coatTailRight.position.set(-0.21, 0.02, -0.02);
    const rTailMesh = new THREE.Mesh(sideTailGeo, clothMat);
    rTailMesh.rotation.y = -Math.PI / 2;
    coatTailRight.add(rTailMesh);
    lowerBodyGroup.add(coatTailRight);
  }

  // =========================================================================
  // 2. UPPER BODY (Sculpted Tapered Torso, Lapels, Jabot, Pauldrons, Cape, Neck & Head)
  // =========================================================================
  const torsoW = isSentinel ? 1.32 : isHuntsman ? 1.08 : isBoss ? 0.88 : 0.98;
  const torsoProfile = isBoss
    ? [
        new THREE.Vector2(0.14, 0.0), // slender corseted waist
        new THREE.Vector2(0.16, 0.14),
        new THREE.Vector2(0.23, 0.34), // bustier ribcage
        new THREE.Vector2(0.21, 0.52),
        new THREE.Vector2(0.12, 0.6), // collarbone taper
      ]
    : [
        new THREE.Vector2(0.18 * torsoW, 0.0), // tapered tailored waist
        new THREE.Vector2(0.21 * torsoW, 0.16),
        new THREE.Vector2(0.27 * torsoW, 0.42), // heroic broad Victorian chest
        new THREE.Vector2(0.26 * torsoW, 0.56),
        new THREE.Vector2(0.14 * torsoW, 0.63), // shoulders taper into neck
      ];

  const torsoMesh = new THREE.Mesh(new THREE.LatheGeometry(torsoProfile, 16), coatMat);
  torsoMesh.scale.set(1.06, 1.0, 0.78); // anatomically wider laterally than front-to-back!
  torsoMesh.castShadow = !isMirage;
  addAnimeOutline(torsoMesh, 1.035);
  upperBodyGroup.add(torsoMesh);
  registerHit(torsoMesh, 'body');

  // Sculpted Waistcoat / Corset Front Plastron + Double-Breasted Coat Lapels + Brass Buttons
  const vestPanel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.19 * torsoW, 0.14 * torsoW, 0.46, 12, 1, false, -Math.PI * 0.32, Math.PI * 0.64),
    accentMat,
  );
  vestPanel.position.set(0, 0.28, 0.035);
  vestPanel.scale.set(1.04, 1, 0.82);
  upperBodyGroup.add(vestPanel);
  registerHit(vestPanel, isSentinel ? 'core' : 'body');

  // Beveled V-shaped Victorian Coat Lapels & Brass Double-Breasted Buttons (proud on chest surface!)
  const lapelShape = new THREE.Shape();
  lapelShape.moveTo(0, 0);
  lapelShape.lineTo(0.088, 0.24);
  lapelShape.lineTo(0.024, 0.28);
  lapelShape.lineTo(-0.022, 0.04);
  lapelShape.closePath();
  const lapelGeo = new THREE.ExtrudeGeometry(lapelShape, { depth: 0.016, bevelEnabled: false });
  for (const side of [-1, 1]) {
    const lapel = new THREE.Mesh(lapelGeo, goldMat);
    lapel.position.set(side * 0.042, 0.26, 0.218 * torsoW);
    lapel.scale.x = side;
    lapel.rotation.y = side * 0.28;
    upperBodyGroup.add(lapel);

    for (let row = 0; row < 3; row++) {
      const btn = new THREE.Mesh(new THREE.SphereGeometry(0.017, 6, 6), goldMat);
      btn.position.set(side * 0.082, 0.13 + row * 0.092, 0.222 * torsoW);
      upperBodyGroup.add(btn);
    }
  }

  // Pleated White Silk Victorian Cravat / Jabot at Throat
  const cravat = new THREE.Mesh(new THREE.ConeGeometry(0.072, 0.2, 6), silkMat);
  cravat.rotation.x = Math.PI;
  cravat.scale.set(1, 1, 0.45);
  cravat.position.set(0, 0.48, 0.215 * torsoW);
  upperBodyGroup.add(cravat);

  const cravatGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.028, 0), accentMat);
  cravatGem.position.set(0, 0.54, 0.238 * torsoW);
  upperBodyGroup.add(cravatGem);

  // Standing Structured Gold-Trimmed Victorian Collar
  const highCollar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.145, 0.165, 0.12, 14, 1, true, Math.PI * 0.22, Math.PI * 1.56),
    coatMat,
  );
  highCollar.rotation.y = Math.PI;
  highCollar.position.set(0, 0.62, -0.01);
  upperBodyGroup.add(highCollar);

  const collarRim = new THREE.Mesh(new THREE.TorusGeometry(0.146, 0.012, 6, 18, Math.PI * 1.5), goldMat);
  collarRim.rotation.x = Math.PI / 2;
  collarRim.rotation.z = Math.PI * 0.75;
  collarRim.position.set(0, 0.68, -0.01);
  upperBodyGroup.add(collarRim);

  // Tailored Sculpted Curved Shoulder Epaulettes / Pauldrons (hugs shoulder contour cleanly!)
  const shoulderX = isSentinel ? 0.36 : isHuntsman ? 0.3 : isBoss ? 0.23 : 0.27;
  for (const side of [-1, 1]) {
    const pauldron = new THREE.Mesh(
      new THREE.SphereGeometry(isSentinel ? 0.15 : 0.105, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55),
      goldMat,
    );
    pauldron.scale.set(1.18, isSentinel ? 0.65 : 0.42, 0.92);
    pauldron.position.set(side * (shoulderX - 0.042), 0.562, 0);
    pauldron.rotation.z = -side * 0.28;
    upperBodyGroup.add(pauldron);
  }

  // Archetype Special Torso Accents
  if (isSentinel) {
    const coreMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xd8f8ff,
        emissive: 0x5cd2ff,
        emissiveIntensity: 2.8,
        roughness: 0.1,
      }),
    );
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.135, 1), coreMat);
    core.position.set(0, 0.36, 0.25);
    upperBodyGroup.add(core);
    registerHit(core, 'core');

    const cage = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.018, 6, 16), goldMat);
    cage.position.set(0, 0.36, 0.25);
    upperBodyGroup.add(cage);
  }

  if (isHuntsman) {
    // Diagonal Brass Cartridge Bandolier + Rotating Dual Clockwork Gear Halo!
    const bandolier = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.024, 6, 20), goldMat);
    bandolier.position.set(0, 0.32, 0);
    bandolier.rotation.y = Math.PI / 2;
    bandolier.rotation.x = 0.62;
    bandolier.scale.set(0.8, 1.15, 1.0);
    upperBodyGroup.add(bandolier);

    const gearGroup = new THREE.Group();
    const gearRing = new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.04, 8, 20), goldMat);
    const innerRing = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.022, 6, 18), silverMat);
    gearGroup.add(gearRing, innerRing);
    for (let g = 0; g < 10; g++) {
      const a = (g / 10) * Math.PI * 2;
      const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.12, 0.045), goldMat);
      tooth.position.set(Math.cos(a) * 0.59, Math.sin(a) * 0.59, 0);
      tooth.rotation.z = a;
      gearGroup.add(tooth);
    }
    gearGroup.position.set(0, 0.78, -0.34);
    upperBodyGroup.add(gearGroup);
    floatingSwords.push(gearGroup);
  }

  // Articulated Flowing Cape / Mantle pivoted at upper back shoulders!
  let capePivot: THREE.Group | null = null;
  if (archetype === 'duelist' || isHuntsman || isBoss) {
    capePivot = new THREE.Group();
    capePivot.position.set(0, 0.58, -0.18);
    const capeShape = new THREE.Shape();
    const cw = isBoss ? 0.52 : 0.36;
    const cl = isBoss ? 1.32 : 1.02;
    capeShape.moveTo(-cw * 0.62, 0);
    capeShape.lineTo(cw * 0.62, 0);
    capeShape.quadraticCurveTo(cw * 1.1, -cl * 0.65, cw, -cl);
    capeShape.quadraticCurveTo(0, -cl * 0.88, -cw, -cl);
    capeShape.quadraticCurveTo(-cw * 1.1, -cl * 0.65, -cw * 0.62, 0);
    const capeMesh = new THREE.Mesh(new THREE.ShapeGeometry(capeShape, 6), clothMat);
    capeMesh.rotation.x = 0.14;
    capePivot.add(capeMesh);
    upperBodyGroup.add(capePivot);
  }

  // =========================================================================
  // 3. NECK, SCULPTED ANIME HEAD, MULTI-STRAND CURVED HAIR & VICTORIAN HEADGEAR
  // =========================================================================
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.082, 0.14, 10), isSentinel ? darkMetalMat : skinMat);
  neck.position.set(0, 0.66, 0);
  upperBodyGroup.add(neck);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.82, 0.01);
  upperBodyGroup.add(headGroup);

  const headRadius = isSentinel ? 0.195 : 0.18;
  // Tapered anime jawline / oval cranium contour!
  const headMesh = new THREE.Mesh(new THREE.SphereGeometry(headRadius, 20, 16), faceMat);
  headMesh.rotation.y = -Math.PI / 2;
  headMesh.scale.set(0.92, 1.08, 0.96);
  headMesh.castShadow = !isMirage;
  addAnimeOutline(headMesh, 1.04);
  headGroup.add(headMesh);
  registerHit(headMesh, 'head');

  // Forgiving headshot hitbox proxy
  const headHitProxy = new THREE.Mesh(
    new THREE.SphereGeometry(headRadius * 1.38, 10, 8),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  headGroup.add(headHitProxy);
  registerHit(headHitProxy, 'head');

  let hairTailPivot: THREE.Group | null = null;
  if (!isSentinel) {
    // Sculpted anime crown cap tilted gently back so forehead, brows & expressive anime eyes are 100% open!
    const hairCap = new THREE.Mesh(
      new THREE.SphereGeometry(headRadius * 1.05, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.48),
      hairMat,
    );
    hairCap.position.set(0, 0.025, -0.022);
    hairCap.rotation.x = -0.38;
    hairCap.scale.set(0.96, 1.04, 1.04);
    addAnimeOutline(hairCap, 1.03);
    headGroup.add(hairCap);

    // Delicate parted anime bangs framing the brow WITHOUT ever blocking the eyes!
    const bangSpecs: [number, number, number][] = [
      [-0.105, 0.068, 0.021],
      [-0.052, 0.078, 0.019],
      [0.0, 0.088, 0.017],
      [0.052, 0.078, 0.019],
      [0.105, 0.068, 0.021],
    ];
    for (const [bx, tipY, rad] of bangSpecs) {
      const bangCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(bx * 0.55, 0.178, 0.06),
        new THREE.Vector3(bx * 0.92, 0.135, 0.158),
        new THREE.Vector3(bx * 1.12, tipY, 0.168),
      ]);
      const bangMesh = new THREE.Mesh(new THREE.TubeGeometry(bangCurve, 7, rad, 5, false), hairMat);
      headGroup.add(bangMesh);
    }

    // Twin sculpted curved side-framing hair locks sweeping outside the cheeks
    for (const side of [-1, 1]) {
      const sideCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.145, 0.115, 0.03),
        new THREE.Vector3(side * 0.182, -0.03, 0.055),
        new THREE.Vector3(side * 0.155, isBoss ? -0.34 : -0.22, 0.02),
      ]);
      const lock = new THREE.Mesh(new THREE.TubeGeometry(sideCurve, 8, 0.03, 6, false), hairMat);
      headGroup.add(lock);
    }

    // Dynamic articulated flowing back hair / silver ponytail pivot!
    hairTailPivot = new THREE.Group();
    hairTailPivot.position.set(0, 0.04, -0.14);
    headGroup.add(hairTailPivot);

    const strands = isBoss ? 5 : 3;
    for (let s = 0; s < strands; s++) {
      const off = (s - (strands - 1) / 2) * 0.068;
      const len = isBoss ? 0.68 : archetype === 'duelist' ? 0.54 : 0.34;
      const tailCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(off * 0.5, 0.06, 0),
        new THREE.Vector3(off * 1.1, -len * 0.45, -0.09 - Math.abs(off) * 0.2),
        new THREE.Vector3(off * 0.8, -len, -0.15),
      ]);
      const strand = new THREE.Mesh(new THREE.TubeGeometry(tailCurve, 9, isBoss ? 0.052 : 0.042, 6, false), hairMat);
      hairTailPivot.add(strand);
    }
  }

  // Sculpted Victorian Archetype Headgear
  if (archetype === 'marksman' || isHuntsman) {
    // Sculpted curved-brim Victorian top/hunter hat via LatheGeometry!
    const hatProfile = [
      new THREE.Vector2(isHuntsman ? 0.37 : 0.31, 0.0),
      new THREE.Vector2(0.24, 0.035),
      new THREE.Vector2(0.195, 0.05),
      new THREE.Vector2(0.18, 0.25),
      new THREE.Vector2(0.215, 0.31),
      new THREE.Vector2(0.0, 0.32),
    ];
    const hat = new THREE.Mesh(new THREE.LatheGeometry(hatProfile, 18), coatMat);
    hat.position.set(0, 0.145, -0.01);
    hat.rotation.x = -0.08;
    addAnimeOutline(hat, 1.03);
    headGroup.add(hat);

    const hatBand = new THREE.Mesh(new THREE.CylinderGeometry(0.198, 0.205, 0.052, 16), goldMat);
    hatBand.position.set(0, 0.2, -0.01);
    hatBand.rotation.x = -0.08;
    headGroup.add(hatBand);

    if (isHuntsman) {
      // Sweeping curved emerald feather plume + glowing clockwork rangefinder monocle!
      const plumeCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.18, 0.22, 0.02),
        new THREE.Vector3(0.32, 0.42, -0.06),
        new THREE.Vector3(0.24, 0.56, -0.22),
      ]);
      headGroup.add(new THREE.Mesh(new THREE.TubeGeometry(plumeCurve, 10, 0.028, 5, false), accentMat));

      const monocle = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.008, 6, 14), goldMat);
      monocle.position.set(-0.062, 0.02, 0.172);
      headGroup.add(monocle);
    }
  } else if (archetype === 'duelist') {
    const headband = new THREE.Mesh(new THREE.TorusGeometry(0.168, 0.016, 6, 18), accentMat);
    headband.rotation.x = Math.PI / 2 - 0.36;
    headband.position.set(0, 0.125, -0.018);
    headGroup.add(headband);
    for (const side of [-1, 1]) {
      const bowLoop = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.015, 6, 12), accentMat);
      bowLoop.position.set(side * 0.062, 0.155, -0.14);
      bowLoop.rotation.y = side * 0.45;
      headGroup.add(bowLoop);
    }
  } else if (archetype === 'sentinel') {
    const visorCrest = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.022, 8, 24), goldMat);
    visorCrest.position.set(0, 0.16, -0.1);
    headGroup.add(visorCrest);
    const visorSlit = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.032, 0.04),
      new THREE.MeshBasicMaterial({ color: 0x80ecff }),
    );
    visorSlit.position.set(0, 0.02, 0.185);
    headGroup.add(visorSlit);
  } else if (isBoss) {
    const crownRing = new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.018, 8, 22), goldMat);
    crownRing.rotation.x = Math.PI / 2;
    crownRing.position.y = 0.17;
    headGroup.add(crownRing);
    for (let s = 0; s < 5; s++) {
      const a = (s / 4 - 0.5) * Math.PI * 0.85;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.02, s === 2 ? 0.22 : 0.13, 4), goldMat);
      spike.position.set(Math.sin(a) * 0.185, 0.25, Math.cos(a) * 0.185);
      headGroup.add(spike);
    }
  }

  // =========================================================================
  // 4. ARTICULATED ARMS (Shoulder -> Upper Arm -> Elbow -> Forearm -> Cuff -> Gloved Hand)
  // =========================================================================
  const buildArticulatedArm = (side: -1 | 1): { shoulder: THREE.Group; elbow: THREE.Group; handAnchor: THREE.Group } => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * shoulderX, 0.53, 0);
    upperBodyGroup.add(shoulder);

    const upperArm = new THREE.Mesh(
      new THREE.CylinderGeometry(isSentinel ? 0.082 : 0.062, isSentinel ? 0.072 : 0.052, 0.3, 10),
      coatMat,
    );
    upperArm.position.y = -0.15;
    upperArm.castShadow = !isMirage;
    shoulder.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.3, 0);
    shoulder.add(elbow);

    const forearm = new THREE.Mesh(
      new THREE.CylinderGeometry(isSentinel ? 0.068 : 0.05, isSentinel ? 0.056 : 0.044, 0.28, 10),
      coatMat,
    );
    forearm.position.y = -0.14;
    elbow.add(forearm);

    // Ornate Victorian silk lace wrist cuff + gold trim ring
    const cuffTrim = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.009, 6, 14), goldMat);
    cuffTrim.rotation.x = Math.PI / 2;
    cuffTrim.position.y = -0.25;
    elbow.add(cuffTrim);

    const laceCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.058, 0.042, 10), silkMat);
    laceCuff.position.y = -0.275;
    elbow.add(laceCuff);

    const handAnchor = new THREE.Group();
    handAnchor.position.set(0, -0.31, 0);
    elbow.add(handAnchor);

    // Sculpted gloved hand
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 8), leatherMat);
    hand.scale.set(0.85, 1.1, 1.05);
    handAnchor.add(hand);

    return { shoulder, elbow, handAnchor };
  };

  const rightArmRig = buildArticulatedArm(-1); // Character's right hand is -X when facing +Z
  const leftArmRig = buildArticulatedArm(1);

  // =========================================================================
  // 5. SCULPTED ENEMY WEAPONRY + MUZZLE MARKERS & STAR MUZZLE FLASHES
  // =========================================================================
  let muzzleRight = new THREE.Object3D();
  muzzleRight.position.set(0, 0, 0.35);
  rightArmRig.handAnchor.add(muzzleRight);

  let muzzleLeft: THREE.Object3D | null = null;
  let muzzleFlashRight: THREE.Group | null = null;
  let muzzleFlashLeft: THREE.Group | null = null;

  if (archetype === 'marksman') {
    const carbine = buildSculptedCarbine(silverMat, goldMat, woodMat, darkMetalMat, false);
    carbine.group.position.set(0.02, -0.02, 0.08);
    carbine.group.rotation.x = Math.PI / 2;
    rightArmRig.handAnchor.add(carbine.group);
    muzzleRight = carbine.muzzle;
    muzzleFlashRight = carbine.flash;
  } else if (isHuntsman) {
    const twinCarbine = buildSculptedCarbine(silverMat, goldMat, woodMat, darkMetalMat, true);
    twinCarbine.group.position.set(0.02, -0.02, 0.06);
    twinCarbine.group.rotation.x = Math.PI / 2;
    rightArmRig.handAnchor.add(twinCarbine.group);
    muzzleRight = twinCarbine.muzzle;
    muzzleFlashRight = twinCarbine.flash;

    // Off-hand sculpted clockwork hunting sabre!
    const offSabre = buildSculptedEnemyRapier(silverMat, goldMat, leatherMat);
    offSabre.rotation.x = Math.PI / 2;
    leftArmRig.handAnchor.add(offSabre);
  } else if (archetype === 'duelist') {
    const crimsonBladeMat = trackMat(
      createAnimePbrMaterial({
        color: 0xffd2dc,
        emissive: 0xff3b5c,
        emissiveIntensity: 1.5,
        roughness: 0.14,
        metalness: 0.92,
      }),
    );
    const rapier = buildSculptedEnemyRapier(crimsonBladeMat, goldMat, leatherMat);
    rapier.rotation.x = Math.PI / 2;
    rightArmRig.handAnchor.add(rapier);
  } else if (isSentinel) {
    const halberdCoreMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xcff6ff,
        emissive: 0x52ccff,
        emissiveIntensity: 2.2,
        roughness: 0.1,
      }),
    );
    const halberd = buildSculptedHalberd(silverMat, goldMat, halberdCoreMat);
    halberd.position.set(0, -0.25, 0.04);
    halberd.rotation.x = Math.PI / 2 - 0.12;
    rightArmRig.handAnchor.add(halberd);
  } else if (isBoss) {
    const pistolR = buildSculptedDuellingPistol(silverMat, goldMat, woodMat, isMirage ? 0x76e0ff : 0xff6284);
    pistolR.group.rotation.x = Math.PI / 2;
    rightArmRig.handAnchor.add(pistolR.group);
    muzzleRight = pistolR.muzzle;
    muzzleFlashRight = pistolR.flash;

    const pistolL = buildSculptedDuellingPistol(silverMat, goldMat, woodMat, isMirage ? 0x76e0ff : 0xff6284);
    pistolL.group.rotation.x = Math.PI / 2;
    leftArmRig.handAnchor.add(pistolL.group);
    muzzleLeft = pistolL.muzzle;
    muzzleFlashLeft = pistolL.flash;

    // 6 Sculpted Hovering Crystal Rapiers orbiting behind Lady Cinder
    const crystalBladeMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xdcf6ff,
        emissive: 0x76d6ff,
        emissiveIntensity: 2.1,
        roughness: 0.08,
        metalness: 0.85,
        transparent: true,
        opacity: isMirage ? 0.52 : 0.9,
      }),
    );
    const swordCount = isMirage ? 4 : 6;
    for (let i = 0; i < swordCount; i++) {
      const sw = buildSculptedEnemyRapier(crystalBladeMat, goldMat, leatherMat);
      sw.rotation.x = -Math.PI / 2;
      upperBodyGroup.add(sw);
      floatingSwords.push(sw);
    }
  }

  // =========================================================================
  // 6. PARRY TELEGRAPH ANAMORPHIC LENS-FLARE GLINT & STAGGER HALO RING
  // =========================================================================
  const glintMat = new THREE.SpriteMaterial({
    map: getParryGlintTexture(),
    color: 0xffd566,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const telegraphStar = new THREE.Sprite(glintMat);
  telegraphStar.position.set(-0.34, 0.72, 0.36);
  telegraphStar.scale.setScalar(0.95);
  upperBodyGroup.add(telegraphStar);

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
  staggerRing.position.y = 0.2;
  pelvisGroup.add(staggerRing);

  // CoD Sniper Targeting Laser Beam (for Marksman & Clockwork Huntsman precision shots!)
  let sniperLaser: THREE.Mesh | null = null;
  let sniperLaserMat: THREE.MeshBasicMaterial | null = null;
  if (archetype === 'marksman' || isHuntsman) {
    const laserGeo = new THREE.CylinderGeometry(0.0045, 0.0085, 1, 6);
    laserGeo.translate(0, 0.5, 0);
    laserGeo.rotateX(Math.PI / 2);
    sniperLaserMat = new THREE.MeshBasicMaterial({
      color: isHuntsman ? 0x48ffe4 : 0xff3b58,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    sniperLaser = new THREE.Mesh(laserGeo, sniperLaserMat);
    sniperLaser.visible = false;
    sniperLaser.frustumCulled = false;
    root.add(sniperLaser);
  }

  root.scale.setScalar(scale);

  return {
    root,
    pelvisGroup,
    lowerBodyGroup,
    upperBodyGroup,
    headGroup,
    leftHip: leftLeg.hip,
    leftKnee: leftLeg.knee,
    rightHip: rightLeg.hip,
    rightKnee: rightLeg.knee,
    coatTailBack,
    coatTailLeft,
    coatTailRight,
    bossSkirtGroup,
    rightShoulder: rightArmRig.shoulder,
    rightElbow: rightArmRig.elbow,
    leftShoulder: leftArmRig.shoulder,
    leftElbow: leftArmRig.elbow,
    capePivot,
    hairTailPivot,
    muzzleRight,
    muzzleLeft,
    muzzleFlashRight,
    muzzleFlashLeft,
    sniperLaser,
    sniperLaserMat,
    floatingSwords,
    telegraphStar,
    staggerRing,
    contactShadow,
    hitMeshes,
    fadeMaterials,
  };
}

const _laserMuzzleWorld = new THREE.Vector3();
const _laserMuzzleLocal = new THREE.Vector3();

/**
 * Projects a tense Call of Duty sniper targeting laser beam from the enemy's rifle barrel toward the player!
 */
export function updateEnemySniperLaser(
  rig: HumanoidRig,
  active: boolean,
  progress: number,
  targetWorldPos: THREE.Vector3,
  isHuntsman: boolean,
): void {
  if (!rig.sniperLaser || !rig.sniperLaserMat) return;
  if (!active) {
    rig.sniperLaser.visible = false;
    rig.sniperLaserMat.opacity = 0;
    return;
  }

  rig.root.updateMatrixWorld(true);
  rig.muzzleRight.getWorldPosition(_laserMuzzleWorld);
  _laserMuzzleLocal.copy(_laserMuzzleWorld);
  rig.root.worldToLocal(_laserMuzzleLocal);

  rig.sniperLaser.visible = true;
  rig.sniperLaser.position.copy(_laserMuzzleLocal);
  rig.sniperLaser.lookAt(targetWorldPos);

  const dist = _laserMuzzleWorld.distanceTo(targetWorldPos);
  const invScale = 1 / Math.max(0.01, rig.root.scale.x);
  const pulse = progress > 0.76 ? (Math.sin(progress * 90) > 0 ? 1.35 : 0.45) : 0.75 + progress * 0.4;
  const beamWidth = THREE.MathUtils.lerp(1.7, 0.72, progress);

  rig.sniperLaser.scale.set(beamWidth, beamWidth, dist * invScale);
  rig.sniperLaserMat.color.setHex(progress > 0.82 ? 0xffffff : isHuntsman ? 0x48ffe4 : 0xff3b58);
  rig.sniperLaserMat.opacity = THREE.MathUtils.clamp((0.28 + progress * 0.56) * pulse, 0, 0.95);
}

/**
 * Triggers the 3D star muzzle flash mesh on an enemy's barrel when they shoot!
 */
export function triggerEnemyMuzzleFlash(rig: HumanoidRig, useLeft = false): void {
  const flash = useLeft && rig.muzzleFlashLeft ? rig.muzzleFlashLeft : rig.muzzleFlashRight;
  if (!flash) return;
  flash.visible = true;
  flash.rotation.z = Math.random() * Math.PI * 2;
  flash.scale.setScalar(0.95 + Math.random() * 0.45);
  const mat = flash.userData.flashMat as THREE.MeshBasicMaterial | undefined;
  if (mat) mat.opacity = 1;
}

/**
 * Procedural Upper/Lower-Body Separated Animation Engine:
 * - Lower body rotates toward actual movement velocity & runs a full hip/knee/boot bipedal gait cycle
 * - Upper body counter-twists to stay locked onto the player with aiming, telegraph coil, firing recoil,
 *   sweeping melee slash follow-through, hit-zone flinch, stagger kneeling, and dramatic death collapse!
 */
export function updateHumanoidPose(rig: HumanoidRig, input: HumanoidAnimInput): HumanoidAnimOutput {
  const { dt, animTime, archetype } = input;
  const lerpRate = Math.min(1, dt * 13);

  // Fade out enemy muzzle flashes briskly
  for (const fl of [rig.muzzleFlashRight, rig.muzzleFlashLeft]) {
    if (!fl || !fl.visible) continue;
    const mat = fl.userData.flashMat as THREE.MeshBasicMaterial | undefined;
    if (mat) {
      mat.opacity = Math.max(0, mat.opacity - dt * 14);
      fl.scale.multiplyScalar(1 + dt * 3.5);
      if (mat.opacity <= 0.02) fl.visible = false;
    }
  }

  // Orbit Lady Cinder's Crystal Rapiers OR spin Huntsman's Clockwork Gear Halo
  if (archetype === 'huntsman' && rig.floatingSwords.length > 0) {
    rig.floatingSwords[0].rotation.z += dt * (input.telegraphing ? 6.5 : 2.3);
  } else if (rig.floatingSwords.length > 0) {
    const fanSpeed = input.bossPhase === 2 ? 2.8 : 1.2;
    rig.floatingSwords.forEach((sw, idx) => {
      const spread = (idx - (rig.floatingSwords.length - 1) / 2) * 0.44;
      const hover = Math.sin(animTime * 3.2 + idx) * 0.13;
      sw.position.set(
        Math.sin(spread) * 1.38,
        0.72 + Math.cos(spread) * 0.52 + hover,
        -0.48 + Math.sin(animTime * fanSpeed + idx) * 0.12,
      );
      sw.rotation.z = -spread * 0.92;
      sw.rotation.x = input.pendingAttack === 'bossBlades' ? -0.15 : -Math.PI * 0.42;
    });
  }

  // === DRAMATIC DEATH FALL COLLAPSE ===
  if (input.dead) {
    const t = THREE.MathUtils.clamp(input.deathTimer / 0.55, 0, 1);
    const fallEase = 1 - Math.pow(1 - t, 3);
    rig.pelvisGroup.position.y = THREE.MathUtils.lerp(0.94, 0.17, fallEase);
    rig.pelvisGroup.position.z = -fallEase * 0.65;
    rig.pelvisGroup.rotation.x = -fallEase * (Math.PI * 0.48);
    rig.pelvisGroup.rotation.z = fallEase * input.deathDir * 0.32;
    rig.upperBodyGroup.rotation.set(-0.25 * fallEase, input.deathDir * 0.22 * fallEase, 0);
    rig.headGroup.rotation.set(-0.4 * fallEase, input.deathDir * 0.45 * fallEase, 0);
    rig.rightShoulder.rotation.set(-0.8 * fallEase, 0, -0.95 * fallEase);
    rig.leftShoulder.rotation.set(-0.6 * fallEase, 0, 0.95 * fallEase);
    rig.rightElbow.rotation.x = -0.35 * fallEase;
    rig.leftElbow.rotation.x = -0.45 * fallEase;
    rig.leftHip.rotation.x = 0.25 * fallEase;
    rig.rightHip.rotation.x = -0.15 * fallEase;
    rig.leftKnee.rotation.x = 0.4 * fallEase;
    rig.rightKnee.rotation.x = 0.25 * fallEase;
    (rig.telegraphStar.material as THREE.SpriteMaterial).opacity = 0;
    (rig.staggerRing.material as THREE.MeshBasicMaterial).opacity = 0;
    (rig.contactShadow.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.5 * (1 - input.deathTimer / 0.9));
    return { lowerYawOffset: input.lowerYawOffset, stridePhase: input.stridePhase };
  }

  // === STAGGER KNEELING COLLAPSE ===
  const ringMat = rig.staggerRing.material as THREE.MeshBasicMaterial;
  if (input.staggered) {
    rig.pelvisGroup.position.y = THREE.MathUtils.lerp(rig.pelvisGroup.position.y, 0.56, lerpRate);
    rig.pelvisGroup.rotation.set(0, 0, 0);
    rig.lowerBodyGroup.rotation.y = THREE.MathUtils.lerp(rig.lowerBodyGroup.rotation.y, 0, lerpRate);
    // Deep kneeling leg articulation!
    rig.leftHip.rotation.x = THREE.MathUtils.lerp(rig.leftHip.rotation.x, -1.05, lerpRate);
    rig.leftKnee.rotation.x = THREE.MathUtils.lerp(rig.leftKnee.rotation.x, 1.55, lerpRate);
    rig.rightHip.rotation.x = THREE.MathUtils.lerp(rig.rightHip.rotation.x, -0.72, lerpRate);
    rig.rightKnee.rotation.x = THREE.MathUtils.lerp(rig.rightKnee.rotation.x, 1.35, lerpRate);
    // Slumped upper torso & hanging arms
    rig.upperBodyGroup.rotation.x = THREE.MathUtils.lerp(rig.upperBodyGroup.rotation.x, 0.42 + Math.sin(animTime * 5) * 0.04, lerpRate);
    rig.upperBodyGroup.rotation.y = THREE.MathUtils.lerp(rig.upperBodyGroup.rotation.y, 0, lerpRate);
    rig.upperBodyGroup.rotation.z = THREE.MathUtils.lerp(rig.upperBodyGroup.rotation.z, Math.sin(animTime * 4) * 0.06, lerpRate);
    rig.headGroup.rotation.x = THREE.MathUtils.lerp(rig.headGroup.rotation.x, 0.45, lerpRate);
    rig.rightShoulder.rotation.set(0.15, 0, -0.35);
    rig.rightElbow.rotation.x = -0.35;
    rig.leftShoulder.rotation.set(0.2, 0, 0.35);
    rig.leftElbow.rotation.x = -0.35;

    ringMat.opacity = 0.72 + Math.sin(animTime * 11) * 0.24;
    rig.staggerRing.rotation.z += dt * 3.4;
    (rig.telegraphStar.material as THREE.SpriteMaterial).opacity = 0;
    return { lowerYawOffset: 0, stridePhase: input.stridePhase };
  }

  ringMat.opacity = 0;

  // =========================================================================
  // LOWER BODY: INDEPENDENT MOVEMENT HEADING & REAL BIPEDAL GAIT KINEMATICS
  // =========================================================================
  const moveNorm = THREE.MathUtils.clamp(input.moveSpeed / 5.2, 0, 1.25);
  const isMoving = input.moveSpeed > 0.25;

  let targetLowerYaw = 0;
  if (isMoving) {
    // Compute movement heading relative to player-facing forward (+Z)
    let moveHeading = Math.atan2(input.localMoveX, input.localMoveZ);
    // When backpedaling, keep feet facing mostly forward (backwards walk) instead of spinning 180!
    if (moveHeading > Math.PI * 0.55) moveHeading -= Math.PI;
    else if (moveHeading < -Math.PI * 0.55) moveHeading += Math.PI;
    targetLowerYaw = THREE.MathUtils.clamp(moveHeading * 0.78, -0.82, 0.82);
  }
  const lowerYawOffset = THREE.MathUtils.lerp(input.lowerYawOffset, targetLowerYaw, Math.min(1, dt * 9));
  rig.lowerBodyGroup.rotation.y = lowerYawOffset;

  // Advance stride phase cleanly in sync with world travel speed
  const strideSign = input.localMoveZ < -0.25 ? -1 : 1;
  const stridePhase = isMoving ? input.stridePhase + dt * (2.6 + input.moveSpeed * 1.65) * strideSign : input.stridePhase;
  const gaitAmp = input.lungeActive ? 0.95 : moveNorm * (archetype === 'sentinel' ? 0.62 : 0.78);

  const sL = Math.sin(stridePhase);
  const sR = Math.sin(stridePhase + Math.PI);
  const cL = Math.cos(stridePhase);
  const cR = Math.cos(stridePhase + Math.PI);

  if (input.lungeActive) {
    // Explosive forward fencing lunge stance!
    rig.leftHip.rotation.x = THREE.MathUtils.lerp(rig.leftHip.rotation.x, -0.82, lerpRate);
    rig.leftKnee.rotation.x = THREE.MathUtils.lerp(rig.leftKnee.rotation.x, 0.92, lerpRate);
    rig.rightHip.rotation.x = THREE.MathUtils.lerp(rig.rightHip.rotation.x, 0.68, lerpRate);
    rig.rightKnee.rotation.x = THREE.MathUtils.lerp(rig.rightKnee.rotation.x, 0.28, lerpRate);
    rig.pelvisGroup.position.y = THREE.MathUtils.lerp(rig.pelvisGroup.position.y, 0.8, lerpRate);
  } else if (isMoving) {
    // Hip pitch swing + realistic knee bend ONLY backwards (+X) on swing lift + slight stance cushion!
    rig.leftHip.rotation.x = THREE.MathUtils.lerp(rig.leftHip.rotation.x, -sL * gaitAmp, lerpRate);
    rig.rightHip.rotation.x = THREE.MathUtils.lerp(rig.rightHip.rotation.x, -sR * gaitAmp, lerpRate);

    const kneeL = Math.max(0.06, cL * 0.92 * moveNorm + 0.12);
    const kneeR = Math.max(0.06, cR * 0.92 * moveNorm + 0.12);
    rig.leftKnee.rotation.x = THREE.MathUtils.lerp(rig.leftKnee.rotation.x, kneeL, lerpRate);
    rig.rightKnee.rotation.x = THREE.MathUtils.lerp(rig.rightKnee.rotation.x, kneeR, lerpRate);

    // Double-frequency natural pelvis walk bounce & subtle lateral hip roll
    const bounce = Math.abs(Math.sin(stridePhase)) * 0.068 * moveNorm;
    rig.pelvisGroup.position.y = THREE.MathUtils.lerp(rig.pelvisGroup.position.y, 0.92 - bounce * 0.4 + bounce, lerpRate);
    rig.pelvisGroup.rotation.z = THREE.MathUtils.lerp(rig.pelvisGroup.rotation.z, sL * 0.045 * moveNorm, lerpRate);
    rig.pelvisGroup.rotation.x = THREE.MathUtils.lerp(rig.pelvisGroup.rotation.x, 0, lerpRate);
  } else {
    // Grounded Victorian combat idle stance with subtle breathing & weight balance
    const breath = Math.sin(animTime * 2.2) * 0.015;
    rig.pelvisGroup.position.y = THREE.MathUtils.lerp(rig.pelvisGroup.position.y, 0.94 + breath, lerpRate);
    rig.pelvisGroup.rotation.set(0, 0, Math.sin(animTime * 1.1) * 0.018);
    rig.leftHip.rotation.x = THREE.MathUtils.lerp(rig.leftHip.rotation.x, -0.08, lerpRate);
    rig.rightHip.rotation.x = THREE.MathUtils.lerp(rig.rightHip.rotation.x, 0.08, lerpRate);
    rig.leftKnee.rotation.x = THREE.MathUtils.lerp(rig.leftKnee.rotation.x, 0.14, lerpRate);
    rig.rightKnee.rotation.x = THREE.MathUtils.lerp(rig.rightKnee.rotation.x, 0.12, lerpRate);
  }

  // Coat-tails & Lady Cinder's Gown follow stride momentum!
  if (rig.coatTailBack) {
    rig.coatTailBack.rotation.x = THREE.MathUtils.lerp(
      rig.coatTailBack.rotation.x,
      0.1 + moveNorm * 0.32 + Math.sin(animTime * 3.8) * 0.05,
      lerpRate,
    );
  }
  if (rig.coatTailLeft) {
    rig.coatTailLeft.rotation.z = THREE.MathUtils.lerp(
      rig.coatTailLeft.rotation.z,
      0.08 + Math.max(0, sL) * 0.24 * moveNorm,
      lerpRate,
    );
  }
  if (rig.coatTailRight) {
    rig.coatTailRight.rotation.z = THREE.MathUtils.lerp(
      rig.coatTailRight.rotation.z,
      -0.08 - Math.max(0, sR) * 0.24 * moveNorm,
      lerpRate,
    );
  }
  if (rig.bossSkirtGroup) {
    rig.bossSkirtGroup.rotation.x = THREE.MathUtils.lerp(rig.bossSkirtGroup.rotation.x, moveNorm * 0.12, lerpRate);
    rig.bossSkirtGroup.rotation.z = THREE.MathUtils.lerp(rig.bossSkirtGroup.rotation.z, sL * 0.06 * moveNorm, lerpRate);
  }

  // =========================================================================
  // UPPER BODY: COUNTER-TWIST AIM, TELEGRAPH COIL, RECOIL KICK & SLASH WHIP
  // =========================================================================
  const recoilCurve = input.recoilTimer > 0 ? Math.sin((input.recoilTimer / 0.3) * Math.PI) : 0;
  const swingCurve = input.meleeSwingTimer > 0 ? 1 - input.meleeSwingTimer / 0.42 : 0;
  const flinchCurve = input.hitFlinchTimer > 0 ? Math.sin((input.hitFlinchTimer / 0.22) * Math.PI) : 0;

  // Counter-rotate upper spine cleanly against lowerBodyGroup so torso stays aimed at the player!
  let upperYaw = -lowerYawOffset * 0.65;
  let upperPitch = isMoving ? 0.09 * moveNorm : 0.02 + Math.sin(animTime * 2.2) * 0.015;
  let upperRoll = isMoving ? -sL * 0.04 * moveNorm : 0;

  // Target joint angles for Right & Left Shoulder/Elbow
  let rShX = -0.35;
  let rShY = 0;
  let rShZ = -0.1;
  let rElX = -0.45;

  let lShX = 0.15;
  let lShY = 0;
  let lShZ = 0.14;
  let lElX = -0.4;

  if (archetype === 'marksman') {
    // Two-handed Victorian carbine aiming posture (right hand on grip, left hand bracing wooden forend!)
    upperYaw += 0.22;
    rShX = -1.32;
    rShY = 0.12;
    rShZ = -0.06;
    rElX = -0.28;
    lShX = -1.12;
    lShY = -0.48;
    lShZ = 0.18;
    lElX = -0.62;
  } else if (archetype === 'huntsman') {
    // High-ready clockwork hunter stance: right twin-carbine forward, left hunting sabre poised back
    upperYaw += 0.18;
    rShX = -1.38;
    rShY = 0.08;
    rElX = -0.22;
    lShX = 0.28 + sR * 0.25 * moveNorm;
    lShZ = 0.36;
    lElX = -0.65;
  } else if (archetype === 'duelist') {
    // Classic fencing en-garde: body angled, rapier extended forward, off-hand raised behind for balance!
    upperYaw += 0.36;
    rShX = -0.85;
    rShY = 0.18;
    rShZ = -0.14;
    rElX = -0.52;
    lShX = 0.22;
    lShZ = 0.68;
    lElX = -1.05;
  } else if (archetype === 'sentinel') {
    // Heavy Knight Halberd ready stance
    rShX = -0.78;
    rShZ = -0.18;
    rElX = -0.48;
    lShX = -0.55;
    lShY = -0.3;
    lElX = -0.72;
  } else {
    // Lady Cinder: regal dual-pistol duelist posture
    rShX = -1.22;
    rShZ = -0.18;
    rElX = -0.26;
    lShX = -1.18;
    lShZ = 0.18;
    lElX = -0.28;
  }

  // Telegraph wind-up overrides (unmistakable dramatic silhouettes + anamorphic parry glint!)
  const glintMat = rig.telegraphStar.material as THREE.SpriteMaterial;
  if (input.telegraphing) {
    const p = input.telegraphProgress;
    glintMat.opacity = Math.min(1, 0.45 + p * 0.85);
    glintMat.color.setHex(
      input.pendingAttack === 'huntsmanSnipe'
        ? 0x62f2ff
        : input.pendingAttack === 'lunge' || input.pendingAttack === 'bossWaltz'
          ? 0xffd566
          : 0xff5a76,
    );
    rig.telegraphStar.scale.setScalar(0.65 + Math.sin(p * Math.PI) * 0.9);
    glintMat.rotation += dt * 4.5;

    if (input.pendingAttack === 'lunge' || input.pendingAttack === 'bossWaltz') {
      // Coiled predatory wind-up!
      upperYaw -= 0.58 * p;
      upperPitch += 0.24 * p;
      rShX = -1.78;
      rShZ = -0.48;
      rElX = -0.95;
    } else if (input.pendingAttack === 'slam') {
      // Two-handed overhead halberd hoist!
      upperPitch -= 0.18 * p;
      rShX = -2.45;
      lShX = -2.35;
      rElX = -0.35;
      lElX = -0.35;
    } else {
      // Locked precision sniper/volley aim-down-sights!
      upperPitch += 0.08 * p;
      rShX = -1.52;
      rElX = -0.12;
      if (archetype === 'boss') {
        lShX = -1.52;
        lElX = -0.12;
      }
    }
  } else {
    glintMat.opacity = 0;
  }

  // Active Lunge forward thrust pose
  if (input.lungeActive) {
    upperPitch = 0.38;
    upperYaw = 0.45;
    rShX = -1.52;
    rElX = -0.08;
    lShX = 0.55;
    lShZ = 0.65;
  }

  // Firing Recoil Animation (snappy kickback on weapon arm + upper torso!)
  if (recoilCurve > 0.001) {
    upperPitch -= recoilCurve * 0.22;
    rShX -= recoilCurve * 0.46;
    rElX -= recoilCurve * 0.35;
    if (archetype === 'boss') {
      lShX -= recoilCurve * 0.42;
      lElX -= recoilCurve * 0.32;
    }
  }

  // Sweeping Melee Follow-Through Slash Animation
  if (input.meleeSwingTimer > 0) {
    const slashWhip = Math.sin(swingCurve * Math.PI);
    upperYaw += THREE.MathUtils.lerp(-0.65, 0.85, swingCurve);
    upperPitch += 0.22 * slashWhip;
    rShX = THREE.MathUtils.lerp(-1.95, -0.35, swingCurve);
    rShY = THREE.MathUtils.lerp(-0.55, 0.75, swingCurve);
    rElX = -0.18;
  }

  // Hit-Reaction Flinch (headshots snap head violently back; body hits twist chest!)
  let headPitch = input.telegraphing ? 0.08 : 0;
  let headYaw = -upperYaw * 0.45;
  if (flinchCurve > 0.001) {
    if (input.lastHitZone === 'head') {
      headPitch -= flinchCurve * 0.65;
      upperPitch -= flinchCurve * 0.28;
    } else {
      upperPitch -= flinchCurve * 0.2;
      upperYaw += flinchCurve * 0.28;
      headPitch -= flinchCurve * 0.22;
    }
  }

  // Apply smoothed Upper Body & Arm rotations
  rig.upperBodyGroup.rotation.x = THREE.MathUtils.lerp(rig.upperBodyGroup.rotation.x, upperPitch, lerpRate);
  rig.upperBodyGroup.rotation.y = THREE.MathUtils.lerp(rig.upperBodyGroup.rotation.y, upperYaw, lerpRate);
  rig.upperBodyGroup.rotation.z = THREE.MathUtils.lerp(rig.upperBodyGroup.rotation.z, upperRoll, lerpRate);

  rig.headGroup.rotation.x = THREE.MathUtils.lerp(rig.headGroup.rotation.x, headPitch, lerpRate);
  rig.headGroup.rotation.y = THREE.MathUtils.lerp(rig.headGroup.rotation.y, headYaw, lerpRate);

  rig.rightShoulder.rotation.x = THREE.MathUtils.lerp(rig.rightShoulder.rotation.x, rShX, lerpRate);
  rig.rightShoulder.rotation.y = THREE.MathUtils.lerp(rig.rightShoulder.rotation.y, rShY, lerpRate);
  rig.rightShoulder.rotation.z = THREE.MathUtils.lerp(rig.rightShoulder.rotation.z, rShZ, lerpRate);
  rig.rightElbow.rotation.x = THREE.MathUtils.lerp(rig.rightElbow.rotation.x, rElX, lerpRate);

  rig.leftShoulder.rotation.x = THREE.MathUtils.lerp(rig.leftShoulder.rotation.x, lShX, lerpRate);
  rig.leftShoulder.rotation.y = THREE.MathUtils.lerp(rig.leftShoulder.rotation.y, lShY, lerpRate);
  rig.leftShoulder.rotation.z = THREE.MathUtils.lerp(rig.leftShoulder.rotation.z, lShZ, lerpRate);
  rig.leftElbow.rotation.x = THREE.MathUtils.lerp(rig.leftElbow.rotation.x, lElX, lerpRate);

  // Flowing Cape & Long Hair secondary follow-through motion!
  if (rig.capePivot) {
    rig.capePivot.rotation.x = THREE.MathUtils.lerp(
      rig.capePivot.rotation.x,
      0.16 + moveNorm * 0.42 + (input.lungeActive ? 0.45 : 0) + Math.sin(animTime * 4.2) * 0.07,
      lerpRate,
    );
  }
  if (rig.hairTailPivot) {
    rig.hairTailPivot.rotation.x = THREE.MathUtils.lerp(
      rig.hairTailPivot.rotation.x,
      0.08 + moveNorm * 0.34 + Math.sin(animTime * 3.6) * 0.06,
      lerpRate,
    );
    rig.hairTailPivot.rotation.z = THREE.MathUtils.lerp(
      rig.hairTailPivot.rotation.z,
      -input.localMoveX * 0.06 + Math.sin(animTime * 2.8) * 0.05,
      lerpRate,
    );
  }

  return { lowerYawOffset, stridePhase };
}
