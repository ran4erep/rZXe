import { GamepadButtonLike, GamepadLike } from './keyboard';

export interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

export type GamepadActionId =
  | 'stickLeftUp'
  | 'stickLeftDown'
  | 'stickLeftLeft'
  | 'stickLeftRight'
  | 'dpadUp'
  | 'dpadDown'
  | 'dpadLeft'
  | 'dpadRight'
  | 'stickRightUp'
  | 'stickRightDown'
  | 'stickRightLeft'
  | 'stickRightRight'
  | 'btnA'
  | 'btnB'
  | 'btnX'
  | 'btnY'
  | 'l1'
  | 'r1'
  | 'l2'
  | 'r2'
  | 'select'
  | 'start';

export type GamepadCalibrationGroup = 'left_stick' | 'dpad' | 'right_stick' | 'buttons';

export interface GamepadCalibrationStepMeta {
  id: GamepadActionId;
  title: string;
  prompt: string;
  group: GamepadCalibrationGroup;
  groupLabel: string;
  direction?: 'up' | 'down' | 'left' | 'right';
}

export const GAMEPAD_CALIBRATION_STEPS: readonly GamepadCalibrationStepMeta[] = [
  // Левый стик
  {
    id: 'stickLeftUp',
    title: 'Левый стик · Вверх',
    prompt: 'Отклоните левый стик до упора ВВЕРХ',
    group: 'left_stick',
    groupLabel: 'Левый стик (оси X / Y)',
    direction: 'up',
  },
  {
    id: 'stickLeftDown',
    title: 'Левый стик · Вниз',
    prompt: 'Отклоните левый стик до упора ВНИЗ',
    group: 'left_stick',
    groupLabel: 'Левый стик (оси X / Y)',
    direction: 'down',
  },
  {
    id: 'stickLeftLeft',
    title: 'Левый стик · Влево',
    prompt: 'Отклоните левый стик до упора ВЛЕВО',
    group: 'left_stick',
    groupLabel: 'Левый стик (оси X / Y)',
    direction: 'left',
  },
  {
    id: 'stickLeftRight',
    title: 'Левый стик · Вправо',
    prompt: 'Отклоните левый стик до упора ВПРАВО',
    group: 'left_stick',
    groupLabel: 'Левый стик (оси X / Y)',
    direction: 'right',
  },

  // Крестовина (D-Pad)
  {
    id: 'dpadUp',
    title: 'Крестовина (D-Pad) · Вверх',
    prompt: 'Нажмите ВВЕРХ на крестовине геймпада',
    group: 'dpad',
    groupLabel: 'Крестовина (D-Pad)',
    direction: 'up',
  },
  {
    id: 'dpadDown',
    title: 'Крестовина (D-Pad) · Вниз',
    prompt: 'Нажмите ВНИЗ на крестовине геймпада',
    group: 'dpad',
    groupLabel: 'Крестовина (D-Pad)',
    direction: 'down',
  },
  {
    id: 'dpadLeft',
    title: 'Крестовина (D-Pad) · Влево',
    prompt: 'Нажмите ВЛЕВО на крестовине геймпада',
    group: 'dpad',
    groupLabel: 'Крестовина (D-Pad)',
    direction: 'left',
  },
  {
    id: 'dpadRight',
    title: 'Крестовина (D-Pad) · Вправо',
    prompt: 'Нажмите ВПРАВО на крестовине геймпада',
    group: 'dpad',
    groupLabel: 'Крестовина (D-Pad)',
    direction: 'right',
  },

  // Правый стик
  {
    id: 'stickRightUp',
    title: 'Правый стик · Вверх',
    prompt: 'Отклоните правый стик до упора ВВЕРХ',
    group: 'right_stick',
    groupLabel: 'Правый стик (оси X / Y)',
    direction: 'up',
  },
  {
    id: 'stickRightDown',
    title: 'Правый стик · Вниз',
    prompt: 'Отклоните правый стик до упора ВНИЗ',
    group: 'right_stick',
    groupLabel: 'Правый стик (оси X / Y)',
    direction: 'down',
  },
  {
    id: 'stickRightLeft',
    title: 'Правый стик · Влево',
    prompt: 'Отклоните правый стик до упора ВЛЕВО',
    group: 'right_stick',
    groupLabel: 'Правый стик (оси X / Y)',
    direction: 'left',
  },
  {
    id: 'stickRightRight',
    title: 'Правый стик · Вправо',
    prompt: 'Отклоните правый стик до упора ВПРАВО',
    group: 'right_stick',
    groupLabel: 'Правый стик (оси X / Y)',
    direction: 'right',
  },

  // Кнопки геймпада
  {
    id: 'btnA',
    title: 'Кнопка A (нижняя)',
    prompt: 'Нажмите нижнюю кнопку (A / ✕)',
    group: 'buttons',
    groupLabel: 'Кнопки геймпада',
  },
  {
    id: 'btnB',
    title: 'Кнопка B (правая)',
    prompt: 'Нажмите правую кнопку (B / ○)',
    group: 'buttons',
    groupLabel: 'Кнопки геймпада',
  },
  {
    id: 'btnX',
    title: 'Кнопка X (левая)',
    prompt: 'Нажмите левую кнопку (X / □)',
    group: 'buttons',
    groupLabel: 'Кнопки геймпада',
  },
  {
    id: 'btnY',
    title: 'Кнопка Y (верхняя)',
    prompt: 'Нажмите верхнюю кнопку (Y / △)',
    group: 'buttons',
    groupLabel: 'Кнопки геймпада',
  },
  {
    id: 'l1',
    title: 'Левый бампер (L1 / LB)',
    prompt: 'Нажмите левый верхний бампер (L1 / LB)',
    group: 'buttons',
    groupLabel: 'Кнопки геймпада',
  },
  {
    id: 'r1',
    title: 'Правый бампер (R1 / RB)',
    prompt: 'Нажмите правый верхний бампер (R1 / RB)',
    group: 'buttons',
    groupLabel: 'Кнопки геймпада',
  },
  {
    id: 'l2',
    title: 'Левый курок (L2 / LT)',
    prompt: 'Нажмите левый курок (L2 / LT)',
    group: 'buttons',
    groupLabel: 'Кнопки геймпада',
  },
  {
    id: 'r2',
    title: 'Правый курок (R2 / RT)',
    prompt: 'Нажмите правый курок (R2 / RT)',
    group: 'buttons',
    groupLabel: 'Кнопки геймпада',
  },
  {
    id: 'select',
    title: 'Кнопка Select / Back',
    prompt: 'Нажмите кнопку Select / Back / Share',
    group: 'buttons',
    groupLabel: 'Кнопки геймпада',
  },
  {
    id: 'start',
    title: 'Кнопка Start / Menu',
    prompt: 'Нажмите кнопку Start / Menu / Options',
    group: 'buttons',
    groupLabel: 'Кнопки геймпада',
  },
];

export type GamepadInputSource =
  | { kind: 'button'; index: number }
  | { kind: 'axis'; index: number; dir: 1 | -1; rest: number }
  | { kind: 'hat'; index: number; value: number; rest: number };

export type GamepadCalibrationBindings = Partial<
  Record<GamepadActionId, GamepadInputSource | null>
>;

export interface GamepadCalibrationProfile {
  version: 2;
  padId: string;
  updatedAt: number;
  bindings: GamepadCalibrationBindings;
}

export interface GamepadBaseline {
  restAxes: number[];
  restButtons: boolean[];
}

export const GAMEPAD_CALIBRATION_STORAGE_KEY = 'zx_gamepad_calibration_v2';

const CALIBRATION_BUTTON_THRESHOLD = 0.55;
const CALIBRATION_AXIS_DELTA = 0.55;
const CALIBRATION_HAT_REST_MIN = 1.15;
const CALIBRATION_HAT_DELTA = 0.35;
const RELEASE_AXIS_TOLERANCE = 0.28;

export function isCalibrationButtonDown(btn: GamepadButtonLike | null | undefined): boolean {
  if (!btn) return false;
  return Boolean(btn.pressed) || (btn.value !== undefined && btn.value > CALIBRATION_BUTTON_THRESHOLD);
}

export function captureGamepadBaseline(pad: GamepadLike): GamepadBaseline {
  const axesLen = pad.axes?.length ?? 0;
  const restAxes: number[] = new Array(axesLen);
  for (let i = 0; i < axesLen; i++) {
    const v = pad.axes![i];
    restAxes[i] = Number.isFinite(v) ? v : 0;
  }
  const btnLen = pad.buttons?.length ?? 0;
  const restButtons: boolean[] = new Array(btnLen);
  for (let i = 0; i < btnLen; i++) {
    restButtons[i] = isCalibrationButtonDown(pad.buttons![i]);
  }
  return { restAxes, restButtons };
}

export function isGamepadAtRest(pad: GamepadLike, baseline: GamepadBaseline): boolean {
  const btnLen = pad.buttons?.length ?? 0;
  for (let i = 0; i < btnLen; i++) {
    if (isCalibrationButtonDown(pad.buttons![i])) return false;
  }
  const axesLen = pad.axes?.length ?? 0;
  for (let i = 0; i < axesLen; i++) {
    const v = pad.axes![i];
    if (!Number.isFinite(v)) continue;
    const rest = baseline.restAxes[i] ?? 0;
    if (Math.abs(v - rest) > RELEASE_AXIS_TOLERANCE) return false;
  }
  return true;
}

export function detectGamepadCalibrationInput(
  pad: GamepadLike,
  baseline: GamepadBaseline
): GamepadInputSource | null {
  const btnLen = pad.buttons?.length ?? 0;
  for (let i = 0; i < btnLen; i++) {
    const down = isCalibrationButtonDown(pad.buttons![i]);
    if (down && !baseline.restButtons[i]) {
      return { kind: 'button', index: i };
    }
  }

  let bestIndex = -1;
  let bestDelta = 0;
  let bestVal = 0;
  let bestRest = 0;
  let bestIsHat = false;

  const axesLen = pad.axes?.length ?? 0;
  for (let i = 0; i < axesLen; i++) {
    const val = pad.axes![i];
    if (!Number.isFinite(val)) continue;
    const rest = baseline.restAxes[i] ?? 0;
    const delta = Math.abs(val - rest);

    if (Math.abs(rest) > CALIBRATION_HAT_REST_MIN) {
      if (Math.abs(val) <= 1.05 && delta > CALIBRATION_HAT_DELTA && delta > bestDelta) {
        bestIndex = i;
        bestDelta = delta;
        bestVal = val;
        bestRest = rest;
        bestIsHat = true;
      }
      continue;
    }

    if (delta > CALIBRATION_AXIS_DELTA && delta > bestDelta) {
      bestIndex = i;
      bestDelta = delta;
      bestVal = val;
      bestRest = rest;
      bestIsHat = false;
    }
  }

  if (bestIndex < 0) return null;

  if (bestIsHat) {
    return {
      kind: 'hat',
      index: bestIndex,
      value: Math.round(bestVal * 1000) / 1000,
      rest: Math.round(bestRest * 1000) / 1000,
    };
  }

  const normalizedRest = Math.abs(bestRest) < 0.25 ? 0 : Math.round(bestRest * 100) / 100;
  return {
    kind: 'axis',
    index: bestIndex,
    dir: bestVal > bestRest ? 1 : -1,
    rest: normalizedRest,
  };
}

export function isGamepadInputActive(pad: GamepadLike, src: GamepadInputSource): boolean {
  if (src.kind === 'button') {
    const btns = pad.buttons;
    if (!btns || src.index >= btns.length) return false;
    const btn = btns[src.index];
    if (!btn) return false;
    return Boolean(btn.pressed) || (btn.value !== undefined && btn.value > 0.5);
  }
  const axes = pad.axes;
  if (!axes || src.index >= axes.length) return false;
  const val = axes[src.index];
  if (!Number.isFinite(val)) return false;

  if (src.kind === 'hat') {
    return Math.abs(val - src.rest) > 0.2 && Math.abs(val - src.value) <= 0.16;
  }

  if (src.rest === 0) {
    return src.dir > 0 ? val > 0.32 : val < -0.32;
  }
  return src.dir > 0 ? val > src.rest + 0.45 : val < src.rest - 0.45;
}

export function formatGamepadInputSource(src: GamepadInputSource | null | undefined): string {
  if (!src) return 'Пропущено';
  if (src.kind === 'button') {
    return `Кнопка #${src.index + 1}`;
  }
  if (src.kind === 'hat') {
    return `POV ось #${src.index + 1} (${src.value.toFixed(2)})`;
  }
  return `Ось #${src.index + 1} (${src.dir > 0 ? '+' : '−'})`;
}

export function describeLiveGamepadActivity(
  pad: GamepadLike,
  baseline: GamepadBaseline | null
): string | null {
  const btns = pad.buttons;
  if (btns) {
    for (let i = 0; i < btns.length; i++) {
      if (isCalibrationButtonDown(btns[i])) {
        return `Активна кнопка #${i + 1}`;
      }
    }
  }
  const axes = pad.axes;
  if (axes) {
    let bestIdx = -1;
    let bestDelta = 0.18;
    let bestVal = 0;
    for (let i = 0; i < axes.length; i++) {
      const val = axes[i];
      if (!Number.isFinite(val)) continue;
      const rest = baseline?.restAxes[i] ?? 0;
      const delta = Math.abs(val - rest);
      if (delta > bestDelta) {
        bestDelta = delta;
        bestIdx = i;
        bestVal = val;
      }
    }
    if (bestIdx >= 0) {
      return `Активна ось #${bestIdx + 1}: ${bestVal >= 0 ? '+' : ''}${bestVal.toFixed(2)}`;
    }
  }
  return null;
}

export function countCalibratedBindings(profile: GamepadCalibrationProfile | null): number {
  if (!profile) return 0;
  let count = 0;
  for (let i = 0; i < GAMEPAD_CALIBRATION_STEPS.length; i++) {
    const id = GAMEPAD_CALIBRATION_STEPS[i].id;
    if (profile.bindings[id]) count++;
  }
  return count;
}

function resolveStorage(storage?: StorageLike | null): StorageLike | null {
  if (storage !== undefined) return storage;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Ignore storage access errors
  }
  return null;
}

function sanitizeSource(raw: unknown): GamepadInputSource | null | undefined {
  if (raw === null) return null;
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  if (
    obj.kind === 'button' &&
    typeof obj.index === 'number' &&
    Number.isInteger(obj.index) &&
    obj.index >= 0 &&
    obj.index < 64
  ) {
    return { kind: 'button', index: obj.index };
  }
  if (
    obj.kind === 'axis' &&
    typeof obj.index === 'number' &&
    Number.isInteger(obj.index) &&
    obj.index >= 0 &&
    obj.index < 32 &&
    (obj.dir === 1 || obj.dir === -1) &&
    typeof obj.rest === 'number' &&
    Number.isFinite(obj.rest)
  ) {
    return { kind: 'axis', index: obj.index, dir: obj.dir, rest: obj.rest };
  }
  if (
    obj.kind === 'hat' &&
    typeof obj.index === 'number' &&
    Number.isInteger(obj.index) &&
    obj.index >= 0 &&
    obj.index < 32 &&
    typeof obj.value === 'number' &&
    Number.isFinite(obj.value) &&
    typeof obj.rest === 'number' &&
    Number.isFinite(obj.rest)
  ) {
    return { kind: 'hat', index: obj.index, value: obj.value, rest: obj.rest };
  }
  return undefined;
}

export function sanitizeGamepadCalibration(raw: unknown): GamepadCalibrationProfile | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (obj.version !== 2 || !obj.bindings || typeof obj.bindings !== 'object') return null;
  const rawBindings = obj.bindings as Record<string, unknown>;
  const bindings: GamepadCalibrationBindings = {};
  let hasAny = false;
  for (let i = 0; i < GAMEPAD_CALIBRATION_STEPS.length; i++) {
    const id = GAMEPAD_CALIBRATION_STEPS[i].id;
    const sanitized = sanitizeSource(rawBindings[id]);
    if (sanitized !== undefined) {
      bindings[id] = sanitized;
      if (sanitized !== null) hasAny = true;
    }
  }
  if (!hasAny) return null;
  return {
    version: 2,
    padId: typeof obj.padId === 'string' && obj.padId.trim() ? obj.padId.trim() : 'Геймпад',
    updatedAt:
      typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) ? obj.updatedAt : Date.now(),
    bindings,
  };
}

export function loadGamepadCalibration(storage?: StorageLike | null): GamepadCalibrationProfile | null {
  const store = resolveStorage(storage);
  if (!store) return null;
  try {
    const raw = store.getItem(GAMEPAD_CALIBRATION_STORAGE_KEY);
    if (!raw) return null;
    return sanitizeGamepadCalibration(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveGamepadCalibration(
  profile: GamepadCalibrationProfile,
  storage?: StorageLike | null
): void {
  const store = resolveStorage(storage);
  if (!store) return;
  try {
    const clean = sanitizeGamepadCalibration(profile);
    if (!clean) return;
    store.setItem(GAMEPAD_CALIBRATION_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // Ignore storage errors
  }
}

export function clearGamepadCalibration(storage?: StorageLike | null): void {
  const store = resolveStorage(storage);
  if (!store) return;
  try {
    store.setItem(GAMEPAD_CALIBRATION_STORAGE_KEY, '');
  } catch {
    // Ignore storage errors
  }
}
