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
  facingYaw?: number;
}

interface LampAnchor {
  pos: THREE.Vector3;
  color: number;
  intensity: number;
  distance: number;
  phase: number;
}

interface RainRipple {
  mesh: THREE.Mesh;
  age: number;
  maxAge: number;
}

/**
 * Multi-Zone 135m Victorian London / Silvernia Urban-to-Cathedral Tactical FPS Mission Map:
 * - Sector 0 (z: +62 -> +22): Gaslamp Boulevard (wet granite road, raised sidewalks, 3D gothic townhouses,
 *   overturned Hackney carriage cover, supply barricades, side arcade)
 * - Sector 1 (z: +22 -> -12): Iron Viaduct & Elevated Stone Overpass Bridge (walkable stone stairs up to y=3.2m,
 *   2-level vertical combat across parapets & arch checkpoint below)
 * - Sector 2 (z: -12 -> -46): Cloister Courtyard & Cathedral Steps (flanking stone colonnades, octagonal dark
 *   stone fountain, sweeping steps up to y=2.0m, towering twin-spire Cathedral facade & rose stained glass)
 * - Sector 3 (z: -46 -> -74): Silvernia Cathedral Nave & Sanctum (vaulted interior columns, oak pews for cover,
 *   glowing apse rose window & moonlight shafts, Commander showdown at altar)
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

  private nextCoverId = 1;
  private lampAnchors: LampAnchor[] = [];
  private activeLampPool: THREE.PointLight[] = [];
  private godrayMats: THREE.ShaderMaterial[] = [];
  private mistMats: THREE.ShaderMaterial[] = [];
  private mistMeshes: THREE.Mesh[] = [];
  private moonLight!: THREE.DirectionalLight;
  private moonTarget = new THREE.Object3D();
  private lightningLight!: THREE.DirectionalLight;
  private lightningCooldown = 16;
  private lightningFlash = 0;

  private rainLines!: THREE.LineSegments;
  private rainPositions!: Float32Array;
  private rainRipples: RainRipple[] = [];

  // Shared PBR Materials (all backed by real photorealistic textures!)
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
  private matLampFlame!: THREE.MeshBasicMaterial;
  private matCathedralFloor!: THREE.MeshStandardMaterial;

  constructor(private readonly scene: THREE.Scene, private readonly pbr: PbrAssetBundle) {
    this.initMaterials();
    this.setupLightingAndFog();
    this.buildStreetsAndPlatforms();
    this.buildSector1Boulevard();
    this.buildSector2ViaductBridge();
    this.buildSector3CloisterCourtyard();
    this.buildSector4CathedralSanctum();
    this.batchStaticGeometry();
    this.buildStreetSteamAndRain();
    this.defineObjectivesAndSpawns();
    this.scene.add(this.group);
  }

  private initMaterials(): void {
    const roadMaps = clonePbrRepeat(this.pbr.cobblestone, 6, 38);
    this.matRoad = enhanceWetStreetMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xa6adb8,
        map: roadMaps.map,
        normalMap: roadMaps.normalMap,
        normalScale: new THREE.Vector2(1.15, 1.15),
        roughnessMap: roadMaps.roughnessMap,
        roughness: 0.72,
        metalness: 0.08,
        envMapIntensity: 0.95,
      }),
      0.86,
    );

    const sidewalkMaps = clonePbrRepeat(this.pbr.stone, 2.5, 34);
    this.matSidewalk = enhanceWetStreetMaterial(
      new THREE.MeshStandardMaterial({
        color: 0x9aa0a8,
        map: sidewalkMaps.map,
        normalMap: sidewalkMaps.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: sidewalkMaps.roughnessMap,
        roughness: 0.78,
        metalness: 0.04,
        envMapIntensity: 0.65,
      }),
      0.42,
    );

    const stoneMaps = clonePbrRepeat(this.pbr.stone, 2.5, 2.5);
    this.matStone = new THREE.MeshStandardMaterial({
      color: 0x8e9298,
      map: stoneMaps.map,
      normalMap: stoneMaps.normalMap,
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughnessMap: stoneMaps.roughnessMap,
      roughness: 0.84,
      metalness: 0.05,
      envMapIntensity: 0.55,
    });

    const trimMaps = clonePbrRepeat(this.pbr.stone, 1.4, 0.5);
    this.matStoneTrim = new THREE.MeshStandardMaterial({
      color: 0xa2a5ab,
      map: trimMaps.map,
      normalMap: trimMaps.normalMap,
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughnessMap: trimMaps.roughnessMap,
      roughness: 0.72,
      metalness: 0.06,
      envMapIntensity: 0.65,
    });

    const facadeMaps = clonePbrRepeat(this.pbr.facade, 2, 1.5);
    this.matFacade = new THREE.MeshStandardMaterial({
      color: 0xc2c7d0,
      map: facadeMaps.map,
      normalMap: facadeMaps.normalMap,
      normalScale: new THREE.Vector2(1.25, 1.25),
      roughnessMap: facadeMaps.roughnessMap,
      roughness: 0.78,
      metalness: 0.06,
      emissive: new THREE.Color(0xffb45c),
      emissiveMap: facadeMaps.emissiveMap,
      emissiveIntensity: 2.15,
      envMapIntensity: 0.75,
    });

    const slateMaps = clonePbrRepeat(this.pbr.slate, 4, 2);
    this.matSlateRoof = new THREE.MeshStandardMaterial({
      color: 0x7e8a9c,
      map: slateMaps.map,
      normalMap: slateMaps.normalMap,
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughnessMap: slateMaps.roughnessMap,
      roughness: 0.52,
      metalness: 0.14,
      envMapIntensity: 0.95,
    });

    const timberMaps = clonePbrRepeat(this.pbr.timber, 1.4, 1.4);
    this.matTimber = new THREE.MeshStandardMaterial({
      color: 0xb6a492,
      map: timberMaps.map,
      normalMap: timberMaps.normalMap,
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughnessMap: timberMaps.roughnessMap,
      roughness: 0.78,
      metalness: 0.06,
      envMapIntensity: 0.65,
    });

    this.matDarkIron = new THREE.MeshStandardMaterial({
      color: 0x222832,
      roughness: 0.34,
      metalness: 0.86,
      envMapIntensity: 1.1,
    });

    this.matBrass = new THREE.MeshStandardMaterial({
      color: 0xc8a462,
      roughness: 0.28,
      metalness: 0.9,
      envMapIntensity: 1.2,
    });

    this.matCarriageBody = new THREE.MeshStandardMaterial({
      color: 0x222730,
      map: this.pbr.leather.map,
      normalMap: this.pbr.leather.normalMap,
      normalScale: new THREE.Vector2(0.5, 0.5),
      roughness: 0.22,
      metalness: 0.24,
      envMapIntensity: 1.4,
    });

    this.matLampFlame = new THREE.MeshBasicMaterial({
      color: 0xffd288,
    });

    const cathFloorMaps = clonePbrRepeat(this.pbr.stone, 5, 7);
    this.matCathedralFloor = enhanceWetStreetMaterial(
      new THREE.MeshStandardMaterial({
        color: 0x868e9a,
        map: cathFloorMaps.map,
        normalMap: cathFloorMaps.normalMap,
        normalScale: new THREE.Vector2(0.65, 0.65),
        roughnessMap: cathFloorMaps.roughnessMap,
        roughness: 0.36,
        metalness: 0.12,
        envMapIntensity: 1.25,
      }),
      0.55,
    );
  }

  private setupLightingAndFog(): void {
    // Rich moody Victorian midnight mist tuned cleanly to the equirect sky horizon
    this.scene.fog = new THREE.FogExp2(0x0c1320, 0.0124);

    // Balanced cool-silver sky + warm wet street bounce hemisphere fill so stone details read cleanly
    const hemi = new THREE.HemisphereLight(0x82acdf, 0x3b2c20, 0.88);
    this.group.add(hemi);

    // Primary Moon directional light with crisp 2048x2048 soft shadows following player progress
    this.moonLight = new THREE.DirectionalLight(0xb8d4ff, 2.35);
    this.moonLight.position.set(-22, 42, 24);
    this.moonLight.castShadow = true;
    this.moonLight.shadow.mapSize.set(2048, 2048);
    this.moonLight.shadow.camera.near = 6;
    this.moonLight.shadow.camera.far = 115;
    const d = 34;
    this.moonLight.shadow.camera.left = -d;
    this.moonLight.shadow.camera.right = d;
    this.moonLight.shadow.camera.top = d;
    this.moonLight.shadow.camera.bottom = -d;
    this.moonLight.shadow.bias = -0.00045;
    this.moonLight.shadow.normalBias = 0.025;
    this.moonLight.target = this.moonTarget;
    this.group.add(this.moonLight, this.moonTarget);

    // Distant storm lightning burst
    this.lightningLight = new THREE.DirectionalLight(0xcbe2ff, 0);
    this.lightningLight.position.set(18, 60, -40);
    this.group.add(this.lightningLight);

    // Dynamic Pool of 8 real shadowless warm-amber gaslamp PointLights assigned to nearest lamps per frame!
    for (let i = 0; i < 8; i++) {
      const pl = new THREE.PointLight(0xff9c42, 0, 22, 1.75);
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

  private buildStreetsAndPlatforms(): void {
    // 1. Main rain-slicked Victorian cobblestone road (z: +68 -> -48)
    const road = new THREE.Mesh(new THREE.PlaneGeometry(36, 122), this.matRoad);
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, 0, 10);
    road.receiveShadow = true;
    this.group.add(road);
    this.bulletBlockMeshes.push(road);

    // 2. Raised carved granite sidewalks + beveled curbstones along Gaslamp Boulevard & Viaduct (z: +64 -> -12)
    for (const side of [-1, 1]) {
      const swX = side * 9.2;
      const sw = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.22, 78), this.matSidewalk);
      sw.position.set(swX, 0.09, 26);
      sw.receiveShadow = true;
      this.group.add(sw);
      this.bulletBlockMeshes.push(sw);

      // Granite curb lip catching wet moon sheen
      const curb = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.23, 78), this.matStoneTrim);
      curb.position.set(side * 6.95, 0.095, 26);
      curb.castShadow = true;
      curb.receiveShadow = true;
      this.group.add(curb);

      this.platforms.push({
        minX: swX - 2.2,
        maxX: swX + 2.2,
        minZ: -13,
        maxZ: 65,
        yStart: 0.2,
        yEnd: 0.2,
      });
    }

    // Cast-iron street storm grates along the gutters (add tactile micro-detail!)
    for (let z = 54; z >= -10; z -= 16) {
      for (const side of [-1, 1]) {
        const grate = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.03, 1.15), this.matDarkIron);
        grate.position.set(side * 6.35, 0.015, z);
        grate.receiveShadow = true;
        this.group.add(grate);
      }
    }

    // Rear street blockade behind player start (z = +65) so player doesn't walk off-map
    this.buildVictorianIronGate(0, 65.5, 22);
    this.addBoxCollider(0, 3, 66, 26, 6, 1.6, true, false);
  }

  /**
   * Builds a genuine multi-layered 3D Victorian Gothic Townhouse bay with:
   * - Photorealistic curtained arched window facade PBR + emissive
   * - Projecting 3D stone pilasters, rusticated stringcourses & dentil cornice
   * - Projecting 2nd-floor wrought-iron Juliet balconies
   * - Steep Mansard pitched slate roof + dormer gables + brick chimney stacks!
   */
  private buildVictorianTownhouse(
    x: number,
    z: number,
    widthAlongZ: number,
    depthX: number,
    height: number,
    facingSign: 1 | -1, // +1 faces +X (west buildings), -1 faces -X (east buildings)
  ): void {
    const g = new THREE.Group();
    g.position.set(x, 0, z);

    // Main facade mass
    const body = new THREE.Mesh(new THREE.BoxGeometry(depthX, height, widthAlongZ), this.matFacade);
    body.position.y = height * 0.5;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);
    this.bulletBlockMeshes.push(body);

    const faceX = facingSign * (depthX * 0.5);

    // Ground-floor heavy rusticated stone plinth base
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.45, widthAlongZ + 0.14), this.matStone);
    plinth.position.set(faceX + facingSign * 0.14, 0.72, 0);
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    g.add(plinth);

    // Mid-floor belt cornice & top projecting dentil eaves cornice
    for (const cy of [4.6, height - 0.35]) {
      const cornice = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.52, widthAlongZ + 0.35), this.matStoneTrim);
      cornice.position.set(faceX + facingSign * 0.28, cy, 0);
      cornice.castShadow = true;
      cornice.receiveShadow = true;
      g.add(cornice);
    }

    // 3D Vertical projecting stone pilasters dividing window bays (kills flat-box look!)
    const bays = Math.max(2, Math.round(widthAlongZ / 4.2));
    for (let i = 0; i <= bays; i++) {
      const pz = -widthAlongZ * 0.5 + (i / bays) * widthAlongZ;
      const pilaster = new THREE.Mesh(new THREE.BoxGeometry(0.45, height, 0.58), this.matStone);
      pilaster.position.set(faceX + facingSign * 0.18, height * 0.5, pz);
      pilaster.castShadow = true;
      pilaster.receiveShadow = true;
      g.add(pilaster);
    }

    // Wrought-iron 2nd-floor balcony + handrail brackets
    const balcY = 4.9;
    const balcSlab = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.18, widthAlongZ - 1.2), this.matStoneTrim);
    balcSlab.position.set(faceX + facingSign * 0.55, balcY, 0);
    balcSlab.castShadow = true;
    g.add(balcSlab);

    const railX = faceX + facingSign * 1.06;
    const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, widthAlongZ - 1.2), this.matDarkIron);
    topRail.position.set(railX, balcY + 0.92, 0);
    g.add(topRail);

    const postCount = Math.max(4, Math.floor((widthAlongZ - 1.4) / 1.1));
    for (let p = 0; p <= postCount; p++) {
      const pz = -(widthAlongZ - 1.4) * 0.5 + (p / postCount) * (widthAlongZ - 1.4);
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.92, 0.055), this.matDarkIron);
      post.position.set(railX, balcY + 0.46, pz);
      g.add(post);
    }

    // Steep Mansard Pitched Slate Roof + Dormer Gables + Victorian Brick Chimneys!
    const roofH = 4.2;
    const roof = new THREE.Mesh(
      new THREE.CylinderGeometry(depthX * 0.42, depthX * 0.68, roofH, 4),
      this.matSlateRoof,
    );
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(1.0, 1.0, widthAlongZ / depthX);
    roof.position.set(0, height + roofH * 0.48, 0);
    roof.castShadow = true;
    g.add(roof);

    // Ornate chimney stack + terracotta flue pots against the moonlit sky
    for (const cz of [-widthAlongZ * 0.28, widthAlongZ * 0.28]) {
      const stack = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.8, 1.4), this.matStone);
      stack.position.set(-facingSign * 0.8, height + roofH + 0.9, cz);
      stack.castShadow = true;
      g.add(stack);

      for (const potOff of [-0.35, 0.35]) {
        const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.65, 8), this.matStoneTrim);
        pot.position.set(-facingSign * 0.8, height + roofH + 2.55, cz + potOff);
        g.add(pot);
      }
    }

    this.group.add(g);
    this.addBoxCollider(x, height * 0.5, z, depthX + 0.5, height, widthAlongZ, true, false);
  }

  /**
   * Builds an iconic 19th-Century Victorian Cast-Iron Street Gaslamp with:
   * - Fluted iron post & ornate scroll bracket
   * - Beveled glass-and-brass lantern housing + glowing filament
   * - Silky Fresnel volumetric warm amber mist cone
   * - Dynamic PointLight anchor for real local lighting on wet cobblestones!
   */
  private buildGaslamp(x: number, y: number, z: number, colorHex = 0xff9b42, intensity = 16): void {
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

    // Hexagonal brass-framed lantern cage
    const glass = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.16, 0.55, 6),
      new THREE.MeshBasicMaterial({ color: colorHex }),
    );
    glass.position.y = 4.82;
    g.add(glass);

    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.34, 6), this.matDarkIron);
    cap.position.y = 5.24;
    g.add(cap);

    // Soft photographic misty amber gaslight halation beneath the lantern (zero hard cone edges!)
    const coneMat = createVolumetricGodrayMaterial(colorHex, 0.068);
    this.godrayMats.push(coneMat);
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 2.75, 4.3, 20, 1, true), coneMat);
    cone.position.y = 2.65;
    cone.raycast = () => {};
    g.add(cone);

    this.group.add(g);
    this.cylinderColliders.push({ x, z, radius: 0.26, minY: y, maxY: y + 5.2, blocksBullets: false });

    this.lampAnchors.push({
      pos: new THREE.Vector3(x, y + 4.75, z),
      color: colorHex,
      intensity: intensity * 2.15,
      distance: 28,
      phase: Math.random() * Math.PI * 2,
    });
  }

  /**
   * Builds a sculpted, tilted 19th-century Victorian Black Hackney Carriage acting as authentic FPS street cover!
   */
  private buildHackneyCarriage(x: number, z: number, yaw: number, tilted = true): void {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = yaw;
    if (tilted) {
      g.rotation.z = 0.24;
      g.position.y = -0.14;
    }

    // Undercarriage timber chassis
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.24, 3.3), this.matTimber);
    chassis.position.set(0, 0.72, 0);
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    g.add(chassis);

    // Sculpted enclosed lacquered carriage cab
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.55, 2.25), this.matCarriageBody);
    cab.position.set(0, 1.58, -0.15);
    cab.castShadow = true;
    cab.receiveShadow = true;
    g.add(cab);
    this.bulletBlockMeshes.push(cab);

    // Curved arched carriage roof + brass trim
    const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.98, 2.34, 12, 1, false, 0, Math.PI), this.matCarriageBody);
    roof.rotation.z = Math.PI / 2;
    roof.rotation.x = Math.PI / 2;
    roof.scale.set(0.32, 1, 1);
    roof.position.set(0, 2.34, -0.15);
    g.add(roof);

    // Driver's elevated box seat up front
    const seat = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.68, 0.78), this.matTimber);
    seat.position.set(0, 1.32, 1.34);
    seat.castShadow = true;
    g.add(seat);

    // Brass coach lanterns flanking the driver box (one still faintly flickering!)
    for (const s of [-1, 1]) {
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.28, 0.18), this.matBrass);
      lamp.position.set(s * 0.92, 1.85, 1.05);
      g.add(lamp);
      if (s === 1) {
        const glow = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.2, 0.13), this.matLampFlame);
        glow.position.set(s * 0.92, 1.85, 1.05);
        g.add(glow);
      }
    }

    // 4 Spoked Victorian Wooden Wheels with Iron Tires
    const wheelSpecs: [number, number, number][] = [
      [-1.02, 0.56, 1.12],
      [1.02, 0.56, 1.12],
      [-1.05, 0.72, -1.05],
      [1.05, 0.72, -1.05],
    ];
    for (const [wx, wr, wz] of wheelSpecs) {
      const wheel = new THREE.Group();
      wheel.position.set(wx, wr, wz);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(wr, 0.055, 8, 20), this.matDarkIron);
      rim.rotation.y = Math.PI / 2;
      rim.castShadow = true;
      wheel.add(rim);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.18, 10), this.matBrass);
      hub.rotation.z = Math.PI / 2;
      wheel.add(hub);
      for (let sp = 0; sp < 6; sp++) {
        const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, wr * 1.92, 5), this.matTimber);
        spoke.rotation.x = (sp / 6) * Math.PI;
        wheel.add(spoke);
      }
      g.add(wheel);
    }

    this.group.add(g);
    // Axis-aligned bounding collider approximated cleanly around carriage footprint
    const sinA = Math.abs(Math.sin(yaw));
    const cosA = Math.abs(Math.cos(yaw));
    const bw = 2.1 * cosA + 3.5 * sinA;
    const bd = 2.1 * sinA + 3.5 * cosA;
    this.addBoxCollider(x, 1.25, z, bw, 2.4, bd, true, true);
  }

  /**
   * Builds a waist-high tactical cover barricade (oak crates + stone masonry blocks + iron banding).
   */
  private buildCoverBarricade(
    x: number,
    y: number,
    z: number,
    width: number,
    height = 1.22,
    depth = 0.95,
    kind: 'crate' | 'stone' = 'crate',
  ): void {
    if (kind === 'stone') {
      this.addSolidBlock(x, y + height * 0.5, z, width, height, depth, this.matStone, { isCover: true });
      const cap = new THREE.Mesh(new THREE.BoxGeometry(width + 0.16, 0.14, depth + 0.16), this.matStoneTrim);
      cap.position.set(x, y + height + 0.05, z);
      cap.castShadow = true;
      cap.receiveShadow = true;
      this.group.add(cap);
    } else {
      // Main cargo crate
      this.addSolidBlock(x, y + height * 0.5, z, width, height, depth, this.matTimber, { isCover: true });
      // Iron corner straps
      for (const sx of [-width * 0.44, width * 0.44]) {
        const band = new THREE.Mesh(new THREE.BoxGeometry(0.08, height + 0.02, depth + 0.04), this.matDarkIron);
        band.position.set(x + sx, y + height * 0.5, z);
        this.group.add(band);
      }
      // Companion side crate for asymmetric silhouette
      if (width > 1.6) {
        const smallH = height * 0.68;
        const small = new THREE.Mesh(new THREE.BoxGeometry(0.85, smallH, 0.85), this.matTimber);
        small.position.set(x + width * 0.5 + 0.32, y + smallH * 0.5, z + 0.25);
        small.rotation.y = 0.22;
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
    for (const px of [-width * 0.5, width * 0.5]) {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(1.1, 4.4, 1.1), this.matStone);
      pier.position.set(px, 2.2, 0);
      pier.castShadow = true;
      g.add(pier);
    }
    this.group.add(g);
  }

  private buildSector1Boulevard(): void {
    // Rich 3D Victorian Gothic townhouses framing BOTH sides of Gaslamp Boulevard (z: +64 -> +16)
    const facadeSpecs: [number, number, number][] = [
      [54, 16, 15.5],
      [38, 16, 17.5],
      [22, 15, 16.0],
    ];
    for (const [z, w, h] of facadeSpecs) {
      this.buildVictorianTownhouse(-14.6, z, w, 6.8, h, 1);
      this.buildVictorianTownhouse(14.6, z, w, 6.8, h + 0.8, -1);
    }

    // Warm Victorian Street Gaslamps illuminating wet puddles along both curbs
    this.buildGaslamp(-6.6, 0.2, 54, 0xff9a40, 17);
    this.buildGaslamp(6.6, 0.2, 46, 0xff9a40, 17);
    this.buildGaslamp(-6.6, 0.2, 34, 0xff9a40, 18);
    this.buildGaslamp(6.6, 0.2, 24, 0xff9a40, 17);

    // Tactical FPS Street Cover:
    // 1. Player starting low stone balustrade cover
    this.buildCoverBarricade(-3.2, 0, 52.5, 2.8, 1.18, 0.85, 'stone');
    this.buildCoverBarricade(4.2, 0, 48.0, 2.2, 1.15, 0.9, 'crate');

    // 2. Iconic Overturned Victorian Hackney Carriage in center-left of boulevard!
    this.buildHackneyCarriage(-2.1, 38.5, 0.42, true);
    this.addCoverPoint(-1.8, 0, 35.4, 1.5, 0.2, 0, 1, 0);
    this.addCoverPoint(-4.6, 0, 37.8, -0.5, 1.2, 0.3, 1, 0);

    // 3. East sidewalk crates & sandbag stone barricade
    this.buildCoverBarricade(3.8, 0, 35.0, 2.6, 1.24, 0.95, 'crate');
    this.addCoverPoint(3.6, 0, 33.4, -1.4, 0.1, 0, 1, 0);

    // 4. Mid-street checkpoint barricades before the Viaduct
    this.buildCoverBarricade(-4.2, 0, 25.5, 2.8, 1.25, 0.95, 'stone');
    this.buildCoverBarricade(2.2, 0, 24.0, 2.6, 1.22, 0.95, 'crate');
    this.addCoverPoint(-4.0, 0, 24.0, 1.5, 0.1, 0, 1, 0);
    this.addCoverPoint(2.2, 0, 22.4, -1.4, 0.1, 0, 1, 0);
  }

  private buildSector2ViaductBridge(): void {
    // Flanking Gothic stone warehouses along viaduct approach (z: +14 -> -12)
    this.buildVictorianTownhouse(-14.6, 6, 16, 6.8, 18.0, 1);
    this.buildVictorianTownhouse(14.6, 6, 16, 6.8, 17.2, -1);
    this.buildVictorianTownhouse(-14.6, -7, 13, 6.8, 15.5, 1);
    this.buildVictorianTownhouse(14.6, -7, 13, 6.8, 16.0, -1);

    // === GRAND 3D STONE VIADUCT OVERPASS BRIDGE AT z = +4 (Bridge deck y = 3.2m!) ===
    const deckY = 3.2;
    const bridgeZ = 4.0;
    const bridgeDepth = 6.2;

    // 4 Massive Stone Arch Piers supporting the overpass (leaving wide carriage arch at x=-4..+4 + side arches!)
    const pierXs = [-10.2, -4.4, 4.4, 10.2];
    for (const px of pierXs) {
      this.addSolidBlock(px, 1.65, bridgeZ, 1.55, 3.3, bridgeDepth, this.matStone);
      // Molded stone pier plinth & capital
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.35, bridgeDepth + 0.3), this.matStoneTrim);
      cap.position.set(px, 3.1, bridgeZ);
      this.group.add(cap);
    }

    // Bridge road deck slab (y = 2.85 .. 3.25)
    const deck = new THREE.Mesh(new THREE.BoxGeometry(22.4, 0.42, bridgeDepth), this.matStone);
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

    // Sculpted Gothic Stone Arch Rib rings beneath the bridge spans (central + side arches)
    for (const [ax, radius] of [
      [0, 3.7],
      [-7.3, 2.2],
      [7.3, 2.2],
    ]) {
      for (const az of [bridgeZ - bridgeDepth * 0.46, bridgeZ + bridgeDepth * 0.46]) {
        const arch = new THREE.Mesh(
          new THREE.TorusGeometry(radius, 0.28, 8, 22, Math.PI),
          this.matStoneTrim,
        );
        arch.position.set(ax, 1.0, az);
        arch.castShadow = true;
        this.group.add(arch);
      }
    }

    // Bridge Tactical Parapet Balustrade Walls (height 1.08m — crisp waist-high cover on bridge!)
    // South parapet (z = +7.0) with break on East staircase landing (x = 7.2..10.2)
    this.addSolidBlock(-2.0, deckY + 0.54, bridgeZ + bridgeDepth * 0.5 - 0.22, 16.5, 1.08, 0.42, this.matStone, {
      isCover: true,
    });
    // North parapet (z = +1.0) with break on West descent stairs (x = -10.2..-7.2)
    this.addSolidBlock(2.0, deckY + 0.54, bridgeZ - bridgeDepth * 0.5 + 0.22, 16.5, 1.08, 0.42, this.matStone, {
      isCover: true,
    });

    // Cover positions on top of the Overpass Bridge!
    this.addCoverPoint(-1.8, deckY, bridgeZ + 1.8, 0, 0.4, 0, 1, 1);
    this.addCoverPoint(2.4, deckY, bridgeZ + 1.8, 0, 0.4, 0, 1, 1);

    // === EAST WALKABLE STONE STAIRCASE (z: +16.2 -> +7.1 climbs y: 0.2 -> 3.2m!) ===
    this.buildStoneStaircase(8.9, 16.2, 7.1, 2.6, 0.2, deckY, 14);

    // === WEST WALKABLE DESCENT STAIRCASE (z: +0.9 -> -8.2 descends y: 3.2 -> 0.2m!) ===
    this.buildStoneStaircase(-8.9, 0.9, -8.2, 2.6, deckY, 0.2, 14);

    // Gaslamps flanking the Viaduct Bridge deck & road checkpoint below
    this.buildGaslamp(-3.6, deckY, bridgeZ + 2.6, 0xffaa4c, 16);
    this.buildGaslamp(3.6, deckY, bridgeZ + 2.6, 0xffaa4c, 16);
    this.buildGaslamp(-5.6, 0.2, -3.5, 0xff9a40, 16);
    this.buildGaslamp(5.6, 0.2, -9.5, 0xff9a40, 17);

    // Street-level checkpoint cover under and north of the Viaduct
    this.buildCoverBarricade(-1.8, 0, 9.2, 2.5, 1.2, 0.9, 'stone');
    this.buildCoverBarricade(2.4, 0, -2.5, 2.8, 1.24, 0.95, 'crate');
    this.buildCoverBarricade(-3.4, 0, -8.5, 2.6, 1.2, 0.9, 'stone');
    this.addCoverPoint(-1.8, 0, 7.6, 1.4, 0, 0, 1, 1);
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
    }

    // Inner side stone handrail balustrade so staircase looks genuinely architectural
    const innerSide = cx > 0 ? -1 : 1;
    const railX = cx + innerSide * (width * 0.5 + 0.14);
    const midY = (yStart + yEnd) * 0.5 + 0.55;
    const slopeLen = Math.hypot(zEnd - zStart, yEnd - yStart);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.9, slopeLen), this.matStone);
    rail.position.set(railX, midY, (zStart + zEnd) * 0.5);
    rail.rotation.x = Math.atan2(yEnd - yStart, -(zEnd - zStart));
    rail.castShadow = true;
    this.group.add(rail);

    // Smooth continuous ramp platform for butter-smooth FPS stair climbing (zero jitter!)
    this.platforms.push({
      minX: cx - width * 0.5 - 0.1,
      maxX: cx + width * 0.5 + 0.1,
      minZ,
      maxZ,
      yStart: zStart > zEnd ? yStart : yEnd, // height at maxZ
      yEnd: zStart > zEnd ? yEnd : yStart, // height at minZ
      rampAxis: 'z',
    });
  }

  private buildSector3CloisterCourtyard(): void {
    // Widened wet cobblestone courtyard floor (x: -18 .. +18, z: -12 .. -46)
    // South flanking walls closing the transition from the street into the wider courtyard
    this.addSolidBlock(-14.5, 5.5, -13.5, 7.2, 11, 1.4, this.matStone);
    this.addSolidBlock(14.5, 5.5, -13.5, 7.2, 11, 1.4, this.matStone);

    // Outer courtyard boundary Gothic walls & townhouses (x = ±18.5)
    this.buildVictorianTownhouse(-21.2, -22, 18, 6.4, 15.5, 1);
    this.buildVictorianTownhouse(-21.2, -39, 17, 6.4, 16.5, 1);
    this.buildVictorianTownhouse(21.2, -22, 18, 6.4, 15.5, -1);
    this.buildVictorianTownhouse(21.2, -39, 17, 6.4, 16.5, -1);

    // Covered Flanking Gothic Stone Cloister Colonnades (x = ±12.2, z = -16 .. -40)
    for (const side of [-1, 1]) {
      const colX = side * 12.2;
      // Overhead stone roof slab covering the flanking arcade walkway
      const arcadeRoof = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.65, 28), this.matStone);
      arcadeRoof.position.set(side * 15.0, 5.6, -28);
      arcadeRoof.castShadow = true;
      arcadeRoof.receiveShadow = true;
      this.group.add(arcadeRoof);

      // Sloped slate roof eaves facing the courtyard
      const eaves = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.35, 28.4), this.matSlateRoof);
      eaves.position.set(side * 14.8, 6.25, -28);
      eaves.rotation.z = side * 0.22;
      this.group.add(eaves);

      for (let z = -17; z >= -38; z -= 5.25) {
        // Fluted carved stone column + stepped plinth + carved capital (NO primitive bare cylinder!)
        const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.65, 1.15), this.matStoneTrim);
        plinth.position.set(colX, 0.325, z);
        plinth.castShadow = true;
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

        // Pointed stone arch spanning between columns
        if (z > -38) {
          const arch = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.22, 7, 18, Math.PI), this.matStoneTrim);
          arch.rotation.y = Math.PI / 2;
          arch.position.set(colX, 3.0, z - 2.625);
          this.group.add(arch);
        }
      }

      // Flanking cover inside cloisters
      this.addCoverPoint(colX + side * 1.6, 0, -24.5, -side * 1.4, 0.6, -side, 0.8, 2);
      this.addCoverPoint(colX + side * 1.6, 0, -34.5, -side * 1.4, 0.6, -side, 0.8, 2);
    }

    // === CENTERPIECE: GROUNDED WEATHERED DARK-STONE VICTORIAN OCTAGONAL FOUNTAIN (z = -27) ===
    const fz = -27.0;
    const basinOuter = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.7, 0.92, 8), this.matStone);
    basinOuter.position.set(0, 0.46, fz);
    basinOuter.castShadow = true;
    basinOuter.receiveShadow = true;
    this.group.add(basinOuter);
    this.bulletBlockMeshes.push(basinOuter);

    const basinRim = new THREE.Mesh(new THREE.TorusGeometry(3.42, 0.22, 8, 8), this.matStoneTrim);
    basinRim.rotation.x = Math.PI / 2;
    basinRim.rotation.z = Math.PI / 8;
    basinRim.position.set(0, 0.94, fz);
    this.group.add(basinRim);

    // Dark mirror-wet rainwater surface reflecting moonlit sky!
    const waterDisc = new THREE.Mesh(
      new THREE.CircleGeometry(3.25, 16),
      new THREE.MeshStandardMaterial({
        color: 0x0b1520,
        roughness: 0.05,
        metalness: 0.15,
        envMapIntensity: 1.85,
      }),
    );
    waterDisc.rotation.x = -Math.PI / 2;
    waterDisc.position.set(0, 0.82, fz);
    this.group.add(waterDisc);

    // Tiered carved Gothic stone pedestal + upper bowl + bronze finial
    const ped1 = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.92, 1.9, 8), this.matStone);
    ped1.position.set(0, 1.55, fz);
    ped1.castShadow = true;
    this.group.add(ped1);
    const bowl2 = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 0.65, 0.55, 8), this.matStoneTrim);
    bowl2.position.set(0, 2.62, fz);
    bowl2.castShadow = true;
    this.group.add(bowl2);
    const spire = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.45, 8), this.matDarkIron);
    spire.position.set(0, 3.6, fz);
    this.group.add(spire);

    this.cylinderColliders.push({ x: 0, z: fz, radius: 3.7, minY: 0, maxY: 1.05, blocksBullets: true });

    // Courtyard tactical cover & gaslamps
    this.buildHackneyCarriage(6.4, -20.5, -0.65, false);
    this.buildCoverBarricade(-6.2, 0, -21.5, 2.8, 1.2, 0.95, 'stone');
    this.buildCoverBarricade(-5.4, 0, -34.5, 2.6, 1.22, 0.95, 'crate');
    this.buildCoverBarricade(5.4, 0, -34.5, 2.6, 1.22, 0.95, 'stone');
    this.addCoverPoint(-6.0, 0, -23.0, 1.4, 0, 0, 1, 2);
    this.addCoverPoint(5.8, 0, -23.2, -1.4, 0, 0, 1, 2);
    this.addCoverPoint(-5.2, 0, -36.0, 1.4, 0, 0, 1, 2);
    this.addCoverPoint(5.2, 0, -36.0, -1.4, 0, 0, 1, 2);

    this.buildGaslamp(-9.5, 0, -18, 0xff9a40, 18);
    this.buildGaslamp(9.5, 0, -18, 0xff9a40, 18);
    this.buildGaslamp(-9.5, 0, -35, 0xff9a40, 18);
    this.buildGaslamp(9.5, 0, -35, 0xff9a40, 18);

    // === GRAND CATHEDRAL STONE STEPS (z: -39.5 -> -45.5 climbs y: 0 -> 2.0m!) ===
    this.buildStoneStaircase(0, -39.5, -45.5, 11.2, 0.0, 2.0, 10);
    // Flanking step balustrades
    for (const sx of [-6.0, 6.0]) {
      this.addSolidBlock(sx, 1.2, -42.5, 0.95, 2.4, 6.4, this.matStone);
      this.buildGaslamp(sx, 2.4, -40.2, 0xffaa4c, 18);
    }
  }

  private buildSector4CathedralSanctum(): void {
    const floorY = 2.0;
    const frontZ = -46.0;
    const backZ = -74.0;
    const naveW = 22.0;
    const naveLen = 28.5;
    const wallH = 15.5;

    // Cathedral stone landing + interior nave floor (y = 2.0m!)
    const floor = new THREE.Mesh(new THREE.BoxGeometry(naveW + 2, 2.0, naveLen + 2), this.matCathedralFloor);
    floor.position.set(0, floorY - 1.0, (frontZ + backZ) * 0.5);
    floor.receiveShadow = true;
    this.group.add(floor);
    this.bulletBlockMeshes.push(floor);

    this.platforms.push({
      minX: -naveW * 0.5,
      maxX: naveW * 0.5,
      minZ: backZ,
      maxZ: frontZ + 0.8,
      yStart: floorY,
      yEnd: floorY,
    });

    // === TOWERING TWIN-SPIRE GOTHIC CATHEDRAL WEST FRONT (at z = -46) ===
    // Left & right monumental walls leaving a wide 6.8m open gothic portal archway in center!
    this.addSolidBlock(-7.6, floorY + wallH * 0.5, frontZ, 8.4, wallH, 2.2, this.matStone);
    this.addSolidBlock(7.6, floorY + wallH * 0.5, frontZ, 8.4, wallH, 2.2, this.matStone);
    // Upper lintel facade above the grand portal
    this.addSolidBlock(0, floorY + 11.0, frontZ, 7.6, 9.2, 2.2, this.matStone);

    // Sculpted Gothic pointed portal arch trim
    const portalArch = new THREE.Mesh(new THREE.TorusGeometry(3.45, 0.38, 10, 24, Math.PI), this.matStoneTrim);
    portalArch.position.set(0, floorY + 3.4, frontZ + 1.1);
    this.group.add(portalArch);

    // Towering Twin Gothic Bell Towers + Steeple Spires rising 30m into the moonlit storm sky!
    for (const tx of [-9.4, 9.4]) {
      const tower = new THREE.Mesh(new THREE.BoxGeometry(5.2, 21.0, 5.2), this.matFacade);
      tower.position.set(tx, floorY + 10.5, frontZ - 0.6);
      tower.castShadow = true;
      tower.receiveShadow = true;
      this.group.add(tower);

      const belfryCornice = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.7, 5.8), this.matStoneTrim);
      belfryCornice.position.set(tx, floorY + 21.1, frontZ - 0.6);
      this.group.add(belfryCornice);

      const steeple = new THREE.Mesh(new THREE.ConeGeometry(2.85, 11.5, 4), this.matSlateRoof);
      steeple.rotation.y = Math.PI / 4;
      steeple.position.set(tx, floorY + 27.1, frontZ - 0.6);
      steeple.castShadow = true;
      this.group.add(steeple);

      const cross = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.8, 0.16), this.matBrass);
      cross.position.set(tx, floorY + 33.4, frontZ - 0.6);
      this.group.add(cross);
    }

    // Photorealistic Glowing Gothic Rose Stained-Glass Window on the Cathedral Front & Back Apse!
    const roseMat = new THREE.MeshStandardMaterial({
      map: this.pbr.stainedGlassMap,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: this.pbr.stainedGlassEmissive,
      emissiveIntensity: 1.65,
      roughness: 0.25,
      metalness: 0.1,
    });
    const frontRose = new THREE.Mesh(new THREE.CircleGeometry(3.2, 32), roseMat);
    frontRose.position.set(0, floorY + 11.4, frontZ + 1.15);
    this.group.add(frontRose);

    const apseRose = new THREE.Mesh(new THREE.CircleGeometry(4.4, 32), roseMat);
    apseRose.position.set(0, floorY + 8.6, backZ + 0.65);
    this.group.add(apseRose);

    // Diagonal Moonlight Volumetric Shaft streaming from the Apse Rose Window onto the Altar!
    const roseRayMat = createVolumetricGodrayMaterial(0x7caeff, 0.14);
    this.godrayMats.push(roseRayMat);
    const roseRay = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 5.8, 16, 20, 1, true), roseRayMat);
    roseRay.position.set(0, floorY + 5.2, backZ + 5.8);
    roseRay.rotation.x = 0.56;
    roseRay.raycast = () => {};
    this.group.add(roseRay);

    // Interior Nave Walls, Vaulted Ceiling Ribs & Fluted Columns
    this.addSolidBlock(-naveW * 0.5 - 0.8, floorY + wallH * 0.5, (frontZ + backZ) * 0.5, 1.6, wallH, naveLen, this.matFacade);
    this.addSolidBlock(naveW * 0.5 + 0.8, floorY + wallH * 0.5, (frontZ + backZ) * 0.5, 1.6, wallH, naveLen, this.matFacade);
    this.addSolidBlock(0, floorY + wallH * 0.5, backZ - 0.6, naveW + 2, wallH, 1.4, this.matStone);

    // Vaulted dark timber & stone ceiling
    const ceiling = new THREE.Mesh(new THREE.BoxGeometry(naveW + 2, 0.9, naveLen + 2), this.matStone);
    ceiling.position.set(0, floorY + wallH, (frontZ + backZ) * 0.5);
    this.group.add(ceiling);

    for (let z = -51; z >= -69; z -= 6) {
      // Ribbed gothic ceiling transverse arch
      const vaultRib = new THREE.Mesh(new THREE.TorusGeometry(naveW * 0.46, 0.36, 8, 22, Math.PI), this.matStoneTrim);
      vaultRib.position.set(0, floorY + wallH - 9.8, z);
      this.group.add(vaultRib);

      for (const side of [-1, 1]) {
        const px = side * 7.2;
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.54, wallH - 1.5, 12), this.matStone);
        col.position.set(px, floorY + (wallH - 1.5) * 0.5, z);
        col.castShadow = true;
        col.receiveShadow = true;
        this.group.add(col);
        this.bulletBlockMeshes.push(col);
        this.cylinderColliders.push({ x: px, z, radius: 0.62, minY: floorY, maxY: floorY + wallH, blocksBullets: true });
      }
    }

    // Tactical Aged-Oak Cathedral Pews arranged as authentic waist-high indoor FPS cover!
    for (const pz of [-53.5, -58.5, -63.5]) {
      for (const side of [-1, 1]) {
        this.buildCoverBarricade(side * 3.8, floorY, pz, 3.8, 1.12, 0.72, 'crate');
        this.addCoverPoint(side * 3.8, floorY, pz - 1.15, -side * 1.4, 0, 0, 1, 3);
      }
    }

    // Elevated Sanctum Altar Dais (z = -69.5 .. -73.5, y = 2.55m)
    const dais = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.55, 4.5), this.matStoneTrim);
    dais.position.set(0, floorY + 0.275, -71.2);
    dais.receiveShadow = true;
    this.group.add(dais);
    this.platforms.push({
      minX: -5.25,
      maxX: 5.25,
      minZ: -73.5,
      maxZ: -68.9,
      yStart: floorY + 0.55,
      yEnd: floorY + 0.55,
    });

    // Warm Nave Candelabra Lanterns
    this.buildGaslamp(-6.2, floorY, -52, 0xffaa4a, 16);
    this.buildGaslamp(6.2, floorY, -52, 0xffaa4a, 16);
    this.buildGaslamp(-6.2, floorY, -65, 0xffaa4a, 17);
    this.buildGaslamp(6.2, floorY, -65, 0xffaa4a, 17);
  }

  /**
   * Batches static non-collider architectural meshes by identical material & shadow flags
   * so ~500 rich 3D Victorian moldings, railings, arches & spires draw in ~18 crisp WebGL calls!
   */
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

  private buildStreetSteamAndRain(): void {
    // Low drifting Victorian midnight street fog wisps along the boulevard & courtyard
    const mistCoords: [number, number, number, number][] = [
      [-4, 0.7, 45, 16],
      [4, 0.8, 30, 18],
      [0, 0.9, 12, 18],
      [-5, 0.7, -22, 20],
      [6, 0.8, -32, 20],
    ];
    for (const [mx, my, mz, ms] of mistCoords) {
      const mMat = createDriftingMistMaterial();
      this.mistMats.push(mMat);
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(ms, ms), mMat);
      plane.rotation.x = -Math.PI / 2;
      plane.position.set(mx, my, mz);
      plane.raycast = () => {};
      this.group.add(plane);
      this.mistMeshes.push(plane);
    }

    // Delicate, subtle translucent rain streaks localized smoothly around the player (never thick grey lines!)
    const rainCount = 420;
    this.rainPositions = new Float32Array(rainCount * 6);
    for (let i = 0; i < rainCount; i++) {
      const rx = (Math.random() - 0.5) * 34;
      const ry = Math.random() * 18;
      const rz = 55 + (Math.random() - 0.5) * 34;
      this.rainPositions[i * 6] = rx;
      this.rainPositions[i * 6 + 1] = ry;
      this.rainPositions[i * 6 + 2] = rz;
      this.rainPositions[i * 6 + 3] = rx - 0.05;
      this.rainPositions[i * 6 + 4] = ry - 0.62;
      this.rainPositions[i * 6 + 5] = rz - 0.03;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));
    const rainMat = new THREE.LineBasicMaterial({
      color: 0x9eb8d6,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
    });
    this.rainLines = new THREE.LineSegments(rainGeo, rainMat);
    this.rainLines.frustumCulled = false;
    this.rainLines.raycast = () => {};
    this.group.add(this.rainLines);

    // Subtle puddle splash rings
    const ringGeo = new THREE.RingGeometry(0.04, 0.08, 12);
    for (let i = 0; i < 16; i++) {
      const rMat = new THREE.MeshBasicMaterial({
        color: 0x9ec0e0,
        transparent: true,
        opacity: 0.25,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(ringGeo, rMat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set((Math.random() - 0.5) * 14, 0.02, 50 + (Math.random() - 0.5) * 18);
      mesh.raycast = () => {};
      this.group.add(mesh);
      this.rainRipples.push({ mesh, age: Math.random() * 0.8, maxAge: 0.55 + Math.random() * 0.35 });
    }
  }

  private defineObjectivesAndSpawns(): void {
    this.objectives.push(
      {
        id: 0,
        code: 'OBJ 01',
        title: '가스등 대로 돌파',
        subtitle: '마차 바리케이드 매복 병력을 제압하고 전진하라',
        waypoint: new THREE.Vector3(0, 1.8, 22),
        sector: 0,
      },
      {
        id: 1,
        code: 'OBJ 02',
        title: '석조 아치교 검문소 장악',
        subtitle: '2층 석조 다리 저격수와 도로 검문소를 정리하라',
        waypoint: new THREE.Vector3(0, 4.2, -10),
        sector: 1,
      },
      {
        id: 2,
        code: 'OBJ 03',
        title: '대성당 회랑 진격',
        subtitle: '회랑 측면 우회조와 마당 수비대를 격파하라',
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

    // Sector 0: Gaslamp Boulevard ambush squad
    this.sectorSpawns.push(
      { sector: 0, x: -1.8, y: 0, z: 35.2, archetype: 'gunman' },
      { sector: 0, x: 3.6, y: 0, z: 33.4, archetype: 'gunman' },
      { sector: 0, x: -4.0, y: 0, z: 24.0, archetype: 'rifleman' },
      { sector: 0, x: 2.2, y: 0, z: 22.4, archetype: 'duelist' },
    );

    // Sector 1: Viaduct Overpass (2-level vertical gunfight!)
    this.sectorSpawns.push(
      { sector: 1, x: -1.8, y: 3.2, z: 5.8, archetype: 'rifleman' },
      { sector: 1, x: 2.4, y: 3.2, z: 5.8, archetype: 'gunman' },
      { sector: 1, x: -1.8, y: 0, z: 7.6, archetype: 'enforcer' },
      { sector: 1, x: 2.2, y: 0, z: -4.1, archetype: 'gunman' },
      { sector: 1, x: -3.2, y: 0, z: -10.1, archetype: 'rifleman' },
    );

    // Sector 2: Cloister Courtyard & Cathedral Steps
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
      { sector: 3, x: 0, y: 2.55, z: -70.6, archetype: 'commander' },
    );
  }

  /**
   * Computes smooth continuous walkable ground/stair/bridge/cathedral elevation at (x, z)
   * respecting current vertical height so walking UNDER the viaduct bridge stays at y=0
   * while climbing the East/West staircases smoothly steps onto the y=3.2m bridge deck!
   */
  public getFloorHeightAt(x: number, z: number, currentFootY = 0): number {
    let bestY = 0;
    for (const p of this.platforms) {
      if (x >= p.minX && x <= p.maxX && z >= p.minZ && z <= p.maxZ) {
        let py = p.yStart;
        if (p.rampAxis === 'z' && Math.abs(p.maxZ - p.minZ) > 0.001) {
          const t = THREE.MathUtils.clamp((p.maxZ - z) / (p.maxZ - p.minZ), 0, 1);
          py = THREE.MathUtils.lerp(p.yStart, p.yEnd, t);
        }
        // Only snap up onto platforms within climbable step height (+0.95m), prevents snapping through bridge ceiling!
        if (py <= currentFootY + 0.95 && py > bestY) {
          bestY = py;
        }
      }
    }
    return bestY;
  }

  /**
   * Resolves horizontal circle collision against walls, buildings, carriages & cover at actor's current elevation!
   */
  public resolveCircleCollision(pos: THREE.Vector3, radius: number, actorFootY = 0, actorHeight = 1.75): void {
    // Hard mission corridor bounds
    const maxAbsX = pos.z < -12 && pos.z > -46 ? 17.4 : pos.z <= -46 ? 10.6 : 10.7;
    pos.x = THREE.MathUtils.clamp(pos.x, -maxAbsX + radius, maxAbsX - radius);
    pos.z = THREE.MathUtils.clamp(pos.z, -73.0 + radius, 64.5 - radius);

    const actorTop = actorFootY + actorHeight;

    for (const b of this.boxColliders) {
      // Skip boxes cleanly above or below our current floor level (e.g. overpass bridge vs street!)
      if (b.maxY <= actorFootY + 0.32 || b.minY >= actorTop - 0.1) continue;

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
          // Inside box: push along shallowest axis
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
      if (c.maxY <= actorFootY + 0.32 || c.minY >= actorTop - 0.1) continue;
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

    // Move directional moonlight shadow frustum smoothly with player for razor-sharp shadows across all 135m!
    this.moonTarget.position.set(playerPos.x, playerPos.y, playerPos.z - 6);
    this.moonLight.position.set(playerPos.x - 22, playerPos.y + 42, playerPos.z + 18);
    this.moonTarget.updateMatrixWorld();

    // Assign our 8 active warm amber PointLights to the 8 closest street gaslamps around the player!
    const ranked = this.lampAnchors
      .map((a) => ({ a, distSq: a.pos.distanceToSquared(playerPos) }))
      .sort((u, v) => u.distSq - v.distSq);

    for (let i = 0; i < this.activeLampPool.length; i++) {
      const pl = this.activeLampPool[i];
      const entry = ranked[i];
      if (!entry || entry.distSq > 46 * 46) {
        pl.intensity = 0;
        continue;
      }
      const flicker = 0.92 + Math.sin(elapsed * 7.2 + entry.a.phase) * 0.05 + Math.sin(elapsed * 15.1 + entry.a.phase) * 0.03;
      pl.position.copy(entry.a.pos);
      pl.color.setHex(entry.a.color);
      pl.distance = entry.a.distance;
      pl.intensity = entry.a.intensity * flicker;
    }

    for (const gm of this.godrayMats) gm.uniforms.uTime.value = elapsed;
    for (const mm of this.mistMats) mm.uniforms.uTime.value = elapsed;

    // Occasional distant Victorian storm lightning flash
    this.lightningCooldown -= dt;
    if (this.lightningCooldown <= 0) {
      this.lightningCooldown = 14 + Math.random() * 14;
      this.lightningFlash = 0.75;
    }
    if (this.lightningFlash > 0) {
      this.lightningFlash = Math.max(0, this.lightningFlash - dt * 3.8);
      this.lightningLight.intensity = this.lightningFlash * 3.2;
    } else {
      this.lightningLight.intensity = 0;
    }

    // Rain streaks centered around player (hidden inside the Cathedral nave!)
    const indoors = this.isIndoorCathedral(playerPos);
    this.rainLines.visible = !indoors;
    if (!indoors) {
      const arr = this.rainPositions;
      const count = arr.length / 6;
      for (let i = 0; i < count; i++) {
        const idx = i * 6;
        arr[idx + 1] -= dt * 24;
        arr[idx + 4] -= dt * 24;
        if (arr[idx + 1] < 0.1 || Math.abs(arr[idx + 2] - playerPos.z) > 22) {
          const rx = playerPos.x + (Math.random() - 0.5) * 28;
          const ry = 13 + Math.random() * 8;
          const rz = playerPos.z + (Math.random() - 0.5) * 32;
          arr[idx] = rx;
          arr[idx + 1] = ry;
          arr[idx + 2] = rz;
          arr[idx + 3] = rx - 0.04;
          arr[idx + 4] = ry - 0.55;
          arr[idx + 5] = rz - 0.02;
        }
      }
      this.rainLines.geometry.attributes.position.needsUpdate = true;
    }

    // Subtle puddle splash rings outdoors
    for (const r of this.rainRipples) {
      r.mesh.visible = !indoors;
      if (indoors) continue;
      r.age += dt;
      if (r.age >= r.maxAge) {
        r.age = 0;
        r.mesh.position.set(
          playerPos.x + (Math.random() - 0.5) * 14,
          0.025,
          playerPos.z - 4 + (Math.random() - 0.5) * 16,
        );
      }
      const p = r.age / r.maxAge;
      const sc = 0.6 + p * 2.2;
      r.mesh.scale.set(sc, sc, 1);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - p) * 0.22;
    }
  }
}
