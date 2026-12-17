// Self-hosted fonts (bundled into the build) so the offline Android app keeps
// its typography without reaching the Google Fonts CDN.
import '@fontsource-variable/bricolage-grotesque/wght.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import '@fontsource/ibm-plex-mono/600.css';
import './style.css';
import * as THREE from 'three';
import { createRollController } from './app/rollController';
import { createHistory } from './core/history';
import { createPresetStore } from './core/presets';
import { totalDiceCount } from './core/notation';
import { createPhysicsWorld, PHYSICS_STEP_MS } from './physics/world';
import { createSceneContext } from './scene/renderer';
import { addTable } from './scene/table';
import type { ThrowOptions } from './physics/throwDice';
import { computeFlick, type PointerSample } from './input/flick';
import { createShakeDetector, linearMagnitude } from './input/shake';
import { createLockMarks } from './scene/lockMarks';
import {
  getDieMaterial,
  pruneDieMaterials,
  setActiveDiceMaterial,
  setActiveDiceSet,
  type DieInstance,
} from './dice/diceFactory';
import { createDebugOverlay, type DebugOverlay } from './ui/debugOverlay';
import { loadDiceMaterialId, loadDiceSetId } from './ui/diceSetPicker';
import { createHistoryModal } from './ui/historyModal';
import { createMobileDock } from './ui/mobileDock';
import { createSettingsModal } from './ui/settingsModal';
import { createPicker, type Picker } from './ui/picker';
import { createToast } from './ui/toast';
import {
  hapticCritical,
  hapticImpact,
  hapticRollSettled,
  initNative,
  setBarStyleForBackground,
  setHapticsEnabled,
} from './native/native';
import { createDiceSound } from './app/sound';
import { createImpactFeedback } from './app/impactFeedback';
import { createEmphasis } from './scene/emphasis';
import { createToolsController } from './app/tools/toolsController';
import { createToolsPanel, type ToolTab } from './ui/toolsPanel';

async function main(): Promise<void> {
  void initNative();

  const $ = (selector: string): HTMLElement => {
    const el = document.querySelector<HTMLElement>(selector);
    if (!el) throw new Error(`missing element ${selector}`);
    return el;
  };

  let needsRender = true;

  const physics = await createPhysicsWorld();
  const sceneCtx = createSceneContext($('#scene'));
  const table = addTable(sceneCtx.scene, () => {
    needsRender = true;
  });

  const TRAY_COLOR_KEY = 'dicer3d.traycolor';
  const TRAY_IMAGE_KEY = 'dicer3d.trayimage';
  const trayColor = window.localStorage.getItem(TRAY_COLOR_KEY) ?? '#faf9f6';
  const trayImage = window.localStorage.getItem(TRAY_IMAGE_KEY);
  sceneCtx.setBackground(trayColor);
  table.setImage(trayImage);
  void setBarStyleForBackground(trayColor);

  const history = createHistory(window.localStorage);
  const toast = createToast($('#toast-root'));

  let debug: DebugOverlay | null = null;
  if (new URLSearchParams(location.search).has('debug')) {
    debug = createDebugOverlay($('#overlay'), sceneCtx);
  }

  let picker: Picker | undefined;
  let controlsReady = false;

  // --- feel: sound, haptics, result emphasis ---
  const SOUND_KEY = 'dicer3d.sound';
  const HAPTICS_KEY = 'dicer3d.haptics';
  const SHAKE_KEY = 'dicer3d.shake';
  const soundOn = window.localStorage.getItem(SOUND_KEY) !== 'off';
  const hapticsOn = window.localStorage.getItem(HAPTICS_KEY) !== 'off';
  let shakeOn = window.localStorage.getItem(SHAKE_KEY) !== 'off';
  const saveFlag = (key: string, on: boolean): void => {
    try {
      window.localStorage.setItem(key, on ? 'on' : 'off');
    } catch {
      // persistence is best-effort
    }
  };
  const sound = createDiceSound();
  sound.setEnabled(soundOn);
  setHapticsEnabled(hapticsOn);
  // AudioContext may only start/resume inside a user gesture
  document.addEventListener('pointerdown', () => sound.unlock(), { capture: true });
  document.addEventListener('keydown', () => sound.unlock(), { capture: true });
  const impacts = createImpactFeedback(
    (strength) => sound.clack(strength),
    () => void hapticImpact(),
  );
  const emphasis = createEmphasis();

  const controller = createRollController({
    scene: sceneCtx.scene,
    physics,
    history,
    onResult(result, dropped) {
      toast.show(result);
      historyModal.refresh();
      const kinds = emphasis.start(controller.dice(), performance.now(), dropped);
      void (kinds.includes('critical') ? hapticCritical() : hapticRollSettled());
      needsRender = true;
    },
    onRollingChange() {
      updateControls();
    },
  });

  /** Roll the picker selection (Roll button, shake, flick) or a given request (Adv/Dis). */
  function doRoll(opts?: ThrowOptions, request = picker?.getRequest()): void {
    if (!request || controller.isRolling() || toolBusy()) return;
    if (totalDiceCount(request) === 0) return;
    controller.roll(request, opts);
    if (!controller.isRolling()) return; // all dice locked
    tools.clear();
    $('#empty-hint').classList.add('hidden');
    toast.hide();
    emphasis.clear();
    needsRender = true;
  }

  function doClear(): void {
    tools.clear();
    emphasis.clear();
    controller.clear();
    picker?.reset();
    toast.hide();
    updateControls();
    needsRender = true;
  }

  // --- main action: the big table button, shake and flick follow the dock's Dice | Tools view ---
  const TOOL_LABEL: Record<ToolTab, string> = {
    coin: 'Flip coin',
    card: 'Draw card',
    oracle: 'Ask oracle',
    oracle2d6: 'Ask oracle 2d6',
  };

  function toolBusy(): boolean {
    return tools.isBusy() || tools.isFlipping();
  }

  function runTool(): void {
    if (toolBusy() || controller.isRolling()) return;
    const tab = toolsPanel.tab();
    if (tab === 'coin') tools.flipCoin();
    else if (tab === 'card') tools.drawCard();
    else if (tab === 'oracle') tools.askOracle();
    else tools.askOracle2d6(toolsPanel.likelihood());
    updateControls();
    needsRender = true;
  }

  /** Main button, shake or flick. Direction and strength apply only to dice rolls. */
  function mainAction(opts?: ThrowOptions): void {
    if (dock.view() === 'tools') runTool();
    else doRoll(opts);
  }

  const initialSetId = loadDiceSetId();
  setActiveDiceSet(initialSetId);
  setActiveDiceMaterial(loadDiceMaterialId());

  const settingsModal = createSettingsModal(document.body, {
    diceSetId: initialSetId,
    trayColor,
    trayImage,
    sound: soundOn,
    haptics: hapticsOn,
    shake: shakeOn,
    onSound(on) {
      sound.setEnabled(on);
      if (on) sound.unlock();
      saveFlag(SOUND_KEY, on);
    },
    onHaptics(on) {
      setHapticsEnabled(on);
      saveFlag(HAPTICS_KEY, on);
    },
    onShake(on) {
      shakeOn = on;
      saveFlag(SHAKE_KEY, on);
      // iOS Safari needs a permission call inside a user gesture; Android has none
      const motion = window.DeviceMotionEvent as unknown as
        | { requestPermission?: () => Promise<string> }
        | undefined;
      if (on && typeof motion?.requestPermission === 'function') {
        motion.requestPermission().catch(() => {
          // denied: shake stays silent, the other inputs still work
        });
      }
    },
    onDiceSet(setId) {
      setActiveDiceSet(setId);
      // re-skin any dice already on the table
      for (const die of controller.dice()) die.mesh.material = getDieMaterial(die.spec);
      pruneDieMaterials([...controller.dice(), ...tools.dice()]); // oracle dice keep their own look
      needsRender = true;
    },
    onTrayColor(color) {
      sceneCtx.setBackground(color);
      void setBarStyleForBackground(color);
      try {
        window.localStorage.setItem(TRAY_COLOR_KEY, color);
      } catch {
        // persistence is best-effort
      }
      needsRender = true;
    },
    onTrayImage(dataUrl) {
      table.setImage(dataUrl);
      try {
        if (dataUrl) window.localStorage.setItem(TRAY_IMAGE_KEY, dataUrl);
        else window.localStorage.removeItem(TRAY_IMAGE_KEY);
      } catch {
        // image may exceed the storage quota — it still shows this session
      }
      needsRender = true;
    },
  });

  const historyModal = createHistoryModal(document.body, history);
  const dock = createMobileDock($('#dock'), {
    onMain: () => mainAction(),
    onViewChange() {
      if (dock.view() === 'tools' && toolsPanel.tab() === 'card') showDeckIfFree();
      updateControls();
      needsRender = true;
    },
    onClear: doClear,
    onHistory: () => historyModal.open(),
    onSettings: () => settingsModal.open(),
  });
  picker = createPicker(dock.pickerContainer, dock.previewEl, updateControls, {
    presets: createPresetStore(window.localStorage),
    onQuickRoll(request) {
      if (controller.isRolling()) return;
      dock.close();
      doRoll(undefined, request);
    },
  });

  // S4 solo tools: a tool start clears the dice; a roll or Clear clears the tools
  const tools = createToolsController({
    scene: sceneCtx.scene,
    physics,
    history,
    impacts,
    storage: window.localStorage,
    onStart() {
      $('#empty-hint').classList.add('hidden');
      toast.hide();
      emphasis.clear();
      controller.clear();
      needsRender = true;
    },
    onResult(result, dice) {
      toast.show(result);
      historyModal.refresh();
      emphasis.start(dice, performance.now());
      void hapticRollSettled();
      updateControls(); // a card flip ended: the main button is free again
      needsRender = true;
    },
    onChange() {
      toolsPanel.update({ cards: tools.deckCards() });
      updateControls();
    },
    onRedraw() {
      needsRender = true;
    },
  });
  const toolsPanel = createToolsPanel(dock.toolsContainer, {
    onTab(tab) {
      if (tab === 'card') showDeckIfFree();
      updateControls();
      needsRender = true;
    },
    onReshuffle: () => {
      tools.reshuffle();
      needsRender = true;
    },
    oracle: tools.oracleSettings(),
    onOracle(next) {
      tools.setOracleSettings(next);
      needsRender = true;
    },
  });
  toolsPanel.update({ cards: tools.deckCards() });

  /** Show the deck and pile unless dice are on the table or an action is running. */
  function showDeckIfFree(): void {
    if (controller.dice().length > 0 || controller.isRolling() || toolBusy()) return;
    tools.showDeck();
  }
  controlsReady = true;

  function updateControls(): void {
    if (!controlsReady) return; // picker and tools call this during their own setup
    if (dock.view() === 'dice') {
      const rolling = controller.isRolling();
      const canRoll = totalDiceCount(picker!.getRequest()) > 0;
      dock.update({
        label: 'Roll',
        busy: rolling,
        disabled: rolling || !canRoll || toolBusy(), // a running tool result is not cut off
        hidden: !canRoll && !rolling,
      });
      return;
    }
    const tab = toolsPanel.tab();
    const empty = tab === 'card' && tools.cardsLeft() === 0;
    const busy = toolBusy();
    dock.update({
      label: empty ? 'Deck empty' : TOOL_LABEL[tab],
      busy,
      disabled: busy || empty || controller.isRolling(), // a running roll is not cut off
      hidden: false,
    });
  }
  updateControls();

  // --- gestures on the table ---
  // tap a settled die: reroll it; long-press a settled die: lock/unlock it;
  // tap the card deck: draw a card; tap the settled coin: flip it again;
  // drag on the empty table and release: flick-throw the picker selection
  const LONG_PRESS_MS = 450;
  const TAP_SLOP_PX = 8;
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const tablePlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const canvas = sceneCtx.renderer.domElement;

  function aim(x: number, y: number): void {
    const rect = canvas.getBoundingClientRect();
    pointer.set(((x - rect.left) / rect.width) * 2 - 1, -((y - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(pointer, sceneCtx.camera);
  }

  function dieAt(event: { clientX: number; clientY: number }): DieInstance | null {
    if (controller.isRolling()) return null;
    aim(event.clientX, event.clientY);
    const hit = raycaster.intersectObjects(controller.dice().map((die) => die.mesh))[0];
    return hit ? (controller.dice().find((die) => die.mesh === hit.object) ?? null) : null;
  }

  /** Tap action of the tool object under the pointer (deck: draw, settled coin: flip), if any. */
  function toolTapAt(event: { clientX: number; clientY: number }): (() => void) | null {
    aim(event.clientX, event.clientY);
    if (tools.hitDeck(raycaster)) return () => tools.drawCard();
    if (tools.hitCoin(raycaster)) return () => tools.flipCoin();
    return null;
  }

  function tablePoint(x: number, y: number): THREE.Vector3 | null {
    aim(x, y);
    return raycaster.ray.intersectPlane(tablePlane, new THREE.Vector3());
  }

  type Gesture =
    | {
        kind: 'die';
        pointerId: number;
        die: DieInstance;
        x: number;
        y: number;
        timer: number;
        // moved past the slop, or the long-press fired: no tap
        spent: boolean;
      }
    | { kind: 'tool'; pointerId: number; run: () => void; x: number; y: number; spent: boolean }
    | { kind: 'flick'; pointerId: number; samples: PointerSample[] };
  let gesture: Gesture | null = null;

  function endGesture(): void {
    if (gesture?.kind === 'die') window.clearTimeout(gesture.timer);
    gesture = null;
  }

  function onLongPress(): void {
    if (gesture?.kind !== 'die' || gesture.spent) return;
    gesture.spent = true;
    if (controller.toggleLock(gesture.die)) {
      void hapticImpact();
      needsRender = true;
    }
  }

  function flick(samples: PointerSample[]): void {
    const result = computeFlick(samples);
    const last = samples[samples.length - 1];
    if (!result || !last) return;
    // screen direction → table direction: project two points onto the table
    const a = tablePoint(last.x, last.y);
    const b = tablePoint(last.x + result.dirX * 40, last.y + result.dirY * 40);
    if (!a || !b) return;
    mainAction({ direction: { x: b.x - a.x, z: b.z - a.z }, strength: result.strength });
  }

  canvas.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    endGesture();
    if (controller.isRolling()) return;
    canvas.setPointerCapture(event.pointerId);
    const die = dieAt(event);
    const toolTap = die ? null : toolTapAt(event);
    if (die) {
      gesture = {
        kind: 'die',
        pointerId: event.pointerId,
        die,
        x: event.clientX,
        y: event.clientY,
        timer: window.setTimeout(onLongPress, LONG_PRESS_MS),
        spent: false,
      };
    } else if (toolTap) {
      gesture = {
        kind: 'tool',
        pointerId: event.pointerId,
        run: toolTap,
        x: event.clientX,
        y: event.clientY,
        spent: false,
      };
    } else {
      gesture = {
        kind: 'flick',
        pointerId: event.pointerId,
        samples: [{ x: event.clientX, y: event.clientY, t: event.timeStamp }],
      };
    }
  });

  canvas.addEventListener('pointermove', (event) => {
    if (!gesture) {
      canvas.style.cursor = dieAt(event) || toolTapAt(event) ? 'pointer' : '';
      return;
    }
    if (event.pointerId !== gesture.pointerId) return;
    if (gesture.kind === 'flick') {
      gesture.samples.push({ x: event.clientX, y: event.clientY, t: event.timeStamp });
    } else if (
      !gesture.spent &&
      Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) > TAP_SLOP_PX
    ) {
      gesture.spent = true;
      if (gesture.kind === 'die') window.clearTimeout(gesture.timer);
    }
  });

  canvas.addEventListener('pointerup', (event) => {
    const g = gesture;
    if (!g || event.pointerId !== g.pointerId) return;
    endGesture();
    if (g.kind === 'flick') {
      g.samples.push({ x: event.clientX, y: event.clientY, t: event.timeStamp });
      flick(g.samples);
    } else if (g.kind === 'tool') {
      if (!g.spent) {
        g.run();
        needsRender = true;
      }
    } else if (!g.spent && !controller.isLocked(g.die)) {
      emphasis.clear();
      if (controller.rerollDie(g.die)) {
        toast.hide();
        needsRender = true;
      }
    }
  });

  canvas.addEventListener('pointercancel', (event) => {
    if (event.pointerId === gesture?.pointerId) endGesture();
  });
  // no long-press context menu on the table
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  const lockMarks = createLockMarks(sceneCtx.scene);

  // --- shake to roll ---
  const shake = createShakeDetector();
  window.addEventListener('devicemotion', (event) => {
    if (!shakeOn || document.hidden) return;
    const strength = shake.push(
      linearMagnitude(event.acceleration, event.accelerationIncludingGravity),
      event.timeStamp,
    );
    // not while a dialog (settings, history) is open
    if (strength !== null && !document.querySelector('dialog[open]')) mainAction({ strength });
  });

  // portrait views the table from a 90° azimuth — spin the tray logo to match
  const applyLogoSpin = (): void =>
    table.setSpin(window.innerWidth < window.innerHeight ? Math.PI / 2 : 0);
  applyLogoSpin();

  sceneCtx.onResize(() => {
    applyLogoSpin();
    needsRender = true;
  });

  // Fixed-timestep physics with render interpolation; idles (no stepping, no
  // rendering) once every die is asleep and nothing changed.
  let last = performance.now();
  let accumulator = 0;

  function frame(now: number): void {
    requestAnimationFrame(frame);
    const dt = Math.min(now - last, 100);
    last = now;

    const active =
      (controller.dice().length > 0 && (controller.isRolling() || !controller.allSleeping())) ||
      tools.isActive();
    if (active) {
      accumulator += dt;
      while (accumulator >= PHYSICS_STEP_MS) {
        impacts.beforeStep(controller.dice());
        tools.beforeStep();
        physics.step();
        impacts.afterStep(controller.dice(), now);
        tools.afterStep(PHYSICS_STEP_MS, now);
        controller.tick(PHYSICS_STEP_MS);
        accumulator -= PHYSICS_STEP_MS;
      }
      controller.syncMeshes(accumulator / PHYSICS_STEP_MS);
      tools.syncMeshes(accumulator / PHYSICS_STEP_MS);
      needsRender = true;
    } else {
      accumulator = 0;
    }

    if (emphasis.update(now)) needsRender = true;
    if (lockMarks.sync(controller.dice().filter((die) => controller.isLocked(die)))) {
      needsRender = true;
    }
    if (tools.animate(now)) needsRender = true;

    if (needsRender) {
      sceneCtx.render();
      debug?.update(controller.dice());
      needsRender = false;
    }
  }
  requestAnimationFrame(frame);
}

void main();
