import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TargetHoldManager,
  clampControlCenterPct,
  computeControlPositionBoundsPct,
  computeStickMaxKnobTravelPx,
  computeStickTransition,
  createDefaultProfilesState,
  createDefaultStickConfig,
  createProfile,
  deleteProfile,
  dispatchTargetActions,
  expandControlTarget,
  getTargetDisplayLabel,
  normalizeComboTargets,
  renameProfile,
  sanitizeProfilesState,
} from './customProfiles';

test('normalizeComboTargets puts CAPS/SYMBOL modifier first regardless of press order', () => {
  const caps = { kind: 'key' as const, id: 'CAPS' };
  const sym = { kind: 'key' as const, id: 'SYMBOL' };
  const key5 = { kind: 'key' as const, id: '5' };
  const keyP = { kind: 'key' as const, id: 'P' };

  assert.deepEqual(normalizeComboTargets(key5, caps), [caps, key5]);
  assert.deepEqual(normalizeComboTargets(caps, key5), [caps, key5]);
  assert.deepEqual(normalizeComboTargets(keyP, sym), [sym, keyP]);
  assert.equal(getTargetDisplayLabel({ kind: 'combo', targets: [caps, key5] }), 'C⇧+5');
  assert.equal(getTargetDisplayLabel({ kind: 'combo', targets: [sym, keyP] }), 'S⇧+P');
});

test('TargetHoldManager preserves shared modifier across overlapping buttons and releases in reverse order', () => {
  const mgr = new TargetHoldManager();
  const caps = { kind: 'key' as const, id: 'CAPS' };
  const key5 = { kind: 'key' as const, id: '5' };
  const key8 = { kind: 'key' as const, id: '8' };

  // Press button A: CAPS + 5
  const aDown = mgr.setSource('btn:a', expandControlTarget({ kind: 'combo', targets: [caps, key5] }));
  assert.deepEqual(aDown, [
    { target: caps, down: true },
    { target: key5, down: true },
  ]);

  // Press button B: CAPS + 8 -> CAPS already held, only press 8
  const bDown = mgr.setSource('btn:b', expandControlTarget({ kind: 'combo', targets: [caps, key8] }));
  assert.deepEqual(bDown, [{ target: key8, down: true }]);

  // Release button A -> 5 releases, CAPS stays held because B still holds it
  const aUp = mgr.setSource('btn:a', []);
  assert.deepEqual(aUp, [{ target: key5, down: false }]);

  // Release button B -> 8 releases first, then CAPS
  const bUp = mgr.setSource('btn:b', []);
  assert.deepEqual(bUp, [
    { target: key8, down: false },
    { target: caps, down: false },
  ]);
});

test('TargetHoldManager releaseAll releases non-modifier keys before modifiers', () => {
  const mgr = new TargetHoldManager();
  mgr.setSource('btn:1', [
    { kind: 'key', id: 'CAPS' },
    { kind: 'key', id: 'SPACE' },
  ]);
  const allOff = mgr.releaseAll();
  assert.deepEqual(allOff, [
    { target: { kind: 'key', id: 'SPACE' }, down: false },
    { target: { kind: 'key', id: 'CAPS' }, down: false },
  ]);
});

test('computeStickTransition and dispatchTargetActions group joystick patches atomically', () => {
  const stick = {
    ...createDefaultStickConfig(),
    up: {
      kind: 'combo' as const,
      targets: [
        { kind: 'key' as const, id: 'CAPS' },
        { kind: 'key' as const, id: '7' },
      ] as [{ kind: 'key'; id: 'CAPS' }, { kind: 'key'; id: '7' }],
    },
  };
  const step1 = computeStickTransition(
    new Map(),
    { up: true, down: false, left: false, right: true },
    stick
  );

  const keyEvents: Array<{ id: string; down: boolean }> = [];
  const joyPatches: Array<Record<string, boolean>> = [];
  const mouseEvents: Array<{ l?: boolean; r?: boolean }> = [];
  dispatchTargetActions(step1.actions, {
    onKeyEvent: (id, down) => keyEvents.push({ id, down }),
    onJoystickChange: (patch) => joyPatches.push({ ...patch }),
    onMouseButton: (l, r) => mouseEvents.push({ l, r }),
  });

  assert.deepEqual(keyEvents, [
    { id: 'CAPS', down: true },
    { id: '7', down: true },
  ]);
  assert.deepEqual(joyPatches, [{ right: true }]);
  assert.deepEqual(mouseEvents, []);
});

test('profile CRUD and sanitizeProfilesState validate and clamp safely', () => {
  let state = createDefaultProfilesState();
  state = createProfile(state, '  Dizzy  ');
  assert.equal(state.profiles.length, 2);
  assert.equal(state.profiles[1].name, 'Dizzy');

  state = renameProfile(state, state.activeProfileId, 'Jetpac');
  assert.equal(state.profiles[1].name, 'Jetpac');

  const polluted = sanitizeProfilesState({
    version: 1,
    activeProfileId: 'missing',
    profiles: [
      {
        id: 'p1',
        name: 'Test',
        stick: { xPct: -50, yPct: 120, size: 'invalid' },
        buttons: [
          { id: 'b1', xPct: 200, yPct: -10, size: 'lg', target: { kind: 'key', id: 'SPACE' } },
          { id: 'bad', xPct: 50, yPct: 50, size: 'md', target: { kind: 'key', id: 'NOPE' } },
        ],
      },
    ],
  });

  assert.equal(polluted.activeProfileId, 'p1');
  assert.equal(polluted.profiles[0].stick?.xPct, 0);
  assert.equal(polluted.profiles[0].stick?.yPct, 100);
  assert.equal(polluted.profiles[0].stick?.size, 'md');
  assert.equal(polluted.profiles[0].buttons.length, 1);
  assert.equal(polluted.profiles[0].buttons[0].xPct, 100);
  assert.equal(polluted.profiles[0].buttons[0].yPct, 0);

  state = deleteProfile(state, state.activeProfileId);
  assert.equal(state.profiles.length, 1);
  const reset = deleteProfile(state, state.activeProfileId);
  assert.equal(reset.profiles[0].name, 'Профиль 1');
});

test('computeControlPositionBoundsPct and clampControlCenterPct keep elements strictly inside surface', () => {
  // Desktop compact box: 896x210, button 64x44
  const bounds = computeControlPositionBoundsPct(896, 210, 64, 44, 2);
  const topLeft = clampControlCenterPct(0, 0, 896, 210, 64, 44, 2);
  const bottomRight = clampControlCenterPct(100, 100, 896, 210, 64, 44, 2);

  assert.equal(topLeft.xPct, bounds.minX);
  assert.equal(topLeft.yPct, bounds.minY);
  assert.equal(bottomRight.xPct, bounds.maxX);
  assert.equal(bottomRight.yPct, bounds.maxY);

  // Verify pixel edges never exit [0, surfaceWidth] x [0, surfaceHeight]
  const topEdgePx = (topLeft.yPct / 100) * 210 - 22;
  const bottomEdgePx = (bottomRight.yPct / 100) * 210 + 22;
  const leftEdgePx = (topLeft.xPct / 100) * 896 - 32;
  const rightEdgePx = (bottomRight.xPct / 100) * 896 + 32;

  assert.ok(topEdgePx >= 1.9, `top edge clipped: ${topEdgePx}`);
  assert.ok(bottomEdgePx <= 208.1, `bottom edge clipped: ${bottomEdgePx}`);
  assert.ok(leftEdgePx >= 1.9, `left edge clipped: ${leftEdgePx}`);
  assert.ok(rightEdgePx <= 894.1, `right edge clipped: ${rightEdgePx}`);

  // Fullscreen tall surface: 1440x900, small button 44x38 can reach the very top
  const fsTop = clampControlCenterPct(0, 0, 1440, 900, 44, 38, 2);
  const fsTopEdgePx = (fsTop.yPct / 100) * 900 - 19;
  assert.ok(fsTopEdgePx >= 1.9 && fsTopEdgePx < 4, `unexpected top gap: ${fsTopEdgePx}`);
});

test('computeStickMaxKnobTravelPx keeps knob strictly inside base rim for all sizes', () => {
  const sizes: Array<{ pad: number; knob: number }> = [
    { pad: 112, knob: 44 }, // sm
    { pad: 144, knob: 56 }, // md
    { pad: 176, knob: 64 }, // lg
  ];
  for (const { pad, knob } of sizes) {
    const travel = computeStickMaxKnobTravelPx(pad, knob);
    const outerEdge = travel + knob * 0.5;
    assert.ok(travel > 0);
    assert.ok(outerEdge < pad * 0.5, `knob overflows pad: ${outerEdge} >= ${pad * 0.5}`);
  }
});
