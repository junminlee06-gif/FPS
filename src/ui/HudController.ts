import { GamePhase, GameSettings, GraphicsQuality, HudSnapshot } from '../types';

export interface HudCallbacks {
  onStartMission: () => void;
  onResumeGame: () => void;
  onReturnToTitle: () => void;
  onSettingsChange: (next: Partial<GameSettings>) => void;
}

export class HudController {
  private readonly titleScreen = document.getElementById('title-screen')!;
  private readonly pauseScreen = document.getElementById('pause-screen')!;
  private readonly resultScreen = document.getElementById('result-screen')!;
  private readonly hudRoot = document.getElementById('hud-root')!;
  private readonly settingsDialog = document.getElementById('settings-dialog') as HTMLDialogElement;

  private readonly radarCanvas = document.getElementById('hud-radar-canvas') as HTMLCanvasElement;
  private readonly radarCtx = this.radarCanvas.getContext('2d')!;
  private readonly compassCanvas = document.getElementById('hud-compass-canvas') as HTMLCanvasElement;
  private readonly compassCtx = this.compassCanvas.getContext('2d')!;
  private readonly compassReadout = document.getElementById('hud-compass-readout')!;

  private readonly objCode = document.getElementById('hud-obj-code')!;
  private readonly objTitle = document.getElementById('hud-obj-title')!;
  private readonly objDist = document.getElementById('hud-obj-dist')!;
  private readonly fpsEl = document.getElementById('hud-fps')!;
  private readonly killFeedEl = document.getElementById('hud-killfeed')!;

  private readonly bannerEl = document.getElementById('hud-banner')!;
  private readonly bannerTitle = document.getElementById('hud-banner-title')!;
  private readonly bannerSub = document.getElementById('hud-banner-sub')!;

  private readonly damageArcLayer = document.getElementById('damage-arc-layer')!;
  private readonly crosshair = document.getElementById('crosshair')!;
  private readonly hitmarker = document.getElementById('hitmarker')!;
  private readonly aimTarget = document.getElementById('hud-aim-target')!;
  private readonly reloadWrap = document.getElementById('reload-bar-wrap')!;
  private readonly reloadSweet = document.getElementById('reload-sweet')!;
  private readonly reloadCursor = document.getElementById('reload-cursor')!;
  private readonly breathHint = document.getElementById('ads-breath-hint')!;

  private readonly posturePill = document.getElementById('hud-posture-pill')!;
  private readonly leanPill = document.getElementById('hud-lean-pill')!;
  private readonly hpFill = document.getElementById('hud-hp-fill')!;
  private readonly hpNum = document.getElementById('hud-hp-num')!;
  private readonly staminaFill = document.getElementById('hud-stamina-fill')!;

  private readonly tabRevolver = document.getElementById('tab-revolver')!;
  private readonly tabDual = document.getElementById('tab-dual')!;
  private readonly tabSabre = document.getElementById('tab-sabre')!;
  private readonly weaponName = document.getElementById('hud-weapon-name')!;
  private readonly ammoCur = document.getElementById('hud-ammo-cur')!;
  private readonly ammoRes = document.getElementById('hud-ammo-res')!;
  private readonly cylChambers = document.getElementById('cylinder-chambers')!;

  private lastKillFeedHash = '';
  private lastResultSnapshot: HudSnapshot | null = null;

  constructor(private readonly cb: HudCallbacks) {
    this.buildCylinderSvgChambers();
    this.bindControls();
  }

  private buildCylinderSvgChambers(): void {
    const ns = 'http://www.w3.org/2000/svg';
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
      const c = document.createElementNS(ns, 'circle');
      c.setAttribute('cx', (32 + Math.cos(a) * 16.5).toFixed(1));
      c.setAttribute('cy', (32 + Math.sin(a) * 16.5).toFixed(1));
      c.setAttribute('r', '5.3');
      c.setAttribute('fill', '#d2b274');
      c.setAttribute('stroke', 'rgba(0,0,0,0.6)');
      c.setAttribute('stroke-width', '1');
      this.cylChambers.appendChild(c);
    }
  }

  private bindControls(): void {
    document.getElementById('btn-play')?.addEventListener('click', () => this.cb.onStartMission());
    document.getElementById('btn-restart')?.addEventListener('click', () => this.cb.onStartMission());
    document.getElementById('btn-play-again')?.addEventListener('click', () => this.cb.onStartMission());
    document.getElementById('btn-resume')?.addEventListener('click', () => this.cb.onResumeGame());
    document.getElementById('btn-return-title')?.addEventListener('click', () => this.cb.onReturnToTitle());
    document.getElementById('btn-result-title')?.addEventListener('click', () => this.cb.onReturnToTitle());

    const openSettings = () => {
      if (!this.settingsDialog.open) this.settingsDialog.showModal();
    };
    document.getElementById('btn-open-settings')?.addEventListener('click', openSettings);
    document.getElementById('btn-pause-settings')?.addEventListener('click', openSettings);

    // Progressive light-dismiss fallback for browsers without <dialog closedby="any">
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const isOutside = (e: PointerEvent) => {
        const r = this.settingsDialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      let downOutside = false;
      this.settingsDialog.addEventListener('pointerdown', (e) => {
        downOutside = isOutside(e);
      });
      this.settingsDialog.addEventListener('pointerup', (e) => {
        if (downOutside && isOutside(e)) this.settingsDialog.close();
      });
    }

    const qSel = document.getElementById('set-quality') as HTMLSelectElement;
    const sensIn = document.getElementById('set-sens') as HTMLInputElement;
    const fovIn = document.getElementById('set-fov') as HTMLInputElement;
    const volIn = document.getElementById('set-vol') as HTMLInputElement;
    const aoIn = document.getElementById('set-ao') as HTMLInputElement;
    const bloomIn = document.getElementById('set-bloom') as HTMLInputElement;

    qSel?.addEventListener('change', () => {
      const q = qSel.value as GraphicsQuality;
      this.cb.onSettingsChange({ graphicsQuality: q });
      aoIn.checked = q !== 'performance';
      bloomIn.checked = q !== 'performance';
    });
    sensIn?.addEventListener('input', () => {
      const v = parseFloat(sensIn.value);
      document.getElementById('val-sens')!.textContent = `${v.toFixed(1)}x`;
      this.cb.onSettingsChange({ sensitivity: v });
    });
    fovIn?.addEventListener('input', () => {
      const v = parseInt(fovIn.value, 10);
      document.getElementById('val-fov')!.textContent = `${v}°`;
      this.cb.onSettingsChange({ fov: v });
    });
    volIn?.addEventListener('input', () => {
      const v = parseFloat(volIn.value);
      document.getElementById('val-vol')!.textContent = `${Math.round(v * 100)}%`;
      this.cb.onSettingsChange({ volume: v });
    });
    aoIn?.addEventListener('change', () => this.cb.onSettingsChange({ aoEnabled: aoIn.checked }));
    bloomIn?.addEventListener('change', () => this.cb.onSettingsChange({ bloomEnabled: bloomIn.checked }));
  }

  public onPhaseChange(phase: GamePhase): void {
    this.titleScreen.classList.toggle('is-visible', phase === 'title');
    this.pauseScreen.classList.toggle('is-visible', phase === 'paused');
    this.resultScreen.classList.toggle('is-visible', phase === 'victory' || phase === 'defeat');
    this.hudRoot.classList.toggle('is-active', phase === 'playing');
    this.hudRoot.setAttribute('aria-hidden', phase === 'playing' ? 'false' : 'true');

    if ((phase === 'victory' || phase === 'defeat') && this.lastResultSnapshot) {
      this.populateResult(phase, this.lastResultSnapshot);
    }
  }

  private populateResult(phase: 'victory' | 'defeat', snap: HudSnapshot): void {
    const win = phase === 'victory';
    document.getElementById('result-eyebrow')!.textContent = win ? 'MISSION ACCOMPLISHED' : 'AGENT DOWN · KIA';
    document.getElementById('result-title')!.textContent = win ? '작전 완료' : '작전 실패';
    document.getElementById('result-sub')!.textContent = win
      ? '가스등 대로에서 대성당 성소까지 모든 신디케이트 거점을 제압했습니다.'
      : '적의 화력에 쓰러졌습니다. 엄폐와 코너 피킹(Q/E)을 활용해 다시 돌파하십시오.';

    const t = snap.telemetry;
    document.getElementById('stat-kills')!.textContent = String(t.kills);
    document.getElementById('stat-headshots')!.textContent = String(t.headshots);
    const acc = t.shotsFired > 0 ? Math.round((t.shotsHit / t.shotsFired) * 100) : 0;
    document.getElementById('stat-accuracy')!.textContent = `${acc}%`;
    document.getElementById('stat-melee')!.textContent = String(t.meleeKills);
    document.getElementById('stat-parries')!.textContent = String(t.parries);
    const mins = Math.floor(t.elapsedSeconds / 60);
    const secs = Math.floor(t.elapsedSeconds % 60);
    document.getElementById('stat-time')!.textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  public render(snap: HudSnapshot): void {
    this.lastResultSnapshot = snap;
    if (snap.phase !== 'playing') return;

    this.fpsEl.textContent = `${snap.fps} FPS`;
    this.objCode.textContent = snap.objectiveCode;
    this.objTitle.textContent = snap.objectiveTitle;
    this.objDist.textContent = `${snap.objectiveDistanceM}m`;

    // Briefing banner
    this.bannerEl.classList.toggle('is-visible', snap.bannerTimer > 0 && snap.bannerTitle !== '');
    if (snap.bannerTitle) {
      this.bannerTitle.textContent = snap.bannerTitle;
      this.bannerSub.textContent = snap.bannerSubtitle;
    }

    // Dynamic crosshair + crisp ADS fadeout
    this.crosshair.classList.toggle('is-ads', snap.adsAmount > 0.45);
    this.crosshair.style.setProperty('--gap', `${Math.round(7 + snap.crosshairSpread * 24)}px`);

    // 4-State Hitmarker
    const hmVisible = snap.hitmarkerKind !== 'none' && snap.hitmarkerTimer > 0;
    this.hitmarker.className = `hitmarker${hmVisible ? ` is-visible kind-${snap.hitmarkerKind}` : ''}`;

    // Target ID under reticle (CoD style — zero floating HP bars!)
    this.aimTarget.classList.toggle('is-visible', snap.aimTargetName !== '');
    if (snap.aimTargetName) this.aimTarget.textContent = snap.aimTargetName;

    // Active reload timing bar
    this.reloadWrap.classList.toggle('is-visible', snap.reloading);
    if (snap.reloading) {
      this.reloadSweet.style.left = `${snap.reloadSweetStart * 100}%`;
      this.reloadSweet.style.width = `${(snap.reloadSweetEnd - snap.reloadSweetStart) * 100}%`;
      this.reloadCursor.style.left = `${Math.min(100, snap.reloadProgress * 100)}%`;
    }

    // Steady breath hint in 3D ADS
    this.breathHint.classList.toggle('is-visible', snap.adsAmount > 0.72 && !snap.steadyBreath);

    // Directional red damage indicator arcs
    this.damageArcLayer.innerHTML = '';
    for (const arc of snap.damageIndicators) {
      const div = document.createElement('div');
      div.className = 'damage-arc';
      div.style.rotate = `${arc.angleDeg.toFixed(1)}deg`;
      div.style.opacity = arc.alpha.toFixed(2);
      this.damageArcLayer.appendChild(div);
    }

    // Vitality & posture
    const hpPct = Math.max(0, Math.min(100, (snap.hp / snap.maxHp) * 100));
    this.hpFill.style.width = `${hpPct}%`;
    this.hpFill.classList.toggle('is-low', snap.hp <= 38);
    this.hpNum.textContent = String(snap.hp);
    this.staminaFill.style.width = `${snap.stamina}%`;

    const postureLabel = snap.sliding
      ? 'SLIDE · TAC'
      : snap.sprinting
        ? 'TAC-SPRINT'
        : snap.steadyBreath
          ? 'STEADY AIM'
          : snap.inspecting
            ? 'INSPECT'
            : snap.crouching
              ? 'CROUCH'
              : 'STAND';
    this.posturePill.textContent = postureLabel;
    this.posturePill.classList.toggle('is-accent', postureLabel !== 'STAND');
    this.leanPill.textContent = snap.leanDir === -1 ? '◀ LEAN L' : snap.leanDir === 1 ? 'LEAN R ▶' : '';

    // Weapon readout & cylinder chambers
    this.tabRevolver.classList.toggle('is-active', snap.stance === 'revolver');
    this.tabDual.classList.toggle('is-active', snap.stance === 'dual');
    this.tabSabre.classList.toggle('is-active', snap.stance === 'sabre');

    this.weaponName.textContent =
      snap.stance === 'sabre'
        ? 'NOCTURNE SABRE'
        : snap.stance === 'dual'
          ? 'TWIN .455 REVOLVERS'
          : 'ARGENTUM .455';

    this.ammoCur.textContent = snap.stance === 'sabre' ? '∞' : String(snap.ammo);
    this.ammoRes.textContent = snap.stance === 'sabre' ? 'STEEL' : String(snap.reserveAmmo);

    this.cylChambers.setAttribute('transform', `rotate(${snap.cylinderAngleDeg.toFixed(1)} 32 32)`);
    const filledChambers = snap.stance === 'dual' ? Math.ceil(snap.ammo / 2) : snap.ammo;
    const circles = this.cylChambers.children;
    for (let i = 0; i < circles.length; i++) {
      const live = snap.stance === 'sabre' ? true : i < filledChambers;
      circles[i].setAttribute(
        'fill',
        live ? (snap.overchargedRounds > 0 ? '#8ee6ff' : '#d2b274') : 'rgba(255,255,255,0.08)',
      );
    }

    // Kill feed
    const kfHash = snap.killFeed.map((k) => k.id).join(',');
    if (kfHash !== this.lastKillFeedHash) {
      this.lastKillFeedHash = kfHash;
      this.killFeedEl.innerHTML = '';
      for (const item of snap.killFeed) {
        const li = document.createElement('li');
        li.className = `kf-item accent-${item.accent}`;
        li.innerHTML = `<span class="kf-weapon">${item.weapon}</span>${
          item.headshot ? '<span class="kf-hs">HEADSHOT</span>' : ''
        }<span>${item.target}</span>`;
        this.killFeedEl.appendChild(li);
      }
    }

    this.drawCompass(snap);
    this.drawRadar(snap);
  }

  private drawCompass(snap: HudSnapshot): void {
    const ctx = this.compassCtx;
    const w = this.compassCanvas.width;
    const h = this.compassCanvas.height;
    ctx.clearRect(0, 0, w, h);

    const heading = snap.playerHeadingDeg;
    const cardinals: Record<number, string> = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
    const card = cardinals[Math.round(heading / 45) * 45 % 360] ?? '';
    this.compassReadout.textContent = `${String(Math.round(heading) % 360).padStart(3, '0')}° ${card}`;

    const pxPerDeg = 3.2;
    const center = w * 0.5;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let deg = Math.floor(heading - 75); deg <= Math.ceil(heading + 75); deg += 5) {
      const norm = ((deg % 360) + 360) % 360;
      const x = center + (deg - heading) * pxPerDeg;
      const isMajor = norm % 45 === 0;
      const isNum = norm % 15 === 0;

      ctx.strokeStyle = isMajor ? 'rgba(210,178,116,0.85)' : 'rgba(236,230,218,0.28)';
      ctx.lineWidth = isMajor ? 1.5 : 1;
      ctx.beginPath();
      ctx.moveTo(x, h - 2);
      ctx.lineTo(x, isMajor ? h - 10 : h - 6);
      ctx.stroke();

      if (cardinals[norm]) {
        ctx.font = '700 11px Cinzel, serif';
        ctx.fillStyle = norm === 0 ? '#8ee6ff' : '#d2b274';
        ctx.fillText(cardinals[norm], x, 10);
      } else if (isNum) {
        ctx.font = '500 9px Cinzel, serif';
        ctx.fillStyle = 'rgba(236,230,218,0.55)';
        ctx.fillText(String(norm), x, 10);
      }
    }

    // Objective & hostile pings along compass strip
    for (const m of snap.compassMarkers) {
      let diff = m.bearingDeg - heading;
      while (diff > 180) diff -= 360;
      while (diff < -180) diff += 360;
      if (Math.abs(diff) > 62) continue;
      const x = center + diff * pxPerDeg;
      ctx.fillStyle = m.kind === 'objective' ? '#d2b274' : m.kind === 'commander' ? '#ff5c72' : '#e64d4d';
      ctx.beginPath();
      if (m.kind === 'objective') {
        ctx.moveTo(x, 19);
        ctx.lineTo(x + 4, 23);
        ctx.lineTo(x, 27);
        ctx.lineTo(x - 4, 23);
      } else {
        ctx.arc(x, 23, m.alert ? 3.2 : 2.3, 0, Math.PI * 2);
      }
      ctx.fill();
    }
  }

  private drawRadar(snap: HudSnapshot): void {
    const ctx = this.radarCtx;
    const size = this.radarCanvas.width;
    const c = size * 0.5;
    const r = c - 8;
    ctx.clearRect(0, 0, size, size);

    // Subtle astrolabe rings & FOV wedge
    ctx.strokeStyle = 'rgba(210, 178, 116, 0.2)';
    ctx.lineWidth = 1;
    for (const frac of [0.38, 0.72, 1.0]) {
      ctx.beginPath();
      ctx.arc(c, c, r * frac, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.fillStyle = 'rgba(142, 230, 255, 0.08)';
    ctx.beginPath();
    ctx.moveTo(c, c);
    ctx.arc(c, c, r, -Math.PI * 0.5 - 0.58, -Math.PI * 0.5 + 0.58);
    ctx.closePath();
    ctx.fill();

    // Blips
    for (const b of snap.radarBlips) {
      const bx = c + b.relX * (r - 6);
      const by = c + b.relZ * (r - 6);
      if (b.kind === 'objective') {
        ctx.fillStyle = '#d2b274';
        ctx.beginPath();
        ctx.moveTo(bx, by - 5);
        ctx.lineTo(bx + 5, by);
        ctx.lineTo(bx, by + 5);
        ctx.lineTo(bx - 5, by);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillStyle = b.kind === 'commander' ? '#ff647c' : '#e44b4b';
        ctx.beginPath();
        ctx.arc(bx, by, b.alert ? 4.2 : 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Player chevron in center
    ctx.fillStyle = '#ece6da';
    ctx.beginPath();
    ctx.moveTo(c, c - 5.5);
    ctx.lineTo(c + 4, c + 4);
    ctx.lineTo(c, c + 1.8);
    ctx.lineTo(c - 4, c + 4);
    ctx.closePath();
    ctx.fill();
  }
}
