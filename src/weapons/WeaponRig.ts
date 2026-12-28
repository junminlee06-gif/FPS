import * as THREE from 'three';
import { PbrAssetBundle } from '../engine/PbrTextureLoader';
import { WeaponStance } from '../types';

export interface RevolverFireResult {
  fired: boolean;
  hand: 'right' | 'left';
  overcharged: boolean;
  damageMultiplier: number;
  muzzleWorldPos: THREE.Vector3;
}

export type WeaponReloadStage = 'open' | 'eject' | 'insert' | 'close';

export interface TacticalPoseInput {
  sprinting: boolean;
  crouching: boolean;
  sliding: boolean;
  steadyBreath: boolean;
  leanAmount: number; // -1 (left) .. 0 .. +1 (right)
}

interface ChamberShellVisual {
  casing: THREE.Mesh;
  primer: THREE.Mesh;
  primerMat: THREE.MeshStandardMaterial;
}

interface RevolverAssembly {
  group: THREE.Group;
  spinPivot: THREE.Group;
  cylinderSwingPivot: THREE.Group;
  cylinderDrum: THREE.Group;
  hammerPivot: THREE.Group;
  triggerPivot: THREE.Group;
  thumbPivot: THREE.Group;
  indexFingerPivot: THREE.Group;
  muzzleMarker: THREE.Object3D;
  muzzleFlashGroup: THREE.Group;
  muzzleFlashMat: THREE.MeshBasicMaterial;
  gapFlashMesh: THREE.Mesh;
  gapFlashMat: THREE.MeshBasicMaterial;
  chamberShells: ChamberShellVisual[];
  recoilPos: number;
  recoilPosVel: number;
  recoilPitch: number;
  recoilPitchVel: number;
  recoilRoll: number;
  recoilRollVel: number;
  triggerPull: number;
  thumbCockTimer: number;
  hammerAngle: number;
  cylinderAngle: number;
  targetCylinderAngle: number;
  muzzleFlashTimer: number;
}

/**
 * Builds an anatomically contoured first-person Victorian detective gloved hand +
 * pleated linen cuff + tailored dark-navy wool coat sleeve using real calfskin PBR maps.
 */
function buildTacticalGlovedHand(
  handSide: 1 | -1,
  leatherMat: THREE.MeshStandardMaterial,
  coatMat: THREE.MeshStandardMaterial,
  linenMat: THREE.MeshStandardMaterial,
  brassMat: THREE.MeshStandardMaterial,
): {
  group: THREE.Group;
  thumbPivot: THREE.Group;
  indexFingerPivot: THREE.Group;
} {
  const g = new THREE.Group();

  // Contoured anatomical back of hand + knuckle bridge (smooth rounded organic silhouette)
  const palm = new THREE.Mesh(new THREE.SphereGeometry(0.036, 12, 10), leatherMat);
  palm.scale.set(0.84, 1.12, 1.05);
  palm.position.set(handSide * 0.011, -0.056, 0.068);
  palm.rotation.set(0.32, handSide * 0.06, -handSide * 0.06);
  g.add(palm);

  // Tapered wrist + white linen shirt cuff + brass cufflink + Victorian wool forearm sleeve
  const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.029, 0.033, 0.065, 14), leatherMat);
  wrist.rotation.x = Math.PI / 2 - 0.16;
  wrist.position.set(handSide * 0.02, -0.088, 0.125);
  g.add(wrist);

  const linenCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.036, 0.026, 14), linenMat);
  linenCuff.rotation.x = Math.PI / 2 - 0.14;
  linenCuff.position.set(handSide * 0.025, -0.098, 0.165);
  g.add(linenCuff);

  const cuffLink = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0055, 0.005, 10), brassMat);
  cuffLink.rotation.z = Math.PI / 2;
  cuffLink.position.set(handSide * 0.058, -0.098, 0.165);
  g.add(cuffLink);

  const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.052, 0.34, 14), coatMat);
  sleeve.rotation.x = Math.PI / 2 - 0.12;
  sleeve.position.set(handSide * 0.038, -0.126, 0.34);
  g.add(sleeve);

  // Subtle decorative gold braid trim around sleeve hem
  const braid = new THREE.Mesh(new THREE.TorusGeometry(0.041, 0.0022, 6, 18), brassMat);
  braid.position.set(handSide * 0.028, -0.104, 0.185);
  braid.rotation.x = -0.14;
  g.add(braid);

  // 3 Lower fingers wrapped tightly around checkered walnut grip
  for (let i = 0; i < 3; i++) {
    const fy = -0.052 - i * 0.0175;
    const fz = 0.038 + i * 0.011;
    const prox = new THREE.Mesh(new THREE.CapsuleGeometry(0.0072, 0.024, 5, 8), leatherMat);
    prox.rotation.z = Math.PI / 2;
    prox.position.set(0, fy, fz);
    g.add(prox);

    const knuck = new THREE.Mesh(new THREE.SphereGeometry(0.0078, 8, 6), leatherMat);
    knuck.position.set(handSide * 0.024, fy + 0.001, fz + 0.004);
    g.add(knuck);
  }

  // Articulated Trigger Index Finger
  const indexFingerPivot = new THREE.Group();
  indexFingerPivot.position.set(handSide * 0.022, -0.022, 0.048);
  const idxProx = new THREE.Mesh(new THREE.CapsuleGeometry(0.0066, 0.026, 5, 8), leatherMat);
  idxProx.rotation.x = Math.PI / 2;
  idxProx.position.set(0, 0, -0.016);
  const idxTip = new THREE.Mesh(new THREE.CapsuleGeometry(0.0058, 0.019, 5, 8), leatherMat);
  idxTip.rotation.z = Math.PI / 2;
  idxTip.position.set(-handSide * 0.012, -0.002, -0.033);
  indexFingerPivot.add(idxProx, idxTip);
  g.add(indexFingerPivot);

  // Articulated Hammer-Cocking Thumb positioned cleanly along side of frame (NEVER obscuring sights!)
  const thumbPivot = new THREE.Group();
  thumbPivot.position.set(-handSide * 0.016, -0.018, 0.072);
  const thumbMeta = new THREE.Mesh(new THREE.CapsuleGeometry(0.008, 0.026, 5, 8), leatherMat);
  thumbMeta.rotation.set(0.68, -handSide * 0.2, handSide * 0.35);
  thumbMeta.position.set(-handSide * 0.005, 0.011, -0.012);
  const thumbDist = new THREE.Mesh(new THREE.CapsuleGeometry(0.0068, 0.02, 5, 8), leatherMat);
  thumbDist.rotation.set(1.08, 0, handSide * 0.12);
  thumbDist.position.set(-handSide * 0.003, 0.026, -0.028);
  thumbPivot.add(thumbMeta, thumbDist);
  g.add(thumbPivot);

  return { group: g, thumbPivot, indexFingerPivot };
}

/**
 * Builds a sleek, realistic radial muzzle blast star mesh (warm propellant flame, not neon cartoon!).
 */
function buildRealisticMuzzleFlash(): { group: THREE.Group; mat: THREE.MeshBasicMaterial } {
  const group = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({
    color: 0xffd794,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  for (let i = 0; i < 4; i++) {
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.16, 4), mat);
    spike.rotation.z = (i / 4) * Math.PI * 2 + Math.PI / 4;
    spike.rotation.x = Math.PI / 2;
    spike.position.z = -0.06;
    group.add(spike);
  }
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 8), mat);
  group.add(core);
  group.visible = false;
  return { group, mat };
}

export class WeaponRig {
  public readonly root = new THREE.Group();
  public stance: WeaponStance = 'revolver';
  public aiming = false;
  public adsAmount = 0;

  // Ammo pools (realistic .455 Revolver + Reserve Pool!)
  public singleAmmo = 6;
  public dualAmmo = 12;
  public reserveAmmo = 48;
  public singleOvercharged = 0;
  public dualOvercharged = 0;

  public reloading = false;
  public reloadProgress = 0;
  public readonly reloadSweetStart = 0.44;
  public readonly reloadSweetEnd = 0.65;
  public reloadLockedOut = false;

  public fanning = false;
  public parryActiveTimer = 0;
  public parryCooldown = 0;
  public sabreComboStep = 0;
  public inspecting = false;
  public barrelHeat = 0;

  private readonly reloadDuration = 1.65;
  private reloadAmmoSeated = false;
  private reloadStageOpenFired = false;
  private reloadStageInsertFired = false;
  private reloadStageCloseFired = false;
  private casingsEjectedThisReload = false;

  private inspectTimer = 0;
  private inspectDuration = 3.2;
  private inspectFoleyOpened = false;
  private inspectFoleySpun = false;
  private inspectFoleyClosed = false;

  private fireCooldown = 0;
  private dualNextHand: 'right' | 'left' = 'right';
  private fanShotTimer = 0;
  private sabreActionTimer = 0;
  private sabreActionDuration = 0.34;
  private sabreAction: 'none' | 'slashL' | 'slashR' | 'parry' | 'parrySuccess' = 'none';
  private sabreComboResetTimer = 0;

  private tacticalState: TacticalPoseInput = {
    sprinting: false,
    crouching: false,
    sliding: false,
    steadyBreath: false,
    leanAmount: 0,
  };
  private sprintBlend = 0;
  private slideBlend = 0;
  private crouchBlend = 0;
  private steadyBreathBlend = 0;
  private leanBlend = 0;
  private adsBreathTime = 0;

  private swayX = 0;
  private swayY = 0;
  private strafeLean = 0;
  private targetStrafeLean = 0;
  private vertOffset = 0;
  private vertVel = 0;
  private bobPhase = 0;
  private drawTimer = 0;
  private flourishTimer = 0;

  private rightRev!: RevolverAssembly;
  private leftRev!: RevolverAssembly;
  private sabreGroup = new THREE.Group();
  private speedloaderHand = new THREE.Group();

  // Shared photorealistic weapon PBR materials
  private matBluedSteel!: THREE.MeshStandardMaterial;
  private matEngravedSilver!: THREE.MeshStandardMaterial;
  private matDarkSightSteel!: THREE.MeshStandardMaterial;
  private matBrass!: THREE.MeshStandardMaterial;
  private matWalnut!: THREE.MeshStandardMaterial;
  private matLeatherGlove!: THREE.MeshStandardMaterial;
  private matCoatSleeve!: THREE.MeshStandardMaterial;
  private matLinenCuff!: THREE.MeshStandardMaterial;
  private matDamascusBlade!: THREE.MeshStandardMaterial;

  constructor(private readonly camera: THREE.PerspectiveCamera, private readonly pbr: PbrAssetBundle) {
    this.initMaterials();
    this.rightRev = this.buildMasterworkRevolver(false);
    this.leftRev = this.buildMasterworkRevolver(true);
    this.buildColdSteelSabre();
    this.buildSpeedloaderOffhand();

    this.root.add(this.rightRev.group, this.leftRev.group, this.sabreGroup);
    this.leftRev.group.position.set(-0.22, -0.78, -0.44);
    this.sabreGroup.position.set(-0.52, -1.1, -0.34);
    this.sabreGroup.visible = false;

    this.camera.add(this.root);
    this.updateShellVisuals();
  }

  private initMaterials(): void {
    this.matEngravedSilver = new THREE.MeshStandardMaterial({
      color: 0xd0d8e4,
      map: this.pbr.gunmetal.map,
      normalMap: this.pbr.gunmetal.normalMap,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: this.pbr.gunmetal.roughnessMap,
      roughness: 0.32,
      metalness: 0.88,
      envMapIntensity: 1.45,
    });

    this.matBluedSteel = new THREE.MeshStandardMaterial({
      color: 0x454e5e,
      map: this.pbr.gunmetal.map,
      normalMap: this.pbr.gunmetal.normalMap,
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughnessMap: this.pbr.gunmetal.roughnessMap,
      roughness: 0.28,
      metalness: 0.9,
      envMapIntensity: 1.35,
    });

    this.matDarkSightSteel = new THREE.MeshStandardMaterial({
      color: 0x181c24,
      roughness: 0.44,
      metalness: 0.82,
      envMapIntensity: 0.72,
    });

    this.matBrass = new THREE.MeshStandardMaterial({
      color: 0xd2ac66,
      roughness: 0.26,
      metalness: 0.92,
      envMapIntensity: 1.35,
    });

    this.matWalnut = new THREE.MeshStandardMaterial({
      color: 0xa67452,
      map: this.pbr.walnut.map,
      normalMap: this.pbr.walnut.normalMap,
      normalScale: new THREE.Vector2(1.35, 1.35),
      roughnessMap: this.pbr.walnut.roughnessMap,
      roughness: 0.62,
      metalness: 0.06,
      envMapIntensity: 0.75,
    });

    this.matLeatherGlove = new THREE.MeshStandardMaterial({
      color: 0x323640,
      map: this.pbr.leather.map,
      normalMap: this.pbr.leather.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: this.pbr.leather.roughnessMap,
      roughness: 0.58,
      metalness: 0.1,
      envMapIntensity: 0.78,
    });

    this.matCoatSleeve = new THREE.MeshStandardMaterial({
      color: 0x1d2534,
      map: this.pbr.leather.map,
      normalMap: this.pbr.leather.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.74,
      metalness: 0.06,
      envMapIntensity: 0.58,
    });

    this.matLinenCuff = new THREE.MeshStandardMaterial({
      color: 0xe2dcd0,
      roughness: 0.8,
      metalness: 0.02,
      envMapIntensity: 0.45,
    });

    this.matDamascusBlade = new THREE.MeshStandardMaterial({
      color: 0xdce4ee,
      normalMap: this.pbr.gunmetal.normalMap,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughness: 0.15,
      metalness: 0.96,
      envMapIntensity: 1.65,
    });
  }

  /**
   * Gunsmith-grade .455 Victorian Silvernia Revolver:
   * - Slim beveled steel receiver (no blocky slabs!)
   * - Recessed fluted 6-shot cylinder with visible brass cartridge rims & copper primers
   * - Tapered octagonal barrel, full underlug, ejector rod & machined sighting rib
   * - Precision low-profile dark-steel U-notch rear sight + thin blade front sight with subtle phosphor dots
   */
  private buildMasterworkRevolver(isLeftDark: boolean): RevolverAssembly {
    const group = new THREE.Group();
    const spinPivot = new THREE.Group();
    group.add(spinPivot);

    const primaryMetal = isLeftDark ? this.matBluedSteel : this.matEngravedSilver;
    const secondaryMetal = isLeftDark ? this.matEngravedSilver : this.matBluedSteel;

    // Subtle non-blooming phosphor night-sight beads (crisp pinpoint alignment, ZERO blinding white glare!)
    const rearDotMat = new THREE.MeshBasicMaterial({ color: 0x9ec8d8 });
    const frontDotMat = new THREE.MeshBasicMaterial({ color: 0x72e6ff });

    // 1. Sleek Chamfered Frame Profile (slim 0.024m width!)
    const frameShape = new THREE.Shape();
    frameShape.moveTo(-0.078, -0.02);
    frameShape.lineTo(0.056, -0.02);
    frameShape.quadraticCurveTo(0.082, -0.015, 0.076, 0.026);
    frameShape.quadraticCurveTo(0.068, 0.06, 0.036, 0.066);
    frameShape.lineTo(-0.08, 0.066);
    frameShape.lineTo(-0.08, 0.056);
    frameShape.lineTo(0.032, 0.056);
    frameShape.lineTo(0.032, -0.008);
    frameShape.lineTo(-0.068, -0.008);
    frameShape.closePath();

    const frameGeo = new THREE.ExtrudeGeometry(frameShape, {
      depth: 0.024,
      bevelEnabled: true,
      bevelThickness: 0.0038,
      bevelSize: 0.0032,
      bevelSegments: 3,
    });
    frameGeo.translate(0, 0, -0.012);
    frameGeo.rotateY(-Math.PI / 2);
    spinPivot.add(new THREE.Mesh(frameGeo, primaryMetal));

    // Machined recoil shield flared cleanly behind the cylinder
    const shield = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.012, 20), primaryMetal);
    shield.rotation.x = Math.PI / 2;
    shield.position.set(0, 0.031, 0.026);
    spinPivot.add(shield);

    // Side-plate brass crest screws
    for (const side of [-1, 1]) {
      const screw = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.0025, 12), this.matBrass);
      screw.rotation.z = Math.PI / 2;
      screw.position.set(side * 0.016, 0.012, 0.038);
      spinPivot.add(screw);
    }

    // === PRECISION LOW-PROFILE MACHINED DARK-STEEL IRON SIGHTS (CoD MW2019 style!) ===
    // Rear sight base bar + twin crisp dark-steel U-notch ears (wide clean sight picture, NO orange blocks!)
    const rearBase = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.005, 0.012), this.matDarkSightSteel);
    rearBase.position.set(0, 0.07, 0.034);
    spinPivot.add(rearBase);

    for (const sx of [-0.0095, 0.0095]) {
      const ear = new THREE.Mesh(new THREE.BoxGeometry(0.0052, 0.0095, 0.011), this.matDarkSightSteel);
      ear.position.set(sx, 0.076, 0.034);
      spinPivot.add(ear);

      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.0011, 8, 8), rearDotMat);
      dot.position.set(sx, 0.0775, 0.04);
      spinPivot.add(dot);
    }

    // 2. Stepped Tapered Octagonal Barrel + Full Underlug + Ventilated Top Sight Rib + Ejector Rod
    const barrelLen = 0.275;
    const barrelCenterZ = -0.078 - barrelLen * 0.5;
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.0145, 0.0185, barrelLen, 8), primaryMetal);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.043, barrelCenterZ);
    spinPivot.add(barrel);

    // Milled dark-steel anti-glare top sighting rib (prevents white specular washout in ADS!)
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.006, barrelLen - 0.01), this.matDarkSightSteel);
    rib.position.set(0, 0.062, barrelCenterZ);
    spinPivot.add(rib);

    // Full-length steel underlug + recessed ejector rod housing
    const lug = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.018, barrelLen * 0.86), secondaryMetal);
    lug.position.set(0, 0.024, -0.078 - barrelLen * 0.43);
    spinPivot.add(lug);

    const ejRod = new THREE.Mesh(new THREE.CylinderGeometry(0.0042, 0.0042, barrelLen * 0.65, 10), this.matDarkSightSteel);
    ejRod.rotation.x = Math.PI / 2;
    ejRod.position.set(0, 0.015, -0.155);
    spinPivot.add(ejRod);

    // Recessed muzzle crown & dark bore interior
    const crown = new THREE.Mesh(new THREE.TorusGeometry(0.013, 0.0024, 8, 16), secondaryMetal);
    crown.position.set(0, 0.043, -0.078 - barrelLen);
    spinPivot.add(crown);
    const bore = new THREE.Mesh(
      new THREE.CircleGeometry(0.0095, 12),
      new THREE.MeshBasicMaterial({ color: 0x040507 }),
    );
    bore.rotation.y = Math.PI;
    bore.position.set(0, 0.043, -0.078 - barrelLen - 0.001);
    spinPivot.add(bore);

    // Sleek Ramp Front Sight Blade + crisp tiny tritium pinpoint aligned dead-center at y = 0.079!
    const frontRamp = new THREE.Mesh(new THREE.BoxGeometry(0.0036, 0.014, 0.026), this.matDarkSightSteel);
    frontRamp.position.set(0, 0.072, -0.078 - barrelLen + 0.022);
    spinPivot.add(frontRamp);

    const frontDot = new THREE.Mesh(new THREE.SphereGeometry(0.00135, 8, 8), frontDotMat);
    frontDot.position.set(0, 0.079, -0.078 - barrelLen + 0.035);
    spinPivot.add(frontDot);

    // Muzzle flash & cylinder-gap flash
    const muzzleMarker = new THREE.Object3D();
    muzzleMarker.position.set(0, 0.043, -0.078 - barrelLen - 0.018);
    spinPivot.add(muzzleMarker);

    const flash = buildRealisticMuzzleFlash();
    flash.group.position.copy(muzzleMarker.position);
    spinPivot.add(flash.group);

    const gapFlashMat = new THREE.MeshBasicMaterial({
      color: 0xffc66e,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const gapFlashMesh = new THREE.Mesh(new THREE.RingGeometry(0.02, 0.055, 12), gapFlashMat);
    gapFlashMesh.position.set(0, 0.032, -0.062);
    gapFlashMesh.visible = false;
    spinPivot.add(gapFlashMesh);

    // 3. Fluted 6-Shot Swing-Out Cylinder with Brass Cartridge Rims & Copper Primers!
    const swingSide = isLeftDark ? 1 : -1;
    const cylinderSwingPivot = new THREE.Group();
    cylinderSwingPivot.position.set(swingSide * 0.024, 0.004, -0.018);
    spinPivot.add(cylinderSwingPivot);

    const cylinderDrum = new THREE.Group();
    cylinderDrum.position.set(-swingSide * 0.024, 0.027, 0);
    cylinderSwingPivot.add(cylinderDrum);

    const cylCore = new THREE.Mesh(new THREE.CylinderGeometry(0.0265, 0.0265, 0.074, 24), secondaryMetal);
    cylCore.rotation.x = Math.PI / 2;
    cylinderDrum.add(cylCore);

    // Machined flute dividers & brass center extractor star
    const chamberShells: ChamberShellVisual[] = [];
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const midAng = ang + Math.PI / 6;

      // Dark milled flute groove
      const flute = new THREE.Mesh(new THREE.CylinderGeometry(0.0052, 0.0052, 0.054, 8), this.matDarkSightSteel);
      flute.rotation.x = Math.PI / 2;
      flute.position.set(Math.cos(midAng) * 0.0255, Math.sin(midAng) * 0.0255, 0);
      cylinderDrum.add(flute);

      // Visible chamber & brass rim
      const cx = Math.cos(ang) * 0.0155;
      const cy = Math.sin(ang) * 0.0155;
      const casing = new THREE.Mesh(new THREE.CylinderGeometry(0.0054, 0.0058, 0.076, 10), this.matBrass);
      casing.rotation.x = Math.PI / 2;
      casing.position.set(cx, cy, 0.001);
      cylinderDrum.add(casing);

      const primerMat = new THREE.MeshStandardMaterial({
        color: 0xd8a866,
        emissive: 0x000000,
        emissiveIntensity: 0,
        roughness: 0.25,
        metalness: 0.85,
      });
      const primer = new THREE.Mesh(new THREE.CylinderGeometry(0.0024, 0.0024, 0.002, 8), primerMat);
      primer.rotation.x = Math.PI / 2;
      primer.position.set(cx, cy, 0.039);
      cylinderDrum.add(primer);

      chamberShells.push({ casing, primer, primerMat });
    }

    // 4. Low-Profile Curved Steel Hammer Spur (strictly below sight line!)
    const hammerPivot = new THREE.Group();
    hammerPivot.position.set(0, 0.034, 0.044);
    const hammerBody = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.022, 0.014), this.matDarkSightSteel);
    hammerBody.position.set(0, 0.01, 0.004);
    const hammerSpur = new THREE.Mesh(new THREE.BoxGeometry(0.0075, 0.0055, 0.017), this.matDarkSightSteel);
    hammerSpur.position.set(0, 0.021, 0.014);
    hammerSpur.rotation.x = -0.35;
    hammerPivot.add(hammerBody, hammerSpur);
    spinPivot.add(hammerPivot);

    // 5. Trigger Guard Bow + Curved Steel Trigger
    const guard = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.0032, 8, 18, Math.PI * 1.25), secondaryMetal);
    guard.rotation.y = Math.PI / 2;
    guard.rotation.z = Math.PI * 0.82;
    guard.position.set(0, -0.024, 0.002);
    spinPivot.add(guard);

    const triggerPivot = new THREE.Group();
    triggerPivot.position.set(0, -0.006, 0.014);
    const triggerBlade = new THREE.Mesh(new THREE.BoxGeometry(0.0045, 0.024, 0.006), this.matDarkSightSteel);
    triggerBlade.position.set(0, -0.012, -0.004);
    triggerBlade.rotation.x = 0.25;
    triggerPivot.add(triggerBlade);
    spinPivot.add(triggerPivot);

    // 6. Contoured Hand-Checkered Burled Walnut Bird's-Head Grip + Brass Medallion
    const gripShape = new THREE.Shape();
    gripShape.moveTo(-0.014, 0);
    gripShape.lineTo(0.024, -0.012);
    gripShape.quadraticCurveTo(0.045, -0.068, 0.056, -0.118);
    gripShape.quadraticCurveTo(0.036, -0.136, 0.006, -0.125);
    gripShape.quadraticCurveTo(-0.01, -0.066, -0.014, 0);

    const gripGeo = new THREE.ExtrudeGeometry(gripShape, {
      depth: 0.026,
      bevelEnabled: true,
      bevelThickness: 0.005,
      bevelSize: 0.004,
      bevelSegments: 3,
    });
    gripGeo.translate(0, 0, -0.013);
    gripGeo.rotateY(-Math.PI / 2);
    const grip = new THREE.Mesh(gripGeo, this.matWalnut);
    grip.position.set(0, -0.01, 0.044);
    spinPivot.add(grip);

    const buttCap = new THREE.Mesh(new THREE.SphereGeometry(0.016, 12, 8), this.matBrass);
    buttCap.scale.set(0.9, 0.55, 1.15);
    buttCap.position.set(0, -0.134, 0.09);
    spinPivot.add(buttCap);

    // 7. Tactical Calfskin Gloved Hand + Victorian Coat Sleeve
    const handSide: 1 | -1 = isLeftDark ? -1 : 1;
    const hand = buildTacticalGlovedHand(
      handSide,
      this.matLeatherGlove,
      this.matCoatSleeve,
      this.matLinenCuff,
      this.matBrass,
    );
    spinPivot.add(hand.group);

    return {
      group,
      spinPivot,
      cylinderSwingPivot,
      cylinderDrum,
      hammerPivot,
      triggerPivot,
      thumbPivot: hand.thumbPivot,
      indexFingerPivot: hand.indexFingerPivot,
      muzzleMarker,
      muzzleFlashGroup: flash.group,
      muzzleFlashMat: flash.mat,
      gapFlashMesh,
      gapFlashMat,
      chamberShells,
      recoilPos: 0,
      recoilPosVel: 0,
      recoilPitch: 0,
      recoilPitchVel: 0,
      recoilRoll: 0,
      recoilRollVel: 0,
      triggerPull: 0,
      thumbCockTimer: 0,
      hammerAngle: 0,
      cylinderAngle: 0,
      targetCylinderAngle: 0,
      muzzleFlashTimer: 0,
    };
  }

  /**
   * Builds a grounded, razor-sharp 19th-Century Victorian Officer's Silver Sabre (Damascus steel + swept basket guard).
   */
  private buildColdSteelSabre(): void {
    const g = this.sabreGroup;

    // Tapered curved steel sabre blade with central fuller ridge (NO neon lightsaber glow!)
    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(0, 0);
    bladeShape.lineTo(0.024, 0);
    bladeShape.quadraticCurveTo(0.021, 0.36, 0.014, 0.62);
    bladeShape.lineTo(0.002, 0.72);
    bladeShape.quadraticCurveTo(-0.004, 0.36, 0, 0);

    const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
      depth: 0.0038,
      bevelEnabled: true,
      bevelThickness: 0.0014,
      bevelSize: 0.0012,
      bevelSegments: 2,
    });
    bladeGeo.translate(-0.01, 0.05, -0.0019);
    const blade = new THREE.Mesh(bladeGeo, this.matDamascusBlade);
    g.add(blade);

    // Swept antique-brass basket knuckle-bow hilt
    const guardPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.036, 0.008, 16), this.matBrass);
    guardPlate.scale.set(0.65, 1, 1.35);
    guardPlate.position.set(0, 0.05, 0);
    g.add(guardPlate);

    const knuckleBow = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.0042, 8, 18, Math.PI), this.matBrass);
    knuckleBow.rotation.z = -Math.PI / 2;
    knuckleBow.position.set(0.012, -0.018, 0);
    g.add(knuckleBow);

    // Leather-wrapped wire-bound grip & pommel
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.015, 0.13, 12), this.matLeatherGlove);
    handle.position.set(0, -0.02, 0);
    g.add(handle);

    const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.019, 12, 8), this.matBrass);
    pommel.position.set(0, -0.09, 0);
    g.add(pommel);

    // Left gloved hand gripping sabre hilt
    const hand = buildTacticalGlovedHand(
      -1,
      this.matLeatherGlove,
      this.matCoatSleeve,
      this.matLinenCuff,
      this.matBrass,
    );
    hand.group.position.set(0.01, 0.02, -0.04);
    hand.group.rotation.set(0.4, 0.1, 0.1);
    g.add(hand.group);
  }

  private buildSpeedloaderOffhand(): void {
    const loader = new THREE.Group();
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.024, 0.026, 14), this.matBrass);
    knob.rotation.x = Math.PI / 2;
    loader.add(knob);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const r = new THREE.Mesh(new THREE.CylinderGeometry(0.0046, 0.0048, 0.044, 8), this.matBrass);
      r.rotation.x = Math.PI / 2;
      r.position.set(Math.cos(a) * 0.0145, Math.sin(a) * 0.0145, -0.026);
      loader.add(r);
    }
    const glove = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), this.matLeatherGlove);
    glove.scale.set(0.95, 0.85, 1.2);
    glove.position.set(-0.01, -0.014, 0.03);
    loader.add(glove);

    this.speedloaderHand = loader;
    this.speedloaderHand.visible = false;
    this.rightRev.group.add(this.speedloaderHand);
  }

  public get ammo(): number {
    return this.stance === 'dual' ? this.dualAmmo : this.singleAmmo;
  }

  public get maxAmmo(): number {
    return this.stance === 'dual' ? 12 : 6;
  }

  public get overchargedRounds(): number {
    return this.stance === 'dual' ? this.dualOvercharged : this.singleOvercharged;
  }

  public get cylinderAngleDeg(): number {
    return (this.rightRev.cylinderAngle * 180) / Math.PI;
  }

  public getActiveMuzzleWorldPos(): THREE.Vector3 {
    const pos = new THREE.Vector3();
    this.rightRev.muzzleMarker.getWorldPosition(pos);
    return pos;
  }

  public resetAllAmmo(): void {
    this.singleAmmo = 6;
    this.dualAmmo = 12;
    this.reserveAmmo = 54;
    this.singleOvercharged = 0;
    this.dualOvercharged = 0;
    this.reloading = false;
    this.reloadProgress = 0;
    this.reloadLockedOut = false;
    this.fanning = false;
    this.inspecting = false;
    this.barrelHeat = 0;
    this.updateShellVisuals();
  }

  public setTacticalState(state: TacticalPoseInput): void {
    this.tacticalState = state;
  }

  public setStrafeLean(lean: number): void {
    this.targetStrafeLean = THREE.MathUtils.clamp(lean, -1, 1);
  }

  public addLookSway(dx: number, dy: number): void {
    const dampen = 1 - this.adsAmount * 0.78;
    this.swayX = THREE.MathUtils.clamp(this.swayX - dx * 0.00018 * dampen, -0.036, 0.036);
    this.swayY = THREE.MathUtils.clamp(this.swayY + dy * 0.00018 * dampen, -0.028, 0.028);
  }

  public addLandingImpulse(impact: number): void {
    this.vertVel -= THREE.MathUtils.clamp(impact, 0.1, 1.4) * 0.45;
  }

  public setStance(next: WeaponStance): void {
    if (this.stance === next) return;
    this.stance = next;
    this.aiming = false;
    this.reloading = false;
    this.reloadProgress = 0;
    this.fanning = false;
    this.inspecting = false;
    this.drawTimer = 0.3;
    this.updateShellVisuals();
  }

  public cycleStance(dir: 1 | -1): void {
    const order: WeaponStance[] = ['revolver', 'dual', 'sabre'];
    const idx = (order.indexOf(this.stance) + dir + order.length) % order.length;
    this.setStance(order[idx]);
  }

  public triggerInspect(): boolean {
    if (this.reloading || this.fanning || this.aiming || this.sabreActionTimer > 0) return false;
    this.inspecting = true;
    this.inspectDuration = this.stance === 'sabre' ? 2.2 : 3.2;
    this.inspectTimer = this.inspectDuration;
    this.inspectFoleyOpened = false;
    this.inspectFoleySpun = false;
    this.inspectFoleyClosed = false;
    return true;
  }

  public cancelInspect(): void {
    this.inspecting = false;
    this.inspectTimer = 0;
  }

  public startFanTheHammer(): boolean {
    if (this.stance === 'sabre' || this.reloading || this.ammo <= 0) return false;
    this.inspecting = false;
    this.aiming = false;
    this.fanning = true;
    this.fanShotTimer = 0;
    return true;
  }

  public triggerReload(): 'started' | 'perfect' | 'jammed' | 'ignored' {
    if (this.stance === 'sabre') return 'ignored';
    if (this.reloading) {
      if (this.reloadLockedOut) return 'ignored';
      if (this.reloadProgress >= this.reloadSweetStart && this.reloadProgress <= this.reloadSweetEnd) {
        this.completeReload(true);
        return 'perfect';
      }
      this.reloadLockedOut = true;
      return 'jammed';
    }
    if (this.ammo >= this.maxAmmo || this.reserveAmmo <= 0) return 'ignored';

    this.inspecting = false;
    this.aiming = false;
    this.fanning = false;
    this.reloading = true;
    this.reloadProgress = 0;
    this.reloadLockedOut = false;
    this.reloadAmmoSeated = false;
    this.reloadStageOpenFired = false;
    this.reloadStageInsertFired = false;
    this.reloadStageCloseFired = false;
    this.casingsEjectedThisReload = false;
    return 'started';
  }

  private completeReload(perfect: boolean): void {
    this.reloading = false;
    this.reloadProgress = 0;
    this.reloadAmmoSeated = false;
    this.speedloaderHand.visible = false;

    const needed = this.maxAmmo - this.ammo;
    const loaded = Math.min(needed, this.reserveAmmo);
    this.reserveAmmo = Math.max(0, this.reserveAmmo - loaded);

    if (this.stance === 'dual') {
      this.dualAmmo = Math.min(12, this.dualAmmo + loaded);
      this.dualOvercharged = perfect ? this.dualAmmo : 0;
      this.leftRev.targetCylinderAngle += Math.PI * 1.5;
      this.leftRev.recoilRollVel += 5.0;
    } else {
      this.singleAmmo = Math.min(6, this.singleAmmo + loaded);
      this.singleOvercharged = perfect ? this.singleAmmo : 0;
    }
    this.rightRev.targetCylinderAngle += Math.PI * 1.5;
    this.rightRev.recoilRollVel -= 5.0;
    this.updateShellVisuals();
  }

  public tryFireRevolver(isFanning = false): RevolverFireResult {
    const emptyRes: RevolverFireResult = {
      fired: false,
      hand: 'right',
      overcharged: false,
      damageMultiplier: 1,
      muzzleWorldPos: new THREE.Vector3(),
    };
    if (this.stance === 'sabre' || this.fireCooldown > 0) return emptyRes;

    // CoD Reload-Cancel once cartridges are seated in cylinder!
    if (this.reloading) {
      if (this.reloadAmmoSeated && this.ammo > 0) {
        this.reloading = false;
        this.reloadProgress = 0;
        this.reloadAmmoSeated = false;
        this.speedloaderHand.visible = false;
      } else {
        return emptyRes;
      }
    }

    if (this.ammo <= 0) return emptyRes;
    this.inspecting = false;

    let hand: 'right' | 'left' = 'right';
    let overcharged = false;

    if (this.stance === 'dual') {
      hand = this.dualNextHand;
      this.dualNextHand = hand === 'right' ? 'left' : 'right';
      this.dualAmmo--;
      if (this.dualOvercharged > 0) {
        this.dualOvercharged--;
        overcharged = true;
      }
      this.fireCooldown = isFanning ? 0.08 : 0.14;
    } else {
      this.singleAmmo--;
      if (this.singleOvercharged > 0) {
        this.singleOvercharged--;
        overcharged = true;
      }
      this.fireCooldown = isFanning ? 0.095 : 0.24;
    }

    const rev = hand === 'left' ? this.leftRev : this.rightRev;
    this.applyFireKick(rev, isFanning ? 0.85 : 1.0, overcharged);
    this.barrelHeat = Math.min(1, this.barrelHeat + 0.34);
    this.updateShellVisuals();

    const muzzleWorldPos = new THREE.Vector3();
    rev.muzzleMarker.getWorldPosition(muzzleWorldPos);

    return {
      fired: true,
      hand,
      overcharged,
      damageMultiplier: overcharged ? 1.35 : 1.0,
      muzzleWorldPos,
    };
  }

  private applyFireKick(rev: RevolverAssembly, scale: number, overcharged: boolean): void {
    const adsDamp = 1 - this.adsAmount * 0.45;
    rev.recoilPosVel += (0.85 + (overcharged ? 0.25 : 0)) * scale * adsDamp;
    rev.recoilPitchVel += (6.2 + (overcharged ? 1.4 : 0)) * scale * adsDamp;
    rev.recoilRollVel += (Math.random() - 0.5) * 3.8 * scale * adsDamp;
    rev.triggerPull = 1.0;
    rev.thumbCockTimer = 0.2;
    rev.targetCylinderAngle += Math.PI / 3;

    rev.muzzleFlashTimer = 0.055;
    rev.muzzleFlashGroup.visible = true;
    rev.muzzleFlashGroup.rotation.z = Math.random() * Math.PI * 2;
    rev.muzzleFlashGroup.scale.setScalar(0.85 + Math.random() * 0.35);
    rev.muzzleFlashMat.opacity = 0.95;
    rev.gapFlashMesh.visible = true;
    rev.gapFlashMat.opacity = 0.72;
  }

  public triggerSabreSlash(): number {
    if (this.sabreActionTimer > 0.06) return 0;
    this.inspecting = false;
    this.aiming = false;
    this.sabreComboStep = (this.sabreComboStep % 2) + 1;
    this.sabreComboResetTimer = 0.85;
    this.sabreAction = this.sabreComboStep === 1 ? 'slashL' : 'slashR';
    this.sabreActionDuration = 0.26;
    this.sabreActionTimer = this.sabreActionDuration;
    return this.sabreComboStep;
  }

  public triggerParry(): boolean {
    if (this.parryCooldown > 0) return false;
    this.inspecting = false;
    this.aiming = false;
    this.parryActiveTimer = 0.34;
    this.parryCooldown = 0.65;
    this.sabreAction = 'parry';
    this.sabreActionDuration = 0.36;
    this.sabreActionTimer = 0.36;
    return true;
  }

  public triggerParrySuccessFeedback(): void {
    this.sabreAction = 'parrySuccess';
    this.sabreActionDuration = 0.28;
    this.sabreActionTimer = 0.28;
  }

  private updateShellVisuals(): void {
    const rightLoaded = this.stance === 'dual' ? Math.ceil(this.dualAmmo / 2) : this.singleAmmo;
    const leftLoaded = this.stance === 'dual' ? Math.floor(this.dualAmmo / 2) : 6;
    const isOver = this.overchargedRounds > 0;

    const applyTo = (rev: RevolverAssembly, count: number) => {
      for (let i = 0; i < 6; i++) {
        const s = rev.chamberShells[i];
        const live = i < count;
        s.casing.visible = live || !this.casingsEjectedThisReload;
        s.primerMat.color.setHex(live ? (isOver ? 0x9ceeff : 0xd8a866) : 0x2c2927);
        s.primerMat.emissive.setHex(live && isOver ? 0x3ba8e0 : 0x000000);
        s.primerMat.emissiveIntensity = live && isOver ? 0.65 : 0;
      }
    };
    applyTo(this.rightRev, rightLoaded);
    applyTo(this.leftRev, leftLoaded);
  }

  private tickAssemblyMechanical(
    rev: RevolverAssembly,
    dt: number,
    swingDir: number,
    inspectCylOpen: number,
    inspectSpinSpeed: number,
  ): void {
    if (rev.muzzleFlashTimer > 0) {
      rev.muzzleFlashTimer = Math.max(0, rev.muzzleFlashTimer - dt);
      const p = rev.muzzleFlashTimer / 0.055;
      rev.muzzleFlashMat.opacity = p;
      rev.gapFlashMat.opacity = p * 0.72;
      rev.muzzleFlashGroup.scale.multiplyScalar(1 + dt * 4.2);
      if (rev.muzzleFlashTimer <= 0) {
        rev.muzzleFlashGroup.visible = false;
        rev.gapFlashMesh.visible = false;
      }
    }

    // Critically-damped ballistic recoil spring-damper
    rev.recoilPosVel += (-235 * rev.recoilPos - 24 * rev.recoilPosVel) * dt;
    rev.recoilPos = THREE.MathUtils.clamp(rev.recoilPos + rev.recoilPosVel * dt, -0.015, 0.1);

    rev.recoilPitchVel += (-205 * rev.recoilPitch - 21 * rev.recoilPitchVel) * dt;
    rev.recoilPitch = THREE.MathUtils.clamp(rev.recoilPitch + rev.recoilPitchVel * dt, -0.1, 0.58);

    rev.recoilRollVel += (-175 * rev.recoilRoll - 19 * rev.recoilRollVel) * dt;
    rev.recoilRoll = THREE.MathUtils.clamp(rev.recoilRoll + rev.recoilRollVel * dt, -0.4, 0.4);

    rev.triggerPull = Math.max(0, rev.triggerPull - dt * 10);
    rev.triggerPivot.rotation.x = rev.triggerPull * 0.5;
    rev.indexFingerPivot.rotation.y = rev.triggerPull * (swingDir > 0 ? 0.32 : -0.32);

    if (rev.thumbCockTimer > 0) {
      rev.thumbCockTimer = Math.max(0, rev.thumbCockTimer - dt);
      const cockArc = Math.sin((rev.thumbCockTimer / 0.2) * Math.PI);
      rev.thumbPivot.rotation.x = cockArc * 0.6;
      rev.hammerAngle = THREE.MathUtils.lerp(rev.hammerAngle, -0.58 * cockArc, Math.min(1, dt * 26));
    } else {
      rev.thumbPivot.rotation.x = THREE.MathUtils.lerp(rev.thumbPivot.rotation.x, 0, Math.min(1, dt * 16));
      rev.hammerAngle = THREE.MathUtils.lerp(rev.hammerAngle, -0.28 * this.adsAmount, Math.min(1, dt * 18));
    }
    rev.hammerPivot.rotation.x = rev.hammerAngle;

    if (inspectSpinSpeed > 0) rev.targetCylinderAngle += dt * inspectSpinSpeed;
    rev.cylinderAngle = THREE.MathUtils.lerp(rev.cylinderAngle, rev.targetCylinderAngle, Math.min(1, dt * 22));
    rev.cylinderDrum.rotation.z = rev.cylinderAngle;

    let swingAngle = 0;
    if (this.reloading) {
      const p = this.reloadProgress;
      const openPhase = p < 0.16 ? p / 0.16 : p > 0.84 ? (1 - p) / 0.16 : 1;
      swingAngle = openPhase * 1.15 * swingDir;
      rev.cylinderDrum.rotation.z += dt * 7.2 * openPhase;
    } else if (inspectCylOpen > 0.001) {
      swingAngle = inspectCylOpen * 1.12 * swingDir;
    }
    rev.cylinderSwingPivot.rotation.z = swingAngle;
  }

  public update(
    dt: number,
    moveSpeedRatio: number,
    isGrounded: boolean,
    onFanShot: (res: RevolverFireResult) => void,
    onReloadEjectCasings: (origin: THREE.Vector3) => void,
    onReloadComplete: () => void,
    onReloadStage?: (stage: WeaponReloadStage) => void,
    onInspectSpin?: () => void,
  ): void {
    if (this.fireCooldown > 0) this.fireCooldown -= dt;
    if (this.parryActiveTimer > 0) this.parryActiveTimer -= dt;
    if (this.parryCooldown > 0) this.parryCooldown = Math.max(0, this.parryCooldown - dt);
    if (this.drawTimer > 0) this.drawTimer = Math.max(0, this.drawTimer - dt);
    if (this.barrelHeat > 0) this.barrelHeat = Math.max(0, this.barrelHeat - dt * 0.45);
    if (this.sabreComboResetTimer > 0) {
      this.sabreComboResetTimer -= dt;
      if (this.sabreComboResetTimer <= 0) this.sabreComboStep = 0;
    }

    if (this.fanning) {
      this.fanShotTimer -= dt;
      if (this.ammo <= 0 || this.reloading) {
        this.fanning = false;
      } else if (this.fanShotTimer <= 0) {
        this.fanShotTimer = this.stance === 'dual' ? 0.08 : 0.095;
        const res = this.tryFireRevolver(true);
        if (res.fired) onFanShot(res);
      }
    }

    if (this.reloading) {
      const rate = this.reloadLockedOut ? 0.72 : 1.0;
      this.reloadProgress += (dt * rate) / this.reloadDuration;

      if (!this.reloadStageOpenFired && this.reloadProgress >= 0.04) {
        this.reloadStageOpenFired = true;
        onReloadStage?.('open');
      }
      if (!this.casingsEjectedThisReload && this.reloadProgress >= 0.2) {
        this.casingsEjectedThisReload = true;
        onReloadStage?.('eject');
        const pos = new THREE.Vector3();
        this.rightRev.cylinderDrum.getWorldPosition(pos);
        onReloadEjectCasings(pos);
      }
      if (!this.reloadStageInsertFired && this.reloadProgress >= 0.5) {
        this.reloadStageInsertFired = true;
        onReloadStage?.('insert');
      }
      if (!this.reloadAmmoSeated && this.reloadProgress >= 0.74) {
        this.reloadAmmoSeated = true;
        const needed = this.maxAmmo - this.ammo;
        const loaded = Math.min(needed, this.reserveAmmo);
        this.reserveAmmo = Math.max(0, this.reserveAmmo - loaded);
        if (this.stance === 'dual') {
          this.dualAmmo = Math.min(12, this.dualAmmo + loaded);
          this.dualOvercharged = 0;
        } else {
          this.singleAmmo = Math.min(6, this.singleAmmo + loaded);
          this.singleOvercharged = 0;
        }
        this.updateShellVisuals();
      }
      if (!this.reloadStageCloseFired && this.reloadProgress >= 0.85) {
        this.reloadStageCloseFired = true;
        onReloadStage?.('close');
      }

      const showSpeedloader = this.stance === 'revolver' && this.reloadProgress > 0.26 && this.reloadProgress < 0.8;
      this.speedloaderHand.visible = showSpeedloader;
      if (showSpeedloader) {
        const sp = THREE.MathUtils.clamp((this.reloadProgress - 0.26) / 0.54, 0, 1);
        const arc = Math.sin(sp * Math.PI);
        this.speedloaderHand.position.set(-0.056 - (1 - arc) * 0.07, 0.028 - (1 - arc) * 0.12, 0.05 + (1 - arc) * 0.1);
        this.speedloaderHand.rotation.set(0.14, 0.22, -0.32 * (1 - arc));
      }

      if (this.reloadProgress >= 1) {
        this.reloading = false;
        this.reloadProgress = 0;
        this.reloadAmmoSeated = false;
        this.speedloaderHand.visible = false;
        this.rightRev.targetCylinderAngle += Math.PI * 1.5;
        this.rightRev.recoilRollVel -= 5.0;
        this.updateShellVisuals();
        onReloadComplete();
      }
    } else {
      this.speedloaderHand.visible = false;
    }

    if (this.aiming && this.inspecting) {
      this.inspecting = false;
      this.inspectTimer = 0;
    }

    const canSprintPose =
      this.tacticalState.sprinting &&
      !this.aiming &&
      !this.reloading &&
      !this.fanning &&
      !this.inspecting &&
      !this.tacticalState.sliding &&
      this.sabreActionTimer <= 0;
    const canSlidePose = this.tacticalState.sliding && !this.reloading && !this.inspecting;

    this.sprintBlend = THREE.MathUtils.lerp(this.sprintBlend, canSprintPose ? 1 : 0, Math.min(1, dt * 11));
    this.slideBlend = THREE.MathUtils.lerp(this.slideBlend, canSlidePose ? 1 : 0, Math.min(1, dt * 14));
    this.crouchBlend = THREE.MathUtils.lerp(
      this.crouchBlend,
      this.tacticalState.crouching && !canSlidePose ? 1 : 0,
      Math.min(1, dt * 10),
    );
    this.steadyBreathBlend = THREE.MathUtils.lerp(
      this.steadyBreathBlend,
      this.tacticalState.steadyBreath && this.aiming ? 1 : 0,
      Math.min(1, dt * 9),
    );
    this.leanBlend = THREE.MathUtils.lerp(this.leanBlend, this.tacticalState.leanAmount, Math.min(1, dt * 12));

    const targetAds =
      this.aiming && this.stance === 'revolver' && !this.reloading && !this.fanning && !this.tacticalState.sliding
        ? 1
        : 0;
    this.adsAmount = THREE.MathUtils.lerp(this.adsAmount, targetAds, Math.min(1, dt * 19));
    this.adsBreathTime += dt;

    // 4-Stage MW2019 Weapon Inspection
    let inspX = 0;
    let inspY = 0;
    let inspZ = 0;
    let inspRotX = 0;
    let inspRotY = 0;
    let inspRotZ = 0;
    let inspSpinX = 0;
    let inspCylOpen = 0;
    let inspCylSpinSpeed = 0;

    if (this.inspecting) {
      this.inspectTimer = Math.max(0, this.inspectTimer - dt);
      const p = 1 - this.inspectTimer / this.inspectDuration;
      if (this.stance !== 'sabre') {
        const smooth = (t: number) => t * t * (3 - 2 * t);
        if (p < 0.25) {
          const t = smooth(p / 0.25);
          inspX = -0.062 * t;
          inspY = 0.025 * t;
          inspZ = 0.045 * t;
          inspRotX = 0.14 * t;
          inspRotY = 0.74 * t;
          inspRotZ = 0.44 * t;
        } else if (p < 0.6) {
          const t = (p - 0.25) / 0.35;
          if (!this.inspectFoleyOpened) {
            this.inspectFoleyOpened = true;
            onReloadStage?.('open');
          }
          if (!this.inspectFoleySpun && t > 0.28) {
            this.inspectFoleySpun = true;
            onInspectSpin?.();
          }
          inspCylOpen = t < 0.18 ? smooth(t / 0.18) : t > 0.84 ? smooth((1 - t) / 0.16) : 1;
          inspCylSpinSpeed = t > 0.22 && t < 0.76 ? 15.0 : 0;
          inspX = -0.062 - Math.sin(t * Math.PI) * 0.014;
          inspY = 0.025 + Math.sin(t * Math.PI) * 0.012;
          inspZ = 0.055;
          inspRotX = 0.14 - Math.sin(t * Math.PI) * 0.22;
          inspRotY = 0.74 - Math.sin(t * Math.PI) * 0.24;
          inspRotZ = 0.44 + Math.sin(t * Math.PI) * 0.34;
        } else if (p < 0.8) {
          const t = smooth((p - 0.6) / 0.2);
          if (!this.inspectFoleyClosed) {
            this.inspectFoleyClosed = true;
            onReloadStage?.('close');
            this.rightRev.recoilRollVel -= 4.8;
          }
          inspX = THREE.MathUtils.lerp(-0.062, -0.022, t);
          inspY = THREE.MathUtils.lerp(0.025, 0.01, t);
          inspZ = THREE.MathUtils.lerp(0.055, 0.03, t);
          inspRotX = THREE.MathUtils.lerp(0.14, 0.06, t);
          inspRotY = THREE.MathUtils.lerp(0.74, -0.64, t);
          inspRotZ = THREE.MathUtils.lerp(0.44, -0.44, t);
        } else {
          const t = smooth((p - 0.8) / 0.2);
          inspX = THREE.MathUtils.lerp(-0.022, 0, t);
          inspY = THREE.MathUtils.lerp(0.01, 0, t);
          inspZ = THREE.MathUtils.lerp(0.03, 0, t);
          inspRotX = THREE.MathUtils.lerp(0.06, 0, t);
          inspRotY = THREE.MathUtils.lerp(-0.64, 0, t);
          inspRotZ = THREE.MathUtils.lerp(-0.44, 0, t);
          inspSpinX = t * Math.PI * 2;
        }
      }
      if (this.inspectTimer <= 0) this.inspecting = false;
    }

    this.swayX = THREE.MathUtils.lerp(this.swayX, 0, Math.min(1, dt * 11));
    this.swayY = THREE.MathUtils.lerp(this.swayY, 0, Math.min(1, dt * 11));
    this.strafeLean = THREE.MathUtils.lerp(this.strafeLean, this.targetStrafeLean, Math.min(1, dt * 10));
    this.vertVel += (-140 * this.vertOffset - 18 * this.vertVel) * dt;
    this.vertOffset = THREE.MathUtils.clamp(this.vertOffset + this.vertVel * dt, -0.05, 0.04);

    const cadenceBoost = this.sprintBlend > 0.35 ? 1.38 : this.crouchBlend > 0.5 ? 0.72 : 1.0;
    this.bobPhase += isGrounded && moveSpeedRatio > 0.08 ? dt * (9.2 + moveSpeedRatio * 5.0) * cadenceBoost : dt * 1.5;
    const bobAmp =
      isGrounded && this.slideBlend < 0.4
        ? (0.0028 + moveSpeedRatio * (0.0115 + this.sprintBlend * 0.009)) *
          (1 - this.adsAmount * 0.9) *
          (1 - this.crouchBlend * 0.35)
        : 0.0012;
    const bobX = Math.cos(this.bobPhase * 0.5) * bobAmp * 1.25;
    const bobY = Math.sin(this.bobPhase) * bobAmp;

    const breathAmp = this.adsAmount * (1 - this.steadyBreathBlend * 0.92);
    const adsBreathX = Math.sin(this.adsBreathTime * 1.1) * 0.0021 * breathAmp;
    const adsBreathY = Math.sin(this.adsBreathTime * 2.2) * 0.0014 * breathAmp;

    this.tickAssemblyMechanical(this.rightRev, dt, 1, inspCylOpen, inspCylSpinSpeed);
    this.tickAssemblyMechanical(this.leftRev, dt, -1, this.stance === 'dual' ? inspCylOpen : 0, inspCylSpinSpeed);

    let flourishX = 0;
    if (this.flourishTimer > 0) {
      this.flourishTimer = Math.max(0, this.flourishTimer - dt);
      flourishX = (1 - this.flourishTimer / 0.52) * Math.PI * 2;
    }
    const drawCurve = this.drawTimer > 0 ? Math.pow(this.drawTimer / 0.3, 2) : 0;

    let reloadTilt = 0;
    let reloadFlick = 0;
    if (this.reloading) {
      const p = this.reloadProgress;
      reloadTilt = p < 0.16 ? p / 0.16 : p > 0.82 ? (1 - p) / 0.18 : 1;
      if (p > 0.82) reloadFlick = Math.sin(((p - 0.82) / 0.18) * Math.PI) * 0.5;
    }

    // Precision ADS Alignment: frontDot is at local y = 0.079, so rightY = -0.079 centers the 3-dot sight dead on (0,0)!
    const hideRight = this.stance === 'sabre' ? 1 : this.sabreActionTimer > 0 ? 0.55 : 0;
    const sprintPumpY = Math.abs(Math.sin(this.bobPhase * 0.5)) * 0.016 * this.sprintBlend;
    const sprintPumpX = Math.cos(this.bobPhase * 0.5) * 0.02 * this.sprintBlend;

    const rightX =
      (this.stance === 'dual'
        ? 0.2 - this.sprintBlend * 0.03 - this.slideBlend * 0.028
        : THREE.MathUtils.lerp(0.175, 0.0, this.adsAmount) -
          this.sprintBlend * 0.052 -
          this.slideBlend * 0.048 +
          inspX) +
      hideRight * 0.16 +
      sprintPumpX;

    const rightY =
      THREE.MathUtils.lerp(-0.132, -0.079, this.adsAmount) +
      this.sprintBlend * 0.032 -
      this.slideBlend * 0.022 -
      this.crouchBlend * 0.01 * (1 - this.adsAmount) +
      sprintPumpY +
      inspY -
      hideRight * 0.28 -
      drawCurve * 0.24 +
      this.vertOffset;

    const rightZ =
      THREE.MathUtils.lerp(-0.4, -0.355, this.adsAmount) +
      this.sprintBlend * 0.03 +
      this.crouchBlend * 0.014 * (1 - this.adsAmount) +
      inspZ +
      this.rightRev.recoilPos;

    this.rightRev.group.position.set(
      rightX + bobX + this.swayX + adsBreathX,
      rightY - bobY + this.swayY + adsBreathY,
      rightZ,
    );

    const idlePitch = (this.fanning ? -0.04 : 0.015) * (1 - this.adsAmount);
    this.rightRev.group.rotation.set(
      this.rightRev.recoilPitch -
        reloadTilt * 0.42 -
        drawCurve * 0.85 +
        idlePitch +
        this.sprintBlend * (this.stance === 'dual' ? 0.42 : 0.58) -
        this.slideBlend * 0.05 +
        inspRotX,
      0.05 * (1 - this.adsAmount) +
        this.swayX * (1.35 - this.adsAmount * 1.05) +
        this.sprintBlend * (this.stance === 'dual' ? 0.26 : 0.42) +
        inspRotY,
      this.rightRev.recoilRoll +
        reloadTilt * 0.5 -
        reloadFlick -
        this.strafeLean * 0.075 * (1 - this.adsAmount * 0.8) -
        this.leanBlend * 0.16 +
        this.sprintBlend * 0.34 +
        this.slideBlend * 0.72 +
        this.crouchBlend * 0.06 * (1 - this.adsAmount) +
        inspRotZ +
        (this.fanning && this.stance === 'revolver' ? 0.26 : this.stance === 'dual' ? -0.07 : 0),
    );
    this.rightRev.spinPivot.rotation.x = flourishX + inspSpinX + drawCurve * Math.PI * 1.1;

    // Left Revolver (Dual stance)
    const showLeft = this.stance === 'dual' && this.sabreActionTimer <= 0;
    const targetLeftY = showLeft
      ? -0.132 +
        this.sprintBlend * 0.03 -
        this.slideBlend * 0.02 -
        this.crouchBlend * 0.01 +
        sprintPumpY +
        inspY -
        bobY +
        this.swayY +
        this.vertOffset -
        drawCurve * 0.24
      : -0.78;
    this.leftRev.group.position.set(
      -0.2 + this.sprintBlend * 0.03 + this.slideBlend * 0.028 - inspX * 0.8 - bobX - sprintPumpX + this.swayX,
      THREE.MathUtils.lerp(this.leftRev.group.position.y, targetLeftY, Math.min(1, dt * 15)),
      -0.4 + this.sprintBlend * 0.028 + inspZ + this.leftRev.recoilPos,
    );
    this.leftRev.group.rotation.set(
      this.leftRev.recoilPitch - reloadTilt * 0.42 - drawCurve * 0.85 + 0.015 + this.sprintBlend * 0.42 + inspRotX,
      -0.05 + this.swayX * 1.35 - this.sprintBlend * 0.26 - inspRotY,
      this.leftRev.recoilRoll -
        reloadTilt * 0.5 +
        reloadFlick -
        this.strafeLean * 0.075 -
        this.leanBlend * 0.16 -
        this.sprintBlend * 0.32 -
        this.slideBlend * 0.62 -
        inspRotZ +
        0.07,
    );
    this.leftRev.spinPivot.rotation.x = flourishX + inspSpinX + drawCurve * Math.PI * 1.1;
    this.leftRev.group.visible = showLeft || this.leftRev.group.position.y > -0.68;

    // Cold-Steel Sabre Animation (Quick-Melee Slash / Parry / Sabre Stance)
    if (this.sabreActionTimer > 0) {
      this.sabreActionTimer = Math.max(0, this.sabreActionTimer - dt);
      const p = 1 - this.sabreActionTimer / this.sabreActionDuration;
      this.sabreGroup.visible = true;

      if (this.sabreAction === 'slashL' || this.sabreAction === 'slashR') {
        const dir = this.sabreAction === 'slashL' ? 1 : -1;
        const swing = Math.sin(p * Math.PI);
        const sweep = THREE.MathUtils.lerp(-0.56 * dir, 0.54 * dir, Math.min(1, p * 1.35));
        this.sabreGroup.position.set(sweep, -0.14 + swing * 0.12, -0.36 - swing * 0.16);
        this.sabreGroup.rotation.set(-0.32 + swing * 0.42, -sweep * 1.7, dir * (0.95 - p * 1.65));
      } else if (this.sabreAction === 'parry') {
        const ease = p < 0.25 ? p / 0.25 : p > 0.78 ? (1 - p) / 0.22 : 1;
        this.sabreGroup.position.set(
          THREE.MathUtils.lerp(-0.44, -0.05, ease),
          THREE.MathUtils.lerp(-0.42, -0.07, ease),
          -0.38,
        );
        this.sabreGroup.rotation.set(0.16, 0.52 * ease, 1.05 * ease);
      } else if (this.sabreAction === 'parrySuccess') {
        const recoil = Math.sin(p * Math.PI);
        this.sabreGroup.position.set(-0.08 - recoil * 0.14, -0.05 + recoil * 0.12, -0.35 + recoil * 0.08);
        this.sabreGroup.rotation.set(0.24 + recoil * 0.32, 0.62, 1.12 - recoil * 0.52);
      }

      if (this.sabreActionTimer <= 0) this.sabreAction = 'none';
    } else if (this.stance === 'sabre') {
      this.sabreGroup.visible = true;
      if (this.inspecting) {
        const p = 1 - this.inspectTimer / this.inspectDuration;
        const arc = Math.sin(p * Math.PI);
        const tilt = Math.sin(p * Math.PI * 2) * 0.32;
        this.sabreGroup.position.lerp(new THREE.Vector3(-0.08 + arc * 0.14, -0.08 + arc * 0.05, -0.4), Math.min(1, dt * 10));
        this.sabreGroup.rotation.set(0.06 + tilt * 0.4, 1.15 * arc + 0.3 * (1 - arc), 1.08 * arc + tilt);
      } else {
        this.sabreGroup.position.lerp(
          new THREE.Vector3(
            -0.17 - bobX + this.swayX - this.sprintBlend * 0.05 + this.slideBlend * 0.06,
            -0.19 - bobY + this.swayY + this.vertOffset - drawCurve * 0.28 + this.sprintBlend * 0.03,
            -0.42 + this.sprintBlend * 0.04,
          ),
          Math.min(1, dt * 13),
        );
        this.sabreGroup.rotation.x = THREE.MathUtils.lerp(
          this.sabreGroup.rotation.x,
          0.2 - drawCurve * 0.8 + this.sprintBlend * 0.26 - this.slideBlend * 0.22,
          Math.min(1, dt * 12),
        );
        this.sabreGroup.rotation.y = THREE.MathUtils.lerp(
          this.sabreGroup.rotation.y,
          0.3 + this.swayX - this.sprintBlend * 0.2,
          Math.min(1, dt * 12),
        );
        this.sabreGroup.rotation.z = THREE.MathUtils.lerp(
          this.sabreGroup.rotation.z,
          0.16 - this.strafeLean * 0.08 - this.leanBlend * 0.16 + this.sprintBlend * 0.34 + this.slideBlend * 0.48,
          Math.min(1, dt * 12),
        );
      }
    } else {
      this.sabreGroup.position.lerp(new THREE.Vector3(-0.56, -1.2, -0.32), Math.min(1, dt * 16));
      if (this.sabreGroup.position.y < -0.9) this.sabreGroup.visible = false;
    }
  }
}
