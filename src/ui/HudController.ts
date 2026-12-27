import { CombatFeedItem, FloatingDamageEvent, GameMode, GamePhase, GameSettings, HudSnapshot, StyleRank } from '../types';

const STYLE_LABELS: Record<StyleRank, string> = {
  D: 'DETECTIVE',
  C: 'CLUE SEEKER',
  B: 'BRILLIANT',
  A: 'ART NOUVEAU',
  S: 'SILVER BLADE',
  SS: 'STYLISH DUELIST',
  SSS: 'SILVERNIA LEGEND',
};

export interface HudCallbacks {
  onStartGame: (mode: GameMode) => void;
  onResumeGame: () => void;
  onReturnToTitle: () => void;
  onSettingsChange: (next: Partial<GameSettings>) => void;
}

export class HudController {
  private readonly titleScreen = document.getElementById('title-screen') as HTMLElement;
  private readonly hudLayer = document.getElementById('hud-layer') as HTMLElement;

  // FX overlays
  private readonly fxBulletTime = document.getElementById('fx-bullet-time') as HTMLElement;
  private readonly fxMonocle = document.getElementById('fx-monocle') as HTMLElement;
  private readonly fxDamage = document.getElementById('fx-damage') as HTMLElement;
  private readonly fxParry = document.getElementById('fx-parry') as HTMLElement;
  private readonly fxExecute = document.getElementById('fx-execute') as HTMLElement;

  // World projection containers
  private readonly enemyBarsContainer = document.getElementById('enemy-bars-container') as HTMLElement;
  private readonly floatingDmgContainer = document.getElementById('floating-damage-container') as HTMLElement;
  private readonly combatFeedEl = document.getElementById('combat-feed') as HTMLElement;
  private readonly enemyBarNodes = new Map<number, HTMLElement>();

  // Top-left astrolabe radar, compass & act/clue panel
  private readonly radarCanvas = document.getElementById('hud-radar-canvas') as HTMLCanvasElement;
  private readonly radarCtx = this.radarCanvas.getContext('2d')!;
  private readonly compassCanvas = document.getElementById('hud-compass-canvas') as HTMLCanvasElement;
  private readonly compassCtx = this.compassCanvas.getContext('2d')!;
  private readonly headingDegEl = document.getElementById('hud-heading-deg') as HTMLElement;
  private readonly waveCounterEl = document.getElementById('hud-wave-counter') as HTMLElement;
  private readonly fpsEl = document.getElementById('hud-fps') as HTMLElement;
  private readonly waveTitleEl = document.getElementById('hud-wave-title') as HTMLElement;
  private readonly enemiesLeftEl = document.getElementById('hud-enemies-left') as HTMLElement;
  private readonly cluesCountEl = document.getElementById('hud-clues-count') as HTMLElement;
  private readonly buffStripEl = document.getElementById('hud-buff-strip') as HTMLElement;

  // Boss bar & cut-in
  private readonly bossBarEl = document.getElementById('hud-boss-bar') as HTMLElement;
  private readonly bossPortraitImg = document.getElementById('boss-portrait-img') as HTMLImageElement;
  private readonly bossPhaseBadge = document.getElementById('boss-phase-badge') as HTMLElement;
  private readonly bossNameEl = document.getElementById('boss-name') as HTMLElement;
  private readonly bossSubEl = document.getElementById('boss-subtitle') as HTMLElement;
  private readonly bossHpTextEl = document.getElementById('boss-hp-text') as HTMLElement;
  private readonly bossHpFillEl = document.getElementById('boss-hp-fill') as HTMLElement;
  private readonly bossStaggerFillEl = document.getElementById('boss-stagger-fill') as HTMLElement;
  private readonly bossCutInEl = document.getElementById('boss-cutin') as HTMLElement;
  private readonly cutInArtImg = document.getElementById('cutin-art-img') as HTMLImageElement;
  private readonly cutInTagEl = document.getElementById('cutin-tag') as HTMLElement;
  private readonly cutInNameEl = document.getElementById('cutin-name') as HTMLElement;
  private readonly cutInKoEl = document.getElementById('cutin-ko') as HTMLElement;

  // Style rank
  private readonly styleRankEl = document.getElementById('hud-style-rank') as HTMLElement;
  private readonly styleLabelEl = document.getElementById('hud-style-label') as HTMLElement;
  private readonly styleFillEl = document.getElementById('hud-style-fill') as HTMLElement;
  private readonly scoreEl = document.getElementById('hud-score') as HTMLElement;

  // Center reticle, directional damage arcs, medal & prompts
  private readonly damageArcLayer = document.getElementById('damage-arc-layer') as HTMLElement;
  private readonly damageArcNodes = new Map<number, HTMLElement>();
  private readonly crosshairEl = document.getElementById('crosshair') as HTMLElement;
  private readonly hitmarkerEl = document.getElementById('hitmarker') as HTMLElement;
  private readonly adsBreathHintEl = document.getElementById('ads-breath-hint') as HTMLElement;
  private readonly adsBreathTextEl = document.getElementById('ads-breath-text') as HTMLElement;
  private readonly medalEl = document.getElementById('hud-medal') as HTMLElement;
  private readonly medalTitleEl = document.getElementById('medal-title') as HTMLElement;
  private readonly medalSubEl = document.getElementById('medal-sub') as HTMLElement;
  private readonly reloadBarEl = document.getElementById('active-reload-bar') as HTMLElement;
  private readonly reloadCursorEl = document.getElementById('reload-cursor') as HTMLElement;
  private readonly executePromptEl = document.getElementById('execute-prompt') as HTMLElement;
  private readonly executePromptText = document.getElementById('execute-prompt-text') as HTMLElement;
  private readonly cluePromptEl = document.getElementById('clue-prompt') as HTMLElement;
  private readonly cluePromptText = document.getElementById('clue-prompt-text') as HTMLElement;
  private readonly announcementEl = document.getElementById('hud-announcement') as HTMLElement;
  private readonly announcementTitleEl = document.getElementById('announcement-title') as HTMLElement;
  private readonly announcementSubEl = document.getElementById('announcement-sub') as HTMLElement;

  // Bottom-left status
  private readonly bulletBadgeEl = document.getElementById('hud-bullet-badge') as HTMLElement;
  private readonly posturePillEl = document.getElementById('hud-posture-pill') as HTMLElement;
  private readonly hpTextEl = document.getElementById('hud-hp-text') as HTMLElement;
  private readonly hpFillEl = document.getElementById('hud-hp-fill') as HTMLElement;
  private readonly focusTextEl = document.getElementById('hud-focus-text') as HTMLElement;
  private readonly focusFillEl = document.getElementById('hud-focus-fill') as HTMLElement;
  private readonly monocleChipEl = document.getElementById('monocle-chip') as HTMLElement;
  private readonly dashPips = [
    document.getElementById('dash-pip-0') as HTMLElement,
    document.getElementById('dash-pip-1') as HTMLElement,
    document.getElementById('dash-pip-2') as HTMLElement,
  ];

  // Bottom-right 3-stance weapon & cylinder panel
  private readonly tabRevolver = document.getElementById('tab-revolver') as HTMLElement;
  private readonly tabDual = document.getElementById('tab-dual') as HTMLElement;
  private readonly tabSabre = document.getElementById('tab-sabre') as HTMLElement;
  private readonly stanceTagEl = document.getElementById('hud-stance-tag') as HTMLElement;
  private readonly weaponNameEl = document.getElementById('hud-weapon-name') as HTMLElement;
  private readonly ammoCurEl = document.getElementById('hud-ammo-cur') as HTMLElement;
  private readonly ammoMaxEl = document.getElementById('hud-ammo-max') as HTMLElement;
  private readonly hintLmbEl = document.getElementById('hint-lmb') as HTMLElement;
  private readonly hintRmbEl = document.getElementById('hint-rmb') as HTMLElement;
  private readonly hintQEl = document.getElementById('hint-q') as HTMLElement;
  private readonly cylRotor = document.getElementById('hud-cylinder-rotor') as unknown as SVGGElement;
  private readonly cylSlots = Array.from({ length: 6 }, (_, i) => document.getElementById(`cyl-slot-${i}`)!);

  // Native <dialog> modals
  private readonly pauseDialog = document.getElementById('pause-dialog') as HTMLDialogElement;
  private readonly dossierDialog = document.getElementById('dossier-dialog') as HTMLDialogElement;
  private readonly settingsDialog = document.getElementById('settings-dialog') as HTMLDialogElement;
  private readonly resultDialog = document.getElementById('result-dialog') as HTMLDialogElement;

  private lastSnapshot: HudSnapshot | null = null;
  private lastBuffSignature = '';
  private lastMedalId = 0;
  private currentMode: GameMode = 'campaign';
  private currentPhase: GamePhase = 'title';
  private reopenPauseAfterSubmodal = false;

  constructor(private readonly callbacks: HudCallbacks) {
    this.installClosedByFallback();
    this.bindButtonsAndSettings();
  }

  private installClosedByFallback(): void {
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const outside = (e: PointerEvent, dialog: HTMLDialogElement) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      for (const dialog of document.querySelectorAll<HTMLDialogElement>('dialog[closedby="any"]')) {
        let pressedOutside = false;
        dialog.addEventListener('pointerdown', (e) => {
          pressedOutside = outside(e, dialog);
        });
        dialog.addEventListener('pointerup', (e) => {
          if (pressedOutside && outside(e, dialog)) dialog.close();
        });
      }
    }

    for (const dialog of [this.pauseDialog, this.dossierDialog, this.settingsDialog, this.resultDialog]) {
      dialog.addEventListener('close', () => {
        dialog.returnValue = '';
      });
    }

    for (const subDialog of [this.dossierDialog, this.settingsDialog]) {
      subDialog.addEventListener('close', () => {
        if (this.reopenPauseAfterSubmodal && this.currentPhase === 'paused') {
          this.reopenPauseAfterSubmodal = false;
          if (!this.pauseDialog.open) this.pauseDialog.showModal();
        }
      });
    }
  }

  private bindButtonsAndSettings(): void {
    document.getElementById('btn-play')?.addEventListener('click', () => {
      this.currentMode = 'campaign';
      this.callbacks.onStartGame('campaign');
    });
    document.getElementById('btn-endless')?.addEventListener('click', () => {
      this.currentMode = 'endless';
      this.callbacks.onStartGame('endless');
    });
    document.getElementById('btn-dossier')?.addEventListener('click', () => {
      this.reopenPauseAfterSubmodal = false;
      this.dossierDialog.showModal();
    });
    document.getElementById('btn-settings')?.addEventListener('click', () => {
      this.reopenPauseAfterSubmodal = false;
      this.settingsDialog.showModal();
    });

    document.getElementById('btn-resume')?.addEventListener('click', () => {
      this.reopenPauseAfterSubmodal = false;
      this.pauseDialog.close();
      this.callbacks.onResumeGame();
    });
    document.getElementById('btn-pause-dossier')?.addEventListener('click', () => {
      this.reopenPauseAfterSubmodal = true;
      if (this.pauseDialog.open) this.pauseDialog.close();
      this.dossierDialog.showModal();
    });
    document.getElementById('btn-pause-settings')?.addEventListener('click', () => {
      this.reopenPauseAfterSubmodal = true;
      if (this.pauseDialog.open) this.pauseDialog.close();
      this.settingsDialog.showModal();
    });
    document.getElementById('btn-restart')?.addEventListener('click', () => {
      this.reopenPauseAfterSubmodal = false;
      this.pauseDialog.close();
      this.callbacks.onStartGame(this.currentMode);
    });
    document.getElementById('btn-to-title')?.addEventListener('click', () => {
      this.reopenPauseAfterSubmodal = false;
      this.pauseDialog.close();
      this.callbacks.onReturnToTitle();
    });

    this.pauseDialog.addEventListener('cancel', (e) => {
      e.preventDefault();
      this.reopenPauseAfterSubmodal = false;
      this.pauseDialog.close();
      this.callbacks.onResumeGame();
    });

    document.getElementById('btn-result-replay')?.addEventListener('click', () => {
      this.resultDialog.close();
      this.callbacks.onStartGame(this.currentMode);
    });
    document.getElementById('btn-result-title')?.addEventListener('click', () => {
      this.resultDialog.close();
      this.callbacks.onReturnToTitle();
    });

    const sensInput = document.getElementById('set-sensitivity') as HTMLInputElement;
    const sensVal = document.getElementById('val-sensitivity') as HTMLElement;
    sensInput.addEventListener('input', () => {
      const v = parseFloat(sensInput.value);
      sensVal.textContent = v.toFixed(2);
      this.callbacks.onSettingsChange({ sensitivity: v });
    });

    const volInput = document.getElementById('set-volume') as HTMLInputElement;
    const volVal = document.getElementById('val-volume') as HTMLElement;
    volInput.addEventListener('input', () => {
      const v = parseFloat(volInput.value);
      volVal.textContent = `${Math.round(v * 100)}%`;
      this.callbacks.onSettingsChange({ volume: v });
    });

    const fovInput = document.getElementById('set-fov') as HTMLInputElement;
    const fovVal = document.getElementById('val-fov') as HTMLElement;
    fovInput.addEventListener('input', () => {
      const v = parseInt(fovInput.value, 10);
      fovVal.textContent = `${v}°`;
      this.callbacks.onSettingsChange({ fov: v });
    });

    const qualitySelect = document.getElementById('set-quality') as HTMLSelectElement;
    const reflInput = document.getElementById('set-reflections') as HTMLInputElement;
    const bloomInput = document.getElementById('set-bloom') as HTMLInputElement;

    qualitySelect.addEventListener('change', () => {
      const q = qualitySelect.value as GameSettings['graphicsQuality'];
      const enableFx = q !== 'performance';
      reflInput.checked = enableFx;
      bloomInput.checked = enableFx;
      this.callbacks.onSettingsChange({
        graphicsQuality: q,
        reflectionsEnabled: enableFx,
        bloomEnabled: enableFx,
      });
    });

    reflInput.addEventListener('change', () => {
      this.callbacks.onSettingsChange({ reflectionsEnabled: reflInput.checked });
    });

    bloomInput.addEventListener('change', () => {
      this.callbacks.onSettingsChange({ bloomEnabled: bloomInput.checked });
    });
  }

  public onPhaseChange(phase: GamePhase): void {
    this.currentPhase = phase;
    this.titleScreen.hidden = phase !== 'title';
    this.hudLayer.hidden = phase === 'title';

    if (phase === 'paused') {
      if (!this.pauseDialog.open && !this.settingsDialog.open && !this.dossierDialog.open) {
        this.pauseDialog.showModal();
      }
    } else {
      this.reopenPauseAfterSubmodal = false;
      if (this.pauseDialog.open) this.pauseDialog.close();
    }

    if (phase === 'victory' || phase === 'defeat') {
      this.showResultDialog(phase);
    } else if (this.resultDialog.open) {
      this.resultDialog.close();
    }

    if (phase !== 'playing') {
      this.clearWorldBars();
    }
  }

  private showResultDialog(phase: 'victory' | 'defeat'): void {
    const snap = this.lastSnapshot;
    const kicker = document.getElementById('result-kicker') as HTMLElement;
    const title = document.getElementById('result-title') as HTMLElement;
    const sub = document.getElementById('result-subtitle') as HTMLElement;

    if (phase === 'victory') {
      kicker.textContent = 'CASE CLOSED · MISSION COMPLETE';
      title.textContent = '실버니아 야경 해방';
      sub.textContent = '시계태엽 사냥꾼과 유리구두의 공작부인을 제압하고 실버니아 광장의 음모를 종결했습니다.';
    } else {
      kicker.textContent = snap?.mode === 'endless' ? 'ENDLESS NIGHT RECORD' : 'INVESTIGATION FAILED';
      title.textContent = snap?.mode === 'endless' ? `WAVE ${snap.waveIndex} 도달` : '빗속에 쓰러진 탐정';
      sub.textContent = '[2] 쌍리볼버 건카타, [V] 모노클 약점 스캔, [F] 탄환 반사를 활용해 다시 도전하세요.';
    }

    if (snap) {
      const t = snap.telemetry;
      const mins = Math.floor(t.elapsedSeconds / 60)
        .toString()
        .padStart(2, '0');
      const secs = Math.floor(t.elapsedSeconds % 60)
        .toString()
        .padStart(2, '0');

      (document.getElementById('result-rank') as HTMLElement).textContent = t.peakRank;
      (document.getElementById('stat-score') as HTMLElement).textContent = snap.score.toLocaleString();
      (document.getElementById('stat-kills') as HTMLElement).textContent = String(t.kills);
      (document.getElementById('stat-headshots') as HTMLElement).textContent = String(t.headshots);
      (document.getElementById('stat-parries') as HTMLElement).textContent = String(t.parries);
      (document.getElementById('stat-executions') as HTMLElement).textContent = String(t.executions);
      (document.getElementById('stat-clues') as HTMLElement).textContent = `${t.cluesFound} / ${snap.totalClues}`;
      (document.getElementById('stat-reloads') as HTMLElement).textContent = String(t.perfectReloads);
      (document.getElementById('stat-time') as HTMLElement).textContent = `${mins}:${secs}`;
    }

    if (!this.resultDialog.open) {
      this.resultDialog.showModal();
    }
  }

  public pushCombatFeed(item: CombatFeedItem): void {
    if (!this.combatFeedEl) return;
    const li = document.createElement('li');
    li.className = 'feed-item';
    li.dataset.accent = item.accent;
    li.innerHTML = `<span class="feed-tag">${item.tag}</span><span class="feed-text">${item.text}</span>${
      item.points > 0 ? `<strong class="feed-pts">+${item.points}</strong>` : ''
    }`;
    this.combatFeedEl.prepend(li);
    while (this.combatFeedEl.children.length > 5) {
      this.combatFeedEl.lastElementChild?.remove();
    }
    window.setTimeout(() => li.remove(), 6500);
  }

  public spawnFloatingDamage(evt: FloatingDamageEvent): void {
    const el = document.createElement('div');
    el.className = 'dmg-float';
    el.dataset.kind = evt.kind;
    el.style.insetInlineStart = `${evt.screenX}px`;
    el.style.insetBlockStart = `${evt.screenY}px`;
    el.textContent = evt.label ? (evt.value > 0 ? `${evt.label} ${evt.value}` : evt.label) : String(evt.value);

    this.floatingDmgContainer.appendChild(el);
    window.setTimeout(() => el.remove(), 840);
  }

  public render(snap: HudSnapshot): void {
    this.lastSnapshot = snap;

    this.fxBulletTime.style.setProperty('--bt-alpha', snap.bulletTimeActive ? '1' : '0');
    this.fxMonocle.style.setProperty('--monocle-alpha', snap.monocleScanActive ? '0.65' : snap.monocleFlash.toFixed(3));
    this.fxDamage.style.setProperty('--dmg-alpha', snap.damageFlash.toFixed(3));
    this.fxParry.style.setProperty('--parry-alpha', snap.parryFlash.toFixed(3));
    this.fxExecute.style.setProperty('--exec-alpha', snap.executeFlash.toFixed(3));

    if (snap.phase !== 'playing') return;

    this.waveCounterEl.textContent =
      snap.mode === 'endless' ? `ENDLESS · WAVE ${snap.waveIndex}` : `ACT ${snap.waveIndex} / ${snap.totalWaves}`;
    this.fpsEl.textContent = `${snap.fps} FPS`;
    this.waveTitleEl.textContent = snap.waveTitle;
    this.enemiesLeftEl.textContent = String(snap.enemiesRemaining);
    this.cluesCountEl.textContent = `${snap.cluesDiscovered} / ${snap.totalClues}`;

    const buffSig = snap.activeBuffs.join('|');
    if (buffSig !== this.lastBuffSignature) {
      this.lastBuffSignature = buffSig;
      this.buffStripEl.innerHTML = snap.activeBuffs.map((b) => `<span class="buff-pill">${b}</span>`).join('');
    }

    // Dynamic Boss Bar (Clockwork Huntsman OR Lady Cinder)
    this.bossBarEl.hidden = !snap.boss.active;
    if (snap.boss.active) {
      if (this.bossPortraitImg.getAttribute('src') !== snap.boss.portraitSrc) {
        this.bossPortraitImg.setAttribute('src', snap.boss.portraitSrc);
      }
      this.bossPhaseBadge.textContent =
        snap.boss.archetype === 'huntsman'
          ? 'MID-BOSS'
          : snap.boss.phase === 2
            ? 'PHASE II · ECLIPSE'
            : 'PHASE I';
      this.bossNameEl.textContent = snap.boss.name;
      this.bossSubEl.textContent = snap.boss.subtitle;
      this.bossHpTextEl.textContent = `${snap.boss.hp} / ${snap.boss.maxHp}`;
      this.bossHpFillEl.style.setProperty('--boss-hp', `${(snap.boss.hp / snap.boss.maxHp) * 100}%`);
      this.bossStaggerFillEl.style.setProperty('--boss-stagger', `${(snap.boss.stagger / snap.boss.maxStagger) * 100}%`);
    }

    // Dynamic Boss Cut-In
    this.bossCutInEl.hidden = snap.bossCutInTimer <= 0;
    if (snap.bossCutInTimer > 0) {
      const isHuntsman = snap.bossCutInArchetype === 'huntsman';
      const targetSrc = isHuntsman ? './assets/huntsman_midboss.jpg' : './assets/lady_cinder_boss.jpg';
      if (this.cutInArtImg.getAttribute('src') !== targetSrc) {
        this.cutInArtImg.setAttribute('src', targetSrc);
      }
      this.cutInTagEl.textContent = isHuntsman
        ? 'SYNDICATE ASSASSIN · MID-BOSS'
        : 'DARK FAIRY TALE · FINAL BOSS';
      this.cutInNameEl.textContent = isHuntsman ? 'CLOCKWORK HUNTSMAN' : 'LADY CINDER';
      this.cutInKoEl.textContent = isHuntsman
        ? '은빛 탄환의 추적자 · 시계태엽 사냥꾼 크로노스'
        : '유리구두의 공작부인 · 레이디 신더';
    }

    // Style rank
    this.styleRankEl.textContent = snap.styleRank;
    this.styleRankEl.dataset.rank = snap.styleRank;
    this.styleLabelEl.textContent = STYLE_LABELS[snap.styleRank];
    this.styleFillEl.style.setProperty('--style-prog', `${snap.styleRankProgress * 100}%`);
    this.scoreEl.textContent = snap.score.toLocaleString();

    // Dynamic CoD Blooming Crosshair & 4-State Hitmarker (fades clean to 0 in full ADS for 3D iron sights!)
    const gapPx = Math.round(3 + snap.crosshairSpread * 22);
    this.crosshairEl.style.setProperty('--ch-gap', `${gapPx}px`);
    const chOpacity =
      snap.adsAmount > 0.68
        ? Math.max(0, 1 - (snap.adsAmount - 0.68) / 0.24) * 0.6
        : snap.sprinting
          ? 0.56
          : 0.92;
    this.crosshairEl.style.setProperty('--ch-opacity', chOpacity.toFixed(2));
    this.crosshairEl.style.setProperty(
      '--ch-color',
      snap.parryActive ? '#ffe280' : snap.overchargedRounds > 0 ? '#98eeff' : '#fff4d6',
    );
    this.hitmarkerEl.dataset.kind = snap.hitmarkerKind;

    // ADS Steady Breath prompt
    const showBreathHint = snap.adsAmount > 0.72 && !snap.reloading;
    this.adsBreathHintEl.hidden = !showBreathHint;
    if (showBreathHint) {
      this.adsBreathHintEl.dataset.steady = snap.steadyBreath ? 'true' : 'false';
      this.adsBreathTextEl.textContent = snap.steadyBreath ? '호흡 고정 완료 · STEADY LOCKED' : '호흡 고정 (STEADY AIM)';
    }

    // CoD Combat Medal Banner
    const showMedal = snap.activeMedal !== null && snap.activeMedalTimer > 0;
    this.medalEl.hidden = !showMedal;
    if (showMedal && snap.activeMedal) {
      if (snap.activeMedal.id !== this.lastMedalId) {
        this.lastMedalId = snap.activeMedal.id;
        this.medalEl.dataset.accent = snap.activeMedal.accent;
        this.medalTitleEl.textContent = snap.activeMedal.title;
        this.medalSubEl.textContent = snap.activeMedal.subtitle;
        // Re-trigger pop-in animation smoothly on consecutive medals
        this.medalEl.style.animation = 'none';
        void this.medalEl.offsetWidth;
        this.medalEl.style.animation = '';
      }
    }

    // Active Reload bar
    this.reloadBarEl.hidden = !snap.reloading;
    if (snap.reloading) {
      this.reloadCursorEl.style.setProperty('--reload-pos', `${snap.reloadProgress * 100}%`);
    }

    // Execution & Clue Inspect prompts
    this.executePromptEl.hidden = !snap.canExecuteTarget;
    if (snap.canExecuteTarget) {
      this.executePromptText.textContent = `${snap.executeTargetName} · 고속 발도 처형`;
    }

    const showClue = !snap.canExecuteTarget && snap.nearbyClueTitle.length > 0;
    this.cluePromptEl.hidden = !showClue;
    if (showClue) {
      this.cluePromptText.textContent = `증거 조사 · ${snap.nearbyClueTitle}`;
    }

    this.announcementEl.hidden = snap.announcement.length === 0;
    if (snap.announcement.length > 0) {
      this.announcementTitleEl.textContent = snap.announcement;
      this.announcementSubEl.textContent = snap.announcementSub;
    }

    // Bottom-left status & live CoD posture pill
    this.bulletBadgeEl.hidden = !snap.bulletTimeActive && !snap.monocleScanActive;
    this.bulletBadgeEl.textContent = snap.bulletTimeActive ? 'RESONANCE' : 'MONOCLE';

    let postureText = '';
    let postureKind: 'silver' | 'gold' = 'silver';
    if (snap.sliding) {
      postureText = 'SLIDE · TAC';
      postureKind = 'gold';
    } else if (snap.steadyBreath) {
      postureText = 'STEADY AIM';
      postureKind = 'silver';
    } else if (snap.sprinting) {
      postureText = 'TAC-SPRINT';
      postureKind = 'silver';
    } else if (snap.crouching) {
      postureText = 'CROUCH';
      postureKind = 'gold';
    } else if (snap.inspecting) {
      postureText = 'INSPECT';
      postureKind = 'gold';
    }
    this.posturePillEl.hidden = postureText.length === 0;
    if (postureText) {
      this.posturePillEl.textContent = postureText;
      this.posturePillEl.dataset.kind = postureKind;
    }

    this.hpTextEl.textContent = `${snap.hp} / ${snap.maxHp}`;
    this.hpFillEl.style.setProperty('--hp-pct', `${(snap.hp / snap.maxHp) * 100}%`);
    this.focusTextEl.textContent = `${snap.focus}%`;
    this.focusFillEl.style.setProperty('--focus-pct', `${(snap.focus / snap.maxFocus) * 100}%`);

    this.dashPips.forEach((pip, i) => {
      pip.hidden = i >= snap.maxDashCharges;
      pip.dataset.ready = i < snap.dashCharges ? 'true' : 'false';
    });
    this.monocleChipEl.dataset.ready = snap.monocleCooldownRatio >= 0.99 ? 'true' : 'false';

    // Bottom-right 3-stance & cylinder
    this.tabRevolver.dataset.active = snap.stance === 'revolver' ? 'true' : 'false';
    this.tabDual.dataset.active = snap.stance === 'dual' ? 'true' : 'false';
    this.tabSabre.dataset.active = snap.stance === 'sabre' ? 'true' : 'false';

    if (snap.stance === 'dual') {
      this.stanceTagEl.textContent = snap.overchargedRounds > 0 ? 'DUAL SILVERIUM' : 'AKIMBO REVOLVERS';
      this.weaponNameEl.textContent = 'ECLIPSE DUET';
      this.hintLmbEl.textContent = '교대 속사';
      this.hintRmbEl.textContent = '동시 쌍발 사격';
      this.hintQEl.textContent = '건카타 연사';
    } else if (snap.stance === 'sabre') {
      this.stanceTagEl.textContent = `SABRE COMBO ${snap.sabreComboStep}/3`;
      this.weaponNameEl.textContent = 'NOCTURNE';
      this.hintLmbEl.textContent = '3단 검술 · 검기';
      this.hintRmbEl.textContent = '즉시 패링';
      this.hintQEl.textContent = '패닝 전환';
    } else {
      this.stanceTagEl.textContent = snap.overchargedRounds > 0 ? 'SILVERIUM OVERCHARGE' : 'REVOLVER MAIN';
      this.weaponNameEl.textContent = 'ARGENTUM VI';
      this.hintLmbEl.textContent = '정밀 사격';
      this.hintRmbEl.textContent = '3D 정조준';
      this.hintQEl.textContent = '패닝 속사';
    }

    this.ammoCurEl.textContent = String(snap.ammo);
    this.ammoMaxEl.textContent = String(snap.maxAmmo);
    this.ammoCurEl.dataset.overcharged = snap.overchargedRounds > 0 ? 'true' : 'false';

    this.cylRotor.setAttribute('transform', `rotate(${snap.cylinderAngleDeg.toFixed(1)} 50 50)`);
    const shownSlots = snap.stance === 'dual' ? Math.ceil(snap.ammo / 2) : snap.ammo;
    const shownSilver = snap.stance === 'dual' ? Math.ceil(snap.overchargedRounds / 2) : snap.overchargedRounds;
    for (let i = 0; i < 6; i++) {
      const slot = this.cylSlots[i];
      if (i < shownSlots) {
        slot.dataset.state = i < shownSilver ? 'silver' : 'loaded';
      } else {
        slot.dataset.state = 'empty';
      }
    }

    this.renderCompass(snap);
    this.renderRadar(snap);
    this.syncDamageArcs(snap);
    this.syncEnemyBars(snap);
  }

  private renderCompass(snap: HudSnapshot): void {
    const ctx = this.compassCtx;
    const w = this.compassCanvas.width;
    const h = this.compassCanvas.height;
    ctx.clearRect(0, 0, w, h);

    const heading = snap.playerHeadingDeg;
    const cardinals = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const cardIdx = Math.round(heading / 45) % 8;
    const degInt = Math.round(heading) % 360;
    this.headingDegEl.textContent = `${String(degInt).padStart(3, '0')}° ${cardinals[cardIdx]}`;

    const pxPerDeg = w / 150; // 150-deg panoramic compass window
    const centerX = w * 0.5;
    const startDeg = Math.floor((heading - 80) / 5) * 5;
    const endDeg = Math.ceil((heading + 80) / 5) * 5;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let d = startDeg; d <= endDeg; d += 5) {
      const x = centerX + (d - heading) * pxPerDeg;
      if (x < 8 || x > w - 8) continue;
      const norm = ((d % 360) + 360) % 360;
      const isCardinal = norm % 45 === 0;
      const isMajor = norm % 15 === 0;

      ctx.strokeStyle = isCardinal ? 'rgba(242, 212, 145, 0.92)' : isMajor ? 'rgba(220, 231, 245, 0.55)' : 'rgba(220, 231, 245, 0.24)';
      ctx.lineWidth = isCardinal ? 2.4 : 1.4;
      ctx.beginPath();
      ctx.moveTo(x, h - 4);
      ctx.lineTo(x, h - (isCardinal ? 18 : isMajor ? 13 : 9));
      ctx.stroke();

      if (isCardinal) {
        const label = cardinals[Math.round(norm / 45) % 8];
        ctx.font = norm % 90 === 0 ? '900 22px Cinzel, Georgia, serif' : '700 17px Cinzel, Georgia, serif';
        ctx.fillStyle = norm === 0 ? '#8be2ff' : '#f2d491';
        ctx.fillText(label, x, 26);
      } else if (isMajor) {
        ctx.font = '600 14px Cinzel, Georgia, serif';
        ctx.fillStyle = 'rgba(206, 218, 235, 0.65)';
        ctx.fillText(String(norm), x, 27);
      }
    }

    // Live Enemy, Boss & Gold Clue markers pinned on the CoD compass tape!
    for (const m of snap.compassMarkers) {
      let diff = ((m.bearingDeg - heading + 540) % 360) - 180;
      if (Math.abs(diff) > 74) continue;
      const x = centerX + diff * pxPerDeg;
      const y = m.kind === 'clue' ? 12 : 47;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.PI / 4);
      const sz = m.kind === 'boss' ? 8 : m.alert ? 6.8 : 5.2;
      ctx.fillStyle =
        m.kind === 'clue' ? '#ffd978' : m.kind === 'boss' ? '#ff4668' : m.alert ? '#ff647c' : '#d63e52';
      ctx.fillRect(-sz * 0.5, -sz * 0.5, sz, sz);
      if (m.alert || m.kind === 'boss') {
        ctx.strokeStyle = '#fff2d2';
        ctx.lineWidth = 1.6;
        ctx.strokeRect(-sz * 0.5 - 2, -sz * 0.5 - 2, sz + 4, sz + 4);
      }
      ctx.restore();
    }
  }

  private renderRadar(snap: HudSnapshot): void {
    const ctx = this.radarCtx;
    const w = this.radarCanvas.width;
    const h = this.radarCanvas.height;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const r = w * 0.46;

    ctx.clearRect(0, 0, w, h);

    // Subtle Art Nouveau astrolabe concentric rings & cross axes
    ctx.strokeStyle = 'rgba(207, 167, 93, 0.24)';
    ctx.lineWidth = 1.6;
    for (const frac of [0.35, 0.68, 0.98]) {
      ctx.beginPath();
      ctx.arc(cx, cy, r * frac, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(207, 167, 93, 0.14)';
    ctx.beginPath();
    ctx.moveTo(cx - r, cy);
    ctx.lineTo(cx + r, cy);
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx, cy + r);
    ctx.stroke();

    // Translucent Silverium forward player FOV vision cone!
    const fovCone = ctx.createRadialGradient(cx, cy, 4, cx, cy, r * 0.96);
    fovCone.addColorStop(0, 'rgba(139, 226, 255, 0.24)');
    fovCone.addColorStop(1, 'rgba(139, 226, 255, 0.02)');
    ctx.fillStyle = fovCone;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, r * 0.96, -Math.PI * 0.5 - 0.58, -Math.PI * 0.5 + 0.58);
    ctx.closePath();
    ctx.fill();

    // Render radar blips (Barrels, Gold Clues, Enemies, Bosses)
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.014);
    for (const blip of snap.radarBlips) {
      const bx = cx + blip.relX * r;
      const by = cy + blip.relZ * r;

      if (blip.kind === 'barrel') {
        ctx.fillStyle = 'rgba(116, 224, 255, 0.85)';
        ctx.beginPath();
        ctx.arc(bx, by, 3.6, 0, Math.PI * 2);
        ctx.fill();
      } else if (blip.kind === 'clue') {
        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = '#ffe082';
        ctx.fillRect(-4.5, -4.5, 9, 9);
        ctx.restore();
      } else if (blip.kind === 'boss') {
        ctx.strokeStyle = `rgba(255, 92, 122, ${(0.45 + pulse * 0.5).toFixed(2)})`;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(bx, by, 10 + pulse * 4, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#ff4468';
        ctx.beginPath();
        ctx.arc(bx, by, 6.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#fff2ce';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      } else {
        if (blip.alert) {
          ctx.strokeStyle = `rgba(255, 110, 130, ${(0.4 + pulse * 0.55).toFixed(2)})`;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(bx, by, 7.5 + pulse * 3, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.fillStyle = blip.alert ? '#ff5c74' : '#e03e56';
        ctx.beginPath();
        ctx.arc(bx, by, 4.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Center antique-gold Detective Arrowhead pointing North/Forward
    ctx.fillStyle = '#f2d491';
    ctx.strokeStyle = '#090d16';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 9.5);
    ctx.lineTo(cx + 6.5, cy + 6.5);
    ctx.lineTo(cx, cy + 2.8);
    ctx.lineTo(cx - 6.5, cy + 6.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  private syncDamageArcs(snap: HudSnapshot): void {
    const activeIds = new Set<number>();
    for (const arc of snap.damageIndicators) {
      activeIds.add(arc.id);
      let el = this.damageArcNodes.get(arc.id);
      if (!el) {
        el = document.createElement('div');
        el.className = 'damage-arc';
        this.damageArcLayer.appendChild(el);
        this.damageArcNodes.set(arc.id, el);
      }
      el.style.rotate = `${arc.angleDeg.toFixed(1)}deg`;
      el.style.opacity = Math.max(0, Math.min(1, arc.alpha)).toFixed(3);
    }
    for (const [id, el] of this.damageArcNodes) {
      if (!activeIds.has(id)) {
        el.remove();
        this.damageArcNodes.delete(id);
      }
    }
  }

  private clearWorldBars(): void {
    for (const node of this.enemyBarNodes.values()) {
      node.remove();
    }
    this.enemyBarNodes.clear();
    for (const el of this.damageArcNodes.values()) {
      el.remove();
    }
    this.damageArcNodes.clear();
  }

  private syncEnemyBars(snap: HudSnapshot): void {
    const activeIds = new Set<number>();

    for (const bar of snap.enemyBars) {
      if (!bar.visible) continue;
      activeIds.add(bar.id);

      let node = this.enemyBarNodes.get(bar.id);
      if (!node) {
        node = document.createElement('div');
        node.className = 'enemy-world-bar';
        node.innerHTML = `
          <span class="enemy-bar-name"></span>
          <div class="enemy-bar-hp-track"><div class="enemy-bar-hp-fill"></div></div>
          <div class="enemy-bar-stagger-track"><div class="enemy-bar-stagger-fill"></div></div>
        `;
        this.enemyBarsContainer.appendChild(node);
        this.enemyBarNodes.set(bar.id, node);
      }

      node.style.insetInlineStart = `${bar.screenX.toFixed(1)}px`;
      node.style.insetBlockStart = `${bar.screenY.toFixed(1)}px`;
      node.dataset.staggered = bar.staggered ? 'true' : 'false';
      node.dataset.telegraph = bar.telegraphing ? 'true' : 'false';
      node.dataset.marked = bar.marked ? 'true' : 'false';

      const nameEl = node.children[0] as HTMLElement;
      if (bar.staggered) {
        nameEl.textContent = `[E] 처형 · ${bar.name}`;
      } else if (bar.marked) {
        nameEl.textContent = bar.isMirage ? `[환영] ${bar.name}` : `[약점 노출] ${bar.name}`;
      } else {
        nameEl.textContent = bar.name;
      }

      const hpFill = (node.children[1] as HTMLElement).firstElementChild as HTMLElement;
      hpFill.style.inlineSize = `${Math.max(0, bar.hpRatio * 100)}%`;

      const stagFill = (node.children[2] as HTMLElement).firstElementChild as HTMLElement;
      stagFill.style.inlineSize = `${Math.max(0, bar.staggerRatio * 100)}%`;
    }

    for (const [id, node] of this.enemyBarNodes) {
      if (!activeIds.has(id)) {
        node.remove();
        this.enemyBarNodes.delete(id);
      }
    }
  }
}
