import * as THREE from 'three';
import { PbrAssetBundle } from '../engine/PbrTextureLoader';
import { EnemyArchetype } from '../types';

export interface HumanoidRig {
  root: THREE.Group;
  pelvis: THREE.Group;
  lowerBody: THREE.Group;
  upperBody: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  leftLeg: THREE.Group;
  leftKnee: THREE.Group;
  rightLeg: THREE.Group;
  rightKnee: THREE.Group;
  leftArm: THREE.Group;
  leftElbow: THREE.Group;
  rightArm: THREE.Group;
  rightElbow: THREE.Group;
  coatTail: THREE.Group;
  muzzlePoint: THREE.Object3D;
  muzzleFlash: THREE.Mesh;
  muzzleFlashMat: THREE.MeshBasicMaterial;
  scopeGlint: THREE.Mesh;
  scopeGlintMat: THREE.MeshBasicMaterial;
  sniperLaser: THREE.Mesh | null;
  sniperLaserMat: THREE.MeshBasicMaterial | null;
  hitMeshes: THREE.Object3D[];
  muzzleFlashTimer: number;
}

export interface HumanoidPoseInput {
  dt: number;
  animTime: number;
  stridePhase: number;
  speed: number;
  crouchBlend: number; // 0 = standing, 1 = crouched behind cover
  peekLean: number; // -1..+1 lateral lean out from cover
  lowerYawOffset: number;
  aimPitch: number;
  recoilTimer: number;
  meleeSwingTimer: number;
  hitFlinchTimer: number;
  lastHitZone: 'head' | 'body';
  telegraphing: boolean;
  dying: boolean;
  deathTimer: number;
  deathDir: number;
}

function tagHitMesh(
  mesh: THREE.Object3D,
  enemyId: number,
  hitbox: 'head' | 'body',
  hitMeshes: THREE.Object3D[],
): void {
  mesh.userData.enemyId = enemyId;
  mesh.userData.hitbox = hitbox;
  hitMeshes.push(mesh);
}

/**
 * Builds a grounded, realistically proportioned (1.82m) Silver Palace × Victorian London
 * Syndicate operative using real leather/wool/gunmetal/walnut PBR maps, tailored greatcoats,
 * porcelain-silver masquerade half-masks, authentic hats, and articulated upper/lower skeletal rigs.
 */
export function buildVictorianEnemyRig(
  enemyId: number,
  archetype: EnemyArchetype,
  pbr: PbrAssetBundle,
): HumanoidRig {
  const root = new THREE.Group();
  const hitMeshes: THREE.Object3D[] = [];

  const isCommander = archetype === 'commander';
  const isEnforcer = archetype === 'enforcer';
  const isRifleman = archetype === 'rifleman';
  const isDuelist = archetype === 'duelist';

  // High-contrast Silver Palace Victorian Syndicate uniforms (instantly readable at 40m against limestone!)
  const coatColor = isCommander
    ? 0x9c1a2c
    : isEnforcer
      ? 0x6b1e28
      : isDuelist
        ? 0x8e1e2b
        : isRifleman
          ? 0x26444a
          : 0x2a3f5c;

  const trimColor = isCommander ? 0xe8c474 : isEnforcer ? 0xd4dae4 : 0xdcb868;

  const coatMat = new THREE.MeshStandardMaterial({
    color: coatColor,
    map: pbr.leather.map,
    normalMap: pbr.leather.normalMap,
    normalScale: new THREE.Vector2(0.65, 0.65),
    roughnessMap: pbr.leather.roughnessMap,
    roughness: 0.68,
    metalness: 0.1,
    emissive: new THREE.Color(coatColor),
    emissiveIntensity: 0.16,
    envMapIntensity: 0.75,
  });

  const leatherMat = new THREE.MeshStandardMaterial({
    color: 0x282b34,
    map: pbr.leather.map,
    normalMap: pbr.leather.normalMap,
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughness: 0.52,
    metalness: 0.14,
    envMapIntensity: 0.72,
  });

  const trousersMat = new THREE.MeshStandardMaterial({
    color: 0x222630,
    roughness: 0.8,
    metalness: 0.05,
  });

  const brassMat = new THREE.MeshStandardMaterial({
    color: trimColor,
    roughness: 0.25,
    metalness: 0.9,
    envMapIntensity: 1.25,
  });

  const armorMat = new THREE.MeshStandardMaterial({
    color: isCommander ? 0xe2e8f2 : 0xc4ccd8,
    map: pbr.gunmetal.map,
    normalMap: pbr.gunmetal.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: pbr.gunmetal.roughnessMap,
    roughness: 0.28,
    metalness: 0.88,
    envMapIntensity: 1.25,
  });

  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xe6d0c0,
    roughness: 0.58,
    metalness: 0.02,
  });

  const maskMat = new THREE.MeshStandardMaterial({
    color: 0xf7f4ec,
    emissive: 0xdcd6c8,
    emissiveIntensity: 0.22,
    roughness: 0.18,
    metalness: 0.25,
    envMapIntensity: 1.2,
  });

  const gunSteelMat = new THREE.MeshStandardMaterial({
    color: 0x2c323b,
    map: pbr.gunmetal.map,
    normalMap: pbr.gunmetal.normalMap,
    roughness: 0.34,
    metalness: 0.9,
  });

  const gunWoodMat = new THREE.MeshStandardMaterial({
    color: 0x6d472e,
    map: pbr.walnut.map,
    normalMap: pbr.walnut.normalMap,
    roughness: 0.7,
    metalness: 0.05,
  });

  const pelvis = new THREE.Group();
  pelvis.position.y = 0.96;
  root.add(pelvis);

  const lowerBody = new THREE.Group();
  const upperBody = new THREE.Group();
  pelvis.add(lowerBody, upperBody);

  // === LOWER BODY: Tailored Victorian Trousers + Knee-High Riding Boots ===
  const hipBlock = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.21), trousersMat);
  hipBlock.castShadow = true;
  lowerBody.add(hipBlock);

  const makeLeg = (side: -1 | 1): { hip: THREE.Group; knee: THREE.Group } => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.11, -0.05, 0);
    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.072, 0.44, 10), trousersMat);
    thigh.position.y = -0.22;
    thigh.castShadow = true;
    hip.add(thigh);
    tagHitMesh(thigh, enemyId, 'body', hitMeshes);

    const knee = new THREE.Group();
    knee.position.y = -0.44;
    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.058, 0.42, 10), leatherMat);
    shin.position.y = -0.21;
    shin.castShadow = true;
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.1, 0.25), leatherMat);
    boot.position.set(0, -0.42, 0.05);
    boot.castShadow = true;
    knee.add(shin, boot);
    hip.add(knee);
    return { hip, knee };
  };

  const leftLegBuilt = makeLeg(-1);
  const rightLegBuilt = makeLeg(1);
  lowerBody.add(leftLegBuilt.hip, rightLegBuilt.hip);

  // Flowing Split Tailcoat Hem Panels hanging from waist
  const coatTail = new THREE.Group();
  coatTail.position.set(0, -0.04, 0);
  const backPanel = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.54, 0.05), coatMat);
  backPanel.position.set(0, -0.26, -0.12);
  backPanel.rotation.x = -0.12;
  backPanel.castShadow = true;
  coatTail.add(backPanel);
  for (const s of [-1, 1]) {
    const sideFlap = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.5, 0.24), coatMat);
    sideFlap.position.set(s * 0.19, -0.24, -0.01);
    sideFlap.rotation.z = s * 0.08;
    sideFlap.castShadow = true;
    coatTail.add(sideFlap);
  }
  lowerBody.add(coatTail);

  // === UPPER BODY: Tailored Victorian Greatcoat, Shoulder Mantlet / Cuirass, Cravat & High Collar ===
  const torso = new THREE.Group();
  upperBody.add(torso);

  const chestW = isEnforcer ? 0.44 : isCommander ? 0.36 : 0.39;
  const chestD = isEnforcer ? 0.27 : 0.23;
  const chest = new THREE.Mesh(new THREE.BoxGeometry(chestW, 0.52, chestD), coatMat);
  chest.position.y = 0.29;
  chest.castShadow = true;
  chest.receiveShadow = true;
  torso.add(chest);
  tagHitMesh(chest, enemyId, 'body', hitMeshes);

  // Generous invisible chest hit-volume for fair reliable FPS registration
  const torsoHit = new THREE.Mesh(
    new THREE.BoxGeometry(chestW + 0.12, 0.62, chestD + 0.12),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  torsoHit.position.y = 0.28;
  torso.add(torsoHit);
  tagHitMesh(torsoHit, enemyId, 'body', hitMeshes);

  // Leather belt + brass buckle + diagonal leather bandolier
  const belt = new THREE.Mesh(new THREE.BoxGeometry(chestW + 0.03, 0.075, chestD + 0.03), leatherMat);
  belt.position.y = 0.06;
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.085, 0.03), brassMat);
  buckle.position.set(0, 0.06, chestD * 0.5 + 0.02);
  torso.add(belt, buckle);

  // Silver-white Victorian linen cravat / jabot at collar
  const cravat = new THREE.Mesh(
    new THREE.BoxGeometry(0.1, 0.22, 0.04),
    new THREE.MeshStandardMaterial({ color: 0xe6e0d4, roughness: 0.78 }),
  );
  cravat.position.set(0, 0.44, chestD * 0.5 + 0.01);
  torso.add(cravat);

  // High upturned Victorian coat collar
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.13, 0.12, 12, 1, true, -Math.PI * 0.78, Math.PI * 1.56), coatMat);
  collar.position.set(0, 0.58, -0.01);
  collar.rotation.y = Math.PI;
  torso.add(collar);

  // Class-specific silhouette elements (immediately readable at 35m in foggy gaslamp streets!)
  if (isEnforcer) {
    // Burnished steel & brass Victorian breastplate cuirass + heavy pauldrons
    const cuirass = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.42, 0.29), armorMat);
    cuirass.position.y = 0.32;
    cuirass.castShadow = true;
    torso.add(cuirass);
    for (const s of [-1, 1]) {
      const pauldron = new THREE.Mesh(new THREE.SphereGeometry(0.135, 10, 8), armorMat);
      pauldron.scale.set(1.15, 0.78, 1.15);
      pauldron.position.set(s * 0.27, 0.52, 0);
      torso.add(pauldron);
    }
  } else if (isCommander || isRifleman) {
    // Tailored Victorian Inverness shoulder capelet + brass shoulder epaulettes
    const capelet = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.34, 0.28, 14), coatMat);
    capelet.position.y = 0.46;
    capelet.castShadow = true;
    torso.add(capelet);
    for (const s of [-1, 1]) {
      const ep = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.04, 0.08), brassMat);
      ep.position.set(s * 0.22, 0.58, 0);
      torso.add(ep);
    }
  }

  // === HEAD: Contoured Venetian Porcelain Masquerade Eye-Mask + Sculpted Hair & Victorian Hat ===
  const head = new THREE.Group();
  head.position.set(0, 0.64, 0);
  torso.add(head);

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.112, 14, 12), skinMat);
  cranium.scale.set(0.88, 1.08, 0.96);
  cranium.position.y = 0.1;
  cranium.castShadow = true;
  head.add(cranium);
  tagHitMesh(cranium, enemyId, 'head', hitMeshes);

  // Dark sculpted Victorian hair cap framing back & temples
  const hairBack = new THREE.Mesh(
    new THREE.SphereGeometry(0.116, 12, 10),
    new THREE.MeshStandardMaterial({ color: isCommander ? 0xd8dee8 : 0x1e2028, roughness: 0.48 }),
  );
  hairBack.scale.set(0.92, 1.05, 0.94);
  hairBack.position.set(0, 0.105, -0.018);
  head.add(hairBack);

  // Generous fair headshot hit-sphere
  const headHit = new THREE.Mesh(
    new THREE.SphereGeometry(0.175, 10, 8),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  headHit.position.y = 0.11;
  head.add(headHit);
  tagHitMesh(headHit, enemyId, 'head', hitMeshes);

  // Sleek contoured Venetian Masquerade Eye-Mask (thin sculpted bridge across upper face, NOT a tall cylinder!)
  const mask = new THREE.Mesh(
    new THREE.CylinderGeometry(0.106, 0.098, 0.044, 14, 1, false, -Math.PI * 0.36, Math.PI * 0.72),
    maskMat,
  );
  mask.position.set(0, 0.122, 0.01);
  head.add(mask);

  const maskTrim = new THREE.Mesh(
    new THREE.TorusGeometry(0.102, 0.005, 6, 14, Math.PI * 0.72),
    brassMat,
  );
  maskTrim.rotation.x = Math.PI / 2;
  maskTrim.rotation.z = -Math.PI * 0.36 + Math.PI / 2;
  maskTrim.position.set(0, 0.144, 0.01);
  head.add(maskTrim);

  // Dark eye recesses
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(
      new THREE.BoxGeometry(0.026, 0.011, 0.012),
      new THREE.MeshBasicMaterial({ color: isCommander ? 0xffa654 : 0x161b24 }),
    );
    eye.position.set(s * 0.034, 0.122, 0.11);
    head.add(eye);
  }

  // Iconic Victorian Headgear by class:
  if (isRifleman) {
    // Tall Victorian Stovepipe Top Hat + brass optical monocle lens!
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.195, 0.022, 16), leatherMat);
    brim.position.y = 0.185;
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.115, 0.21, 16), leatherMat);
    crown.position.y = 0.295;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.035, 16), brassMat);
    band.position.y = 0.21;
    head.add(brim, crown, band);
  } else if (isCommander) {
    // Aristocratic Victorian Plumed Bicorne / Fascinator Crown + flowing silver hair locks
    const hair = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.14, 0.28, 12),
      new THREE.MeshStandardMaterial({ color: 0xd4dae4, roughness: 0.38, metalness: 0.15 }),
    );
    hair.position.set(0, 0.05, -0.055);
    const crownRim = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.018, 8, 18), brassMat);
    crownRim.rotation.x = Math.PI / 2 - 0.18;
    crownRim.position.set(0, 0.2, 0);
    const plume = new THREE.Mesh(
      new THREE.ConeGeometry(0.05, 0.26, 8),
      new THREE.MeshStandardMaterial({ color: 0x7a1a28, roughness: 0.72 }),
    );
    plume.rotation.set(-0.45, 0, -0.25);
    plume.position.set(0.09, 0.29, -0.04);
    head.add(hair, crownRim, plume);
  } else if (isEnforcer) {
    // Burnished Steel Victorian Bobby / Dragoon Helmet with brass crest
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.135, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), armorMat);
    dome.position.y = 0.16;
    const crest = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.075, 0.22), brassMat);
    crest.position.set(0, 0.28, 0);
    head.add(dome, crest);
  } else {
    // Classic Victorian Bowler / Tricorne Detective Hat
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.175, 0.18, 0.02, 16), leatherMat);
    brim.position.y = 0.185;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.125, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), leatherMat);
    dome.position.y = 0.19;
    head.add(brim, dome);
  }

  // === ARMS & REALISTIC VICTORIAN WEAPONS ===
  const makeArm = (side: -1 | 1): { shoulder: THREE.Group; elbow: THREE.Group } => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * (chestW * 0.5 + 0.055), 0.49, 0);
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.05, 0.31, 10), coatMat);
    upper.position.y = -0.155;
    upper.castShadow = true;
    shoulder.add(upper);

    const elbow = new THREE.Group();
    elbow.position.y = -0.31;
    const fore = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.04, 0.28, 10), coatMat);
    fore.position.y = -0.14;
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.075, 0.075), leatherMat);
    hand.position.y = -0.29;
    elbow.add(fore, hand);
    shoulder.add(elbow);
    return { shoulder, elbow };
  };

  const leftArmBuilt = makeArm(-1);
  const rightArmBuilt = makeArm(1);
  torso.add(leftArmBuilt.shoulder, rightArmBuilt.shoulder);

  const muzzlePoint = new THREE.Object3D();
  let sniperLaser: THREE.Mesh | null = null;
  let sniperLaserMat: THREE.MeshBasicMaterial | null = null;

  if (isDuelist) {
    // Victorian Cavalry Sabre in right hand
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.025, 0.88), armorMat);
    blade.position.set(0, -0.3, 0.48);
    const hilt = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.01, 6, 12), brassMat);
    hilt.position.set(0, -0.3, 0.06);
    rightArmBuilt.elbow.add(blade, hilt);
    muzzlePoint.position.set(0, -0.3, 0.82);
    rightArmBuilt.elbow.add(muzzlePoint);
  } else if (isRifleman) {
    // Long Victorian Bolt-Action Martini/Enfield Carbine Rifle with Brass Scope
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.075, 0.44), gunWoodMat);
    stock.position.set(0, -0.3, 0.16);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.02, 0.72, 10), gunSteelMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, -0.28, 0.62);
    const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.28, 10), brassMat);
    scope.rotation.x = Math.PI / 2;
    scope.position.set(0, -0.24, 0.34);
    rightArmBuilt.elbow.add(stock, barrel, scope);
    muzzlePoint.position.set(0, -0.28, 0.99);
    rightArmBuilt.elbow.add(muzzlePoint);

    // Subtle thin sniper targeting laser beam visible only during active aim-lock telegraph
    sniperLaserMat = new THREE.MeshBasicMaterial({
      color: 0xff3b3b,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const laserGeo = new THREE.CylinderGeometry(0.004, 0.007, 1, 6);
    laserGeo.rotateX(Math.PI / 2);
    laserGeo.translate(0, 0, 0.5);
    sniperLaser = new THREE.Mesh(laserGeo, sniperLaserMat);
    sniperLaser.visible = false;
    sniperLaser.raycast = () => {};
    root.add(sniperLaser);
  } else {
    // Heavy Victorian Revolver / Twin Revolvers (Commander)
    const addGun = (parent: THREE.Group) => {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.02, 0.34, 8), gunSteelMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, -0.29, 0.24);
      const grip = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.11, 0.055), gunWoodMat);
      grip.position.set(0, -0.34, 0.06);
      parent.add(barrel, grip);
    };
    addGun(rightArmBuilt.elbow);
    if (isCommander) addGun(leftArmBuilt.elbow);
    muzzlePoint.position.set(0, -0.29, 0.42);
    rightArmBuilt.elbow.add(muzzlePoint);
  }

  // Realistic Muzzle Flash Star + Subtle Scope Glint Star
  const muzzleFlashMat = new THREE.MeshBasicMaterial({
    color: 0xffd27a,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const muzzleFlash = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), muzzleFlashMat);
  muzzleFlash.position.copy(muzzlePoint.position);
  muzzleFlash.visible = false;
  muzzleFlash.raycast = () => {};
  rightArmBuilt.elbow.add(muzzleFlash);

  const scopeGlintMat = new THREE.MeshBasicMaterial({
    color: 0xffe0a0,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const scopeGlint = new THREE.Mesh(new THREE.OctahedronGeometry(0.08, 0), scopeGlintMat);
  scopeGlint.position.copy(muzzlePoint.position);
  scopeGlint.visible = false;
  scopeGlint.raycast = () => {};
  rightArmBuilt.elbow.add(scopeGlint);

  const scale = isEnforcer ? 1.07 : isCommander ? 1.02 : 1.0;
  root.scale.setScalar(scale);

  return {
    root,
    pelvis,
    lowerBody,
    upperBody,
    torso,
    head,
    leftLeg: leftLegBuilt.hip,
    leftKnee: leftLegBuilt.knee,
    rightLeg: rightLegBuilt.hip,
    rightKnee: rightLegBuilt.knee,
    leftArm: leftArmBuilt.shoulder,
    leftElbow: leftArmBuilt.elbow,
    rightArm: rightArmBuilt.shoulder,
    rightElbow: rightArmBuilt.elbow,
    coatTail,
    muzzlePoint,
    muzzleFlash,
    muzzleFlashMat,
    scopeGlint,
    scopeGlintMat,
    sniperLaser,
    sniperLaserMat,
    hitMeshes,
    muzzleFlashTimer: 0,
  };
}

export function triggerEnemyMuzzleFlash(rig: HumanoidRig): void {
  rig.muzzleFlashTimer = 0.065;
  rig.muzzleFlash.visible = true;
  rig.muzzleFlash.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
  rig.muzzleFlash.scale.setScalar(0.9 + Math.random() * 0.45);
  rig.muzzleFlashMat.opacity = 0.95;
}

export function updateEnemySniperLaser(
  rig: HumanoidRig,
  active: boolean,
  targetWorldPos: THREE.Vector3,
  intensity = 0.55,
): void {
  if (!rig.sniperLaser || !rig.sniperLaserMat) return;
  if (!active) {
    rig.sniperLaser.visible = false;
    rig.sniperLaserMat.opacity = 0;
    return;
  }
  const muzzleWorld = new THREE.Vector3();
  rig.muzzlePoint.getWorldPosition(muzzleWorld);
  const localStart = rig.root.worldToLocal(muzzleWorld.clone());
  const localEnd = rig.root.worldToLocal(targetWorldPos.clone());
  const dist = localStart.distanceTo(localEnd);
  if (dist < 0.5) {
    rig.sniperLaser.visible = false;
    return;
  }
  rig.sniperLaser.visible = true;
  rig.sniperLaser.position.copy(localStart);
  rig.sniperLaser.lookAt(targetWorldPos);
  rig.sniperLaser.scale.set(1, 1, dist);
  rig.sniperLaserMat.opacity = Math.min(0.65, intensity);
}

/**
 * Updates realistic tactical FPS upper/lower body skeletal kinematics:
 * - Independent gait leg stride vs aimed upper torso
 * - Low tactical crouch behind cover (hips drop, knees bend cleanly)
 * - Lateral peek-lean around barricades/carriages
 * - Crisp recoil, headshot snap-back flinch, and weighted death collapse!
 */
export function updateEnemyHumanoidPose(
  rig: HumanoidRig,
  archetype: EnemyArchetype,
  p: HumanoidPoseInput,
): void {
  if (rig.muzzleFlashTimer > 0) {
    rig.muzzleFlashTimer = Math.max(0, rig.muzzleFlashTimer - p.dt);
    rig.muzzleFlashMat.opacity = rig.muzzleFlashTimer / 0.065;
    if (rig.muzzleFlashTimer <= 0) rig.muzzleFlash.visible = false;
  }

  // Brief realistic optic glint right before marksman/gunman fires
  if (p.telegraphing && !p.dying && archetype !== 'duelist') {
    rig.scopeGlint.visible = true;
    rig.scopeGlintMat.opacity = 0.45 + Math.sin(p.animTime * 28) * 0.25;
  } else {
    rig.scopeGlint.visible = false;
  }

  if (p.dying) {
    const t = Math.min(1, p.deathTimer / 0.55);
    const ease = 1 - Math.pow(1 - t, 3);
    rig.pelvis.position.y = THREE.MathUtils.lerp(0.96, 0.14, ease);
    rig.pelvis.rotation.x = THREE.MathUtils.lerp(0, -Math.PI * 0.48, ease);
    rig.pelvis.rotation.z = p.deathDir * ease * 0.35;
    rig.leftArm.rotation.x = -0.35 * ease;
    rig.rightArm.rotation.x = -0.45 * ease;
    rig.leftLeg.rotation.x = 0.25 * ease;
    rig.rightLeg.rotation.x = -0.18 * ease;
    if (rig.sniperLaser) rig.sniperLaser.visible = false;
    return;
  }

  const moveFactor = THREE.MathUtils.clamp(p.speed / 4.2, 0, 1);
  const crouch = THREE.MathUtils.clamp(p.crouchBlend, 0, 1);

  // Pelvis drop for tactical crouch + natural stride bounce
  const walkBob = Math.abs(Math.sin(p.stridePhase)) * 0.05 * moveFactor * (1 - crouch);
  rig.pelvis.position.y = 0.96 - crouch * 0.34 + walkBob;
  rig.pelvis.position.x = p.peekLean * 0.28;
  rig.pelvis.rotation.set(crouch * 0.18, 0, -p.peekLean * 0.22);

  // Lower body turns cleanly toward run velocity while upper body locks onto player!
  rig.lowerBody.rotation.y = p.lowerYawOffset;

  const strideSwing = Math.sin(p.stridePhase) * 0.65 * moveFactor;
  const crouchLegBend = crouch * 0.95;
  rig.leftLeg.rotation.x = strideSwing - crouchLegBend;
  rig.leftKnee.rotation.x = Math.max(0, -strideSwing * 0.9) + crouchLegBend * 1.45;
  rig.rightLeg.rotation.x = -strideSwing - crouchLegBend;
  rig.rightKnee.rotation.x = Math.max(0, strideSwing * 0.9) + crouchLegBend * 1.45;

  rig.coatTail.rotation.x = 0.08 + moveFactor * 0.28 + Math.sin(p.animTime * 3.4) * 0.04;

  // Upper body: recoil kick + headshot/body hit flinch
  const flinch = p.hitFlinchTimer > 0 ? Math.sin((p.hitFlinchTimer / 0.2) * Math.PI) : 0;
  const recoil = p.recoilTimer > 0 ? Math.sin((p.recoilTimer / 0.16) * Math.PI) : 0;
  rig.upperBody.rotation.set(
    (p.lastHitZone === 'body' ? -flinch * 0.22 : 0) - recoil * 0.12 + crouch * 0.12,
    0,
    -p.peekLean * 0.14,
  );
  rig.head.rotation.set(
    THREE.MathUtils.clamp(p.aimPitch * 0.5, -0.35, 0.35) - (p.lastHitZone === 'head' ? flinch * 0.52 : 0),
    0,
    0,
  );

  // Armed combat poses
  if (archetype === 'duelist') {
    const swing = p.meleeSwingTimer > 0 ? Math.sin((p.meleeSwingTimer / 0.32) * Math.PI) : 0;
    rig.rightArm.rotation.set(-0.75 - swing * 1.45, -0.2 + swing * 0.85, 0.18);
    rig.rightElbow.rotation.x = -0.35 - swing * 0.4;
    rig.leftArm.rotation.set(-0.45 + strideSwing * 0.4, 0.25, -0.15);
    rig.leftElbow.rotation.x = -0.5;
  } else if (archetype === 'rifleman') {
    // Two-handed shouldered rifle aim pose
    rig.rightArm.rotation.set(-1.42 + p.aimPitch - recoil * 0.28, -0.16, 0.05);
    rig.rightElbow.rotation.x = -0.22;
    rig.leftArm.rotation.set(-1.35 + p.aimPitch - recoil * 0.22, 0.46, -0.08);
    rig.leftElbow.rotation.x = -0.52;
  } else if (archetype === 'commander') {
    // Dual-revolver aristocratic marksman pose
    rig.rightArm.rotation.set(-1.38 + p.aimPitch - recoil * 0.34, -0.06, 0.05);
    rig.rightElbow.rotation.x = -0.14;
    rig.leftArm.rotation.set(-1.34 + p.aimPitch - recoil * 0.28, 0.08, -0.05);
    rig.leftElbow.rotation.x = -0.16;
  } else {
    // Grounded two-handed / tactical one-handed revolver firing stance
    rig.rightArm.rotation.set(-1.44 + p.aimPitch - recoil * 0.36, -0.08, 0.04);
    rig.rightElbow.rotation.x = -0.12;
    rig.leftArm.rotation.set(-1.15 + p.aimPitch * 0.6, 0.38, -0.12);
    rig.leftElbow.rotation.x = -0.45;
  }
}
