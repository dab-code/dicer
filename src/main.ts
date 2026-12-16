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
import {
  getDieMaterial,
  pruneDieMaterials,
  setActiveDiceMaterial,
  setActiveDiceSet,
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

  // --- feel: sound, haptics, result emphasis ---
  const SOUND_KEY = 'dicer3d.sound';
  const HAPTICS_KEY = 'dicer3d.haptics';
  const soundOn = window.localStorage.getItem(SOUND_KEY) !== 'off';
  const hapticsOn = window.localStorage.getItem(HAPTICS_KEY) !== 'off';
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
    onResult(result) {
      toast.show(result);
      historyModal.refresh();
      const kinds = emphasis.start(controller.dice(), performance.now());
      void (kinds.includes('critical') ? hapticCritical() : hapticRollSettled());
      needsRender = true;
    },
    onRollingChange() {
      updateControls();
    },
  });

  function doRoll(request = picker?.getRequest()): void {
    if (!request) return;
    $('#empty-hint').classList.add('hidden');
    toast.hide();
    emphasis.clear();
    controller.roll(request);
    needsRender = true;
  }

  function doClear(): void {
    emphasis.clear();
    controller.clear();
    picker?.reset();
    toast.hide();
    needsRender = true;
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
    onSound(on) {
      sound.setEnabled(on);
      if (on) sound.unlock();
      saveFlag(SOUND_KEY, on);
    },
    onHaptics(on) {
      setHapticsEnabled(on);
      saveFlag(HAPTICS_KEY, on);
    },
    onDiceSet(setId) {
      setActiveDiceSet(setId);
      // re-skin any dice already on the table
      for (const die of controller.dice()) die.mesh.material = getDieMaterial(die.spec);
      pruneDieMaterials();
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
    onRoll: doRoll,
    onClear: doClear,
    onHistory: () => historyModal.open(),
    onSettings: () => settingsModal.open(),
  });
  picker = createPicker(dock.pickerContainer, dock.previewEl, updateControls, {
    presets: createPresetStore(window.localStorage),
    onQuickRoll(request) {
      if (controller.isRolling()) return;
      dock.close();
      doRoll(request);
    },
  });

  function updateControls(): void {
    if (!picker) return; // picker calls this during its own setup
    dock.update({
      rolling: controller.isRolling(),
      canRoll: totalDiceCount(picker.getRequest()) > 0,
    });
  }
  updateControls();

  // click/tap a settled die to reroll just that one (others keep their faces)
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const canvas = sceneCtx.renderer.domElement;

  function dieAt(event: { clientX: number; clientY: number }) {
    if (controller.isRolling()) return null;
    const rect = canvas.getBoundingClientRect();
    pointer.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    );
    raycaster.setFromCamera(pointer, sceneCtx.camera);
    const hit = raycaster.intersectObjects(controller.dice().map((die) => die.mesh))[0];
    return hit ? (controller.dice().find((die) => die.mesh === hit.object) ?? null) : null;
  }

  canvas.addEventListener('click', (event) => {
    const die = dieAt(event);
    if (die) emphasis.clear();
    if (die && controller.rerollDie(die)) {
      toast.hide();
      needsRender = true;
    }
  });

  canvas.addEventListener('pointermove', (event) => {
    canvas.style.cursor = dieAt(event) ? 'pointer' : '';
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
      controller.dice().length > 0 && (controller.isRolling() || !controller.allSleeping());
    if (active) {
      accumulator += dt;
      while (accumulator >= PHYSICS_STEP_MS) {
        impacts.beforeStep(controller.dice());
        physics.step();
        impacts.afterStep(controller.dice(), now);
        controller.tick(PHYSICS_STEP_MS);
        accumulator -= PHYSICS_STEP_MS;
      }
      controller.syncMeshes(accumulator / PHYSICS_STEP_MS);
      needsRender = true;
    } else {
      accumulator = 0;
    }

    if (emphasis.update(now)) needsRender = true;

    if (needsRender) {
      sceneCtx.render();
      debug?.update(controller.dice());
      needsRender = false;
    }
  }
  requestAnimationFrame(frame);
}

void main();
