import test from 'node:test';
import assert from 'node:assert/strict';
import { GamepadLike, KeyboardMatrix } from './keyboard';
import {
  captureGamepadBaseline,
  countCalibratedBindings,
  describeLiveGamepadActivity,
  detectGamepadCalibrationInput,
  formatGamepadInputSource,
  GamepadCalibrationProfile,
  isGamepadAtRest,
  loadGamepadCalibration,
  saveGamepadCalibration,
  StorageLike,
} from './gamepadCalibration';
import { PhysicalGamepadSink, PhysicalGamepadTracker } from './physicalGamepad';

function makePad(axes: number[], pressedButtons: number[]): GamepadLike {
  const maxBtn = Math.max(16, ...pressedButtons.map((b) => b + 1));
  const buttons = Array.from({ length: maxBtn }, (_, idx) => ({
    pressed: pressedButtons.includes(idx),
    value: pressedButtons.includes(idx) ? 1 : 0,
  }));
  return {
    connected: true,
    axes,
    buttons,
  };
}

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
  };
}

test('detectGamepadCalibrationInput detects buttons, standard axes, trigger axes, and POV hat switches', () => {
  const restPad = makePad([0, 0, -1, 0, 0, 0, 0, 0, 0, 3.2857], []);
  const baseline = captureGamepadBaseline(restPad);

  assert.equal(isGamepadAtRest(restPad, baseline), true);
  assert.equal(detectGamepadCalibrationInput(restPad, baseline), null);
  assert.equal(describeLiveGamepadActivity(restPad, baseline), null);

  const btnPad = makePad([0, 0, -1, 0, 0, 0, 0, 0, 0, 3.2857], [7]);
  assert.equal(isGamepadAtRest(btnPad, baseline), false);
  assert.deepEqual(detectGamepadCalibrationInput(btnPad, baseline), { kind: 'button', index: 7 });
  assert.equal(describeLiveGamepadActivity(btnPad, baseline), 'Активна кнопка #8');

  const axisPad = makePad([0, 0, -1, -0.85, 0, 0, 0, 0, 0, 3.2857], []);
  assert.deepEqual(detectGamepadCalibrationInput(axisPad, baseline), {
    kind: 'axis',
    index: 3,
    dir: -1,
    rest: 0,
  });
  assert.equal(describeLiveGamepadActivity(axisPad, baseline), 'Активна ось #4: -0.85');

  const triggerPad = makePad([0, 0, 0.8, 0, 0, 0, 0, 0, 0, 3.2857], []);
  assert.deepEqual(detectGamepadCalibrationInput(triggerPad, baseline), {
    kind: 'axis',
    index: 2,
    dir: 1,
    rest: -1,
  });

  const hatPad = makePad([0, 0, -1, 0, 0, 0, 0, 0, 0, -1], []);
  assert.deepEqual(detectGamepadCalibrationInput(hatPad, baseline), {
    kind: 'hat',
    index: 9,
    value: -1,
    rest: 3.286,
  });
});

test('PhysicalGamepadTracker uses calibrated physical gamepad sticks/dpad/buttons cleanly', () => {
  const profile: GamepadCalibrationProfile = {
    version: 2,
    padId: 'Exotic Dual-Stick Pad',
    updatedAt: 123456,
    bindings: {
      stickLeftUp: { kind: 'axis', index: 3, dir: -1, rest: 0 },
      stickLeftDown: { kind: 'axis', index: 3, dir: 1, rest: 0 },
      stickLeftLeft: { kind: 'axis', index: 2, dir: -1, rest: 0 },
      stickLeftRight: { kind: 'axis', index: 2, dir: 1, rest: 0 },
      dpadUp: { kind: 'hat', index: 9, value: -1, rest: 3.286 },
      dpadDown: { kind: 'hat', index: 9, value: 0.143, rest: 3.286 },
      btnA: { kind: 'button', index: 11 },
      btnX: { kind: 'button', index: 6 },
      btnY: { kind: 'button', index: 7 },
      l1: { kind: 'button', index: 8 },
      r1: { kind: 'button', index: 10 },
      start: { kind: 'button', index: 12 },
    },
  };

  const storage = createMemoryStorage();
  saveGamepadCalibration(profile, storage);
  const loaded = loadGamepadCalibration(storage);
  assert.deepEqual(loaded, profile);
  assert.equal(countCalibratedBindings(loaded), 12);
  assert.equal(formatGamepadInputSource(profile.bindings.btnA), 'Кнопка #12');
  assert.equal(formatGamepadInputSource(null), 'Пропущено');

  const matrix = new KeyboardMatrix();
  const tracker = new PhysicalGamepadTracker();
  tracker.setCalibration(loaded);

  const sink: PhysicalGamepadSink = {
    setJoystickMask: (m) => matrix.setHardwareJoystickMask(m),
    setKey: (id, down) => matrix.setHardwareKey(id, down),
    setMouseButtons: (left, right) => {
      if (left !== undefined) matrix.setKempstonMouseButton(0, left);
      if (right !== undefined) matrix.setKempstonMouseButton(1, right);
    },
  };

  // Press POV hat UP (-1), axis 2 right (+0.9), btnA (11), btnX (6), l1 (8)
  tracker.poll([makePad([0, 0, 0.9, 0, 0, 0, 0, 0, 0, -1], [11, 6, 8])], sink);
  // Kempston: bit 0 (R) | bit 3 (U) | bit 4 (Fire) = 0x19
  assert.equal(matrix.kempston, 0x19);
  assert.equal(matrix.readRows(0x7f) & 0x01, 0);
  assert.equal(matrix.mouseButtons & 0x01, 0);

  // Switching to QAOP maps U->Q, R->P cleanly
  matrix.setJoystickMode('qaop');
  assert.equal(matrix.kempston, 0);
  assert.equal(matrix.readRows(0xfb) & 0x01, 0, 'Q active for Up');
  assert.equal(matrix.readRows(0xdf) & 0x01, 0, 'P active for Right');

  // Release all
  tracker.poll([makePad([0, 0, 0, 0, 0, 0, 0, 0, 0, 3.2857], [])], sink);
  assert.equal(matrix.kempston, 0);
  assert.equal(matrix.readRows(0x7f) & 0x01, 1);
  assert.equal(matrix.readRows(0xfb) & 0x01, 1);
  assert.equal(matrix.readRows(0xdf) & 0x01, 1);
});

test('PhysicalGamepadTracker handles Start (CAPS+SPACE) together with X (SPACE) hold safely', () => {
  const tracker = new PhysicalGamepadTracker();
  const events: Array<{ id: string; down: boolean }> = [];
  const sink: PhysicalGamepadSink = {
    setJoystickMask: () => {},
    setKey: (id, down) => events.push({ id, down }),
    setMouseButtons: () => {},
  };

  tracker.poll([makePad([0, 0], [2, 9])], sink);
  assert.deepEqual(events, [
    { id: 'CAPS', down: true },
    { id: 'SPACE', down: true },
  ]);

  events.length = 0;
  tracker.poll([makePad([0, 0], [2])], sink);
  assert.deepEqual(events, [{ id: 'CAPS', down: false }]);

  events.length = 0;
  tracker.poll([makePad([0, 0], [])], sink);
  assert.deepEqual(events, [{ id: 'SPACE', down: false }]);
});
