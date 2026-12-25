import * as THREE from 'three';
import { ProceduralTextureSet } from '../engine/ProceduralTextures';
import { DeductionClue, WorldBoxCollider, WorldCylinderCollider } from '../types';

export interface ArenaSpawnPoint {
  x: number;
  z: number;
}

export interface SilveriumBarrel {
  id: number;
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  position: THREE.Vector3;
  active: boolean;
}

export interface ClueNode {
  clue: DeductionClue;
  group: THREE.Group;
  prism: THREE.Mesh;
  beacon: THREE.Mesh;
}

interface RainRipple {
  mesh: THREE.Mesh;
  age: number;
  maxAge: number;
}

export class VictorianPlaza {
  public readonly group = new THREE.Group();
  public readonly boxColliders: WorldBoxCollider[] = [];
  public readonly cylinderColliders: WorldCylinderCollider[] = [];
  public readonly bulletBlockMeshes: THREE.Object3D[] = [];
  public readonly spawnPoints: ArenaSpawnPoint[] = [];
  public readonly barrels: SilveriumBarrel[] = [];
  public readonly clueNodes: ClueNode[] = [];
  public readonly arenaHalfSize = 27.5;

  private gaslampLights: { light: THREE.PointLight; baseIntensity: number; phase: number }[] = [];
  private rainLines!: THREE.LineSegments;
  private rainPositions!: Float32Array;
  private rainRipples: RainRipple[] = [];
  private embers!: THREE.Points;
  private emberBaseY!: Float32Array;
  private silverFountainSurface!: THREE.Mesh;
  private clockHourHand!: THREE.Mesh;
  private clockMinuteHand!: THREE.Mesh;
  private moonLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private fountainLight!: THREE.PointLight;
  private lightningLight!: THREE.DirectionalLight;
  private lightningCooldown = 14;
  private lightningFlashTimer = 0;
  private eclipseMode = false;
  private monocleBoost = false;
  private clockTime = 11.82; // Near midnight!

  constructor(private readonly scene: THREE.Scene, private readonly textures: ProceduralTextureSet) {
    this.buildSkyAndLighting();
    this.buildPlazaFloor();
    this.buildCentralSilveriumFountain();
    this.buildCathedralAndClocktower();
    this.buildVictorianPerimeterBuildings();
    this.buildArtNouveauColonnadesAndCover();
    this.buildGaslamps();
    this.buildInteractiveBarrelsAndClues();
    this.buildAtmosphericRainAndEmbers();
    this.defineSpawnPoints();
    this.scene.add(this.group);
  }

  private buildSkyAndLighting(): void {
    // Rich Victorian Midnight Sky Dome Shader (cool indigo zenith, misty gaslamp-warm horizon)
    const skyGeo = new THREE.SphereGeometry(190, 32, 20);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTopColor: { value: new THREE.Color(0x060a14) },
        uMidColor: { value: new THREE.Color(0x132036) },
        uHorizonColor: { value: new THREE.Color(0x282735) },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uMidColor;
        uniform vec3 uHorizonColor;
        varying vec3 vWorldPos;
        void main() {
          float h = clamp(normalize(vWorldPos).y, 0.0, 1.0);
          vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.28, h));
          col = mix(col, uTopColor, smoothstep(0.24, 0.78, h));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.group.add(new THREE.Mesh(skyGeo, skyMat));

    // Atmospheric Victorian Mist
    this.scene.fog = new THREE.FogExp2(0x121928, 0.0175);

    // Silver Full Moon perched above the Cathedral Clocktower with soft atmospheric mist halo
    const moonGroup = new THREE.Group();
    moonGroup.position.set(-14, 52, -98);
    const moonMesh = new THREE.Mesh(
      new THREE.CircleGeometry(10.5, 48),
      new THREE.MeshBasicMaterial({ color: 0xf0f6ff, fog: false }),
    );
    moonGroup.add(moonMesh);

    const moonHaloTex = this.createRadialGlowTexture('rgba(170, 218, 255, 0.58)', 'rgba(110, 170, 240, 0.16)');
    const haloMat = new THREE.MeshBasicMaterial({
      map: moonHaloTex,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(54, 54), haloMat);
    halo.position.z = -0.4;
    moonGroup.add(halo);
    this.group.add(moonGroup);

    // Ambient + Cool Silver Moonlight + Warm Ground Bounce
    this.hemiLight = new THREE.HemisphereLight(0x88b4e8, 0x2d2322, 0.95);
    this.group.add(this.hemiLight);

    this.moonLight = new THREE.DirectionalLight(0xb2d4ff, 1.75);
    this.moonLight.position.set(-20, 46, -34);
    this.moonLight.castShadow = true;
    this.moonLight.shadow.mapSize.set(2048, 2048);
    this.moonLight.shadow.camera.near = 6;
    this.moonLight.shadow.camera.far = 115;
    const d = 36;
    this.moonLight.shadow.camera.left = -d;
    this.moonLight.shadow.camera.right = d;
    this.moonLight.shadow.camera.top = d;
    this.moonLight.shadow.camera.bottom = -d;
    this.moonLight.shadow.bias = -0.0005;
    this.group.add(this.moonLight);

    // Subtle warm city bounce light from south
    const cityFill = new THREE.DirectionalLight(0xe6a55c, 0.55);
    cityFill.position.set(24, 18, 32);
    this.group.add(cityFill);
  }

  private buildPlazaFloor(): void {
    // Rain-slicked wet cobblestone surface
    const floorGeo = new THREE.PlaneGeometry(70, 70);
    const floorMat = new THREE.MeshStandardMaterial({
      map: this.textures.cobblestoneDiffuse,
      roughnessMap: this.textures.cobblestoneRoughness,
      bumpMap: this.textures.cobblestoneBump,
      bumpScale: 0.08,
      roughness: 0.42,
      metalness: 0.28,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.group.add(floor);

    // Inlaid Art Nouveau Burnished Gold & Silver Concentric Plaza Rings
    const goldInlayMat = new THREE.MeshStandardMaterial({
      color: 0xc9a259,
      roughness: 0.28,
      metalness: 0.85,
      emissive: 0x3b2a0e,
      emissiveIntensity: 0.35,
    });

    for (const radius of [7.5, 16.5, 25.5]) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(radius - 0.16, radius + 0.16, 64), goldInlayMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.015;
      ring.receiveShadow = true;
      this.group.add(ring);
    }

    // Cardinal Silverium Conduit Strips recessed into cobblestones
    const conduitMat = new THREE.MeshStandardMaterial({
      color: 0x6ab4d9,
      emissive: 0x3b96cc,
      emissiveIntensity: 0.58,
      roughness: 0.22,
      metalness: 0.72,
    });

    for (let i = 0; i < 4; i++) {
      const angle = (i * Math.PI) / 2;
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 18), conduitMat);
      strip.rotation.x = -Math.PI / 2;
      strip.rotation.z = angle;
      strip.position.set(Math.sin(angle) * 16.5, 0.02, Math.cos(angle) * 16.5);
      this.group.add(strip);
    }
  }

  private buildCentralSilveriumFountain(): void {
    const fountain = new THREE.Group();

    const stoneMat = new THREE.MeshStandardMaterial({
      map: this.textures.masonryDiffuse,
      bumpMap: this.textures.masonryBump,
      bumpScale: 0.05,
      color: 0x9aa8bc,
      roughness: 0.55,
      metalness: 0.18,
    });

    const ironMat = new THREE.MeshStandardMaterial({
      color: 0x1a2230,
      roughness: 0.32,
      metalness: 0.88,
    });

    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xd4af63,
      roughness: 0.25,
      metalness: 0.92,
    });

    // Lower circular basin pedestal
    const basinOuter = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 4.15, 1.15, 24), stoneMat);
    basinOuter.position.y = 0.575;
    basinOuter.castShadow = true;
    basinOuter.receiveShadow = true;
    fountain.add(basinOuter);
    this.bulletBlockMeshes.push(basinOuter);

    // Ornate gold rim molding
    const rim = new THREE.Mesh(new THREE.TorusGeometry(3.82, 0.14, 12, 36), goldMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 1.15;
    fountain.add(rim);

    // Glowing Liquid Silverium Pool Surface
    const silverLiquidMat = new THREE.MeshStandardMaterial({
      color: 0xb7ecff,
      emissive: 0x4dbfff,
      emissiveIntensity: 1.55,
      roughness: 0.08,
      metalness: 0.9,
    });
    this.silverFountainSurface = new THREE.Mesh(new THREE.CircleGeometry(3.55, 32), silverLiquidMat);
    this.silverFountainSurface.rotation.x = -Math.PI / 2;
    this.silverFountainSurface.position.y = 1.04;
    fountain.add(this.silverFountainSurface);

    // Central Art Nouveau Sculpture Spire
    const spireBase = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 1.1, 3.2, 16), stoneMat);
    spireBase.position.y = 2.0;
    spireBase.castShadow = true;
    fountain.add(spireBase);
    this.bulletBlockMeshes.push(spireBase);

    const orb = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.72, 1),
      new THREE.MeshStandardMaterial({
        color: 0xdbf4ff,
        emissive: 0x7fd8ff,
        emissiveIntensity: 2.1,
        roughness: 0.1,
        metalness: 0.9,
      }),
    );
    orb.position.y = 4.35;
    orb.name = 'silveriumOrb';
    fountain.add(orb);

    // Graceful Wrought-Iron Art Nouveau Pavilion Rib Dome overhead (open sides for clear FPS sightlines!)
    const domeY = 6.2;
    const crownRing = new THREE.Mesh(new THREE.TorusGeometry(4.2, 0.12, 10, 32), ironMat);
    crownRing.rotation.x = Math.PI / 2;
    crownRing.position.y = domeY;
    fountain.add(crownRing);

    const goldBand = new THREE.Mesh(new THREE.TorusGeometry(4.22, 0.05, 8, 32), goldMat);
    goldBand.rotation.x = Math.PI / 2;
    goldBand.position.y = domeY + 0.18;
    fountain.add(goldBand);

    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      const px = Math.cos(a) * 4.1;
      const pz = Math.sin(a) * 4.1;

      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, domeY, 10), ironMat);
      col.position.set(px, domeY / 2, pz);
      col.castShadow = true;
      fountain.add(col);

      // Curved dome rib
      const rib = new THREE.Mesh(new THREE.TorusGeometry(4.1, 0.07, 8, 20, Math.PI / 2), ironMat);
      rib.position.set(0, domeY, 0);
      rib.rotation.y = a;
      fountain.add(rib);
    }

    const finial = new THREE.Mesh(new THREE.ConeGeometry(0.28, 2.2, 8), goldMat);
    finial.position.y = domeY + 4.9;
    fountain.add(finial);

    // Fountain Silverium ambient point light
    this.fountainLight = new THREE.PointLight(0x7dd4ff, 6.5, 22, 1.5);
    this.fountainLight.position.set(0, 3.6, 0);
    fountain.add(this.fountainLight);

    this.group.add(fountain);
    this.cylinderColliders.push({
      x: 0,
      z: 0,
      radius: 4.35,
      minY: 0,
      maxY: 1.5,
      blocksBullets: true,
    });
  }

  private buildCathedralAndClocktower(): void {
    const north = new THREE.Group();
    north.position.set(0, 0, -34);

    const cathedralStone = new THREE.MeshStandardMaterial({
      map: this.textures.masonryDiffuse,
      bumpMap: this.textures.masonryBump,
      bumpScale: 0.06,
      color: 0x6f7c92,
      roughness: 0.72,
      metalness: 0.15,
    });

    const roofMat = new THREE.MeshStandardMaterial({
      color: 0x151d2c,
      roughness: 0.45,
      metalness: 0.4,
    });

    const goldTrim = new THREE.MeshStandardMaterial({
      color: 0xc9a259,
      roughness: 0.3,
      metalness: 0.85,
    });

    // Main Cathedral Nave Facade
    const nave = new THREE.Mesh(new THREE.BoxGeometry(36, 20, 10), cathedralStone);
    nave.position.set(0, 10, -4);
    nave.receiveShadow = true;
    north.add(nave);

    // Pointed Gothic Gable
    const gable = new THREE.Mesh(new THREE.ConeGeometry(13, 12, 4), roofMat);
    gable.rotation.y = Math.PI / 4;
    gable.position.set(0, 25, -4);
    north.add(gable);

    // Glowing Art Nouveau Rose Stained-Glass Window
    const roseMat = new THREE.MeshStandardMaterial({
      map: this.textures.stainedGlass,
      emissiveMap: this.textures.stainedGlass,
      emissive: 0xffd29d,
      emissiveIntensity: 1.35,
      roughness: 0.2,
    });
    const roseWindow = new THREE.Mesh(new THREE.CircleGeometry(4.4, 32), roseMat);
    roseWindow.position.set(0, 12.2, 1.08);
    north.add(roseWindow);

    const roseFrame = new THREE.Mesh(new THREE.TorusGeometry(4.5, 0.25, 10, 32), goldTrim);
    roseFrame.position.set(0, 12.2, 1.12);
    north.add(roseFrame);

    // Twin Gothic Spires flanking Cathedral
    for (const sx of [-15, 15]) {
      const tower = new THREE.Mesh(new THREE.BoxGeometry(7.5, 28, 7.5), cathedralStone);
      tower.position.set(sx, 14, -2);
      north.add(tower);

      const spire = new THREE.Mesh(new THREE.ConeGeometry(4.6, 15, 8), roofMat);
      spire.position.set(sx, 35.5, -2);
      north.add(spire);
    }

    // Iconic Illuminated Victorian Clocktower on North-East skyline (like Big Ben / Silvernia Tower)
    const ctX = 24;
    const ctZ = -8;
    const clockBody = new THREE.Mesh(new THREE.BoxGeometry(8.5, 38, 8.5), cathedralStone);
    clockBody.position.set(ctX, 19, ctZ);
    north.add(clockBody);

    const clockRoof = new THREE.Mesh(new THREE.ConeGeometry(6.2, 14, 4), roofMat);
    clockRoof.rotation.y = Math.PI / 4;
    clockRoof.position.set(ctX, 45, ctZ);
    north.add(clockRoof);

    const dialMat = new THREE.MeshStandardMaterial({
      map: this.textures.clockDial,
      emissiveMap: this.textures.clockDial,
      emissive: 0xffcf82,
      emissiveIntensity: 1.45,
      roughness: 0.25,
    });
    const dial = new THREE.Mesh(new THREE.CircleGeometry(3.3, 32), dialMat);
    dial.position.set(ctX, 32.5, ctZ + 4.35);
    north.add(dial);

    // Animated Clock Hands
    const handMat = new THREE.MeshBasicMaterial({ color: 0x12100e });
    const hourGeo = new THREE.BoxGeometry(0.24, 1.9, 0.08);
    hourGeo.translate(0, 0.75, 0);
    this.clockHourHand = new THREE.Mesh(hourGeo, handMat);
    this.clockHourHand.position.set(ctX, 32.5, ctZ + 4.44);
    north.add(this.clockHourHand);

    const minGeo = new THREE.BoxGeometry(0.16, 2.7, 0.08);
    minGeo.translate(0, 1.15, 0);
    this.clockMinuteHand = new THREE.Mesh(minGeo, handMat);
    this.clockMinuteHand.position.set(ctX, 32.5, ctZ + 4.48);
    north.add(this.clockMinuteHand);

    this.group.add(north);
  }

  private buildVictorianPerimeterBuildings(): void {
    const facadeMat = new THREE.MeshStandardMaterial({
      map: this.textures.facadeWindows,
      emissiveMap: this.textures.facadeWindows,
      emissive: 0xffc682,
      emissiveIntensity: 0.52,
      roughness: 0.65,
      metalness: 0.12,
    });

    const roofMat = new THREE.MeshStandardMaterial({
      color: 0x161d2b,
      roughness: 0.5,
      metalness: 0.35,
    });

    const addTownhouse = (x: number, z: number, w: number, h: number, d: number, rotY = 0) => {
      const b = new THREE.Group();
      b.position.set(x, 0, z);
      b.rotation.y = rotY;

      const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), facadeMat);
      body.position.y = h / 2;
      body.castShadow = true;
      body.receiveShadow = true;
      b.add(body);

      // Mansard sloped Victorian roof
      const roof = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.45, w * 0.72, 3.6, 4), roofMat);
      roof.rotation.y = Math.PI / 4;
      roof.scale.set(1, 1, d / w);
      roof.position.y = h + 1.8;
      b.add(roof);

      this.group.add(b);
    };

    // East Row
    addTownhouse(33, -18, 10, 16, 16, -Math.PI / 2);
    addTownhouse(33, 0, 10, 19, 16, -Math.PI / 2);
    addTownhouse(33, 18, 10, 15, 16, -Math.PI / 2);

    // West Row
    addTownhouse(-33, -18, 10, 17, 16, Math.PI / 2);
    addTownhouse(-33, 0, 10, 15, 16, Math.PI / 2);
    addTownhouse(-33, 18, 10, 18, 16, Math.PI / 2);

    // South Row (behind player spawn)
    addTownhouse(-18, 34, 16, 15, 10, Math.PI);
    addTownhouse(0, 34, 18, 17, 10, Math.PI);
    addTownhouse(18, 34, 16, 15, 10, Math.PI);
  }

  private buildArtNouveauColonnadesAndCover(): void {
    const stoneMat = new THREE.MeshStandardMaterial({
      map: this.textures.masonryDiffuse,
      bumpMap: this.textures.masonryBump,
      bumpScale: 0.05,
      color: 0x8692a6,
      roughness: 0.6,
      metalness: 0.18,
    });

    const ironMat = new THREE.MeshStandardMaterial({
      color: 0x1c2330,
      roughness: 0.3,
      metalness: 0.88,
    });

    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xcfa75d,
      roughness: 0.28,
      metalness: 0.9,
    });

    // 4 Quadrant Ornate Art Nouveau Cover Pillars (great for peeking with the Revolver!)
    const pillarCoords: [number, number][] = [
      [-13, -12],
      [13, -12],
      [-13, 12],
      [13, 12],
    ];

    for (const [px, pz] of pillarCoords) {
      const pGroup = new THREE.Group();
      pGroup.position.set(px, 0, pz);

      const base = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.2, 2.3), stoneMat);
      base.position.y = 0.6;
      base.castShadow = true;
      base.receiveShadow = true;
      pGroup.add(base);
      this.bulletBlockMeshes.push(base);

      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.85, 4.4, 8), stoneMat);
      shaft.position.y = 3.2;
      shaft.castShadow = true;
      shaft.receiveShadow = true;
      pGroup.add(shaft);
      this.bulletBlockMeshes.push(shaft);

      const cap = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.55, 2.1), goldMat);
      cap.position.y = 5.55;
      pGroup.add(cap);

      // Ornate wrought-iron arch crown
      const finial = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), goldMat);
      finial.position.y = 6.2;
      pGroup.add(finial);

      this.group.add(pGroup);
      this.boxColliders.push({
        minX: px - 1.2,
        maxX: px + 1.2,
        minY: 0,
        maxY: 5.8,
        minZ: pz - 1.2,
        maxZ: pz + 1.2,
        blocksBullets: true,
      });
    }

    // Low Tactical Stone Balustrades (waist-high cover for gunfights + quick-draw ambushes)
    const balustrades: { x: number; z: number; w: number; d: number }[] = [
      { x: 0, z: -16.5, w: 6.4, d: 1.05 },
      { x: 0, z: 16.5, w: 6.4, d: 1.05 },
      { x: -17.5, z: 0, w: 1.05, d: 6.4 },
      { x: 17.5, z: 0, w: 1.05, d: 6.4 },
    ];

    for (const b of balustrades) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(b.w, 1.25, b.d), stoneMat);
      wall.position.set(b.x, 0.625, b.z);
      wall.castShadow = true;
      wall.receiveShadow = true;
      this.group.add(wall);
      this.bulletBlockMeshes.push(wall);

      const trim = new THREE.Mesh(new THREE.BoxGeometry(b.w + 0.15, 0.14, b.d + 0.15), goldMat);
      trim.position.set(b.x, 1.28, b.z);
      this.group.add(trim);

      this.boxColliders.push({
        minX: b.x - b.w / 2 - 0.1,
        maxX: b.x + b.w / 2 + 0.1,
        minY: 0,
        maxY: 1.35,
        minZ: b.z - b.d / 2 - 0.1,
        maxZ: b.z + b.d / 2 + 0.1,
        blocksBullets: true,
      });
    }

    // Iconic Victorian Black-and-Gold Carriage parked on the East Promenade (high cover)
    const carriage = new THREE.Group();
    carriage.position.set(21, 0, -4);
    carriage.rotation.y = 0.22;

    const cabinMat = new THREE.MeshStandardMaterial({
      color: 0x161923,
      roughness: 0.26,
      metalness: 0.65,
    });
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.3, 2.2, 4.2), cabinMat);
    cabin.position.y = 1.95;
    cabin.castShadow = true;
    cabin.receiveShadow = true;
    carriage.add(cabin);
    this.bulletBlockMeshes.push(cabin);

    const carriageTrim = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.14, 4.28), goldMat);
    carriageTrim.position.y = 2.95;
    carriage.add(carriageTrim);

    // 4 spoked wheels
    for (const [wx, wz] of [
      [-1.2, -1.4],
      [1.2, -1.4],
      [-1.2, 1.4],
      [1.2, 1.4],
    ]) {
      const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.09, 8, 20), ironMat);
      wheel.rotation.y = Math.PI / 2;
      wheel.position.set(wx, 0.72, wz);
      carriage.add(wheel);
    }

    this.group.add(carriage);
    this.boxColliders.push({
      minX: 19.2,
      maxX: 22.8,
      minY: 0,
      maxY: 3.1,
      minZ: -6.4,
      maxZ: -1.6,
      blocksBullets: true,
    });

    // Ornate Art Nouveau Wrought-Iron Archway framing the North Cathedral Entrance
    const archGroup = new THREE.Group();
    archGroup.position.set(0, 0, -24.5);
    const archCurve = new THREE.Mesh(new THREE.TorusGeometry(6.2, 0.24, 12, 36, Math.PI), ironMat);
    archCurve.position.y = 4.2;
    archGroup.add(archCurve);
    const archGold = new THREE.Mesh(new THREE.TorusGeometry(5.85, 0.08, 8, 36, Math.PI), goldMat);
    archGold.position.y = 4.2;
    archGroup.add(archGold);

    for (const ax of [-6.2, 6.2]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.34, 4.4, 12), ironMat);
      post.position.set(ax, 2.2, 0);
      post.castShadow = true;
      archGroup.add(post);
      this.cylinderColliders.push({
        x: ax,
        z: -24.5,
        radius: 0.42,
        minY: 0,
        maxY: 4.5,
        blocksBullets: true,
      });
    }
    this.group.add(archGroup);
  }

  private buildGaslamps(): void {
    const ironMat = new THREE.MeshStandardMaterial({
      color: 0x171c26,
      roughness: 0.32,
      metalness: 0.88,
    });
    const lanternMat = new THREE.MeshStandardMaterial({
      color: 0xffe4ad,
      emissive: 0xffaa44,
      emissiveIntensity: 3.4,
      roughness: 0.15,
    });
    const lanternGlowTex = this.createRadialGlowTexture('rgba(255, 210, 128, 0.72)', 'rgba(255, 148, 56, 0.14)');
    const haloSpriteMat = new THREE.SpriteMaterial({
      map: lanternGlowTex,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const lampCoords: [number, number][] = [
      [-10.5, -21],
      [10.5, -21],
      [-22, -10.5],
      [22, -10.5],
      [-22, 10.5],
      [22, 10.5],
      [-10.5, 21],
      [10.5, 21],
    ];

    lampCoords.forEach(([lx, lz], idx) => {
      const lamp = new THREE.Group();
      lamp.position.set(lx, 0, lz);

      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.16, 4.6, 8), ironMat);
      post.position.y = 2.3;
      post.castShadow = true;
      lamp.add(post);

      const lantern = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), lanternMat);
      lantern.scale.set(0.85, 1.35, 0.85);
      lantern.position.y = 4.82;
      lamp.add(lantern);

      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.35, 6), ironMat);
      cap.position.y = 5.3;
      lamp.add(cap);

      // Soft cinematic mist halo around Victorian gaslamp lantern (no harsh triangle edges!)
      const glowSprite = new THREE.Sprite(haloSpriteMat);
      glowSprite.position.y = 4.78;
      glowSprite.scale.set(5.4, 5.4, 1);
      lamp.add(glowSprite);

      // Subtle warm puddle reflection glow on wet cobblestone right beneath the lamp
      const puddleGlow = new THREE.Mesh(
        new THREE.PlaneGeometry(5.8, 5.8),
        new THREE.MeshBasicMaterial({
          map: lanternGlowTex,
          transparent: true,
          opacity: 0.28,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      puddleGlow.rotation.x = -Math.PI / 2;
      puddleGlow.position.y = 0.03;
      lamp.add(puddleGlow);

      const pLight = new THREE.PointLight(0xffa94d, 8.2, 22, 1.6);
      pLight.position.set(0, 4.7, 0);
      lamp.add(pLight);

      this.gaslampLights.push({
        light: pLight,
        baseIntensity: 8.2,
        phase: idx * 1.37,
      });

      this.cylinderColliders.push({
        x: lx,
        z: lz,
        radius: 0.28,
        minY: 0,
        maxY: 4.8,
        blocksBullets: false,
      });

      this.group.add(lamp);
    });
  }

  private createRadialGlowTexture(innerColor: string, midColor: string): THREE.CanvasTexture {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const cx = size / 2;
    const grad = ctx.createRadialGradient(cx, cx, 2, cx, cx, cx);
    grad.addColorStop(0, innerColor);
    grad.addColorStop(0.4, midColor);
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  private buildInteractiveBarrelsAndClues(): void {
    // High-altitude distant midnight lightning directional flash
    this.lightningLight = new THREE.DirectionalLight(0xc8e4ff, 0);
    this.lightningLight.position.set(16, 65, -45);
    this.group.add(this.lightningLight);

    // 6 Shootable Liquid-Silverium Explosive Canisters (Art Nouveau brass-caged luminous vials)
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xd4af63,
      roughness: 0.25,
      metalness: 0.92,
    });
    const vialMat = new THREE.MeshStandardMaterial({
      color: 0xbbf4ff,
      emissive: 0x52ccff,
      emissiveIntensity: 2.35,
      roughness: 0.12,
      metalness: 0.55,
    });

    const barrelCoords: [number, number][] = [
      [-9.2, -9.2],
      [9.2, -9.2],
      [-14.5, 4.5],
      [14.5, 4.5],
      [-6.5, -18.8],
      [7.5, -18.8],
    ];

    barrelCoords.forEach(([bx, bz], idx) => {
      const id = idx + 1;
      const g = new THREE.Group();
      g.position.set(bx, 0, bz);

      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 0.22, 12), brassMat);
      base.position.y = 0.11;
      g.add(base);

      const coreVial = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 1.05, 14), vialMat);
      coreVial.position.y = 0.72;
      coreVial.castShadow = true;
      coreVial.userData.barrelId = id;
      g.add(coreVial);

      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.42, 0.18, 12), brassMat);
      cap.position.y = 1.3;
      g.add(cap);

      const ringMid = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.035, 6, 18), brassMat);
      ringMid.rotation.x = Math.PI / 2;
      ringMid.position.y = 0.72;
      g.add(ringMid);

      // Slightly generous invisible shoot proxy for crisp revolver snapshots
      const hitProxy = new THREE.Mesh(
        new THREE.CylinderGeometry(0.54, 0.54, 1.45, 10),
        new THREE.MeshBasicMaterial({ visible: false }),
      );
      hitProxy.position.y = 0.72;
      hitProxy.userData.barrelId = id;
      g.add(hitProxy);

      this.group.add(g);
      this.barrels.push({
        id,
        group: g,
        hitMesh: hitProxy,
        position: new THREE.Vector3(bx, 0.75, bz),
        active: true,
      });
    });

    // 3 Interactive Silver Palace Detective Evidence Clues!
    const clueSpecs: Omit<DeductionClue, 'discovered'>[] = [
      {
        id: 'glass_slipper',
        title: '부서진 유리구두 조각',
        lore: '액체 실버리움으로 결정화된 무도회 구두 파편. 공작부인의 수정검 공명 패턴이 새겨져 있다.',
        buffLabel: '치명타 배율 +20%',
        position: new THREE.Vector3(-10.5, 1.15, 7.2),
      },
      {
        id: 'midnight_gear',
        title: '멈춘 자정의 태엽',
        lore: '11시 59분에 강제로 고정된 시계탑 핵심 태엽. 신디케이트의 기동 가속 장치 원리가 담겨 있다.',
        buffLabel: '실버 스텝 최대 충전 +1',
        position: new THREE.Vector3(0, 1.15, -21.8),
      },
      {
        id: 'silver_ledger',
        title: '실버리움 밀수 장부',
        lore: '여왕 근위대 인장이 위조된 은빛 액체 유통 기록. 공작부인의 환영 분신을 꿰뚫는 약점 단서다.',
        buffLabel: '집중력 회복 +45% · 보스 반사 피해 +35%',
        position: new THREE.Vector3(16.8, 1.15, -4.2),
      },
    ];

    const prismMat = new THREE.MeshStandardMaterial({
      color: 0xffe8a3,
      emissive: 0xf0b84a,
      emissiveIntensity: 2.2,
      roughness: 0.12,
      metalness: 0.85,
    });

    for (const spec of clueSpecs) {
      const cg = new THREE.Group();
      cg.position.copy(spec.position);

      const prism = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), prismMat);
      cg.add(prism);

      const haloRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.54, 0.025, 8, 28),
        new THREE.MeshBasicMaterial({
          color: 0xffdc82,
          transparent: true,
          opacity: 0.78,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      haloRing.rotation.x = Math.PI / 2;
      cg.add(haloRing);

      // Tall subtle beacon pillar that brightens vividly during Detective Monocle Scan (V)!
      const beacon = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.34, 14, 12, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0xffd578,
          transparent: true,
          opacity: 0.14,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      beacon.position.y = 6.2;
      cg.add(beacon);

      this.group.add(cg);
      this.clueNodes.push({
        clue: { ...spec, discovered: false },
        group: cg,
        prism,
        beacon,
      });
    }
  }

  public getBarrelHitMeshes(): THREE.Object3D[] {
    return this.barrels.filter((b) => b.active).map((b) => b.hitMesh);
  }

  public detonateBarrel(id: number): SilveriumBarrel | null {
    const barrel = this.barrels.find((b) => b.id === id && b.active);
    if (!barrel) return null;
    barrel.active = false;
    barrel.group.visible = false;
    return barrel;
  }

  public respawnBarrels(): void {
    for (const b of this.barrels) {
      b.active = true;
      b.group.visible = true;
    }
  }

  public resetClues(): void {
    for (const node of this.clueNodes) {
      node.clue.discovered = false;
      node.group.visible = true;
    }
  }

  public setClueBeaconBoost(active: boolean): void {
    this.monocleBoost = active;
  }

  public findNearbyClue(playerPos: THREE.Vector3): ClueNode | null {
    for (const node of this.clueNodes) {
      if (node.clue.discovered) continue;
      const dist = Math.hypot(playerPos.x - node.clue.position.x, playerPos.z - node.clue.position.z);
      if (dist < 3.6) return node;
    }
    return null;
  }

  public collectClue(node: ClueNode): DeductionClue {
    node.clue.discovered = true;
    node.group.visible = false;
    return node.clue;
  }

  private buildAtmosphericRainAndEmbers(): void {
    // 1,350 diagonal falling rain streaks
    const rainCount = 1350;
    this.rainPositions = new Float32Array(rainCount * 6);
    for (let i = 0; i < rainCount; i++) {
      const rx = (Math.random() - 0.5) * 58;
      const ry = Math.random() * 24;
      const rz = (Math.random() - 0.5) * 58;
      const idx = i * 6;
      this.rainPositions[idx] = rx;
      this.rainPositions[idx + 1] = ry;
      this.rainPositions[idx + 2] = rz;
      this.rainPositions[idx + 3] = rx + 0.14;
      this.rainPositions[idx + 4] = ry - 0.92;
      this.rainPositions[idx + 5] = rz + 0.08;
    }

    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));
    const rainMat = new THREE.LineBasicMaterial({
      color: 0xaad0f5,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    });
    this.rainLines = new THREE.LineSegments(rainGeo, rainMat);
    this.group.add(this.rainLines);

    // 26 Animated Wet Cobblestone Raindrop Puddle Ripples
    const rippleGeo = new THREE.RingGeometry(0.12, 0.16, 20);
    for (let i = 0; i < 26; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xcbe8ff,
        transparent: true,
        opacity: 0.35,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(rippleGeo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set((Math.random() - 0.5) * 34, 0.025, (Math.random() - 0.5) * 34);
      this.group.add(mesh);
      this.rainRipples.push({ mesh, age: Math.random() * 0.8, maxAge: 0.65 + Math.random() * 0.45 });
    }

    // 140 Luminous Liquid-Silverium Embers gently ascending
    const emberCount = 140;
    const emberPos = new Float32Array(emberCount * 3);
    this.emberBaseY = new Float32Array(emberCount);
    for (let i = 0; i < emberCount; i++) {
      emberPos[i * 3] = (Math.random() - 0.5) * 44;
      const y = 0.4 + Math.random() * 11;
      emberPos[i * 3 + 1] = y;
      emberPos[i * 3 + 2] = (Math.random() - 0.5) * 44;
      this.emberBaseY[i] = y;
    }

    const emberGeo = new THREE.BufferGeometry();
    emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPos, 3));
    const emberMat = new THREE.PointsMaterial({
      color: 0x9be3ff,
      size: 0.14,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.embers = new THREE.Points(emberGeo, emberMat);
    this.group.add(this.embers);
  }

  private defineSpawnPoints(): void {
    this.spawnPoints.push(
      { x: -18, z: -20 },
      { x: 0, z: -22 },
      { x: 18, z: -20 },
      { x: -23, z: -4 },
      { x: 23, z: 6 },
      { x: -20, z: 16 },
      { x: 18, z: 18 },
      { x: -8, z: -21 },
      { x: 9, z: -21 },
    );
  }

  public setEclipseMode(enabled: boolean): void {
    this.eclipseMode = enabled;
    if (enabled) {
      this.moonLight.color.setHex(0x88d4ff);
      this.moonLight.intensity = 2.35;
      this.hemiLight.groundColor.setHex(0x4c1722);
      if (this.scene.fog instanceof THREE.FogExp2) {
        this.scene.fog.color.setHex(0x161221);
        this.scene.fog.density = 0.021;
      }
      this.fountainLight.color.setHex(0xff5e7e);
      this.fountainLight.intensity = 9.0;
    } else {
      this.moonLight.color.setHex(0xb2d4ff);
      this.moonLight.intensity = 1.75;
      this.hemiLight.groundColor.setHex(0x2d2322);
      if (this.scene.fog instanceof THREE.FogExp2) {
        this.scene.fog.color.setHex(0x121928);
        this.scene.fog.density = 0.0175;
      }
      this.fountainLight.color.setHex(0x7dd4ff);
      this.fountainLight.intensity = 6.5;
    }
  }

  /**
   * Returns `true` on frames where a distant midnight lightning strike flashes (for rolling thunder audio).
   */
  public update(dt: number, elapsed: number, playerPos: THREE.Vector3): boolean {
    let lightningTriggered = false;

    // Distant Victorian Midnight Lightning
    this.lightningCooldown -= dt;
    if (this.lightningCooldown <= 0) {
      this.lightningCooldown = 14 + Math.random() * 11;
      this.lightningFlashTimer = 0.34;
      lightningTriggered = true;
    }
    if (this.lightningFlashTimer > 0) {
      this.lightningFlashTimer = Math.max(0, this.lightningFlashTimer - dt);
      const pulse = Math.sin((this.lightningFlashTimer / 0.34) * Math.PI * 3);
      this.lightningLight.intensity = Math.max(0, pulse) * 3.8;
    } else {
      this.lightningLight.intensity = 0;
    }

    // Gaslamp organic flame flicker
    for (const g of this.gaslampLights) {
      const flicker = Math.sin(elapsed * 7.2 + g.phase) * 0.45 + Math.sin(elapsed * 17.3 + g.phase * 2) * 0.2;
      g.light.intensity = g.baseIntensity + flicker;
    }

    // Animate Silver Palace Evidence Clues
    for (const node of this.clueNodes) {
      if (node.clue.discovered) continue;
      node.prism.rotation.y += dt * 1.9;
      node.prism.position.y = Math.sin(elapsed * 2.8) * 0.16;
      const bMat = node.beacon.material as THREE.MeshBasicMaterial;
      bMat.opacity = this.monocleBoost ? 0.56 : 0.12 + Math.sin(elapsed * 3.0) * 0.04;
    }

    // Rotate central Silverium orb & shimmer liquid fountain
    const orb = this.group.getObjectByName('silveriumOrb');
    if (orb) {
      orb.rotation.y += dt * 0.9;
      orb.position.y = 4.35 + Math.sin(elapsed * 2.1) * 0.16;
    }
    const fMat = this.silverFountainSurface.material as THREE.MeshStandardMaterial;
    fMat.emissiveIntensity = 1.35 + Math.sin(elapsed * 3.0) * 0.25;

    // Live Victorian Clocktower hands
    this.clockTime += dt * (this.eclipseMode ? 0.045 : 0.002);
    this.clockMinuteHand.rotation.z = -((this.clockTime % 1) * Math.PI * 2);
    this.clockHourHand.rotation.z = -(((this.clockTime % 12) / 12) * Math.PI * 2);

    // Update wet cobblestone puddle splash ripples around player
    for (const r of this.rainRipples) {
      r.age += dt;
      if (r.age >= r.maxAge) {
        r.age = 0;
        r.mesh.position.set(
          THREE.MathUtils.clamp(playerPos.x + (Math.random() - 0.5) * 26, -25, 25),
          0.025,
          THREE.MathUtils.clamp(playerPos.z + (Math.random() - 0.5) * 26, -25, 25),
        );
      }
      const p = r.age / r.maxAge;
      r.mesh.scale.setScalar(0.5 + p * 3.2);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - p) * 0.34;
    }

    // Update falling midnight rain streaks centered loosely around player
    const rainAttr = this.rainLines.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = rainAttr.array as Float32Array;
    const fallSpeed = 24 * dt;
    const driftX = 3.2 * dt;
    const count = arr.length / 6;

    for (let i = 0; i < count; i++) {
      const idx = i * 6;
      arr[idx] += driftX;
      arr[idx + 1] -= fallSpeed;
      arr[idx + 3] = arr[idx] + 0.14;
      arr[idx + 4] = arr[idx + 1] - 0.92;
      arr[idx + 5] = arr[idx + 2] + 0.08;

      if (arr[idx + 1] < 0) {
        const nx = playerPos.x + (Math.random() - 0.5) * 48;
        const ny = 18 + Math.random() * 8;
        const nz = playerPos.z + (Math.random() - 0.5) * 48;
        arr[idx] = nx;
        arr[idx + 1] = ny;
        arr[idx + 2] = nz;
        arr[idx + 3] = nx + 0.14;
        arr[idx + 4] = ny - 0.92;
        arr[idx + 5] = nz + 0.08;
      }
    }
    rainAttr.needsUpdate = true;

    // Gently lift Liquid Silverium embers
    const emberAttr = this.embers.geometry.getAttribute('position') as THREE.BufferAttribute;
    const eArr = emberAttr.array as Float32Array;
    for (let i = 0; i < this.emberBaseY.length; i++) {
      eArr[i * 3 + 1] += dt * (0.55 + (i % 5) * 0.14);
      eArr[i * 3] += Math.sin(elapsed * 0.9 + i) * dt * 0.18;
      if (eArr[i * 3 + 1] > 12.5) {
        eArr[i * 3 + 1] = 0.25;
      }
    }
    emberAttr.needsUpdate = true;

    return lightningTriggered;
  }

  /**
   * Resolves horizontal circle collision against arena boundary and every cover obstacle.
   */
  public resolveCircleCollision(pos: THREE.Vector3, radius: number): void {
    const limit = this.arenaHalfSize - radius;
    pos.x = Math.max(-limit, Math.min(limit, pos.x));
    pos.z = Math.max(-limit, Math.min(limit, pos.z));

    for (const c of this.cylinderColliders) {
      if (pos.y > c.maxY + 0.5) continue;
      const dx = pos.x - c.x;
      const dz = pos.z - c.z;
      const distSq = dx * dx + dz * dz;
      const minDist = c.radius + radius;
      if (distSq < minDist * minDist && distSq > 1e-6) {
        const dist = Math.sqrt(distSq);
        const push = minDist - dist;
        pos.x += (dx / dist) * push;
        pos.z += (dz / dist) * push;
      }
    }

    for (const b of this.boxColliders) {
      if (pos.y > b.maxY + 0.5) continue;
      const closestX = Math.max(b.minX, Math.min(pos.x, b.maxX));
      const closestZ = Math.max(b.minZ, Math.min(pos.z, b.maxZ));
      const dx = pos.x - closestX;
      const dz = pos.z - closestZ;
      const distSq = dx * dx + dz * dz;
      if (distSq < radius * radius) {
        if (distSq > 1e-6) {
          const dist = Math.sqrt(distSq);
          const push = radius - dist;
          pos.x += (dx / dist) * push;
          pos.z += (dz / dist) * push;
        } else {
          // Inside AABB fallback: push out nearest side
          const dLeft = Math.abs(pos.x - b.minX);
          const dRight = Math.abs(b.maxX - pos.x);
          const dTop = Math.abs(pos.z - b.minZ);
          const dBottom = Math.abs(b.maxZ - pos.z);
          const m = Math.min(dLeft, dRight, dTop, dBottom);
          if (m === dLeft) pos.x = b.minX - radius;
          else if (m === dRight) pos.x = b.maxX + radius;
          else if (m === dTop) pos.z = b.minZ - radius;
          else pos.z = b.maxZ + radius;
        }
      }
    }
  }
}
