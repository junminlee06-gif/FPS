import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { AudioEngine } from '../engine/AudioEngine';
import { CinematicPostShader } from '../engine/CinematicShaders';
import { createVictorianNightEnvironment } from '../engine/EnvironmentIBL';
import { createPbrAssetBundle, PbrAssetBundle } from '../engine/PbrTextureLoader';
import { BallisticShotEvent, EnemyEntity, EnemyManager } from '../entities/EnemyManager';
import {
  CombatTelemetry,
  CompassMarker,
  DamageIndicatorArc,
  GamePhase,
  GameSettings,
  HudSnapshot,
  KillFeedItem,
  RadarBlip,
} from '../types';
import { VfxManager } from '../vfx/VfxManager';
import { RevolverFireResult, WeaponRig } from '../weapons/WeaponRig';
import { VictorianDistrict } from '../world/VictorianDistrict';

export interface GameEngineHandlers {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onPhaseChange: (phase: GamePhase) => void;
}

export class GameEngine {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly composer: EffectComposer;
  private readonly gtaoPass: GTAOPass | null = null;
  private readonly bloomPass: UnrealBloomPass;
  private readonly cinematicPass: ShaderPass;

  private readonly pbr: PbrAssetBundle;
  private readonly audio: AudioEngine;
  private readonly district: VictorianDistrict;
  private readonly vfx: VfxManager;
  private readonly weaponRig: WeaponRig;
  private readonly enemyManager: EnemyManager;

  public phase: GamePhase = 'title';
  public settings: GameSettings = {
    sensitivity: 1.0,
    volume: 0.72,
    fov: 76,
    bloomEnabled: true,
    aoEnabled: false,
    graphicsQuality: 'high',
  };

  private keys = new Set<string>();
  private pointerLocked = false;
  private rafId = 0;
  private lastTimestamp = 0;
  private elapsed = 0;
  private fps = 60;
  private fpsAccum = 0;
  private fpsFrames = 0;

  // Player 3D Physics & CoD Tactical Locomotion
  private playerFootPos = new THREE.Vector3(0, 0, 60.0);
  private playerVel = new THREE.Vector3();
  private isGrounded = true;
  private eyeHeight = 1.68;
  private yaw = 0;
  private pitch = 0;
  private recoilPitchOffset = 0;
  private recoilYawOffset = 0;
  private screenShake = 0;
  private camBobPhase = 0;
  private camRoll = 0;

  private isSprinting = false;
  private isCrouching = false;
  private crouchToggled = false;
  private slideTimer = 0;
  private readonly slideDuration = 0.54;
  private slideCooldown = 0;
  private slideDir = new THREE.Vector3(0, 0, -1);
  private slideSprayAccum = 0;
  private leanDir: -1 | 0 | 1 = 0;
  private leanCurrent = 0;
  private steadyBreathActive = false;
  private prevFootstepSin = 0;
  private barrelSmokeAccum = 0;
  private crosshairSpread = 0.14;
  private stamina = 100;

  // Grounded CoD Health & Cover Regeneration
  private hp = 100;
  private readonly maxHp = 100;
  private timeSinceLastHit = 10;
  private damageFlash = 0;
  private parryFlash = 0;
  private hitmarkerKind: 'none' | 'normal' | 'crit' | 'kill' | 'armor' = 'none';
  private hitmarkerTimer = 0;
  private damageIndicators: DamageIndicatorArc[] = [];
  private nextDamageArcId = 1;

  // Progressive 4-Sector Mission State
  private currentSector = 0;
  private spawnedSectors = new Set<number>();
  private bannerTitle = '';
  private bannerSubtitle = '';
  private bannerTimer = 0;
  private killFeed: KillFeedItem[] = [];
  private nextKillFeedId = 1;
  private aimTargetName = '';
  private aimProbeAccum = 0;
  private telemetry: CombatTelemetry = this.createEmptyTelemetry();

  private readonly raycaster = new THREE.Raycaster();
  private readonly centerNDC = new THREE.Vector2(0, 0);

  constructor(private readonly canvas: HTMLCanvasElement, private readonly handlers: GameEngineHandlers) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x3a4d66);
    // Instant frame-0 fallback PMREM IBL; seamlessly upgraded by real equirectangular sky once loaded!
    this.scene.environment = createVictorianNightEnvironment(this.renderer);

    this.camera = new THREE.PerspectiveCamera(this.settings.fov, window.innerWidth / window.innerHeight, 0.06, 260);
    // Dedicated subtle close-range weapon rim & warm gaslamp bounce lights so gunsmith filigree shines cleanly!
    const weaponKeyLight = new THREE.PointLight(0xd0e2ff, 1.9, 1.45, 1.4);
    weaponKeyLight.position.set(0.24, 0.22, -0.14);
    const weaponWarmFill = new THREE.PointLight(0xffb46c, 0.85, 1.2, 1.6);
    weaponWarmFill.position.set(-0.2, -0.14, -0.26);
    this.camera.add(weaponKeyLight, weaponWarmFill);
    this.scene.add(this.camera);

    this.pbr = createPbrAssetBundle(this.renderer, this.scene);
    this.audio = new AudioEngine();
    this.district = new VictorianDistrict(this.scene, this.pbr);
    this.vfx = new VfxManager(this.scene);
    this.weaponRig = new WeaponRig(this.camera, this.pbr);
    this.enemyManager = new EnemyManager(this.scene, this.pbr, this.district);

    // AAA Post-Processing Pipeline: RenderPass -> GTAO Contact Shadows -> Calibrated Selective Bloom -> 35mm Filmic Grading -> OutputPass
    this.composer = new EffectComposer(this.renderer);
    this.composer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.composer.setSize(window.innerWidth, window.innerHeight);

    const renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(renderPass);

    try {
      const gtao = new GTAOPass(this.scene, this.camera, window.innerWidth, window.innerHeight);
      gtao.output = GTAOPass.OUTPUT.Default;
      gtao.updateGtaoMaterial({
        radius: 0.45,
        distanceExponent: 1.7,
        thickness: 1.15,
        scale: 1.0,
        samples: 10,
        distanceFallOff: 1.0,
      });
      gtao.updatePdMaterial({
        lumaPhi: 10,
        depthPhi: 2,
        normalPhi: 3,
        radius: 4,
        radiusExponent: 2,
        rings: 2,
        samples: 8,
      });
      gtao.enabled = this.settings.aoEnabled;
      this.gtaoPass = gtao;
      this.composer.addPass(gtao);
    } catch {
      this.gtaoPass = null;
    }

    // Strictly calibrated bloom: ONLY true light sources & muzzle blasts glow — NEVER washes out metal or stone!
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.floor(window.innerWidth / 2), Math.floor(window.innerHeight / 2)),
      0.22,
      0.32,
      0.96,
    );
    this.composer.addPass(this.bloomPass);

    this.cinematicPass = new ShaderPass(CinematicPostShader);
    this.composer.addPass(this.cinematicPass);
    this.composer.addPass(new OutputPass());

    if ((import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV) {
      (window as unknown as Record<string, unknown>).__playtest = {
        getState: () => ({
          phase: this.phase,
          pos: { x: +this.playerFootPos.x.toFixed(2), y: +this.playerFootPos.y.toFixed(2), z: +this.playerFootPos.z.toFixed(2) },
          yaw: +this.yaw.toFixed(2),
          pitch: +this.pitch.toFixed(2),
          sector: this.currentSector,
          hp: Math.round(this.hp),
          kills: this.telemetry.kills,
          fps: this.fps,
          enemies: this.enemyManager.enemies
            .filter((e) => e.alive)
            .map((e) => ({ name: e.name, sector: e.sector, x: +e.position.x.toFixed(1), y: +e.position.y.toFixed(1), z: +e.position.z.toFixed(1) })),
        }),
        moveTo: (x: number, y: number, z: number, yaw = 0, pitch = -0.04) => {
          this.playerFootPos.set(x, y, z);
          this.playerVel.set(0, 0, 0);
          this.yaw = yaw;
          this.pitch = pitch;
          this.checkMissionProgression();
        },
        aimAt: (tx: number, ty: number, tz: number) => {
          const eye = this.camera.position;
          const dx = tx - eye.x;
          const dy = ty - eye.y;
          const dz = tz - eye.z;
          this.yaw = Math.atan2(-dx, -dz);
          this.pitch = Math.atan2(dy, Math.hypot(dx, dz));
        },
        fire: () => this.handlePrimaryAction(),
      };
    }

    this.bindEvents();
    this.lastTimestamp = performance.now();
    this.loop(this.lastTimestamp);
  }

  private createEmptyTelemetry(): CombatTelemetry {
    return {
      kills: 0,
      headshots: 0,
      meleeKills: 0,
      parries: 0,
      perfectReloads: 0,
      shotsFired: 0,
      shotsHit: 0,
      elapsedSeconds: 0,
    };
  }

  public updateSettings(next: Partial<GameSettings>): void {
    this.settings = { ...this.settings, ...next };
    this.audio.setVolume(this.settings.volume);
    if (next.graphicsQuality) {
      if (next.graphicsQuality === 'ultra') {
        this.settings.bloomEnabled = true;
        this.settings.aoEnabled = true;
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        this.composer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      } else if (next.graphicsQuality === 'high') {
        this.settings.bloomEnabled = true;
        this.settings.aoEnabled = false;
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
        this.composer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
      } else {
        this.settings.bloomEnabled = false;
        this.settings.aoEnabled = false;
        this.renderer.setPixelRatio(1);
        this.composer.setPixelRatio(1);
      }
      this.onResize();
    }
    this.bloomPass.enabled = this.settings.bloomEnabled;
    if (this.gtaoPass) this.gtaoPass.enabled = this.settings.aoEnabled;
  }

  public startMission(): void {
    this.audio.unlock();
    this.audio.setVolume(this.settings.volume);
    this.audio.setBulletTime(false);
    this.audio.setBossMusic(false);

    this.enemyManager.clearAll();
    this.district.resetCanisters();
    this.spawnedSectors.clear();
    this.currentSector = 0;

    // Spawn on elevated Entry Terrace (y=0.72) overlooking the entire sunlit Market Boulevard!
    this.playerFootPos.set(0, 0.72, 57.5);
    this.playerVel.set(0, 0, 0);
    this.eyeHeight = 1.68;
    this.yaw = 0;
    this.pitch = -0.04;
    this.recoilPitchOffset = 0;
    this.recoilYawOffset = 0;
    this.isSprinting = false;
    this.isCrouching = false;
    this.crouchToggled = false;
    this.slideTimer = 0;
    this.slideCooldown = 0;
    this.leanDir = 0;
    this.leanCurrent = 0;
    this.steadyBreathActive = false;
    this.stamina = 100;
    this.hp = this.maxHp;
    this.timeSinceLastHit = 10;
    this.damageFlash = 0;
    this.parryFlash = 0;
    this.damageIndicators = [];
    this.killFeed = [];
    this.telemetry = this.createEmptyTelemetry();

    this.weaponRig.setStance('revolver');
    this.weaponRig.resetAllAmmo();
    this.weaponRig.root.visible = true;

    this.activateSector(0);
    this.setPhase('playing');
    this.requestPointerLock();
  }

  public resumeGame(): void {
    if (this.phase !== 'paused') return;
    this.audio.unlock();
    this.setPhase('playing');
    this.requestPointerLock();
  }

  public pauseGame(): void {
    if (this.phase !== 'playing') return;
    this.keys.clear();
    this.weaponRig.aiming = false;
    this.isSprinting = false;
    this.leanDir = 0;
    this.slideTimer = 0;
    if (document.pointerLockElement) {
      try {
        document.exitPointerLock();
      } catch {
        // Ignore in sandbox
      }
    }
    this.setPhase('paused');
  }

  public returnToTitle(): void {
    this.keys.clear();
    this.weaponRig.aiming = false;
    this.enemyManager.clearAll();
    this.audio.setBossMusic(false);
    if (document.pointerLockElement) {
      try {
        document.exitPointerLock();
      } catch {
        // Ignore
      }
    }
    this.setPhase('title');
  }

  private setPhase(next: GamePhase): void {
    this.phase = next;
    this.handlers.onPhaseChange(next);
  }

  private requestPointerLock(): void {
    if (document.pointerLockElement !== this.canvas && this.canvas.requestPointerLock) {
      try {
        const res = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
        if (res && typeof res.catch === 'function') res.catch(() => {});
      } catch {
        // Ignore pointer lock denial
      }
    }
  }

  private activateSector(sector: number): void {
    if (this.spawnedSectors.has(sector)) return;
    this.spawnedSectors.add(sector);
    this.currentSector = Math.max(this.currentSector, sector);
    this.enemyManager.spawnSector(sector);

    const obj = this.district.objectives[sector];
    if (obj) {
      this.showBanner(`${obj.code} · ${obj.title}`, obj.subtitle, 3.2);
    }
    if (sector === 3) {
      this.audio.playClocktowerBell();
      this.audio.setBossMusic(true);
    }
  }

  private showBanner(title: string, subtitle: string, duration = 2.8): void {
    this.bannerTitle = title;
    this.bannerSubtitle = subtitle;
    this.bannerTimer = duration;
  }

  private pushKillFeed(weapon: string, target: string, headshot: boolean, accent: KillFeedItem['accent']): void {
    this.killFeed.unshift({ id: this.nextKillFeedId++, weapon, target, headshot, accent });
    if (this.killFeed.length > 4) this.killFeed.pop();
  }

  // === COMBAT ACTIONS ===

  private handlePrimaryAction(): void {
    if (this.phase !== 'playing') return;
    if (this.weaponRig.stance === 'sabre') {
      this.performSabreMelee();
      return;
    }

    const res = this.weaponRig.tryFireRevolver(false);
    if (res.fired) {
      this.resolvePlayerShot(res);
    } else if (this.weaponRig.ammo <= 0 && !this.weaponRig.reloading) {
      this.audio.playDryClick();
      if (this.weaponRig.reserveAmmo > 0) {
        const r = this.weaponRig.triggerReload();
        if (r === 'started') this.audio.playReloadFoley('open');
      }
    }
  }

  private resolvePlayerShot(res: RevolverFireResult): void {
    this.telemetry.shotsFired++;
    this.audio.playRevolverShot(res.overcharged, this.weaponRig.fanning);
    this.enemyManager.alertNearby(this.camera.position, 38);

    const adsMult = 1 - this.weaponRig.adsAmount * 0.52;
    this.recoilPitchOffset += (res.overcharged ? 0.044 : 0.032) * adsMult;
    this.recoilYawOffset += (Math.random() - 0.5) * 0.014 * adsMult;
    this.screenShake = Math.min(0.45, this.screenShake + (res.overcharged ? 0.16 : 0.1));
    this.crosshairSpread = Math.min(1, this.crosshairSpread + (this.weaponRig.fanning ? 0.34 : 0.24));

    const flashColor = res.overcharged ? 0x9deeff : 0xffcb78;
    this.vfx.triggerFlash(res.muzzleWorldPos, flashColor, res.overcharged ? 10 : 8, 0.06);
    this.vfx.spawnMuzzleBurst(res.muzzleWorldPos, flashColor);

    const spreadRad =
      this.weaponRig.adsAmount > 0.72
        ? 0.0014
        : this.weaponRig.fanning
          ? 0.042
          : this.weaponRig.stance === 'dual'
            ? 0.022
            : this.isCrouching
              ? 0.008
              : 0.014;

    this.raycaster.setFromCamera(this.centerNDC, this.camera);
    if (spreadRad > 0.001) {
      this.raycaster.ray.direction.x += (Math.random() - 0.5) * spreadRad;
      this.raycaster.ray.direction.y += (Math.random() - 0.5) * spreadRad;
      this.raycaster.ray.direction.z += (Math.random() - 0.5) * spreadRad;
      this.raycaster.ray.direction.normalize();
    }

    const enemyHits = this.raycaster.intersectObjects(this.enemyManager.getAllHitMeshes(), false);
    const canisterHits = this.raycaster.intersectObjects(this.district.getActiveCanisterHitMeshes(), false);
    const worldHits = this.raycaster.intersectObjects(this.district.bulletBlockMeshes, false);

    const enemyDist = enemyHits.length > 0 ? enemyHits[0].distance : Infinity;
    const canisterDist = canisterHits.length > 0 ? canisterHits[0].distance : Infinity;
    const worldDist = worldHits.length > 0 ? worldHits[0].distance : Infinity;

    const endPoint = new THREE.Vector3();

    if (canisterHits.length > 0 && canisterDist < enemyDist && canisterDist < worldDist) {
      endPoint.copy(canisterHits[0].point);
      const cid = canisterHits[0].object.userData.canisterId as number | undefined;
      if (cid !== undefined) {
        this.telemetry.shotsHit++;
        this.detonateCanister(cid);
      }
    } else if (enemyHits.length > 0 && enemyDist < worldDist) {
      const hit = enemyHits[0];
      endPoint.copy(hit.point);
      const id = hit.object.userData.enemyId as number | undefined;
      const hitbox = (hit.object.userData.hitbox as 'head' | 'body' | undefined) ?? 'body';
      const enemy = id !== undefined ? this.enemyManager.findById(id) : undefined;

      if (enemy && enemy.alive) {
        this.telemetry.shotsHit++;
        const isHead = hitbox === 'head';
        const isArmor = enemy.archetype === 'enforcer' && !isHead && !res.overcharged;
        const baseDmg = isHead ? 105 : isArmor ? 28 : 44;
        const dmg = baseDmg * res.damageMultiplier;

        const out = this.enemyManager.applyDamage(enemy, dmg, hitbox);

        // Directional ballistic knockback impulse
        const push = this.raycaster.ray.direction.clone().setY(0);
        if (push.lengthSq() > 0.001) {
          push.normalize();
          enemy.knockbackVel.addScaledVector(push, isHead ? 5.8 : 3.4);
        }

        const kind: 'normal' | 'crit' | 'kill' | 'armor' = out.killed
          ? 'kill'
          : isHead
            ? 'crit'
            : isArmor
              ? 'armor'
              : 'normal';

        this.audio.playHitConfirm(kind);
        this.hitmarkerKind = kind;
        this.hitmarkerTimer = out.killed ? 0.24 : isHead ? 0.18 : 0.14;
        this.vfx.spawnEnemyHitBurst(hit.point, kind);

        if (isHead) this.telemetry.headshots++;
        if (out.killed) this.onEnemyKilled(enemy, isHead, this.weaponRig.stance === 'dual' ? 'TWIN .455' : 'ARGENTUM .455');
      }
    } else if (worldHits.length > 0) {
      const wh = worldHits[0];
      endPoint.copy(wh.point);
      const normal = new THREE.Vector3(0, 1, 0);
      if (wh.face) {
        const nm = new THREE.Matrix3().getNormalMatrix(wh.object.matrixWorld);
        normal.copy(wh.face.normal).applyMatrix3(nm).normalize();
      } else {
        normal.copy(this.raycaster.ray.direction).negate();
      }
      const isWetFloor = normal.y > 0.72 && endPoint.y < 0.35 && !this.district.isIndoorCathedral(endPoint);
      this.vfx.spawnImpactDecal(endPoint, normal, isWetFloor, res.overcharged);
    } else {
      endPoint.copy(this.raycaster.ray.origin).addScaledVector(this.raycaster.ray.direction, 95);
    }

    this.vfx.spawnBulletTracer(res.muzzleWorldPos, endPoint, res.overcharged ? 0x9ceeff : 0xffd68e, 0.018);
  }

  private detonateCanister(canisterId: number): void {
    const c = this.district.canisters.find((x) => x.id === canisterId && x.active);
    if (!c) return;
    c.active = false;
    c.group.visible = false;

    this.audio.playSilveriumExplosion();
    this.screenShake = Math.min(0.65, this.screenShake + 0.34);
    this.vfx.triggerFlash(c.position, 0xffaa44, 24, 0.16);
    this.vfx.spawnShockwaveRing(c.position, 0xffb454, 7.2, 0.42, true);
    this.vfx.spawnSparks(c.position, 34, 0xffc864, 12, false);
    this.vfx.spawnSmokePuff(c.position, 8, 0.65, 0x3b3530);

    const blastRadius = 7.5;
    let hitAny = false;
    for (const e of this.enemyManager.enemies) {
      if (!e.alive) continue;
      const d = e.position.distanceTo(c.position);
      if (d <= blastRadius) {
        hitAny = true;
        const falloff = 1 - (d / blastRadius) * 0.45;
        const out = this.enemyManager.applyDamage(e, 145 * falloff, 'body');
        const away = e.position.clone().sub(c.position).setY(0);
        if (away.lengthSq() > 0.01) e.knockbackVel.addScaledVector(away.normalize(), 11.5 * falloff);
        if (out.killed) this.onEnemyKilled(e, false, 'FUEL BLAST');
      }
    }
    if (hitAny) {
      this.hitmarkerKind = 'kill';
      this.hitmarkerTimer = 0.28;
      this.audio.playHitConfirm('kill');
    }
  }

  private performSabreMelee(): void {
    const step = this.weaponRig.triggerSabreSlash();
    if (step === 0) return;

    this.audio.playSabreSlash(step === 2);
    const lookDir = new THREE.Vector3();
    this.camera.getWorldDirection(lookDir);
    const arcOrigin = this.camera.position.clone().addScaledVector(lookDir, 1.05).add(new THREE.Vector3(0, -0.1, 0));
    this.vfx.spawnSlashArc(arcOrigin, this.camera.quaternion, step === 2 ? 0.55 : -0.55, 0xd8e6f5, 1.45);

    let hitAny = false;
    for (const e of this.enemyManager.enemies) {
      if (!e.alive) continue;
      const chest = e.position.clone().add(new THREE.Vector3(0, 1.25, 0));
      const toE = chest.sub(this.camera.position);
      const dist = toE.length();
      if (dist > 3.2) continue;
      const dot = toE.normalize().dot(lookDir);
      if (dot < 0.45) continue;

      hitAny = true;
      const out = this.enemyManager.applyDamage(e, 85, 'body');
      e.knockbackVel.addScaledVector(lookDir.clone().setY(0).normalize(), 6.5);
      this.vfx.spawnEnemyHitBurst(e.position.clone().add(new THREE.Vector3(0, 1.35, 0)), out.killed ? 'kill' : 'crit');
      this.audio.playHitConfirm(out.killed ? 'kill' : 'crit');
      this.hitmarkerKind = out.killed ? 'kill' : 'crit';
      this.hitmarkerTimer = 0.22;
      if (out.killed) {
        this.telemetry.meleeKills++;
        this.onEnemyKilled(e, false, 'NOCTURNE SABRE');
      }
    }
    if (hitAny) this.screenShake = Math.min(0.4, this.screenShake + 0.12);
  }

  private onEnemyKilled(enemy: EnemyEntity, headshot: boolean, weaponLabel: string): void {
    this.telemetry.kills++;
    // Tactical ammo scavenge (+3 rounds per kill so mission keeps moving crisply!)
    this.weaponRig.reserveAmmo = Math.min(72, this.weaponRig.reserveAmmo + 4);
    this.pushKillFeed(weaponLabel, enemy.name, headshot, headshot ? 'gold' : 'silver');
    this.checkMissionProgression();
  }

  private handleEnemyBallisticShot(ev: BallisticShotEvent): void {
    this.audio.playEnemyShot();
    const playerCenter = this.camera.position.clone().add(new THREE.Vector3(0, -0.18, 0));
    const dir = playerCenter.clone().sub(ev.origin);
    const dist = dir.length();
    if (dist < 0.4) return;
    dir.divideScalar(dist);

    // Realistic FPS dispersion — sprinting, sliding, or crouching behind cover lowers hit probability!
    const evasionPenalty =
      (this.slideTimer > 0 ? 0.085 : this.isSprinting ? 0.055 : 0.018) +
      (this.isCrouching ? 0.02 : 0) +
      (ev.isSniper ? 0.012 : 0.042);

    dir.x += (Math.random() - 0.5) * evasionPenalty;
    dir.y += (Math.random() - 0.5) * evasionPenalty;
    dir.z += (Math.random() - 0.5) * evasionPenalty;
    dir.normalize();

    // Check if cover geometry blocks the bullet!
    this.raycaster.set(ev.origin, dir);
    this.raycaster.near = 0.2;
    this.raycaster.far = dist + 2.0;
    const worldHits = this.raycaster.intersectObjects(this.district.bulletBlockMeshes, false);

    if (worldHits.length > 0 && worldHits[0].distance < dist - 0.35) {
      const wh = worldHits[0];
      const n = wh.face
        ? wh.face.normal.clone().applyMatrix3(new THREE.Matrix3().getNormalMatrix(wh.object.matrixWorld)).normalize()
        : dir.clone().negate();
      this.vfx.spawnBulletTracer(ev.origin, wh.point, ev.isSniper ? 0xff7058 : 0xffc878, 0.016);
      this.vfx.spawnImpactDecal(wh.point, n, false, false);
      return;
    }

    // Distance from ray to player's body center
    const closestPt = ev.origin.clone().addScaledVector(dir, dist);
    const missDist = closestPt.distanceTo(playerCenter);

    if (missDist < 0.62) {
      // Check Sabre Parry Deflection!
      if (this.weaponRig.parryActiveTimer > 0) {
        this.telemetry.parries++;
        this.weaponRig.triggerParrySuccessFeedback();
        this.audio.playParryClang();
        this.parryFlash = 0.7;
        this.vfx.spawnSparks(this.camera.position.clone().addScaledVector(dir, -0.7), 16, 0xffe49c, 8);
        return;
      }
      this.vfx.spawnBulletTracer(ev.origin, playerCenter, ev.isSniper ? 0xff624a : 0xffc878, 0.018);
      this.damagePlayer(ev.damage, ev.origin);
    } else {
      // Dramatic near-miss bullet tracer zipping right past the player's ear!
      const farPt = ev.origin.clone().addScaledVector(dir, dist + 8);
      this.vfx.spawnBulletTracer(ev.origin, farPt, ev.isSniper ? 0xff7a5c : 0xffcc80, 0.015);
      if (missDist < 2.2) {
        this.screenShake = Math.min(0.25, this.screenShake + 0.05);
      }
    }
  }

  private damagePlayer(amount: number, sourcePos: THREE.Vector3): void {
    if (this.phase !== 'playing') return;
    this.hp = Math.max(0, this.hp - amount);
    this.timeSinceLastHit = 0;
    this.damageFlash = Math.min(1, this.damageFlash + 0.62);
    this.screenShake = Math.min(0.55, this.screenShake + 0.22);
    this.audio.playPlayerHurt();

    const dx = sourcePos.x - this.playerFootPos.x;
    const dz = sourcePos.z - this.playerFootPos.z;
    const fwdX = -Math.sin(this.yaw);
    const fwdZ = -Math.cos(this.yaw);
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);
    const angleDeg = (Math.atan2(dx * rightX + dz * rightZ, dx * fwdX + dz * fwdZ) * 180) / Math.PI;
    this.damageIndicators.push({ id: this.nextDamageArcId++, angleDeg, alpha: 1.0 });
    if (this.damageIndicators.length > 5) this.damageIndicators.shift();

    if (this.hp <= 0) {
      this.audio.setBossMusic(false);
      if (document.pointerLockElement === this.canvas) document.exitPointerLock();
      this.setPhase('defeat');
    }
  }

  private checkMissionProgression(): void {
    if (this.phase !== 'playing') return;

    // Auto-advance sectors sequentially when prior sector is cleared OR player advances into it!
    const z = this.playerFootPos.z;
    if (!this.spawnedSectors.has(1) && ((this.spawnedSectors.has(0) && this.enemyManager.getAliveInSector(0) === 0) || z < 26)) {
      this.activateSector(1);
    }
    if (!this.spawnedSectors.has(2) && ((this.spawnedSectors.has(1) && this.enemyManager.getAliveInSector(1) === 0) || z < -8)) {
      this.activateSector(2);
    }
    if (!this.spawnedSectors.has(3) && ((this.spawnedSectors.has(2) && this.enemyManager.getAliveInSector(2) === 0) || z < -41)) {
      this.activateSector(3);
    }

    // Victory when Sector 3 (Cathedral Sanctum + Commander) is cleared!
    if (this.spawnedSectors.has(3) && this.enemyManager.getAliveInSector(3) === 0) {
      this.audio.setBossMusic(false);
      this.audio.playClocktowerBell();
      if (document.pointerLockElement === this.canvas) document.exitPointerLock();
      this.setPhase('victory');
    }
  }

  // === MOVEMENT & CAMERA LOOP ===

  private updatePlayerMovement(dt: number): number {
    if (this.slideCooldown > 0) this.slideCooldown = Math.max(0, this.slideCooldown - dt);

    const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const wish = new THREE.Vector3();

    let strafeInput = 0;
    const pressingW = this.keys.has('KeyW');
    if (pressingW) wish.add(forward);
    if (this.keys.has('KeyS')) wish.sub(forward);
    if (this.keys.has('KeyD')) {
      wish.add(right);
      strafeInput += 1;
    }
    if (this.keys.has('KeyA')) {
      wish.sub(right);
      strafeInput -= 1;
    }
    if (wish.lengthSq() > 0) wish.normalize();

    const holdingShift = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const holdingCtrl = this.keys.has('ControlLeft') || this.keys.has('ControlRight');

    // Q/E Tactical Corner Lean Peek
    const wantLeft = this.keys.has('KeyQ');
    const wantRight = this.keys.has('KeyE');
    this.leanDir = wantLeft && !wantRight ? -1 : wantRight && !wantLeft ? 1 : 0;
    if (this.slideTimer > 0) this.leanDir = 0;

    // ADS Steady Breath (Shift while ADS locks sight sway!)
    const nextSteady = holdingShift && this.weaponRig.aiming && this.weaponRig.adsAmount > 0.55;
    if (nextSteady && !this.steadyBreathActive) this.audio.playBreathSteady();
    this.steadyBreathActive = nextSteady;

    // Tactical Slide
    const isSliding = this.slideTimer > 0;
    if (isSliding) {
      this.slideTimer = Math.max(0, this.slideTimer - dt);
      const p = 1 - this.slideTimer / this.slideDuration;
      const spd = THREE.MathUtils.lerp(15.6, 5.0, Math.pow(p, 1.35));
      this.playerVel.x = this.slideDir.x * spd;
      this.playerVel.z = this.slideDir.z * spd;

      this.slideSprayAccum += dt;
      if (this.slideSprayAccum >= 0.095 && !this.district.isIndoorCathedral(this.playerFootPos)) {
        this.slideSprayAccum = 0;
        this.vfx.spawnWaterSplash(
          new THREE.Vector3(
            this.playerFootPos.x - this.slideDir.x * 0.45 + right.x * 0.28,
            this.playerFootPos.y + 0.04,
            this.playerFootPos.z - this.slideDir.z * 0.45 + right.z * 0.28,
          ),
          0.48,
        );
      }
    }

    this.isCrouching = this.slideTimer <= 0 && (holdingCtrl || this.crouchToggled);
    this.isSprinting =
      holdingShift &&
      pressingW &&
      this.isGrounded &&
      this.slideTimer <= 0 &&
      !this.isCrouching &&
      !this.weaponRig.aiming &&
      !this.weaponRig.reloading &&
      !this.weaponRig.fanning &&
      this.leanDir === 0 &&
      this.stamina > 4;

    if (this.isSprinting) {
      this.stamina = Math.max(0, this.stamina - dt * 18);
    } else {
      this.stamina = Math.min(100, this.stamina + dt * 24);
    }

    if (!isSliding) {
      const baseSpeed = this.isSprinting
        ? 8.9
        : this.isCrouching
          ? 3.8
          : this.weaponRig.aiming
            ? 4.1
            : 6.4;
      const accel = this.isGrounded ? 15 : 5;
      this.playerVel.x = THREE.MathUtils.lerp(this.playerVel.x, wish.x * baseSpeed, Math.min(1, dt * accel));
      this.playerVel.z = THREE.MathUtils.lerp(this.playerVel.z, wish.z * baseSpeed, Math.min(1, dt * accel));
    }

    // Gravity & smooth stair/bridge/cathedral elevation!
    this.playerVel.y -= 23.0 * dt;
    this.playerFootPos.addScaledVector(this.playerVel, dt);
    this.district.resolveCircleCollision(this.playerFootPos, 0.48, this.playerFootPos.y, this.eyeHeight + 0.1);

    const floorY = this.district.getFloorHeightAt(this.playerFootPos.x, this.playerFootPos.z, this.playerFootPos.y);
    if (this.playerFootPos.y <= floorY + 0.02 && this.playerVel.y <= 0) {
      if (!this.isGrounded && this.playerVel.y < -3.5) {
        this.weaponRig.addLandingImpulse(Math.abs(this.playerVel.y) * 0.14);
        this.audio.playFootstep(true, false);
      }
      this.playerFootPos.y = floorY;
      this.playerVel.y = 0;
      this.isGrounded = true;
    } else if (this.playerFootPos.y > floorY + 0.35) {
      this.isGrounded = false;
    } else {
      // Smoothly step down shallow stairs without floating!
      this.playerFootPos.y = THREE.MathUtils.lerp(this.playerFootPos.y, floorY, Math.min(1, dt * 18));
      this.playerVel.y = Math.max(0, this.playerVel.y);
      this.isGrounded = true;
    }

    const targetEye = this.slideTimer > 0 ? 0.92 : this.isCrouching ? 1.08 : 1.68;
    this.eyeHeight = THREE.MathUtils.lerp(this.eyeHeight, targetEye, Math.min(1, dt * 13));

    const horizSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
    const speedRatio = THREE.MathUtils.clamp(horizSpeed / 8.8, 0, 1);

    // Realistic cadence footsteps on wet cobblestones / cathedral stone
    if (this.isGrounded && horizSpeed > 0.7 && this.slideTimer <= 0) {
      const freq = this.isSprinting ? 13.8 : this.isCrouching ? 7.2 : 10.0;
      this.camBobPhase += dt * freq;
      const curSin = Math.sin(this.camBobPhase);
      if (this.prevFootstepSin >= 0 && curSin < 0) {
        this.audio.playFootstep(this.isSprinting, this.isCrouching);
      }
      this.prevFootstepSin = curSin;
    } else {
      this.prevFootstepSin = 0;
    }

    // Smooth Q/E corner lean offset (wall-clamped so you never clip through brick walls!)
    const targetLean = this.leanDir;
    this.leanCurrent = THREE.MathUtils.lerp(this.leanCurrent, targetLean, Math.min(1, dt * 12));

    let leanDist = this.leanCurrent * 0.44;
    if (Math.abs(leanDist) > 0.02) {
      const probeOrigin = new THREE.Vector3(this.playerFootPos.x, this.playerFootPos.y + this.eyeHeight, this.playerFootPos.z);
      const probeDir = right.clone().multiplyScalar(Math.sign(leanDist));
      this.raycaster.set(probeOrigin, probeDir);
      this.raycaster.near = 0.05;
      this.raycaster.far = Math.abs(leanDist) + 0.22;
      const wallHit = this.raycaster.intersectObjects(this.district.bulletBlockMeshes, false);
      if (wallHit.length > 0) {
        leanDist = Math.sign(leanDist) * Math.max(0, wallHit[0].distance - 0.22);
      }
    }

    const slideRoll = this.slideTimer > 0 ? -0.155 : 0;
    const leanRoll = -this.leanCurrent * 0.145;
    const targetRoll = slideRoll + leanRoll - strafeInput * 0.015 * (1 - this.weaponRig.adsAmount * 0.8);
    this.camRoll = THREE.MathUtils.lerp(this.camRoll, targetRoll, Math.min(1, dt * 12));

    this.weaponRig.setStrafeLean(strafeInput);
    this.weaponRig.setTacticalState({
      sprinting: this.isSprinting,
      crouching: this.isCrouching,
      sliding: this.slideTimer > 0,
      steadyBreath: this.steadyBreathActive,
      leanAmount: this.leanCurrent,
    });

    // Apply camera world transform (foot pos + eye height + lean + subtle stride bob + shake)
    const bobAmp = this.isGrounded && this.slideTimer <= 0 ? (this.isSprinting ? 0.048 : 0.024) * speedRatio * (1 - this.weaponRig.adsAmount * 0.85) : 0;
    this.camera.position.set(
      this.playerFootPos.x + right.x * leanDist + (Math.random() - 0.5) * this.screenShake * 0.1,
      this.playerFootPos.y + this.eyeHeight + Math.sin(this.camBobPhase) * bobAmp + (Math.random() - 0.5) * this.screenShake * 0.1,
      this.playerFootPos.z + right.z * leanDist,
    );

    const euler = new THREE.Euler(
      THREE.MathUtils.clamp(this.pitch + this.recoilPitchOffset, -Math.PI / 2 + 0.08, Math.PI / 2 - 0.08),
      this.yaw + this.recoilYawOffset,
      this.camRoll,
      'YXZ',
    );
    this.camera.quaternion.setFromEuler(euler);

    // Dynamic CoD FOV (ADS zoom + Steady Breath + Sprint boost)
    const targetFov =
      this.settings.fov -
      this.weaponRig.adsAmount * (this.steadyBreathActive ? 22 : 16) +
      (this.isSprinting ? 5.5 : this.slideTimer > 0 ? 7.0 : 0);
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, Math.min(1, dt * 14));
      this.camera.updateProjectionMatrix();
    }

    // Dynamic crosshair bloom
    const targetSpread =
      this.weaponRig.adsAmount > 0.7
        ? 0.04
        : this.isSprinting
          ? 0.62
          : this.slideTimer > 0
            ? 0.45
            : this.isCrouching
              ? 0.1
              : 0.18 + speedRatio * 0.24;
    this.crosshairSpread = THREE.MathUtils.lerp(this.crosshairSpread, targetSpread, Math.min(1, dt * 11));

    return speedRatio;
  }

  private loop = (timestamp: number): void => {
    this.rafId = requestAnimationFrame(this.loop);

    const rawDt = Math.min(0.05, Math.max(0.001, (timestamp - this.lastTimestamp) / 1000));
    this.lastTimestamp = timestamp;
    this.elapsed += rawDt;

    this.fpsAccum += rawDt;
    this.fpsFrames++;
    if (this.fpsAccum >= 0.5) {
      this.fps = Math.round(this.fpsFrames / this.fpsAccum);
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }

    if (this.phase === 'title') {
      // Dramatic slow real-time camera gliding down rain-slicked Gaslamp Boulevard!
      this.weaponRig.root.visible = false;
      const swayX = Math.sin(this.elapsed * 0.22) * 2.2;
      const glideZ = 56 - ((this.elapsed * 1.4) % 44);
      this.camera.position.set(swayX, 2.35 + Math.sin(this.elapsed * 0.4) * 0.14, glideZ);
      this.camera.lookAt(swayX * 0.3, 2.4, glideZ - 26);
      this.district.update(rawDt, this.elapsed, this.camera.position);
      this.vfx.update(rawDt, this.camera.position);
      this.cinematicPass.uniforms.uTime.value = this.elapsed;
      this.cinematicPass.uniforms.uDamage.value = 0;
      this.cinematicPass.uniforms.uLowHealth.value = 0;
      this.cinematicPass.uniforms.uAds.value = 0;
      this.composer.render();
      return;
    }

    if (this.phase === 'playing') {
      this.telemetry.elapsedSeconds += rawDt;

      // Smooth recoil recovery & CoD cover health regen
      this.recoilPitchOffset = THREE.MathUtils.lerp(this.recoilPitchOffset, 0, Math.min(1, rawDt * 12));
      this.recoilYawOffset = THREE.MathUtils.lerp(this.recoilYawOffset, 0, Math.min(1, rawDt * 12));
      this.screenShake = Math.max(0, this.screenShake - rawDt * 2.4);
      this.damageFlash = Math.max(0, this.damageFlash - rawDt * 1.8);
      this.parryFlash = Math.max(0, this.parryFlash - rawDt * 2.8);
      if (this.hitmarkerTimer > 0) this.hitmarkerTimer = Math.max(0, this.hitmarkerTimer - rawDt);
      if (this.bannerTimer > 0) this.bannerTimer = Math.max(0, this.bannerTimer - rawDt);

      for (let i = this.damageIndicators.length - 1; i >= 0; i--) {
        this.damageIndicators[i].alpha -= rawDt * 0.9;
        if (this.damageIndicators[i].alpha <= 0) this.damageIndicators.splice(i, 1);
      }

      this.timeSinceLastHit += rawDt;
      if (this.timeSinceLastHit > 4.2 && this.hp < this.maxHp) {
        this.hp = Math.min(this.maxHp, this.hp + rawDt * 22);
      }

      const speedRatio = this.updatePlayerMovement(rawDt);
      this.checkMissionProgression();

      // Update weapon rig + hot barrel smoke wisps
      this.weaponRig.update(
        rawDt,
        speedRatio,
        this.isGrounded,
        (fanRes) => this.resolvePlayerShot(fanRes),
        (origin) => {
          const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
          this.vfx.spawnSpentCasings(origin, right, this.weaponRig.stance === 'dual' ? 8 : 6);
        },
        () => this.audio.playActiveReloadChime(false),
        (stage) => this.audio.playReloadFoley(stage),
        () => this.audio.playCylinderSpin(6),
      );

      if (this.weaponRig.barrelHeat > 0.22 && this.weaponRig.stance !== 'sabre') {
        this.barrelSmokeAccum += rawDt;
        if (this.barrelSmokeAccum >= 0.16) {
          this.barrelSmokeAccum = 0;
          this.vfx.spawnBarrelHeatWisp(this.weaponRig.getActiveMuzzleWorldPos());
        }
      }

      // Enemy cover AI & ballistic gunfights
      this.enemyManager.update(rawDt, this.camera.position, {
        onEnemyFireBallistic: (ev) => this.handleEnemyBallisticShot(ev),
        onEnemyMeleeStrike: (enemy, damage, range) => {
          const dist = enemy.position.distanceTo(this.playerFootPos);
          if (dist <= range + 0.6) {
            if (this.weaponRig.parryActiveTimer > 0) {
              this.telemetry.parries++;
              this.weaponRig.triggerParrySuccessFeedback();
              this.audio.playParryClang();
              this.parryFlash = 0.75;
              enemy.knockbackVel.addScaledVector(
                enemy.position.clone().sub(this.playerFootPos).setY(0).normalize(),
                7.5,
              );
              this.vfx.spawnSparks(this.camera.position.clone().add(new THREE.Vector3(0, -0.1, -0.7)), 18, 0xffe49c, 8);
            } else {
              this.damagePlayer(damage, enemy.position);
            }
          }
        },
      });

      // Subtle crosshair target identification (CoD style — ONLY when aiming directly at an enemy, ZERO floating HP bars!)
      this.aimProbeAccum += rawDt;
      if (this.aimProbeAccum >= 0.08) {
        this.aimProbeAccum = 0;
        this.raycaster.setFromCamera(this.centerNDC, this.camera);
        const hits = this.raycaster.intersectObjects(this.enemyManager.getAllHitMeshes(), false);
        if (hits.length > 0 && hits[0].distance < 52) {
          const id = hits[0].object.userData.enemyId as number | undefined;
          const e = id !== undefined ? this.enemyManager.findById(id) : undefined;
          this.aimTargetName = e && e.alive ? e.name : '';
        } else {
          this.aimTargetName = '';
        }
      }

      this.district.update(rawDt, this.elapsed, this.camera.position);
      this.vfx.update(rawDt, this.camera.position);
      this.audio.update(rawDt);

      const lowHp = THREE.MathUtils.clamp((45 - this.hp) / 45, 0, 1);
      this.cinematicPass.uniforms.uTime.value = this.elapsed;
      this.cinematicPass.uniforms.uDamage.value = this.damageFlash;
      this.cinematicPass.uniforms.uLowHealth.value = lowHp;
      this.cinematicPass.uniforms.uParry.value = this.parryFlash;
      this.cinematicPass.uniforms.uBulletTime.value = 0;
      this.cinematicPass.uniforms.uAds.value = this.weaponRig.adsAmount;
    }

    this.composer.render();
    this.emitHudSnapshot();
  };

  private emitHudSnapshot(): void {
    const obj = this.district.objectives[this.currentSector] ?? this.district.objectives[0];
    const objDist = Math.max(0, Math.round(this.playerFootPos.distanceTo(obj.waypoint)));

    const headingDeg = (((-this.yaw * 180) / Math.PI) % 360 + 360) % 360;
    const fwdX = -Math.sin(this.yaw);
    const fwdZ = -Math.cos(this.yaw);
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);
    const radarRange = 36;

    const compassMarkers: CompassMarker[] = [];
    const radarBlips: RadarBlip[] = [];

    // Objective waypoint on compass & radar
    {
      const dx = obj.waypoint.x - this.playerFootPos.x;
      const dz = obj.waypoint.z - this.playerFootPos.z;
      const bearingDeg = ((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360;
      compassMarkers.push({ bearingDeg, kind: 'objective' });
      const relX = (dx * rightX + dz * rightZ) / radarRange;
      const relZ = -(dx * fwdX + dz * fwdZ) / radarRange;
      const len = Math.hypot(relX, relZ);
      const scale = len > 0.9 ? 0.9 / len : 1;
      radarBlips.push({ relX: relX * scale, relZ: relZ * scale, kind: 'objective' });
    }

    for (const e of this.enemyManager.enemies) {
      if (!e.alive || !e.alerted) continue;
      const dx = e.position.x - this.playerFootPos.x;
      const dz = e.position.z - this.playerFootPos.z;
      const kind = e.archetype === 'commander' ? 'commander' : 'enemy';
      const bearingDeg = ((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360;
      compassMarkers.push({ bearingDeg, kind, alert: e.aiState === 'peeking' });

      const relX = (dx * rightX + dz * rightZ) / radarRange;
      const relZ = -(dx * fwdX + dz * fwdZ) / radarRange;
      if (Math.hypot(relX, relZ) <= 1.0) {
        radarBlips.push({ relX, relZ, kind, alert: e.aiState === 'peeking' });
      }
    }

    this.handlers.onHudUpdate({
      phase: this.phase,
      hp: Math.ceil(this.hp),
      maxHp: this.maxHp,
      healthRegening: this.timeSinceLastHit > 4.2 && this.hp < this.maxHp,
      stamina: Math.round(this.stamina),
      stance: this.weaponRig.stance,
      ammo: this.weaponRig.ammo,
      maxAmmo: this.weaponRig.maxAmmo,
      reserveAmmo: this.weaponRig.reserveAmmo,
      cylinderAngleDeg: this.weaponRig.cylinderAngleDeg,
      overchargedRounds: this.weaponRig.overchargedRounds,
      reloading: this.weaponRig.reloading,
      reloadProgress: this.weaponRig.reloadProgress,
      reloadSweetStart: this.weaponRig.reloadSweetStart,
      reloadSweetEnd: this.weaponRig.reloadSweetEnd,
      reloadLockedOut: this.weaponRig.reloadLockedOut,
      adsAmount: this.weaponRig.adsAmount,
      sprinting: this.isSprinting,
      crouching: this.isCrouching,
      sliding: this.slideTimer > 0,
      leanDir: this.leanDir,
      steadyBreath: this.steadyBreathActive,
      inspecting: this.weaponRig.inspecting,
      parryActive: this.weaponRig.parryActiveTimer > 0,
      crosshairSpread: this.crosshairSpread,
      aimTargetName: this.aimTargetName,
      playerHeadingDeg: headingDeg,
      compassMarkers,
      radarBlips,
      damageIndicators: this.damageIndicators,
      hitmarkerKind: this.hitmarkerTimer > 0 ? this.hitmarkerKind : 'none',
      hitmarkerTimer: this.hitmarkerTimer,
      objectiveCode: obj.code,
      objectiveTitle: obj.title,
      objectiveSubtitle: obj.subtitle,
      objectiveDistanceM: objDist,
      objectiveHostilesLeft: this.enemyManager.getAliveInSector(this.currentSector),
      sectorIndex: this.currentSector + 1,
      totalSectors: this.district.objectives.length,
      bannerTitle: this.bannerTimer > 0 ? this.bannerTitle : '',
      bannerSubtitle: this.bannerTimer > 0 ? this.bannerSubtitle : '',
      bannerTimer: this.bannerTimer,
      killFeed: this.killFeed,
      telemetry: { ...this.telemetry },
      fps: this.fps,
    });
  }

  // === INPUT EVENTS ===

  private bindEvents(): void {
    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('wheel', this.onWheel, { passive: true });
    window.addEventListener('contextmenu', this.onContextMenu);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
  }

  private onResize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.bloomPass.setSize(Math.max(1, Math.floor(w / 2)), Math.max(1, Math.floor(h / 2)));
    if (this.gtaoPass) this.gtaoPass.setSize(w, h);
  };

  private onPointerLockChange = (): void => {
    this.pointerLocked = document.pointerLockElement === this.canvas;
    if (!this.pointerLocked && this.phase === 'playing') {
      this.pauseGame();
    }
  };

  private onContextMenu = (e: MouseEvent): void => {
    if (this.phase === 'playing') e.preventDefault();
  };

  private onMouseMove = (e: MouseEvent): void => {
    if (this.phase !== 'playing') return;
    if (!this.pointerLocked && e.buttons === 0) return;
    const adsSens = THREE.MathUtils.lerp(1.0, 0.5, this.weaponRig.adsAmount);
    const factor = 0.002 * this.settings.sensitivity * adsSens;
    this.yaw -= e.movementX * factor;
    this.pitch = THREE.MathUtils.clamp(this.pitch - e.movementY * factor, -Math.PI / 2 + 0.08, Math.PI / 2 - 0.08);
    this.weaponRig.addLookSway(e.movementX, e.movementY);
  };

  private onMouseDown = (e: MouseEvent): void => {
    if (this.phase !== 'playing') return;
    if (e.target instanceof Element && e.target.closest('dialog, button, input, select')) return;
    if (!this.pointerLocked) this.requestPointerLock();

    if (e.button === 0) {
      this.handlePrimaryAction();
    } else if (e.button === 2) {
      if (this.weaponRig.stance === 'sabre') {
        if (this.weaponRig.triggerParry()) this.audio.playSabreSlash(false);
      } else {
        this.weaponRig.aiming = true;
      }
    } else if (e.button === 1) {
      e.preventDefault();
      this.weaponRig.startFanTheHammer();
    }
  };

  private onMouseUp = (e: MouseEvent): void => {
    if (e.button === 2) this.weaponRig.aiming = false;
  };

  private onWheel = (e: WheelEvent): void => {
    if (this.phase !== 'playing') return;
    if (Math.abs(e.deltaY) > 6) {
      this.weaponRig.cycleStance(e.deltaY > 0 ? 1 : -1);
      this.audio.playWeaponDraw(this.weaponRig.stance);
    }
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.repeat) return;
    this.keys.add(e.code);

    if (this.phase === 'paused' && (e.code === 'Escape' || e.code === 'KeyP')) {
      const settingsOpen = (document.getElementById('settings-dialog') as HTMLDialogElement | null)?.open;
      if (!settingsOpen) {
        e.preventDefault();
        this.resumeGame();
      }
      return;
    }
    if (this.phase !== 'playing') return;

    switch (e.code) {
      case 'KeyR': {
        const res = this.weaponRig.triggerReload();
        if (res === 'started') this.audio.playReloadFoley('open');
        else if (res === 'perfect') {
          this.telemetry.perfectReloads++;
          this.audio.playReloadFoley('close');
          this.audio.playActiveReloadChime(true);
        } else if (res === 'jammed') {
          this.audio.playActiveReloadChime(false);
        }
        break;
      }
      case 'KeyF':
      case 'KeyV':
        this.performSabreMelee();
        break;
      case 'KeyX':
        this.weaponRig.startFanTheHammer();
        break;
      case 'KeyI':
      case 'KeyT':
        this.weaponRig.triggerInspect();
        break;
      case 'ControlLeft':
      case 'ControlRight':
      case 'KeyC': {
        if (this.isSprinting && this.isGrounded && this.slideCooldown <= 0 && this.slideTimer <= 0) {
          this.slideTimer = this.slideDuration;
          this.slideCooldown = 0.85;
          this.slideSprayAccum = 0;
          const speed = Math.hypot(this.playerVel.x, this.playerVel.z);
          if (speed > 1.0) this.slideDir.set(this.playerVel.x / speed, 0, this.playerVel.z / speed);
          else this.slideDir.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
          this.audio.playSlide();
        } else if (e.code === 'KeyC') {
          this.crouchToggled = !this.crouchToggled;
        }
        break;
      }
      case 'Space': {
        e.preventDefault();
        if (this.slideTimer > 0) {
          // CoD Slide-Cancel Hop!
          this.slideTimer = 0;
          this.crouchToggled = false;
          this.playerVel.y = 7.4;
          this.isGrounded = false;
          this.audio.playFootstep(true, false);
        } else if (this.isGrounded) {
          this.crouchToggled = false;
          this.playerVel.y = 7.6;
          this.isGrounded = false;
          this.audio.playFootstep(false, false);
        }
        break;
      }
      case 'Digit1':
        this.weaponRig.setStance('revolver');
        this.audio.playWeaponDraw('revolver');
        break;
      case 'Digit2':
        this.weaponRig.setStance('dual');
        this.audio.playWeaponDraw('dual');
        break;
      case 'Digit3':
        this.weaponRig.setStance('sabre');
        this.audio.playWeaponDraw('sabre');
        break;
      case 'KeyP':
        this.pauseGame();
        break;
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('wheel', this.onWheel);
    window.removeEventListener('contextmenu', this.onContextMenu);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    this.renderer.dispose();
  }
}
