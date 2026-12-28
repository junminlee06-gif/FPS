import * as THREE from 'three';

export type GamePhase = 'title' | 'playing' | 'paused' | 'victory' | 'defeat';
export type WeaponStance = 'revolver' | 'dual' | 'sabre';
export type EnemyArchetype = 'rifleman' | 'gunman' | 'enforcer' | 'duelist' | 'commander';
export type GraphicsQuality = 'ultra' | 'high' | 'performance';

export interface GameSettings {
  sensitivity: number;
  volume: number;
  fov: number;
  bloomEnabled: boolean;
  aoEnabled: boolean;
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
  isCover?: boolean;
}

export interface WorldCylinderCollider {
  x: number;
  z: number;
  radius: number;
  minY: number;
  maxY: number;
  blocksBullets?: boolean;
}

export interface WalkablePlatform {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** Constant height, or ramp interpolated along Z from startY (at maxZ) to endY (at minZ) */
  yStart: number;
  yEnd: number;
  rampAxis?: 'z' | 'x';
}

export interface CoverPoint {
  id: number;
  position: THREE.Vector3;
  peekOffset: THREE.Vector3;
  faceDir: THREE.Vector3;
  sector: number;
  occupiedBy: number | null;
}

export interface MissionObjective {
  id: number;
  code: string;
  title: string;
  subtitle: string;
  waypoint: THREE.Vector3;
  sector: number;
}

export interface CombatTelemetry {
  kills: number;
  headshots: number;
  meleeKills: number;
  parries: number;
  perfectReloads: number;
  shotsFired: number;
  shotsHit: number;
  elapsedSeconds: number;
}

export interface DamageIndicatorArc {
  id: number;
  angleDeg: number;
  alpha: number;
}

export interface RadarBlip {
  relX: number;
  relZ: number;
  kind: 'enemy' | 'commander' | 'objective';
  alert?: boolean;
}

export interface CompassMarker {
  bearingDeg: number;
  kind: 'enemy' | 'commander' | 'objective';
  alert?: boolean;
}

export interface KillFeedItem {
  id: number;
  weapon: string;
  target: string;
  headshot: boolean;
  accent: 'gold' | 'silver' | 'crimson';
}

export interface HudSnapshot {
  phase: GamePhase;
  hp: number;
  maxHp: number;
  healthRegening: boolean;
  stamina: number;
  stance: WeaponStance;
  ammo: number;
  maxAmmo: number;
  reserveAmmo: number;
  cylinderAngleDeg: number;
  overchargedRounds: number;
  reloading: boolean;
  reloadProgress: number;
  reloadSweetStart: number;
  reloadSweetEnd: number;
  reloadLockedOut: boolean;
  adsAmount: number;
  sprinting: boolean;
  crouching: boolean;
  sliding: boolean;
  leanDir: -1 | 0 | 1;
  steadyBreath: boolean;
  inspecting: boolean;
  parryActive: boolean;
  crosshairSpread: number;
  aimTargetName: string;
  playerHeadingDeg: number;
  compassMarkers: CompassMarker[];
  radarBlips: RadarBlip[];
  damageIndicators: DamageIndicatorArc[];
  hitmarkerKind: 'none' | 'normal' | 'crit' | 'kill' | 'armor';
  hitmarkerTimer: number;
  objectiveCode: string;
  objectiveTitle: string;
  objectiveSubtitle: string;
  objectiveDistanceM: number;
  objectiveHostilesLeft: number;
  sectorIndex: number;
  totalSectors: number;
  bannerTitle: string;
  bannerSubtitle: string;
  bannerTimer: number;
  killFeed: KillFeedItem[];
  telemetry: CombatTelemetry;
  fps: number;
}
