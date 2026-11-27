import { GamepadButtonLike, GamepadLike } from './keyboard';
import {
  GamepadActionId,
  GamepadCalibrationProfile,
  GamepadInputSource,
  isGamepadInputActive,
} from './gamepadCalibration';

export interface PhysicalGamepadSink {
  setJoystickMask: (mask5: number) => void;
  setKey: (keyId: string, isDown: boolean) => void;
  setMouseButtons: (left?: boolean, right?: boolean) => void;
  onAnyPress?: () => void;
}

export const GAMEPAD_AXIS_DEADZONE = 0.32;

// First 5 bits directly align with ZX Spectrum Kempston bits (0=R, 1=L, 2=D, 3=U, 4=Fire)
const BIT_RIGHT = 1 << 0;
const BIT_LEFT = 1 << 1;
const BIT_DOWN = 1 << 2;
const BIT_UP = 1 << 3;
const BIT_FIRE = 1 << 4;
const BIT_SPACE = 1 << 5; // X (button 2) -> SPACE
const BIT_ENTER = 1 << 6; // Y (button 3) -> ENTER
const BIT_LMB = 1 << 7;   // L1 (button 4) -> LMB
const BIT_RMB = 1 << 8;   // R1 (button 5) -> RMB
const BIT_BREAK = 1 << 9; // Start (button 9) -> CAPS + SPACE (BREAK)

const JOY_BITS_MASK = BIT_RIGHT | BIT_LEFT | BIT_DOWN | BIT_UP | BIT_FIRE;

const ACTION_TO_BIT: ReadonlyArray<readonly [GamepadActionId, number]> = [
  ['stickLeftRight', BIT_RIGHT],
  ['dpadRight', BIT_RIGHT],
  ['stickRightRight', BIT_RIGHT],
  ['stickLeftLeft', BIT_LEFT],
  ['dpadLeft', BIT_LEFT],
  ['stickRightLeft', BIT_LEFT],
  ['stickLeftDown', BIT_DOWN],
  ['dpadDown', BIT_DOWN],
  ['stickRightDown', BIT_DOWN],
  ['stickLeftUp', BIT_UP],
  ['dpadUp', BIT_UP],
  ['stickRightUp', BIT_UP],
  ['btnA', BIT_FIRE],
  ['btnB', BIT_FIRE],
  ['r2', BIT_FIRE],
  ['btnX', BIT_SPACE],
  ['l2', BIT_SPACE],
  ['btnY', BIT_ENTER],
  ['l1', BIT_LMB],
  ['r1', BIT_RMB],
  ['start', BIT_BREAK],
  ['select', BIT_BREAK],
];

interface CompiledBinding {
  bit: number;
  src: GamepadInputSource;
}

function compileCalibration(
  profile: GamepadCalibrationProfile | null | undefined
): CompiledBinding[] | null {
  if (!profile) return null;
  const list: CompiledBinding[] = [];
  for (let i = 0; i < ACTION_TO_BIT.length; i++) {
    const [actionId, bit] = ACTION_TO_BIT[i];
    const src = profile.bindings[actionId];
    if (src) {
      list.push({ bit, src });
    }
  }
  return list.length > 0 ? list : null;
}

function isBtnPressed(
  buttons: ArrayLike<GamepadButtonLike | null | undefined>,
  index: number
): boolean {
  if (index >= buttons.length) return false;
  const btn = buttons[index];
  if (!btn) return false;
  return Boolean(btn.pressed) || (btn.value !== undefined && btn.value > 0.5);
}

/**
 * Reads all connected standard gamepads into a compact integer bitmask (zero heap allocations).
 * Standard W3C mapping:
 * - Left stick (axes 0/1) & D-Pad (12..15) -> Joystick directions (U/D/L/R)
 * - A (0) & B (1) -> Fire
 * - X (2) -> Space, Y (3) -> Enter
 * - L1 (4) -> Left Mouse Button, R1 (5) -> Right Mouse Button
 * - Start (9) -> Break (CAPS + SPACE)
 */
export function readPhysicalGamepadMask(
  pads: ArrayLike<GamepadLike | null | undefined>
): number {
  let mask = 0;
  for (let i = 0; i < pads.length; i++) {
    const pad = pads[i];
    if (!pad || pad.connected === false) continue;

    const axes = pad.axes;
    const buttons = pad.buttons;
    const axX = axes && axes.length > 0 && Number.isFinite(axes[0]) ? axes[0] : 0;
    const axY = axes && axes.length > 1 && Number.isFinite(axes[1]) ? axes[1] : 0;

    if (axY < -GAMEPAD_AXIS_DEADZONE || (buttons && isBtnPressed(buttons, 12))) mask |= BIT_UP;
    if (axY > GAMEPAD_AXIS_DEADZONE || (buttons && isBtnPressed(buttons, 13))) mask |= BIT_DOWN;
    if (axX < -GAMEPAD_AXIS_DEADZONE || (buttons && isBtnPressed(buttons, 14))) mask |= BIT_LEFT;
    if (axX > GAMEPAD_AXIS_DEADZONE || (buttons && isBtnPressed(buttons, 15))) mask |= BIT_RIGHT;

    if (buttons) {
      if (isBtnPressed(buttons, 0) || isBtnPressed(buttons, 1)) mask |= BIT_FIRE;
      if (isBtnPressed(buttons, 2)) mask |= BIT_SPACE;
      if (isBtnPressed(buttons, 3)) mask |= BIT_ENTER;
      if (isBtnPressed(buttons, 4)) mask |= BIT_LMB;
      if (isBtnPressed(buttons, 5)) mask |= BIT_RMB;
      if (isBtnPressed(buttons, 9)) mask |= BIT_BREAK;
    }
  }
  return mask;
}

function readCompiledGamepadMask(
  pads: ArrayLike<GamepadLike | null | undefined>,
  compiled: readonly CompiledBinding[]
): number {
  let mask = 0;
  for (let i = 0; i < pads.length; i++) {
    const pad = pads[i];
    if (!pad || pad.connected === false) continue;
    for (let j = 0; j < compiled.length; j++) {
      const entry = compiled[j];
      if (isGamepadInputActive(pad, entry.src)) {
        mask |= entry.bit;
      }
    }
  }
  return mask;
}

export function hasAnyConnectedGamepad(
  pads: ArrayLike<GamepadLike | null | undefined>
): boolean {
  for (let i = 0; i < pads.length; i++) {
    const pad = pads[i];
    if (pad && pad.connected !== false) return true;
  }
  return false;
}

/**
 * Edge-triggered, zero-allocation physical gamepad tracker.
 * Emits events to the emulator ONLY when a mapped stick axis or button state changes.
 */
export class PhysicalGamepadTracker {
  private prevMask = 0;
  private compiledCalibration: CompiledBinding[] | null = null;

  public setCalibration(profile: GamepadCalibrationProfile | null): void {
    this.compiledCalibration = compileCalibration(profile);
  }

  public get activeMask(): number {
    return this.prevMask;
  }

  public poll(pads: ArrayLike<GamepadLike | null | undefined>, sink: PhysicalGamepadSink): void {
    const nextMask = this.compiledCalibration
      ? readCompiledGamepadMask(pads, this.compiledCalibration)
      : readPhysicalGamepadMask(pads);
    this.applyMask(nextMask, sink);
  }

  public releaseAll(sink: PhysicalGamepadSink): void {
    this.applyMask(0, sink);
  }

  private applyMask(nextMask: number, sink: PhysicalGamepadSink): void {
    // Prevent opposing directions on same axis
    if ((nextMask & (BIT_LEFT | BIT_RIGHT)) === (BIT_LEFT | BIT_RIGHT)) {
      nextMask &= ~(BIT_LEFT | BIT_RIGHT);
    }
    if ((nextMask & (BIT_UP | BIT_DOWN)) === (BIT_UP | BIT_DOWN)) {
      nextMask &= ~(BIT_UP | BIT_DOWN);
    }

    const prevMask = this.prevMask;
    const diff = nextMask ^ prevMask;
    if (diff === 0) return;

    this.prevMask = nextMask;

    if ((nextMask & ~prevMask) !== 0) {
      sink.onAnyPress?.();
    }

    if ((diff & JOY_BITS_MASK) !== 0) {
      sink.setJoystickMask(nextMask & JOY_BITS_MASK);
    }

    // Space may be held either directly via `space` or via `break` (`CAPS`+`SPACE`)
    const prevBreak = (prevMask & BIT_BREAK) !== 0;
    const nextBreak = (nextMask & BIT_BREAK) !== 0;
    if (prevBreak !== nextBreak) {
      sink.setKey('CAPS', nextBreak);
    }

    const prevSpaceHeld = (prevMask & (BIT_SPACE | BIT_BREAK)) !== 0;
    const nextSpaceHeld = (nextMask & (BIT_SPACE | BIT_BREAK)) !== 0;
    if (prevSpaceHeld !== nextSpaceHeld) {
      sink.setKey('SPACE', nextSpaceHeld);
    }

    if ((diff & BIT_ENTER) !== 0) {
      sink.setKey('ENTER', (nextMask & BIT_ENTER) !== 0);
    }

    if ((diff & (BIT_LMB | BIT_RMB)) !== 0) {
      sink.setMouseButtons(
        (diff & BIT_LMB) !== 0 ? (nextMask & BIT_LMB) !== 0 : undefined,
        (diff & BIT_RMB) !== 0 ? (nextMask & BIT_RMB) !== 0 : undefined
      );
    }
  }
}
