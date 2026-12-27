import * as THREE from 'three';

export type GamePhase = 'title' | 'playing' | 'paused' | 'victory' | 'defeat';
export type GameMode = 'campaign' | 'endless';
export type WeaponStance = 'revolver' | 'dual' | 'sabre';
export type StyleRank = 'D' | 'C' | 'B' | 'A' | 'S' | 'SS' | 'SSS';
export type EnemyArchetype = 'marksman' | 'duelist' | 'sentinel' | 'huntsman' | 'boss';

export type GraphicsQuality = 'ultra' | 'high' | 'performance';

export interface GameSettings {
  sensitivity: number;
  volume: number;
  fov: number;
  bloomEnabled: boolean;
  reflectionsEnabled: boolean;
  graphicsQuality: GraphicsQuality;
}

export interface WorldBoxCollider {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  blocksBullets?: boolean;
}

export interface WorldCylinderCollider {
  x: number;
  z: number;
  radius: number;
  minY: number;
  maxY: number;
  blocksBullets?: boolean;
}

export interface EnemyHudProjection {
  id: number;
  name: string;
  archetype: EnemyArchetype;
  screenX: number;
  screenY: number;
  visible: boolean;
  hpRatio: number;
  staggerRatio: number;
  staggered: boolean;
  telegraphing: boolean;
  isMirage: boolean;
  marked: boolean;
  distance: number;
}

export interface FloatingDamageEvent {
  id: number;
  value: number;
  screenX: number;
  screenY: number;
  kind: 'normal' | 'crit' | 'silver' | 'parry' | 'execute' | 'blast';
  label?: string;
}

export interface CombatFeedItem {
  id: number;
  tag: string;
  text: string;
  points: number;
  accent: 'gold' | 'silver' | 'crimson';
}

export interface DeductionClue {
  id: string;
  title: string;
  lore: string;
  buffLabel: string;
  position: THREE.Vector3;
  discovered: boolean;
}

export interface BossHudState {
  active: boolean;
  archetype: 'huntsman' | 'boss';
  portraitSrc: string;
  name: string;
  subtitle: string;
  hp: number;
  maxHp: number;
  stagger: number;
  maxStagger: number;
  staggered: boolean;
  phase: 1 | 2;
}

export interface CombatTelemetry {
  kills: number;
  headshots: number;
  parries: number;
  executions: number;
  perfectReloads: number;
  cluesFound: number;
  barrelBlasts: number;
  shotsFired: number;
  shotsHit: number;
  elapsedSeconds: number;
  peakRank: StyleRank;
}

export interface DamageIndicatorArc {
  id: number;
  angleDeg: number;
  alpha: number;
}

export interface RadarBlip {
  relX: number;
  relZ: number;
  kind: 'enemy' | 'boss' | 'clue' | 'barrel';
  alert?: boolean;
}

export interface CompassMarker {
  bearingDeg: number;
  kind: 'enemy' | 'boss' | 'clue';
  alert?: boolean;
}

export interface CombatMedal {
  id: number;
  title: string;
  subtitle: string;
  accent: 'gold' | 'silver' | 'crimson';
}

export interface HudSnapshot {
  phase: GamePhase;
  mode: GameMode;
  hp: number;
  maxHp: number;
  focus: number;
  maxFocus: number;
  bulletTimeActive: boolean;
  monocleScanActive: boolean;
  monocleCooldownRatio: number;
  dashCharges: number;
  maxDashCharges: number;
  dashCooldownRatio: number;
  stance: WeaponStance;
  ammo: number;
  maxAmmo: number;
  cylinderAngleDeg: number;
  overchargedRounds: number;
  reloading: boolean;
  reloadProgress: number;
  reloadSweetStart: number;
  reloadSweetEnd: number;
  reloadLockedOut: boolean;
  adsAmount: number;
  parryActive: boolean;
  parryCooldownRatio: number;
  fanning: boolean;
  sabreComboStep: number;
  sprinting: boolean;
  crouching: boolean;
  sliding: boolean;
  steadyBreath: boolean;
  inspecting: boolean;
  crosshairSpread: number;
  playerHeadingDeg: number;
  compassMarkers: CompassMarker[];
  radarBlips: RadarBlip[];
  damageIndicators: DamageIndicatorArc[];
  activeMedal: CombatMedal | null;
  activeMedalTimer: number;
  canExecuteTarget: boolean;
  executeTargetName: string;
  nearbyClueTitle: string;
  cluesDiscovered: number;
  totalClues: number;
  activeBuffs: string[];
  waveIndex: number;
  totalWaves: number;
  waveTitle: string;
  enemiesRemaining: number;
  score: number;
  stylePoints: number;
  styleRank: StyleRank;
  styleRankProgress: number;
  boss: BossHudState;
  damageFlash: number;
  parryFlash: number;
  executeFlash: number;
  monocleFlash: number;
  hitmarkerKind: 'none' | 'normal' | 'crit' | 'kill' | 'armor';
  hitmarkerTimer: number;
  announcement: string;
  announcementSub: string;
  announcementTimer: number;
  bossCutInTimer: number;
  bossCutInArchetype: 'huntsman' | 'boss';
  enemyBars: EnemyHudProjection[];
  telemetry: CombatTelemetry;
  fps: number;
}

export interface ProjectileData {
  mesh: THREE.Group;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  fromPlayer: boolean;
  deflected: boolean;
  piercing?: boolean;
  hitIds?: Set<number>;
  damage: number;
  staggerDamage: number;
  parryable: boolean;
  life: number;
  ownerId: number;
  color: number;
}
