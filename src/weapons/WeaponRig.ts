import * as THREE from 'three';
import { ProceduralTextureSet } from '../engine/ProceduralTextures';
import { WeaponStance } from '../types';

export interface RevolverFireResult {
  fired: boolean;
  overcharged: boolean;
  muzzleWorldPos: THREE.Vector3;
  spread: number;
  damageMultiplier: number;
  staggerMultiplier: number;
  fanning: boolean;
  hand: 'right' | 'left';
}

export interface TacticalPoseState {
  sprinting: boolean;
  crouching: boolean;
  sliding: boolean;
  steadyBreath: boolean;
}

export type WeaponReloadStage = 'open' | 'eject' | 'insert' | 'close';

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
  silverVeinMat: THREE.MeshStandardMaterial;
  chamberShells: THREE.Mesh[];
  // Spring-damper ballistic recoil physics!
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

function createStarMuzzleTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;

  ctx.clearRect(0, 0, size, size);

  // Hot plasma core glow
  const core = ctx.createRadialGradient(cx, cx, 3, cx, cx, cx * 0.92);
  core.addColorStop(0, 'rgba(255, 255, 255, 1)');
  core.addColorStop(0.18, 'rgba(255, 240, 190, 0.96)');
  core.addColorStop(0.45, 'rgba(255, 172, 78, 0.45)');
  core.addColorStop(1, 'rgba(255, 110, 30, 0)');
  ctx.fillStyle = core;
  ctx.fillRect(0, 0, size, size);

  // 8 razor-sharp volumetric muzzle blast spikes
  ctx.save();
  ctx.translate(cx, cx);
  for (let i = 0; i < 8; i++) {
    ctx.rotate(Math.PI / 4);
    const rayLen = i % 2 === 0 ? cx * 0.96 : cx * 0.68;
    const rayW = i % 2 === 0 ? 11 : 7;
    const grad = ctx.createLinearGradient(0, -rayLen, 0, rayLen);
    grad.addColorStop(0, 'rgba(255, 180, 90, 0)');
    grad.addColorStop(0.42, 'rgba(255, 244, 210, 0.9)');
    grad.addColorStop(0.5, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.58, 'rgba(255, 244, 210, 0.9)');
    grad.addColorStop(1, 'rgba(255, 180, 90, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, -rayLen);
    ctx.lineTo(rayW, 0);
    ctx.lineTo(0, rayLen);
    ctx.lineTo(-rayW, 0);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds an anatomically sculpted Victorian detective leather-gloved hand:
 * contoured palm, 3 individually articulated curled grip fingers, articulated trigger finger,
 * articulated hammer-cocking thumb, pleated LatheGeometry silk lace cuff, and gold-buttoned coat forearm!
 */
function buildSculptedGlovedHand(
  handSide: 1 | -1, // 1 = right hand, -1 = left hand
  gloveMat: THREE.Material,
  silkMat: THREE.Material,
  coatMat: THREE.Material,
  goldMat: THREE.Material,
): { group: THREE.Group; thumbPivot: THREE.Group; indexFingerPivot: THREE.Group } {
  const g = new THREE.Group();

  // Contoured tapered leather palm + backhand ridge
  const palm = new THREE.Mesh(new THREE.SphereGeometry(0.044, 12, 10), gloveMat);
  palm.scale.set(0.84, 1.18, 1.15);
  palm.position.set(handSide * 0.008, -0.075, 0.105);
  palm.rotation.x = 0.34;
  g.add(palm);

  const knuckleBridge = new THREE.Mesh(new THREE.CapsuleGeometry(0.017, 0.056, 4, 8), gloveMat);
  knuckleBridge.rotation.x = 0.25;
  knuckleBridge.position.set(handSide * 0.024, -0.078, 0.078);
  g.add(knuckleBridge);

  // 3 individually sculpted curled fingers (middle, ring, pinky) wrapping around the walnut grip!
  for (let f = 0; f < 3; f++) {
    const fy = -0.068 - f * 0.023;
    const fz = 0.072 + f * 0.011;
    const radius = 0.0105 - f * 0.001;

    // Proximal phalanx along side of grip
    const prox = new THREE.Mesh(new THREE.CapsuleGeometry(radius, 0.028, 4, 8), gloveMat);
    prox.rotation.x = Math.PI / 2 - 0.12;
    prox.rotation.z = handSide * 0.22;
    prox.position.set(handSide * 0.026, fy, fz - 0.015);
    g.add(prox);

    // Distal curled phalanx wrapping front of walnut grip
    const dist = new THREE.Mesh(new THREE.CapsuleGeometry(radius * 0.92, 0.026, 4, 8), gloveMat);
    dist.rotation.z = Math.PI / 2;
    dist.position.set(handSide * 0.002, fy - 0.003, fz - 0.032);
    g.add(dist);
  }

  // Articulated Trigger Finger (pivots inward when firing!)
  const indexFingerPivot = new THREE.Group();
  indexFingerPivot.position.set(handSide * 0.028, -0.038, 0.068);
  g.add(indexFingerPivot);

  const idxProx = new THREE.Mesh(new THREE.CapsuleGeometry(0.01, 0.032, 4, 8), gloveMat);
  idxProx.rotation.x = Math.PI / 2 - 0.12;
  idxProx.position.set(0, -0.003, -0.022);
  indexFingerPivot.add(idxProx);

  const idxTip = new THREE.Mesh(new THREE.CapsuleGeometry(0.009, 0.022, 4, 8), gloveMat);
  idxTip.rotation.z = handSide * 1.15;
  idxTip.position.set(-handSide * 0.014, -0.006, -0.044);
  indexFingerPivot.add(idxTip);

  // Articulated Hammer-Cocking Thumb (reaches up onto the curved gold spur hammer on every shot!)
  const thumbPivot = new THREE.Group();
  thumbPivot.position.set(-handSide * 0.02, -0.035, 0.095);
  g.add(thumbPivot);

  const thumbBase = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.032, 4, 8), gloveMat);
  thumbBase.rotation.x = -0.58;
  thumbBase.rotation.z = -handSide * 0.28;
  thumbBase.position.set(handSide * 0.006, 0.022, -0.012);
  thumbPivot.add(thumbBase);

  const thumbTip = new THREE.Mesh(new THREE.CapsuleGeometry(0.0105, 0.022, 4, 8), gloveMat);
  thumbTip.rotation.x = -1.05;
  thumbTip.position.set(handSide * 0.012, 0.045, -0.026);
  thumbPivot.add(thumbTip);

  // Sculpted Wrist + Flared Pleated Victorian Silk Lace Ruffle (LatheGeometry!)
  const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.038, 0.055, 12), gloveMat);
  wrist.rotation.x = Math.PI / 2 - 0.18;
  wrist.position.set(handSide * 0.012, -0.1, 0.135);
  g.add(wrist);

  const ruffleProfile = [
    new THREE.Vector2(0.038, -0.018),
    new THREE.Vector2(0.054, -0.006),
    new THREE.Vector2(0.046, 0.006),
    new THREE.Vector2(0.056, 0.018),
    new THREE.Vector2(0.044, 0.026),
  ];
  const silkRuffle = new THREE.Mesh(new THREE.LatheGeometry(ruffleProfile, 16), silkMat);
  silkRuffle.rotation.x = Math.PI / 2 - 0.16;
  silkRuffle.position.set(handSide * 0.015, -0.112, 0.152);
  g.add(silkRuffle);

  // Tailored Navy Victorian Coat Sleeve + Gold Brocade Cuff Band & Brass Sleeve Buttons
  const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.062, 0.29, 14), coatMat);
  forearm.rotation.x = Math.PI / 2 - 0.16;
  forearm.position.set(handSide * 0.022, -0.14, 0.285);
  g.add(forearm);

  const cuffGold = new THREE.Mesh(new THREE.TorusGeometry(0.051, 0.007, 8, 18), goldMat);
  cuffGold.position.set(handSide * 0.016, -0.118, 0.17);
  cuffGold.rotation.x = 0.16;
  g.add(cuffGold);

  for (let b = 0; b < 3; b++) {
    const btn = new THREE.Mesh(new THREE.SphereGeometry(0.006, 6, 6), goldMat);
    btn.position.set(handSide * 0.064, -0.12 - b * 0.005, 0.185 + b * 0.026);
    g.add(btn);
  }

  return { group: g, thumbPivot, indexFingerPivot };
}

export class WeaponRig {
  public readonly root = new THREE.Group();

  private rightRev!: RevolverAssembly;
  private leftRev!: RevolverAssembly;
  private fanHand = new THREE.Group();
  private speedloaderHand = new THREE.Group();
  private speedloaderRoundsMat!: THREE.MeshStandardMaterial;
  private readonly muzzleTex = createStarMuzzleTexture();

  private sabreGroup = new THREE.Group();
  private sabreBladeGlowMat!: THREE.MeshStandardMaterial;

  public stance: WeaponStance = 'revolver';
  public singleAmmo = 6;
  public singleOvercharged = 0;
  public dualAmmo = 12;
  public dualOvercharged = 0;
  private dualNextLeft = false;

  private fireCooldown = 0;
  private flourishTimer = 0;
  private drawTimer = 0;

  // CoD MW2019 Multi-Stage Tactical Weapon Inspect
  public inspecting = false;
  private inspectTimer = 0;
  private inspectDuration = 2.35;
  private inspectFoleyOpened = false;
  private inspectFoleySpun = false;
  private inspectFoleyClosed = false;

  // CoD Barrel Heat (feeds hot-barrel rising smoke wisps after firing!)
  public barrelHeat = 0;
  private lastFiredHand: 'right' | 'left' = 'right';

  public fanning = false;
  private fanShotTimer = 0;

  public reloading = false;
  public reloadProgress = 0;
  public readonly reloadDuration = 1.45;
  public readonly reloadSweetStart = 0.44;
  public readonly reloadSweetEnd = 0.64;
  public reloadLockedOut = false;
  private casingsEjectedThisReload = false;
  private reloadStageOpenFired = false;
  private reloadStageInsertFired = false;
  private reloadStageCloseFired = false;
  private reloadAmmoSeated = false;

  public adsAmount = 0;
  public aiming = false;
  private adsBreathTime = 0;

  // CoD Tactical Movement State (High-Port Sprint, 42-deg Slide Tac-Stance, Crouch, Steady Breath)
  private tacticalState: TacticalPoseState = {
    sprinting: false,
    crouching: false,
    sliding: false,
    steadyBreath: false,
  };
  private sprintBlend = 0;
  private crouchBlend = 0;
  private slideBlend = 0;
  private steadyBreathBlend = 0;

  private sabreAction: 'none' | 'slashL' | 'slashR' | 'slashWave' | 'parry' | 'parrySuccess' | 'execute' = 'none';
  private sabreActionTimer = 0;
  private sabreActionDuration = 0.34;
  public sabreComboStep = 0;
  private sabreComboResetTimer = 0;
  public parryActiveTimer = 0;
  public parryCooldown = 0;
  public readonly maxParryCooldown = 0.65;

  // Dynamic FP locomotion inertia (look sway, strafe bank, jump/landing spring!)
  private swayX = 0;
  private swayY = 0;
  private strafeLean = 0;
  private targetStrafeLean = 0;
  private vertOffset = 0;
  private vertVel = 0;
  private bobPhase = 0;

  constructor(private readonly camera: THREE.Camera, private readonly textures: ProceduralTextureSet) {
    this.rightRev = this.buildSculptedRevolver('silver');
    this.leftRev = this.buildSculptedRevolver('obsidian');
    this.buildFanAndSpeedloaderHands();
    this.buildSculptedNocturneSabre();

    this.rightRev.group.position.set(0.185, -0.142, -0.42);
    this.leftRev.group.position.set(-0.215, -0.65, -0.42);
    this.leftRev.group.visible = false;

    this.root.add(this.rightRev.group);
    this.root.add(this.leftRev.group);
    this.root.add(this.sabreGroup);
    this.camera.add(this.root);
    this.updateShellVisuals();
  }

  public get maxAmmo(): number {
    return this.stance === 'dual' ? 12 : 6;
  }

  public get ammo(): number {
    return this.stance === 'dual' ? this.dualAmmo : this.singleAmmo;
  }

  public set ammo(val: number) {
    if (this.stance === 'dual') this.dualAmmo = val;
    else this.singleAmmo = val;
    this.updateShellVisuals();
  }

  public get overchargedRounds(): number {
    return this.stance === 'dual' ? this.dualOvercharged : this.singleOvercharged;
  }

  public set overchargedRounds(val: number) {
    if (this.stance === 'dual') this.dualOvercharged = val;
    else this.singleOvercharged = val;
    this.updateShellVisuals();
  }

  public resetAllAmmo(): void {
    this.singleAmmo = 6;
    this.singleOvercharged = 0;
    this.dualAmmo = 12;
    this.dualOvercharged = 0;
    this.reloading = false;
    this.reloadProgress = 0;
    this.reloadAmmoSeated = false;
    this.fanning = false;
    this.aiming = false;
    this.inspecting = false;
    this.inspectTimer = 0;
    this.barrelHeat = 0;
    this.sabreComboStep = 0;
    this.drawTimer = 0.36;
    this.updateShellVisuals();
  }

  /**
   * Feeds CoD tactical locomotion state (High-Port sprint, crouch, 42-deg slide Tac-Stance, ADS steady breath).
   */
  public setTacticalState(next: TacticalPoseState): void {
    this.tacticalState = next;
    if (next.sprinting || next.sliding) {
      this.inspecting = false;
      this.inspectTimer = 0;
    }
  }

  /**
   * Returns world-space muzzle tip of the active (or most recently fired) revolver for hot-barrel gunsmoke.
   */
  public getActiveMuzzleWorldPos(out = new THREE.Vector3()): THREE.Vector3 {
    const rev = this.stance === 'dual' && this.lastFiredHand === 'left' ? this.leftRev : this.rightRev;
    rev.muzzleMarker.getWorldPosition(out);
    return out;
  }

  /**
   * Feeds lateral strafe input (-1..+1) and vertical velocity so weapons tilt and lag organically with movement!
   */
  public setMovementMotion(strafeInput: number, verticalVel: number): void {
    this.targetStrafeLean = THREE.MathUtils.clamp(strafeInput, -1, 1);
    const airLag = THREE.MathUtils.clamp(-verticalVel * 0.0022, -0.025, 0.025);
    this.vertVel += (airLag - this.vertOffset) * 0.12;
  }

  /**
   * Triggers a crisp downward suspension dip when landing from a jump or dashing!
   */
  public triggerLandImpulse(strength = 0.045): void {
    this.vertVel -= strength * 7.5;
  }

  private buildSculptedRevolver(theme: 'silver' | 'obsidian'): RevolverAssembly {
    const isObsidian = theme === 'obsidian';
    const group = new THREE.Group();
    const spinPivot = new THREE.Group();
    const cylinderSwingPivot = new THREE.Group();
    const cylinderDrum = new THREE.Group();
    const hammerPivot = new THREE.Group();
    const triggerPivot = new THREE.Group();
    const muzzleMarker = new THREE.Object3D();
    const chamberShells: THREE.Mesh[] = [];

    const bodyMat = new THREE.MeshStandardMaterial({
      map: this.textures.silverFiligree,
      normalMap: this.textures.silverFiligreeNormal,
      normalScale: new THREE.Vector2(1.25, 1.25),
      color: isObsidian ? 0x222938 : 0x9aaac0,
      roughness: isObsidian ? 0.2 : 0.22,
      metalness: 0.94,
      envMapIntensity: isObsidian ? 1.65 : 1.12,
    });

    const darkSteelMat = new THREE.MeshStandardMaterial({
      color: isObsidian ? 0x10141e : 0x212a3a,
      roughness: 0.24,
      metalness: 0.92,
      envMapIntensity: 1.45,
    });

    const goldMat = new THREE.MeshStandardMaterial({
      color: isObsidian ? 0xf2c262 : 0xe2bc6e,
      roughness: 0.16,
      metalness: 0.97,
      envMapIntensity: 1.85,
    });

    const walnutMat = new THREE.MeshStandardMaterial({
      map: this.textures.walnutWood,
      normalMap: this.textures.walnutNormal,
      normalScale: new THREE.Vector2(1.4, 1.4),
      color: isObsidian ? 0x451b26 : 0x7a482d,
      roughness: 0.52,
      metalness: 0.12,
      envMapIntensity: 0.85,
    });

    const silverVeinMat = new THREE.MeshStandardMaterial({
      color: isObsidian ? 0xffd584 : 0x9ee8ff,
      emissive: isObsidian ? 0xffa634 : 0x5ccaff,
      emissiveIntensity: 1.4,
      roughness: 0.12,
      metalness: 0.6,
    });

    const rearTritiumMat = new THREE.MeshBasicMaterial({
      color: isObsidian ? 0xffcf7a : 0xd8f3ff,
    });
    const frontTritiumMat = new THREE.MeshBasicMaterial({
      color: isObsidian ? 0xffe49e : 0x7ef2ff,
    });

    const gloveMat = new THREE.MeshStandardMaterial({
      color: 0x19171e,
      roughness: 0.54,
      metalness: 0.14,
      envMapIntensity: 0.78,
    });

    const coatCuffMat = new THREE.MeshStandardMaterial({
      color: 0x131d2f,
      roughness: 0.6,
      metalness: 0.14,
    });

    const silkTrimMat = new THREE.MeshStandardMaterial({
      color: 0xeae5dc,
      roughness: 0.7,
      metalness: 0.04,
    });

    group.add(spinPivot);

    // 1. Beveled Sculpted Revolver Frame Profile
    const frameShape = new THREE.Shape();
    frameShape.moveTo(-0.085, -0.025);
    frameShape.lineTo(0.068, -0.025);
    frameShape.quadraticCurveTo(0.095, -0.02, 0.088, 0.032);
    frameShape.quadraticCurveTo(0.078, 0.072, 0.042, 0.078);
    frameShape.lineTo(-0.088, 0.078);
    frameShape.lineTo(-0.088, 0.064);
    frameShape.lineTo(0.035, 0.064);
    frameShape.lineTo(0.035, -0.008);
    frameShape.lineTo(-0.075, -0.008);
    frameShape.closePath();

    const frameGeo = new THREE.ExtrudeGeometry(frameShape, {
      depth: 0.036,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.005,
      bevelSegments: 3,
    });
    frameGeo.translate(0, 0, -0.018);
    frameGeo.rotateY(-Math.PI / 2);
    spinPivot.add(new THREE.Mesh(frameGeo, bodyMat));

    for (const side of [-1, 1]) {
      const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.004, 16), goldMat);
      plate.rotation.z = Math.PI / 2;
      plate.position.set(side * 0.024, 0.014, 0.042);
      spinPivot.add(plate);
    }

    // Precision Rear U-Notch Sight Posts + Luminous Tritium Night-Sight Dots (CoD 3D ADS!)
    for (const sx of [-0.0155, 0.0155]) {
      const rearNotch = new THREE.Mesh(new THREE.BoxGeometry(0.0055, 0.016, 0.014), goldMat);
      rearNotch.position.set(sx, 0.089, 0.046);
      spinPivot.add(rearNotch);

      const rearDot = new THREE.Mesh(new THREE.SphereGeometry(0.0021, 8, 8), rearTritiumMat);
      rearDot.position.set(sx, 0.094, 0.0535);
      spinPivot.add(rearDot);
    }

    // 2. Sculpted Octagonal Tapered Barrel + Ventilated Top Sighting Rib
    const barrelLen = isObsidian ? 0.255 : 0.285;
    const barrelCenterZ = -0.082 - barrelLen * 0.5;
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.024, barrelLen, 8), bodyMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.049, barrelCenterZ);
    spinPivot.add(barrel);

    const ribTop = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.007, barrelLen - 0.015), darkSteelMat);
    ribTop.position.set(0, 0.075, barrelCenterZ);
    spinPivot.add(ribTop);

    for (let v = 0; v < 5; v++) {
      const vz = -0.105 - v * ((barrelLen - 0.04) / 4.5);
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.012, 0.012), goldMat);
      pillar.position.set(0, 0.068, vz);
      spinPivot.add(pillar);
    }

    const lug = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.024, barrelLen * 0.88), darkSteelMat);
    lug.position.set(0, 0.024, barrelCenterZ + 0.012);
    spinPivot.add(lug);

    const ejectorRod = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0055, barrelLen * 0.72, 10), goldMat);
    ejectorRod.rotation.x = Math.PI / 2;
    ejectorRod.position.set(0, 0.016, barrelCenterZ + 0.025);
    spinPivot.add(ejectorRod);

    for (const side of [-1, 1]) {
      const vein = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.0065, barrelLen * 0.82), silverVeinMat);
      vein.position.set(side * 0.021, 0.045, barrelCenterZ);
      spinPivot.add(vein);
    }

    const muzzleZ = -0.082 - barrelLen;
    const crownBand = new THREE.Mesh(new THREE.CylinderGeometry(0.0235, 0.0235, 0.022, 12), goldMat);
    crownBand.rotation.x = Math.PI / 2;
    crownBand.position.set(0, 0.049, muzzleZ + 0.018);
    spinPivot.add(crownBand);

    const frontSight = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.025, 0.022), goldMat);
    frontSight.position.set(0, 0.088, muzzleZ + 0.022);
    spinPivot.add(frontSight);

    // Bright Silverium Tritium Front Target Bead aligned dead-center at y=0.096 in ADS!
    const frontDot = new THREE.Mesh(new THREE.SphereGeometry(0.0028, 8, 8), frontTritiumMat);
    frontDot.position.set(0, 0.096, muzzleZ + 0.0345);
    spinPivot.add(frontDot);

    const bore = new THREE.Mesh(
      new THREE.CylinderGeometry(0.01, 0.01, 0.02, 12),
      new THREE.MeshBasicMaterial({ color: 0x040507 }),
    );
    bore.rotation.x = Math.PI / 2;
    bore.position.set(0, 0.049, muzzleZ + 0.004);
    spinPivot.add(bore);

    // Volumetric 3-Plane Crossed Star Muzzle Flash + Cylinder-Barrel Gap Flash Ring!
    muzzleMarker.position.set(0, 0.049, muzzleZ - 0.03);
    spinPivot.add(muzzleMarker);

    const muzzleFlashMat = new THREE.MeshBasicMaterial({
      map: this.muzzleTex,
      color: isObsidian ? 0xffcb78 : 0xffdd94,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const muzzleFlashGroup = new THREE.Group();
    muzzleFlashGroup.position.set(0, 0.049, muzzleZ - 0.025);
    const fFront = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.32), muzzleFlashMat);
    const fSide1 = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.16), muzzleFlashMat);
    fSide1.rotation.y = Math.PI / 2;
    fSide1.position.z = -0.14;
    const fSide2 = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.16), muzzleFlashMat);
    fSide2.rotation.x = Math.PI / 2;
    fSide2.rotation.z = Math.PI / 2;
    fSide2.position.z = -0.14;
    muzzleFlashGroup.add(fFront, fSide1, fSide2);
    muzzleFlashGroup.visible = false;
    spinPivot.add(muzzleFlashGroup);

    // Authentic Revolver Cylinder-Gap Side Blast Ring!
    const gapFlashMat = new THREE.MeshBasicMaterial({
      map: this.muzzleTex,
      color: 0xffc878,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const gapFlashMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.16), gapFlashMat);
    gapFlashMesh.position.set(0, 0.048, -0.075);
    gapFlashMesh.visible = false;
    spinPivot.add(gapFlashMesh);

    // 3. Swing-out Scalloped 6-Chamber Rotating Fluted Cylinder
    const swingDir = isObsidian ? 1 : -1;
    cylinderSwingPivot.position.set(swingDir * 0.026, 0.004, -0.024);
    spinPivot.add(cylinderSwingPivot);

    cylinderDrum.position.set(-swingDir * 0.026, 0.032, 0);
    cylinderSwingPivot.add(cylinderDrum);

    const cylCore = new THREE.Mesh(new THREE.CylinderGeometry(0.039, 0.039, 0.096, 24), bodyMat);
    cylCore.rotation.x = Math.PI / 2;
    cylinderDrum.add(cylCore);

    for (const cz of [-0.043, 0.043]) {
      const cRing = new THREE.Mesh(new THREE.TorusGeometry(0.0385, 0.0028, 6, 24), goldMat);
      cRing.position.z = cz;
      cylinderDrum.add(cRing);
    }

    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const flute = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0055, 0.076, 8), darkSteelMat);
      flute.rotation.x = Math.PI / 2;
      flute.position.set(Math.cos(a + Math.PI / 6) * 0.0375, Math.sin(a + Math.PI / 6) * 0.0375, 0);
      cylinderDrum.add(flute);

      const shell = new THREE.Mesh(
        new THREE.CylinderGeometry(0.0085, 0.0085, 0.012, 10),
        new THREE.MeshStandardMaterial({
          color: 0xe6bf68,
          emissive: 0x000000,
          emissiveIntensity: 0,
          roughness: 0.2,
          metalness: 0.94,
        }),
      );
      shell.rotation.x = Math.PI / 2;
      shell.position.set(Math.cos(a) * 0.0225, Math.sin(a) * 0.0225, 0.048);
      cylinderDrum.add(shell);
      chamberShells.push(shell);
    }

    // 4. Sculpted Low-Profile Single-Action Spur Hammer (sits cleanly below the 3D iron sight line!)
    hammerPivot.position.set(0, 0.042, 0.074);
    const hamShape = new THREE.Shape();
    hamShape.moveTo(-0.007, 0);
    hamShape.lineTo(0.007, 0);
    hamShape.quadraticCurveTo(0.015, 0.02, 0.026, 0.031);
    hamShape.lineTo(0.012, 0.035);
    hamShape.quadraticCurveTo(0.002, 0.022, -0.007, 0.018);
    hamShape.closePath();
    const hamGeo = new THREE.ExtrudeGeometry(hamShape, {
      depth: 0.01,
      bevelEnabled: true,
      bevelThickness: 0.002,
      bevelSize: 0.002,
      bevelSegments: 2,
    });
    hamGeo.translate(0, 0, -0.005);
    hamGeo.rotateY(-Math.PI / 2);
    hammerPivot.add(new THREE.Mesh(hamGeo, goldMat));
    spinPivot.add(hammerPivot);

    // 5. Ornate Curved Art Nouveau Trigger Guard & Articulated Trigger
    const guardCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.022, -0.046),
      new THREE.Vector3(0, -0.062, -0.028),
      new THREE.Vector3(0, -0.068, 0.014),
      new THREE.Vector3(0, -0.046, 0.044),
      new THREE.Vector3(0, -0.022, 0.048),
    ]);
    spinPivot.add(new THREE.Mesh(new THREE.TubeGeometry(guardCurve, 20, 0.0046, 8, false), goldMat));

    triggerPivot.position.set(0, -0.022, 0.014);
    const triggerBlade = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.028, 0.008), goldMat);
    triggerBlade.position.set(0, -0.016, 0);
    triggerBlade.rotation.x = 0.26;
    triggerPivot.add(triggerBlade);
    spinPivot.add(triggerPivot);

    // 6. Contoured Bird's-Head Checkered Walnut Grip
    const gripShape = new THREE.Shape();
    gripShape.moveTo(0.038, -0.012);
    gripShape.lineTo(0.088, -0.002);
    gripShape.quadraticCurveTo(0.128, -0.065, 0.138, -0.142);
    gripShape.quadraticCurveTo(0.112, -0.168, 0.072, -0.152);
    gripShape.quadraticCurveTo(0.062, -0.085, 0.038, -0.012);
    const gripGeo = new THREE.ExtrudeGeometry(gripShape, {
      depth: 0.034,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.005,
      bevelSegments: 3,
    });
    gripGeo.translate(0, 0, -0.017);
    gripGeo.rotateY(-Math.PI / 2);
    spinPivot.add(new THREE.Mesh(gripGeo, walnutMat));

    const buttCap = new THREE.Mesh(new THREE.SphereGeometry(0.024, 12, 10), goldMat);
    buttCap.scale.set(0.95, 0.55, 1.35);
    buttCap.position.set(0, -0.154, 0.105);
    spinPivot.add(buttCap);

    // 7. Anatomically Sculpted Multi-Fingered Detective Gloved Hand + Pleated Silk Cuff
    const handSide: 1 | -1 = isObsidian ? -1 : 1;
    const sculptedHand = buildSculptedGlovedHand(handSide, gloveMat, silkTrimMat, coatCuffMat, goldMat);
    spinPivot.add(sculptedHand.group);

    return {
      group,
      spinPivot,
      cylinderSwingPivot,
      cylinderDrum,
      hammerPivot,
      triggerPivot,
      thumbPivot: sculptedHand.thumbPivot,
      indexFingerPivot: sculptedHand.indexFingerPivot,
      muzzleMarker,
      muzzleFlashGroup,
      muzzleFlashMat,
      gapFlashMesh,
      gapFlashMat,
      silverVeinMat,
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

  private buildFanAndSpeedloaderHands(): void {
    const gloveMat = new THREE.MeshStandardMaterial({ color: 0x19171e, roughness: 0.54, metalness: 0.14 });
    const coatCuffMat = new THREE.MeshStandardMaterial({ color: 0x131d2f, roughness: 0.6, metalness: 0.14 });
    const silkMat = new THREE.MeshStandardMaterial({ color: 0xeae5dc, roughness: 0.7, metalness: 0.04 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xe2bc6e, roughness: 0.18, metalness: 0.95 });

    // Sculpted Fanning Off-Hand (open palm slapping hammer with 4 articulated fingers!)
    const fanPalm = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 8), gloveMat);
    fanPalm.scale.set(1.15, 0.36, 1.25);
    this.fanHand.add(fanPalm);
    for (let i = 0; i < 4; i++) {
      const f = new THREE.Mesh(new THREE.CapsuleGeometry(0.0085, 0.042, 4, 6), gloveMat);
      f.rotation.x = Math.PI / 2;
      f.position.set(-0.024 + i * 0.016, -0.004, -0.046);
      this.fanHand.add(f);
    }
    const fanRuffle = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.046, 0.025, 12), silkMat);
    fanRuffle.rotation.z = Math.PI / 2;
    fanRuffle.position.set(-0.055, -0.005, 0.035);
    const fanCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.052, 0.2, 12), coatCuffMat);
    fanCuff.rotation.z = Math.PI / 2;
    fanCuff.position.set(-0.155, -0.01, 0.04);
    this.fanHand.add(fanRuffle, fanCuff);
    this.fanHand.visible = false;
    this.rightRev.group.add(this.fanHand);

    // Sculpted Brass & Silverium 6-Round Speedloader Off-Hand for Active Reload!
    const slPalm = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), gloveMat);
    slPalm.scale.set(0.95, 0.9, 1.15);
    slPalm.position.set(-0.02, -0.01, 0.045);
    this.speedloaderHand.add(slPalm);

    const slCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.052, 0.22, 12), coatCuffMat);
    slCuff.rotation.x = Math.PI / 2;
    slCuff.position.set(-0.04, -0.04, 0.18);
    this.speedloaderHand.add(slCuff);

    const loaderBody = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.034, 0.038, 16), goldMat);
    loaderBody.rotation.x = Math.PI / 2;
    loaderBody.position.set(0, 0, -0.01);
    this.speedloaderHand.add(loaderBody);

    this.speedloaderRoundsMat = new THREE.MeshStandardMaterial({
      color: 0xe6bf68,
      emissive: 0x52c8ff,
      emissiveIntensity: 0.55,
      roughness: 0.2,
      metalness: 0.92,
    });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const cartridge = new THREE.Mesh(new THREE.CylinderGeometry(0.0068, 0.0075, 0.052, 8), this.speedloaderRoundsMat);
      cartridge.rotation.x = Math.PI / 2;
      cartridge.position.set(Math.cos(a) * 0.021, Math.sin(a) * 0.021, -0.045);
      this.speedloaderHand.add(cartridge);
    }

    this.speedloaderHand.visible = false;
    this.rightRev.spinPivot.add(this.speedloaderHand);
  }

  private buildSculptedNocturneSabre(): void {
    const bladeSilverMat = new THREE.MeshStandardMaterial({
      map: this.textures.silverFiligree,
      normalMap: this.textures.silverFiligreeNormal,
      normalScale: new THREE.Vector2(0.8, 0.8),
      color: 0xbacae0,
      roughness: 0.16,
      metalness: 0.96,
      envMapIntensity: 1.35,
    });

    this.sabreBladeGlowMat = new THREE.MeshStandardMaterial({
      color: 0xb0f0ff,
      emissive: 0x62d2ff,
      emissiveIntensity: 1.85,
      roughness: 0.08,
      metalness: 0.72,
    });

    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xe2bc6e,
      roughness: 0.18,
      metalness: 0.96,
      envMapIntensity: 1.85,
    });

    const gloveMat = new THREE.MeshStandardMaterial({ color: 0x19171e, roughness: 0.54, metalness: 0.14 });
    const coatCuffMat = new THREE.MeshStandardMaterial({ color: 0x131d2f, roughness: 0.6, metalness: 0.14 });
    const silkMat = new THREE.MeshStandardMaterial({ color: 0xeae5dc, roughness: 0.7, metalness: 0.04 });

    // Diamond cross-section extruded blade
    const bladeProfile = new THREE.Shape();
    bladeProfile.moveTo(0, 0.022);
    bladeProfile.lineTo(0.0085, 0);
    bladeProfile.lineTo(0, -0.018);
    bladeProfile.lineTo(-0.0085, 0);
    bladeProfile.closePath();

    const bladeGeo = new THREE.ExtrudeGeometry(bladeProfile, { depth: 0.92, bevelEnabled: false });
    bladeGeo.translate(0, 0, -0.97);
    this.sabreGroup.add(new THREE.Mesh(bladeGeo, bladeSilverMat));

    const edgeGlow = new THREE.Mesh(new THREE.BoxGeometry(0.0045, 0.01, 0.9), this.sabreBladeGlowMat);
    edgeGlow.position.set(0, 0.022, -0.52);
    this.sabreGroup.add(edgeGlow);

    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.18, 4), bladeSilverMat);
    tip.rotation.x = -Math.PI / 2;
    tip.rotation.z = Math.PI / 4;
    tip.position.set(0, 0.002, -1.06);
    this.sabreGroup.add(tip);

    // 3-Strand Art Nouveau Swept-Hilt Basket Guard
    const guardCurves = [
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.07, -0.055),
        new THREE.Vector3(0.055, 0.025, -0.025),
        new THREE.Vector3(0.045, -0.045, 0.05),
        new THREE.Vector3(0, -0.025, 0.11),
      ]),
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.07, -0.055),
        new THREE.Vector3(-0.055, 0.025, -0.025),
        new THREE.Vector3(-0.045, -0.045, 0.05),
        new THREE.Vector3(0, -0.025, 0.11),
      ]),
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, -0.075, -0.055),
        new THREE.Vector3(0, -0.095, 0.03),
        new THREE.Vector3(0, -0.025, 0.115),
      ]),
    ];
    for (const c of guardCurves) {
      this.sabreGroup.add(new THREE.Mesh(new THREE.TubeGeometry(c, 18, 0.006, 8, false), goldMat));
    }

    const crossQuillon = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.16, 10), goldMat);
    crossQuillon.position.set(0, 0, -0.055);
    this.sabreGroup.add(crossQuillon);

    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.018, 0.16, 12), gloveMat);
    handle.rotation.x = Math.PI / 2;
    handle.position.set(0, 0, 0.03);
    this.sabreGroup.add(handle);

    const pommel = new THREE.Mesh(new THREE.OctahedronGeometry(0.026, 0), goldMat);
    pommel.position.set(0, 0, 0.12);
    this.sabreGroup.add(pommel);

    // Sculpted Gloved Hand gripping sabre hilt with curled fingers & silk cuff!
    const sabrePalm = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 8), gloveMat);
    sabrePalm.scale.set(0.85, 0.95, 1.25);
    sabrePalm.position.set(-0.005, -0.006, 0.035);
    this.sabreGroup.add(sabrePalm);

    for (let f = 0; f < 4; f++) {
      const fCurl = new THREE.Mesh(new THREE.CapsuleGeometry(0.009, 0.032, 4, 8), gloveMat);
      fCurl.rotation.z = Math.PI / 2;
      fCurl.position.set(0.008, -0.024, -0.004 + f * 0.022);
      this.sabreGroup.add(fCurl);
    }

    const sabreRuffle = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.052, 0.026, 14), silkMat);
    sabreRuffle.rotation.x = Math.PI / 2;
    sabreRuffle.position.set(-0.01, -0.018, 0.115);
    this.sabreGroup.add(sabreRuffle);

    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.056, 0.25, 12), coatCuffMat);
    sleeve.rotation.x = Math.PI / 2;
    sleeve.position.set(-0.02, -0.03, 0.22);
    this.sabreGroup.add(sleeve);

    const sleeveGold = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.007, 8, 16), goldMat);
    sleeveGold.position.set(-0.012, -0.02, 0.128);
    this.sabreGroup.add(sleeveGold);

    this.sabreGroup.position.set(-0.58, -1.25, -0.32);
    this.sabreGroup.visible = false;
  }

  public getCylinderAngleDeg(): number {
    return (this.rightRev.cylinderAngle * 180) / Math.PI;
  }

  public setStance(next: WeaponStance): void {
    if (this.stance === next) return;
    this.stance = next;
    this.aiming = false;
    this.fanning = false;
    this.reloading = false;
    this.reloadProgress = 0;
    this.reloadAmmoSeated = false;
    this.inspecting = false;
    this.inspectTimer = 0;
    this.fanHand.visible = false;
    this.speedloaderHand.visible = false;
    this.drawTimer = 0.34;
    this.updateShellVisuals();
  }

  public cycleStance(dir: number): void {
    const order: WeaponStance[] = ['revolver', 'dual', 'sabre'];
    const idx = order.indexOf(this.stance);
    const next = order[(idx + dir + order.length) % order.length];
    this.setStance(next);
  }

  public triggerFlourish(): void {
    if (this.reloading || this.fanning || this.stance === 'sabre') return;
    this.inspecting = false;
    this.inspectTimer = 0;
    this.flourishTimer = 0.56;
  }

  /**
   * Triggers MW2019-style multi-stage tactical weapon inspection (bound to I / T).
   */
  public triggerInspect(): boolean {
    if (this.reloading || this.fanning || this.aiming || this.sabreActionTimer > 0) return false;
    this.inspecting = true;
    this.inspectDuration = this.stance === 'sabre' ? 1.55 : 2.35;
    this.inspectTimer = this.inspectDuration;
    this.inspectFoleyOpened = false;
    this.inspectFoleySpun = false;
    this.inspectFoleyClosed = false;
    this.flourishTimer = 0;
    return true;
  }

  public cancelInspect(): void {
    this.inspecting = false;
    this.inspectTimer = 0;
  }

  public addLookSway(dx: number, dy: number): void {
    const adsDamp = 1 - this.adsAmount * 0.65;
    this.swayX = THREE.MathUtils.clamp(this.swayX - dx * 0.00024 * adsDamp, -0.046, 0.046);
    this.swayY = THREE.MathUtils.clamp(this.swayY + dy * 0.00024 * adsDamp, -0.038, 0.038);
  }

  private completeSeatedReloadForCancel(): void {
    this.reloading = false;
    this.reloadProgress = 0;
    this.reloadAmmoSeated = false;
    this.speedloaderHand.visible = false;
    if (this.stance === 'dual') {
      this.dualAmmo = 12;
      this.dualOvercharged = 0;
      this.leftRev.targetCylinderAngle += Math.PI;
      this.leftRev.recoilRollVel += 4.5;
    } else {
      this.singleAmmo = 6;
      this.singleOvercharged = 0;
    }
    this.rightRev.targetCylinderAngle += Math.PI;
    this.rightRev.recoilRollVel -= 4.5;
    this.updateShellVisuals();
  }

  private fireSingleAssembly(
    rev: RevolverAssembly,
    hand: 'right' | 'left',
    wasOvercharged: boolean,
    isFanShot: boolean,
    isDualMode: boolean,
  ): RevolverFireResult {
    this.inspecting = false;
    this.inspectTimer = 0;
    this.lastFiredHand = hand;
    this.barrelHeat = Math.min(1.45, this.barrelHeat + (isFanShot ? 0.28 : 0.38));

    // Punchy spring-damper ballistic recoil impulses (instant kickback + upward muzzle flip + torsional wrist roll!)
    const adsScale = this.adsAmount > 0.6 ? 0.54 : 1.0;
    const kickScale = isFanShot ? 1.24 : isDualMode ? 0.92 : 1.05;
    rev.recoilPosVel += 1.58 * kickScale * adsScale;
    rev.recoilPitchVel += 9.8 * kickScale * adsScale;
    rev.recoilRollVel += (hand === 'right' ? -1 : 1) * (3.2 + Math.random() * 1.5) * kickScale * (this.adsAmount > 0.6 ? 0.45 : 1);
    rev.triggerPull = 1.0;
    rev.thumbCockTimer = isFanShot ? 0.06 : 0.24;
    rev.hammerAngle = -0.82;
    rev.targetCylinderAngle += Math.PI / 3;
    rev.muzzleFlashTimer = 0.068;

    const flashColor = wasOvercharged ? 0x9ceeff : hand === 'left' ? 0xffb862 : 0xffd888;
    rev.muzzleFlashMat.color.setHex(flashColor);
    rev.muzzleFlashMat.opacity = 1;
    rev.muzzleFlashGroup.visible = true;
    rev.muzzleFlashGroup.rotation.z = Math.random() * Math.PI * 2;
    rev.muzzleFlashGroup.scale.setScalar(wasOvercharged ? 1.38 : 1.02 + Math.random() * 0.25);

    rev.gapFlashMat.color.setHex(flashColor);
    rev.gapFlashMat.opacity = 0.85;
    rev.gapFlashMesh.visible = true;
    rev.gapFlashMesh.rotation.z = Math.random() * Math.PI * 2;

    const muzzleWorldPos = new THREE.Vector3();
    rev.muzzleMarker.getWorldPosition(muzzleWorldPos);

    let spread = isFanShot
      ? 0.034
      : isDualMode
        ? 0.017
        : THREE.MathUtils.lerp(0.01, 0.0009, this.adsAmount);
    if (this.tacticalState.crouching) spread *= 0.65;
    if (this.tacticalState.sliding) spread *= 1.12;
    if (this.tacticalState.steadyBreath && this.adsAmount > 0.65) spread *= 0.35;

    return {
      fired: true,
      overcharged: wasOvercharged,
      muzzleWorldPos,
      spread,
      damageMultiplier:
        (wasOvercharged ? 1.62 : 1.0) *
        (isDualMode ? 0.82 : this.adsAmount > 0.7 ? 1.18 : 1.0) *
        (isFanShot ? 0.88 : 1.0),
      staggerMultiplier: wasOvercharged ? 1.75 : isDualMode ? 0.95 : 1.15,
      fanning: isFanShot,
      hand,
    };
  }

  public tryFireRevolver(isFanShot = false): RevolverFireResult {
    const emptyRes: RevolverFireResult = {
      fired: false,
      overcharged: false,
      muzzleWorldPos: new THREE.Vector3(),
      spread: 0,
      damageMultiplier: 1,
      staggerMultiplier: 1,
      fanning: isFanShot,
      hand: 'right',
    };

    // CoD Reload-Cancel: once cartridges are seated (>= 74%), firing snaps cylinder shut & fires immediately!
    if (this.reloading && this.reloadAmmoSeated) {
      this.completeSeatedReloadForCancel();
    }

    if (this.reloading || (!isFanShot && this.fireCooldown > 0) || this.ammo <= 0) {
      return emptyRes;
    }

    if (this.stance === 'dual') {
      this.dualAmmo--;
      const wasOver = this.dualOvercharged > 0;
      if (wasOver) this.dualOvercharged--;
      this.fireCooldown = isFanShot ? 0.078 : 0.145;
      const useLeft = this.dualNextLeft;
      this.dualNextLeft = !this.dualNextLeft;
      this.updateShellVisuals();
      return this.fireSingleAssembly(
        useLeft ? this.leftRev : this.rightRev,
        useLeft ? 'left' : 'right',
        wasOver,
        isFanShot,
        true,
      );
    }

    this.singleAmmo--;
    const wasOvercharged = this.singleOvercharged > 0;
    if (wasOvercharged) this.singleOvercharged--;
    this.fireCooldown = isFanShot ? 0.095 : this.adsAmount > 0.6 ? 0.24 : 0.27;
    this.updateShellVisuals();
    return this.fireSingleAssembly(this.rightRev, 'right', wasOvercharged, isFanShot, false);
  }

  public tryFireTwinSalvo(): RevolverFireResult[] {
    if (this.reloading && this.reloadAmmoSeated) {
      this.completeSeatedReloadForCancel();
    }
    if (this.stance !== 'dual' || this.reloading || this.fireCooldown > 0 || this.dualAmmo <= 0) {
      return [];
    }
    const shots: RevolverFireResult[] = [];
    const count = Math.min(2, this.dualAmmo);
    this.fireCooldown = 0.36;

    for (let i = 0; i < count; i++) {
      this.dualAmmo--;
      const wasOver = this.dualOvercharged > 0;
      if (wasOver) this.dualOvercharged--;
      const hand: 'right' | 'left' = i === 0 ? 'right' : 'left';
      const rev = i === 0 ? this.rightRev : this.leftRev;
      const res = this.fireSingleAssembly(rev, hand, wasOver, false, true);
      res.damageMultiplier *= 1.15;
      res.staggerMultiplier *= 1.35;
      shots.push(res);
    }

    this.updateShellVisuals();
    return shots;
  }

  public startFanTheHammer(): boolean {
    if (this.reloading && this.reloadAmmoSeated) {
      this.completeSeatedReloadForCancel();
    }
    if (this.reloading || this.fanning) return false;
    if (this.stance === 'sabre') this.setStance('revolver');
    if (this.ammo <= 0) return false;
    this.inspecting = false;
    this.inspectTimer = 0;
    this.aiming = false;
    this.fanning = true;
    this.fanShotTimer = 0;
    this.fanHand.visible = this.stance === 'revolver';
    return true;
  }

  public triggerReload(): 'started' | 'perfect' | 'jammed' | 'ignored' {
    if (this.stance === 'sabre') this.setStance('revolver');

    if (this.reloading) {
      if (this.reloadLockedOut || this.reloadProgress < 0.18) return 'ignored';
      if (this.reloadProgress >= this.reloadSweetStart && this.reloadProgress <= this.reloadSweetEnd) {
        this.reloading = false;
        this.reloadProgress = 0;
        this.reloadAmmoSeated = false;
        this.speedloaderHand.visible = false;
        if (this.stance === 'dual') {
          this.dualAmmo = 12;
          this.dualOvercharged = 12;
          this.leftRev.targetCylinderAngle += Math.PI * 2;
          this.leftRev.recoilRollVel += 6.5;
        } else {
          this.singleAmmo = 6;
          this.singleOvercharged = 6;
        }
        this.rightRev.targetCylinderAngle += Math.PI * 2;
        this.rightRev.recoilRollVel -= 6.5; // crisp wrist-flick cylinder snap!
        this.updateShellVisuals();
        return 'perfect';
      } else {
        this.reloadLockedOut = true;
        return 'jammed';
      }
    }

    if (this.ammo >= this.maxAmmo && this.overchargedRounds === this.maxAmmo) {
      return 'ignored';
    }

    this.inspecting = false;
    this.inspectTimer = 0;
    this.aiming = false;
    this.fanning = false;
    this.fanHand.visible = false;
    this.reloading = true;
    this.reloadProgress = 0;
    this.reloadLockedOut = false;
    this.casingsEjectedThisReload = false;
    this.reloadStageOpenFired = false;
    this.reloadStageInsertFired = false;
    this.reloadStageCloseFired = false;
    this.reloadAmmoSeated = false;
    return 'started';
  }

  public instantSilverReload(): void {
    this.reloading = false;
    this.reloadProgress = 0;
    this.reloadAmmoSeated = false;
    this.speedloaderHand.visible = false;
    this.singleAmmo = 6;
    this.singleOvercharged = 6;
    this.dualAmmo = 12;
    this.dualOvercharged = 12;
    this.rightRev.targetCylinderAngle += Math.PI * 2;
    this.leftRev.targetCylinderAngle += Math.PI * 2;
    this.updateShellVisuals();
  }

  public triggerQuickSlash(): { triggered: boolean; isCrescentWave: boolean; comboStep: number } {
    if (this.sabreAction === 'execute') return { triggered: false, isCrescentWave: false, comboStep: 0 };
    if (
      this.sabreActionTimer > 0.1 &&
      (this.sabreAction === 'slashL' || this.sabreAction === 'slashR' || this.sabreAction === 'slashWave')
    ) {
      return { triggered: false, isCrescentWave: false, comboStep: this.sabreComboStep };
    }

    this.inspecting = false;
    this.inspectTimer = 0;

    if (this.stance === 'sabre') {
      this.sabreComboStep = (this.sabreComboStep % 3) + 1;
      this.sabreComboResetTimer = 1.15;
    } else {
      this.sabreComboStep = this.sabreComboStep === 1 ? 2 : 1;
      this.sabreComboResetTimer = 0.85;
    }

    const isWave = this.stance === 'sabre' && this.sabreComboStep === 3;
    this.sabreAction = isWave ? 'slashWave' : this.sabreComboStep === 1 ? 'slashL' : 'slashR';
    this.sabreActionDuration = isWave ? 0.42 : 0.3;
    this.sabreActionTimer = this.sabreActionDuration;
    this.sabreGroup.visible = true;
    return { triggered: true, isCrescentWave: isWave, comboStep: this.sabreComboStep };
  }

  public triggerQuickParry(): boolean {
    if (this.parryCooldown > 0 || this.sabreAction === 'execute') return false;
    this.inspecting = false;
    this.inspectTimer = 0;
    this.sabreAction = 'parry';
    this.sabreActionDuration = 0.36;
    this.sabreActionTimer = this.sabreActionDuration;
    this.parryActiveTimer = 0.35;
    this.parryCooldown = this.maxParryCooldown;
    this.sabreGroup.visible = true;
    return true;
  }

  public onParrySuccess(): void {
    this.sabreAction = 'parrySuccess';
    this.sabreActionDuration = 0.3;
    this.sabreActionTimer = 0.3;
    this.parryCooldown = 0.14;
  }

  public triggerExecutionVisual(): void {
    this.inspecting = false;
    this.inspectTimer = 0;
    this.sabreAction = 'execute';
    this.sabreActionDuration = 0.48;
    this.sabreActionTimer = 0.48;
    this.sabreGroup.visible = true;
  }

  public getParryCooldownRatio(): number {
    return THREE.MathUtils.clamp(1 - this.parryCooldown / this.maxParryCooldown, 0, 1);
  }

  private updateShellVisuals(): void {
    const updateRevShells = (rev: RevolverAssembly, loaded: number, silver: number, defaultVeinHex: number) => {
      for (let i = 0; i < rev.chamberShells.length; i++) {
        const mat = rev.chamberShells[i].material as THREE.MeshStandardMaterial;
        if (i < loaded) {
          const isSilver = i < silver;
          mat.color.setHex(isSilver ? 0xcdf6ff : 0xe8bf68);
          mat.emissive.setHex(isSilver ? 0x62d6ff : 0x000000);
          mat.emissiveIntensity = isSilver ? 1.8 : 0;
        } else {
          mat.color.setHex(0x2a2f3a);
          mat.emissive.setHex(0x000000);
          mat.emissiveIntensity = 0;
        }
      }
      rev.silverVeinMat.emissiveIntensity = silver > 0 ? 2.5 : 1.15;
      rev.silverVeinMat.color.setHex(silver > 0 ? 0xc2f5ff : defaultVeinHex);
    };

    if (this.stance === 'dual') {
      const rightLoaded = Math.ceil(this.dualAmmo / 2);
      const leftLoaded = Math.floor(this.dualAmmo / 2);
      const rightSilver = Math.ceil(this.dualOvercharged / 2);
      const leftSilver = Math.floor(this.dualOvercharged / 2);
      updateRevShells(this.rightRev, rightLoaded, rightSilver, 0x8ccbe6);
      updateRevShells(this.leftRev, leftLoaded, leftSilver, 0xffd584);
    } else {
      updateRevShells(this.rightRev, this.singleAmmo, this.singleOvercharged, 0x8ccbe6);
      updateRevShells(this.leftRev, 6, 0, 0xffd584);
    }
  }

  private tickAssemblyMechanical(
    rev: RevolverAssembly,
    dt: number,
    swingDir: number,
    inspectCylOpen: number,
    inspectSpinSpeed: number,
  ): void {
    // 1. Muzzle & cylinder-gap flash decay
    if (rev.muzzleFlashTimer > 0) {
      rev.muzzleFlashTimer = Math.max(0, rev.muzzleFlashTimer - dt);
      const p = rev.muzzleFlashTimer / 0.068;
      rev.muzzleFlashMat.opacity = p;
      rev.gapFlashMat.opacity = p * 0.8;
      rev.muzzleFlashGroup.scale.multiplyScalar(1 + dt * 4.5);
      if (rev.muzzleFlashTimer <= 0) {
        rev.muzzleFlashGroup.visible = false;
        rev.gapFlashMesh.visible = false;
      }
    }

    // 2. Critically-damped Spring-Damper Ballistic Recoil Physics (crisp punch + realistic barrel settle!)
    const posK = 225;
    const posD = 23;
    rev.recoilPosVel += (-posK * rev.recoilPos - posD * rev.recoilPosVel) * dt;
    rev.recoilPos = THREE.MathUtils.clamp(rev.recoilPos + rev.recoilPosVel * dt, -0.02, 0.12);

    const pitchK = 195;
    const pitchD = 20;
    rev.recoilPitchVel += (-pitchK * rev.recoilPitch - pitchD * rev.recoilPitchVel) * dt;
    rev.recoilPitch = THREE.MathUtils.clamp(rev.recoilPitch + rev.recoilPitchVel * dt, -0.14, 0.65);

    const rollK = 165;
    const rollD = 18;
    rev.recoilRollVel += (-rollK * rev.recoilRoll - rollD * rev.recoilRollVel) * dt;
    rev.recoilRoll = THREE.MathUtils.clamp(rev.recoilRoll + rev.recoilRollVel * dt, -0.45, 0.45);

    // 3. Articulated Trigger Squeeze + Thumb Hammer-Cocking Motion!
    rev.triggerPull = Math.max(0, rev.triggerPull - dt * 9.5);
    rev.triggerPivot.rotation.x = rev.triggerPull * 0.52;
    rev.indexFingerPivot.rotation.y = rev.triggerPull * (swingDir > 0 ? 0.35 : -0.35);

    if (rev.thumbCockTimer > 0) {
      rev.thumbCockTimer = Math.max(0, rev.thumbCockTimer - dt);
      const cockArc = Math.sin((rev.thumbCockTimer / 0.24) * Math.PI);
      rev.thumbPivot.rotation.x = cockArc * 0.68;
      rev.hammerAngle = THREE.MathUtils.lerp(rev.hammerAngle, -0.58 * cockArc, Math.min(1, dt * 26));
    } else {
      rev.thumbPivot.rotation.x = THREE.MathUtils.lerp(rev.thumbPivot.rotation.x, 0, Math.min(1, dt * 16));
      rev.hammerAngle = THREE.MathUtils.lerp(rev.hammerAngle, -0.26 * this.adsAmount, Math.min(1, dt * 18));
    }
    rev.hammerPivot.rotation.x = rev.hammerAngle;

    // 4. Cylinder ratchet & swing-out mechanism (Reload OR MW2019 Inspect!)
    if (inspectSpinSpeed > 0) {
      rev.targetCylinderAngle += dt * inspectSpinSpeed;
    }
    rev.cylinderAngle = THREE.MathUtils.lerp(rev.cylinderAngle, rev.targetCylinderAngle, Math.min(1, dt * 22));
    rev.cylinderDrum.rotation.z = rev.cylinderAngle;

    let swingAngle = 0;
    if (this.reloading) {
      const p = this.reloadProgress;
      const openPhase = p < 0.16 ? p / 0.16 : p > 0.84 ? (1 - p) / 0.16 : 1;
      swingAngle = openPhase * 1.18 * swingDir;
      rev.cylinderDrum.rotation.z += dt * 7.5 * openPhase;
    } else if (inspectCylOpen > 0.001) {
      swingAngle = inspectCylOpen * 1.16 * swingDir;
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
    if (this.barrelHeat > 0) this.barrelHeat = Math.max(0, this.barrelHeat - dt * 0.44);
    if (this.sabreComboResetTimer > 0) {
      this.sabreComboResetTimer -= dt;
      if (this.sabreComboResetTimer <= 0) this.sabreComboStep = 0;
    }

    if (this.fanning) {
      this.fanShotTimer -= dt;
      if (this.ammo <= 0 || this.reloading) {
        this.fanning = false;
        this.fanHand.visible = false;
      } else if (this.fanShotTimer <= 0) {
        this.fanShotTimer = this.stance === 'dual' ? 0.075 : 0.095;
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
      // Seat fresh brass into cylinder visual at 74% so CoD Reload-Cancel works seamlessly!
      if (!this.reloadAmmoSeated && this.reloadProgress >= 0.74) {
        this.reloadAmmoSeated = true;
        if (this.stance === 'dual') {
          this.dualAmmo = 12;
          this.dualOvercharged = 0;
        } else {
          this.singleAmmo = 6;
          this.singleOvercharged = 0;
        }
        this.updateShellVisuals();
      }
      if (!this.reloadStageCloseFired && this.reloadProgress >= 0.85) {
        this.reloadStageCloseFired = true;
        onReloadStage?.('close');
      }

      // Animate brass & Silverium speedloader off-hand inserting fresh cartridges into swung-out cylinder!
      const showSpeedloader = this.stance === 'revolver' && this.reloadProgress > 0.24 && this.reloadProgress < 0.82;
      this.speedloaderHand.visible = showSpeedloader;
      if (showSpeedloader) {
        const sp = THREE.MathUtils.clamp((this.reloadProgress - 0.24) / 0.56, 0, 1);
        const insertArc = Math.sin(sp * Math.PI);
        const inSweet = this.reloadProgress >= this.reloadSweetStart && this.reloadProgress <= this.reloadSweetEnd;
        this.speedloaderRoundsMat.emissiveIntensity = inSweet ? 2.4 : 0.5;
        this.speedloaderHand.position.set(
          -0.068 - (1 - insertArc) * 0.08,
          0.032 - (1 - insertArc) * 0.14,
          0.068 + (1 - insertArc) * 0.12,
        );
        this.speedloaderHand.rotation.set(0.15, 0.25, -0.35 * (1 - insertArc));
      }

      if (this.reloadProgress >= 1) {
        this.reloading = false;
        this.reloadProgress = 0;
        this.reloadAmmoSeated = false;
        this.speedloaderHand.visible = false;
        if (this.stance === 'dual') {
          this.dualAmmo = 12;
          this.dualOvercharged = 0;
          this.leftRev.targetCylinderAngle += Math.PI * 1.5;
          this.leftRev.recoilRollVel += 5.5;
        } else {
          this.singleAmmo = 6;
          this.singleOvercharged = 0;
        }
        this.rightRev.targetCylinderAngle += Math.PI * 1.5;
        this.rightRev.recoilRollVel -= 5.5; // crisp cowboy wrist flick closing cylinder!
        this.updateShellVisuals();
        onReloadComplete();
      }
    } else {
      this.speedloaderHand.visible = false;
    }

    // Cancel inspect if player aims
    if (this.aiming && this.inspecting) {
      this.inspecting = false;
      this.inspectTimer = 0;
    }

    // Smooth CoD tactical pose blends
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

    const targetAds =
      this.aiming && this.stance === 'revolver' && !this.reloading && !this.fanning && !this.tacticalState.sliding
        ? 1
        : 0;
    this.adsAmount = THREE.MathUtils.lerp(this.adsAmount, targetAds, Math.min(1, dt * 19));
    this.adsBreathTime += dt;

    // MW2019 Multi-Stage Tactical Weapon Inspection Choreography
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
        if (p < 0.24) {
          // Stage 1: Raise and tilt to admire sterling filigree side-plate & gold medallion
          const t = smooth(p / 0.24);
          inspX = -0.068 * t;
          inspY = 0.028 * t;
          inspZ = 0.055 * t;
          inspRotX = 0.16 * t;
          inspRotY = 0.78 * t;
          inspRotZ = 0.48 * t;
        } else if (p < 0.58) {
          // Stage 2: Flip latch, swing out cylinder & spin chambers to check glowing primers!
          const t = (p - 0.24) / 0.34;
          if (!this.inspectFoleyOpened) {
            this.inspectFoleyOpened = true;
            onReloadStage?.('open');
          }
          if (!this.inspectFoleySpun && t > 0.28) {
            this.inspectFoleySpun = true;
            onInspectSpin?.();
          }
          inspCylOpen = t < 0.18 ? smooth(t / 0.18) : t > 0.84 ? smooth((1 - t) / 0.16) : 1;
          inspCylSpinSpeed = t > 0.22 && t < 0.76 ? 15.5 : 0;
          inspX = -0.068 - Math.sin(t * Math.PI) * 0.018;
          inspY = 0.028 + Math.sin(t * Math.PI) * 0.014;
          inspZ = 0.065;
          inspRotX = 0.16 - Math.sin(t * Math.PI) * 0.24;
          inspRotY = 0.78 - Math.sin(t * Math.PI) * 0.28;
          inspRotZ = 0.48 + Math.sin(t * Math.PI) * 0.36;
        } else if (p < 0.78) {
          // Stage 3: Snap cylinder shut & roll weapon over to inspect opposite walnut grip
          const t = smooth((p - 0.58) / 0.2);
          if (!this.inspectFoleyClosed) {
            this.inspectFoleyClosed = true;
            onReloadStage?.('close');
            this.rightRev.recoilRollVel -= 5.2;
          }
          inspX = THREE.MathUtils.lerp(-0.068, -0.025, t);
          inspY = THREE.MathUtils.lerp(0.028, 0.012, t);
          inspZ = THREE.MathUtils.lerp(0.065, 0.035, t);
          inspRotX = THREE.MathUtils.lerp(0.16, 0.08, t);
          inspRotY = THREE.MathUtils.lerp(0.78, -0.66, t);
          inspRotZ = THREE.MathUtils.lerp(0.48, -0.46, t);
        } else {
          // Stage 4: Crisp trigger-guard twirl back to combat ready!
          const t = smooth((p - 0.78) / 0.22);
          inspX = THREE.MathUtils.lerp(-0.025, 0, t);
          inspY = THREE.MathUtils.lerp(0.012, 0, t);
          inspZ = THREE.MathUtils.lerp(0.035, 0, t);
          inspRotX = THREE.MathUtils.lerp(0.08, 0, t);
          inspRotY = THREE.MathUtils.lerp(-0.66, 0, t);
          inspRotZ = THREE.MathUtils.lerp(-0.46, 0, t);
          inspSpinX = t * Math.PI * 2;
        }
      }

      if (this.inspectTimer <= 0) {
        this.inspecting = false;
      }
    }

    // Dynamic Look Sway, Strafe Tilt, Vertical Jump/Land Suspension Spring & Figure-8 Walk Cadence!
    this.swayX = THREE.MathUtils.lerp(this.swayX, 0, Math.min(1, dt * 11));
    this.swayY = THREE.MathUtils.lerp(this.swayY, 0, Math.min(1, dt * 11));
    this.strafeLean = THREE.MathUtils.lerp(this.strafeLean, this.targetStrafeLean, Math.min(1, dt * 10));

    this.vertVel += (-140 * this.vertOffset - 18 * this.vertVel) * dt;
    this.vertOffset = THREE.MathUtils.clamp(this.vertOffset + this.vertVel * dt, -0.055, 0.045);

    const cadenceBoost = this.sprintBlend > 0.35 ? 1.38 : this.crouchBlend > 0.5 ? 0.72 : 1.0;
    this.bobPhase += isGrounded && moveSpeedRatio > 0.08 ? dt * (9.2 + moveSpeedRatio * 5.2) * cadenceBoost : dt * 1.65;
    const bobAmp =
      isGrounded && this.slideBlend < 0.4
        ? (0.0032 + moveSpeedRatio * (0.013 + this.sprintBlend * 0.01)) *
          (1 - this.adsAmount * 0.88) *
          (1 - this.crouchBlend * 0.35)
        : 0.0014;
    // True figure-8 footsteps (horizontal 1x cosine, vertical 2x sine!)
    const bobX = Math.cos(this.bobPhase * 0.5) * bobAmp * 1.3;
    const bobY = Math.sin(this.bobPhase) * bobAmp * 1.1;

    // CoD ADS Figure-8 Idle Breath Sway (steadied by holding Shift!)
    const breathAmp = this.adsAmount * (1 - this.steadyBreathBlend * 0.92);
    const adsBreathX = Math.sin(this.adsBreathTime * 1.15) * 0.0024 * breathAmp;
    const adsBreathY = Math.sin(this.adsBreathTime * 2.3) * 0.0016 * breathAmp;

    this.tickAssemblyMechanical(this.rightRev, dt, 1, inspCylOpen, inspCylSpinSpeed);
    this.tickAssemblyMechanical(this.leftRev, dt, -1, this.stance === 'dual' ? inspCylOpen : 0, inspCylSpinSpeed);

    // Quick-draw holster flick + cowboy flourish spin
    let flourishX = 0;
    if (this.flourishTimer > 0) {
      this.flourishTimer = Math.max(0, this.flourishTimer - dt);
      flourishX = (1 - this.flourishTimer / 0.56) * Math.PI * 2;
    }
    const drawCurve = this.drawTimer > 0 ? Math.pow(this.drawTimer / 0.34, 2) : 0;

    // 3-Stage Reload Roll & Wrist Flick!
    let reloadTilt = 0;
    let reloadFlick = 0;
    if (this.reloading) {
      const p = this.reloadProgress;
      reloadTilt = p < 0.16 ? p / 0.16 : p > 0.82 ? (1 - p) / 0.18 : 1;
      if (p > 0.82) reloadFlick = Math.sin(((p - 0.82) / 0.18) * Math.PI) * 0.55;
    }

    // CoD Tactical Pose Offsets:
    // - True 3D Iron-Sight ADS aligns glowing front bead (y=0.096) dead-center at screen (0, 0)!
    // - High-Port Tactical Sprint raises barrel sharply upward & across chest with vigorous pump!
    // - 42-deg Slide Tac-Stance cants gun inward & low for stylish mid-slide fire!
    const hideRight = this.stance === 'sabre' ? 1 : this.sabreActionTimer > 0 ? 0.55 : 0;
    const sprintPumpY = Math.abs(Math.sin(this.bobPhase * 0.5)) * 0.018 * this.sprintBlend;
    const sprintPumpX = Math.cos(this.bobPhase * 0.5) * 0.022 * this.sprintBlend;

    const rightX =
      (this.stance === 'dual'
        ? 0.215 - this.sprintBlend * 0.032 - this.slideBlend * 0.03
        : THREE.MathUtils.lerp(0.185, 0.0, this.adsAmount) -
          this.sprintBlend * 0.055 -
          this.slideBlend * 0.052 +
          inspX) +
      hideRight * 0.16 +
      sprintPumpX;

    const rightY =
      THREE.MathUtils.lerp(-0.142, -0.096, this.adsAmount) +
      this.sprintBlend * 0.036 -
      this.slideBlend * 0.024 -
      this.crouchBlend * 0.011 * (1 - this.adsAmount) +
      sprintPumpY +
      inspY -
      hideRight * 0.28 -
      drawCurve * 0.24 +
      this.vertOffset;

    const rightZ =
      THREE.MathUtils.lerp(-0.42, -0.39, this.adsAmount) +
      this.sprintBlend * 0.032 +
      this.crouchBlend * 0.016 * (1 - this.adsAmount) +
      inspZ +
      this.rightRev.recoilPos;

    this.rightRev.group.position.set(
      rightX + bobX + this.swayX + adsBreathX,
      rightY - bobY + this.swayY + adsBreathY,
      rightZ,
    );

    const idlePitch = (this.fanning ? -0.05 : 0.018) * (1 - this.adsAmount);
    this.rightRev.group.rotation.set(
      this.rightRev.recoilPitch -
        reloadTilt * 0.44 -
        drawCurve * 0.9 +
        idlePitch +
        this.sprintBlend * (this.stance === 'dual' ? 0.44 : 0.62) -
        this.slideBlend * 0.05 +
        inspRotX,
      0.06 * (1 - this.adsAmount) +
        this.swayX * (1.45 - this.adsAmount * 1.1) +
        this.sprintBlend * (this.stance === 'dual' ? 0.28 : 0.44) +
        inspRotY,
      this.rightRev.recoilRoll +
        reloadTilt * 0.52 -
        reloadFlick -
        this.strafeLean * 0.085 * (1 - this.adsAmount * 0.78) +
        this.sprintBlend * 0.36 +
        this.slideBlend * 0.72 +
        this.crouchBlend * 0.065 * (1 - this.adsAmount) +
        inspRotZ +
        (this.fanning && this.stance === 'revolver' ? 0.28 : this.stance === 'dual' ? -0.08 : 0),
    );
    this.rightRev.spinPivot.rotation.x = flourishX + inspSpinX + drawCurve * Math.PI * 1.3;

    const showLeft = this.stance === 'dual' && this.sabreActionTimer <= 0;
    const targetLeftY = showLeft
      ? -0.142 +
        this.sprintBlend * 0.032 -
        this.slideBlend * 0.022 -
        this.crouchBlend * 0.01 +
        sprintPumpY +
        inspY -
        bobY +
        this.swayY +
        this.vertOffset -
        drawCurve * 0.24
      : -0.78;
    this.leftRev.group.position.set(
      -0.215 + this.sprintBlend * 0.032 + this.slideBlend * 0.03 - inspX * 0.8 - bobX - sprintPumpX + this.swayX,
      THREE.MathUtils.lerp(this.leftRev.group.position.y, targetLeftY, Math.min(1, dt * 15)),
      -0.42 + this.sprintBlend * 0.03 + inspZ + this.leftRev.recoilPos,
    );
    this.leftRev.group.rotation.set(
      this.leftRev.recoilPitch - reloadTilt * 0.44 - drawCurve * 0.9 + 0.018 + this.sprintBlend * 0.44 + inspRotX,
      -0.06 + this.swayX * 1.45 - this.sprintBlend * 0.28 - inspRotY,
      this.leftRev.recoilRoll -
        reloadTilt * 0.52 +
        reloadFlick -
        this.strafeLean * 0.085 -
        this.sprintBlend * 0.34 -
        this.slideBlend * 0.64 -
        inspRotZ +
        0.08,
    );
    this.leftRev.spinPivot.rotation.x = flourishX + inspSpinX + drawCurve * Math.PI * 1.3;
    this.leftRev.group.visible = showLeft || this.leftRev.group.position.y > -0.68;

    if (this.fanning && this.stance === 'revolver') {
      const slap = Math.sin(performance.now() * 0.044);
      this.fanHand.position.set(-0.045 + slap * 0.048, 0.115 + Math.abs(slap) * 0.032, 0.035);
      this.fanHand.rotation.set(0.22, 0.25, -0.35 + slap * 0.48);
    }

    if (this.sabreActionTimer > 0) {
      this.sabreActionTimer = Math.max(0, this.sabreActionTimer - dt);
      const p = 1 - this.sabreActionTimer / this.sabreActionDuration;
      this.sabreGroup.visible = true;

      if (this.sabreAction === 'slashL' || this.sabreAction === 'slashR') {
        const dir = this.sabreAction === 'slashL' ? 1 : -1;
        const swing = Math.sin(p * Math.PI);
        const sweep = THREE.MathUtils.lerp(-0.62 * dir, 0.58 * dir, Math.min(1, p * 1.35));
        this.sabreGroup.position.set(sweep, -0.14 + swing * 0.14, -0.38 - swing * 0.18);
        this.sabreGroup.rotation.set(-0.35 + swing * 0.45, -sweep * 1.8, dir * (0.95 - p * 1.65));
        this.sabreBladeGlowMat.emissive.setHex(0x62ccff);
        this.sabreBladeGlowMat.emissiveIntensity = 2.4;
      } else if (this.sabreAction === 'slashWave') {
        const sweep = THREE.MathUtils.lerp(-0.78, 0.78, Math.min(1, p * 1.25));
        this.sabreGroup.position.set(sweep, -0.05, -0.46 - Math.sin(p * Math.PI) * 0.15);
        this.sabreGroup.rotation.set(0.05, -sweep * 2.1, -Math.PI * 0.48);
        this.sabreBladeGlowMat.emissive.setHex(0xc4f6ff);
        this.sabreBladeGlowMat.emissiveIntensity = 4.2;
      } else if (this.sabreAction === 'parry') {
        const ease = p < 0.25 ? p / 0.25 : p > 0.78 ? (1 - p) / 0.22 : 1;
        this.sabreGroup.position.set(
          THREE.MathUtils.lerp(-0.48, -0.06, ease),
          THREE.MathUtils.lerp(-0.46, -0.07, ease),
          -0.4,
        );
        this.sabreGroup.rotation.set(0.18, 0.55 * ease, 1.08 * ease);
        this.sabreBladeGlowMat.emissive.setHex(0xffd978);
        this.sabreBladeGlowMat.emissiveIntensity = 3.0;
      } else if (this.sabreAction === 'parrySuccess') {
        const recoil = Math.sin(p * Math.PI);
        this.sabreGroup.position.set(-0.08 - recoil * 0.16, -0.05 + recoil * 0.14, -0.36 + recoil * 0.08);
        this.sabreGroup.rotation.set(0.25 + recoil * 0.35, 0.65, 1.15 - recoil * 0.55);
        this.sabreBladeGlowMat.emissive.setHex(0xfff0aa);
        this.sabreBladeGlowMat.emissiveIntensity = 4.5;
      } else if (this.sabreAction === 'execute') {
        const thrust = Math.sin(p * Math.PI);
        const cross = p < 0.5 ? THREE.MathUtils.lerp(-0.65, 0.65, p * 2) : THREE.MathUtils.lerp(0.65, -0.5, (p - 0.5) * 2);
        this.sabreGroup.position.set(cross * 0.68, -0.1 + thrust * 0.12, -0.45 - thrust * 0.22);
        this.sabreGroup.rotation.set(-0.15, -cross * 1.6, p < 0.5 ? -0.9 : 0.9);
        this.sabreBladeGlowMat.emissive.setHex(0x9beeff);
        this.sabreBladeGlowMat.emissiveIntensity = 4.2;
      }

      if (this.sabreActionTimer <= 0) {
        this.sabreAction = 'none';
      }
    } else if (this.stance === 'sabre') {
      this.sabreGroup.visible = true;
      if (this.inspecting) {
        // Horizontal blade-gleam inspection across eye line!
        const p = 1 - this.inspectTimer / this.inspectDuration;
        const arc = Math.sin(p * Math.PI);
        const tilt = Math.sin(p * Math.PI * 2) * 0.35;
        this.sabreGroup.position.lerp(new THREE.Vector3(-0.08 + arc * 0.14, -0.08 + arc * 0.06, -0.42), Math.min(1, dt * 10));
        this.sabreGroup.rotation.x = THREE.MathUtils.lerp(this.sabreGroup.rotation.x, 0.06 + tilt * 0.5, Math.min(1, dt * 10));
        this.sabreGroup.rotation.y = THREE.MathUtils.lerp(this.sabreGroup.rotation.y, 1.18 * arc + 0.32 * (1 - arc), Math.min(1, dt * 10));
        this.sabreGroup.rotation.z = THREE.MathUtils.lerp(this.sabreGroup.rotation.z, 1.12 * arc + tilt, Math.min(1, dt * 10));
        this.sabreBladeGlowMat.emissive.setHex(0x88e8ff);
        this.sabreBladeGlowMat.emissiveIntensity = 1.9 + arc * 1.6;
      } else {
        this.sabreGroup.position.lerp(
          new THREE.Vector3(
            -0.18 - bobX * 1.1 + this.swayX - this.sprintBlend * 0.06 + this.slideBlend * 0.08,
            -0.19 - bobY + this.swayY + this.vertOffset - drawCurve * 0.3 + this.sprintBlend * 0.04,
            -0.44 + this.sprintBlend * 0.05,
          ),
          Math.min(1, dt * 13),
        );
        this.sabreGroup.rotation.x = THREE.MathUtils.lerp(
          this.sabreGroup.rotation.x,
          0.22 - drawCurve * 0.85 + this.sprintBlend * 0.28 - this.slideBlend * 0.25,
          Math.min(1, dt * 12),
        );
        this.sabreGroup.rotation.y = THREE.MathUtils.lerp(
          this.sabreGroup.rotation.y,
          0.32 + this.swayX - this.sprintBlend * 0.22,
          Math.min(1, dt * 12),
        );
        this.sabreGroup.rotation.z = THREE.MathUtils.lerp(
          this.sabreGroup.rotation.z,
          0.16 - this.strafeLean * 0.1 + this.sprintBlend * 0.36 + this.slideBlend * 0.52,
          Math.min(1, dt * 12),
        );
        this.sabreBladeGlowMat.emissive.setHex(0x52c8ff);
        this.sabreBladeGlowMat.emissiveIntensity = 1.65;
      }
    } else {
      this.sabreGroup.position.lerp(new THREE.Vector3(-0.58, -1.25, -0.32), Math.min(1, dt * 16));
      this.sabreGroup.rotation.x = THREE.MathUtils.lerp(this.sabreGroup.rotation.x, -0.6, Math.min(1, dt * 14));
      this.sabreGroup.rotation.y = THREE.MathUtils.lerp(this.sabreGroup.rotation.y, 0.2, Math.min(1, dt * 14));
      this.sabreGroup.rotation.z = THREE.MathUtils.lerp(this.sabreGroup.rotation.z, 0.4, Math.min(1, dt * 14));
      if (this.sabreGroup.position.y < -0.9) {
        this.sabreGroup.visible = false;
      }
    }
  }
}
