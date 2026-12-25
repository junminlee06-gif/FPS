import './styles/main.css';
import { GameEngine } from './game/GameEngine';
import { HudController } from './ui/HudController';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;

let engine: GameEngine | null = null;

const hud = new HudController({
  onStartGame: (mode) => engine?.startNewGame(mode),
  onResumeGame: () => engine?.resumeGame(),
  onReturnToTitle: () => engine?.returnToTitle(),
  onSettingsChange: (next) => engine?.applySettings(next),
});

engine = new GameEngine(canvas, {
  onHudUpdate: (snapshot) => hud.render(snapshot),
  onFloatingDamage: (evt) => hud.spawnFloatingDamage(evt),
  onCombatFeed: (item) => hud.pushCombatFeed(item),
  onPhaseChange: (phase) => hud.onPhaseChange(phase),
});

window.addEventListener('beforeunload', () => {
  engine?.dispose();
});
