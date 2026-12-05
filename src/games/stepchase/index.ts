import '@fontsource/black-han-sans/400.css';
import '@fontsource-variable/noto-sans-kr';
import '@fontsource/orbitron/latin-600.css';
import '@fontsource/orbitron/latin-800.css';
import '@fontsource/orbitron/latin-900.css';
import './styles/main.css';
import stages from './data/stages.json';
import { GameEngine } from './engine/GameEngine';
import { SaveManager } from './systems/SaveManager';
import { SoundManager } from './systems/SoundManager';
import { UIManager } from './ui/UIManager';
import type { PlayerRole, StageConfig } from './types/game';

const STAGES: StageConfig[] = stages as StageConfig[];
const LAST_STAGE = Math.max(...STAGES.map((stage) => stage.id));

export function mountStepChase(host: HTMLElement, options: { audio: AudioContext; output: AudioNode; high: boolean }) {
  const root = document.createElement('div');
  root.className = 'stepchase';
  root.tabIndex = -1;
  root.setAttribute('aria-label', 'StepChase 게임 화면');
  root.innerHTML = '<canvas id="sc-canvas" aria-hidden="true"></canvas><div id="sc-ui"></div>';
  host.append(root);
  const canvas = root.querySelector('canvas')!;
  const save = new SaveManager();
  const sound = new SoundManager(options.audio, options.output);
  sound.setMuted(save.getData().muted);
  const events = new AbortController();
  const { signal } = events;
  const touch = matchMedia('(hover: none) and (pointer: coarse)');
  let engine: GameEngine | undefined;

  const resize = () => {
    const { clientWidth: width, clientHeight: height } = root;
    if (!width || !height) return;
    const mobile = width <= 820 || touch.matches;
    root.classList.toggle('is-mobile', mobile);
    ui.setMobile(mobile);
    engine?.resize(width, height);
  };
  const observer = new ResizeObserver(resize);
  const dispose = () => {
    observer.disconnect();
    events.abort();
    engine?.dispose();
    engine = undefined;
    sound.dispose();
    root.remove();
  };

  const ui = new UIManager(root.querySelector<HTMLElement>('#sc-ui')!, STAGES, save, {
    onSelectStage: () => engine?.startShowcase(ui.getSelectedStage()),
    onStartMatch: (stageId, mode) => {
      const stage = STAGES.find((candidate) => candidate.id === stageId);
      if (!stage || stageId > save.getData().unlockedStage) return;
      engine?.startMatch(stage, mode, save.getComputedStats());
      ui.showPlaying();
      root.focus({ preventScroll: true });
    },
    onStep: (role, action) => engine?.handleStepInput(role, action),
    onAttack: (role) => engine?.handleAttackInput(role),
    onSwitchWeapon: (role) => engine?.handleSwitchWeapon(role),
    onUseItem: (role, slot) => engine?.handleUseItem(role, slot),
    onTogglePause: () => {
      if (engine?.isRunning()) engine.setPaused(!engine.isPaused());
    },
    onReturnMenu: () => {
      engine?.startShowcase(ui.getSelectedStage());
      ui.showMenu();
    },
    onToggleMute: () => {
      const muted = !sound.isMuted();
      sound.setMuted(muted);
      save.setMuted(muted);
      ui.refresh();
    },
    onPurchaseUpgrade: (id) => {
      if (save.purchaseUpgrade(id)) {
        sound.playUpgrade();
        ui.refresh();
      }
    },
    onResetSave: () => {
      save.resetProgress();
      sound.setMuted(false);
      ui.showMenu(0);
      engine?.startShowcase(STAGES[0]);
    },
  }, signal, root);

  try {
    engine = new GameEngine(canvas, sound, {
      onHudUpdate: (snapshot) => ui.updateHud(snapshot),
      onMatchEnd: (summary) => {
        save.addCurrency(summary.goldEarned, summary.stonesEarned);
        if (summary.won) {
          if (summary.stageId === 0) save.recordTutorialClear(summary.mode === 'campaign_p1' ? 'p1' : 'p2');
          else summary.newlyUnlockedStage = save.recordStageClear(summary.stageId, summary.elapsedSec, LAST_STAGE);
        }
        ui.showResult(summary);
      },
    }, options.high);
    resize();
    engine.startShowcase(ui.getSelectedStage());
    observer.observe(root);
    touch.addEventListener('change', resize, { signal });
  } catch (error) {
    dispose();
    throw error;
  }

  const localRole = (): PlayerRole => ui.getSelectedMode() === 'campaign_p1' ? 'p1' : 'p2';
  root.addEventListener('keydown', (event) => {
    if (!engine?.isRunning() || engine.isPaused() || event.ctrlKey || event.metaKey || event.altKey) return;
    // 스페이스는 버튼에 초점이 있으면 그 버튼을 누른다. Tab은 게임 안의 버튼을 순회한다.
    if (event.code === 'Space' && event.target instanceof HTMLButtonElement) return;
    const role = localRole();
    const actions: Record<string, () => void> = {
      KeyD: () => engine?.handleStepInput(role, 'straight'),
      ArrowRight: () => engine?.handleStepInput(role, 'straight'),
      ArrowUp: () => engine?.handleStepInput(role, 'straight'),
      Space: () => engine?.handleStepInput(role, 'straight'),
      KeyA: () => engine?.handleStepInput(role, 'turn'),
      ArrowLeft: () => engine?.handleStepInput(role, 'turn'),
      ShiftLeft: () => engine?.handleStepInput(role, 'turn'),
      ShiftRight: () => engine?.handleStepInput(role, 'turn'),
      KeyF: () => engine?.handleAttackInput(role),
      KeyE: () => engine?.handleAttackInput(role),
      KeyJ: () => engine?.handleAttackInput(role),
      KeyQ: () => engine?.handleSwitchWeapon(role),
      Digit1: () => engine?.handleUseItem(role, 0),
      Digit2: () => engine?.handleUseItem(role, 1),
      Digit3: () => engine?.handleUseItem(role, 2),
      KeyR: () => engine?.handleUseItem(role),
      KeyK: () => engine?.handleUseItem(role),
    };
    const action = actions[event.code];
    if (!action) return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) action();
  }, { signal });
  canvas.addEventListener('mousedown', (event) => {
    if (!engine?.isRunning() || engine.isPaused()) return;
    event.preventDefault();
    root.focus({ preventScroll: true });
    if (event.button === 0) engine.handleAttackInput(localRole());
    if (event.button === 2) engine.handleUseItem(localRole());
  }, { signal });
  canvas.addEventListener('contextmenu', (event) => {
    if (engine?.isRunning()) event.preventDefault();
  }, { signal });
  root.addEventListener('click', () => {
    if (document.activeElement === document.body) root.focus({ preventScroll: true });
  }, { signal });
  return { dispose };
}
