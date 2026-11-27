import { getSpectrumKeyDisplayLabel, KeyboardLayout } from './keyboard';
import { KEY_SPEC_BY_ID } from './topRowConfig';

export type ControlButtonSize = 'sm' | 'md' | 'lg';
export type StickDirection = 'up' | 'down' | 'left' | 'right';
export type JoyTargetDir = 'up' | 'down' | 'left' | 'right' | 'fire';

export interface JoyStatePatch {
  up?: boolean;
  down?: boolean;
  left?: boolean;
  right?: boolean;
  fire?: boolean;
}

export type SingleControlTarget =
  | { kind: 'key'; id: string }
  | { kind: 'joy'; dir: JoyTargetDir }
  | { kind: 'mouse'; button: 'left' | 'right' };

export type ControlTarget =
  | SingleControlTarget
  | { kind: 'combo'; targets: [SingleControlTarget, SingleControlTarget] };

export interface CustomButtonConfig {
  id: string;
  xPct: number;
  yPct: number;
  size: ControlButtonSize;
  target: ControlTarget;
  label?: string;
}

export interface CustomStickConfig {
  xPct: number;
  yPct: number;
  size: ControlButtonSize;
  up: ControlTarget;
  down: ControlTarget;
  left: ControlTarget;
  right: ControlTarget;
}

export interface CustomControlProfile {
  id: string;
  name: string;
  stick: CustomStickConfig | null;
  buttons: CustomButtonConfig[];
}

export interface CustomProfilesState {
  version: 1;
  activeProfileId: string;
  profiles: CustomControlProfile[];
}

export const CUSTOM_PROFILES_STORAGE_KEY = 'zx_spectrum_custom_control_profiles_v1';

export interface StickDirsState {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
}

export interface EmittedTargetAction {
  target: SingleControlTarget;
  down: boolean;
}

const MODIFIER_KEY_IDS = new Set<string>(['CAPS', 'SYMBOL']);

export function isModifierControlTarget(target: SingleControlTarget): boolean {
  return target.kind === 'key' && MODIFIER_KEY_IDS.has(target.id);
}

/**
 * Orders a 2-target combo so any Spectrum shift modifier (CAPS / SYMBOL) comes first.
 * Ensures ZX Spectrum ROM/games see the modifier pressed before the main key and released after.
 */
export function normalizeComboTargets(
  first: SingleControlTarget,
  second: SingleControlTarget
): [SingleControlTarget, SingleControlTarget] {
  if (isModifierControlTarget(second) && !isModifierControlTarget(first)) {
    return [second, first];
  }
  return [first, second];
}

export function expandControlTarget(target: ControlTarget): SingleControlTarget[] {
  if (target.kind === 'combo') {
    return [target.targets[0], target.targets[1]];
  }
  return [target];
}

export function clampPct(value: number, min = 4, max = 96): number {
  if (!Number.isFinite(value)) return 50;
  return Math.max(min, Math.min(max, Math.round(value * 10) / 10));
}

export interface ControlPositionBoundsPct {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

/**
 * Computes exact percentage bounds [minX, maxX] and [minY, maxY] for a center-anchored
 * element (`translate(-50%, -50%)`) so its entire box stays inside the control surface.
 */
export function computeControlPositionBoundsPct(
  surfaceWidth: number,
  surfaceHeight: number,
  elementWidth: number,
  elementHeight: number,
  edgePaddingPx = 2
): ControlPositionBoundsPct {
  if (
    !Number.isFinite(surfaceWidth) ||
    !Number.isFinite(surfaceHeight) ||
    surfaceWidth <= 0 ||
    surfaceHeight <= 0
  ) {
    return { minX: 4, maxX: 96, minY: 6, maxY: 94 };
  }

  const safeW = Number.isFinite(elementWidth) && elementWidth > 0 ? elementWidth : 0;
  const safeH = Number.isFinite(elementHeight) && elementHeight > 0 ? elementHeight : 0;
  const pad = Math.max(0, edgePaddingPx);

  const halfWPct = ((safeW * 0.5 + pad) / surfaceWidth) * 100;
  const halfHPct = ((safeH * 0.5 + pad) / surfaceHeight) * 100;

  let minX: number;
  let maxX: number;
  if (halfWPct >= 50) {
    minX = 50;
    maxX = 50;
  } else {
    minX = Math.min(50, Math.ceil(halfWPct * 10) / 10);
    maxX = Math.max(50, Math.floor((100 - halfWPct) * 10) / 10);
  }

  let minY: number;
  let maxY: number;
  if (halfHPct >= 50) {
    minY = 50;
    maxY = 50;
  } else {
    minY = Math.min(50, Math.ceil(halfHPct * 10) / 10);
    maxY = Math.max(50, Math.floor((100 - halfHPct) * 10) / 10);
  }

  return { minX, maxX, minY, maxY };
}

export function clampControlCenterPct(
  xPct: number,
  yPct: number,
  surfaceWidth: number,
  surfaceHeight: number,
  elementWidth: number,
  elementHeight: number,
  edgePaddingPx = 2
): { xPct: number; yPct: number } {
  const bounds = computeControlPositionBoundsPct(
    surfaceWidth,
    surfaceHeight,
    elementWidth,
    elementHeight,
    edgePaddingPx
  );
  return {
    xPct: clampPct(xPct, bounds.minX, bounds.maxX),
    yPct: clampPct(yPct, bounds.minY, bounds.maxY),
  };
}

/**
 * Maximum visual offset (in px) for the red stick knob so it stays strictly inside
 * the stick base rim across sm/md/lg sizes (matching the standard Kempston stick).
 */
export function computeStickMaxKnobTravelPx(padWidth: number, knobWidth: number): number {
  if (!Number.isFinite(padWidth) || padWidth <= 0) return 0;
  const safeKnob = Number.isFinite(knobWidth) && knobWidth > 0 ? knobWidth : padWidth * 0.38;
  const padRadius = padWidth * 0.5;
  const knobRadius = safeKnob * 0.5;
  const rimMargin = Math.max(4, padWidth * 0.055);
  return Math.max(8, padRadius - knobRadius - rimMargin);
}

export function singleTargetKey(target: SingleControlTarget): string {
  if (target.kind === 'key') return `key:${target.id}`;
  if (target.kind === 'joy') return `joy:${target.dir}`;
  return `mouse:${target.button}`;
}

export function targetKey(target: ControlTarget): string {
  if (target.kind === 'combo') {
    return `combo:${singleTargetKey(target.targets[0])}+${singleTargetKey(target.targets[1])}`;
  }
  return singleTargetKey(target);
}

export function singleTargetsEqual(a: SingleControlTarget, b: SingleControlTarget): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === 'key' && b.kind === 'key') return a.id === b.id;
  if (a.kind === 'joy' && b.kind === 'joy') return a.dir === b.dir;
  if (a.kind === 'mouse' && b.kind === 'mouse') return a.button === b.button;
  return false;
}

export function targetsEqual(a: ControlTarget, b: ControlTarget): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === 'combo' && b.kind === 'combo') {
    return (
      singleTargetsEqual(a.targets[0], b.targets[0]) &&
      singleTargetsEqual(a.targets[1], b.targets[1])
    );
  }
  if (a.kind !== 'combo' && b.kind !== 'combo') {
    return singleTargetsEqual(a, b);
  }
  return false;
}

const JOY_LABELS: Record<JoyTargetDir, string> = {
  up: 'JOY ↑',
  down: 'JOY ↓',
  left: 'JOY ←',
  right: 'JOY →',
  fire: 'FIRE',
};

const COMPACT_KEY_LABELS: Partial<Record<string, string>> = {
  SPACE: 'SPACE',
  ENTER: 'ENT',
  CAPS: 'CAPS',
  SYMBOL: 'SYM',
};

const COMBO_PART_LABELS: Partial<Record<string, string>> = {
  CAPS: 'C⇧',
  SYMBOL: 'S⇧',
  SPACE: 'SPC',
  ENTER: 'ENT',
};

function getSingleTargetDisplayLabel(
  target: SingleControlTarget,
  inCombo = false,
  layout: KeyboardLayout = 'en'
): string {
  if (target.kind === 'key') {
    if (inCombo && COMBO_PART_LABELS[target.id]) {
      return COMBO_PART_LABELS[target.id]!;
    }
    const spec = KEY_SPEC_BY_ID.get(target.id);
    if (spec) {
      if (COMPACT_KEY_LABELS[target.id]) return COMPACT_KEY_LABELS[target.id]!;
      return getSpectrumKeyDisplayLabel(spec, layout);
    }
    return target.id;
  }
  if (target.kind === 'joy') {
    return JOY_LABELS[target.dir];
  }
  return target.button === 'left' ? 'ЛКМ' : 'ПКМ';
}

export function getTargetDisplayLabel(
  target: ControlTarget,
  customLabel?: string,
  layout: KeyboardLayout = 'en'
): string {
  const trimmed = customLabel?.trim();
  if (trimmed) return trimmed;
  if (target.kind === 'combo') {
    return `${getSingleTargetDisplayLabel(target.targets[0], true, layout)}+${getSingleTargetDisplayLabel(target.targets[1], true, layout)}`;
  }
  return getSingleTargetDisplayLabel(target, false, layout);
}

function getSingleTargetAriaLabel(
  target: SingleControlTarget,
  layout: KeyboardLayout = 'en'
): string {
  if (target.kind === 'key') {
    const spec = KEY_SPEC_BY_ID.get(target.id);
    if (!spec) return target.id;
    const shown = getSpectrumKeyDisplayLabel(spec, layout);
    return shown !== spec.label ? `${shown} (${spec.label})` : spec.label;
  }
  if (target.kind === 'joy') {
    return JOY_LABELS[target.dir];
  }
  return target.button === 'left' ? 'Левая кнопка мыши' : 'Правая кнопка мыши';
}

export function getTargetAriaLabel(
  target: ControlTarget,
  customLabel?: string,
  layout: KeyboardLayout = 'en'
): string {
  const baseName =
    target.kind === 'combo'
      ? `${getSingleTargetAriaLabel(target.targets[0], layout)} + ${getSingleTargetAriaLabel(target.targets[1], layout)}`
      : getSingleTargetAriaLabel(target, layout);
  return customLabel?.trim() ? `${customLabel.trim()} (${baseName})` : baseName;
}

export function computeStickTransition(
  prevActiveMap: Map<string, SingleControlTarget>,
  nextDirs: StickDirsState,
  stick: Pick<CustomStickConfig, 'up' | 'down' | 'left' | 'right'>
): { nextActiveMap: Map<string, SingleControlTarget>; actions: EmittedTargetAction[] } {
  const nextActiveMap = new Map<string, SingleControlTarget>();
  const dirs: StickDirection[] = ['up', 'down', 'left', 'right'];

  for (const d of dirs) {
    if (nextDirs[d]) {
      const expanded = expandControlTarget(stick[d]);
      for (const single of expanded) {
        nextActiveMap.set(singleTargetKey(single), single);
      }
    }
  }

  const actions: EmittedTargetAction[] = [];
  const toRelease: SingleControlTarget[] = [];
  for (const [k, target] of prevActiveMap.entries()) {
    if (!nextActiveMap.has(k)) {
      toRelease.push(target);
    }
  }
  for (let i = toRelease.length - 1; i >= 0; i--) {
    actions.push({ target: toRelease[i], down: false });
  }
  for (const [k, target] of nextActiveMap.entries()) {
    if (!prevActiveMap.has(k)) {
      actions.push({ target, down: true });
    }
  }
  return { nextActiveMap, actions };
}

/**
 * Reference-counted hold tracker shared across all custom overlay controls (buttons + stick).
 * Prevents overlapping combos or stick directions from prematurely releasing a shared modifier/key,
 * and guarantees press order ([0] then [1]) and reverse release order ([1] then [0]).
 */
export class TargetHoldManager {
  private readonly sources = new Map<string, SingleControlTarget[]>();
  private readonly refCounts = new Map<string, { target: SingleControlTarget; count: number }>();

  public setSource(sourceId: string, nextTargets: SingleControlTarget[]): EmittedTargetAction[] {
    const prevTargets = this.sources.get(sourceId) ?? [];
    if (nextTargets.length === 0) {
      this.sources.delete(sourceId);
    } else {
      this.sources.set(sourceId, nextTargets);
    }

    const actions: EmittedTargetAction[] = [];

    for (let i = 0; i < nextTargets.length; i++) {
      const t = nextTargets[i];
      const k = singleTargetKey(t);
      const entry = this.refCounts.get(k);
      if (!entry || entry.count === 0) {
        this.refCounts.set(k, { target: t, count: 1 });
        actions.push({ target: t, down: true });
      } else {
        entry.count++;
      }
    }

    for (let i = prevTargets.length - 1; i >= 0; i--) {
      const t = prevTargets[i];
      const k = singleTargetKey(t);
      const entry = this.refCounts.get(k);
      if (!entry) continue;
      entry.count--;
      if (entry.count <= 0) {
        this.refCounts.delete(k);
        actions.push({ target: entry.target, down: false });
      }
    }

    return actions;
  }

  public releaseAll(): EmittedTargetAction[] {
    const actions: EmittedTargetAction[] = [];
    const entries = Array.from(this.refCounts.values());
    for (let i = entries.length - 1; i >= 0; i--) {
      if (!isModifierControlTarget(entries[i].target)) {
        actions.push({ target: entries[i].target, down: false });
      }
    }
    for (let i = entries.length - 1; i >= 0; i--) {
      if (isModifierControlTarget(entries[i].target)) {
        actions.push({ target: entries[i].target, down: false });
      }
    }
    this.sources.clear();
    this.refCounts.clear();
    return actions;
  }
}

export function dispatchTargetActions(
  actions: EmittedTargetAction[],
  handlers: {
    onKeyEvent: (keyId: string, isDown: boolean) => void;
    onJoystickChange: (patch: JoyStatePatch) => void;
    onMouseButton: (left?: boolean, right?: boolean) => void;
  }
): void {
  if (actions.length === 0) return;
  let joyPatch: JoyStatePatch | null = null;
  let leftMouse: boolean | undefined;
  let rightMouse: boolean | undefined;

  for (let i = 0; i < actions.length; i++) {
    const act = actions[i];
    const t = act.target;
    if (t.kind === 'key') {
      handlers.onKeyEvent(t.id, act.down);
    } else if (t.kind === 'joy') {
      if (!joyPatch) joyPatch = {};
      joyPatch[t.dir] = act.down;
    } else {
      if (t.button === 'left') leftMouse = act.down;
      else rightMouse = act.down;
    }
  }

  if (joyPatch) {
    handlers.onJoystickChange(joyPatch);
  }
  if (leftMouse !== undefined || rightMouse !== undefined) {
    handlers.onMouseButton(leftMouse, rightMouse);
  }
}

export function createDefaultStickConfig(): CustomStickConfig {
  return {
    xPct: 22,
    yPct: 72,
    size: 'md',
    up: { kind: 'joy', dir: 'up' },
    down: { kind: 'joy', dir: 'down' },
    left: { kind: 'joy', dir: 'left' },
    right: { kind: 'joy', dir: 'right' },
  };
}

export function createDefaultProfilesState(): CustomProfilesState {
  return {
    version: 1,
    activeProfileId: 'profile_1',
    profiles: [
      {
        id: 'profile_1',
        name: 'Профиль 1',
        stick: null,
        buttons: [],
      },
    ],
  };
}

function isValidSingleTarget(raw: unknown): raw is SingleControlTarget {
  if (!raw || typeof raw !== 'object') return false;
  const r = raw as Record<string, unknown>;
  if (r.kind === 'key') {
    return typeof r.id === 'string' && KEY_SPEC_BY_ID.has(r.id);
  }
  if (r.kind === 'joy') {
    return (
      r.dir === 'up' ||
      r.dir === 'down' ||
      r.dir === 'left' ||
      r.dir === 'right' ||
      r.dir === 'fire'
    );
  }
  if (r.kind === 'mouse') {
    return r.button === 'left' || r.button === 'right';
  }
  return false;
}

function isValidTarget(raw: unknown): raw is ControlTarget {
  if (isValidSingleTarget(raw)) return true;
  if (!raw || typeof raw !== 'object') return false;
  const r = raw as Record<string, unknown>;
  if (r.kind === 'combo' && Array.isArray(r.targets) && r.targets.length === 2) {
    const [a, b] = r.targets;
    return isValidSingleTarget(a) && isValidSingleTarget(b) && !singleTargetsEqual(a, b);
  }
  return false;
}

function isValidSize(raw: unknown): raw is ControlButtonSize {
  return raw === 'sm' || raw === 'md' || raw === 'lg';
}

export function sanitizeProfilesState(raw: unknown): CustomProfilesState {
  const fallback = createDefaultProfilesState();
  if (!raw || typeof raw !== 'object') return fallback;
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.profiles) || obj.profiles.length === 0) return fallback;

  const profiles: CustomControlProfile[] = [];
  const baseStick = createDefaultStickConfig();

  for (let i = 0; i < obj.profiles.length; i++) {
    const p = obj.profiles[i] as Record<string, unknown> | null;
    if (!p || typeof p !== 'object') continue;
    const id = typeof p.id === 'string' && p.id.trim() ? p.id.trim() : `profile_${i + 1}`;
    const name =
      typeof p.name === 'string' && p.name.trim() ? p.name.trim().slice(0, 40) : `Профиль ${i + 1}`;

    let stick: CustomStickConfig | null = null;
    if (p.stick && typeof p.stick === 'object') {
      const rawStick = p.stick as Record<string, unknown>;
      if (rawStick.enabled !== false) {
        stick = {
          xPct: clampPct(typeof rawStick.xPct === 'number' ? rawStick.xPct : baseStick.xPct, 0, 100),
          yPct: clampPct(typeof rawStick.yPct === 'number' ? rawStick.yPct : baseStick.yPct, 0, 100),
          size: isValidSize(rawStick.size) ? rawStick.size : 'md',
          up: isValidTarget(rawStick.up) ? rawStick.up : baseStick.up,
          down: isValidTarget(rawStick.down) ? rawStick.down : baseStick.down,
          left: isValidTarget(rawStick.left) ? rawStick.left : baseStick.left,
          right: isValidTarget(rawStick.right) ? rawStick.right : baseStick.right,
        };
      }
    }

    const buttons: CustomButtonConfig[] = [];
    if (Array.isArray(p.buttons)) {
      for (let bIdx = 0; bIdx < p.buttons.length; bIdx++) {
        const b = p.buttons[bIdx] as Record<string, unknown> | null;
        if (!b || typeof b !== 'object' || !isValidTarget(b.target)) continue;
        buttons.push({
          id: typeof b.id === 'string' && b.id.trim() ? b.id.trim() : `btn_${bIdx + 1}`,
          xPct: clampPct(typeof b.xPct === 'number' ? b.xPct : 50, 0, 100),
          yPct: clampPct(typeof b.yPct === 'number' ? b.yPct : 50, 0, 100),
          size: isValidSize(b.size) ? b.size : 'md',
          target: b.target,
          label:
            typeof b.label === 'string' && b.label.trim() ? b.label.trim().slice(0, 10) : undefined,
        });
      }
    }

    profiles.push({ id, name, stick, buttons });
  }

  if (profiles.length === 0) return fallback;
  const requestedId = typeof obj.activeProfileId === 'string' ? obj.activeProfileId : '';
  const hasActive = profiles.some((p) => p.id === requestedId);
  return {
    version: 1,
    activeProfileId: hasActive ? requestedId : profiles[0].id,
    profiles,
  };
}

export function loadCustomProfiles(): CustomProfilesState {
  try {
    if (typeof localStorage === 'undefined') return createDefaultProfilesState();
    const raw = localStorage.getItem(CUSTOM_PROFILES_STORAGE_KEY);
    if (!raw) return createDefaultProfilesState();
    return sanitizeProfilesState(JSON.parse(raw));
  } catch {
    return createDefaultProfilesState();
  }
}

export function saveCustomProfiles(state: CustomProfilesState): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(CUSTOM_PROFILES_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private mode errors
  }
}

export function getActiveProfile(state: CustomProfilesState): CustomControlProfile {
  return state.profiles.find((p) => p.id === state.activeProfileId) ?? state.profiles[0];
}

export function createProfile(state: CustomProfilesState, name: string): CustomProfilesState {
  const trimmed = name.trim().slice(0, 40) || `Профиль ${state.profiles.length + 1}`;
  const id = `prof_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const nextProfile: CustomControlProfile = {
    id,
    name: trimmed,
    stick: null,
    buttons: [],
  };
  return {
    version: 1,
    activeProfileId: id,
    profiles: [...state.profiles, nextProfile],
  };
}

export function renameProfile(
  state: CustomProfilesState,
  profileId: string,
  name: string
): CustomProfilesState {
  const trimmed = name.trim().slice(0, 40);
  if (!trimmed) return state;
  return {
    ...state,
    profiles: state.profiles.map((p) => (p.id === profileId ? { ...p, name: trimmed } : p)),
  };
}

export function deleteProfile(
  state: CustomProfilesState,
  profileId: string
): CustomProfilesState {
  const remaining = state.profiles.filter((p) => p.id !== profileId);
  if (remaining.length === 0) {
    return createDefaultProfilesState();
  }
  const activeStillExists = remaining.some((p) => p.id === state.activeProfileId);
  return {
    ...state,
    activeProfileId: activeStillExists ? state.activeProfileId : remaining[0].id,
    profiles: remaining,
  };
}

export function updateActiveProfile(
  state: CustomProfilesState,
  updater: (profile: CustomControlProfile) => CustomControlProfile
): CustomProfilesState {
  return {
    ...state,
    profiles: state.profiles.map((p) => (p.id === state.activeProfileId ? updater(p) : p)),
  };
}
