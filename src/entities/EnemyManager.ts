import * as THREE from 'three';
import { ProceduralTextureSet } from '../engine/ProceduralTextures';
import { EnemyArchetype, EnemyHudProjection, ProjectileData } from '../types';
import { VictorianPlaza } from '../world/VictorianPlaza';
import {
  buildVictorianHumanoidRig,
  HumanoidRig,
  triggerEnemyMuzzleFlash,
  updateEnemySniperLaser,
  updateHumanoidPose,
} from './HumanoidRig';

export interface EnemyCallbacks {
  onFireProjectile: (proj: ProjectileData) => void;
  onMeleeStrike: (enemy: EnemyEntity, damage: number, range: number, parryable: boolean) => void;
  onShockwaveSlam: (pos: THREE.Vector3, radius: number, damage: number) => void;
  onBossPhaseTwo: (boss: EnemyEntity) => void;
  onEnemyTeleportVfx: (pos: THREE.Vector3) => void;
  onEnemyMuzzleVfx?: (pos: THREE.Vector3, color: number) => void;
  onEnemyDamageSpark?: (pos: THREE.Vector3, color: number) => void;
}

export interface EnemyEntity {
  id: number;
  archetype: EnemyArchetype;
  name: string;
  subtitle: string;
  root: THREE.Group;
  rig: HumanoidRig;
  hitMeshes: THREE.Object3D[];
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  knockbackVel: THREE.Vector3;
  damageSparkTimer: number;
  hp: number;
  maxHp: number;
  stagger: number;
  maxStagger: number;
  staggered: boolean;
  staggerTimer: number;
  alive: boolean;
  dying: boolean;
  deathTimer: number;
  deathDir: number;
  isMirage: boolean;
  monocleMarkTimer: number;
  bossPhase: 1 | 2;
  attackCooldown: number;
  telegraphTimer: number;
  telegraphDuration: number;
  pendingAttack:
    | 'none'
    | 'shoot'
    | 'lunge'
    | 'slam'
    | 'huntsmanSnipe'
    | 'huntsmanScatter'
    | 'bossVolley'
    | 'bossBlades'
    | 'bossWaltz';
  lungeDir: THREE.Vector3;
  lungeActiveTimer: number;
  recoilTimer: number;
  meleeSwingTimer: number;
  hitFlinchTimer: number;
  lastHitZone: 'head' | 'body' | 'core';
  lowerYawOffset: number;
  stridePhase: number;
  strafeSign: number;
  strafeTimer: number;
  animTime: number;
  radius: number;
  height: number;
}

export class EnemyManager {
  public readonly enemies: EnemyEntity[] = [];
  private nextId = 1;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly textures: ProceduralTextureSet,
    private readonly plaza: VictorianPlaza,
  ) {}

  public clearAll(): void {
    for (const e of this.enemies) {
      this.scene.remove(e.root);
    }
    this.enemies.length = 0;
  }

  public getAliveCount(): number {
    return this.enemies.reduce((acc, e) => acc + (e.alive && !e.isMirage ? 1 : 0), 0);
  }

  public getActiveBoss(): EnemyEntity | null {
    return (
      this.enemies.find((e) => e.alive && !e.isMirage && (e.archetype === 'boss' || e.archetype === 'huntsman')) ??
      null
    );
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

  public applyMonocleMarkAll(duration = 7.0): void {
    for (const e of this.enemies) {
      if (e.alive) {
        e.monocleMarkTimer = duration;
      }
    }
  }

  public spawnMirageDecoys(boss: EnemyEntity): void {
    for (const side of [-1, 1]) {
      const offsetX = boss.position.x + side * 6.5;
      const offsetZ = boss.position.z + (Math.random() - 0.5) * 4;
      const decoy = this.spawnEnemy('boss', offsetX, offsetZ, true);
      decoy.bossPhase = 2;
      this.plaza.resolveCircleCollision(decoy.position, decoy.radius);
    }
  }

  public spawnEnemy(archetype: EnemyArchetype, x: number, z: number, isMirage = false): EnemyEntity {
    const id = this.nextId++;
    const rig = buildVictorianHumanoidRig(id, archetype, this.textures, isMirage);
    rig.root.position.set(x, 0, z);
    this.scene.add(rig.root);

    const isBoss = archetype === 'boss';
    const isHuntsman = archetype === 'huntsman';
    const isSentinel = archetype === 'sentinel';
    const scale = isBoss ? 1.22 : isSentinel ? 1.2 : isHuntsman ? 1.14 : 1.02;

    const stats = this.getArchetypeStats(archetype);
    const hp = isMirage ? 40 : stats.hp;

    const entity: EnemyEntity = {
      id,
      archetype,
      name: isMirage ? '유리 환영 분신' : stats.name,
      subtitle: stats.subtitle,
      root: rig.root,
      rig,
      hitMeshes: rig.hitMeshes,
      position: rig.root.position,
      velocity: new THREE.Vector3(),
      knockbackVel: new THREE.Vector3(),
      damageSparkTimer: 0.4 + Math.random() * 0.4,
      hp,
      maxHp: hp,
      stagger: 0,
      maxStagger: stats.stagger,
      staggered: false,
      staggerTimer: 0,
      alive: true,
      dying: false,
      deathTimer: 0,
      deathDir: Math.random() > 0.5 ? 1 : -1,
      isMirage,
      monocleMarkTimer: 0,
      bossPhase: 1,
      attackCooldown: 1.0 + Math.random() * 0.9,
      telegraphTimer: 0,
      telegraphDuration: 0.55,
      pendingAttack: 'none',
      lungeDir: new THREE.Vector3(),
      lungeActiveTimer: 0,
      recoilTimer: 0,
      meleeSwingTimer: 0,
      hitFlinchTimer: 0,
      lastHitZone: 'body',
      lowerYawOffset: 0,
      stridePhase: Math.random() * Math.PI * 2,
      strafeSign: Math.random() > 0.5 ? 1 : -1,
      strafeTimer: 1.5 + Math.random() * 2,
      animTime: Math.random() * 10,
      radius: isBoss ? 0.85 : isSentinel ? 0.72 : isHuntsman ? 0.65 : 0.55,
      height: 2.08 * scale,
    };

    this.enemies.push(entity);
    return entity;
  }

  private getArchetypeStats(a: EnemyArchetype): { name: string; subtitle: string; hp: number; stagger: number } {
    switch (a) {
      case 'marksman':
        return { name: '황금 가면 저격수', subtitle: 'Gilded Marksman', hp: 105, stagger: 70 };
      case 'duelist':
        return { name: '진홍의 마리오네트', subtitle: 'Crimson Blade Duelist', hp: 130, stagger: 65 };
      case 'sentinel':
        return { name: '실버리움 기사 인형', subtitle: 'Aegis Automaton', hp: 255, stagger: 120 };
      case 'huntsman':
        return {
          name: '시계태엽 사냥꾼 크로노스',
          subtitle: '은빛 탄환의 추적자 · Clockwork Huntsman',
          hp: 760,
          stagger: 165,
        };
      case 'boss':
        return {
          name: '레이디 신더',
          subtitle: '유리구두의 공작부인 · The Glass Slipper Duchess',
          hp: 1450,
          stagger: 220,
        };
    }
  }

  public applyDamage(
    enemy: EnemyEntity,
    damage: number,
    staggerDamage: number,
    callbacks: EnemyCallbacks,
    hitZone: 'head' | 'body' | 'core' = 'body',
  ): { killed: boolean; newlyStaggered: boolean; bossPhaseChanged: boolean } {
    if (!enemy.alive) return { killed: false, newlyStaggered: false, bossPhaseChanged: false };

    enemy.hp = Math.max(0, enemy.hp - damage);
    enemy.hitFlinchTimer = 0.22;
    enemy.lastHitZone = hitZone;

    let bossPhaseChanged = false;
    if (
      enemy.archetype === 'boss' &&
      !enemy.isMirage &&
      enemy.bossPhase === 1 &&
      enemy.hp > 0 &&
      enemy.hp <= enemy.maxHp * 0.5
    ) {
      enemy.bossPhase = 2;
      bossPhaseChanged = true;
      this.spawnMirageDecoys(enemy);
      callbacks.onBossPhaseTwo(enemy);
    }

    let newlyStaggered = false;
    if (!enemy.staggered && !enemy.isMirage && enemy.hp > 0) {
      enemy.stagger = Math.min(enemy.maxStagger, enemy.stagger + staggerDamage);
      if (enemy.stagger >= enemy.maxStagger) {
        enemy.staggered = true;
        enemy.staggerTimer = enemy.archetype === 'boss' || enemy.archetype === 'huntsman' ? 4.8 : 5.5;
        enemy.telegraphTimer = 0;
        enemy.pendingAttack = 'none';
        enemy.lungeActiveTimer = 0;
        newlyStaggered = true;
      }
    }

    if (enemy.hp <= 0) {
      enemy.alive = false;
      enemy.dying = true;
      enemy.deathTimer = 0;
      enemy.telegraphTimer = 0;
      enemy.pendingAttack = 'none';
      enemy.lungeActiveTimer = 0;

      // Real Lady Cinder falling shatters any remaining Mirage decoys cleanly!
      if (enemy.archetype === 'boss' && !enemy.isMirage) {
        for (const other of this.enemies) {
          if (other.alive && other.isMirage) {
            other.alive = false;
            other.dying = true;
            other.deathTimer = 0.45;
          }
        }
      }
      return { killed: true, newlyStaggered: false, bossPhaseChanged };
    }

    return { killed: false, newlyStaggered, bossPhaseChanged };
  }

  public forceParryStagger(enemy: EnemyEntity): void {
    if (!enemy.alive || enemy.isMirage) return;
    enemy.telegraphTimer = 0;
    enemy.pendingAttack = 'none';
    enemy.lungeActiveTimer = 0;
    enemy.hitFlinchTimer = 0.22;
    if (enemy.archetype === 'boss' || enemy.archetype === 'huntsman') {
      enemy.stagger = Math.min(enemy.maxStagger, enemy.stagger + 115);
      if (enemy.stagger >= enemy.maxStagger) {
        enemy.staggered = true;
        enemy.staggerTimer = 5.2;
      }
    } else {
      enemy.stagger = enemy.maxStagger;
      enemy.staggered = true;
      enemy.staggerTimer = 5.5;
    }
  }

  public findBestExecutionTarget(playerPos: THREE.Vector3, lookDir: THREE.Vector3): EnemyEntity | null {
    let best: EnemyEntity | null = null;
    let bestScore = Infinity;

    for (const e of this.enemies) {
      if (!e.alive || !e.staggered || e.isMirage) continue;
      const toEnemy = new THREE.Vector3().subVectors(e.position, playerPos);
      toEnemy.y = 0;
      const dist = toEnemy.length();
      if (dist > 6.8) continue;
      toEnemy.normalize();
      const dot = toEnemy.dot(new THREE.Vector3(lookDir.x, 0, lookDir.z).normalize());
      if (dot < 0.42) continue;
      const score = dist * (1.4 - dot);
      if (score < bestScore) {
        bestScore = score;
        best = e;
      }
    }
    return best;
  }

  public update(dt: number, playerPos: THREE.Vector3, callbacks: EnemyCallbacks): void {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      e.animTime += dt;

      // Dramatic collapsing death animation instead of instant pop-out!
      if (e.dying) {
        e.deathTimer += dt;
        updateHumanoidPose(e.rig, {
          archetype: e.archetype,
          dt,
          animTime: e.animTime,
          localMoveX: 0,
          localMoveZ: 0,
          moveSpeed: 0,
          staggered: false,
          dead: true,
          deathTimer: e.deathTimer,
          deathDir: e.deathDir,
          telegraphing: false,
          telegraphProgress: 0,
          pendingAttack: 'none',
          lungeActive: false,
          recoilTimer: 0,
          meleeSwingTimer: 0,
          hitFlinchTimer: 0,
          lastHitZone: e.lastHitZone,
          bossPhase: e.bossPhase,
          lowerYawOffset: e.lowerYawOffset,
          stridePhase: e.stridePhase,
        });
        updateEnemySniperLaser(e.rig, false, 0, playerPos, e.archetype === 'huntsman');
        // Smooth dissolve after hitting cobblestones
        if (e.deathTimer > 0.58) {
          const fade = Math.max(0, 1 - (e.deathTimer - 0.58) / 0.34);
          e.root.scale.setScalar(fade * (e.archetype === 'boss' ? 1.22 : 1.02));
        }
        if (e.deathTimer >= 0.92) {
          this.scene.remove(e.root);
          this.enemies.splice(i, 1);
        }
        continue;
      }

      if (!e.alive) continue;

      if (e.monocleMarkTimer > 0) e.monocleMarkTimer = Math.max(0, e.monocleMarkTimer - dt);
      if (e.recoilTimer > 0) e.recoilTimer = Math.max(0, e.recoilTimer - dt);
      if (e.meleeSwingTimer > 0) e.meleeSwingTimer = Math.max(0, e.meleeSwingTimer - dt);
      if (e.hitFlinchTimer > 0) e.hitFlinchTimer = Math.max(0, e.hitFlinchTimer - dt);

      // Integrate directional bullet impact knockback smoothly against arena colliders!
      if (e.knockbackVel.lengthSq() > 0.002) {
        e.position.addScaledVector(e.knockbackVel, dt);
        e.knockbackVel.multiplyScalar(Math.max(0, 1 - dt * 9.5));
        this.plaza.resolveCircleCollision(e.position, e.radius);
      } else {
        e.knockbackVel.set(0, 0, 0);
      }

      // Damaged low-HP clockwork / Silverium mechanical sparks!
      if (!e.isMirage && e.hp > 0 && e.hp < e.maxHp * 0.42) {
        e.damageSparkTimer -= dt;
        if (e.damageSparkTimer <= 0) {
          e.damageSparkTimer = e.archetype === 'boss' ? 0.35 : 0.62 + Math.random() * 0.5;
          const sparkPos = e.position.clone().add(
            new THREE.Vector3((Math.random() - 0.5) * 0.45, 1.05 + Math.random() * 0.55, (Math.random() - 0.5) * 0.45),
          );
          callbacks.onEnemyDamageSpark?.(
            sparkPos,
            e.archetype === 'boss' ? 0xff7090 : e.archetype === 'huntsman' ? 0x56f5d8 : 0x76d6ff,
          );
        }
      }

      const prevX = e.position.x;
      const prevZ = e.position.z;

      const toPlayer = new THREE.Vector3().subVectors(playerPos, e.position);
      const horizDist = Math.hypot(toPlayer.x, toPlayer.z);
      const targetYaw = Math.atan2(toPlayer.x, toPlayer.z);

      if (e.staggered) {
        e.staggerTimer -= dt;
        if (e.staggerTimer <= 0) {
          e.staggered = false;
          e.stagger = 0;
        }
      } else {
        // Smooth aim rotation toward player
        let deltaYaw = targetYaw - e.root.rotation.y;
        while (deltaYaw > Math.PI) deltaYaw -= Math.PI * 2;
        while (deltaYaw < -Math.PI) deltaYaw += Math.PI * 2;
        e.root.rotation.y += deltaYaw * Math.min(1, dt * 9.0);

        if (e.lungeActiveTimer > 0) {
          e.lungeActiveTimer -= dt;
          const lungeSpd = e.archetype === 'boss' ? 19.5 : 15.5;
          e.position.addScaledVector(e.lungeDir, lungeSpd * dt);
          this.plaza.resolveCircleCollision(e.position, e.radius);

          if (horizDist < (e.archetype === 'boss' ? 2.65 : 2.25)) {
            e.lungeActiveTimer = 0;
            e.meleeSwingTimer = 0.42;
            callbacks.onMeleeStrike(e, e.archetype === 'boss' ? 22 : 16, 3.0, true);
          }
        } else if (e.telegraphTimer > 0) {
          e.telegraphTimer -= dt;
          if (e.telegraphTimer <= 0) {
            this.executePendingAttack(e, playerPos, callbacks);
          }
        } else {
          // Tactical Victorian Strafe & Positioning AI
          e.strafeTimer -= dt;
          if (e.strafeTimer <= 0) {
            e.strafeTimer = 1.4 + Math.random() * 1.8;
            e.strafeSign *= -1;
          }

          const forward = new THREE.Vector3(toPlayer.x, 0, toPlayer.z).normalize();
          const right = new THREE.Vector3(-forward.z, 0, forward.x);

          let moveSpeed = 3.8;
          const moveVec = new THREE.Vector3();

          if (e.archetype === 'marksman') {
            moveSpeed = 3.4;
            if (horizDist > 16) moveVec.add(forward);
            else if (horizDist < 9.5) moveVec.addScaledVector(forward, -0.8);
            moveVec.addScaledVector(right, e.strafeSign * 0.85);
          } else if (e.archetype === 'huntsman') {
            moveSpeed = 5.6;
            if (horizDist > 18) moveVec.add(forward);
            else if (horizDist < 10.5) moveVec.addScaledVector(forward, -0.75);
            moveVec.addScaledVector(right, e.strafeSign * 1.0);
          } else if (e.archetype === 'duelist') {
            moveSpeed = 5.4;
            if (horizDist > 5.8) moveVec.add(forward);
            moveVec.addScaledVector(right, e.strafeSign * 0.72);
          } else if (e.archetype === 'sentinel') {
            moveSpeed = 2.65;
            if (horizDist > 3.6) moveVec.add(forward);
            moveVec.addScaledVector(right, e.strafeSign * 0.25);
          } else {
            moveSpeed = e.bossPhase === 2 ? 6.2 : 4.7;
            if (horizDist > 13.5) moveVec.add(forward);
            else if (horizDist < 6.5) moveVec.addScaledVector(forward, -0.55);
            moveVec.addScaledVector(right, e.strafeSign * 0.95);
          }

          if (moveVec.lengthSq() > 0.01) {
            moveVec.normalize();
            e.position.addScaledVector(moveVec, moveSpeed * dt);
          }

          for (const other of this.enemies) {
            if (other === e || !other.alive) continue;
            const dx = e.position.x - other.position.x;
            const dz = e.position.z - other.position.z;
            const dSq = dx * dx + dz * dz;
            const minSep = e.radius + other.radius + 0.85;
            if (dSq < minSep * minSep && dSq > 1e-4) {
              const d = Math.sqrt(dSq);
              e.position.x += (dx / d) * (minSep - d) * dt * 4;
              e.position.z += (dz / d) * (minSep - d) * dt * 4;
            }
          }

          this.plaza.resolveCircleCollision(e.position, e.radius);

          e.attackCooldown -= dt;
          if (e.attackCooldown <= 0) {
            this.beginAttackTelegraph(e, horizDist, callbacks);
          }
        }
      }

      // Compute true world velocity -> local character axes for independent Lower-Body Gait Kinematics!
      const safeDt = Math.max(dt, 0.001);
      const vx = (e.position.x - prevX) / safeDt;
      const vz = (e.position.z - prevZ) / safeDt;
      e.velocity.set(vx, 0, vz);
      const actualSpeed = Math.hypot(vx, vz);

      const sinY = Math.sin(e.root.rotation.y);
      const cosY = Math.cos(e.root.rotation.y);
      // Forward axis of character root is (+sinY, +cosY), Right axis is (+cosY, -sinY)
      const localMoveZ = vx * sinY + vz * cosY;
      const localMoveX = vx * cosY - vz * sinY;

      const teleProg = e.telegraphDuration > 0 ? 1 - e.telegraphTimer / e.telegraphDuration : 0;
      const animOut = updateHumanoidPose(e.rig, {
        archetype: e.archetype,
        dt,
        animTime: e.animTime,
        localMoveX,
        localMoveZ,
        moveSpeed: actualSpeed,
        staggered: e.staggered,
        dead: false,
        deathTimer: 0,
        deathDir: e.deathDir,
        telegraphing: e.telegraphTimer > 0,
        telegraphProgress: teleProg,
        pendingAttack: e.pendingAttack,
        lungeActive: e.lungeActiveTimer > 0,
        recoilTimer: e.recoilTimer,
        meleeSwingTimer: e.meleeSwingTimer,
        hitFlinchTimer: e.hitFlinchTimer,
        lastHitZone: e.lastHitZone,
        bossPhase: e.bossPhase,
        lowerYawOffset: e.lowerYawOffset,
        stridePhase: e.stridePhase,
      });
      e.lowerYawOffset = animOut.lowerYawOffset;
      e.stridePhase = animOut.stridePhase;

      // Project CoD Sniper Targeting Laser from barrel tip directly onto player during Marksman/Huntsman aim telegraph!
      const showLaser =
        !e.staggered &&
        e.telegraphTimer > 0 &&
        (e.pendingAttack === 'shoot' || e.pendingAttack === 'huntsmanSnipe' || e.pendingAttack === 'huntsmanScatter') &&
        (e.archetype === 'marksman' || e.archetype === 'huntsman');
      const laserTarget = new THREE.Vector3(playerPos.x, playerPos.y - 0.16, playerPos.z);
      updateEnemySniperLaser(e.rig, showLaser, teleProg, laserTarget, e.archetype === 'huntsman');
    }
  }

  private beginAttackTelegraph(e: EnemyEntity, dist: number, callbacks: EnemyCallbacks): void {
    if (e.archetype === 'marksman') {
      e.pendingAttack = 'shoot';
      e.telegraphDuration = 0.56;
      e.telegraphTimer = e.telegraphDuration;
      e.attackCooldown = 2.15 + Math.random() * 0.7;
    } else if (e.archetype === 'duelist') {
      if (dist < 10.5) {
        e.pendingAttack = 'lunge';
        e.telegraphDuration = 0.48;
        e.telegraphTimer = e.telegraphDuration;
        e.attackCooldown = 1.9 + Math.random() * 0.6;
      } else {
        e.attackCooldown = 0.4;
      }
    } else if (e.archetype === 'sentinel') {
      if (dist < 5.6) {
        e.pendingAttack = 'slam';
        e.telegraphDuration = 0.72;
        e.telegraphTimer = e.telegraphDuration;
        e.attackCooldown = 2.6;
      } else {
        e.pendingAttack = 'shoot';
        e.telegraphDuration = 0.65;
        e.telegraphTimer = e.telegraphDuration;
        e.attackCooldown = 2.8;
      }
    } else if (e.archetype === 'huntsman') {
      const roll = Math.random();
      if (roll < 0.34) {
        callbacks.onEnemyTeleportVfx(e.position.clone().add(new THREE.Vector3(0, 1.2, 0)));
        const angle = Math.atan2(e.position.z, e.position.x) + (Math.random() > 0.5 ? 1.15 : -1.15);
        e.position.set(Math.cos(angle) * 14.5, 0, Math.sin(angle) * 14.5);
        this.plaza.resolveCircleCollision(e.position, e.radius);
        callbacks.onEnemyTeleportVfx(e.position.clone().add(new THREE.Vector3(0, 1.2, 0)));
      }
      if (roll < 0.52) {
        e.pendingAttack = 'huntsmanSnipe';
        e.telegraphDuration = 0.7;
      } else {
        e.pendingAttack = 'huntsmanScatter';
        e.telegraphDuration = 0.52;
      }
      e.telegraphTimer = e.telegraphDuration;
      e.attackCooldown = 1.85;
    } else {
      // BOSS: Lady Cinder (or Mirage Decoy)
      const roll = Math.random();
      if (!e.isMirage && e.bossPhase === 2 && roll < 0.24) {
        callbacks.onEnemyTeleportVfx(e.position.clone().add(new THREE.Vector3(0, 1.2, 0)));
        const angle = Math.random() * Math.PI * 2;
        e.position.set(Math.cos(angle) * 14, 0, Math.sin(angle) * 14);
        this.plaza.resolveCircleCollision(e.position, e.radius);
        callbacks.onEnemyTeleportVfx(e.position.clone().add(new THREE.Vector3(0, 1.2, 0)));
      }

      if (e.isMirage) {
        e.pendingAttack = 'shoot';
        e.telegraphDuration = 0.62;
        e.attackCooldown = 2.8;
      } else if (dist < 13 && roll < 0.42) {
        e.pendingAttack = 'bossWaltz';
        e.telegraphDuration = e.bossPhase === 2 ? 0.52 : 0.62;
        e.attackCooldown = e.bossPhase === 2 ? 1.55 : 2.15;
      } else if (roll < 0.74) {
        e.pendingAttack = 'bossVolley';
        e.telegraphDuration = 0.54;
        e.attackCooldown = e.bossPhase === 2 ? 1.55 : 2.15;
      } else {
        e.pendingAttack = 'bossBlades';
        e.telegraphDuration = 0.64;
        e.attackCooldown = e.bossPhase === 2 ? 1.55 : 2.15;
      }
      e.telegraphTimer = e.telegraphDuration;
    }
  }

  private executePendingAttack(e: EnemyEntity, playerPos: THREE.Vector3, callbacks: EnemyCallbacks): void {
    const attack = e.pendingAttack;
    e.pendingAttack = 'none';

    // Read real world muzzle position from the enemy's sculpted barrel tip!
    e.root.updateMatrixWorld(true);
    const origin = new THREE.Vector3();
    e.rig.muzzleRight.getWorldPosition(origin);
    const target = playerPos.clone().add(new THREE.Vector3(0, -0.15, 0));
    const dir = new THREE.Vector3().subVectors(target, origin).normalize();

    if (attack === 'shoot') {
      const color = e.isMirage ? 0x8be8ff : e.archetype === 'sentinel' ? 0x76d6ff : 0xff627a;
      e.recoilTimer = 0.3;
      triggerEnemyMuzzleFlash(e.rig, false);
      callbacks.onEnemyMuzzleVfx?.(origin, color);
      this.spawnEnemyProjectile(
        origin,
        dir,
        e.archetype === 'sentinel' ? 23 : 27,
        e.isMirage ? 8 : e.archetype === 'sentinel' ? 16 : 12,
        color,
        e.id,
        callbacks,
      );
    } else if (attack === 'huntsmanSnipe') {
      e.recoilTimer = 0.34;
      triggerEnemyMuzzleFlash(e.rig, false);
      callbacks.onEnemyMuzzleVfx?.(origin, 0x56f5d8);
      this.spawnEnemyProjectile(origin, dir, 35, 22, 0x56f5d8, e.id, callbacks, true);
    } else if (attack === 'huntsmanScatter') {
      e.recoilTimer = 0.32;
      triggerEnemyMuzzleFlash(e.rig, false);
      callbacks.onEnemyMuzzleVfx?.(origin, 0xffcc66);
      for (const offset of [-0.11, 0, 0.11]) {
        const shotDir = dir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), offset);
        this.spawnEnemyProjectile(origin, shotDir, 26, 13, 0xffcc66, e.id, callbacks);
      }
    } else if (attack === 'lunge' || attack === 'bossWaltz') {
      e.lungeDir.set(playerPos.x - e.position.x, 0, playerPos.z - e.position.z).normalize();
      e.lungeActiveTimer = attack === 'bossWaltz' ? 0.44 : 0.36;
    } else if (attack === 'slam') {
      e.meleeSwingTimer = 0.42;
      callbacks.onShockwaveSlam(e.position.clone(), 5.8, 20);
    } else if (attack === 'bossVolley') {
      e.recoilTimer = 0.32;
      triggerEnemyMuzzleFlash(e.rig, false);
      triggerEnemyMuzzleFlash(e.rig, true);
      callbacks.onEnemyMuzzleVfx?.(origin, 0xff5a7a);
      const shots = e.bossPhase === 2 ? 5 : 3;
      const spreadStep = 0.085;
      for (let i = 0; i < shots; i++) {
        const offset = (i - (shots - 1) / 2) * spreadStep;
        const shotDir = dir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), offset);
        this.spawnEnemyProjectile(origin, shotDir, 25, 13, 0xff5a7a, e.id, callbacks);
      }
    } else if (attack === 'bossBlades') {
      e.meleeSwingTimer = 0.36;
      const count = e.bossPhase === 2 ? 4 : 3;
      for (let i = 0; i < count; i++) {
        const sideOffset = (i - (count - 1) / 2) * 1.1;
        const right = new THREE.Vector3(-dir.z, 0, dir.x);
        const startPos = origin.clone().addScaledVector(right, sideOffset).add(new THREE.Vector3(0, 0.55, 0));
        const bladeDir = new THREE.Vector3().subVectors(target, startPos).normalize();
        this.spawnEnemyProjectile(startPos, bladeDir, 24, 15, 0x9ceeff, e.id, callbacks, true);
      }
    }
  }

  private spawnEnemyProjectile(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    speed: number,
    damage: number,
    color: number,
    ownerId: number,
    callbacks: EnemyCallbacks,
    isCrystalBlade = false,
  ): void {
    const group = new THREE.Group();
    group.position.copy(origin);

    const core = new THREE.Mesh(
      isCrystalBlade ? new THREE.ConeGeometry(0.08, 0.85, 4) : new THREE.SphereGeometry(0.11, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
    );
    if (isCrystalBlade) core.rotation.x = Math.PI / 2;
    group.add(core);

    const aura = new THREE.Mesh(
      isCrystalBlade ? new THREE.ConeGeometry(0.16, 1.05, 4) : new THREE.SphereGeometry(0.22, 8, 8),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    if (isCrystalBlade) aura.rotation.x = Math.PI / 2;
    group.add(aura);

    group.lookAt(origin.clone().add(dir));
    this.scene.add(group);

    callbacks.onFireProjectile({
      mesh: group,
      position: group.position,
      velocity: dir.clone().multiplyScalar(speed),
      fromPlayer: false,
      deflected: false,
      damage,
      staggerDamage: 45,
      parryable: true,
      life: 4.5,
      ownerId,
      color,
    });
  }

  public projectHudBars(camera: THREE.Camera, width: number, height: number): EnemyHudProjection[] {
    const out: EnemyHudProjection[] = [];
    const worldHead = new THREE.Vector3();

    for (const e of this.enemies) {
      if (!e.alive) continue;
      if ((e.archetype === 'boss' || e.archetype === 'huntsman') && !e.isMirage && e.monocleMarkTimer <= 0) {
        continue;
      }
      worldHead.copy(e.position);
      worldHead.y += e.height + 0.38;
      const dist = camera.position.distanceTo(worldHead);
      worldHead.project(camera);

      const visible =
        worldHead.z >= -1 &&
        worldHead.z <= 1 &&
        Math.abs(worldHead.x) <= 0.92 &&
        Math.abs(worldHead.y) <= 0.9 &&
        dist < 38;
      out.push({
        id: e.id,
        name: e.name,
        archetype: e.archetype,
        screenX: (worldHead.x * 0.5 + 0.5) * width,
        screenY: (-worldHead.y * 0.5 + 0.5) * height,
        visible,
        hpRatio: e.hp / e.maxHp,
        staggerRatio: e.stagger / e.maxStagger,
        staggered: e.staggered,
        telegraphing: e.telegraphTimer > 0,
        isMirage: e.isMirage,
        marked: e.monocleMarkTimer > 0,
        distance: dist,
      });
    }
    return out;
  }
}
