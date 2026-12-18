import '@fontsource/orbitron/latin-600.css';
import '@fontsource/orbitron/latin-800.css';
import '@fontsource/orbitron/latin-900.css';
import './styles/main.css';
import stages from './data/stages.json';
import { mountSkyRun } from './skyRun';
import { GameEngine } from './engine/GameEngine';
import { SaveManager } from './systems/SaveManager';
import { SoundManager } from './systems/SoundManager';
import type { NetworkManager } from './systems/NetworkManager';
import { UIManager } from './ui/UIManager';
import type { PlayerRole, RemoteActionPayload, StageConfig } from './types/game';

const STAGES: StageConfig[] = stages as StageConfig[];
const LAST_STAGE = Math.max(...STAGES.map((stage) => stage.id));
let networkClosed = Promise.resolve();

export function mountStepChase(host: HTMLElement, options: { audio: AudioContext; output: AudioNode; high: boolean; flat?: boolean }) {
  const root = document.createElement('div');
  root.className = 'stepchase';
  root.tabIndex = -1;
  root.setAttribute('aria-label', 'StepChase 게임 화면');
  root.innerHTML = '<canvas id="sc-canvas" aria-hidden="true"></canvas><div id="sc-ui"></div>';
  host.append(root);
  const canvas = root.querySelector('canvas')!;
  // Reuse the game canvas for the capability check so a successful probe does
  // not occupy a second WebGL context. Canvas2D runs independently of WebRTC.
  if (options.flat || typeof WebGL2RenderingContext === 'undefined' ||
      !canvas.getContext('webgl2', { alpha: true, antialias: options.high, powerPreference: 'high-performance' })) {
    return mountSkyRun(root, options);
  }
  const save = new SaveManager();
  const sound = new SoundManager(options.audio, options.output);
  sound.setMuted(save.getData().muted);
  const events = new AbortController();
  const { signal } = events;
  const touch = matchMedia('(hover: none) and (pointer: coarse)');
  let engine: GameEngine | undefined;
  let network: NetworkManager | null = null;
  let networkTicket = 0;

  const closeNetwork = () => {
    networkTicket++;
    if (network) networkClosed = network.dispose();
    network = null;
  };
  const showMenu = () => {
    engine?.startShowcase(ui.getSelectedStage(), ui.getSelectedMode());
    ui.showMenu();
  };
  const openNetwork = async () => {
    const ticket = ++networkTicket;
    try {
      if (!network) {
        const [{ NetworkManager }] = await Promise.all([import('./systems/NetworkManager'), networkClosed]);
        if (ticket !== networkTicket || signal.aborted) return;
        network = new NetworkManager({
          onLobbyUpdated: (rooms, peerCount, connected) => ui.updateLobbyState(rooms, peerCount, connected),
          onNotice: (message, tone) => ui.showLobbyNotice(message, tone),
          onHostingChanged: (room) => ui.setHostingRoom(room),
          onMatchReady: (ctx) => {
            const stage = STAGES.find((candidate) => candidate.id === ctx.stageId && !candidate.isTutorial);
            if (!stage || !engine) return;
            engine.startOnlineMatch(stage, ctx, save.getComputedStats());
            ui.showPlaying();
            root.focus({ preventScroll: true });
          },
          onRemoteAction: (action) => engine?.applyRemoteAction(action),
          onStateSnapshot: (snapshot) => engine?.applyNetSnapshot(snapshot),
          onRemoteMatchEnd: (summary) => engine?.finishRemoteMatch(summary),
          onOpponentDisconnected: (reason) => {
            void network?.leaveMatch();
            if (engine?.isRunning() && engine.getOnlineContext()) showMenu();
            ui.showLobbyNotice(reason, 'warn');
          },
          onPingUpdate: (ms) => engine?.setOnlinePing(ms),
        });
      }
      await network.connectLobby();
    } catch {
      if (ticket === networkTicket && !signal.aborted) ui.showLobbyNotice('온라인 로비를 열지 못했습니다. 다시 선택해 주세요.', 'warn');
    }
  };

  const localRole = (): PlayerRole => engine?.getOnlineContext()?.localRole ?? (ui.getSelectedMode() === 'campaign_p1' ? 'p1' : 'p2');
  const play = (action: RemoteActionPayload) => {
    if (!engine?.isRunning() || engine.isPaused()) return;
    const online = engine.getOnlineContext();
    if (online && !online.isHost) {
      network?.sendGuestAction(action);
      return;
    }
    const role = localRole();
    if (action.kind === 'step') engine.handleStepInput(role, action.action);
    else if (action.kind === 'attack') engine.handleAttackInput(role);
    else if (action.kind === 'switch_weapon') engine.handleSwitchWeapon(role);
    else if (action.kind === 'use_item') engine.handleUseItem(role, action.slot);
  };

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
    closeNetwork();
    engine?.dispose();
    engine = undefined;
    sound.dispose();
    root.remove();
  };

  const ui = new UIManager(root.querySelector<HTMLElement>('#sc-ui')!, STAGES, save, {
    onSelectStage: () => engine?.startShowcase(ui.getSelectedStage(), ui.getSelectedMode()),
    onSelectMode: (mode) => {
      if (mode === 'online_p2p') void openNetwork();
      else {
        closeNetwork();
        ui.resetLobby();
      }
    },
    onStartMatch: (stageId, mode) => {
      const stage = STAGES.find((candidate) => candidate.id === stageId);
      if (!stage || stageId > save.getData().unlockedStage) return;
      engine?.startMatch(stage, mode, save.getComputedStats());
      ui.showPlaying();
      root.focus({ preventScroll: true });
    },
    onStep: (_role, action) => play({ kind: 'step', action }),
    onAttack: () => play({ kind: 'attack' }),
    onSwitchWeapon: () => play({ kind: 'switch_weapon' }),
    onUseItem: (_role, slot) => play({ kind: 'use_item', slot }),
    onTogglePause: () => {
      if (engine?.isRunning()) engine.setPaused(!engine.isPaused());
    },
    onReturnMenu: () => {
      void network?.leaveMatch();
      showMenu();
    },
    onCreateOnlineRoom: (name, stageId, role) => { void network?.createPublicRoom(name, stageId, role); },
    onCancelOnlineRoom: () => { void network?.cancelHostedRoom(); },
    onJoinOnlineRoom: (room, name) => { void network?.joinPublicRoom(room, name); },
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
      const stage = ui.getSelectedMode() === 'online_p2p' ? STAGES[1] : STAGES[0];
      ui.showMenu(stage.id);
      engine?.startShowcase(stage, ui.getSelectedMode());
    },
  }, signal, root);

  try {
    engine = new GameEngine(canvas, sound, {
      onHudUpdate: (snapshot) => ui.updateHud(snapshot),
      onNetStateEmit: (snapshot) => network?.sendStateSnapshot(snapshot),
      onMatchEnd: (summary) => {
        if (engine?.getOnlineContext()?.isHost) network?.sendMatchEnd(summary);
        save.addCurrency(summary.goldEarned, summary.stonesEarned);
        if (summary.won && summary.mode !== 'online_p2p') {
          if (summary.stageId === 0) save.recordTutorialClear(summary.mode === 'campaign_p1' ? 'p1' : 'p2');
          else summary.newlyUnlockedStage = save.recordStageClear(summary.stageId, summary.elapsedSec, LAST_STAGE);
        }
        ui.showResult(summary);
      },
    }, options.high);
    resize();
    engine.startShowcase(ui.getSelectedStage(), ui.getSelectedMode());
    observer.observe(root);
    touch.addEventListener('change', resize, { signal });
  } catch (error) {
    dispose();
    throw error;
  }

  root.addEventListener('keydown', (event) => {
    if (event.repeat || !engine?.isRunning() || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.code === 'KeyP' && !engine.getOnlineContext()) {
      event.preventDefault();
      engine.setPaused(!engine.isPaused());
      return;
    }
    if (engine.isPaused()) return;
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
    // 스페이스는 버튼에 초점이 있으면 그 버튼을 누른다. Tab은 게임 안의 버튼을 순회한다.
    if (event.code === 'Space' && event.target instanceof HTMLButtonElement) return;
    const straight = { kind: 'step', action: 'straight' } as const;
    const turn = { kind: 'step', action: 'turn' } as const;
    const attack = { kind: 'attack' } as const;
    const item = { kind: 'use_item' } as const;
    const actions: Record<string, RemoteActionPayload> = {
      KeyD: straight,
      ArrowRight: straight,
      ArrowUp: straight,
      Space: straight,
      KeyA: turn,
      ArrowLeft: turn,
      ShiftLeft: turn,
      ShiftRight: turn,
      KeyF: attack,
      KeyE: attack,
      KeyJ: attack,
      KeyQ: { kind: 'switch_weapon' },
      Digit1: { ...item, slot: 0 },
      Digit2: { ...item, slot: 1 },
      Digit3: { ...item, slot: 2 },
      KeyR: item,
      KeyK: item,
    };
    const action = actions[event.code];
    if (!action) return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) play(action);
  }, { signal });
  // 캠페인만 탭을 떠날 때 멈춘다. 온라인에서는 방장의 게임 시계를 유지한다.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && engine?.isRunning() && !engine.getOnlineContext()) engine.setPaused(true);
  }, { signal });
  canvas.addEventListener('mousedown', (event) => {
    if (!engine?.isRunning() || engine.isPaused()) return;
    event.preventDefault();
    root.focus({ preventScroll: true });
    if (event.button === 0) play({ kind: 'attack' });
    if (event.button === 2) play({ kind: 'use_item' });
  }, { signal });
  canvas.addEventListener('contextmenu', (event) => {
    if (engine?.isRunning()) event.preventDefault();
  }, { signal });
  root.addEventListener('click', () => {
    if (document.activeElement === document.body) root.focus({ preventScroll: true });
  }, { signal });
  return { dispose };
}
