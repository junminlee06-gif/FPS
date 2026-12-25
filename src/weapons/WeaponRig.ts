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

interface RevolverAssembly {
  group: THREE.Group;
  spinPivot: THREE.Group;
  cylinderSwingPivot: THREE.Group;
  cylinderDrum: THREE.Group;
  hammerPivot: THREE.Group;
  muzzleMarker: THREE.Object3D;
  muzzleFlashMesh: THREE.Mesh;
  silverVeinMat: THREE.MeshStandardMaterial;
  chamberShells: THREE.Mesh[];
  recoilPos: number;
  recoilPitch: number;
  hammerAngle: number;
  cylinderAngle: number;
  targetCylinderAngle: number;
  muzzleFlashTimer: number;
}

export class WeaponRig {
  public readonly root = new THREE.Group();

  // Right Hand: "ARGENTUM VI" Silver Revolver
  private rightRev!: RevolverAssembly;
  // Left Hand: "NOCTIS VI" Obsidian-Gold Twin Revolver (active in 'dual' Eclipse Duet stance!)
  private leftRev!: RevolverAssembly;
  private fanHand = new THREE.Group();

  // Quick-Draw Silver Sabre ("NOCTURNE") parts
  private sabreGroup = new THREE.Group();
  private sabreBladeGlowMat!: THREE.MeshStandardMaterial;

  // Combat state
  public stance: WeaponStance = 'revolver';
  public singleAmmo = 6;
  public singleOvercharged = 0;
  public dualAmmo = 12;
  public dualOvercharged = 0;
  private dualNextLeft = false;

  // Timers & animation drivers
  private fireCooldown = 0;
  private flourishTimer = 0;

  // Fan the Hammer / Gun-Kata Barrage
  public fanning = false;
  private fanShotTimer = 0;

  // Active Reload
  public reloading = false;
  public reloadProgress = 0;
  public readonly reloadDuration = 1.45;
  public readonly reloadSweetStart = 0.44;
  public readonly reloadSweetEnd = 0.64;
  public reloadLockedOut = false;
  private casingsEjectedThisReload = false;

  // ADS
  public adsAmount = 0;
  public aiming = false;

  // Quick-Draw Sabre / 3-Hit Combo / Parry / Execution
  private sabreAction: 'none' | 'slashL' | 'slashR' | 'slashWave' | 'parry' | 'parrySuccess' | 'execute' = 'none';
  private sabreActionTimer = 0;
  private sabreActionDuration = 0.34;
  public sabreComboStep = 0;
  private sabreComboResetTimer = 0;
  public parryActiveTimer = 0;
  public parryCooldown = 0;
  public readonly maxParryCooldown = 0.65;

  // Procedural motion inertia
  private swayX = 0;
  private swayY = 0;
  private bobPhase = 0;

  constructor(private readonly camera: THREE.Camera, private readonly textures: ProceduralTextureSet) {
    this.rightRev = this.buildRevolverAssembly('silver');
    this.leftRev = this.buildRevolverAssembly('obsidian');
    this.buildFanHand();
    this.buildNocturneSabre();

    this.rightRev.group.position.set(0.2, -0.168, -0.42);
    this.leftRev.group.position.set(-0.24, -0.65, -0.42);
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
    this.fanning = false;
    this.aiming = false;
    this.sabreComboStep = 0;
    this.updateShellVisuals();
  }

  private buildRevolverAssembly(theme: 'silver' | 'obsidian'): RevolverAssembly {
    const isObsidian = theme === 'obsidian';
    const group = new THREE.Group();
    const spinPivot = new THREE.Group();
    const cylinderSwingPivot = new THREE.Group();
    const cylinderDrum = new THREE.Group();
    const hammerPivot = new THREE.Group();
    const muzzleMarker = new THREE.Object3D();
    const chamberShells: THREE.Mesh[] = [];

    const bodyMat = new THREE.MeshStandardMaterial({
      map: this.textures.silverFiligree,
      color: isObsidian ? 0x2a3140 : 0xe6effa,
      roughness: isObsidian ? 0.26 : 0.2,
      metalness: 0.92,
    });

    const darkSteelMat = new THREE.MeshStandardMaterial({
      color: isObsidian ? 0x131722 : 0x263042,
      roughness: 0.32,
      metalness: 0.88,
    });

    const goldMat = new THREE.MeshStandardMaterial({
      color: isObsidian ? 0xf0be60 : 0xd8b162,
      roughness: 0.22,
      metalness: 0.94,
    });

    const walnutMat = new THREE.MeshStandardMaterial({
      map: this.textures.walnutWood,
      color: isObsidian ? 0x3b1720 : 0x6f432b,
      roughness: 0.6,
      metalness: 0.14,
    });

    const silverVeinMat = new THREE.MeshStandardMaterial({
      color: isObsidian ? 0xffd584 : 0x9ee6ff,
      emissive: isObsidian ? 0xffa838 : 0x5ccaff,
      emissiveIntensity: 1.25,
      roughness: 0.15,
      metalness: 0.5,
    });

    const gloveMat = new THREE.MeshStandardMaterial({
      color: 0x1a181e,
      roughness: 0.72,
      metalness: 0.08,
    });

    const coatCuffMat = new THREE.MeshStandardMaterial({
      color: 0x162033,
      roughness: 0.65,
      metalness: 0.15,
    });

    group.add(spinPivot);

    // Frame / Receiver
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.082, 0.155), bodyMat);
    receiver.position.set(0, 0.015, 0.01);
    spinPivot.add(receiver);

    // Top strap + iron sights
    const topStrap = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.018, 0.14), bodyMat);
    topStrap.position.set(0, 0.072, -0.02);
    spinPivot.add(topStrap);

    for (const sx of [-0.011, 0.011]) {
      const rearNotch = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.014, 0.014), goldMat);
      rearNotch.position.set(sx, 0.086, 0.044);
      spinPivot.add(rearNotch);
    }

    // Hexagonal Engraved Barrel
    const barrelLen = isObsidian ? 0.25 : 0.28;
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.024, barrelLen, 6), bodyMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.048, -0.07 - barrelLen * 0.5);
    spinPivot.add(barrel);

    const shroud = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.026, barrelLen * 0.85), darkSteelMat);
    shroud.position.set(0, 0.022, -0.07 - barrelLen * 0.42);
    spinPivot.add(shroud);

    // Glowing Liquid-Silverium / Golden Conduit Veins
    for (const side of [-1, 1]) {
      const vein = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.009, barrelLen * 0.82), silverVeinMat);
      vein.position.set(side * 0.021, 0.044, -0.07 - barrelLen * 0.48);
      spinPivot.add(vein);
    }

    // Gold Barrel Band & Front Brass Sight
    const muzzleZ = -0.07 - barrelLen;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.02, 8), goldMat);
    band.rotation.x = Math.PI / 2;
    band.position.set(0, 0.048, muzzleZ + 0.025);
    spinPivot.add(band);

    const frontSight = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.022, 0.018), goldMat);
    frontSight.position.set(0, 0.076, muzzleZ + 0.02);
    spinPivot.add(frontSight);

    const bore = new THREE.Mesh(
      new THREE.CylinderGeometry(0.011, 0.011, 0.015, 10),
      new THREE.MeshBasicMaterial({ color: 0x050608 }),
    );
    bore.rotation.x = Math.PI / 2;
    bore.position.set(0, 0.048, muzzleZ);
    spinPivot.add(bore);

    // Muzzle marker & Muzzle Flash star
    muzzleMarker.position.set(0, 0.048, muzzleZ - 0.03);
    spinPivot.add(muzzleMarker);

    const flashGeo = new THREE.OctahedronGeometry(0.095, 0);
    flashGeo.scale(1.15, 1.15, 2.2);
    const flashMat = new THREE.MeshBasicMaterial({
      color: isObsidian ? 0xffcb78 : 0xffd98a,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const muzzleFlashMesh = new THREE.Mesh(flashGeo, flashMat);
    muzzleFlashMesh.position.set(0, 0.048, muzzleZ - 0.05);
    spinPivot.add(muzzleFlashMesh);

    // Swing-out 6-Chamber Rotating Cylinder
    const swingDir = isObsidian ? 1 : -1;
    cylinderSwingPivot.position.set(swingDir * 0.026, 0.004, -0.02);
    spinPivot.add(cylinderSwingPivot);

    cylinderDrum.position.set(-swingDir * 0.026, 0.032, 0);
    cylinderSwingPivot.add(cylinderDrum);

    const cylCore = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.092, 18), bodyMat);
    cylCore.rotation.x = Math.PI / 2;
    cylinderDrum.add(cylCore);

    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const flute = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.008, 0.088), darkSteelMat);
      flute.position.set(Math.cos(a) * 0.037, Math.sin(a) * 0.037, 0);
      flute.rotation.z = a;
      cylinderDrum.add(flute);

      const shell = new THREE.Mesh(
        new THREE.CylinderGeometry(0.008, 0.008, 0.012, 8),
        new THREE.MeshStandardMaterial({
          color: 0xe6bf68,
          emissive: 0x000000,
          emissiveIntensity: 0,
          roughness: 0.25,
          metalness: 0.9,
        }),
      );
      shell.rotation.x = Math.PI / 2;
      shell.position.set(Math.cos(a) * 0.022, Math.sin(a) * 0.022, 0.047);
      cylinderDrum.add(shell);
      chamberShells.push(shell);
    }

    // Single-Action Hammer
    hammerPivot.position.set(0, 0.048, 0.068);
    const hammerSpur = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.044, 0.022), goldMat);
    hammerSpur.position.set(0, 0.022, 0.01);
    hammerSpur.rotation.x = -0.35;
    hammerPivot.add(hammerSpur);
    spinPivot.add(hammerPivot);

    // Trigger Guard & Trigger
    const guard = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.0045, 6, 14), goldMat);
    guard.rotation.y = Math.PI / 2;
    guard.position.set(0, -0.042, 0.004);
    spinPivot.add(guard);

    const trigger = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.026, 0.008), goldMat);
    trigger.position.set(0, -0.036, 0.012);
    trigger.rotation.x = 0.25;
    spinPivot.add(trigger);

    // Walnut Grip & Gold Pommel
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.135, 0.062), walnutMat);
    grip.position.set(0, -0.078, 0.088);
    grip.rotation.x = 0.34;
    spinPivot.add(grip);

    const pommel = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.018, 0.068), goldMat);
    pommel.position.set(0, -0.145, 0.112);
    pommel.rotation.x = 0.34;
    spinPivot.add(pommel);

    // Leather-Gloved Hand & Embroidered Victorian Cuff
    const handSide = isObsidian ? -1 : 1;
    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.095, 0.085), gloveMat);
    palm.position.set(handSide * 0.005, -0.085, 0.105);
    palm.rotation.x = 0.32;
    spinPivot.add(palm);

    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.058, 0.26, 12), coatCuffMat);
    forearm.rotation.x = Math.PI / 2 - 0.16;
    forearm.position.set(handSide * 0.02, -0.135, 0.245);
    spinPivot.add(forearm);

    const cuffTrim = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.024, 12), goldMat);
    cuffTrim.rotation.x = Math.PI / 2 - 0.16;
    cuffTrim.position.set(handSide * 0.016, -0.116, 0.145);
    spinPivot.add(cuffTrim);

    return {
      group,
      spinPivot,
      cylinderSwingPivot,
      cylinderDrum,
      hammerPivot,
      muzzleMarker,
      muzzleFlashMesh,
      silverVeinMat,
      chamberShells,
      recoilPos: 0,
      recoilPitch: 0,
      hammerAngle: 0,
      cylinderAngle: 0,
      targetCylinderAngle: 0,
      muzzleFlashTimer: 0,
    };
  }

  private buildFanHand(): void {
    const gloveMat = new THREE.MeshStandardMaterial({ color: 0x1a181e, roughness: 0.72, metalness: 0.08 });
    const coatCuffMat = new THREE.MeshStandardMaterial({ color: 0x162033, roughness: 0.65, metalness: 0.15 });
    const fanPalm = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.026, 0.095), gloveMat);
    const fanCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.05, 0.18, 10), coatCuffMat);
    fanCuff.rotation.z = Math.PI / 2;
    fanCuff.position.set(-0.11, -0.01, 0.04);
    this.fanHand.add(fanPalm, fanCuff);
    this.fanHand.visible = false;
    this.rightRev.group.add(this.fanHand);
  }

  private buildNocturneSabre(): void {
    const bladeSilverMat = new THREE.MeshStandardMaterial({
      color: 0xeaf4ff,
      roughness: 0.14,
      metalness: 0.96,
    });

    this.sabreBladeGlowMat = new THREE.MeshStandardMaterial({
      color: 0xa8e8ff,
      emissive: 0x62ccff,
      emissiveIntensity: 1.65,
      roughness: 0.1,
      metalness: 0.7,
    });

    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xd4af63,
      roughness: 0.25,
      metalness: 0.92,
    });

    const gloveMat = new THREE.MeshStandardMaterial({
      color: 0x1a181e,
      roughness: 0.72,
      metalness: 0.08,
    });

    const coatCuffMat = new THREE.MeshStandardMaterial({
      color: 0x162033,
      roughness: 0.65,
      metalness: 0.15,
    });

    const bladeCore = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.032, 0.92), bladeSilverMat);
    bladeCore.position.set(0, 0, -0.52);
    this.sabreGroup.add(bladeCore);

    const edgeGlow = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.012, 0.88), this.sabreBladeGlowMat);
    edgeGlow.position.set(0, 0.017, -0.51);
    this.sabreGroup.add(edgeGlow);

    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.15, 4), bladeSilverMat);
    tip.rotation.x = -Math.PI / 2;
    tip.rotation.z = Math.PI / 4;
    tip.position.set(0, 0, -1.05);
    this.sabreGroup.add(tip);

    const crossguard = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.022, 0.026), goldMat);
    crossguard.position.set(0, 0, -0.055);
    this.sabreGroup.add(crossguard);

    const basketArc = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.007, 8, 20, Math.PI), goldMat);
    basketArc.rotation.y = Math.PI / 2;
    basketArc.rotation.x = Math.PI / 2;
    basketArc.position.set(0, -0.015, 0.015);
    this.sabreGroup.add(basketArc);

    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.15, 8), gloveMat);
    handle.rotation.x = Math.PI / 2;
    handle.position.set(0, 0, 0.03);
    this.sabreGroup.add(handle);

    const pommel = new THREE.Mesh(new THREE.OctahedronGeometry(0.026, 0), goldMat);
    pommel.position.set(0, 0, 0.115);
    this.sabreGroup.add(pommel);

    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.064, 0.082), gloveMat);
    hand.position.set(0, -0.01, 0.035);
    this.sabreGroup.add(hand);

    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.054, 0.24, 10), coatCuffMat);
    sleeve.rotation.x = Math.PI / 2;
    sleeve.position.set(-0.02, -0.03, 0.19);
    this.sabreGroup.add(sleeve);

    const sleeveGold = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.022, 10), goldMat);
    sleeveGold.rotation.x = Math.PI / 2;
    sleeveGold.position.set(-0.01, -0.02, 0.1);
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
    this.fanHand.visible = false;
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
    this.flourishTimer = 0.56;
  }

  public addLookSway(dx: number, dy: number): void {
    this.swayX = THREE.MathUtils.clamp(this.swayX - dx * 0.00022, -0.042, 0.042);
    this.swayY = THREE.MathUtils.clamp(this.swayY + dy * 0.00022, -0.035, 0.035);
  }

  private fireSingleAssembly(
    rev: RevolverAssembly,
    hand: 'right' | 'left',
    wasOvercharged: boolean,
    isFanShot: boolean,
    isDualMode: boolean,
  ): RevolverFireResult {
    rev.recoilPos = isFanShot ? 0.072 : isDualMode ? 0.048 : 0.056;
    rev.recoilPitch = isFanShot ? 0.33 : isDualMode ? 0.22 : this.adsAmount > 0.6 ? 0.15 : 0.25;
    rev.hammerAngle = -0.78;
    rev.targetCylinderAngle += Math.PI / 3;
    rev.muzzleFlashTimer = 0.055;

    const flashMat = rev.muzzleFlashMesh.material as THREE.MeshBasicMaterial;
    flashMat.color.setHex(wasOvercharged ? 0x9ceeff : hand === 'left' ? 0xffb862 : 0xffd27d);
    flashMat.opacity = 0.95;
    rev.muzzleFlashMesh.rotation.z = Math.random() * Math.PI * 2;
    rev.muzzleFlashMesh.scale.setScalar(wasOvercharged ? 1.35 : 1.0);

    const muzzleWorldPos = new THREE.Vector3();
    rev.muzzleMarker.getWorldPosition(muzzleWorldPos);

    const spread = isFanShot
      ? 0.034
      : isDualMode
        ? 0.017
        : THREE.MathUtils.lerp(0.01, 0.0011, this.adsAmount);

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
      return this.fireSingleAssembly(useLeft ? this.leftRev : this.rightRev, useLeft ? 'left' : 'right', wasOver, isFanShot, true);
    }

    this.singleAmmo--;
    const wasOvercharged = this.singleOvercharged > 0;
    if (wasOvercharged) this.singleOvercharged--;
    this.fireCooldown = isFanShot ? 0.095 : this.adsAmount > 0.6 ? 0.24 : 0.27;
    this.updateShellVisuals();
    return this.fireSingleAssembly(this.rightRev, 'right', wasOvercharged, isFanShot, false);
  }

  /**
   * Eclipse Duet RMB signature: Synchronized Twin Salvo firing both Silver & Obsidian revolvers at once!
   */
  public tryFireTwinSalvo(): RevolverFireResult[] {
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
    if (this.reloading || this.fanning) return false;
    if (this.stance === 'sabre') this.setStance('revolver');
    if (this.ammo <= 0) return false;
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
        if (this.stance === 'dual') {
          this.dualAmmo = 12;
          this.dualOvercharged = 12;
          this.leftRev.targetCylinderAngle += Math.PI * 2;
        } else {
          this.singleAmmo = 6;
          this.singleOvercharged = 6;
        }
        this.rightRev.targetCylinderAngle += Math.PI * 2;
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

    this.aiming = false;
    this.fanning = false;
    this.fanHand.visible = false;
    this.reloading = true;
    this.reloadProgress = 0;
    this.reloadLockedOut = false;
    this.casingsEjectedThisReload = false;
    return 'started';
  }

  public instantSilverReload(): void {
    this.reloading = false;
    this.reloadProgress = 0;
    this.singleAmmo = 6;
    this.singleOvercharged = 6;
    this.dualAmmo = 12;
    this.dualOvercharged = 12;
    this.rightRev.targetCylinderAngle += Math.PI * 2;
    this.leftRev.targetCylinderAngle += Math.PI * 2;
    this.updateShellVisuals();
  }

  /**
   * Triggers Quick-Draw Slash (or 3-Hit Combo in Sabre Stance).
   * Returns `{ triggered, isCrescentWave }` so GameEngine launches the 3rd-hit Silverium Crescent Wave!
   */
  public triggerQuickSlash(): { triggered: boolean; isCrescentWave: boolean; comboStep: number } {
    if (this.sabreAction === 'execute') return { triggered: false, isCrescentWave: false, comboStep: 0 };
    if (
      this.sabreActionTimer > 0.1 &&
      (this.sabreAction === 'slashL' || this.sabreAction === 'slashR' || this.sabreAction === 'slashWave')
    ) {
      return { triggered: false, isCrescentWave: false, comboStep: this.sabreComboStep };
    }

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
      rev.silverVeinMat.emissiveIntensity = silver > 0 ? 2.6 : 1.0;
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

  private tickAssemblyMechanical(rev: RevolverAssembly, dt: number, swingDir: number): void {
    if (rev.muzzleFlashTimer > 0) {
      rev.muzzleFlashTimer -= dt;
      if (rev.muzzleFlashTimer <= 0) {
        (rev.muzzleFlashMesh.material as THREE.MeshBasicMaterial).opacity = 0;
      }
    }

    rev.recoilPos = THREE.MathUtils.lerp(rev.recoilPos, 0, Math.min(1, dt * 14));
    rev.recoilPitch = THREE.MathUtils.lerp(rev.recoilPitch, 0, Math.min(1, dt * 12));
    rev.hammerAngle = THREE.MathUtils.lerp(rev.hammerAngle, 0, Math.min(1, dt * 18));
    rev.cylinderAngle = THREE.MathUtils.lerp(rev.cylinderAngle, rev.targetCylinderAngle, Math.min(1, dt * 20));
    rev.cylinderDrum.rotation.z = rev.cylinderAngle;
    rev.hammerPivot.rotation.x = rev.hammerAngle;

    let swingAngle = 0;
    if (this.reloading) {
      const p = this.reloadProgress;
      const openPhase = p < 0.16 ? p / 0.16 : p > 0.82 ? (1 - p) / 0.18 : 1;
      swingAngle = openPhase * 1.15 * swingDir;
      rev.cylinderDrum.rotation.z += dt * 7 * openPhase;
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
  ): void {
    if (this.fireCooldown > 0) this.fireCooldown -= dt;
    if (this.parryActiveTimer > 0) this.parryActiveTimer -= dt;
    if (this.parryCooldown > 0) this.parryCooldown = Math.max(0, this.parryCooldown - dt);
    if (this.sabreComboResetTimer > 0) {
      this.sabreComboResetTimer -= dt;
      if (this.sabreComboResetTimer <= 0) this.sabreComboStep = 0;
    }

    // Fan the Hammer / Gun-Kata rapid barrage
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

    // Active Reload progression
    if (this.reloading) {
      const rate = this.reloadLockedOut ? 0.72 : 1.0;
      this.reloadProgress += (dt * rate) / this.reloadDuration;
      if (!this.casingsEjectedThisReload && this.reloadProgress >= 0.2) {
        this.casingsEjectedThisReload = true;
        const pos = new THREE.Vector3();
        this.rightRev.cylinderDrum.getWorldPosition(pos);
        onReloadEjectCasings(pos);
      }
      if (this.reloadProgress >= 1) {
        this.reloading = false;
        this.reloadProgress = 0;
        if (this.stance === 'dual') {
          this.dualAmmo = 12;
          this.dualOvercharged = 0;
          this.leftRev.targetCylinderAngle += Math.PI * 1.5;
        } else {
          this.singleAmmo = 6;
          this.singleOvercharged = 0;
        }
        this.rightRev.targetCylinderAngle += Math.PI * 1.5;
        this.updateShellVisuals();
        onReloadComplete();
      }
    }

    // Smooth ADS lerp (only in single precision revolver mode)
    const targetAds = this.aiming && this.stance === 'revolver' && !this.reloading && !this.fanning ? 1 : 0;
    this.adsAmount = THREE.MathUtils.lerp(this.adsAmount, targetAds, Math.min(1, dt * 16));

    // Sway & bob
    this.swayX = THREE.MathUtils.lerp(this.swayX, 0, Math.min(1, dt * 11));
    this.swayY = THREE.MathUtils.lerp(this.swayY, 0, Math.min(1, dt * 11));
    this.bobPhase += isGrounded && moveSpeedRatio > 0.08 ? dt * (8.5 + moveSpeedRatio * 4.5) : dt * 1.6;
    const bobAmp = isGrounded ? (0.004 + moveSpeedRatio * 0.011) * (1 - this.adsAmount * 0.8) : 0.002;
    const bobX = Math.cos(this.bobPhase * 0.5) * bobAmp;
    const bobY = Math.abs(Math.sin(this.bobPhase)) * bobAmp * 1.25;

    // Mechanical spring animations for both revolvers
    this.tickAssemblyMechanical(this.rightRev, dt, 1);
    this.tickAssemblyMechanical(this.leftRev, dt, -1);

    let flourishX = 0;
    if (this.flourishTimer > 0) {
      this.flourishTimer = Math.max(0, this.flourishTimer - dt);
      flourishX = (1 - this.flourishTimer / 0.56) * Math.PI * 2;
    }

    const reloadOpen = this.reloading
      ? this.reloadProgress < 0.16
        ? this.reloadProgress / 0.16
        : this.reloadProgress > 0.82
          ? (1 - this.reloadProgress) / 0.18
          : 1
      : 0;

    // Right Revolver positioning
    const hideRight = this.stance === 'sabre' ? 1 : this.sabreActionTimer > 0 ? 0.55 : 0;
    const rightX =
      this.stance === 'dual'
        ? 0.24 + hideRight * 0.16
        : THREE.MathUtils.lerp(0.2, 0.0, this.adsAmount) + hideRight * 0.16;
    const rightY = THREE.MathUtils.lerp(-0.168, -0.125, this.adsAmount) - hideRight * 0.28;
    const rightZ = THREE.MathUtils.lerp(-0.42, -0.37, this.adsAmount) + this.rightRev.recoilPos;

    this.rightRev.group.position.set(rightX + bobX + this.swayX, rightY - bobY + this.swayY, rightZ);
    this.rightRev.group.rotation.set(
      this.rightRev.recoilPitch - reloadOpen * 0.42 + (this.fanning ? -0.05 : 0.02),
      0.06 * (1 - this.adsAmount) + this.swayX * 1.4,
      reloadOpen * 0.48 + (this.fanning && this.stance === 'revolver' ? 0.28 : this.stance === 'dual' ? -0.08 : 0),
    );
    this.rightRev.spinPivot.rotation.x = flourishX;

    // Left Obsidian Revolver positioning (visible in 'dual' Eclipse Duet stance!)
    const showLeft = this.stance === 'dual' && this.sabreActionTimer <= 0;
    const targetLeftY = showLeft ? -0.168 - bobY + this.swayY : -0.78;
    this.leftRev.group.position.set(
      -0.24 - bobX + this.swayX,
      THREE.MathUtils.lerp(this.leftRev.group.position.y, targetLeftY, Math.min(1, dt * 15)),
      -0.42 + this.leftRev.recoilPos,
    );
    this.leftRev.group.rotation.set(
      this.leftRev.recoilPitch - reloadOpen * 0.42 + 0.02,
      -0.06 + this.swayX * 1.4,
      -reloadOpen * 0.48 + 0.08,
    );
    this.leftRev.spinPivot.rotation.x = flourishX;
    this.leftRev.group.visible = showLeft || this.leftRev.group.position.y > -0.68;

    if (this.fanning && this.stance === 'revolver') {
      const slap = Math.sin(performance.now() * 0.042);
      this.fanHand.position.set(-0.04 + slap * 0.045, 0.115 + Math.abs(slap) * 0.025, 0.03);
      this.fanHand.rotation.set(0.2, 0.25, -0.35 + slap * 0.45);
    }

    // Quick-Draw Sabre ("Nocturne") Animation State Machine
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
        // 3rd-Hit Horizontal Luminous Silverium Crescent Finisher!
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
        this.sabreGroup.rotation.set(0.32, 0.72, -1.18);
        this.sabreBladeGlowMat.emissive.setHex(0xffdc85);
        this.sabreBladeGlowMat.emissiveIntensity = 3.2;
      } else if (this.sabreAction === 'parrySuccess') {
        this.sabreGroup.position.set(0.06 + p * 0.14, -0.02 + p * 0.08, -0.44);
        this.sabreGroup.rotation.set(0.5, 0.35, -0.65 - p * 0.7);
        this.sabreBladeGlowMat.emissive.setHex(0xffffff);
        this.sabreBladeGlowMat.emissiveIntensity = 4.5 * (1 - p);
      } else if (this.sabreAction === 'execute') {
        const phase = p < 0.5 ? p * 2 : (p - 0.5) * 2;
        const dir = p < 0.5 ? 1 : -1;
        const sweep = THREE.MathUtils.lerp(-0.68 * dir, 0.68 * dir, phase);
        this.sabreGroup.position.set(sweep, -0.08 + Math.sin(phase * Math.PI) * 0.16, -0.46);
        this.sabreGroup.rotation.set(-0.2, -sweep * 1.9, dir * (1.2 - phase * 2.2));
        this.sabreBladeGlowMat.emissive.setHex(0x9ceeff);
        this.sabreBladeGlowMat.emissiveIntensity = 4.2;
      }

      if (this.sabreActionTimer === 0) {
        this.sabreAction = 'none';
      }
    } else if (this.stance === 'sabre') {
      this.sabreGroup.visible = true;
      this.sabreGroup.position.set(
        THREE.MathUtils.lerp(this.sabreGroup.position.x, -0.22 + bobX + this.swayX, Math.min(1, dt * 12)),
        THREE.MathUtils.lerp(this.sabreGroup.position.y, -0.18 - bobY + this.swayY, Math.min(1, dt * 12)),
        THREE.MathUtils.lerp(this.sabreGroup.position.z, -0.42, Math.min(1, dt * 12)),
      );
      this.sabreGroup.rotation.set(0.24, 0.34, -0.38);
      this.sabreBladeGlowMat.emissive.setHex(0x62ccff);
      this.sabreBladeGlowMat.emissiveIntensity = 1.55;
    } else {
      this.sabreGroup.position.y = THREE.MathUtils.lerp(this.sabreGroup.position.y, -1.25, Math.min(1, dt * 16));
      this.sabreGroup.rotation.x = THREE.MathUtils.lerp(this.sabreGroup.rotation.x, -0.65, Math.min(1, dt * 16));
      if (this.sabreGroup.position.y < -0.9) {
        this.sabreGroup.visible = false;
      }
    }
  }
}
