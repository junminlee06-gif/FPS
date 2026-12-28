import * as THREE from 'three';
import { PbrAssetBundle } from '../engine/PbrTextureLoader';
import { CoverPoint, EnemyArchetype } from '../types';
import { VictorianDistrict } from '../world/VictorianDistrict';
import {
  buildVictorianEnemyRig,
  HumanoidRig,
  triggerEnemyMuzzleFlash,
  updateEnemyHumanoidPose,
  updateEnemySniperLaser,
} from './HumanoidRig';

export interface BallisticShotEvent {
  enemy: EnemyEntity;
  origin: THREE.Vector3;
  target: THREE.Vector3;
  damage: number;
  isSniper: boolean;
}

export interface EnemyCombatCallbacks {
  onEnemyFireBallistic: (ev: BallisticShotEvent) => void;
  onEnemyMeleeStrike: (enemy: EnemyEntity, damage: number, range: number) => void;
}

export interface EnemyEntity {
  id: number;
  sector: number;
  archetype: EnemyArchetype;
  name: string;
  root: THREE.Group;
  rig: HumanoidRig;
  hitMeshes: THREE.Object3D[];
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  knockbackVel: THREE.Vector3;
  hp: number;
  maxHp: number;
  alive: boolean;
  dying: boolean;
  deathTimer: number;
  deathDir: number;
  alerted: boolean;

  // Tactical Cover-and-Peek State Machine
  aiState: 'idle' | 'moveToCover' | 'inCover' | 'peeking' | 'rushMelee';
  stateTimer: number;
  coverPoint: CoverPoint | null;
  crouchBlend: number;
  peekLean: number;
  burstLeft: number;
  burstTimer: number;
  aimTelegraphTimer: number;
  attackCooldown: number;

  recoilTimer: number;
  meleeSwingTimer: number;
  hitFlinchTimer: number;
  lastHitZone: 'head' | 'body';
  lowerYawOffset: number;
  stridePhase: number;
  animTime: number;
  radius: number;
}

/**
 * Grounded Tactical FPS Enemy Manager:
 * - Enemies guard progressive mission sectors, take real cover behind carriages/barricades/pews,
 *   crouch to reload, lean/peek out to fire fast ballistic rounds (ZERO slow magic bullet-hell orbs!),
 *   and die viscerally from lethal headshots & sabre strikes!
 */
export class EnemyManager {
  public readonly enemies: EnemyEntity[] = [];
  private nextId = 1;
  private losRaycaster = new THREE.Raycaster();

  constructor(
    private readonly scene: THREE.Scene,
    private readonly pbr: PbrAssetBundle,
    private readonly district: VictorianDistrict,
  ) {}

  public clearAll(): void {
    for (const c of this.district.coverPoints) c.occupiedBy = null;
    for (const e of this.enemies) {
      this.scene.remove(e.root);
    }
    this.enemies.length = 0;
  }

  public spawnSector(sector: number): void {
    const specs = this.district.sectorSpawns.filter((s) => s.sector === sector);
    for (const s of specs) {
      this.spawnEnemy(s.archetype, s.sector, s.x, s.y, s.z);
    }
  }

  public spawnEnemy(
    archetype: EnemyArchetype,
    sector: number,
    x: number,
    y: number,
    z: number,
  ): EnemyEntity {
    const id = this.nextId++;
    const rig = buildVictorianEnemyRig(id, archetype, this.pbr);
    rig.root.position.set(x, y, z);
    this.scene.add(rig.root);

    const meta = this.getArchetypeMeta(archetype);
    const entity: EnemyEntity = {
      id,
      sector,
      archetype,
      name: meta.name,
      root: rig.root,
      rig,
      hitMeshes: rig.hitMeshes,
      position: rig.root.position,
      velocity: new THREE.Vector3(),
      knockbackVel: new THREE.Vector3(),
      hp: meta.hp,
      maxHp: meta.hp,
      alive: true,
      dying: false,
      deathTimer: 0,
      deathDir: Math.random() > 0.5 ? 1 : -1,
      alerted: false,
      aiState: 'idle',
      stateTimer: 0.4 + Math.random() * 0.8,
      coverPoint: null,
      crouchBlend: 0,
      peekLean: 0,
      burstLeft: 0,
      burstTimer: 0,
      aimTelegraphTimer: 0,
      attackCooldown: 0.8 + Math.random() * 0.8,
      recoilTimer: 0,
      meleeSwingTimer: 0,
      hitFlinchTimer: 0,
      lastHitZone: 'body',
      lowerYawOffset: 0,
      stridePhase: Math.random() * Math.PI * 2,
      animTime: Math.random() * 10,
      radius: archetype === 'enforcer' ? 0.54 : 0.44,
    };

    // Assign nearest free cover in this sector if available
    const nearestCover = this.claimNearestCover(entity);
    if (nearestCover && nearestCover.position.distanceTo(entity.position) < 4.5) {
      entity.coverPoint = nearestCover;
      entity.aiState = 'inCover';
      entity.crouchBlend = 0.7;
    }

    this.enemies.push(entity);
    return entity;
  }

  private getArchetypeMeta(a: EnemyArchetype): { name: string; hp: number } {
    switch (a) {
      case 'gunman':
        return { name: '신디케이트 권총수', hp: 75 };
      case 'rifleman':
        return { name: '빅토리아 저격수', hp: 65 };
      case 'duelist':
        return { name: '진홍 검객', hp: 95 };
      case 'enforcer':
        return { name: '황동 흉갑 중보병', hp: 155 };
      case 'commander':
        return { name: '레이디 신더 · 지휘관', hp: 360 };
    }
  }

  private claimNearestCover(e: EnemyEntity): CoverPoint | null {
    let best: CoverPoint | null = null;
    let bestDist = Infinity;
    for (const c of this.district.coverPoints) {
      if (c.sector !== e.sector) continue;
      if (c.occupiedBy !== null && c.occupiedBy !== e.id) continue;
      const d = c.position.distanceTo(e.position);
      if (d < bestDist) {
        bestDist = d;
        best = c;
      }
    }
    if (best) best.occupiedBy = e.id;
    return best;
  }

  public alertSector(sector: number): void {
    for (const e of this.enemies) {
      if (e.alive && e.sector === sector) e.alerted = true;
    }
  }

  public alertNearby(origin: THREE.Vector3, radius = 32): void {
    for (const e of this.enemies) {
      if (e.alive && e.position.distanceTo(origin) <= radius) e.alerted = true;
    }
  }

  public getAliveInSector(sector: number): number {
    return this.enemies.reduce((n, e) => n + (e.alive && e.sector === sector ? 1 : 0), 0);
  }

  public getAllHitMeshes(): THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    for (const e of this.enemies) {
      if (e.alive) out.push(...e.hitMeshes);
    }
    return out;
  }

  public findById(id: number): EnemyEntity | undefined {
    return this.enemies.find((e) => e.id === id);
  }

  public hasLineOfSight(from: THREE.Vector3, to: THREE.Vector3): boolean {
    const dir = to.clone().sub(from);
    const dist = dir.length();
    if (dist < 0.4) return true;
    dir.divideScalar(dist);
    this.losRaycaster.set(from, dir);
    this.losRaycaster.near = 0.25;
    this.losRaycaster.far = dist - 0.35;
    const hits = this.losRaycaster.intersectObjects(this.district.bulletBlockMeshes, false);
    return hits.length === 0;
  }

  public applyDamage(
    e: EnemyEntity,
    damage: number,
    hitZone: 'head' | 'body',
  ): { killed: boolean } {
    if (!e.alive) return { killed: false };
    e.alerted = true;
    this.alertSector(e.sector);
    e.hp = Math.max(0, e.hp - damage);
    e.hitFlinchTimer = 0.2;
    e.lastHitZone = hitZone;

    if (e.hp <= 0) {
      e.alive = false;
      e.dying = true;
      e.deathTimer = 0;
      if (e.coverPoint && e.coverPoint.occupiedBy === e.id) {
        e.coverPoint.occupiedBy = null;
        e.coverPoint = null;
      }
      updateEnemySniperLaser(e.rig, false, e.position, 0);
      return { killed: true };
    }
    return { killed: false };
  }

  public update(
    dt: number,
    playerEyePos: THREE.Vector3,
    callbacks: EnemyCombatCallbacks,
  ): void {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      e.animTime += dt;

      if (e.dying) {
        e.deathTimer += dt;
        // Brief knockback slide onto wet cobblestone
        if (e.knockbackVel.lengthSq() > 0.04) {
          e.position.addScaledVector(e.knockbackVel, dt);
          e.knockbackVel.multiplyScalar(Math.exp(-dt * 9));
          this.district.resolveCircleCollision(e.position, e.radius, e.position.y);
        }
        updateEnemyHumanoidPose(e.rig, e.archetype, {
          dt,
          animTime: e.animTime,
          stridePhase: e.stridePhase,
          speed: 0,
          crouchBlend: 0,
          peekLean: 0,
          lowerYawOffset: 0,
          aimPitch: 0,
          recoilTimer: 0,
          meleeSwingTimer: 0,
          hitFlinchTimer: 0,
          lastHitZone: e.lastHitZone,
          telegraphing: false,
          dying: true,
          deathTimer: e.deathTimer,
          deathDir: e.deathDir,
        });
        // Keep fallen bodies on the rain-slicked street for 14 seconds for real FPS battlefield weight!
        if (e.deathTimer > 14) {
          this.scene.remove(e.root);
          this.enemies.splice(i, 1);
        }
        continue;
      }

      if (e.recoilTimer > 0) e.recoilTimer = Math.max(0, e.recoilTimer - dt);
      if (e.meleeSwingTimer > 0) e.meleeSwingTimer = Math.max(0, e.meleeSwingTimer - dt);
      if (e.hitFlinchTimer > 0) e.hitFlinchTimer = Math.max(0, e.hitFlinchTimer - dt);
      if (e.attackCooldown > 0) e.attackCooldown = Math.max(0, e.attackCooldown - dt);

      const prevX = e.position.x;
      const prevZ = e.position.z;

      const enemyEye = new THREE.Vector3(e.position.x, e.position.y + 1.56 - e.crouchBlend * 0.35, e.position.z);
      const toPlayer = playerEyePos.clone().sub(enemyEye);
      const horizDist = Math.hypot(playerEyePos.x - e.position.x, playerEyePos.z - e.position.z);
      const targetYaw = Math.atan2(playerEyePos.x - e.position.x, playerEyePos.z - e.position.z);

      // Alert automatically if player approaches within sight range
      if (!e.alerted && horizDist < 34 && this.hasLineOfSight(enemyEye, playerEyePos)) {
        e.alerted = true;
        this.alertSector(e.sector);
      }

      let desiredCrouch = 0;
      let desiredPeek = 0;
      let moveTarget: THREE.Vector3 | null = null;
      let moveSpeed = e.archetype === 'duelist' ? 5.8 : e.archetype === 'commander' ? 4.8 : 3.7;
      let telegraphing = false;

      if (!e.alerted) {
        desiredCrouch = e.coverPoint ? 0.45 : 0;
      } else if (e.archetype === 'duelist') {
        // Aggressive flanking trenchcoat sabre assassin
        e.aiState = 'rushMelee';
        if (horizDist > 2.2) {
          moveTarget = new THREE.Vector3(playerEyePos.x, e.position.y, playerEyePos.z);
        } else if (e.attackCooldown <= 0) {
          e.meleeSwingTimer = 0.32;
          e.attackCooldown = 1.05;
          callbacks.onEnemyMeleeStrike(e, 24, 2.7);
        }
      } else {
        // Tactical FPS Cover-and-Peek Firefight AI!
        e.stateTimer -= dt;

        if (!e.coverPoint && e.aiState !== 'moveToCover') {
          e.coverPoint = this.claimNearestCover(e);
        }

        if (e.coverPoint && e.position.distanceTo(e.coverPoint.position) > 1.05 && e.aiState !== 'peeking') {
          e.aiState = 'moveToCover';
          moveTarget = e.coverPoint.position;
        } else if (e.aiState === 'moveToCover' || e.aiState === 'idle') {
          e.aiState = 'inCover';
          e.stateTimer = 0.7 + Math.random() * 0.9;
        }

        if (e.aiState === 'inCover') {
          desiredCrouch = 1.0;
          desiredPeek = 0;
          if (e.stateTimer <= 0 && e.attackCooldown <= 0) {
            e.aiState = 'peeking';
            e.aimTelegraphTimer = e.archetype === 'rifleman' ? 0.62 : 0.34;
            e.burstLeft = e.archetype === 'rifleman' ? 1 : e.archetype === 'commander' ? 4 : 2;
            e.burstTimer = 0;
            e.stateTimer = e.archetype === 'rifleman' ? 1.55 : 2.1;
          }
        } else if (e.aiState === 'peeking') {
          desiredCrouch = 0.08;
          if (e.coverPoint) {
            // Lean sideways out around cover edge!
            desiredPeek = e.coverPoint.peekOffset.x >= 0 ? 1 : -1;
          }

          if (e.aimTelegraphTimer > 0) {
            e.aimTelegraphTimer -= dt;
            telegraphing = true;
          } else if (e.burstLeft > 0) {
            e.burstTimer -= dt;
            if (e.burstTimer <= 0) {
              const muzzlePos = new THREE.Vector3();
              e.rig.muzzlePoint.getWorldPosition(muzzlePos);

              if (this.hasLineOfSight(muzzlePos, playerEyePos)) {
                triggerEnemyMuzzleFlash(e.rig);
                e.recoilTimer = 0.16;
                callbacks.onEnemyFireBallistic({
                  enemy: e,
                  origin: muzzlePos,
                  target: playerEyePos.clone(),
                  damage: e.archetype === 'rifleman' ? 26 : e.archetype === 'commander' ? 15 : 13,
                  isSniper: e.archetype === 'rifleman',
                });
              }
              e.burstLeft--;
              e.burstTimer = e.archetype === 'commander' ? 0.18 : 0.34;
            }
          }

          if (e.burstLeft <= 0 && e.stateTimer <= 0.4) {
            e.aiState = 'inCover';
            e.attackCooldown = e.archetype === 'rifleman' ? 1.7 : e.archetype === 'commander' ? 0.9 : 1.25;
            e.stateTimer = 1.1 + Math.random() * 0.9;
          }
        }
      }

      // Smoothly move toward tactical destination (or knockback)
      if (moveTarget) {
        const dx = moveTarget.x - e.position.x;
        const dz = moveTarget.z - e.position.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.2) {
          const step = Math.min(d, moveSpeed * dt);
          e.position.x += (dx / d) * step;
          e.position.z += (dz / d) * step;
        }
      }

      if (e.knockbackVel.lengthSq() > 0.01) {
        e.position.addScaledVector(e.knockbackVel, dt);
        e.knockbackVel.multiplyScalar(Math.exp(-dt * 10));
      }

      this.district.resolveCircleCollision(e.position, e.radius, e.position.y);
      const targetFloorY = this.district.getFloorHeightAt(e.position.x, e.position.z, e.position.y);
      e.position.y = THREE.MathUtils.lerp(e.position.y, targetFloorY, Math.min(1, dt * 14));

      // Smooth facing toward player when alerted
      if (e.alerted) {
        let diff = targetYaw - e.root.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        e.root.rotation.y += diff * Math.min(1, dt * 9);
      }

      // Observed velocity for lower-body gait separation
      const vx = (e.position.x - prevX) / Math.max(dt, 0.001);
      const vz = (e.position.z - prevZ) / Math.max(dt, 0.001);
      const obsSpeed = Math.hypot(vx, vz);
      e.velocity.set(vx, 0, vz);
      if (obsSpeed > 0.35) {
        e.stridePhase += dt * (4.5 + obsSpeed * 1.65);
        const moveYaw = Math.atan2(vx, vz);
        let rel = moveYaw - e.root.rotation.y;
        while (rel > Math.PI) rel -= Math.PI * 2;
        while (rel < -Math.PI) rel += Math.PI * 2;
        e.lowerYawOffset = THREE.MathUtils.lerp(
          e.lowerYawOffset,
          THREE.MathUtils.clamp(rel, -1.05, 1.05),
          Math.min(1, dt * 10),
        );
      } else {
        e.lowerYawOffset = THREE.MathUtils.lerp(e.lowerYawOffset, 0, Math.min(1, dt * 8));
      }

      e.crouchBlend = THREE.MathUtils.lerp(e.crouchBlend, desiredCrouch, Math.min(1, dt * 9));
      e.peekLean = THREE.MathUtils.lerp(e.peekLean, desiredPeek, Math.min(1, dt * 9));

      const aimPitch = THREE.MathUtils.clamp(-Math.atan2(toPlayer.y, Math.max(1, horizDist)), -0.65, 0.65);

      updateEnemyHumanoidPose(e.rig, e.archetype, {
        dt,
        animTime: e.animTime,
        stridePhase: e.stridePhase,
        speed: obsSpeed,
        crouchBlend: e.crouchBlend,
        peekLean: e.peekLean,
        lowerYawOffset: e.lowerYawOffset,
        aimPitch,
        recoilTimer: e.recoilTimer,
        meleeSwingTimer: e.meleeSwingTimer,
        hitFlinchTimer: e.hitFlinchTimer,
        lastHitZone: e.lastHitZone,
        telegraphing,
        dying: false,
        deathTimer: 0,
        deathDir: e.deathDir,
      });

      // Live sniper targeting laser during rifleman aim telegraph
      if (e.archetype === 'rifleman') {
        const laserOn = telegraphing && this.hasLineOfSight(enemyEye, playerEyePos);
        updateEnemySniperLaser(e.rig, laserOn, playerEyePos, 0.52);
      }
    }
  }
}
