// Solo tools (S4): coin flip, card draw, 1d6 oracle and 2d6 oracle.
// Table rule: starting a tool removes the dice and all other tool objects; a
// normal roll or Clear removes all tool objects (main.ts calls clear()).
// Coin and oracle dice use the shared physics world; physics is the RNG.
// Cards are the one exception: a shuffled deck (crypto RNG) in localStorage.
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { readCoin } from '../../core/coin';
import {
  cardName,
  cardsLeft,
  drawCard,
  loadDeck,
  newDeck,
  saveDeck,
  type Deck,
} from '../../core/deck';
import type { HistoryStore, StorageLike } from '../../core/history';
import { oracle2d6, oracleD6, type Likelihood } from '../../core/oracle';
import { randomUnitQuaternion, randRange, type Rng } from '../../core/random';
import type { DieResult, RollResult } from '../../core/types';
import {
  captureBodyTransform,
  createDie,
  disposeDie,
  syncMesh,
  type DieInstance,
} from '../../dice/diceFactory';
import { readFace } from '../../dice/faceReader';
import { createSettleTracker, resetSettleTracker, tickSettle } from '../../physics/settle';
import { rethrowSingle, throwDice } from '../../physics/throwDice';
import type { PhysicsWorld } from '../../physics/world';
import type { ImpactFeedback } from '../impactFeedback';
import {
  CARD_H,
  CARD_T,
  CARD_W,
  COIN_HALF_HEIGHT,
  COIN_RADIUS,
  createCardMesh,
  createCoinMesh,
  createDeckMesh,
  createPileMesh,
  disposeCoinMesh,
  disposeToolMesh,
  setStackHeight,
} from '../../scene/toolMeshes';

/** Dice colour sets (DICE_SETS ids) for the 2d6 oracle. */
export const ANSWER_DIE_SET = 'tangerine';
export const MODIFIER_DIE_SET = 'cobalt';

const MAX_NUDGES = 2;
const MAX_REROLLS = 1;
const MAX_COIN_NUDGES = 6;
const FLIP_MS = 450;
// card centre to centre: the deck and the discard pile side by side, inside the walls
const DECK_GAP = 0.6;
// small random turn and shift of a card that lands on the pile (kept inside the walls)
const LAND_YAW = 0.05;
const LAND_SHIFT = 0.06;
/** Height of one card in the deck block and in the pile. */
const CARD_STEP = 0.016;
const DECK_OFFSET = (CARD_W + DECK_GAP) / 2;
// the card stands on end mid-flip: lift it clear of the table
const FLIP_LIFT = CARD_H / 2 + 0.4;

const LIKELIHOOD_LABEL: Record<Likelihood, string> = {
  unlikely: 'Unlikely',
  even: 'Even',
  likely: 'Likely',
};

export interface ToolsDeps {
  scene: THREE.Scene;
  physics: PhysicsWorld;
  history: HistoryStore;
  impacts: ImpactFeedback;
  storage?: StorageLike;
  /** A tool starts: clear the dice and the result display. */
  onStart(): void;
  /** A tool has a result (already in history). `dice` are the oracle dice, if any. */
  onResult(result: RollResult, dice: readonly DieInstance[]): void;
  /** Busy state or deck size changed. */
  onChange(): void;
  rng?: Rng;
}

export interface ToolsController {
  flipCoin(): void;
  /** Draw the next card. Does nothing while a card flips or the deck is empty. */
  drawCard(): void;
  /** Card tool selected: put the deck on the table (clears dice and other tools). */
  showDeck(): void;
  /** The oracle dice on the table (empty for other tools). */
  dice(): readonly DieInstance[];
  /** True if the ray hits the visible deck. */
  hitDeck(raycaster: THREE.Raycaster): boolean;
  /** True if the ray hits the coin and the coin has a result (not in the air). */
  hitCoin(raycaster: THREE.Raycaster): boolean;
  reshuffle(): void;
  askOracle(): void;
  askOracle2d6(likelihood: Likelihood): void;
  cardsLeft(): number;
  /** A coin or oracle dice are still in the air. */
  isBusy(): boolean;
  /** A drawn card is still flipping onto the table. */
  isFlipping(): boolean;
  /** Remove every tool object from the table. */
  clear(): void;
  /** True while tool bodies need physics steps. */
  isActive(): boolean;
  beforeStep(): void;
  afterStep(dtMs: number, nowMs: number): void;
  syncMeshes(alpha: number): void;
  /** Advance the card flip. Returns true while it needs a render. */
  animate(nowMs: number): boolean;
}

interface Coin {
  mesh: THREE.Mesh;
  body: RAPIER.RigidBody;
  tracker: ReturnType<typeof createSettleTracker>;
  nudges: number;
  prevPos: THREE.Vector3;
  prevQuat: THREE.Quaternion;
  currPos: THREE.Vector3;
  currQuat: THREE.Quaternion;
  /** impactFeedback reads only `.body`, so a stand-in object is enough. */
  feedback: DieInstance;
}

interface Flip {
  mesh: THREE.Mesh;
  start: number;
  from: THREE.Vector3;
  to: THREE.Vector3;
  yaw: number;
  result: RollResult;
}

export function createToolsController(deps: ToolsDeps): ToolsController {
  const { scene, physics, history, impacts, storage, rng = Math.random } = deps;

  let busy = false;
  let dice: DieInstance[] = [];
  let oracleMode: { kind: 'oracle' } | { kind: 'oracle2d6'; likelihood: Likelihood } | null = null;
  let coin: Coin | null = null;
  let feedbackTargets: DieInstance[] = [];

  let deck: Deck = loadDeck(storage);
  let deckMesh: THREE.Mesh | null = null;
  let place: Placement = deckPlacement();
  /** Discard pile: one box for every drawn card but the top one, plus the face-up top card. */
  let pileMesh: THREE.Mesh | null = null;
  let topMesh: THREE.Mesh | null = null;
  let flip: Flip | null = null;

  function setBusy(value: boolean): void {
    busy = value;
    deps.onChange();
  }

  function emit(result: RollResult, resultDice: readonly DieInstance[] = []): void {
    history.add(result);
    deps.onResult(result, resultDice);
  }

  function toolResult(
    tool: NonNullable<RollResult['tool']>,
    notation: string,
    text: string,
    values: number[] = [],
  ): RollResult {
    const results: DieResult[] = values.map((value) => ({ type: 'd6', value }));
    return {
      request: { counts: values.length ? { d6: values.length } : {}, modifiers: {} },
      notation,
      dice: results,
      total: values.reduce((a, b) => a + b, 0),
      timestamp: Date.now(),
      tool,
      text,
    };
  }

  function nudgeBody(body: RAPIER.RigidBody): void {
    const m = body.mass();
    body.applyImpulse(
      { x: randRange(-1, 1, rng) * m, y: 4 * m, z: randRange(-1, 1, rng) * m },
      true,
    );
    body.applyTorqueImpulse(
      {
        x: randRange(-2, 2, rng) * m,
        y: randRange(-2, 2, rng) * m,
        z: randRange(-2, 2, rng) * m,
      },
      true,
    );
  }

  function finishFlip(): void {
    if (!flip) return;
    const { mesh, to, yaw, result } = flip;
    mesh.position.copy(to);
    mesh.rotation.set(Math.PI, yaw, 0, 'YXZ');
    if (topMesh) disposeToolMesh(topMesh, scene);
    topMesh = mesh;
    flip = null;
    updatePile();
    emit(result);
  }

  function clear(): void {
    if (flip) {
      history.add(flip.result); // the card left the deck: keep it in history
      disposeToolMesh(flip.mesh, scene);
    }
    flip = null;
    for (const die of dice) disposeDie(die, scene, physics);
    dice = [];
    oracleMode = null;
    if (coin) {
      physics.removeBody(coin.body);
      disposeCoinMesh(coin.mesh, scene);
      coin = null;
    }
    feedbackTargets = [];
    for (const mesh of [deckMesh, pileMesh, topMesh]) if (mesh) disposeToolMesh(mesh, scene);
    deckMesh = null;
    pileMesh = null;
    topMesh = null;
    if (busy) setBusy(false);
  }

  function begin(): void {
    deps.onStart();
    clear();
  }

  // --- coin ---

  function launchCoin(c: Coin): void {
    c.body.setTranslation(
      { x: randRange(-2, 2, rng), y: 3.5, z: randRange(-1, 1, rng) },
      true,
    );
    c.body.setRotation(randomUnitQuaternion(rng), true);
    c.body.setLinvel(
      { x: randRange(-2, 2, rng), y: randRange(8, 11, rng), z: randRange(-2, 2, rng) },
      true,
    );
    // fast tumble about a random horizontal axis, a little spin about Y
    const a = rng() * Math.PI * 2;
    const spin = randRange(20, 30, rng);
    c.body.setAngvel(
      { x: Math.cos(a) * spin, y: randRange(-4, 4, rng), z: Math.sin(a) * spin },
      true,
    );
    resetSettleTracker(c.tracker);
    captureCoin(c, true);
  }

  function captureCoin(c: Coin, resetPrev = false): void {
    if (!resetPrev) {
      c.prevPos.copy(c.currPos);
      c.prevQuat.copy(c.currQuat);
    }
    const t = c.body.translation();
    const r = c.body.rotation();
    c.currPos.set(t.x, t.y, t.z);
    c.currQuat.set(r.x, r.y, r.z, r.w);
    if (resetPrev) {
      c.prevPos.copy(c.currPos);
      c.prevQuat.copy(c.currQuat);
    }
  }

  function tickCoin(c: Coin, dtMs: number): void {
    const phase = tickSettle(c.tracker, {
      linVelMag: vecMag(c.body.linvel()),
      angVelMag: vecMag(c.body.angvel()),
      dtMs,
      sleeping: c.body.isSleeping(),
    });
    if (phase !== 'settled') return;
    const face = readCoin(c.body.rotation());
    if (face === 'edge') {
      if (c.nudges < MAX_COIN_NUDGES) {
        c.nudges += 1;
        nudgeBody(c.body);
        resetSettleTracker(c.tracker);
      } else {
        c.nudges = 0;
        launchCoin(c);
      }
      return;
    }
    setBusy(false);
    emit(toolResult('coin', 'Coin', face === 'heads' ? 'Angel' : 'Death')); // heads = Angel side
  }

  // --- oracle dice ---

  function tickOracle(dtMs: number): void {
    let allRead = true;
    for (const die of dice) {
      if (die.read) continue;
      const phase = tickSettle(die.tracker, {
        linVelMag: vecMag(die.body.linvel()),
        angVelMag: vecMag(die.body.angvel()),
        dtMs,
        sleeping: die.body.isSleeping(),
      });
      if (phase === 'settled') {
        const read = readFace(die.spec, die.body.rotation());
        if (read.kind === 'ok') {
          die.read = read;
        } else if (die.nudges < MAX_NUDGES) {
          die.nudges += 1;
          nudgeBody(die.body);
          resetSettleTracker(die.tracker);
        } else if (die.rerolls < MAX_REROLLS) {
          die.rerolls += 1;
          die.nudges = 0;
          rethrowSingle(die, rng);
        } else {
          die.read = read; // never deadlock: accept the best face
        }
      }
      if (!die.read) allRead = false;
    }
    if (!allRead || !oracleMode) return;
    const values = dice.map((die) => die.read!.value);
    setBusy(false);
    if (oracleMode.kind === 'oracle') {
      emit(toolResult('oracle', 'Oracle 1d6', oracleD6(values[0]!), values), dice);
    } else {
      const { likelihood } = oracleMode;
      const answer = oracle2d6(values[0]!, values[1]!, likelihood);
      emit(
        toolResult('oracle2d6', `Oracle 2d6 · ${LIKELIHOOD_LABEL[likelihood]}`, answer.text, values),
        dice,
      );
    }
    oracleMode = null;
  }

  function throwOracle(setIds: (string | undefined)[]): void {
    begin();
    dice = setIds.map((setId) => createDie('d6', 'd6', null, scene, physics, setId));
    feedbackTargets = dice;
    throwDice(dice, rng);
    setBusy(true);
  }

  // --- cards ---

  function updateDeckMesh(): void {
    if (!deckMesh) return;
    const n = cardsLeft(deck);
    const h = deckHeight(n);
    deckMesh.visible = n > 0;
    setStackHeight(deckMesh, h);
    deckMesh.position.y = h / 2;
  }

  /** Pile body: the drawn cards under the top card (the top card is `topMesh`). */
  function updatePile(): void {
    if (!pileMesh) return;
    const h = Math.max(0, deck.drawn.length - 1) * CARD_STEP;
    pileMesh.visible = h > 0;
    setStackHeight(pileMesh, Math.max(h, 0.001));
    pileMesh.position.y = h / 2;
  }

  /** Top card of the pile: random small turn and shift, face up. */
  function landing(cardsInPile: number): { to: THREE.Vector3; yaw: number } {
    return {
      to: new THREE.Vector3(
        place.card.x + randRange(-LAND_SHIFT, LAND_SHIFT, rng),
        Math.max(0, cardsInPile - 1) * CARD_STEP + CARD_T / 2,
        place.card.z + randRange(-LAND_SHIFT, LAND_SHIFT, rng),
      ),
      yaw: place.yaw + randRange(-LAND_YAW, LAND_YAW, rng),
    };
  }

  /**
   * Put the deck and the discard pile (from the deck state) on the table if
   * they are not there. The placement follows the orientation at creation.
   */
  function ensureTable(): THREE.Mesh {
    if (deckMesh) return deckMesh;
    place = deckPlacement();
    deckMesh = createDeckMesh();
    deckMesh.position.copy(place.deck);
    deckMesh.rotation.y = place.yaw;
    scene.add(deckMesh);
    updateDeckMesh();

    pileMesh = createPileMesh();
    pileMesh.position.copy(place.card);
    pileMesh.rotation.y = place.yaw;
    scene.add(pileMesh);
    updatePile();

    const last = deck.drawn[deck.drawn.length - 1];
    if (last) {
      const { to, yaw } = landing(deck.drawn.length);
      topMesh = createCardMesh(last);
      topMesh.position.copy(to);
      topMesh.rotation.set(Math.PI, yaw, 0, 'YXZ');
      scene.add(topMesh);
    }
    return deckMesh;
  }

  return {
    flipCoin() {
      begin();
      const mesh = createCoinMesh();
      scene.add(mesh);
      const body = physics.createCoinBody(COIN_RADIUS, COIN_HALF_HEIGHT);
      const c: Coin = {
        mesh,
        body,
        tracker: createSettleTracker(),
        nudges: 0,
        prevPos: new THREE.Vector3(),
        prevQuat: new THREE.Quaternion(),
        currPos: new THREE.Vector3(),
        currQuat: new THREE.Quaternion(),
        feedback: { body } as unknown as DieInstance,
      };
      coin = c;
      feedbackTargets = [c.feedback];
      launchCoin(c);
      setBusy(true);
    },

    drawCard() {
      if (flip) return;
      const drawn = drawCard(deck);
      if (!drawn) return;
      if (deckMesh) deps.onStart(); // same tool: keep the deck and the pile
      else begin();
      const deckBlock = ensureTable(); // from the state before this draw
      deck = drawn.deck;
      saveDeck(storage, deck);

      const from = deckBlock.position.clone();
      from.y = deckHeight(cardsLeft(deck) + 1) + CARD_T / 2;
      updateDeckMesh();

      const mesh = createCardMesh(drawn.card);
      mesh.position.copy(from);
      mesh.rotation.set(0, place.yaw, 0, 'YXZ');
      scene.add(mesh);
      const left = cardsLeft(deck);
      const { to, yaw } = landing(deck.drawn.length);
      flip = {
        mesh,
        start: performance.now(),
        from,
        to,
        yaw,
        result: toolResult('card', `Card · ${left} left`, cardName(drawn.card)),
      };
      deps.onChange();
    },

    showDeck() {
      if (deckMesh) return;
      begin();
      ensureTable();
      deps.onChange();
    },

    hitDeck(raycaster) {
      return !!deckMesh && deckMesh.visible && raycaster.intersectObject(deckMesh).length > 0;
    },

    hitCoin(raycaster) {
      return !!coin && !busy && raycaster.intersectObject(coin.mesh).length > 0;
    },

    reshuffle() {
      finishFlip();
      deck = newDeck(); // all cards back in the deck: no pile
      saveDeck(storage, deck);
      if (topMesh) disposeToolMesh(topMesh, scene);
      topMesh = null;
      updateDeckMesh();
      updatePile();
      deps.onChange();
    },

    askOracle() {
      throwOracle([undefined]);
      oracleMode = { kind: 'oracle' };
    },

    askOracle2d6(likelihood) {
      throwOracle([ANSWER_DIE_SET, MODIFIER_DIE_SET]);
      oracleMode = { kind: 'oracle2d6', likelihood };
    },

    dice: () => dice,
    cardsLeft: () => cardsLeft(deck),
    isBusy: () => busy,
    isFlipping: () => flip !== null,
    clear,

    isActive() {
      if (busy) return true;
      if (coin && !coin.body.isSleeping()) return true;
      return dice.some((die) => !die.body.isSleeping());
    },

    beforeStep() {
      impacts.beforeStep(feedbackTargets);
    },

    afterStep(dtMs, nowMs) {
      impacts.afterStep(feedbackTargets, nowMs);
      for (const die of dice) captureBodyTransform(die);
      if (coin) captureCoin(coin);
      if (!busy) return;
      if (coin) tickCoin(coin, dtMs);
      if (dice.length > 0) tickOracle(dtMs);
    },

    syncMeshes(alpha) {
      for (const die of dice) syncMesh(die, alpha);
      if (coin) {
        coin.mesh.position.lerpVectors(coin.prevPos, coin.currPos, alpha);
        coin.mesh.quaternion.slerpQuaternions(coin.prevQuat, coin.currQuat, alpha);
      }
    },

    animate(nowMs) {
      if (!flip) return false;
      const t = (nowMs - flip.start) / FLIP_MS;
      if (t >= 1) {
        finishFlip();
        return true;
      }
      const e = t * t * (3 - 2 * t);
      flip.mesh.position.lerpVectors(flip.from, flip.to, e);
      flip.mesh.position.y += Math.sin(Math.PI * t) * FLIP_LIFT;
      flip.mesh.rotation.set(Math.PI * e, flip.yaw, 0, 'YXZ');
      return true;
    },
  };
}

interface Placement {
  deck: THREE.Vector3;
  card: THREE.Vector3;
  yaw: number;
}

function deckPlacement(): Placement {
  // portrait views the table from +X (see renderer.ts): screen right = −Z;
  // deck left of the discard pile, both centred on the table, clear of the bottom dock
  const portrait = window.innerWidth < window.innerHeight;
  return portrait
    ? {
        deck: new THREE.Vector3(0, 0, DECK_OFFSET),
        card: new THREE.Vector3(0, 0, -DECK_OFFSET),
        yaw: Math.PI / 2,
      }
    : {
        deck: new THREE.Vector3(-DECK_OFFSET, 0, 0),
        card: new THREE.Vector3(DECK_OFFSET, 0, 0),
        yaw: 0,
      };
}

function deckHeight(cards: number): number {
  return 0.05 + cards * CARD_STEP;
}

function vecMag(v: { x: number; y: number; z: number }): number {
  return Math.hypot(v.x, v.y, v.z);
}
