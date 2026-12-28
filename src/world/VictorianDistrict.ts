import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  createDriftingMistMaterial,
  createVolumetricGodrayMaterial,
  enhanceWetStreetMaterial,
  updateWetSurfaceTime,
} from '../engine/CinematicShaders';
import { clonePbrRepeat, PbrAssetBundle } from '../engine/PbrTextureLoader';
import {
  CoverPoint,
  MissionObjective,
  WalkablePlatform,
  WorldBoxCollider,
  WorldCylinderCollider,
} from '../types';

export interface SectorSpawnSpec {
  sector: number;
  x: number;
  y: number;
  z: number;
  archetype: 'rifleman' | 'gunman' | 'enforcer' | 'duelist' | 'commander';
}

export interface ExplosiveCanister {
  id: number;
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  position: THREE.Vector3;
  active: boolean;
}

interface LampAnchor {
  pos: THREE.Vector3;
  color: number;
  intensity: number;
  distance: number;
  phase: number;
}

/**
 * AAA Multi-Lane Victorian Silvernia FPS Mission Level (135m):
 * Designed around clear FPS sightlines, leading lines, 3-lane cover flow, vertical flanking,
 * and Silver Palace golden-blue twilight readability:
 * - Sector 0 (z: +58 -> +18): Royal Market Boulevard — elevated start terrace, 16m immediate ambush
 *   around overturned Royal Carriage, East elevated marble balcony (y=2.4m), West covered shop arcade!
 * - Sector 1 (z: +18 -> -14): Twin-Tier Stone Viaduct — dual crimson-carpeted grand staircases up to
 *   y=3.2m overpass bridge, vaulted carriage arch below, smuggler side-arch flank!
 * - Sector 2 (z: -14 -> -44): Sunlit Fountain Plaza & Cloister Galleries — wide 36m civic square,
 *   2-tier ivory fountain, circular cover benches, flanking colonnades, brazier-lit cathedral steps!
 * - Sector 3 (z: -44 -> -72): Silvernia Cathedral Nave — golden diagonal sunbeams, crimson aisle
 *   carpet leading straight to the High Altar Dais & Rose Stained-Glass Window!
 */
export class VictorianDistrict {
  public readonly group = new THREE.Group();
  public readonly boxColliders: WorldBoxCollider[] = [];
  public readonly cylinderColliders: WorldCylinderCollider[] = [];
  public readonly platforms: WalkablePlatform[] = [];
  public readonly bulletBlockMeshes: THREE.Object3D[] = [];
  public readonly coverPoints: CoverPoint[] = [];
  public readonly sectorSpawns: SectorSpawnSpec[] = [];
  public readonly objectives: MissionObjective[] = [];
  public readonly canisters: ExplosiveCanister[] = [];

  private nextCoverId = 1;
  private nextCanisterId = 1;
  private lampAnchors: LampAnchor[] = [];
  private activeLampPool: THREE.PointLight[] = [];
  private godrayMats: THREE.ShaderMaterial[] = [];
  private mistMats: THREE.ShaderMaterial[] = [];
  private brazierFlames: { mesh: THREE.Object3D; baseScale: number; phase: number }[] = [];
  private bannerMeshes: { mesh: THREE.Mesh; phase: number }[] = [];

  private sunLight!: THREE.DirectionalLight;
  private sunTarget = new THREE.Object3D();
  private rainLines!: THREE.LineSegments;
  private rainPositions!: Float32Array;
  private contactShadowTex!: THREE.CanvasTexture;
  private flameTex!: THREE.CanvasTexture;

  // Calibrated High-Visibility Silver Palace PBR Materials
  private matRoad!: THREE.MeshStandardMaterial;
  private matSidewalk!: THREE.MeshStandardMaterial;
  private matStone!: THREE.MeshStandardMaterial;
  private matStoneTrim!: THREE.MeshStandardMaterial;
  private matFacade!: THREE.MeshStandardMaterial;
  private matSlateRoof!: THREE.MeshStandardMaterial;
  private matTimber!: THREE.MeshStandardMaterial;
  private matDarkIron!: THREE.MeshStandardMaterial;
  private matBrass!: THREE.MeshStandardMaterial;
  private matCarriageBody!: THREE.MeshStandardMaterial;
  private matCrimsonBanner!: THREE.MeshStandardMaterial;
  private matAwningStripe!: THREE.MeshStandardMaterial;
  private matCarpet!: THREE.MeshStandardMaterial;
  private matLampFlame!: THREE.MeshBasicMaterial;
  private matCathedralFloor!: THREE.MeshStandardMaterial;

  constructor(private readonly scene: THREE.Scene, private readonly pbr: PbrAssetBundle) {
    this.contactShadowTex = this.createContactShadowTexture();
    this.flameTex = this.createFlameTexture();
    this.initMaterials();
    this.setupLightingAndFog();
    this.buildStreetsAndPlatforms();
    this.buildSector1MarketBoulevard();
    this.buildSector2ViaductBridge();
    this.buildSector3FountainCourtyard();
    this.buildSector4CathedralSanctum();
    this.batchStaticGeometry();
    this.buildInteractiveCanisters();
    this.buildAtmosphericMistAndLightRain();
    this.defineObjectivesAndSpawns();
    this.scene.add(this.group);
  }

  private createFlameTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 96;
    const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(32, 62, 2, 32, 52, 30);
    g.addColorStop(0, 'rgba(255, 250, 220, 1.0)');
    g.addColorStop(0.28, 'rgba(255, 190, 75, 0.92)');
    g.addColorStop(0.62, 'rgba(235, 92, 24, 0.48)');
    g.addColorStop(1, 'rgba(180, 40, 10, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 96);
    return new THREE.CanvasTexture(c);
  }

  private createContactShadowTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    g.addColorStop(0, 'rgba(8, 12, 20, 0.58)');
    g.addColorStop(0.55, 'rgba(8, 12, 20, 0.28)');
    g.addColorStop(1, 'rgba(8, 12, 20, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    return tex;
  }

  private addContactShadow(x: number, y: number, z: number, sx: number, sz: number): void {
    const mat = new THREE.MeshBasicMaterial({
      map: this.contactShadowTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(sx, sz), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y + 0.015, z);
    m.raycast = () => {};
    this.group.add(m);
  }

  private initMaterials(): void {
    const roadMaps = clonePbrRepeat(this.pbr.cobblestone, 6, 38);
    this.matRoad = enhanceWetStreetMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xb4bcc8,
        map: roadMaps.map,
        normalMap: roadMaps.normalMap,
        normalScale: new THREE.Vector2(1.1, 1.1),
        roughnessMap: roadMaps.roughnessMap,
        roughness: 0.7,
        metalness: 0.08,
        envMapIntensity: 0.92,
      }),
      0.74,
    );

    const sidewalkMaps = clonePbrRepeat(this.pbr.stone, 2.5, 34);
    this.matSidewalk = new THREE.MeshStandardMaterial({
      color: 0xc2beb6,
      map: sidewalkMaps.map,
      normalMap: sidewalkMaps.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: sidewalkMaps.roughnessMap,
      roughness: 0.76,
      metalness: 0.04,
      envMapIntensity: 0.58,
    });

    const stoneMaps = clonePbrRepeat(this.pbr.stone, 2.4, 2.4);
    this.matStone = new THREE.MeshStandardMaterial({
      color: 0xbab6ae,
      map: stoneMaps.map,
      normalMap: stoneMaps.normalMap,
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughnessMap: stoneMaps.roughnessMap,
      roughness: 0.82,
      metalness: 0.04,
      envMapIntensity: 0.52,
    });

    const trimMaps = clonePbrRepeat(this.pbr.stone, 4.2, 0.65);
    this.matStoneTrim = new THREE.MeshStandardMaterial({
      color: 0xc8c3b8,
      map: trimMaps.map,
      normalMap: trimMaps.normalMap,
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughnessMap: trimMaps.roughnessMap,
      roughness: 0.72,
      metalness: 0.05,
      envMapIntensity: 0.62,
    });

    const facadeMaps = clonePbrRepeat(this.pbr.facade, 2, 1.5);
    this.matFacade = new THREE.MeshStandardMaterial({
      color: 0xc8c4ba,
      map: facadeMaps.map,
      normalMap: facadeMaps.normalMap,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: facadeMaps.roughnessMap,
      roughness: 0.78,
      metalness: 0.05,
      emissive: new THREE.Color(0xffb458),
      emissiveMap: facadeMaps.emissiveMap,
      emissiveIntensity: 1.9,
      envMapIntensity: 0.62,
    });

    const slateMaps = clonePbrRepeat(this.pbr.slate, 4, 2);
    this.matSlateRoof = new THREE.MeshStandardMaterial({
      color: 0x6c7c92,
      map: slateMaps.map,
      normalMap: slateMaps.normalMap,
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughnessMap: slateMaps.roughnessMap,
      roughness: 0.52,
      metalness: 0.14,
      envMapIntensity: 0.85,
    });

    const timberMaps = clonePbrRepeat(this.pbr.timber, 1.5, 1.5);
    this.matTimber = new THREE.MeshStandardMaterial({
      color: 0x9c826a,
      map: timberMaps.map,
      normalMap: timberMaps.normalMap,
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughnessMap: timberMaps.roughnessMap,
      roughness: 0.78,
      metalness: 0.05,
      envMapIntensity: 0.52,
    });

    this.matDarkIron = new THREE.MeshStandardMaterial({
      color: 0x262c36,
      roughness: 0.36,
      metalness: 0.85,
      envMapIntensity: 0.95,
    });

    this.matBrass = new THREE.MeshStandardMaterial({
      color: 0xd0ac64,
      roughness: 0.26,
      metalness: 0.9,
      envMapIntensity: 1.15,
    });

    this.matCarriageBody = new THREE.MeshStandardMaterial({
      color: 0x242a34,
      map: this.pbr.leather.map,
      normalMap: this.pbr.leather.normalMap,
      normalScale: new THREE.Vector2(0.5, 0.5),
      roughness: 0.26,
      metalness: 0.24,
      envMapIntensity: 1.25,
    });

    this.matCrimsonBanner = new THREE.MeshStandardMaterial({
      color: 0x841a26,
      roughness: 0.74,
      metalness: 0.06,
      side: THREE.DoubleSide,
    });

    this.matAwningStripe = new THREE.MeshStandardMaterial({
      color: 0x6e1e28,
      roughness: 0.78,
      metalness: 0.04,
      side: THREE.DoubleSide,
    });

    this.matCarpet = new THREE.MeshStandardMaterial({
      color: 0x7a1a26,
      roughness: 0.85,
      metalness: 0.02,
    });

    this.matLampFlame = new THREE.MeshBasicMaterial({
      color: 0xffd88a,
    });

    const cathFloorMaps = clonePbrRepeat(this.pbr.stone, 5, 7);
    this.matCathedralFloor = enhanceWetStreetMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xa4aab4,
        map: cathFloorMaps.map,
        normalMap: cathFloorMaps.normalMap,
        normalScale: new THREE.Vector2(0.65, 0.65),
        roughnessMap: cathFloorMaps.roughnessMap,
        roughness: 0.36,
        metalness: 0.1,
        envMapIntensity: 1.1,
      }),
      0.38,
    );
  }

  private setupLightingAndFog(): void {
    // Rich Silver Palace Blue-Hour / Golden-Dusk atmosphere (crystal clear + deep cinematic shadow drama!)
    this.scene.fog = new THREE.FogExp2(0x2a384e, 0.0086);

    // Balanced twilight sky + warm stone bounce hemisphere fill (sculpted shadows without black crushing!)
    const hemi = new THREE.HemisphereLight(0x82b0e0, 0x524236, 0.78);
    this.group.add(hemi);

    // Low-angle Golden-Amber Afternoon Twilight Sun slicing diagonally across streets & arches!
    this.sunLight = new THREE.DirectionalLight(0xffd29e, 2.15);
    this.sunLight.position.set(-24, 32, 22);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 6;
    this.sunLight.shadow.camera.far = 96;
    const d = 30;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.03;
    this.sunLight.target = this.sunTarget;
    this.group.add(this.sunLight, this.sunTarget);

    // Cool cerulean twilight backlight rim separating silhouettes cleanly
    const coolRim = new THREE.DirectionalLight(0x7caae0, 0.64);
    coolRim.position.set(22, 24, -32);
    this.group.add(coolRim);

    // Pool of 8 warm dynamic PointLights assigned to nearest gaslamps/braziers around player
    for (let i = 0; i < 8; i++) {
      const pl = new THREE.PointLight(0xff9c42, 0, 26, 1.6);
      this.group.add(pl);
      this.activeLampPool.push(pl);
    }
  }

  private addBoxCollider(
    cx: number,
    cy: number,
    cz: number,
    w: number,
    h: number,
    d: number,
    blocksBullets = true,
    isCover = false,
  ): void {
    this.boxColliders.push({
      minX: cx - w * 0.5,
      maxX: cx + w * 0.5,
      minY: cy - h * 0.5,
      maxY: cy + h * 0.5,
      minZ: cz - d * 0.5,
      maxZ: cz + d * 0.5,
      blocksBullets,
      isCover,
    });
  }

  private addSolidBlock(
    cx: number,
    cy: number,
    cz: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    opts: { collider?: boolean; bulletBlock?: boolean; isCover?: boolean; castShadow?: boolean } = {},
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(cx, cy, cz);
    mesh.castShadow = opts.castShadow ?? true;
    mesh.receiveShadow = true;
    this.group.add(mesh);
    if (opts.collider !== false) {
      this.addBoxCollider(cx, cy, cz, w, h, d, opts.bulletBlock !== false, opts.isCover ?? false);
    }
    if (opts.bulletBlock !== false) {
      this.bulletBlockMeshes.push(mesh);
    }
    return mesh;
  }

  private addCoverPoint(
    x: number,
    y: number,
    z: number,
    peekX: number,
    peekZ: number,
    faceX: number,
    faceZ: number,
    sector: number,
  ): void {
    this.coverPoints.push({
      id: this.nextCoverId++,
      position: new THREE.Vector3(x, y, z),
      peekOffset: new THREE.Vector3(peekX, 0, peekZ),
      faceDir: new THREE.Vector3(faceX, 0, faceZ).normalize(),
      sector,
      occupiedBy: null,
    });
  }

  /**
   * Builds a sculpted 4-legged Wrought-Iron Victorian Fire Brazier with glowing coal bed
   * and layered soft additive flame sprites (zero solid pyramid cones!).
   */
  private buildFireBrazier(x: number, y: number, z: number): void {
    const g = new THREE.Group();
    g.position.set(x, y, z);

    // 4 Slanted wrought-iron tripod legs + ring brace
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.04, 1.12, 6), this.matDarkIron);
      leg.position.set(Math.cos(a) * 0.24, 0.54, Math.sin(a) * 0.24);
      leg.rotation.z = -Math.cos(a) * 0.16;
      leg.rotation.x = Math.sin(a) * 0.16;
      leg.castShadow = true;
      g.add(leg);
    }
    const brace = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.025, 6, 12), this.matDarkIron);
    brace.rotation.x = Math.PI / 2;
    brace.position.y = 0.45;
    g.add(brace);

    // Ribbed wrought-iron & brass fire bowl + glowing ember coal mound
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.24, 0.28, 10), this.matDarkIron);
    bowl.position.y = 1.12;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.036, 6, 12), this.matBrass);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 1.25;
    const coals = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.5),
      new THREE.MeshBasicMaterial({ color: 0xff6e24 }),
    );
    coals.scale.set(1, 0.45, 1);
    coals.position.y = 1.2;
    g.add(bowl, rim, coals);

    // Layered soft glowing additive flame sprite (zero hard pyramid geometry!)
    const flameMat = new THREE.SpriteMaterial({
      map: this.flameTex,
      color: 0xffcf78,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const flame = new THREE.Sprite(flameMat);
    flame.position.y = 1.62;
    flame.scale.set(0.95, 1.28, 1);
    flame.name = 'brazierFlame';
    g.add(flame);
    this.brazierFlames.push({ mesh: flame, baseScale: 1.28, phase: Math.random() * Math.PI * 2 });

    this.group.add(g);
    this.addContactShadow(x, y, z, 1.1, 1.1);
    this.cylinderColliders.push({ x, z, radius: 0.4, minY: y, maxY: y + 1.5, blocksBullets: false });

    this.lampAnchors.push({
      pos: new THREE.Vector3(x, y + 1.9, z),
      color: 0xff9438,
      intensity: 28,
      distance: 22,
      phase: Math.random() * Math.PI * 2,
    });
  }

  /**
   * Builds a vertical hanging Royal Silvernia Crimson & Gold Banner — iconic architectural landmark & color contrast!
   */
  private buildRoyalBanner(x: number, y: number, z: number, rotY = 0, height = 3.4): void {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;

    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.25, 8), this.matBrass);
    rod.rotation.z = Math.PI / 2;
    g.add(rod);

    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(1.05, height), this.matCrimsonBanner);
    cloth.position.y = -height * 0.5;
    cloth.name = 'bannerCloth';
    g.add(cloth);
    this.bannerMeshes.push({ mesh: cloth, phase: Math.random() * Math.PI * 2 });

    // Gold emblem diamond & hem trim
    const trim = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.14, 0.025), this.matBrass);
    trim.position.set(0, -height + 0.18, 0.01);
    const crest = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), this.matBrass);
    crest.scale.set(0.85, 1.25, 0.15);
    crest.position.set(0, -height * 0.42, 0.02);
    g.add(trim, crest);

    this.group.add(g);
  }

  private buildStreetsAndPlatforms(): void {
    // 1. Main wet granite cobblestone boulevard & courtyard base
    const road = new THREE.Mesh(new THREE.PlaneGeometry(40, 126), this.matRoad);
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, 0, 9);
    road.receiveShadow = true;
    this.group.add(road);
    this.bulletBlockMeshes.push(road);

    // 2. Elevated Player Start Overlook Terrace (z: +62 -> +53, y = +0.7m) with wide stone steps down to the avenue!
    const terrace = new THREE.Mesh(new THREE.BoxGeometry(18, 0.72, 9.5), this.matSidewalk);
    terrace.position.set(0, 0.36, 58.5);
    terrace.receiveShadow = true;
    this.group.add(terrace);
    this.bulletBlockMeshes.push(terrace);
    this.platforms.push({ minX: -9.5, maxX: 9.5, minZ: 53.8, maxZ: 63.5, yStart: 0.72, yEnd: 0.72 });
    this.buildStoneStaircase(0, 53.8, 51.0, 13.5, 0.72, 0.0, 5, false);

    // 3. Raised Bath-Limestone Sidewalks along Gaslamp Boulevard & Viaduct
    for (const side of [-1, 1]) {
      const swX = side * 9.2;
      const sw = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.24, 78), this.matSidewalk);
      sw.position.set(swX, 0.12, 24);
      sw.receiveShadow = true;
      this.group.add(sw);
      this.bulletBlockMeshes.push(sw);

      const curb = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.26, 78), this.matStoneTrim);
      curb.position.set(side * 6.92, 0.13, 24);
      curb.castShadow = true;
      curb.receiveShadow = true;
      this.group.add(curb);

      this.platforms.push({ minX: swX - 2.2, maxX: swX + 2.2, minZ: -14, maxZ: 64, yStart: 0.24, yEnd: 0.24 });
    }

    // Rear Victorian Iron Entry Gate behind player start
    this.buildVictorianIronGate(0, 63.2, 22);
    this.addBoxCollider(0, 3, 63.8, 26, 6, 1.4, true, false);
  }

  private buildVictorianTownhouse(
    x: number,
    z: number,
    widthAlongZ: number,
    depthX: number,
    height: number,
    facingSign: 1 | -1,
    addAwning = false,
  ): void {
    const g = new THREE.Group();
    g.position.set(x, 0, z);

    const body = new THREE.Mesh(new THREE.BoxGeometry(depthX, height, widthAlongZ), this.matFacade);
    body.position.y = height * 0.5;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);
    this.bulletBlockMeshes.push(body);

    const faceX = facingSign * (depthX * 0.5);

    // Pale limestone rusticated ground plinth & cornice trim bands
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.46, 1.45, widthAlongZ + 0.16), this.matStoneTrim);
    plinth.position.set(faceX + facingSign * 0.16, 0.72, 0);
    plinth.receiveShadow = true;
    g.add(plinth);

    for (const cy of [4.6, height - 0.35]) {
      const cornice = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.54, widthAlongZ + 0.38), this.matStoneTrim);
      cornice.position.set(faceX + facingSign * 0.3, cy, 0);
      cornice.castShadow = true;
      cornice.receiveShadow = true;
      g.add(cornice);
    }

    // 3D Vertical Limestone Pilasters framing arched bays
    const bays = Math.max(2, Math.round(widthAlongZ / 4.2));
    for (let i = 0; i <= bays; i++) {
      const pz = -widthAlongZ * 0.5 + (i / bays) * widthAlongZ;
      const pilaster = new THREE.Mesh(new THREE.BoxGeometry(0.48, height, 0.62), this.matStoneTrim);
      pilaster.position.set(faceX + facingSign * 0.18, height * 0.5, pz);
      pilaster.castShadow = true;
      pilaster.receiveShadow = true;
      g.add(pilaster);
    }

    // Optional Victorian Burgundy Shopfront Awning along ground floor (adds warm color & silhouette rhythm!)
    if (addAwning) {
      const awning = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.14, widthAlongZ - 1.6), this.matAwningStripe);
      awning.position.set(faceX + facingSign * 1.1, 3.6, 0);
      awning.rotation.z = -facingSign * 0.28;
      awning.castShadow = true;
      g.add(awning);
    }

    // 2nd-floor wrought-iron Juliet balcony
    const balcY = 4.9;
    const balcSlab = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.2, widthAlongZ - 1.2), this.matStoneTrim);
    balcSlab.position.set(faceX + facingSign * 0.55, balcY, 0);
    balcSlab.castShadow = true;
    g.add(balcSlab);

    const railX = faceX + facingSign * 1.06;
    const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, widthAlongZ - 1.2), this.matDarkIron);
    topRail.position.set(railX, balcY + 0.92, 0);
    g.add(topRail);

    const postCount = Math.max(4, Math.floor((widthAlongZ - 1.4) / 1.15));
    for (let p = 0; p <= postCount; p++) {
      const pz = -(widthAlongZ - 1.4) * 0.5 + (p / postCount) * (widthAlongZ - 1.4);
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.92, 0.055), this.matDarkIron);
      post.position.set(railX, balcY + 0.46, pz);
      g.add(post);
    }

    // Clean Recessed Victorian Mansard Slate Roof + Stone Parapet Balustrade (ZERO overhanging triangles!)
    const parapet = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.95, widthAlongZ + 0.15), this.matStoneTrim);
    parapet.position.set(faceX + facingSign * 0.12, height + 0.48, 0);
    parapet.castShadow = true;
    g.add(parapet);

    const roofH = 2.6;
    const mansard = new THREE.Mesh(
      new THREE.BoxGeometry(depthX - 0.7, roofH, widthAlongZ - 0.5),
      this.matSlateRoof,
    );
    mansard.position.set(-facingSign * 0.2, height + roofH * 0.5, 0);
    mansard.castShadow = true;
    g.add(mansard);

    const ridgeCap = new THREE.Mesh(
      new THREE.BoxGeometry(depthX - 1.6, 0.75, widthAlongZ - 1.2),
      this.matSlateRoof,
    );
    ridgeCap.position.set(-facingSign * 0.3, height + roofH + 0.35, 0);
    g.add(ridgeCap);

    for (const cz of [-widthAlongZ * 0.28, widthAlongZ * 0.28]) {
      const stack = new THREE.Mesh(new THREE.BoxGeometry(1.05, 2.4, 1.3), this.matStone);
      stack.position.set(-facingSign * 0.7, height + roofH + 1.15, cz);
      g.add(stack);
    }

    this.group.add(g);
    this.addBoxCollider(x, height * 0.5, z, depthX + 0.5, height, widthAlongZ, true, false);
  }

  private buildGaslamp(x: number, y: number, z: number, colorHex = 0xffa64a, intensity = 24): void {
    const g = new THREE.Group();
    g.position.set(x, y, z);

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.26, 0.95, 8), this.matDarkIron);
    base.position.y = 0.475;
    base.castShadow = true;
    g.add(base);

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.11, 3.6, 8), this.matDarkIron);
    pole.position.y = 2.65;
    pole.castShadow = true;
    g.add(pole);

    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.1, 0.22, 8), this.matBrass);
    collar.position.y = 4.45;
    g.add(collar);

    const glass = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.16, 0.55, 6),
      new THREE.MeshBasicMaterial({ color: colorHex }),
    );
    glass.position.y = 4.82;
    g.add(glass);

    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.34, 6), this.matDarkIron);
    cap.position.y = 5.24;
    g.add(cap);

    const coneMat = createVolumetricGodrayMaterial(colorHex, 0.055);
    this.godrayMats.push(coneMat);
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 2.5, 4.1, 18, 1, true), coneMat);
    cone.position.y = 2.7;
    cone.raycast = () => {};
    g.add(cone);

    this.group.add(g);
    this.cylinderColliders.push({ x, z, radius: 0.26, minY: y, maxY: y + 5.2, blocksBullets: false });

    this.lampAnchors.push({
      pos: new THREE.Vector3(x, y + 4.75, z),
      color: colorHex,
      intensity,
      distance: 25,
      phase: Math.random() * Math.PI * 2,
    });
  }

  private buildHackneyCarriage(x: number, z: number, yaw: number, tilted = true): void {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = yaw;
    if (tilted) {
      g.rotation.z = 0.22;
      g.position.y = -0.12;
    }

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.24, 3.35), this.matTimber);
    chassis.position.set(0, 0.72, 0);
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    g.add(chassis);

    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.82, 1.56, 2.28), this.matCarriageBody);
    cab.position.set(0, 1.58, -0.15);
    cab.castShadow = true;
    cab.receiveShadow = true;
    g.add(cab);
    this.bulletBlockMeshes.push(cab);

    // Royal Gold & Crimson livery stripe along carriage flanks so it pops crisply!
    const trimBelt = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.14, 2.32), this.matBrass);
    trimBelt.position.set(0, 1.48, -0.15);
    const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.55, 1.1), this.matCrimsonBanner);
    doorPanel.position.set(0, 1.15, -0.15);
    g.add(trimBelt, doorPanel);

    const roof = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 0.98, 2.34, 12, 1, false, 0, Math.PI),
      this.matCarriageBody,
    );
    roof.rotation.z = Math.PI / 2;
    roof.rotation.x = Math.PI / 2;
    roof.scale.set(0.32, 1, 1);
    roof.position.set(0, 2.34, -0.15);
    g.add(roof);

    const seat = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.68, 0.78), this.matTimber);
    seat.position.set(0, 1.32, 1.34);
    seat.castShadow = true;
    g.add(seat);

    // Glowing warm brass coach lanterns
    for (const s of [-1, 1]) {
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.28, 0.18), this.matBrass);
      lamp.position.set(s * 0.92, 1.85, 1.05);
      const glow = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.21, 0.14), this.matLampFlame);
      glow.position.set(s * 0.92, 1.85, 1.05);
      g.add(lamp, glow);
    }

    const wheelSpecs: [number, number, number][] = [
      [-1.02, 0.56, 1.12],
      [1.02, 0.56, 1.12],
      [-1.05, 0.72, -1.05],
      [1.05, 0.72, -1.05],
    ];
    for (const [wx, wr, wz] of wheelSpecs) {
      const wheel = new THREE.Group();
      wheel.position.set(wx, wr, wz);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(wr, 0.055, 8, 20), this.matBrass);
      rim.rotation.y = Math.PI / 2;
      rim.castShadow = true;
      wheel.add(rim);
      for (let sp = 0; sp < 6; sp++) {
        const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, wr * 1.92, 5), this.matTimber);
        spoke.rotation.x = (sp / 6) * Math.PI;
        wheel.add(spoke);
      }
      g.add(wheel);
    }

    this.group.add(g);
    this.addContactShadow(x, 0, z, 3.6, 4.4);
    const sinA = Math.abs(Math.sin(yaw));
    const cosA = Math.abs(Math.cos(yaw));
    const bw = 2.1 * cosA + 3.5 * sinA;
    const bd = 2.1 * sinA + 3.5 * cosA;
    this.addBoxCollider(x, 1.25, z, bw, 2.4, bd, true, true);
  }

  private buildCoverBarricade(
    x: number,
    y: number,
    z: number,
    width: number,
    height = 1.18,
    depth = 0.92,
    kind: 'crate' | 'stone' = 'crate',
  ): void {
    this.addContactShadow(x, y, z, width + 0.9, depth + 0.9);
    if (kind === 'stone') {
      this.addSolidBlock(x, y + height * 0.5, z, width, height, depth, this.matStone, { isCover: true });
      const cap = new THREE.Mesh(new THREE.BoxGeometry(width + 0.2, 0.16, depth + 0.2), this.matStoneTrim);
      cap.position.set(x, y + height + 0.05, z);
      cap.castShadow = true;
      cap.receiveShadow = true;
      this.group.add(cap);
    } else {
      this.addSolidBlock(x, y + height * 0.5, z, width, height, depth, this.matTimber, { isCover: true });
      for (const sx of [-width * 0.44, width * 0.44]) {
        const band = new THREE.Mesh(new THREE.BoxGeometry(0.09, height + 0.02, depth + 0.05), this.matBrass);
        band.position.set(x + sx, y + height * 0.5, z);
        this.group.add(band);
      }
      if (width > 1.6) {
        const smallH = height * 0.66;
        const small = new THREE.Mesh(new THREE.BoxGeometry(0.85, smallH, 0.85), this.matTimber);
        small.position.set(x + width * 0.5 + 0.34, y + smallH * 0.5, z + 0.24);
        small.rotation.y = 0.24;
        small.castShadow = true;
        small.receiveShadow = true;
        this.group.add(small);
        this.bulletBlockMeshes.push(small);
      }
    }
  }

  private buildVictorianIronGate(x: number, z: number, width: number): void {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const barCount = Math.floor(width / 0.55);
    for (let i = 0; i <= barCount; i++) {
      const bx = -width * 0.5 + (i / barCount) * width;
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 3.6, 6), this.matDarkIron);
      bar.position.set(bx, 1.8, 0);
      g.add(bar);
      const spear = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.28, 4), this.matBrass);
      spear.position.set(bx, 3.72, 0);
      g.add(spear);
    }
    for (const ry of [0.7, 3.1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(width, 0.1, 0.1), this.matDarkIron);
      rail.position.set(0, ry, 0);
      g.add(rail);
    }
    this.group.add(g);
  }

  private buildSector1MarketBoulevard(): void {
    // 3D Bath-Limestone Townhouses framing the Boulevard with shop awnings on West arcade!
    const facadeSpecs: [number, number, number][] = [
      [54, 16, 15.5],
      [38, 16, 17.5],
      [22, 15, 16.0],
    ];
    for (const [z, w, h] of facadeSpecs) {
      this.buildVictorianTownhouse(-14.6, z, w, 6.8, h, 1, true);
      this.buildVictorianTownhouse(14.6, z, w, 6.8, h + 0.8, -1, false);
    }

    // Royal Crimson & Gold Banners framing sightline down the boulevard!
    this.buildRoyalBanner(-10.1, 8.8, 46, Math.PI / 2, 3.6);
    this.buildRoyalBanner(10.1, 8.8, 46, -Math.PI / 2, 3.6);
    this.buildRoyalBanner(-10.1, 8.8, 30, Math.PI / 2, 3.6);
    this.buildRoyalBanner(10.1, 8.8, 30, -Math.PI / 2, 3.6);

    // === EAST ELEVATED MARBLE BALCONY FLANKING DECK (y = 2.4m, x: +7.4..+10.8, z: +44..+24) ===
    // Gives immediate early-level 3-lane vertical combat!
    const balcY = 2.4;
    const balcDeck = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.36, 19.5), this.matStoneTrim);
    balcDeck.position.set(9.1, balcY - 0.18, 34.0);
    balcDeck.castShadow = true;
    balcDeck.receiveShadow = true;
    this.group.add(balcDeck);
    this.bulletBlockMeshes.push(balcDeck);
    this.platforms.push({ minX: 7.2, maxX: 11.0, minZ: 24.2, maxZ: 43.8, yStart: balcY, yEnd: balcY });

    // Waist-high carved stone parapet overlooking the carriage ambush below!
    this.addSolidBlock(7.45, balcY + 0.52, 34.0, 0.36, 1.04, 18.8, this.matStoneTrim, { isCover: true });
    for (const pz of [43, 34, 25]) {
      this.addSolidBlock(7.5, balcY * 0.5, pz, 0.65, balcY, 0.65, this.matStone);
    }
    this.addCoverPoint(8.7, balcY, 31.0, -0.8, 0.4, -0.7, 0.7, 0);

    // Clearly marked Crimson-Carpeted Marble Stairs climbing UP onto East Balcony (z: +50 -> +43.8)
    // and descending at North end (z: +24.2 -> +18.8)!
    this.buildStoneStaircase(9.1, 50.0, 43.8, 2.8, 0.24, balcY, 10, true);
    this.buildStoneStaircase(9.1, 24.2, 18.8, 2.8, balcY, 0.24, 9, true);
    this.buildFireBrazier(7.2, 0.24, 50.5);

    // West Covered Market Arcade Colonnade Posts (x = -7.3) creating a sheltered left flank route!
    for (const cz of [48, 41, 34, 27]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 3.6, 10), this.matStoneTrim);
      col.position.set(-7.3, 1.95, cz);
      col.castShadow = true;
      this.group.add(col);
      this.cylinderColliders.push({ x: -7.3, z: cz, radius: 0.34, minY: 0, maxY: 3.8, blocksBullets: true });
    }

    // Warm Street Gaslamps illuminating both curbs
    this.buildGaslamp(-6.6, 0.24, 51, 0xffaa4c, 24);
    this.buildGaslamp(6.6, 0.24, 42, 0xffaa4c, 24);
    this.buildGaslamp(-6.6, 0.24, 32, 0xffaa4c, 26);
    this.buildGaslamp(6.6, 0.24, 22, 0xffaa4c, 24);

    // === IMMEDIATE READABLE STREET COVER (12m -> 28m ahead of spawn!) ===
    // Low player entry stone planter cover (left & right with generous center sightline!)
    this.buildCoverBarricade(-4.2, 0, 48.0, 2.5, 1.12, 0.85, 'stone');
    this.buildCoverBarricade(3.8, 0, 47.0, 2.2, 1.12, 0.85, 'crate');

    // Overturned Royal Black-and-Gold Hackney Carriage right at z = 41 (16m from spawn!)
    this.buildHackneyCarriage(-1.8, 41.0, 0.42, true);
    this.addCoverPoint(-1.5, 0, 38.0, 1.6, 0.2, 0, 1, 0);

    // East crate barricade right at z = 37 (20m from spawn!)
    this.buildCoverBarricade(3.4, 0, 37.5, 2.5, 1.18, 0.9, 'crate');
    this.addCoverPoint(3.3, 0, 35.8, -1.4, 0.1, 0, 1, 0);

    // Mid-avenue forward checkpoint barricades before Viaduct
    this.buildCoverBarricade(-3.8, 0, 27.5, 2.6, 1.18, 0.9, 'stone');
    this.buildCoverBarricade(2.2, 0, 26.0, 2.5, 1.18, 0.9, 'crate');
    this.addCoverPoint(-3.6, 0, 25.8, 1.5, 0.1, 0, 1, 0);
    this.addCoverPoint(2.2, 0, 24.4, -1.4, 0.1, 0, 1, 0);
  }

  private buildSector2ViaductBridge(): void {
    this.buildVictorianTownhouse(-14.6, 6, 16, 6.8, 18.0, 1, false);
    this.buildVictorianTownhouse(14.6, 6, 16, 6.8, 17.2, -1, false);
    this.buildVictorianTownhouse(-14.6, -7, 13, 6.8, 15.5, 1, false);
    this.buildVictorianTownhouse(14.6, -7, 13, 6.8, 16.0, -1, false);

    // === GRAND 3-ARCH GOTHIC VIADUCT OVERPASS BRIDGE AT z = +4 (y = 3.2m) ===
    const deckY = 3.2;
    const bridgeZ = 4.0;
    const bridgeDepth = 6.2;

    for (const px of [-10.2, -4.4, 4.4, 10.2]) {
      this.addSolidBlock(px, 1.65, bridgeZ, 1.55, 3.3, bridgeDepth, this.matStone);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.36, bridgeDepth + 0.3), this.matStoneTrim);
      cap.position.set(px, 3.1, bridgeZ);
      this.group.add(cap);
    }

    const deck = new THREE.Mesh(new THREE.BoxGeometry(22.4, 0.42, bridgeDepth), this.matStoneTrim);
    deck.position.set(0, deckY - 0.21, bridgeZ);
    deck.castShadow = true;
    deck.receiveShadow = true;
    this.group.add(deck);
    this.bulletBlockMeshes.push(deck);

    this.platforms.push({
      minX: -11.0,
      maxX: 11.0,
      minZ: bridgeZ - bridgeDepth * 0.5,
      maxZ: bridgeZ + bridgeDepth * 0.5,
      yStart: deckY,
      yEnd: deckY,
    });

    // Load-bearing stone arch ribs seated cleanly underneath the y=3.2m bridge deck!
    for (const [ax, radius, springY] of [
      [0, 2.9, 0.0],
      [-7.3, 1.95, 0.85],
      [7.3, 1.95, 0.85],
    ]) {
      for (const az of [bridgeZ - bridgeDepth * 0.46, bridgeZ + bridgeDepth * 0.46]) {
        const arch = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.28, 8, 22, Math.PI), this.matStoneTrim);
        arch.position.set(ax, springY, az);
        arch.castShadow = true;
        this.group.add(arch);
      }
    }

    // Iconic Royal Crimson Banners draped from the Viaduct Overpass!
    this.buildRoyalBanner(-4.4, 3.6, bridgeZ + 3.25, 0, 2.6);
    this.buildRoyalBanner(4.4, 3.6, bridgeZ + 3.25, 0, 2.6);

    // Bridge Tactical Parapet Walls (waist-high cover on bridge!)
    this.addSolidBlock(-2.0, deckY + 0.54, bridgeZ + bridgeDepth * 0.5 - 0.22, 16.5, 1.08, 0.42, this.matStoneTrim, {
      isCover: true,
    });
    this.addSolidBlock(2.0, deckY + 0.54, bridgeZ - bridgeDepth * 0.5 + 0.22, 16.5, 1.08, 0.42, this.matStoneTrim, {
      isCover: true,
    });

    this.addCoverPoint(-1.8, deckY, bridgeZ + 1.8, 0, 0.4, 0, 1, 1);
    this.addCoverPoint(2.4, deckY, bridgeZ + 1.8, 0, 0.4, 0, 1, 1);

    // Crimson-Carpeted Broad Stone Staircases UP (East) & DOWN (West) + Fire Braziers marking entry!
    this.buildStoneStaircase(8.9, 16.2, 7.1, 2.6, 0.24, deckY, 14, true);
    this.buildStoneStaircase(-8.9, 0.9, -8.2, 2.6, deckY, 0.24, 14, true);
    this.buildFireBrazier(7.2, 0.24, 16.8);
    this.buildFireBrazier(-7.2, 0.24, -8.8);

    this.buildGaslamp(-3.6, deckY, bridgeZ + 2.6, 0xffb258, 22);
    this.buildGaslamp(3.6, deckY, bridgeZ + 2.6, 0xffb258, 22);
    this.buildGaslamp(-5.6, 0.24, -3.5, 0xffa64a, 24);
    this.buildGaslamp(5.6, 0.24, -9.5, 0xffa64a, 24);

    // Street-level checkpoint cover under and north of Viaduct
    this.buildCoverBarricade(-1.8, 0, 10.5, 2.5, 1.18, 0.9, 'stone');
    this.buildCoverBarricade(2.4, 0, -2.5, 2.7, 1.2, 0.92, 'crate');
    this.buildCoverBarricade(-3.4, 0, -8.5, 2.5, 1.18, 0.9, 'stone');
    this.addCoverPoint(-1.8, 0, 8.8, 1.4, 0, 0, 1, 1);
    this.addCoverPoint(2.2, 0, -4.1, -1.4, 0, 0, 1, 1);
    this.addCoverPoint(-3.2, 0, -10.1, 1.4, 0, 0, 1, 1);
  }

  private buildStoneStaircase(
    cx: number,
    zStart: number,
    zEnd: number,
    width: number,
    yStart: number,
    yEnd: number,
    steps: number,
    crimsonRunner = false,
  ): void {
    const minZ = Math.min(zStart, zEnd);
    const maxZ = Math.max(zStart, zEnd);
    const dz = (zEnd - zStart) / steps;

    for (let i = 0; i < steps; i++) {
      const t = (i + 1) / steps;
      const sy = THREE.MathUtils.lerp(yStart, yEnd, t);
      const sz = zStart + (i + 0.5) * dz;
      const stepMesh = new THREE.Mesh(
        new THREE.BoxGeometry(width, sy, Math.abs(dz) + 0.06),
        i % 2 === 0 ? this.matStone : this.matStoneTrim,
      );
      stepMesh.position.set(cx, sy * 0.5, sz);
      stepMesh.castShadow = true;
      stepMesh.receiveShadow = true;
      this.group.add(stepMesh);
      this.bulletBlockMeshes.push(stepMesh);

      if (crimsonRunner) {
        const runner = new THREE.Mesh(
          new THREE.BoxGeometry(width * 0.48, 0.035, Math.abs(dz) + 0.04),
          this.matCarpet,
        );
        runner.position.set(cx, sy + 0.015, sz);
        runner.receiveShadow = true;
        this.group.add(runner);
      }
    }

    this.platforms.push({
      minX: cx - width * 0.5 - 0.1,
      maxX: cx + width * 0.5 + 0.1,
      minZ,
      maxZ,
      yStart: zStart > zEnd ? yStart : yEnd,
      yEnd: zStart > zEnd ? yEnd : yStart,
      rampAxis: 'z',
    });
  }

  private buildSector3FountainCourtyard(): void {
    this.addSolidBlock(-14.5, 5.5, -13.5, 7.2, 11, 1.4, this.matStone);
    this.addSolidBlock(14.5, 5.5, -13.5, 7.2, 11, 1.4, this.matStone);

    this.buildVictorianTownhouse(-21.2, -22, 18, 6.4, 15.5, 1, false);
    this.buildVictorianTownhouse(-21.2, -39, 17, 6.4, 16.5, 1, false);
    this.buildVictorianTownhouse(21.2, -22, 18, 6.4, 15.5, -1, false);
    this.buildVictorianTownhouse(21.2, -39, 17, 6.4, 16.5, -1, false);

    // Covered Flanking Gothic Stone Cloister Colonnades (x = ±12.2)
    for (const side of [-1, 1]) {
      const colX = side * 12.2;
      const arcadeRoof = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.65, 28), this.matStoneTrim);
      arcadeRoof.position.set(side * 15.0, 5.6, -28);
      arcadeRoof.castShadow = true;
      arcadeRoof.receiveShadow = true;
      this.group.add(arcadeRoof);

      const eaves = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.35, 28.4), this.matSlateRoof);
      eaves.position.set(side * 14.8, 6.25, -28);
      eaves.rotation.z = side * 0.22;
      this.group.add(eaves);

      for (let z = -17; z >= -38; z -= 5.25) {
        const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.65, 1.15), this.matStoneTrim);
        plinth.position.set(colX, 0.325, z);
        this.group.add(plinth);

        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.42, 4.4, 12), this.matStone);
        shaft.position.set(colX, 2.85, z);
        shaft.castShadow = true;
        shaft.receiveShadow = true;
        this.group.add(shaft);
        this.bulletBlockMeshes.push(shaft);

        const capital = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.45, 1.18), this.matStoneTrim);
        capital.position.set(colX, 5.25, z);
        this.group.add(capital);

        this.cylinderColliders.push({ x: colX, z, radius: 0.56, minY: 0, maxY: 5.5, blocksBullets: true });

        if (z > -38) {
          const arch = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.24, 7, 18, Math.PI), this.matStoneTrim);
          arch.rotation.y = Math.PI / 2;
          arch.position.set(colX, 3.0, z - 2.625);
          this.group.add(arch);
        }
      }

      this.addCoverPoint(colX + side * 1.6, 0, -24.5, -side * 1.4, 0.6, -side, 0.8, 2);
      this.addCoverPoint(colX + side * 1.6, 0, -34.5, -side * 1.4, 0.6, -side, 0.8, 2);
    }

    // === GRAND TWO-TIER PALE LIMESTONE FOUNTAIN AT CENTER (z = -27) ===
    const fz = -27.0;
    const basinOuter = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.7, 0.94, 8), this.matStoneTrim);
    basinOuter.position.set(0, 0.47, fz);
    basinOuter.castShadow = true;
    basinOuter.receiveShadow = true;
    this.group.add(basinOuter);
    this.bulletBlockMeshes.push(basinOuter);
    this.addContactShadow(0, 0, fz, 8.6, 8.6);

    const waterDisc = new THREE.Mesh(
      new THREE.CircleGeometry(3.25, 16),
      new THREE.MeshStandardMaterial({ color: 0x3b607a, roughness: 0.06, metalness: 0.15, envMapIntensity: 1.65 }),
    );
    waterDisc.rotation.x = -Math.PI / 2;
    waterDisc.position.set(0, 0.84, fz);
    this.group.add(waterDisc);

    const ped1 = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.92, 1.9, 8), this.matStoneTrim);
    ped1.position.set(0, 1.55, fz);
    ped1.castShadow = true;
    const bowl2 = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 0.65, 0.55, 8), this.matStoneTrim);
    bowl2.position.set(0, 2.62, fz);
    const spire = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.45, 8), this.matBrass);
    spire.position.set(0, 3.6, fz);
    this.group.add(ped1, bowl2, spire);
    this.cylinderColliders.push({ x: 0, z: fz, radius: 3.7, minY: 0, maxY: 1.05, blocksBullets: true });

    // Courtyard cover & landmarks
    this.buildHackneyCarriage(6.4, -20.5, -0.65, false);
    this.buildCoverBarricade(-6.2, 0, -21.5, 2.8, 1.18, 0.92, 'stone');
    this.buildCoverBarricade(-5.4, 0, -34.5, 2.6, 1.18, 0.92, 'crate');
    this.buildCoverBarricade(5.4, 0, -34.5, 2.6, 1.18, 0.92, 'stone');
    this.addCoverPoint(-6.0, 0, -23.0, 1.4, 0, 0, 1, 2);
    this.addCoverPoint(5.8, 0, -23.2, -1.4, 0, 0, 1, 2);
    this.addCoverPoint(-5.2, 0, -36.0, 1.4, 0, 0, 1, 2);
    this.addCoverPoint(5.2, 0, -36.0, -1.4, 0, 0, 1, 2);

    this.buildGaslamp(-9.5, 0, -18, 0xffaa4c, 26);
    this.buildGaslamp(9.5, 0, -18, 0xffaa4c, 26);
    this.buildGaslamp(-9.5, 0, -35, 0xffaa4c, 26);
    this.buildGaslamp(9.5, 0, -35, 0xffaa4c, 26);

    // Sweeping Crimson-Carpeted Grand Cathedral Steps flanked by flaming Golden Fire Braziers!
    this.buildStoneStaircase(0, -39.0, -45.5, 11.4, 0.0, 2.0, 10, true);
    for (const sx of [-6.0, 6.0]) {
      this.addSolidBlock(sx, 1.15, -42.2, 0.95, 2.3, 6.6, this.matStoneTrim);
      this.buildFireBrazier(sx, 2.3, -40.2);
    }
  }

  private buildSector4CathedralSanctum(): void {
    const floorY = 2.0;
    const frontZ = -46.0;
    const backZ = -74.0;
    const naveW = 22.0;
    const naveLen = 28.5;
    const wallH = 15.5;

    const floor = new THREE.Mesh(new THREE.BoxGeometry(naveW + 2, 2.0, naveLen + 2), this.matCathedralFloor);
    floor.position.set(0, floorY - 1.0, (frontZ + backZ) * 0.5);
    floor.receiveShadow = true;
    this.group.add(floor);
    this.bulletBlockMeshes.push(floor);

    // Royal Crimson Nave Aisle Carpet leading straight to the High Altar Dais!
    const aisleCarpet = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.03, 25.0), this.matCarpet);
    aisleCarpet.position.set(0, floorY + 0.015, -58.5);
    aisleCarpet.receiveShadow = true;
    this.group.add(aisleCarpet);

    this.platforms.push({
      minX: -naveW * 0.5,
      maxX: naveW * 0.5,
      minZ: backZ,
      maxZ: frontZ + 0.8,
      yStart: floorY,
      yEnd: floorY,
    });

    // Monumental Twin-Spire Cathedral West Front
    this.addSolidBlock(-7.6, floorY + wallH * 0.5, frontZ, 8.4, wallH, 2.2, this.matStone);
    this.addSolidBlock(7.6, floorY + wallH * 0.5, frontZ, 8.4, wallH, 2.2, this.matStone);
    this.addSolidBlock(0, floorY + 11.0, frontZ, 7.6, 9.2, 2.2, this.matStone);

    const portalArch = new THREE.Mesh(new THREE.TorusGeometry(3.45, 0.4, 10, 24, Math.PI), this.matStoneTrim);
    portalArch.position.set(0, floorY + 3.4, frontZ + 1.1);
    this.group.add(portalArch);

    for (const tx of [-9.4, 9.4]) {
      const tower = new THREE.Mesh(new THREE.BoxGeometry(5.2, 21.0, 5.2), this.matFacade);
      tower.position.set(tx, floorY + 10.5, frontZ - 0.6);
      tower.castShadow = true;
      tower.receiveShadow = true;
      this.group.add(tower);

      const steeple = new THREE.Mesh(new THREE.ConeGeometry(2.85, 11.5, 4), this.matSlateRoof);
      steeple.rotation.y = Math.PI / 4;
      steeple.position.set(tx, floorY + 27.1, frontZ - 0.6);
      steeple.castShadow = true;
      this.group.add(steeple);

      const cross = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.9, 0.18), this.matBrass);
      cross.position.set(tx, floorY + 33.5, frontZ - 0.6);
      this.group.add(cross);
    }

    // Glowing Rose Stained-Glass Windows
    const roseMat = new THREE.MeshStandardMaterial({
      map: this.pbr.stainedGlassMap,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: this.pbr.stainedGlassEmissive,
      emissiveIntensity: 1.9,
      roughness: 0.25,
      metalness: 0.1,
    });
    const frontRose = new THREE.Mesh(new THREE.CircleGeometry(3.3, 32), roseMat);
    frontRose.position.set(0, floorY + 11.4, frontZ + 1.15);
    this.group.add(frontRose);

    const apseRose = new THREE.Mesh(new THREE.CircleGeometry(4.5, 32), roseMat);
    apseRose.position.set(0, floorY + 8.6, backZ + 0.65);
    this.group.add(apseRose);

    // Golden-Silver Volumetric Shaft streaming from the Apse Rose Window onto the Altar!
    const roseRayMat = createVolumetricGodrayMaterial(0xffe0a8, 0.12);
    this.godrayMats.push(roseRayMat);
    const roseRay = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 6.2, 16, 20, 1, true), roseRayMat);
    roseRay.position.set(0, floorY + 5.2, backZ + 5.8);
    roseRay.rotation.x = 0.56;
    roseRay.raycast = () => {};
    this.group.add(roseRay);

    this.addSolidBlock(-naveW * 0.5 - 0.8, floorY + wallH * 0.5, (frontZ + backZ) * 0.5, 1.6, wallH, naveLen, this.matFacade);
    this.addSolidBlock(naveW * 0.5 + 0.8, floorY + wallH * 0.5, (frontZ + backZ) * 0.5, 1.6, wallH, naveLen, this.matFacade);
    this.addSolidBlock(0, floorY + wallH * 0.5, backZ - 0.6, naveW + 2, wallH, 1.4, this.matStone);

    const ceiling = new THREE.Mesh(new THREE.BoxGeometry(naveW + 2, 0.9, naveLen + 2), this.matStone);
    ceiling.position.set(0, floorY + wallH, (frontZ + backZ) * 0.5);
    this.group.add(ceiling);

    for (let z = -51; z >= -69; z -= 6) {
      // Gothic transverse vault rib springing cleanly FROM the fluted column capitals (x = ±7.2)!
      const vaultRib = new THREE.Mesh(new THREE.TorusGeometry(7.2, 0.34, 8, 24, Math.PI), this.matStoneTrim);
      vaultRib.position.set(0, floorY + 8.0, z);
      this.group.add(vaultRib);

      for (const side of [-1, 1]) {
        const px = side * 7.2;
        const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.65, 1.3), this.matStoneTrim);
        plinth.position.set(px, floorY + 0.325, z);
        this.group.add(plinth);

        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.54, wallH - 1.2, 12), this.matStoneTrim);
        col.position.set(px, floorY + (wallH - 1.2) * 0.5, z);
        col.castShadow = true;
        col.receiveShadow = true;
        this.group.add(col);
        this.bulletBlockMeshes.push(col);

        const cap = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.45, 1.35), this.matStoneTrim);
        cap.position.set(px, floorY + 8.0, z);
        this.group.add(cap);

        this.cylinderColliders.push({ x: px, z, radius: 0.62, minY: floorY, maxY: floorY + wallH, blocksBullets: true });
      }
    }

    // Sculpted Gothic Dark-Oak Cathedral Pews (real bench seat, angled backrest & carved finial ends!)
    for (const pz of [-53.5, -58.5, -63.5]) {
      for (const side of [-1, 1]) {
        this.buildCathedralPew(side * 3.85, floorY, pz, 3.9);
        this.addCoverPoint(side * 3.85, floorY, pz - 1.1, -side * 1.4, 0, 0, 1, 3);
      }
    }

    // Raised High Altar Dais
    const dais = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.58, 4.6), this.matStoneTrim);
    dais.position.set(0, floorY + 0.29, -71.2);
    dais.receiveShadow = true;
    this.group.add(dais);
    this.platforms.push({
      minX: -5.25,
      maxX: 5.25,
      minZ: -73.5,
      maxZ: -68.9,
      yStart: floorY + 0.58,
      yEnd: floorY + 0.58,
    });

    // Bright Warm Cathedral Nave Braziers & Candelabra
    this.buildFireBrazier(-5.6, floorY, -51.5);
    this.buildFireBrazier(5.6, floorY, -51.5);
    this.buildFireBrazier(-5.6, floorY, -65.5);
    this.buildFireBrazier(5.6, floorY, -65.5);
    this.buildRoyalBanner(-6.6, floorY + 7.2, -57, Math.PI / 2, 4.2);
    this.buildRoyalBanner(6.6, floorY + 7.2, -57, -Math.PI / 2, 4.2);
  }

  private buildCathedralPew(x: number, y: number, z: number, width: number): void {
    const g = new THREE.Group();
    g.position.set(x, y, z);

    // Bench seat slab
    const seat = new THREE.Mesh(new THREE.BoxGeometry(width, 0.08, 0.56), this.matTimber);
    seat.position.set(0, 0.48, 0.05);
    seat.castShadow = true;
    seat.receiveShadow = true;
    g.add(seat);

    // Angled Gothic carved backrest (waist-high FPS cover!)
    const back = new THREE.Mesh(new THREE.BoxGeometry(width, 0.68, 0.1), this.matTimber);
    back.position.set(0, 0.82, 0.28);
    back.rotation.x = 0.14;
    back.castShadow = true;
    back.receiveShadow = true;
    g.add(back);
    this.bulletBlockMeshes.push(back);

    // Top molding rail along backrest
    const rail = new THREE.Mesh(new THREE.BoxGeometry(width + 0.08, 0.075, 0.14), this.matBrass);
    rail.position.set(0, 1.15, 0.32);
    g.add(rail);

    // Lower front modesty panel + carved Gothic end cheeks with spire finials
    const front = new THREE.Mesh(new THREE.BoxGeometry(width - 0.12, 0.46, 0.08), this.matTimber);
    front.position.set(0, 0.23, 0.26);
    g.add(front);
    this.bulletBlockMeshes.push(front);

    for (const sx of [-width * 0.5, width * 0.5]) {
      const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.14, 0.68), this.matTimber);
      cheek.position.set(sx, 0.57, 0.05);
      cheek.castShadow = true;
      g.add(cheek);

      const finial = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.24, 4), this.matBrass);
      finial.position.set(sx, 1.24, 0.26);
      g.add(finial);
    }

    this.group.add(g);
    this.addContactShadow(x, y, z, width + 0.6, 1.2);
    this.addBoxCollider(x, y + 0.58, z + 0.06, width + 0.15, 1.16, 0.72, true, true);
  }

  /**
   * Places gleaming Crimson & Brass Explosive Silverium Fuel Canisters beside enemy ambush cover!
   */
  private buildInteractiveCanisters(): void {
    const spots: [number, number, number][] = [
      [1.8, 0, 38.2], // Right beside Sector 1 street barricade!
      [-2.2, 0, 26.8], // Sector 1 forward choke!
      [0.4, 3.2, 5.2], // Top of Sector 2 Viaduct Overpass!
      [1.2, 0, -3.2], // Sector 2 under-viaduct checkpoint!
      [-4.2, 0, -22.2], // Sector 3 Courtyard left cover!
      [4.2, 0, -35.0], // Sector 3 Courtyard steps guard!
      [-2.1, 2.0, -58.8], // Sector 4 Cathedral pews!
    ];

    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0xb8242e,
      roughness: 0.32,
      metalness: 0.45,
      emissive: 0x5c1218,
      emissiveIntensity: 0.55,
    });

    for (const [cx, cy, cz] of spots) {
      const id = this.nextCanisterId++;
      const g = new THREE.Group();
      g.position.set(cx, cy, cz);

      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.34, 0.96, 14), bodyMat);
      body.position.y = 0.48;
      body.castShadow = true;
      g.add(body);

      for (const ry of [0.22, 0.74]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.335, 0.032, 8, 16), this.matBrass);
        ring.rotation.x = Math.PI / 2;
        ring.position.y = ry;
        g.add(ring);
      }

      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.14, 10), this.matBrass);
      cap.position.y = 1.02;
      g.add(cap);

      const hitMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.45, 0.45, 1.15, 10),
        new THREE.MeshBasicMaterial({ visible: false }),
      );
      hitMesh.position.y = 0.55;
      hitMesh.userData.canisterId = id;
      g.add(hitMesh);

      this.group.add(g);
      this.canisters.push({ id, group: g, hitMesh, position: new THREE.Vector3(cx, cy + 0.55, cz), active: true });
    }
  }

  public resetCanisters(): void {
    for (const c of this.canisters) {
      c.active = true;
      c.group.visible = true;
    }
  }

  public getActiveCanisterHitMeshes(): THREE.Object3D[] {
    return this.canisters.filter((c) => c.active).map((c) => c.hitMesh);
  }

  private batchStaticGeometry(): void {
    this.group.updateMatrixWorld(true);
    const protectedSet = new Set<THREE.Object3D>(this.bulletBlockMeshes);

    interface Bucket {
      mat: THREE.Material;
      castShadow: boolean;
      receiveShadow: boolean;
      geos: THREE.BufferGeometry[];
      meshes: THREE.Mesh[];
    }
    const buckets = new Map<string, Bucket>();

    this.group.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (protectedSet.has(obj)) return;
      if (obj.name !== '') return; // Keep animated flames & banners standalone!
      if (Array.isArray(obj.material)) return;
      if (obj.material instanceof THREE.ShaderMaterial || obj.material.transparent) return;

      const key = `${obj.material.uuid}|${obj.castShadow ? 1 : 0}|${obj.receiveShadow ? 1 : 0}`;
      const raw = obj.geometry.index ? obj.geometry.toNonIndexed() : obj.geometry.clone();
      raw.applyMatrix4(obj.matrixWorld);
      for (const attr of Object.keys(raw.attributes)) {
        if (attr !== 'position' && attr !== 'normal' && attr !== 'uv') raw.deleteAttribute(attr);
      }
      if (!raw.attributes.normal) raw.computeVertexNormals();
      if (!raw.attributes.uv) {
        raw.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(raw.attributes.position.count * 2), 2));
      }

      let b = buckets.get(key);
      if (!b) {
        b = { mat: obj.material, castShadow: obj.castShadow, receiveShadow: obj.receiveShadow, geos: [], meshes: [] };
        buckets.set(key, b);
      }
      b.geos.push(raw);
      b.meshes.push(obj);
    });

    for (const b of buckets.values()) {
      if (b.meshes.length < 2) {
        b.geos.forEach((g) => g.dispose());
        continue;
      }
      const merged = mergeGeometries(b.geos, false);
      b.geos.forEach((g) => g.dispose());
      if (!merged) continue;
      const batched = new THREE.Mesh(merged, b.mat);
      batched.castShadow = b.castShadow;
      batched.receiveShadow = b.receiveShadow;
      batched.matrixAutoUpdate = false;
      this.group.add(batched);

      for (const m of b.meshes) {
        m.parent?.remove(m);
        m.geometry.dispose();
      }
    }
  }

  private buildAtmosphericMistAndLightRain(): void {
    const mistCoords: [number, number, number, number][] = [
      [-4, 0.7, 42, 16],
      [4, 0.8, 24, 18],
      [0, 0.9, -24, 22],
    ];
    for (const [mx, my, mz, ms] of mistCoords) {
      const mMat = createDriftingMistMaterial();
      mMat.uniforms.uColor.value.setHex(0x6b7f9a);
      mMat.uniforms.uOpacity.value = 0.08;
      this.mistMats.push(mMat);
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(ms, ms), mMat);
      plane.rotation.x = -Math.PI / 2;
      plane.position.set(mx, my, mz);
      plane.raycast = () => {};
      this.group.add(plane);
    }

    // Fine delicate twilight drizzle streaks
    const rainCount = 300;
    this.rainPositions = new Float32Array(rainCount * 6);
    for (let i = 0; i < rainCount; i++) {
      const rx = (Math.random() - 0.5) * 32;
      const ry = Math.random() * 18;
      const rz = 50 + (Math.random() - 0.5) * 32;
      this.rainPositions[i * 6] = rx;
      this.rainPositions[i * 6 + 1] = ry;
      this.rainPositions[i * 6 + 2] = rz;
      this.rainPositions[i * 6 + 3] = rx - 0.04;
      this.rainPositions[i * 6 + 4] = ry - 0.5;
      this.rainPositions[i * 6 + 5] = rz - 0.02;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));
    const rainMat = new THREE.LineBasicMaterial({ color: 0xc2d4ea, transparent: true, opacity: 0.14, depthWrite: false });
    this.rainLines = new THREE.LineSegments(rainGeo, rainMat);
    this.rainLines.frustumCulled = false;
    this.rainLines.raycast = () => {};
    this.group.add(this.rainLines);
  }

  private defineObjectivesAndSpawns(): void {
    this.objectives.push(
      {
        id: 0,
        code: 'OBJ 01',
        title: '왕립 시장 대로 돌파',
        subtitle: '전방 마차 매복조와 우측 2층 발코니 저격수를 제압하라',
        waypoint: new THREE.Vector3(0, 1.8, 22),
        sector: 0,
      },
      {
        id: 1,
        code: 'OBJ 02',
        title: '석조 아치교 검문소 장악',
        subtitle: '붉은 카펫 계단으로 2층 다리를 점령하거나 아치 하부를 돌파하라',
        waypoint: new THREE.Vector3(0, 4.2, -10),
        sector: 1,
      },
      {
        id: 2,
        code: 'OBJ 03',
        title: '대성당 분수 광장 진격',
        subtitle: '회랑 측면 우회조를 소탕하고 대성당 계단으로 진입하라',
        waypoint: new THREE.Vector3(0, 2.5, -45),
        sector: 2,
      },
      {
        id: 3,
        code: 'OBJ 04',
        title: '대성당 성소 — 지휘관 제거',
        subtitle: '신디케이트 지휘관 레이디 신더와 호위대를 처단하라',
        waypoint: new THREE.Vector3(0, 3.2, -68),
        sector: 3,
      },
    );

    // Sector 0: Immediate visible 16m-32m ambush across Street + East 2nd-Floor Balcony!
    this.sectorSpawns.push(
      { sector: 0, x: -1.5, y: 0, z: 38.0, archetype: 'gunman' }, // 19m right behind Royal Carriage!
      { sector: 0, x: 3.3, y: 0, z: 35.8, archetype: 'gunman' }, // 21m beside explosive fuel canister!
      { sector: 0, x: 8.7, y: 2.4, z: 31.0, archetype: 'rifleman' }, // High-ground East Balcony marksman!
      { sector: 0, x: -3.6, y: 0, z: 25.8, archetype: 'duelist' }, // Street flanker!
    );

    // Sector 1: Viaduct Overpass 2-Level Gunfight
    this.sectorSpawns.push(
      { sector: 1, x: -1.8, y: 3.2, z: 5.8, archetype: 'rifleman' },
      { sector: 1, x: 2.4, y: 3.2, z: 5.8, archetype: 'gunman' },
      { sector: 1, x: -1.8, y: 0, z: 8.8, archetype: 'enforcer' },
      { sector: 1, x: 2.2, y: 0, z: -4.1, archetype: 'gunman' },
      { sector: 1, x: -3.2, y: 0, z: -10.1, archetype: 'rifleman' },
    );

    // Sector 2: Fountain Courtyard & Cloisters
    this.sectorSpawns.push(
      { sector: 2, x: -6.0, y: 0, z: -23.0, archetype: 'gunman' },
      { sector: 2, x: 5.8, y: 0, z: -23.2, archetype: 'duelist' },
      { sector: 2, x: -13.6, y: 0, z: -24.5, archetype: 'rifleman' },
      { sector: 2, x: 13.6, y: 0, z: -34.5, archetype: 'gunman' },
      { sector: 2, x: -5.2, y: 0, z: -36.0, archetype: 'enforcer' },
      { sector: 2, x: 5.2, y: 0, z: -36.0, archetype: 'rifleman' },
    );

    // Sector 3: Cathedral Sanctum Final Showdown
    this.sectorSpawns.push(
      { sector: 3, x: -3.8, y: 2.0, z: -54.6, archetype: 'gunman' },
      { sector: 3, x: 3.8, y: 2.0, z: -59.6, archetype: 'enforcer' },
      { sector: 3, x: -3.8, y: 2.0, z: -64.6, archetype: 'duelist' },
      { sector: 3, x: 0, y: 2.58, z: -70.6, archetype: 'commander' },
    );
  }

  public getFloorHeightAt(x: number, z: number, currentFootY = 0): number {
    let bestY = 0;
    for (const p of this.platforms) {
      if (x >= p.minX && x <= p.maxX && z >= p.minZ && z <= p.maxZ) {
        let py = p.yStart;
        if (p.rampAxis === 'z' && Math.abs(p.maxZ - p.minZ) > 0.001) {
          const t = THREE.MathUtils.clamp((p.maxZ - z) / (p.maxZ - p.minZ), 0, 1);
          py = THREE.MathUtils.lerp(p.yStart, p.yEnd, t);
        }
        if (py <= currentFootY + 0.95 && py > bestY) {
          bestY = py;
        }
      }
    }
    return bestY;
  }

  public resolveCircleCollision(pos: THREE.Vector3, radius: number, actorFootY = 0, actorHeight = 1.75): void {
    const maxAbsX = pos.z < -12 && pos.z > -46 ? 17.4 : pos.z <= -46 ? 10.6 : 10.8;
    pos.x = THREE.MathUtils.clamp(pos.x, -maxAbsX + radius, maxAbsX - radius);
    pos.z = THREE.MathUtils.clamp(pos.z, -73.0 + radius, 62.6 - radius);

    const actorTop = actorFootY + actorHeight;

    for (const b of this.boxColliders) {
      if (b.maxY <= actorFootY + 0.34 || b.minY >= actorTop - 0.1) continue;
      const closestX = THREE.MathUtils.clamp(pos.x, b.minX, b.maxX);
      const closestZ = THREE.MathUtils.clamp(pos.z, b.minZ, b.maxZ);
      const dx = pos.x - closestX;
      const dz = pos.z - closestZ;
      const distSq = dx * dx + dz * dz;
      if (distSq < radius * radius) {
        if (distSq > 0.00001) {
          const dist = Math.sqrt(distSq);
          const push = radius - dist;
          pos.x += (dx / dist) * push;
          pos.z += (dz / dist) * push;
        } else {
          const dl = Math.abs(pos.x - b.minX);
          const dr = Math.abs(b.maxX - pos.x);
          const dn = Math.abs(pos.z - b.minZ);
          const df = Math.abs(b.maxZ - pos.z);
          const m = Math.min(dl, dr, dn, df);
          if (m === dl) pos.x = b.minX - radius;
          else if (m === dr) pos.x = b.maxX + radius;
          else if (m === dn) pos.z = b.minZ - radius;
          else pos.z = b.maxZ + radius;
        }
      }
    }

    for (const c of this.cylinderColliders) {
      if (c.maxY <= actorFootY + 0.34 || c.minY >= actorTop - 0.1) continue;
      const dx = pos.x - c.x;
      const dz = pos.z - c.z;
      const minDist = radius + c.radius;
      const distSq = dx * dx + dz * dz;
      if (distSq < minDist * minDist && distSq > 0.00001) {
        const dist = Math.sqrt(distSq);
        const push = minDist - dist;
        pos.x += (dx / dist) * push;
        pos.z += (dz / dist) * push;
      }
    }
  }

  public isIndoorCathedral(pos: THREE.Vector3): boolean {
    return pos.z < -46.2;
  }

  public update(dt: number, elapsed: number, playerPos: THREE.Vector3): void {
    updateWetSurfaceTime(elapsed);

    // Move twilight sun shadow frustum smoothly with player
    this.sunTarget.position.set(playerPos.x, playerPos.y, playerPos.z - 6);
    this.sunLight.position.set(playerPos.x - 24, playerPos.y + 34, playerPos.z + 18);
    this.sunTarget.updateMatrixWorld();

    // Dynamic 8-lamp pool assigned to closest gaslamps & fire braziers
    const ranked = this.lampAnchors
      .map((a) => ({ a, distSq: a.pos.distanceToSquared(playerPos) }))
      .sort((u, v) => u.distSq - v.distSq);

    for (let i = 0; i < this.activeLampPool.length; i++) {
      const pl = this.activeLampPool[i];
      const entry = ranked[i];
      if (!entry || entry.distSq > 44 * 44) {
        pl.intensity = 0;
        continue;
      }
      const flicker = 0.92 + Math.sin(elapsed * 7.5 + entry.a.phase) * 0.06;
      pl.position.copy(entry.a.pos);
      pl.color.setHex(entry.a.color);
      pl.distance = entry.a.distance;
      pl.intensity = entry.a.intensity * flicker;
    }

    for (const gm of this.godrayMats) gm.uniforms.uTime.value = elapsed;
    for (const mm of this.mistMats) mm.uniforms.uTime.value = elapsed;

    // Subtle organic fire brazier flicker & royal banner breeze
    for (const f of this.brazierFlames) {
      const pulse = 0.88 + Math.sin(elapsed * 10.5 + f.phase) * 0.12 + Math.sin(elapsed * 19.2 + f.phase) * 0.05;
      f.mesh.scale.set(0.92 * (0.94 + pulse * 0.08), f.baseScale * pulse, 1);
    }
    for (const b of this.bannerMeshes) {
      b.mesh.rotation.x = Math.sin(elapsed * 2.2 + b.phase) * 0.06;
    }

    // Subtle twilight drizzle outdoors
    const indoors = this.isIndoorCathedral(playerPos);
    this.rainLines.visible = !indoors;
    if (!indoors) {
      const arr = this.rainPositions;
      const count = arr.length / 6;
      for (let i = 0; i < count; i++) {
        const idx = i * 6;
        arr[idx + 1] -= dt * 22;
        arr[idx + 4] -= dt * 22;
        if (arr[idx + 1] < 0.1 || Math.abs(arr[idx + 2] - playerPos.z) > 22) {
          const rx = playerPos.x + (Math.random() - 0.5) * 28;
          const ry = 13 + Math.random() * 7;
          const rz = playerPos.z + (Math.random() - 0.5) * 30;
          arr[idx] = rx;
          arr[idx + 1] = ry;
          arr[idx + 2] = rz;
          arr[idx + 3] = rx - 0.04;
          arr[idx + 4] = ry - 0.5;
          arr[idx + 5] = rz - 0.02;
        }
      }
      this.rainLines.geometry.attributes.position.needsUpdate = true;
    }
  }
}
