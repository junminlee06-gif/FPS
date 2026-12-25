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

  private rightRev!: RevolverAssembly;
  private leftRev!: RevolverAssembly;
  private fanHand = new THREE.Group();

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

  public fanning = false;
  private fanShotTimer = 0;

  public reloading = false;
  public reloadProgress = 0;
  public readonly reloadDuration = 1.45;
  public readonly reloadSweetStart = 0.44;
  public readonly reloadSweetEnd = 0.64;
  public reloadLockedOut = false;
  private casingsEjectedThisReload = false;

  public adsAmount = 0;
  public aiming = false;

  private sabreAction: 'none' | 'slashL' | 'slashR' | 'slashWave' | 'parry' | 'parrySuccess' | 'execute' = 'none';
  private sabreActionTimer = 0;
  private sabreActionDuration = 0.34;
  public sabreComboStep = 0;
  private sabreComboResetTimer = 0;
  public parryActiveTimer = 0;
  public parryCooldown = 0;
  public readonly maxParryCooldown = 0.65;

  private swayX = 0;
  private swayY = 0;
  private bobPhase = 0;

  constructor(private readonly camera: THREE.Camera, private readonly textures: ProceduralTextureSet) {
    this.rightRev = this.buildSculptedRevolver('silver');
    this.leftRev = this.buildSculptedRevolver('obsidian');
    this.buildFanHand();
    this.buildSculptedNocturneSabre();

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

  /**
   * High-craft procedural Victorian Revolver sculpted with beveled ExtrudeGeometry receiver,
   * curved spur hammer, ventilated octagonal barrel, scalloped 6-round cylinder,
   * TubeGeometry Art Nouveau trigger guard, Sobel normal-mapped silver filigree & checkered walnut grip,
   * and tailored Detective leather-gloved hand with ruffled silk cuff!
   */
  private buildSculptedRevolver(theme: 'silver' | 'obsidian'): RevolverAssembly {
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
      envMapIntensity: 1.5,
    });

    const goldMat = new THREE.MeshStandardMaterial({
      color: isObsidian ? 0xf2c262 : 0xe2bc6e,
      roughness: 0.16,
      metalness: 0.97,
      envMapIntensity: 1.9,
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

    const gloveMat = new THREE.MeshStandardMaterial({
      color: 0x19171e,
      roughness: 0.58,
      metalness: 0.12,
      envMapIntensity: 0.75,
    });

    const coatCuffMat = new THREE.MeshStandardMaterial({
      color: 0x131d2f,
      roughness: 0.62,
      metalness: 0.14,
    });

    const silkTrimMat = new THREE.MeshStandardMaterial({
      color: 0xeae5dc,
      roughness: 0.72,
      metalness: 0.04,
    });

    group.add(spinPivot);

    // 1. Beveled Sculpted Revolver Frame Profile (sideways ExtrudeGeometry!)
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
    frameGeo.rotateY(-Math.PI / 2); // Align profile +X along gun +Z rear, -X along -Z barrel!
    const frameMesh = new THREE.Mesh(frameGeo, bodyMat);
    spinPivot.add(frameMesh);

    // Engraved Gold Side-Plate Medallions on frame
    for (const side of [-1, 1]) {
      const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.004, 16), goldMat);
      plate.rotation.z = Math.PI / 2;
      plate.position.set(side * 0.024, 0.014, 0.042);
      spinPivot.add(plate);
    }

    // Rear Brass V-Notch Iron Sights
    for (const sx of [-0.01, 0.01]) {
      const rearNotch = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.015, 0.016), goldMat);
      rearNotch.position.set(sx, 0.086, 0.048);
      spinPivot.add(rearNotch);
    }

    // 2. Sculpted Octagonal Tapered Barrel + Ventilated Top Sighting Rib
    const barrelLen = isObsidian ? 0.255 : 0.285;
    const barrelCenterZ = -0.082 - barrelLen * 0.5;
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.024, barrelLen, 8), bodyMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.049, barrelCenterZ);
    spinPivot.add(barrel);

    // Ventilated Top Sighting Rib with 5 carved pillars
    const ribTop = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.007, barrelLen - 0.015), darkSteelMat);
    ribTop.position.set(0, 0.075, barrelCenterZ);
    spinPivot.add(ribTop);

    for (let v = 0; v < 5; v++) {
      const vz = -0.105 - v * ((barrelLen - 0.04) / 4.5);
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.012, 0.012), goldMat);
      pillar.position.set(0, 0.068, vz);
      spinPivot.add(pillar);
    }

    // Under-barrel Full-Lug Shroud + Ejector Rod Tube
    const lug = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.024, barrelLen * 0.88), darkSteelMat);
    lug.position.set(0, 0.024, barrelCenterZ + 0.012);
    spinPivot.add(lug);

    const ejectorRod = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0055, barrelLen * 0.72, 10), goldMat);
    ejectorRod.rotation.x = Math.PI / 2;
    ejectorRod.position.set(0, 0.016, barrelCenterZ + 0.025);
    spinPivot.add(ejectorRod);

    // Recessed Luminous Silverium / Gold Conduit Veins along barrel flats
    for (const side of [-1, 1]) {
      const vein = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.0065, barrelLen * 0.82), silverVeinMat);
      vein.position.set(side * 0.021, 0.045, barrelCenterZ);
      spinPivot.add(vein);
    }

    // Muzzle Crown, Engraved Gold Collar, Brass Target Front Blade & Dark Recessed Bore
    const muzzleZ = -0.082 - barrelLen;
    const crownBand = new THREE.Mesh(new THREE.CylinderGeometry(0.0235, 0.0235, 0.022, 12), goldMat);
    crownBand.rotation.x = Math.PI / 2;
    crownBand.position.set(0, 0.049, muzzleZ + 0.018);
    spinPivot.add(crownBand);

    const frontSight = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.02, 0.024), goldMat);
    frontSight.position.set(0, 0.084, muzzleZ + 0.022);
    spinPivot.add(frontSight);

    const bore = new THREE.Mesh(
      new THREE.CylinderGeometry(0.01, 0.01, 0.02, 12),
      new THREE.MeshBasicMaterial({ color: 0x040507 }),
    );
    bore.rotation.x = Math.PI / 2;
    bore.position.set(0, 0.049, muzzleZ + 0.004);
    spinPivot.add(bore);

    // Muzzle World Marker & Additive Muzzle Flash Star
    muzzleMarker.position.set(0, 0.049, muzzleZ - 0.03);
    spinPivot.add(muzzleMarker);

    const flashGeo = new THREE.OctahedronGeometry(0.095, 0);
    flashGeo.scale(1.15, 1.15, 2.3);
    const flashMat = new THREE.MeshBasicMaterial({
      color: isObsidian ? 0xffcb78 : 0xffd98a,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const muzzleFlashMesh = new THREE.Mesh(flashGeo, flashMat);
    muzzleFlashMesh.position.set(0, 0.049, muzzleZ - 0.05);
    spinPivot.add(muzzleFlashMesh);

    // 3. Swing-out Scalloped 6-Chamber Rotating Fluted Cylinder
    const swingDir = isObsidian ? 1 : -1;
    cylinderSwingPivot.position.set(swingDir * 0.026, 0.004, -0.024);
    spinPivot.add(cylinderSwingPivot);

    cylinderDrum.position.set(-swingDir * 0.026, 0.032, 0);
    cylinderSwingPivot.add(cylinderDrum);

    const cylCore = new THREE.Mesh(new THREE.CylinderGeometry(0.039, 0.039, 0.096, 24), bodyMat);
    cylCore.rotation.x = Math.PI / 2;
    cylinderDrum.add(cylCore);

    // Gold decorative cylinder ratchet rings
    for (const cz of [-0.043, 0.043]) {
      const cRing = new THREE.Mesh(new THREE.TorusGeometry(0.0385, 0.0028, 6, 24), goldMat);
      cRing.position.z = cz;
      cylinderDrum.add(cRing);
    }

    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      // Fluted dark recessed grooves between chambers
      const flute = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0055, 0.076, 8), darkSteelMat);
      flute.rotation.x = Math.PI / 2;
      flute.position.set(Math.cos(a + Math.PI / 6) * 0.0375, Math.sin(a + Math.PI / 6) * 0.0375, 0);
      cylinderDrum.add(flute);

      // Visible recessed brass / luminous Silverium cartridge primers at rear of cylinder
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

    // 4. Sculpted Curved Single-Action Spur Hammer (ExtrudeGeometry!)
    hammerPivot.position.set(0, 0.048, 0.072);
    const hamShape = new THREE.Shape();
    hamShape.moveTo(-0.008, 0);
    hamShape.lineTo(0.008, 0);
    hamShape.quadraticCurveTo(0.016, 0.028, 0.026, 0.044);
    hamShape.lineTo(0.012, 0.048);
    hamShape.quadraticCurveTo(0.002, 0.032, -0.008, 0.024);
    hamShape.closePath();
    const hamGeo = new THREE.ExtrudeGeometry(hamShape, {
      depth: 0.012,
      bevelEnabled: true,
      bevelThickness: 0.002,
      bevelSize: 0.002,
      bevelSegments: 2,
    });
    hamGeo.translate(0, 0, -0.006);
    hamGeo.rotateY(-Math.PI / 2);
    const hamMesh = new THREE.Mesh(hamGeo, goldMat);
    hammerPivot.add(hamMesh);
    spinPivot.add(hammerPivot);

    // 5. Ornate Curved Art Nouveau Trigger Guard (TubeGeometry!) & Curved Trigger
    const guardCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.022, -0.046),
      new THREE.Vector3(0, -0.062, -0.028),
      new THREE.Vector3(0, -0.068, 0.014),
      new THREE.Vector3(0, -0.046, 0.044),
      new THREE.Vector3(0, -0.022, 0.048),
    ]);
    const guardMesh = new THREE.Mesh(new THREE.TubeGeometry(guardCurve, 20, 0.0046, 8, false), goldMat);
    spinPivot.add(guardMesh);

    const trigger = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.028, 0.008), goldMat);
    trigger.position.set(0, -0.04, 0.014);
    trigger.rotation.x = 0.28;
    spinPivot.add(trigger);

    // 6. Contoured Bird's-Head Checkered Walnut Grip (Beveled ExtrudeGeometry!)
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
    const gripMesh = new THREE.Mesh(gripGeo, walnutMat);
    spinPivot.add(gripMesh);

    // Ornate Gold Butt Cap & Medallion
    const buttCap = new THREE.Mesh(new THREE.SphereGeometry(0.024, 12, 10), goldMat);
    buttCap.scale.set(0.95, 0.55, 1.35);
    buttCap.position.set(0, -0.154, 0.105);
    spinPivot.add(buttCap);

    // 7. Tailored Detective Gloved Hand, Silk Lace Cuff Trim & Embroidered Navy Coat Sleeve
    const handSide = isObsidian ? -1 : 1;
    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.092, 0.084), gloveMat);
    palm.position.set(handSide * 0.005, -0.082, 0.105);
    palm.rotation.x = 0.32;
    spinPivot.add(palm);

    // Articulated trigger finger & thumb bolster
    const finger = new THREE.Mesh(new THREE.CapsuleGeometry(0.011, 0.042, 4, 8), gloveMat);
    finger.rotation.x = Math.PI / 2 - 0.15;
    finger.position.set(handSide * 0.028, -0.042, 0.045);
    spinPivot.add(finger);

    const silkRuffle = new THREE.Mesh(new THREE.CylinderGeometry(0.049, 0.052, 0.026, 14), silkTrimMat);
    silkRuffle.rotation.x = Math.PI / 2 - 0.16;
    silkRuffle.position.set(handSide * 0.014, -0.112, 0.138);
    spinPivot.add(silkRuffle);

    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.27, 14), coatCuffMat);
    forearm.rotation.x = Math.PI / 2 - 0.16;
    forearm.position.set(handSide * 0.022, -0.138, 0.258);
    spinPivot.add(forearm);

    const cuffGold = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.007, 8, 18), goldMat);
    cuffGold.position.set(handSide * 0.016, -0.118, 0.156);
    cuffGold.rotation.x = 0.16;
    spinPivot.add(cuffGold);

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
    const gloveMat = new THREE.MeshStandardMaterial({ color: 0x19171e, roughness: 0.58, metalness: 0.12 });
    const coatCuffMat = new THREE.MeshStandardMaterial({ color: 0x131d2f, roughness: 0.62, metalness: 0.14 });
    const fanPalm = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.026, 0.095), gloveMat);
    const fanCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.05, 0.18, 12), coatCuffMat);
    fanCuff.rotation.z = Math.PI / 2;
    fanCuff.position.set(-0.11, -0.01, 0.04);
    this.fanHand.add(fanPalm, fanCuff);
    this.fanHand.visible = false;
    this.rightRev.group.add(this.fanHand);
  }

  /**
   * Sculpted Victorian "NOCTURNE" Silver Sabre with diamond-profile tapering blade,
   * 3-strand Art Nouveau swept-hilt TubeGeometry basket guard, ribbed grip, and crystal pommel.
   */
  private buildSculptedNocturneSabre(): void {
    const bladeSilverMat = new THREE.MeshStandardMaterial({
      map: this.textures.silverFiligree,
      normalMap: this.textures.silverFiligreeNormal,
      normalScale: new THREE.Vector2(0.8, 0.8),
      color: 0xf0f6ff,
      roughness: 0.1,
      metalness: 0.98,
      envMapIntensity: 2.0,
    });

    this.sabreBladeGlowMat = new THREE.MeshStandardMaterial({
      color: 0xb0f0ff,
      emissive: 0x62d2ff,
      emissiveIntensity: 1.8,
      roughness: 0.08,
      metalness: 0.72,
    });

    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xe2bc6e,
      roughness: 0.18,
      metalness: 0.96,
      envMapIntensity: 1.9,
    });

    const gloveMat = new THREE.MeshStandardMaterial({ color: 0x19171e, roughness: 0.58, metalness: 0.12 });
    const coatCuffMat = new THREE.MeshStandardMaterial({ color: 0x131d2f, roughness: 0.62, metalness: 0.14 });

    // Diamond cross-section extruded blade!
    const bladeProfile = new THREE.Shape();
    bladeProfile.moveTo(0, 0.022);
    bladeProfile.lineTo(0.0085, 0);
    bladeProfile.lineTo(0, -0.018);
    bladeProfile.lineTo(-0.0085, 0);
    bladeProfile.closePath();

    const bladeGeo = new THREE.ExtrudeGeometry(bladeProfile, { depth: 0.92, bevelEnabled: false });
    bladeGeo.translate(0, 0, -0.97);
    const bladeCore = new THREE.Mesh(bladeGeo, bladeSilverMat);
    this.sabreGroup.add(bladeCore);

    // Luminous Liquid-Silverium fuller cutting edge
    const edgeGlow = new THREE.Mesh(new THREE.BoxGeometry(0.0045, 0.01, 0.9), this.sabreBladeGlowMat);
    edgeGlow.position.set(0, 0.022, -0.52);
    this.sabreGroup.add(edgeGlow);

    // Tapered needle rapier tip
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.18, 4), bladeSilverMat);
    tip.rotation.x = -Math.PI / 2;
    tip.rotation.z = Math.PI / 4;
    tip.position.set(0, 0.002, -1.06);
    this.sabreGroup.add(tip);

    // 3-Strand Art Nouveau Swept-Hilt Basket Guard (TubeGeometry!)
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

    // Ribbed LatheGeometry Handle + Faceted Crystal Pommel
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.018, 0.16, 12), gloveMat);
    handle.rotation.x = Math.PI / 2;
    handle.position.set(0, 0, 0.03);
    this.sabreGroup.add(handle);

    const pommel = new THREE.Mesh(new THREE.OctahedronGeometry(0.026, 0), goldMat);
    pommel.position.set(0, 0, 0.12);
    this.sabreGroup.add(pommel);

    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.064, 0.082), gloveMat);
    hand.position.set(0, -0.01, 0.035);
    this.sabreGroup.add(hand);

    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.054, 0.24, 12), coatCuffMat);
    sleeve.rotation.x = Math.PI / 2;
    sleeve.position.set(-0.02, -0.03, 0.19);
    this.sabreGroup.add(sleeve);

    const sleeveGold = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.007, 8, 16), goldMat);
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

    const targetAds = this.aiming && this.stance === 'revolver' && !this.reloading && !this.fanning ? 1 : 0;
    this.adsAmount = THREE.MathUtils.lerp(this.adsAmount, targetAds, Math.min(1, dt * 16));

    this.swayX = THREE.MathUtils.lerp(this.swayX, 0, Math.min(1, dt * 11));
    this.swayY = THREE.MathUtils.lerp(this.swayY, 0, Math.min(1, dt * 11));
    this.bobPhase += isGrounded && moveSpeedRatio > 0.08 ? dt * (8.5 + moveSpeedRatio * 4.5) : dt * 1.6;
    const bobAmp = isGrounded ? (0.004 + moveSpeedRatio * 0.011) * (1 - this.adsAmount * 0.8) : 0.002;
    const bobX = Math.cos(this.bobPhase * 0.5) * bobAmp;
    const bobY = Math.abs(Math.sin(this.bobPhase)) * bobAmp * 1.25;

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

    const hideRight = this.stance === 'sabre' ? 1 : this.sabreActionTimer > 0 ? 0.55 : 0;
    const rightX =
      this.stance === 'dual'
        ? 0.215 + hideRight * 0.16
        : THREE.MathUtils.lerp(0.185, 0.0, this.adsAmount) + hideRight * 0.16;
    const rightY = THREE.MathUtils.lerp(-0.142, -0.118, this.adsAmount) - hideRight * 0.28;
    const rightZ = THREE.MathUtils.lerp(-0.42, -0.37, this.adsAmount) + this.rightRev.recoilPos;

    this.rightRev.group.position.set(rightX + bobX + this.swayX, rightY - bobY + this.swayY, rightZ);
    this.rightRev.group.rotation.set(
      this.rightRev.recoilPitch - reloadOpen * 0.42 + (this.fanning ? -0.05 : 0.02),
      0.06 * (1 - this.adsAmount) + this.swayX * 1.4,
      reloadOpen * 0.48 + (this.fanning && this.stance === 'revolver' ? 0.28 : this.stance === 'dual' ? -0.08 : 0),
    );
    this.rightRev.spinPivot.rotation.x = flourishX;

    const showLeft = this.stance === 'dual' && this.sabreActionTimer <= 0;
    const targetLeftY = showLeft ? -0.142 - bobY + this.swayY : -0.78;
    this.leftRev.group.position.set(
      -0.215 - bobX + this.swayX,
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
