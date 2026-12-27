import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { AudioEngine } from '../engine/AudioEngine';
import { CinematicPostShader } from '../engine/CinematicShaders';
import { createVictorianNightEnvironment } from '../engine/EnvironmentIBL';
import { createProceduralTextures, ProceduralTextureSet } from '../engine/ProceduralTextures';
import { updateStylizedShaderTime } from '../engine/StylizedMaterials';
import { EnemyEntity, EnemyManager } from '../entities/EnemyManager';
import {
  CombatFeedItem,
  CombatMedal,
  CombatTelemetry,
  CompassMarker,
  DamageIndicatorArc,
  EnemyArchetype,
  FloatingDamageEvent,
  GameMode,
  GamePhase,
  GameSettings,
  HudSnapshot,
  ProjectileData,
  RadarBlip,
  StyleRank,
} from '../types';
import { VfxManager } from '../vfx/VfxManager';
import { RevolverFireResult, WeaponRig } from '../weapons/WeaponRig';
import { VictorianPlaza } from '../world/VictorianPlaza';

interface WaveDefinition {
  title: string;
  subtitle: string;
  spawns: EnemyArchetype[];
  bossCutIn?: 'huntsman' | 'boss';
}

const CAMPAIGN_WAVES: WaveDefinition[] = [
  {
    title: 'ACT I · 빗속의 추격',
    subtitle: '[1/2/3] 무기 전환 · [SHIFT+CTRL] 택티컬 슬라이드 · [V] 모노클 · [I] 무기 점검',
    spawns: ['marksman', 'duelist', 'marksman', 'duelist'],
  },
  {
    title: 'ACT II · 태엽의 무도회',
    subtitle: '실버리움 폭발통을 쏘아 적을 일망타진하라 · [R] 액티브 리로드 은탄',
    spawns: ['marksman', 'duelist', 'duelist', 'sentinel', 'marksman'],
  },
  {
    title: 'ACT III · 은빛 탄환의 추적자',
    subtitle: '중간 보스 · 시계태엽 사냥꾼 크로노스 강림 — [F] 저격탄 반사!',
    spawns: ['huntsman', 'marksman', 'duelist'],
    bossCutIn: 'huntsman',
  },
  {
    title: 'ACT IV · 은빛 숙청',
    subtitle: '신디케이트 정예 포위망 — [2] 쌍리볼버 건카타 & [3] 3단 사브르 검기',
    spawns: ['sentinel', 'duelist', 'marksman', 'duelist', 'sentinel', 'marksman'],
  },
  {
    title: 'FINAL ACT · 자정의 유리구두',
    subtitle: '유리구두의 공작부인 · 레이디 신더 — [V] 모노클로 환영 분신을 간파하라!',
    spawns: ['boss', 'duelist', 'marksman'],
    bossCutIn: 'boss',
  },
];

const RANK_THRESHOLDS: { rank: StyleRank; points: number }[] = [
  { rank: 'D', points: 0 },
  { rank: 'C', points: 450 },
  { rank: 'B', points: 1100 },
  { rank: 'A', points: 2000 },
  { rank: 'S', points: 3200 },
  { rank: 'SS', points: 4800 },
  { rank: 'SSS', points: 6800 },
];

export interface EngineEventHandlers {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onFloatingDamage: (evt: FloatingDamageEvent) => void;
  onCombatFeed: (item: CombatFeedItem) => void;
  onPhaseChange: (phase: GamePhase) => void;
}

export class GameEngine {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;
  private readonly cinematicPass: ShaderPass;
  private readonly textures: ProceduralTextureSet;
  private readonly plaza: VictorianPlaza;
  private readonly vfx: VfxManager;
  private readonly weaponRig: WeaponRig;
  private readonly enemyManager: EnemyManager;
  public readonly audio = new AudioEngine();

  private readonly raycaster = new THREE.Raycaster();
  private readonly keys = new Set<string>();
  private readonly projectiles: ProjectileData[] = [];

  // Core game state
  public phase: GamePhase = 'title';
  public mode: GameMode = 'campaign';
  public settings: GameSettings = {
    sensitivity: 1.0,
    volume: 0.72,
    fov: 75,
    bloomEnabled: true,
    reflectionsEnabled: true,
    graphicsQuality: 'ultra',
  };

  // Player state
  private playerPos = new THREE.Vector3(0, 1.72, 14.2);
  private playerVel = new THREE.Vector3();
  private yaw = 0;
  private pitch = 0;
  private isGrounded = true;
  private hp = 100;
  private readonly maxHp = 100;
  private focus = 55;
  private readonly maxFocus = 100;
  private bulletTimeActive = false;

  // CoD Tactical Movement Suite (Tactical Sprint, Crouch, Tactical Slide + Slide-Cancel, Steady Breath!)
  private eyeHeight = 1.72;
  private isTacticalSprinting = false;
  private crouchToggled = false;
  private isCrouching = false;
  private slideTimer = 0;
  private readonly slideDuration = 0.56;
  private slideCooldown = 0;
  private slideDir = new THREE.Vector3();
  private slideSprayAccum = 0;
  private steadyBreathActive = false;
  private prevFootstepSin = 0;
  private barrelSmokeAccum = 0;
  private crosshairSpread = 0.16;

  // Detective Monocle Scan & Clue Deduction Buffs
  private monocleActiveTimer = 0;
  private monocleCooldown = 0;
  private readonly maxMonocleCooldown = 9.0;
  private monocleFlash = 0;
  private critBonusMultiplier = 1.0;
  private focusRegenMultiplier = 1.0;
  private bossDeflectBonus = 1.0;
  private activeBuffs: string[] = [];

  // Dash state
  private dashCharges = 2;
  private maxDashCharges = 2;
  private dashRechargeTimer = 0;
  private readonly dashRechargeDuration = 2.35;
  private dashActiveTimer = 0;
  private dashDir = new THREE.Vector3();

  // Wave & Scoring
  private waveIndex = 0;
  private currentWaveTitle = CAMPAIGN_WAVES[0].title;
  private waveTransitionTimer = 0;
  private score = 0;
  private stylePoints = 0;
  private nextDamageId = 1;
  private nextFeedId = 1;
  private nextDamageArcId = 1;
  private nextMedalId = 1;

  // CoD Directional Damage Indicators & Multi-Kill Combat Medals
  private damageIndicators: DamageIndicatorArc[] = [];
  private multiKillCount = 0;
  private multiKillWindowTimer = 0;
  private activeMedal: CombatMedal | null = null;
  private activeMedalTimer = 0;

  // Juice & first-person camera locomotion springs
  private hitstopTimer = 0;
  private shakeIntensity = 0;
  private damageFlash = 0;
  private parryFlash = 0;
  private executeFlash = 0;
  private bulletTimeLerp = 0;
  private monocleLerp = 0;
  private cameraRoll = 0;
  private cameraLandOffset = 0;
  private cameraLandVel = 0;
  private camBobPhase = 0;
  private recoilCamPitch = 0;
  private recoilCamRoll = 0;
  private hitmarkerKind: 'none' | 'normal' | 'crit' | 'kill' | 'armor' = 'none';
  private hitmarkerTimer = 0;
  private announcement = '';
  private announcementSub = '';
  private announcementTimer = 0;
  private bossCutInTimer = 0;
  private bossCutInArchetype: 'huntsman' | 'boss' = 'boss';
  private executeLungeTimer = 0;
  private executeLungeTarget = new THREE.Vector3();

  // Telemetry & timing
  private telemetry: CombatTelemetry = this.createEmptyTelemetry();
  private rafId = 0;
  private lastFrameTime = performance.now();
  private elapsed = 0;
  private hudEmitAccum = 0;
  private fps = 60;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private pointerLocked = false;
  private disposed = false;
  private titleWarmupDone = false;

  constructor(private readonly canvas: HTMLCanvasElement, private readonly handlers: EngineEventHandlers) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.AgXToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();

    // Procedural HDR PMREM Victorian Midnight IBL (makes engraved silver, gold, obsidian, and wet stone gleam!)
    this.scene.environment = createVictorianNightEnvironment(this.renderer);
    this.scene.environmentIntensity = 0.72;

    this.camera = new THREE.PerspectiveCamera(this.settings.fov, window.innerWidth / window.innerHeight, 0.08, 260);
    this.scene.add(this.camera);

    // Subtle dual-tone studio key + rim micro-lights on camera for crisp filigree contrast (zero blowout!)
    const weaponSilverLight = new THREE.PointLight(0xc8e4ff, 0.45, 3.0);
    weaponSilverLight.position.set(0.24, 0.28, -0.15);
    this.camera.add(weaponSilverLight);

    const weaponAmberRim = new THREE.PointLight(0xffb562, 0.38, 2.8);
    weaponAmberRim.position.set(-0.32, 0.08, -0.2);
    this.camera.add(weaponAmberRim);

    // Next-Gen Post-Processing Pipeline: Render -> Half-Res Selective Bloom -> AgX ToneMap Output -> Cinematic Grading/CA/Grain
    this.composer = new EffectComposer(this.renderer);
    this.composer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, Math.floor(window.innerWidth / 2)), Math.max(1, Math.floor(window.innerHeight / 2))),
      0.44,
      0.48,
      1.14,
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());
    this.cinematicPass = new ShaderPass(CinematicPostShader);
    this.composer.addPass(this.cinematicPass);

    this.textures = createProceduralTextures();
    this.plaza = new VictorianPlaza(this.scene, this.textures);
    this.vfx = new VfxManager(this.scene);
    this.weaponRig = new WeaponRig(this.camera, this.textures);
    this.enemyManager = new EnemyManager(this.scene, this.textures, this.plaza);

    this.bindEvents();
    this.emitHud();
    this.loop(performance.now());
  }

  private createEmptyTelemetry(): CombatTelemetry {
    return {
      kills: 0,
      headshots: 0,
      parries: 0,
      executions: 0,
      perfectReloads: 0,
      cluesFound: 0,
      barrelBlasts: 0,
      shotsFired: 0,
      shotsHit: 0,
      elapsedSeconds: 0,
      peakRank: 'D',
    };
  }

  public applySettings(next: Partial<GameSettings>): void {
    const prevQuality = this.settings.graphicsQuality;
    this.settings = { ...this.settings, ...next };
    this.audio.setVolume(this.settings.volume);

    if (next.graphicsQuality && next.graphicsQuality !== prevQuality) {
      if (next.graphicsQuality === 'ultra') {
        this.settings.bloomEnabled = next.bloomEnabled ?? true;
        this.settings.reflectionsEnabled = next.reflectionsEnabled ?? true;
        this.cinematicPass.enabled = true;
        const dpr = Math.min(window.devicePixelRatio, 2);
        this.renderer.setPixelRatio(dpr);
        this.composer.setPixelRatio(dpr);
      } else if (next.graphicsQuality === 'high') {
        this.settings.bloomEnabled = next.bloomEnabled ?? true;
        this.settings.reflectionsEnabled = next.reflectionsEnabled ?? true;
        this.cinematicPass.enabled = true;
        const dpr = Math.min(window.devicePixelRatio, 1.5);
        this.renderer.setPixelRatio(dpr);
        this.composer.setPixelRatio(dpr);
      } else {
        this.settings.bloomEnabled = next.bloomEnabled ?? false;
        this.settings.reflectionsEnabled = next.reflectionsEnabled ?? false;
        this.cinematicPass.enabled = false;
        this.renderer.setPixelRatio(1);
        this.composer.setPixelRatio(1);
      }
      this.onResize();
    }

    this.bloomPass.enabled = this.settings.bloomEnabled;
    this.plaza.setReflectionsEnabled(this.settings.reflectionsEnabled);
  }

  public startNewGame(mode: GameMode = this.mode): void {
    this.mode = mode;
    this.audio.unlock();
    this.audio.setVolume(this.settings.volume);
    this.audio.setBulletTime(false);
    this.audio.setBossMusic(false);

    this.clearProjectiles();
    this.enemyManager.clearAll();
    this.plaza.setEclipseMode(false);
    this.plaza.respawnBarrels();
    this.plaza.resetClues();
    this.plaza.setClueBeaconBoost(false);

    this.playerPos.set(0, 1.72, 14.2);
    this.playerVel.set(0, 0, 0);
    this.eyeHeight = 1.72;
    this.isTacticalSprinting = false;
    this.crouchToggled = false;
    this.isCrouching = false;
    this.slideTimer = 0;
    this.slideCooldown = 0;
    this.slideSprayAccum = 0;
    this.steadyBreathActive = false;
    this.prevFootstepSin = 0;
    this.barrelSmokeAccum = 0;
    this.crosshairSpread = 0.16;
    this.yaw = 0;
    this.pitch = 0;
    this.hp = this.maxHp;
    this.focus = 55;
    this.bulletTimeActive = false;

    this.monocleActiveTimer = 0;
    this.monocleCooldown = 0;
    this.monocleFlash = 0;
    this.critBonusMultiplier = 1.0;
    this.focusRegenMultiplier = 1.0;
    this.bossDeflectBonus = 1.0;
    this.activeBuffs = [];

    this.maxDashCharges = 2;
    this.dashCharges = 2;
    this.dashRechargeTimer = 0;
    this.dashActiveTimer = 0;

    this.waveIndex = 0;
    this.waveTransitionTimer = 0;
    this.score = 0;
    this.stylePoints = 0;
    this.damageIndicators = [];
    this.multiKillCount = 0;
    this.multiKillWindowTimer = 0;
    this.activeMedal = null;
    this.activeMedalTimer = 0;
    this.damageFlash = 0;
    this.parryFlash = 0;
    this.executeFlash = 0;
    this.bossCutInTimer = 0;
    this.telemetry = this.createEmptyTelemetry();

    this.weaponRig.setStance('revolver');
    this.weaponRig.resetAllAmmo();

    this.setPhase('playing');
    this.spawnWave(0);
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
    this.isTacticalSprinting = false;
    this.steadyBreathActive = false;
    this.slideTimer = 0;
    this.bulletTimeActive = false;
    this.audio.setBulletTime(false);
    if (document.pointerLockElement) {
      try {
        document.exitPointerLock();
      } catch {
        // Ignore exitPointerLock errors in restricted contexts
      }
    }
    this.setPhase('paused');
  }

  public returnToTitle(): void {
    this.keys.clear();
    this.clearProjectiles();
    this.enemyManager.clearAll();
    this.audio.setBossMusic(false);
    this.audio.setBulletTime(false);
    this.plaza.setEclipseMode(false);
    if (document.pointerLockElement) {
      try {
        document.exitPointerLock();
      } catch {
        // Ignore exitPointerLock errors in restricted contexts
      }
    }
    this.setPhase('title');
  }

  public requestPointerLock(): void {
    if (this.canvas.requestPointerLock) {
      try {
        const res = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      } catch {
        // Ignore pointer lock rejection outside direct user gesture
      }
    }
  }

  private setPhase(next: GamePhase): void {
    this.phase = next;
    this.handlers.onPhaseChange(next);
    this.emitHud();
  }

  private clearProjectiles(): void {
    for (const p of this.projectiles) {
      this.scene.remove(p.mesh);
    }
    this.projectiles.length = 0;
  }

  private pushFeed(tag: string, text: string, points: number, accent: CombatFeedItem['accent'] = 'gold'): void {
    this.handlers.onCombatFeed({
      id: this.nextFeedId++,
      tag,
      text,
      points,
      accent,
    });
  }

  private buildEndlessWave(idx: number): WaveDefinition {
    const waveNum = idx + 1;
    if (waveNum % 5 === 0) {
      return {
        title: `ENDLESS WAVE ${waveNum} · 자정의 공작부인`,
        subtitle: '레이디 신더 재강림 — 실버리움 폭발통과 패링을 총동원하라!',
        spawns: ['boss', 'duelist', 'marksman', 'sentinel'],
        bossCutIn: 'boss',
      };
    }
    if (waveNum % 3 === 0) {
      return {
        title: `ENDLESS WAVE ${waveNum} · 태엽 사냥꾼 습격`,
        subtitle: '시계태엽 사냥꾼 크로노스 & 정예 신디케이트!',
        spawns: ['huntsman', 'sentinel', 'duelist', 'marksman'],
        bossCutIn: 'huntsman',
      };
    }
    const pool: EnemyArchetype[] = ['marksman', 'duelist', 'sentinel'];
    const count = Math.min(8, 4 + Math.floor(idx * 0.7));
    const spawns: EnemyArchetype[] = [];
    for (let i = 0; i < count; i++) {
      spawns.push(pool[(i + idx) % pool.length]);
    }
    return {
      title: `ENDLESS WAVE ${waveNum} · 끝없는 야경`,
      subtitle: '실버니아의 밤은 끝나지 않는다 — 최고 스타일 랭크에 도전하라',
      spawns,
    };
  }

  private spawnWave(idx: number): void {
    this.waveIndex = idx;
    const def = this.mode === 'endless' ? this.buildEndlessWave(idx) : CAMPAIGN_WAVES[idx];
    if (!def) return;

    this.currentWaveTitle = def.title;
    this.plaza.respawnBarrels();
    this.plaza.setEclipseMode(false);
    this.showAnnouncement(def.title, def.subtitle, 3.6);
    this.pushFeed(this.mode === 'endless' ? `WAVE ${idx + 1}` : `ACT ${idx + 1}`, def.title, 0, def.bossCutIn ? 'crimson' : 'gold');

    if (def.bossCutIn) {
      this.bossCutInArchetype = def.bossCutIn;
      this.bossCutInTimer = 2.6;
      this.audio.playClocktowerBell();
      this.audio.setBossMusic(true);
    } else {
      this.audio.setBossMusic(false);
    }

    const usedIndices = new Set<number>();
    def.spawns.forEach((archetype, sIdx) => {
      let sx = 0;
      let sz = -20;
      if (archetype === 'boss' || archetype === 'huntsman') {
        sx = 0;
        sz = -18.5;
      } else {
        let pick = (sIdx * 2 + idx) % this.plaza.spawnPoints.length;
        while (usedIndices.has(pick) && usedIndices.size < this.plaza.spawnPoints.length) {
          pick = (pick + 1) % this.plaza.spawnPoints.length;
        }
        usedIndices.add(pick);
        const pt = this.plaza.spawnPoints[pick];
        sx = pt.x + (Math.random() - 0.5) * 2.2;
        sz = pt.z + (Math.random() - 0.5) * 2.2;
      }
      this.enemyManager.spawnEnemy(archetype, sx, sz);
      this.vfx.spawnSparks(
        new THREE.Vector3(sx, 1.2, sz),
        16,
        archetype === 'boss' ? 0xff7090 : archetype === 'huntsman' ? 0x56f5d8 : 0x8be2ff,
        5,
        true,
      );
    });
  }

  private showAnnouncement(title: string, sub: string, duration = 2.6): void {
    this.announcement = title;
    this.announcementSub = sub;
    this.announcementTimer = duration;
  }

  private addStyle(points: number, scoreBonus = 0): void {
    this.stylePoints = Math.min(8200, this.stylePoints + points);
    this.score += Math.round((scoreBonus || points) * this.getRankMultiplier());
    const currentRank = this.computeStyleRank().rank;
    const ranks: StyleRank[] = ['D', 'C', 'B', 'A', 'S', 'SS', 'SSS'];
    if (ranks.indexOf(currentRank) > ranks.indexOf(this.telemetry.peakRank)) {
      this.telemetry.peakRank = currentRank;
    }
  }

  private getRankMultiplier(): number {
    const r = this.computeStyleRank().rank;
    const map: Record<StyleRank, number> = { D: 1, C: 1.2, B: 1.4, A: 1.7, S: 2.0, SS: 2.5, SSS: 3.2 };
    return map[r];
  }

  private computeStyleRank(): { rank: StyleRank; progress: number } {
    let idx = 0;
    for (let i = RANK_THRESHOLDS.length - 1; i >= 0; i--) {
      if (this.stylePoints >= RANK_THRESHOLDS[i].points) {
        idx = i;
        break;
      }
    }
    const cur = RANK_THRESHOLDS[idx];
    const next = RANK_THRESHOLDS[idx + 1];
    const progress = next ? (this.stylePoints - cur.points) / (next.points - cur.points) : 1;
    return { rank: cur.rank, progress: THREE.MathUtils.clamp(progress, 0, 1) };
  }

  private emitDamageNumber(
    worldPos: THREE.Vector3,
    value: number,
    kind: FloatingDamageEvent['kind'],
    label?: string,
  ): void {
    const p = worldPos.clone().project(this.camera);
    if (p.z < -1 || p.z > 1) return;
    this.handlers.onFloatingDamage({
      id: this.nextDamageId++,
      value: Math.round(value),
      screenX: (p.x * 0.5 + 0.5) * window.innerWidth + (Math.random() - 0.5) * 28,
      screenY: (-p.y * 0.5 + 0.5) * window.innerHeight - 12,
      kind,
      label,
    });
  }

  // === DETECTIVE DEDUCTION & MONOCLE SCAN ===

  private triggerMonocleScan(): void {
    if (this.phase !== 'playing' || this.monocleCooldown > 0) return;

    this.monocleCooldown = this.maxMonocleCooldown;
    this.monocleActiveTimer = 7.0;
    this.monocleFlash = 0.85;
    this.audio.playMonocleSonar();
    this.plaza.setClueBeaconBoost(true);
    this.enemyManager.applyMonocleMarkAll(7.0);

    // Expanding luminous golden-silver Detective Scan Ring across the plaza!
    this.vfx.spawnShockwaveRing(
      this.playerPos.clone().add(new THREE.Vector3(0, -1.35, 0)),
      0xffdc78,
      26,
      0.85,
      true,
    );
    this.showAnnouncement('DETECTIVE MONOCLE SCAN', '모든 표적 약점 노출(+25%) · 은폐 단서 및 환영 분신 간파!', 2.2);
    this.pushFeed('MONOCLE', '약점 및 환영 분신 간파', 120, 'gold');
    this.addStyle(120, 100);
  }

  private tryInspectClue(): boolean {
    const nearby = this.plaza.findNearbyClue(this.playerPos);
    if (!nearby) return false;

    const clue = this.plaza.collectClue(nearby);
    this.telemetry.cluesFound++;
    this.audio.playClueDiscovered();
    this.vfx.spawnSparks(clue.position, 28, 0xffdc78, 7.5, true);
    this.vfx.spawnShockwaveRing(clue.position, 0xffdc78, 5.2, 0.5);

    if (clue.id === 'glass_slipper') {
      this.critBonusMultiplier = 1.22;
      this.activeBuffs.push('CRIT +22%');
    } else if (clue.id === 'midnight_gear') {
      this.maxDashCharges = 3;
      this.dashCharges = 3;
      this.activeBuffs.push('DASH 3');
    } else if (clue.id === 'silver_ledger') {
      this.focusRegenMultiplier = 1.45;
      this.bossDeflectBonus = 1.35;
      this.activeBuffs.push('FOCUS+ · 반사+35%');
    }

    this.hp = Math.min(this.maxHp, this.hp + 15);
    this.focus = Math.min(this.maxFocus, this.focus + 25);
    this.addStyle(350, 400);
    this.showAnnouncement(`추리 완료 · ${clue.title}`, `${clue.lore} [${clue.buffLabel}]`, 4.2);
    this.pushFeed('DEDUCTION', `${clue.title} (${clue.buffLabel})`, 400, 'gold');
    return true;
  }

  // === COMBAT ACTIONS ===

  private handlePrimaryAction(): void {
    if (this.phase !== 'playing') return;

    if (this.weaponRig.stance === 'sabre') {
      this.performQuickDrawSlash();
      return;
    }

    if (this.weaponRig.ammo <= 0 && !this.weaponRig.reloading) {
      this.audio.playDryClick();
      const res = this.weaponRig.triggerReload();
      if (res === 'started') this.audio.playCylinderSpin(4);
      return;
    }

    const res = this.weaponRig.tryFireRevolver(false);
    if (res.fired) {
      this.resolveRevolverShot(res);
    }
  }

  private detonateSilveriumBarrel(barrelId: number): void {
    const barrel = this.plaza.detonateBarrel(barrelId);
    if (!barrel) return;

    this.telemetry.barrelBlasts++;
    this.audio.playSilveriumExplosion();
    this.vfx.triggerFlash(barrel.position, 0x9cf0ff, 18, 0.22);
    this.vfx.spawnShockwaveRing(barrel.position.clone().setY(0.15), 0x8be8ff, 8.8, 0.5, true);
    this.vfx.spawnShockwaveRing(barrel.position, 0xffffff, 5.2, 0.36);
    this.vfx.spawnSparks(barrel.position, 38, 0x9ceeff, 11.5, true);
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.045);
    this.hitstopTimer = Math.max(this.hitstopTimer, 0.055);

    let hitCount = 0;
    for (const enemy of this.enemyManager.enemies) {
      if (!enemy.alive) continue;
      const dist = Math.hypot(enemy.position.x - barrel.position.x, enemy.position.z - barrel.position.z);
      if (dist > 7.4) continue;
      hitCount++;
      const falloff = THREE.MathUtils.clamp(1.15 - dist / 9, 0.45, 1.0);
      const dmg = 175 * falloff;
      const stagger = 115 * falloff;
      const outcome = this.enemyManager.applyDamage(enemy, dmg, stagger, this.getEnemyCallbacks());
      this.emitDamageNumber(enemy.position.clone().add(new THREE.Vector3(0, 1.4, 0)), dmg, 'blast', 'SILVER BLAST');
      if (outcome.killed) this.onEnemyKilled(enemy, true);
    }

    if (hitCount > 0) {
      this.addStyle(320 * hitCount, 350 * hitCount);
      this.pushFeed('SILVER BLAST', `실버리움 폭발 ×${hitCount}`, 350 * hitCount, 'silver');
    } else {
      this.pushFeed('SILVER BLAST', '실버리움 폭발통 기폭', 50, 'silver');
    }
  }

  private resolveRevolverShot(res: RevolverFireResult): void {
    this.telemetry.shotsFired++;
    this.audio.playRevolverShot(res.overcharged, res.fanning);

    this.vfx.triggerFlash(
      res.muzzleWorldPos,
      res.overcharged ? 0x8ceaff : res.hand === 'left' ? 0xffb35c : 0xffcb78,
      res.overcharged ? 10 : 7.5,
      0.065,
    );
    this.vfx.spawnSmokePuff(res.muzzleWorldPos, res.fanning ? 2 : 3, 0.24);
    this.vfx.spawnSparks(res.muzzleWorldPos, res.overcharged ? 5 : 3, res.overcharged ? 0x9ceeff : 0xffd27d, 5.2);

    const kick = res.fanning ? 0.022 : this.weaponRig.adsAmount > 0.6 ? 0.011 : 0.016;
    this.pitch = Math.min(Math.PI / 2 - 0.08, this.pitch + kick * 0.52);
    this.recoilCamPitch = Math.min(0.085, this.recoilCamPitch + kick * 1.45);
    this.recoilCamRoll += (res.hand === 'right' ? -1 : 1) * (res.fanning ? 0.022 : 0.014);
    this.yaw += (Math.random() - 0.5) * (res.fanning ? 0.014 : 0.004);
    this.shakeIntensity = Math.max(this.shakeIntensity, res.fanning ? 0.016 : 0.011);
    this.crosshairSpread = Math.min(1, this.crosshairSpread + (res.fanning ? 0.34 : 0.24));

    const spreadX = (Math.random() - 0.5) * res.spread * 2;
    const spreadY = (Math.random() - 0.5) * res.spread * 2;
    this.raycaster.setFromCamera(new THREE.Vector2(spreadX, spreadY), this.camera);
    this.raycaster.far = 95;

    const worldHits = this.raycaster.intersectObjects(this.plaza.bulletBlockMeshes, false);
    const barrelHits = this.raycaster.intersectObjects(this.plaza.getBarrelHitMeshes(), false);
    const enemyHits = this.raycaster.intersectObjects(this.enemyManager.getAllHitMeshes(), false);

    const worldDist = worldHits.length > 0 ? worldHits[0].distance : 95;
    const barrelHit = barrelHits.length > 0 && barrelHits[0].distance < worldDist ? barrelHits[0] : null;
    const enemyHit = enemyHits.length > 0 && enemyHits[0].distance < worldDist ? enemyHits[0] : null;

    const endPoint = new THREE.Vector3();

    // Check if explosive Silverium canister is closer than enemy!
    if (barrelHit && (!enemyHit || barrelHit.distance < enemyHit.distance)) {
      endPoint.copy(barrelHit.point);
      const bId = barrelHit.object.userData.barrelId as number | undefined;
      if (bId !== undefined) {
        this.telemetry.shotsHit++;
        this.detonateSilveriumBarrel(bId);
      }
    } else if (enemyHit) {
      endPoint.copy(enemyHit.point);
      const enemyId = enemyHit.object.userData.enemyId as number | undefined;
      const hitbox = enemyHit.object.userData.hitbox as 'head' | 'body' | 'core' | undefined;
      const enemy = enemyId !== undefined ? this.enemyManager.findById(enemyId) : undefined;

      if (enemy && enemy.alive) {
        this.telemetry.shotsHit++;
        const isCrit = hitbox === 'head' || hitbox === 'core';
        const monocleBonus = enemy.monocleMarkTimer > 0 ? 1.25 : 1.0;
        const baseDmg = 34;
        const isArmorHit = enemy.archetype === 'sentinel' && !isCrit && !res.overcharged;
        const armorMod = isArmorHit ? 0.62 : 1.0;
        const finalDmg =
          baseDmg *
          res.damageMultiplier *
          (isCrit ? 2.15 * this.critBonusMultiplier : 1.0) *
          armorMod *
          monocleBonus;
        const staggerDmg = (isCrit ? 34 : 15) * res.staggerMultiplier;

        const outcome = this.enemyManager.applyDamage(
          enemy,
          finalDmg,
          staggerDmg,
          this.getEnemyCallbacks(),
          hitbox ?? 'body',
        );
        // Apply directional bullet impact knockback impulse!
        const pushDir = this.raycaster.ray.direction.clone().setY(0);
        if (pushDir.lengthSq() > 0.001) {
          pushDir.normalize();
          const kbStrength = enemy.archetype === 'boss' ? 1.8 : enemy.archetype === 'sentinel' ? 2.8 : isCrit ? 6.2 : 4.2;
          enemy.knockbackVel.addScaledVector(pushDir, kbStrength * (res.overcharged ? 1.35 : 1.0));
        }

        this.focus = Math.min(this.maxFocus, this.focus + (isCrit ? 9 : 4) * this.focusRegenMultiplier);

        if (isCrit) {
          this.telemetry.headshots++;
          this.addStyle(res.overcharged ? 185 : 130, 140);
          if (outcome.killed) this.pushFeed('HEADSHOT', `${enemy.name} 정밀 사살`, 220, 'gold');
        } else {
          this.addStyle(45, 55);
        }

        const hitKind: 'normal' | 'crit' | 'kill' | 'armor' = outcome.killed
          ? 'kill'
          : isCrit
            ? 'crit'
            : isArmorHit
              ? 'armor'
              : 'normal';
        this.audio.playHitConfirm(hitKind);
        this.hitmarkerKind = hitKind;
        this.hitmarkerTimer = outcome.killed ? 0.26 : isCrit ? 0.18 : 0.14;

        this.vfx.spawnEnemyHitBurst(enemyHit.point, hitKind);
        if (res.overcharged) {
          this.vfx.spawnSparks(enemyHit.point, 10, 0x9be8ff, 8.2, true);
        }

        this.emitDamageNumber(
          enemyHit.point,
          finalDmg,
          res.overcharged ? 'silver' : isCrit ? 'crit' : 'normal',
          enemy.isMirage ? 'MIRAGE' : isArmorHit ? 'ARMOR' : isCrit ? (hitbox === 'core' ? 'CORE' : 'CRIT') : undefined,
        );

        if (outcome.newlyStaggered) {
          this.audio.playActiveReloadChime(true);
          this.vfx.spawnShockwaveRing(enemy.position.clone().add(new THREE.Vector3(0, 1.3, 0)), 0x9be8ff, 3.6, 0.35);
          this.showAnnouncement('STAGGER BREAK', '[E] 고속 발도 처형 가능!', 1.5);
        }

        if (outcome.killed) {
          this.onEnemyKilled(enemy, isCrit);
        }
      }
    } else if (worldHits.length > 0) {
      const wh = worldHits[0];
      endPoint.copy(wh.point);
      const worldNormal = new THREE.Vector3(0, 1, 0);
      if (wh.face) {
        const normalMat = new THREE.Matrix3().getNormalMatrix(wh.object.matrixWorld);
        worldNormal.copy(wh.face.normal).applyMatrix3(normalMat).normalize();
      } else {
        worldNormal.copy(this.raycaster.ray.direction).negate();
      }
      const isWaterFloor = worldNormal.y > 0.72 && endPoint.y < 0.3;
      this.vfx.spawnImpactDecal(endPoint, worldNormal, isWaterFloor, res.overcharged);
    } else {
      endPoint.copy(this.raycaster.ray.origin).addScaledVector(this.raycaster.ray.direction, 75);
    }

    const tracerColor = res.overcharged ? 0x98eeff : res.hand === 'left' ? 0xffb35c : 0xffd584;
    this.vfx.spawnBulletTracer(res.muzzleWorldPos, endPoint, tracerColor, res.overcharged ? 0.032 : 0.02);
  }

  private spawnSabreCrescentWave(lookDir: THREE.Vector3): void {
    this.audio.playBladeWave();
    const startPos = this.camera.position.clone().addScaledVector(lookDir, 1.5).add(new THREE.Vector3(0, -0.1, 0));

    const waveGroup = new THREE.Group();
    waveGroup.position.copy(startPos);

    const crescentGeo = new THREE.RingGeometry(0.95, 1.45, 24, 1, -Math.PI * 0.36, Math.PI * 0.72);
    const waveMat = new THREE.MeshBasicMaterial({
      color: 0xa6f4ff,
      transparent: true,
      opacity: 0.94,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const crescent = new THREE.Mesh(crescentGeo, waveMat);
    crescent.rotation.x = Math.PI / 2;
    waveGroup.add(crescent);
    waveGroup.lookAt(startPos.clone().add(lookDir));
    this.scene.add(waveGroup);

    this.projectiles.push({
      mesh: waveGroup,
      position: waveGroup.position,
      velocity: lookDir.clone().multiplyScalar(32),
      fromPlayer: true,
      deflected: false,
      piercing: true,
      hitIds: new Set<number>(),
      damage: 88,
      staggerDamage: 65,
      parryable: false,
      life: 1.15,
      ownerId: 0,
      color: 0xa6f4ff,
    });

    this.pushFeed('CRESCENT WAVE', '3단 검기 해방!', 180, 'silver');
  }

  private performQuickDrawSlash(): void {
    if (this.phase !== 'playing') return;

    const lookDir = new THREE.Vector3();
    this.camera.getWorldDirection(lookDir);
    const execTarget = this.enemyManager.findBestExecutionTarget(this.playerPos, lookDir);

    if (execTarget) {
      this.performExecutionFinisher(execTarget);
      return;
    }

    // If standing directly beside a Detective Clue and not attacking an enemy right in front, inspect it!
    const nearbyClue = this.plaza.findNearbyClue(this.playerPos);
    if (nearbyClue && this.weaponRig.stance !== 'sabre') {
      const hasCloseEnemy = this.enemyManager.enemies.some(
        (e) => e.alive && e.position.distanceTo(this.playerPos) < 4.4,
      );
      if (!hasCloseEnemy && this.tryInspectClue()) return;
    }

    const slashRes = this.weaponRig.triggerQuickSlash();
    if (!slashRes.triggered) return;

    if (slashRes.isCrescentWave) {
      this.spawnSabreCrescentWave(lookDir);
    } else {
      this.audio.playSabreSlash(false);
    }

    const arcPos = this.camera.position.clone().addScaledVector(lookDir, 1.35).add(new THREE.Vector3(0, -0.15, 0));
    this.vfx.spawnSlashArc(
      arcPos,
      this.camera.quaternion,
      slashRes.isCrescentWave ? 0 : slashRes.comboStep === 1 ? 0.45 : -0.45,
      slashRes.isCrescentWave ? 0xc4f8ff : 0x9de8ff,
      slashRes.isCrescentWave ? 2.1 : 1.55,
    );

    let hitAny = false;
    for (const enemy of this.enemyManager.enemies) {
      if (!enemy.alive) continue;
      const toEnemy = new THREE.Vector3().subVectors(enemy.position, this.playerPos);
      toEnemy.y = 0;
      const dist = toEnemy.length();
      if (dist > 4.45) continue;

      const horizLook = new THREE.Vector3(lookDir.x, 0, lookDir.z).normalize();
      if (dist > 0.3 && toEnemy.clone().normalize().dot(horizLook) < 0.36) continue;

      hitAny = true;
      const dmg = slashRes.isCrescentWave ? 82 : this.weaponRig.stance === 'sabre' ? 56 : 48;
      const stagger = slashRes.isCrescentWave ? 58 : 38;
      const outcome = this.enemyManager.applyDamage(enemy, dmg, stagger, this.getEnemyCallbacks());
      const hitPos = enemy.position.clone().add(new THREE.Vector3(0, 1.3, 0));

      this.vfx.spawnSparks(hitPos, 12, 0x9ee8ff, 7, true);
      this.emitDamageNumber(hitPos, dmg, 'silver', slashRes.isCrescentWave ? 'CRESCENT' : 'SLASH');
      this.focus = Math.min(this.maxFocus, this.focus + 10 * this.focusRegenMultiplier);
      this.addStyle(slashRes.isCrescentWave ? 180 : 110, 120);

      if (outcome.newlyStaggered) {
        this.audio.playActiveReloadChime(true);
        this.showAnnouncement('STAGGER BREAK', '[E] 고속 발도 처형!', 1.4);
      }
      if (outcome.killed) {
        this.onEnemyKilled(enemy, false);
      }
    }

    if (hitAny) {
      this.audio.playHitConfirm(true);
      this.hitmarkerKind = 'crit';
      this.hitmarkerTimer = 0.16;
      this.hitstopTimer = Math.max(this.hitstopTimer, 0.04);
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.016);
    }
  }

  private performExecutionFinisher(target: EnemyEntity): void {
    this.weaponRig.triggerExecutionVisual();
    this.audio.playExecutionBoom();
    this.telemetry.executions++;

    const toPlayer = new THREE.Vector3().subVectors(this.playerPos, target.position);
    toPlayer.y = 0;
    if (toPlayer.lengthSq() < 0.01) toPlayer.set(0, 0, 1);
    toPlayer.normalize();
    this.executeLungeTarget.copy(target.position).addScaledVector(toPlayer, 2.2);
    this.executeLungeTarget.y = this.playerPos.y;
    this.executeLungeTimer = 0.22;

    const centerPos = target.position.clone().add(new THREE.Vector3(0, 1.35, 0));
    this.vfx.spawnSlashArc(centerPos, this.camera.quaternion, 0.65, 0x9ceeff, 2.45);
    this.vfx.spawnSlashArc(centerPos, this.camera.quaternion, -0.65, 0xffd97a, 2.45);
    this.vfx.spawnShockwaveRing(centerPos, 0x9ceeff, 6.2, 0.44);
    this.vfx.spawnSparks(centerPos, 32, 0xa8ecff, 10.5, true);
    this.vfx.triggerFlash(centerPos, 0xa8ecff, 15, 0.18);

    this.hp = Math.min(this.maxHp, this.hp + 22);
    this.focus = Math.min(this.maxFocus, this.focus + 35);
    this.weaponRig.instantSilverReload();

    this.executeFlash = 0.9;
    this.hitstopTimer = 0.115;
    this.shakeIntensity = 0.042;
    this.hitmarkerKind = 'kill';
    this.hitmarkerTimer = 0.3;

    const execDmg = target.archetype === 'boss' || target.archetype === 'huntsman' ? 350 : target.maxHp * 2;
    target.staggered = false;
    target.stagger = 0;

    const outcome = this.enemyManager.applyDamage(target, execDmg, 0, this.getEnemyCallbacks());
    this.emitDamageNumber(centerPos, execDmg, 'execute', 'SILVER EXECUTION');
    this.addStyle(520, 650);
    this.showAnnouncement('SILVER EXECUTION', '체력 회복 · 모든 리볼버 은탄 자동 장전!', 1.7);
    this.pushFeed('EXECUTION', `${target.name} 고속 발도 처형`, 650, 'crimson');

    this.awardMedal('SILVER EXECUTION', '고속 발도 처형', 'crimson');

    if (outcome.killed) {
      this.onEnemyKilled(target, true, true);
    }
  }

  private awardMedal(title: string, subtitle: string, accent: CombatMedal['accent'] = 'gold'): void {
    this.activeMedal = {
      id: this.nextMedalId++,
      title,
      subtitle,
      accent,
    };
    this.activeMedalTimer = 2.35;
    this.audio.playMedalChime();
  }

  private tryStartTacticalSlide(): boolean {
    if (!this.isGrounded || this.slideTimer > 0 || this.slideCooldown > 0) return false;
    const horizSpd = Math.hypot(this.playerVel.x, this.playerVel.z);
    if (!this.isTacticalSprinting && this.dashActiveTimer <= 0 && horizSpd < 6.8) return false;

    const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const dir = new THREE.Vector3(this.playerVel.x, 0, this.playerVel.z);
    if (dir.lengthSq() < 0.25) dir.copy(forward);
    else dir.normalize();

    this.slideDir.copy(dir);
    this.slideTimer = this.slideDuration;
    this.slideCooldown = 0.72;
    this.slideSprayAccum = 0;
    this.dashActiveTimer = 0;
    this.weaponRig.aiming = false;
    this.weaponRig.cancelInspect();
    this.audio.playSlide();
    this.vfx.spawnWaterSplash(new THREE.Vector3(this.playerPos.x, 0.04, this.playerPos.z), 1.2);
    this.cameraLandVel -= 1.35;
    return true;
  }

  private performQuickParry(): void {
    if (this.phase !== 'playing') return;
    if (!this.weaponRig.triggerQuickParry()) return;
    this.audio.playSabreSlash(false);
  }

  private performDash(): void {
    if (this.phase !== 'playing' || this.dashCharges <= 0 || this.dashActiveTimer > 0) return;

    this.dashCharges--;
    this.dashActiveTimer = 0.18;
    this.slideTimer = 0;
    this.crouchToggled = false;
    this.audio.playDash();

    const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const dir = new THREE.Vector3();

    if (this.keys.has('KeyW')) dir.add(forward);
    if (this.keys.has('KeyS')) dir.sub(forward);
    if (this.keys.has('KeyD')) dir.add(right);
    if (this.keys.has('KeyA')) dir.sub(right);
    if (dir.lengthSq() < 0.01) dir.copy(forward);
    this.dashDir.copy(dir.normalize());

    this.vfx.spawnSparks(this.playerPos.clone().add(new THREE.Vector3(0, -0.4, 0)), 8, 0x9ceeff, 4, true);
  }

  private toggleBulletTime(): void {
    if (this.phase !== 'playing') return;
    if (!this.bulletTimeActive) {
      if (this.focus < 18) return;
      this.bulletTimeActive = true;
      this.audio.setBulletTime(true);
      this.audio.playActiveReloadChime(true);
      this.showAnnouncement('SILVERIUM RESONANCE', '시간 감속 · 약점 포착 모드', 1.3);
    } else {
      this.bulletTimeActive = false;
      this.audio.setBulletTime(false);
    }
  }

  private onEnemyKilled(enemy: EnemyEntity, dramatic: boolean, fromExecution = false): void {
    if (enemy.isMirage) {
      const mPos = enemy.position.clone().add(new THREE.Vector3(0, 1.3, 0));
      this.vfx.spawnSparks(mPos, 24, 0x9be8ff, 9, true);
      this.vfx.spawnShockwaveRing(mPos, 0x9be8ff, 4.5, 0.35);
      this.pushFeed('MIRAGE SHATTER', '환영 분신 분쇄!', 150, 'silver');
      this.addStyle(150, 150);
      return;
    }

    this.telemetry.kills++;
    this.multiKillCount = this.multiKillWindowTimer > 0 ? this.multiKillCount + 1 : 1;
    this.multiKillWindowTimer = 4.0;

    // CoD Multi-Kill & Stylish Tactical Medals!
    if (this.multiKillCount >= 4) {
      this.awardMedal('QUAD FEED', `연속 ${this.multiKillCount}명 처치 · 무자비한 숙청`, 'crimson');
      this.addStyle(420, 500);
    } else if (this.multiKillCount === 3) {
      this.awardMedal('TRIPLE KILL', '트리플 킬 · 은빛 연쇄 사살', 'gold');
      this.addStyle(260, 320);
    } else if (this.multiKillCount === 2) {
      this.awardMedal('DOUBLE KILL', '더블 킬 · 신속한 연속 제압', 'gold');
      this.addStyle(150, 180);
    } else if (!fromExecution) {
      if (this.slideTimer > 0) {
        this.awardMedal('SLIDE KILL', '택티컬 슬라이드 사격 처치', 'silver');
        this.pushFeed('SLIDE KILL', `${enemy.name} 슬라이드 킬!`, 250, 'silver');
        this.addStyle(190, 250);
      } else if (dramatic) {
        this.awardMedal('HEADSHOT', '정밀 급소 사살', 'gold');
      }
    }

    const deathPos = enemy.position.clone().add(new THREE.Vector3(0, 1.25, 0));
    this.vfx.spawnSparks(
      deathPos,
      dramatic ? 30 : 18,
      enemy.archetype === 'boss' ? 0xff7090 : enemy.archetype === 'huntsman' ? 0x56f5d8 : 0x9be8ff,
      9,
      true,
    );
    this.vfx.spawnShockwaveRing(
      deathPos,
      enemy.archetype === 'boss' ? 0xff7090 : 0x9be8ff,
      enemy.archetype === 'boss' ? 9 : 4.2,
      0.42,
    );
    this.addStyle(
      enemy.archetype === 'boss' ? 1800 : enemy.archetype === 'huntsman' ? 950 : 240,
      enemy.archetype === 'boss' ? 2500 : enemy.archetype === 'huntsman' ? 1200 : 300,
    );

    if (dramatic) {
      this.hitstopTimer = Math.max(this.hitstopTimer, 0.065);
    }

    if (this.enemyManager.getAliveCount() === 0) {
      if (this.mode === 'campaign' && this.waveIndex >= CAMPAIGN_WAVES.length - 1) {
        this.audio.playClocktowerBell();
        this.audio.setBossMusic(false);
        this.bulletTimeActive = false;
        this.audio.setBulletTime(false);
        this.showAnnouncement('CASE CLOSED · 실버니아 해방', '유리구두의 공작부인을 제압했습니다', 3.5);
        setTimeout(() => {
          if (!this.disposed && this.phase === 'playing') {
            if (document.pointerLockElement === this.canvas) {
              document.exitPointerLock();
            }
            this.setPhase('victory');
          }
        }, 1600);
      } else {
        this.waveTransitionTimer = 2.6;
        this.hp = Math.min(this.maxHp, this.hp + 24);
        this.showAnnouncement('AREA SECURED', '다음 신디케이트 파상 공세가 다가옵니다... (+24 HP · 폭발통 보충)', 2.4);
      }
    }
  }

  private getEnemyCallbacks() {
    return {
      onFireProjectile: (proj: ProjectileData) => {
        this.projectiles.push(proj);
        this.audio.playEnemyShot();
      },
      onMeleeStrike: (enemy: EnemyEntity, damage: number, range: number, parryable: boolean) => {
        const dist = Math.hypot(enemy.position.x - this.playerPos.x, enemy.position.z - this.playerPos.z);
        if (dist > range + 0.45) return;

        if (this.dashActiveTimer > 0) {
          this.addStyle(140, 120);
          this.showAnnouncement('SILVER EVADE', '완벽 회피!', 0.9);
          return;
        }

        if (parryable && this.weaponRig.parryActiveTimer > 0) {
          this.onSuccessfulParry(enemy, enemy.position.clone().add(new THREE.Vector3(0, 1.35, 0)), false);
          return;
        }

        this.damagePlayer(damage, enemy.position);
      },
      onShockwaveSlam: (pos: THREE.Vector3, radius: number, damage: number) => {
        this.vfx.spawnShockwaveRing(pos.clone().add(new THREE.Vector3(0, 0.14, 0)), 0x72d6ff, radius * 1.15, 0.42, true);
        this.vfx.spawnSparks(pos.clone().add(new THREE.Vector3(0, 0.4, 0)), 18, 0x72d6ff, 8);
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.032);
        const dist = Math.hypot(pos.x - this.playerPos.x, pos.z - this.playerPos.z);
        if (dist <= radius && this.playerPos.y < 2.25 && this.dashActiveTimer <= 0) {
          if (this.weaponRig.parryActiveTimer > 0) {
            const sentinel = this.enemyManager.enemies.find((e) => e.alive && e.position.distanceTo(pos) < 1.2);
            if (sentinel) this.onSuccessfulParry(sentinel, pos.clone().add(new THREE.Vector3(0, 1.2, 0)), false);
          } else {
            this.damagePlayer(damage, pos);
          }
        }
      },
      onBossPhaseTwo: (boss: EnemyEntity) => {
        this.plaza.setEclipseMode(true);
        this.audio.playClocktowerBell();
        this.vfx.spawnShockwaveRing(boss.position.clone().add(new THREE.Vector3(0, 1.4, 0)), 0xff6284, 12, 0.7);
        this.vfx.spawnSparks(boss.position.clone().add(new THREE.Vector3(0, 1.6, 0)), 40, 0xff7090, 11, true);
        this.shakeIntensity = 0.05;
        this.showAnnouncement('PHASE II · 자정의 월식과 환영 분신', '[V] 탐정 모노클 스캔으로 진짜 레이디 신더를 간파하세요!', 3.6);
        this.pushFeed('PHASE II', '수정 환영 분신 소환!', 0, 'crimson');
      },
      onEnemyTeleportVfx: (pos: THREE.Vector3) => {
        this.vfx.spawnSparks(pos, 18, 0x9ceeff, 6.5, true);
        this.vfx.spawnShockwaveRing(pos, 0xff7090, 3.2, 0.35);
      },
      onEnemyMuzzleVfx: (pos: THREE.Vector3, color: number) => {
        this.vfx.spawnMuzzleBurst(pos, color);
      },
      onEnemyDamageSpark: (pos: THREE.Vector3, color: number) => {
        this.vfx.spawnSparks(pos, 5, color, 4.4, false);
        this.vfx.spawnSmokePuff(pos, 1, 0.2, 0x384252);
      },
    };
  }

  private onSuccessfulParry(attacker: EnemyEntity | undefined, vfxPos: THREE.Vector3, wasBullet: boolean): void {
    this.telemetry.parries++;
    this.weaponRig.onParrySuccess();
    this.audio.playParryClang();
    this.parryFlash = 0.85;
    this.hitstopTimer = 0.088;
    this.shakeIntensity = 0.028;
    this.focus = Math.min(this.maxFocus, this.focus + 28 * this.focusRegenMultiplier);
    this.addStyle(wasBullet ? 360 : 320, 400);

    this.vfx.spawnShockwaveRing(vfxPos, 0xffdc78, 4.4, 0.36);
    this.vfx.spawnSparks(vfxPos, 24, 0xffe488, 10, true);
    this.vfx.triggerFlash(vfxPos, 0xffe89a, 14, 0.14);

    if (attacker && !wasBullet) {
      this.enemyManager.forceParryStagger(attacker);
      this.emitDamageNumber(vfxPos, 0, 'parry', 'PARRY BREAK');
      this.showAnnouncement('PERFECT PARRY!', '[E] 고속 발도 처형 찬스!', 1.5);
      this.pushFeed('PARRY BREAK', `${attacker.name} 돌진 반격`, 400, 'gold');
      this.awardMedal('PARRY BREAK', '완벽한 검격 반격', 'gold');
    } else {
      this.emitDamageNumber(vfxPos, 0, 'parry', 'BULLET DEFLECT');
      this.showAnnouncement('BULLET DEFLECT!', '탄환을 완벽하게 튕겨냈습니다!', 1.2);
      this.pushFeed('DEFLECT', '적 탄환 반사!', 400, 'gold');
      this.awardMedal('PARRY DEFLECT', '탄환 완전 반사', 'silver');
    }
  }

  private damagePlayer(amount: number, sourcePos?: THREE.Vector3): void {
    if (this.phase !== 'playing' || this.executeLungeTimer > 0) return;
    this.hp = Math.max(0, this.hp - amount);
    this.damageFlash = 0.85;
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.032);
    this.stylePoints = Math.max(0, this.stylePoints - 350);
    this.audio.playPlayerHurt();

    // Compute CoD directional damage arc angle relative to player's facing direction!
    if (sourcePos) {
      const dx = sourcePos.x - this.playerPos.x;
      const dz = sourcePos.z - this.playerPos.z;
      const fwdX = -Math.sin(this.yaw);
      const fwdZ = -Math.cos(this.yaw);
      const rightX = Math.cos(this.yaw);
      const rightZ = -Math.sin(this.yaw);
      const forwardDot = dx * fwdX + dz * fwdZ;
      const rightDot = dx * rightX + dz * rightZ;
      const angleDeg = (Math.atan2(rightDot, forwardDot) * 180) / Math.PI;
      this.damageIndicators.push({
        id: this.nextDamageArcId++,
        angleDeg,
        alpha: 1.0,
      });
      if (this.damageIndicators.length > 5) {
        this.damageIndicators.shift();
      }
    }

    if (this.hp <= 0) {
      this.bulletTimeActive = false;
      this.audio.setBulletTime(false);
      this.audio.setBossMusic(false);
      if (document.pointerLockElement === this.canvas) {
        document.exitPointerLock();
      }
      this.setPhase('defeat');
    }
  }

  // === UPDATE LOOP ===

  private updateProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
        continue;
      }

      p.position.addScaledVector(p.velocity, dt);
      p.mesh.position.copy(p.position);

      if (
        Math.abs(p.position.x) > this.plaza.arenaHalfSize + 1 ||
        Math.abs(p.position.z) > this.plaza.arenaHalfSize + 1 ||
        p.position.y < 0.05
      ) {
        this.vfx.spawnSparks(p.position, 4, p.color, 4);
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
        continue;
      }

      // Solid obstacle collision (piercing Sabre Waves slice over low cover!)
      if (!p.piercing) {
        let hitCover = false;
        for (const b of this.plaza.boxColliders) {
          if (
            b.blocksBullets &&
            p.position.x >= b.minX &&
            p.position.x <= b.maxX &&
            p.position.z >= b.minZ &&
            p.position.z <= b.maxZ &&
            p.position.y >= b.minY &&
            p.position.y <= b.maxY
          ) {
            hitCover = true;
            break;
          }
        }
        if (!hitCover) {
          for (const c of this.plaza.cylinderColliders) {
            if (c.blocksBullets && p.position.y <= c.maxY) {
              const dSq = (p.position.x - c.x) ** 2 + (p.position.z - c.z) ** 2;
              if (dSq < c.radius * c.radius) {
                hitCover = true;
                break;
              }
            }
          }
        }
        if (hitCover) {
          this.vfx.spawnSparks(p.position, 6, p.color, 5);
          this.scene.remove(p.mesh);
          this.projectiles.splice(i, 1);
          continue;
        }
      }

      if (!p.fromPlayer) {
        const distToPlayer = p.position.distanceTo(this.playerPos);

        if (p.parryable && this.weaponRig.parryActiveTimer > 0 && distToPlayer < 3.25) {
          p.fromPlayer = true;
          p.deflected = true;
          const owner = this.enemyManager.findById(p.ownerId);
          const isBossOwner = owner?.archetype === 'boss' || owner?.archetype === 'huntsman';
          p.damage = Math.round(120 * (isBossOwner ? this.bossDeflectBonus : 1.0));
          p.staggerDamage = 90;
          p.life = 3.0;
          p.color = 0xfff099;

          const reflectDir = new THREE.Vector3();
          if (owner && owner.alive) {
            reflectDir.subVectors(owner.position.clone().add(new THREE.Vector3(0, 1.45, 0)), p.position).normalize();
          } else {
            this.camera.getWorldDirection(reflectDir);
          }
          p.velocity.copy(reflectDir).multiplyScalar(54);
          p.mesh.lookAt(p.position.clone().add(reflectDir));

          this.onSuccessfulParry(owner, p.position.clone(), true);
          this.vfx.spawnBulletTracer(p.position.clone(), p.position.clone().addScaledVector(reflectDir, 6), 0xfff099, 0.045);
          continue;
        }

        if (distToPlayer < 0.72) {
          if (this.dashActiveTimer <= 0) {
            const owner = this.enemyManager.findById(p.ownerId);
            const sourcePos = owner?.position ?? p.position.clone().sub(p.velocity);
            this.damagePlayer(p.damage, sourcePos);
          }
          this.scene.remove(p.mesh);
          this.projectiles.splice(i, 1);
          continue;
        }
      } else {
        // Check Silverium canister detonation by piercing Sabre Crescent Wave
        for (const barrel of this.plaza.barrels) {
          if (barrel.active && p.position.distanceTo(barrel.position) < 1.55) {
            this.detonateSilveriumBarrel(barrel.id);
          }
        }

        // Player deflected bolt OR piercing Sabre Crescent Wave hitting enemies
        let consumed = false;
        for (const e of this.enemyManager.enemies) {
          if (!e.alive) continue;
          if (p.hitIds?.has(e.id)) continue;

          const center = e.position.clone().add(new THREE.Vector3(0, e.height * 0.58, 0));
          const hitRad = p.piercing ? e.radius + 1.15 : e.radius + 0.58;
          if (p.position.distanceTo(center) < hitRad) {
            p.hitIds?.add(e.id);
            const outcome = this.enemyManager.applyDamage(e, p.damage, p.staggerDamage, this.getEnemyCallbacks());
            this.vfx.spawnSparks(p.position, 18, p.color, 9, true);
            this.vfx.spawnShockwaveRing(p.position, p.color, 3.8, 0.35);
            this.emitDamageNumber(
              p.position,
              p.damage,
              p.deflected ? 'parry' : 'silver',
              p.deflected ? 'COUNTER' : 'WAVE',
            );
            this.audio.playHitConfirm(outcome.killed ? 'kill' : 'crit');
            this.hitmarkerKind = outcome.killed ? 'kill' : 'crit';
            this.hitmarkerTimer = 0.22;
            if (outcome.killed) this.onEnemyKilled(e, true);

            if (!p.piercing) {
              consumed = true;
              break;
            }
          }
        }
        if (consumed) {
          this.scene.remove(p.mesh);
          this.projectiles.splice(i, 1);
        }
      }
    }
  }

  private updatePlayerMovement(dt: number): number {
    if (this.executeLungeTimer > 0) {
      this.executeLungeTimer = Math.max(0, this.executeLungeTimer - dt);
      this.playerPos.lerp(this.executeLungeTarget, Math.min(1, dt * 16));
      this.plaza.resolveCircleCollision(this.playerPos, 0.55);
      return 1;
    }

    if (this.slideCooldown > 0) this.slideCooldown = Math.max(0, this.slideCooldown - dt);

    if (this.dashCharges < this.maxDashCharges) {
      this.dashRechargeTimer += dt;
      if (this.dashRechargeTimer >= this.dashRechargeDuration) {
        this.dashRechargeTimer = 0;
        this.dashCharges++;
      }
    } else {
      this.dashRechargeTimer = 0;
    }

    const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const wish = new THREE.Vector3();

    let strafeInput = 0;
    const pressingForward = this.keys.has('KeyW');
    if (pressingForward) wish.add(forward);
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

    // CoD ADS Steady Breath (Shift while ADS locks sight sway & adds focus zoom!)
    const nextSteadyBreath = holdingShift && this.weaponRig.aiming && this.weaponRig.adsAmount > 0.55;
    if (nextSteadyBreath && !this.steadyBreathActive) {
      this.audio.playBreathSteady();
    }
    this.steadyBreathActive = nextSteadyBreath;

    // CoD Tactical Slide state
    const isSliding = this.slideTimer > 0;
    if (isSliding) {
      this.slideTimer = Math.max(0, this.slideTimer - dt);
      const slideProgress = 1 - this.slideTimer / this.slideDuration;
      const slideSpeed = THREE.MathUtils.lerp(16.2, 5.4, Math.pow(slideProgress, 1.35));
      this.playerVel.x = this.slideDir.x * slideSpeed;
      this.playerVel.z = this.slideDir.z * slideSpeed;

      // Wet cobblestone boot-spray particles fanning out beside the sliding boots!
      this.slideSprayAccum += dt;
      if (this.slideSprayAccum >= 0.085) {
        this.slideSprayAccum = 0;
        this.vfx.spawnWaterSplash(
          new THREE.Vector3(
            this.playerPos.x - this.slideDir.x * 0.45 + right.x * 0.28,
            0.04,
            this.playerPos.z - this.slideDir.z * 0.45 + right.z * 0.28,
          ),
          0.52,
        );
      }
    }

    this.isCrouching = this.slideTimer <= 0 && (holdingCtrl || this.crouchToggled);
    this.isTacticalSprinting =
      holdingShift &&
      pressingForward &&
      this.isGrounded &&
      this.slideTimer <= 0 &&
      !this.isCrouching &&
      !this.weaponRig.aiming &&
      !this.weaponRig.reloading &&
      !this.weaponRig.fanning;

    if (this.dashActiveTimer > 0) {
      this.dashActiveTimer = Math.max(0, this.dashActiveTimer - dt);
      this.playerVel.x = this.dashDir.x * 23.5;
      this.playerVel.z = this.dashDir.z * 23.5;
    } else if (this.slideTimer <= 0) {
      const baseSpeed =
        this.weaponRig.adsAmount > 0.5
          ? 5.5
          : this.weaponRig.stance === 'sabre'
            ? 10.0
            : this.weaponRig.stance === 'dual'
              ? 9.4
              : 8.8;
      const moveSpeed = this.isCrouching
        ? baseSpeed * 0.58
        : this.isTacticalSprinting
          ? baseSpeed * 1.34
          : baseSpeed;
      const accel = this.isGrounded ? 15 : 5;
      this.playerVel.x = THREE.MathUtils.lerp(this.playerVel.x, wish.x * moveSpeed, Math.min(1, dt * accel));
      this.playerVel.z = THREE.MathUtils.lerp(this.playerVel.z, wish.z * moveSpeed, Math.min(1, dt * accel));
    }

    // Smooth eye height transitions (Standing 1.72m / Crouch 1.12m / Tactical Slide 0.94m)
    const desiredEyeHeight = this.slideTimer > 0 ? 0.94 : this.isCrouching ? 1.12 : 1.72;
    this.eyeHeight = THREE.MathUtils.lerp(this.eyeHeight, desiredEyeHeight, Math.min(1, dt * 14));

    const wasGrounded = this.isGrounded;
    if (this.keys.has('Space') && this.isGrounded) {
      if (this.slideTimer > 0) {
        // CoD Slide-Cancel Hop! Instantly cancels slide with forward momentum burst!
        this.slideTimer = 0;
        this.crouchToggled = false;
        this.isCrouching = false;
        this.playerVel.x = this.slideDir.x * 12.2;
        this.playerVel.z = this.slideDir.z * 12.2;
        this.playerVel.y = 7.7;
      } else {
        this.crouchToggled = false;
        this.playerVel.y = 7.4;
      }
      this.isGrounded = false;
      this.weaponRig.triggerLandImpulse(-0.028);
    }

    const prevVelY = this.playerVel.y;
    if (this.isGrounded) {
      this.playerPos.x += this.playerVel.x * dt;
      this.playerPos.z += this.playerVel.z * dt;
      this.playerPos.y = this.eyeHeight;
      this.playerVel.y = 0;
    } else {
      this.playerVel.y -= 21 * dt;
      this.playerPos.addScaledVector(this.playerVel, dt);
      if (this.playerPos.y <= this.eyeHeight) {
        this.playerPos.y = this.eyeHeight;
        this.playerVel.y = 0;
        this.isGrounded = true;
        if (!wasGrounded && prevVelY < -3.0) {
          const impact = Math.min(1, Math.abs(prevVelY) / 11);
          this.cameraLandVel -= impact * 2.2;
          this.weaponRig.triggerLandImpulse(0.048 * impact);
          this.audio.playFootstep(true, false);
        }
      }
    }

    // Feed CoD Tactical Pose State, strafe bank, slide camera cant roll & air inertia into WeaponRig!
    this.weaponRig.setTacticalState({
      sprinting: this.isTacticalSprinting,
      crouching: this.isCrouching,
      sliding: this.slideTimer > 0,
      steadyBreath: this.steadyBreathActive,
    });

    const dashBank = this.dashActiveTimer > 0 ? this.dashDir.dot(right) * 2.4 : 0;
    const slideCant = this.slideTimer > 0 ? 0.165 : 0; // Authentic CoD ~9.5-deg tactical slide camera cant!
    const targetRoll = -(strafeInput + dashBank) * 0.036 * (1 - this.weaponRig.adsAmount * 0.65) - slideCant;
    this.cameraRoll = THREE.MathUtils.lerp(this.cameraRoll, targetRoll, Math.min(1, dt * 11));
    this.weaponRig.setMovementMotion(strafeInput + dashBank * 0.5, this.playerVel.y);

    // Critically-damped landing suspension spring on camera height
    this.cameraLandVel += (-120 * this.cameraLandOffset - 16 * this.cameraLandVel) * dt;
    this.cameraLandOffset = THREE.MathUtils.clamp(this.cameraLandOffset + this.cameraLandVel * dt, -0.16, 0.08);

    const lookSpeed = 1.95 * dt;
    if (this.keys.has('ArrowLeft')) this.yaw += lookSpeed;
    if (this.keys.has('ArrowRight')) this.yaw -= lookSpeed;
    if (this.keys.has('ArrowUp')) this.pitch = Math.min(Math.PI / 2 - 0.08, this.pitch + lookSpeed * 0.75);
    if (this.keys.has('ArrowDown')) this.pitch = Math.max(-Math.PI / 2 + 0.08, this.pitch - lookSpeed * 0.75);

    this.plaza.resolveCircleCollision(this.playerPos, 0.55);

    return Math.min(1.35, Math.hypot(this.playerVel.x, this.playerVel.z) / 8.8);
  }

  private loop = (now: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);

    const rawDt = Math.min(0.05, (now - this.lastFrameTime) / 1000);
    this.lastFrameTime = now;
    this.elapsed += rawDt;
    updateStylizedShaderTime(this.elapsed);

    this.fpsAccum += rawDt;
    this.fpsFrames++;
    if (this.fpsAccum >= 0.4) {
      this.fps = Math.round(this.fpsFrames / this.fpsAccum);
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }

    this.damageFlash = Math.max(0, this.damageFlash - rawDt * 2.2);
    this.parryFlash = Math.max(0, this.parryFlash - rawDt * 2.8);
    this.executeFlash = Math.max(0, this.executeFlash - rawDt * 2.1);
    this.monocleFlash = Math.max(0, this.monocleFlash - rawDt * 1.6);
    this.bulletTimeLerp = THREE.MathUtils.lerp(
      this.bulletTimeLerp,
      this.bulletTimeActive ? 1 : 0,
      Math.min(1, rawDt * 9),
    );
    this.monocleLerp = THREE.MathUtils.lerp(
      this.monocleLerp,
      this.monocleActiveTimer > 0 ? 1 : 0,
      Math.min(1, rawDt * 8),
    );
    this.hitmarkerTimer = Math.max(0, this.hitmarkerTimer - rawDt);
    this.announcementTimer = Math.max(0, this.announcementTimer - rawDt);
    this.bossCutInTimer = Math.max(0, this.bossCutInTimer - rawDt);
    this.shakeIntensity = Math.max(0, this.shakeIntensity - rawDt * 0.14);
    this.recoilCamPitch = THREE.MathUtils.lerp(this.recoilCamPitch, 0, Math.min(1, rawDt * 13));
    this.recoilCamRoll = THREE.MathUtils.lerp(this.recoilCamRoll, 0, Math.min(1, rawDt * 14));

    if (this.multiKillWindowTimer > 0) {
      this.multiKillWindowTimer = Math.max(0, this.multiKillWindowTimer - rawDt);
      if (this.multiKillWindowTimer === 0) this.multiKillCount = 0;
    }
    if (this.activeMedalTimer > 0) {
      this.activeMedalTimer = Math.max(0, this.activeMedalTimer - rawDt);
      if (this.activeMedalTimer === 0) this.activeMedal = null;
    }
    for (let i = this.damageIndicators.length - 1; i >= 0; i--) {
      this.damageIndicators[i].alpha -= rawDt * 1.15;
      if (this.damageIndicators[i].alpha <= 0) {
        this.damageIndicators.splice(i, 1);
      }
    }

    if (this.phase === 'playing') {
      this.telemetry.elapsedSeconds += rawDt;
      this.audio.update(rawDt);

      if (this.monocleCooldown > 0) this.monocleCooldown = Math.max(0, this.monocleCooldown - rawDt);
      if (this.monocleActiveTimer > 0) {
        this.monocleActiveTimer = Math.max(0, this.monocleActiveTimer - rawDt);
        if (this.monocleActiveTimer === 0) this.plaza.setClueBeaconBoost(false);
      }

      if (this.hitstopTimer > 0) {
        this.hitstopTimer -= rawDt;
      } else {
        if (this.bulletTimeActive) {
          this.focus -= rawDt * 22;
          if (this.focus <= 0) {
            this.focus = 0;
            this.bulletTimeActive = false;
            this.audio.setBulletTime(false);
          }
        } else {
          this.focus = Math.min(this.maxFocus, this.focus + rawDt * 2.8 * this.focusRegenMultiplier);
        }

        if (this.stylePoints > 0) {
          this.stylePoints = Math.max(0, this.stylePoints - rawDt * 58);
        }

        const worldTimeScale = this.bulletTimeActive ? 0.28 : 1.0;
        const playerTimeScale = this.bulletTimeActive ? 0.78 : 1.0;
        const worldDt = rawDt * worldTimeScale;
        const playerDt = rawDt * playerTimeScale;

        const moveRatio = this.updatePlayerMovement(playerDt);
        const bobRate = this.isTacticalSprinting ? 1.32 : this.isCrouching ? 0.72 : 1.0;
        if (this.isGrounded && moveRatio > 0.08 && this.slideTimer <= 0) {
          this.camBobPhase += playerDt * (9.2 + moveRatio * 4.8) * bobRate;
          const curSin = Math.sin(this.camBobPhase);
          if (this.prevFootstepSin >= -0.82 && curSin < -0.82) {
            this.audio.playFootstep(this.isTacticalSprinting, this.isCrouching);
          }
          this.prevFootstepSin = curSin;
        }
        const camBobY =
          this.isGrounded && moveRatio > 0.08 && this.slideTimer <= 0
            ? Math.sin(this.camBobPhase) *
              (this.isTacticalSprinting ? 0.048 : this.isCrouching ? 0.022 : 0.036) *
              Math.min(1.2, moveRatio) *
              (1 - this.weaponRig.adsAmount * 0.8)
            : 0;

        // Dynamic CoD Crosshair Spread Bloom
        const targetSpread = THREE.MathUtils.clamp(
          (this.weaponRig.stance === 'dual' ? 0.28 : 0.14) +
            moveRatio * 0.22 +
            (this.isTacticalSprinting ? 0.26 : 0) +
            (this.slideTimer > 0 ? 0.18 : 0) +
            (!this.isGrounded ? 0.34 : 0) +
            (this.weaponRig.fanning ? 0.35 : 0) -
            (this.isCrouching ? 0.08 : 0),
          0.06,
          1.0,
        ) * (1 - this.weaponRig.adsAmount * 0.92);
        this.crosshairSpread = THREE.MathUtils.lerp(this.crosshairSpread, targetSpread, Math.min(1, rawDt * 12));

        const targetFov =
          this.settings.fov -
          this.weaponRig.adsAmount * (this.steadyBreathActive ? 27 : 22) +
          (this.dashActiveTimer > 0 ? 9 : 0) +
          (this.slideTimer > 0 ? 7.5 : 0) +
          (this.isTacticalSprinting ? 6.5 : 0) -
          (this.bulletTimeActive ? 5 : 0);
        this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, Math.min(1, rawDt * 14));
        this.camera.updateProjectionMatrix();

        const shakeX = (Math.random() - 0.5) * this.shakeIntensity;
        const shakeY = (Math.random() - 0.5) * this.shakeIntensity;
        this.camera.position.set(
          this.playerPos.x + shakeX,
          this.playerPos.y + shakeY + camBobY + this.cameraLandOffset,
          this.playerPos.z,
        );
        this.camera.rotation.order = 'YXZ';
        this.camera.rotation.y = this.yaw;
        this.camera.rotation.x = THREE.MathUtils.clamp(this.pitch + this.recoilCamPitch, -Math.PI / 2 + 0.08, Math.PI / 2 - 0.08);
        this.camera.rotation.z = this.cameraRoll + this.recoilCamRoll;

        this.weaponRig.update(
          playerDt,
          moveRatio,
          this.isGrounded,
          (fanRes) => this.resolveRevolverShot(fanRes),
          (ejectPos) => {
            const rightDir = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
            this.vfx.spawnSpentCasings(ejectPos, rightDir, Math.max(1, this.weaponRig.maxAmmo - this.weaponRig.ammo));
          },
          () => {
            this.audio.playActiveReloadChime(false);
          },
          (stage) => {
            this.audio.playReloadFoley(stage);
          },
          () => {
            this.audio.playCylinderSpin(5);
          },
        );

        // Emit delicate rising hot-barrel heat smoke wisps right after gunfire!
        if (this.weaponRig.barrelHeat > 0.28 && this.weaponRig.stance !== 'sabre' && this.weaponRig.adsAmount < 0.6) {
          this.barrelSmokeAccum += rawDt;
          if (this.barrelSmokeAccum >= 0.16) {
            this.barrelSmokeAccum = 0;
            this.vfx.spawnBarrelHeatWisp(this.weaponRig.getActiveMuzzleWorldPos());
          }
        }

        this.enemyManager.update(worldDt, this.playerPos, this.getEnemyCallbacks());
        this.updateProjectiles(worldDt);
        const lightning = this.plaza.update(worldDt, this.elapsed, this.playerPos);
        if (lightning) this.audio.playDistantThunder();
        this.vfx.update(worldDt, this.camera.position);

        if (this.waveTransitionTimer > 0) {
          this.waveTransitionTimer -= rawDt;
          const canAdvance = this.mode === 'endless' || this.waveIndex + 1 < CAMPAIGN_WAVES.length;
          if (this.waveTransitionTimer <= 0 && canAdvance) {
            this.spawnWave(this.waveIndex + 1);
          }
        }
      }
    } else if (this.phase === 'victory' || this.phase === 'defeat' || !this.titleWarmupDone) {
      const angle = this.elapsed * 0.14;
      this.camera.position.set(Math.sin(angle) * 21, 7.2 + Math.sin(this.elapsed * 0.4) * 0.8, Math.cos(angle) * 21);
      this.camera.lookAt(0, 4.4, -10);
      this.plaza.update(rawDt, this.elapsed, this.camera.position);
      this.vfx.update(rawDt, this.camera.position);
    }

    this.weaponRig.root.visible = this.phase === 'playing';

    // Drive Cinematic Post-Processing uniforms (chromatic bursts on parry/execute/damage + bullet-time & monocle LUTs)
    const impactBurst = Math.max(this.parryFlash, this.executeFlash, this.damageFlash);
    this.cinematicPass.uniforms.uTime.value = this.elapsed;
    this.cinematicPass.uniforms.uChromatic.value = 0.00075 + impactBurst * 0.0055;
    this.cinematicPass.uniforms.uBulletTime.value = this.bulletTimeLerp;
    this.cinematicPass.uniforms.uMonocle.value = this.monocleLerp;

    const shouldRender3D =
      this.phase === 'playing' ||
      this.phase === 'victory' ||
      this.phase === 'defeat' ||
      (this.phase === 'title' && !this.titleWarmupDone);

    if (shouldRender3D) {
      if (this.phase === 'title') this.titleWarmupDone = true;
      if (this.settings.bloomEnabled || this.cinematicPass.enabled) {
        this.composer.render();
      } else {
        this.renderer.render(this.scene, this.camera);
      }
    }

    this.hudEmitAccum += rawDt;
    if (this.hudEmitAccum >= 0.032) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }
  };

  private emitHud(): void {
    const lookDir = new THREE.Vector3();
    this.camera.getWorldDirection(lookDir);
    const execTarget =
      this.phase === 'playing' ? this.enemyManager.findBestExecutionTarget(this.playerPos, lookDir) : null;
    const nearbyClue = this.phase === 'playing' ? this.plaza.findNearbyClue(this.playerPos) : null;
    const boss = this.enemyManager.getActiveBoss();
    const style = this.computeStyleRank();
    const bossArch: 'huntsman' | 'boss' = boss?.archetype === 'huntsman' ? 'huntsman' : 'boss';

    // CoD Compass Heading (0=N/-Z, 90=E/+X, 180=S/+Z, 270=W/-X) & Radar Blips
    const playerHeadingDeg = (((-this.yaw * 180) / Math.PI) % 360 + 360) % 360;
    const compassMarkers: CompassMarker[] = [];
    const radarBlips: RadarBlip[] = [];

    if (this.phase === 'playing') {
      const radarRange = 28;
      const fwdX = -Math.sin(this.yaw);
      const fwdZ = -Math.cos(this.yaw);
      const rightX = Math.cos(this.yaw);
      const rightZ = -Math.sin(this.yaw);

      const pushRadar = (wx: number, wz: number, kind: RadarBlip['kind'], alert?: boolean) => {
        const dx = wx - this.playerPos.x;
        const dz = wz - this.playerPos.z;
        const localRight = dx * rightX + dz * rightZ;
        const localFwd = dx * fwdX + dz * fwdZ;
        let rx = localRight / radarRange;
        let rz = -localFwd / radarRange; // -1 = top (forward) on radar!
        const len = Math.hypot(rx, rz);
        if (len > 0.94) {
          rx = (rx / len) * 0.94;
          rz = (rz / len) * 0.94;
        }
        radarBlips.push({ relX: rx, relZ: rz, kind, alert });
      };

      for (const e of this.enemyManager.enemies) {
        if (!e.alive || e.isMirage) continue;
        const dx = e.position.x - this.playerPos.x;
        const dz = e.position.z - this.playerPos.z;
        const bearingDeg = ((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360;
        const isBoss = e.archetype === 'boss' || e.archetype === 'huntsman';
        const isAlert = e.telegraphTimer > 0 || e.recoilTimer > 0;
        compassMarkers.push({ bearingDeg, kind: isBoss ? 'boss' : 'enemy', alert: isAlert });
        pushRadar(e.position.x, e.position.z, isBoss ? 'boss' : 'enemy', isAlert);
      }

      for (const node of this.plaza.clueNodes) {
        if (node.clue.discovered) continue;
        const dx = node.clue.position.x - this.playerPos.x;
        const dz = node.clue.position.z - this.playerPos.z;
        const bearingDeg = ((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360;
        compassMarkers.push({ bearingDeg, kind: 'clue' });
        pushRadar(node.clue.position.x, node.clue.position.z, 'clue');
      }

      for (const b of this.plaza.barrels) {
        if (!b.active) continue;
        pushRadar(b.position.x, b.position.z, 'barrel');
      }
    }

    const snapshot: HudSnapshot = {
      phase: this.phase,
      mode: this.mode,
      hp: Math.ceil(this.hp),
      maxHp: this.maxHp,
      focus: Math.round(this.focus),
      maxFocus: this.maxFocus,
      bulletTimeActive: this.bulletTimeActive,
      monocleScanActive: this.monocleActiveTimer > 0,
      monocleCooldownRatio: THREE.MathUtils.clamp(1 - this.monocleCooldown / this.maxMonocleCooldown, 0, 1),
      dashCharges: this.dashCharges,
      maxDashCharges: this.maxDashCharges,
      dashCooldownRatio:
        this.dashCharges < this.maxDashCharges ? this.dashRechargeTimer / this.dashRechargeDuration : 1,
      stance: this.weaponRig.stance,
      ammo: this.weaponRig.ammo,
      maxAmmo: this.weaponRig.maxAmmo,
      cylinderAngleDeg: this.weaponRig.getCylinderAngleDeg(),
      overchargedRounds: this.weaponRig.overchargedRounds,
      reloading: this.weaponRig.reloading,
      reloadProgress: this.weaponRig.reloadProgress,
      reloadSweetStart: this.weaponRig.reloadSweetStart,
      reloadSweetEnd: this.weaponRig.reloadSweetEnd,
      reloadLockedOut: this.weaponRig.reloadLockedOut,
      adsAmount: this.weaponRig.adsAmount,
      parryActive: this.weaponRig.parryActiveTimer > 0,
      parryCooldownRatio: this.weaponRig.getParryCooldownRatio(),
      fanning: this.weaponRig.fanning,
      sabreComboStep: this.weaponRig.sabreComboStep,
      sprinting: this.isTacticalSprinting,
      crouching: this.isCrouching,
      sliding: this.slideTimer > 0,
      steadyBreath: this.steadyBreathActive,
      inspecting: this.weaponRig.inspecting,
      crosshairSpread: this.crosshairSpread,
      playerHeadingDeg,
      compassMarkers,
      radarBlips,
      damageIndicators: this.damageIndicators.map((d) => ({ ...d })),
      activeMedal: this.activeMedal ? { ...this.activeMedal } : null,
      activeMedalTimer: this.activeMedalTimer,
      canExecuteTarget: execTarget !== null,
      executeTargetName: execTarget ? execTarget.name : '',
      nearbyClueTitle: nearbyClue ? nearbyClue.clue.title : '',
      cluesDiscovered: this.plaza.clueNodes.filter((n) => n.clue.discovered).length,
      totalClues: this.plaza.clueNodes.length,
      activeBuffs: [...this.activeBuffs],
      waveIndex: this.waveIndex + 1,
      totalWaves: this.mode === 'endless' ? 99 : CAMPAIGN_WAVES.length,
      waveTitle: this.currentWaveTitle,
      enemiesRemaining: this.enemyManager.getAliveCount(),
      score: this.score,
      stylePoints: Math.round(this.stylePoints),
      styleRank: style.rank,
      styleRankProgress: style.progress,
      boss: {
        active: boss !== null,
        archetype: bossArch,
        portraitSrc: bossArch === 'huntsman' ? './assets/huntsman_midboss.jpg' : './assets/lady_cinder_boss.jpg',
        name: boss?.name ?? '',
        subtitle: boss?.subtitle ?? '',
        hp: boss ? Math.ceil(boss.hp) : 0,
        maxHp: boss?.maxHp ?? 1,
        stagger: boss ? Math.round(boss.stagger) : 0,
        maxStagger: boss?.maxStagger ?? 1,
        staggered: boss?.staggered ?? false,
        phase: boss?.bossPhase ?? 1,
      },
      damageFlash: this.damageFlash,
      parryFlash: this.parryFlash,
      executeFlash: this.executeFlash,
      monocleFlash: this.monocleFlash,
      hitmarkerKind: this.hitmarkerTimer > 0 ? this.hitmarkerKind : 'none',
      hitmarkerTimer: this.hitmarkerTimer,
      announcement: this.announcementTimer > 0 ? this.announcement : '',
      announcementSub: this.announcementTimer > 0 ? this.announcementSub : '',
      announcementTimer: this.announcementTimer,
      bossCutInTimer: this.bossCutInTimer,
      bossCutInArchetype: this.bossCutInArchetype,
      enemyBars:
        this.phase === 'playing'
          ? this.enemyManager.projectHudBars(this.camera, window.innerWidth, window.innerHeight)
          : [],
      telemetry: { ...this.telemetry },
      fps: this.fps,
    };

    this.handlers.onHudUpdate(snapshot);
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
    const adsSens = THREE.MathUtils.lerp(1.0, 0.52, this.weaponRig.adsAmount);
    const factor = 0.0021 * this.settings.sensitivity * adsSens;
    this.yaw -= e.movementX * factor;
    this.pitch = THREE.MathUtils.clamp(this.pitch - e.movementY * factor, -Math.PI / 2 + 0.08, Math.PI / 2 - 0.08);
    this.weaponRig.addLookSway(e.movementX, e.movementY);
  };

  private onMouseDown = (e: MouseEvent): void => {
    if (this.phase !== 'playing') return;
    const targetEl = e.target;
    if (targetEl instanceof Element && targetEl.closest('dialog, button, input, select')) return;

    if (!this.pointerLocked) {
      this.requestPointerLock();
    }

    if (e.button === 0) {
      this.handlePrimaryAction();
    } else if (e.button === 2) {
      if (this.weaponRig.stance === 'sabre') {
        this.performQuickParry();
      } else if (this.weaponRig.stance === 'dual') {
        const shots = this.weaponRig.tryFireTwinSalvo();
        if (shots.length > 0) {
          shots.forEach((s) => this.resolveRevolverShot(s));
          this.addStyle(65, 50);
        } else if (this.weaponRig.ammo <= 0) {
          this.audio.playDryClick();
        }
      } else {
        this.weaponRig.aiming = true;
      }
    } else if (e.button === 1) {
      e.preventDefault();
      this.weaponRig.startFanTheHammer();
    }
  };

  private onMouseUp = (e: MouseEvent): void => {
    if (e.button === 2) {
      this.weaponRig.aiming = false;
    }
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
      const dossierOpen = (document.getElementById('dossier-dialog') as HTMLDialogElement | null)?.open;
      if (!settingsOpen && !dossierOpen) {
        e.preventDefault();
        this.resumeGame();
      }
      return;
    }

    if (this.phase !== 'playing') return;

    switch (e.code) {
      case 'KeyR': {
        const res = this.weaponRig.triggerReload();
        if (res === 'started') {
          this.audio.playReloadFoley('open');
        } else if (res === 'perfect') {
          this.telemetry.perfectReloads++;
          this.audio.playReloadFoley('close');
          this.audio.playActiveReloadChime(true);
          this.addStyle(220, 200);
          this.showAnnouncement(
            'SILVERIUM OVERCHARGE',
            `완벽한 액티브 리로드 · 은탄 ${this.weaponRig.maxAmmo}발 장전!`,
            1.4,
          );
          this.pushFeed('ACTIVE RELOAD', `실버리움 은탄 ${this.weaponRig.maxAmmo}발 장전`, 200, 'silver');
        } else if (res === 'jammed') {
          this.audio.playActiveReloadChime(false);
        }
        break;
      }
      case 'KeyE':
        this.performQuickDrawSlash();
        break;
      case 'KeyF':
        this.performQuickParry();
        break;
      case 'KeyG':
        this.tryInspectClue();
        break;
      case 'KeyV':
        this.triggerMonocleScan();
        break;
      case 'KeyQ':
        if (this.weaponRig.startFanTheHammer()) {
          this.addStyle(75, 50);
          if (this.weaponRig.stance === 'dual') {
            this.pushFeed('GUN-KATA', '이클립스 건카타 연사!', 90, 'gold');
          }
        }
        break;
      case 'KeyC':
        this.toggleBulletTime();
        break;
      case 'ControlLeft':
      case 'ControlRight':
        e.preventDefault();
        this.tryStartTacticalSlide();
        break;
      case 'KeyX':
      case 'KeyZ':
        if (!this.tryStartTacticalSlide()) {
          this.crouchToggled = !this.crouchToggled;
        }
        break;
      case 'ShiftLeft':
      case 'ShiftRight':
        // In ADS, Shift holds Steady Breath without wasting a Silver Step dash!
        if (!this.weaponRig.aiming && this.weaponRig.adsAmount < 0.55) {
          this.performDash();
        }
        break;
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
      case 'KeyI':
      case 'KeyT':
        if (this.weaponRig.triggerInspect()) {
          this.audio.playWeaponDraw(this.weaponRig.stance);
        }
        break;
      case 'KeyP':
      case 'Escape':
        this.pauseGame();
        break;
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  public dispose(): void {
    this.disposed = true;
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
