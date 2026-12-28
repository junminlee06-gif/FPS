import './styles/main.css';
import { GameEngine } from './game/GameEngine';
import { HudController } from './ui/HudController';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
let engine: GameEngine | null = null;

const hud = new HudController({
  onStartMission: () => engine?.startMission(),
  onResumeGame: () => engine?.resumeGame(),
  onReturnToTitle: () => engine?.returnToTitle(),
  onSettingsChange: (next) => engine?.updateSettings(next),
});

engine = new GameEngine(canvas, {
  onHudUpdate: (snapshot) => hud.render(snapshot),
  onPhaseChange: (phase) => hud.onPhaseChange(phase),
});

window.addEventListener('beforeunload', () => {
  engine?.dispose();
});
