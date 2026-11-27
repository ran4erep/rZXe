import test from 'node:test';
import assert from 'node:assert/strict';
import { PickerGestureSession } from './pickerGesture';

test('single tap waits for pointerUp before committing single target', () => {
  const session = new PickerGestureSession();
  const space = { kind: 'key' as const, id: 'SPACE' };

  session.pointerDown(1, space);
  assert.equal(session.getSnapshot().isCapturing, true);
  assert.deepEqual(session.getSnapshot().heldTargets, [space]);

  const result = session.pointerUp(1);
  assert.deepEqual(result, space);
  assert.equal(session.getSnapshot().isCapturing, false);
});

test('holding CAPS and pressing 5 waits until both fingers release and commits CAPS+5 combo', () => {
  const session = new PickerGestureSession();
  const caps = { kind: 'key' as const, id: 'CAPS' };
  const key5 = { kind: 'key' as const, id: '5' };

  session.pointerDown(1, caps);
  session.pointerDown(2, key5);
  assert.equal(session.pointerUp(2), null);
  assert.equal(session.getSnapshot().isCapturing, true);

  assert.deepEqual(session.pointerUp(1), {
    kind: 'combo',
    targets: [caps, key5],
  });
});

test('pressing key first and SYMBOL second normalizes SYMBOL to first slot', () => {
  const session = new PickerGestureSession();
  const keyP = { kind: 'key' as const, id: 'P' };
  const sym = { kind: 'key' as const, id: 'SYMBOL' };

  session.pointerDown(1, keyP);
  session.pointerDown(2, sym);
  assert.equal(session.pointerUp(2), null);

  assert.deepEqual(session.pointerUp(1), {
    kind: 'combo',
    targets: [sym, keyP],
  });
});

test('tapping another key while holding CAPS replaces second key in combo', () => {
  const session = new PickerGestureSession();
  const caps = { kind: 'key' as const, id: 'CAPS' };
  const key5 = { kind: 'key' as const, id: '5' };
  const key8 = { kind: 'key' as const, id: '8' };

  session.pointerDown(1, caps);
  session.pointerDown(2, key5);
  assert.equal(session.pointerUp(2), null);

  session.pointerDown(3, key8);
  assert.equal(session.pointerUp(3), null);

  assert.deepEqual(session.pointerUp(1), {
    kind: 'combo',
    targets: [caps, key8],
  });
});

test('physical keyboard chord waits until all physical keys release', () => {
  const session = new PickerGestureSession();
  const caps = { kind: 'key' as const, id: 'CAPS' };
  const space = { kind: 'key' as const, id: 'SPACE' };

  session.physicalKeyDown('ShiftLeft', caps);
  session.physicalKeyDown('ShiftLeft', caps);
  session.physicalKeyDown('Space', space);
  assert.equal(session.physicalKeyUp('Space'), null);
  assert.deepEqual(session.physicalKeyUp('ShiftLeft'), {
    kind: 'combo',
    targets: [caps, space],
  });
});

test('pointerCancel clears abandoned gesture without false commit', () => {
  const session = new PickerGestureSession();
  session.pointerDown(1, { kind: 'key', id: 'ENTER' });
  session.pointerCancel(1);
  assert.equal(session.getSnapshot().isCapturing, false);
  assert.equal(session.getSnapshot().capturedTargets.length, 0);
});
