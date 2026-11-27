import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  clampControlCenterPct,
  clampPct,
  computeControlPositionBoundsPct,
  computeStickMaxKnobTravelPx,
  ControlButtonSize,
  ControlPositionBoundsPct,
  CustomControlProfile,
  CustomStickConfig,
  dispatchTargetActions,
  expandControlTarget,
  getTargetAriaLabel,
  getTargetDisplayLabel,
  JoyStatePatch,
  SingleControlTarget,
  singleTargetKey,
  StickDirection,
  TargetHoldManager,
} from '../emulator/customProfiles';
import { triggerHaptic } from '../emulator/haptics';
import { useSuppressBrowserTouchHold } from '../hooks/useSuppressBrowserTouchHold';
import { CustomSelection } from './CustomEditToolbar';
import { getControlAssetSrc } from './SpectrumKeyboard';
import keycapRubberImg from '../assets/images/keycap_rubber_sym_1794677202991.jpg';
import joystickBaseImg from '../assets/images/joystick_base_1794670388626.jpg';
import joystickKnobImg from '../assets/images/joystick_knob_1794670387428.jpg';
import gamepadFireBtnImg from '../assets/images/gamepad_fire_btn_1794670389899.jpg';
import mouseBtnRetroImg from '../assets/images/mouse_button_clean_1794743369844.jpg';

interface CustomControlsOverlayProps {
  profile: CustomControlProfile;
  editMode: boolean;
  selection: CustomSelection;
  onSelect: (sel: CustomSelection) => void;
  onOpenButtonPicker: (buttonId: string) => void;
  onMoveButton: (buttonId: string, xPct: number, yPct: number) => void;
  onMoveStick: (xPct: number, yPct: number) => void;
  onKeyEvent: (id: string, down: boolean) => void;
  onJoystickChange: (patch: JoyStatePatch) => void;
  onMouseMove: (dx: number, dy: number) => void;
  onMouseButton: (left?: boolean, right?: boolean) => void;
  onUserInteract: () => void;
  onEditDraggingChange?: (dragging: boolean) => void;
  fullscreenOverlay?: boolean;
}

const KEYCAP_SIZE_CLASSES: Record<ControlButtonSize, string> = {
  sm: 'min-w-[44px] h-[38px] px-2 text-[11px] rounded-md',
  md: 'min-w-[56px] h-[44px] px-2.5 text-xs rounded-md',
  lg: 'min-w-[70px] h-[52px] px-3 text-sm rounded-lg',
};

const FIRE_SIZE_CLASSES: Record<ControlButtonSize, string> = {
  sm: 'w-[76px] h-[54px] rounded-xl text-xs',
  md: 'w-24 h-[68px] rounded-2xl text-sm',
  lg: 'w-28 h-[78px] rounded-2xl text-sm',
};

const MOUSE_SIZE_CLASSES: Record<ControlButtonSize, string> = {
  sm: 'min-w-[52px] h-11 px-2.5 text-[11px]',
  md: 'min-w-[68px] h-14 px-3 text-xs',
  lg: 'min-w-[84px] h-16 px-3.5 text-sm',
};

const STICK_SIZE_CLASSES: Record<ControlButtonSize, { pad: string; knob: string; padPx: number; knobPx: number }> = {
  sm: { pad: 'w-28 h-28', knob: 'w-11 h-11', padPx: 112, knobPx: 44 },
  md: { pad: 'w-36 h-36', knob: 'w-14 h-14', padPx: 144, knobPx: 56 },
  lg: { pad: 'w-44 h-44', knob: 'w-16 h-16', padPx: 176, knobPx: 64 },
};

const FALLBACK_KEYCAP_DIMS: Record<ControlButtonSize, { w: number; h: number }> = {
  sm: { w: 48, h: 38 },
  md: { w: 62, h: 44 },
  lg: { w: 76, h: 52 },
};

const FALLBACK_FIRE_DIMS: Record<ControlButtonSize, { w: number; h: number }> = {
  sm: { w: 76, h: 54 },
  md: { w: 96, h: 68 },
  lg: { w: 112, h: 78 },
};

const FALLBACK_MOUSE_DIMS: Record<ControlButtonSize, { w: number; h: number }> = {
  sm: { w: 52, h: 44 },
  md: { w: 68, h: 56 },
  lg: { w: 84, h: 64 },
};

export const CustomControlsOverlay: React.FC<CustomControlsOverlayProps> = React.memo(
  ({
    profile,
    editMode,
    selection,
    onSelect,
    onOpenButtonPicker,
    onMoveButton,
    onMoveStick,
    onKeyEvent,
    onJoystickChange,
    onMouseMove,
    onMouseButton,
    onUserInteract,
    onEditDraggingChange,
    fullscreenOverlay = false,
  }) => {
    const touchSurfaceRef = useRef<HTMLDivElement | null>(null);
    useSuppressBrowserTouchHold(touchSurfaceRef);

    const [surfaceSize, setSurfaceSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
    const [measuredDims, setMeasuredDims] = useState<Record<string, { w: number; h: number }>>({});

    const holdManagerRef = useRef<TargetHoldManager>(new TargetHoldManager());
    const [pressedButtons, setPressedButtons] = useState<Record<string, boolean>>({});
    const [stickActiveDirs, setStickActiveDirs] = useState({
      up: false,
      down: false,
      left: false,
      right: false,
    });

    // Background borderless Kempston mouse trackpad state (zero-render during drag)
    const bgMouseGlowRef = useRef<HTMLDivElement | null>(null);
    const bgRectRef = useRef<{ left: number; top: number } | null>(null);
    const bgSubpixelRem = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
    const bgClickTimer = useRef<number | null>(null);
    const lastBgTapUpTime = useRef(0);
    const bgMousePointer = useRef<{
      id: number;
      startX: number;
      startY: number;
      lastX: number;
      lastY: number;
      downTime: number;
      moved: boolean;
      tapHoldDrag: boolean;
    } | null>(null);

    // Stick tracking refs (zero-render during analog slide)
    const stickPadRef = useRef<HTMLDivElement | null>(null);
    const stickKnobRef = useRef<HTMLDivElement | null>(null);
    const stickPointerId = useRef<number | null>(null);
    const stickRectRef = useRef<{
      left: number;
      top: number;
      width: number;
      maxTravel: number;
    } | null>(null);
    const prevStickDirKey = useRef('0000');
    const stickRef = useRef<CustomStickConfig | null>(profile.stick);
    stickRef.current = profile.stick;

    const btnPointerIdsRef = useRef<Record<string, number>>({});

    // Edit-mode drag refs (direct DOM positioning during drag)
    const dragRef = useRef<{
      kind: 'button' | 'stick';
      id: string;
      pointerId: number;
      startX: number;
      startY: number;
      origXPct: number;
      origYPct: number;
      latestXPct: number;
      latestYPct: number;
      moved: boolean;
      el: HTMLElement;
      surfaceWidth: number;
      surfaceHeight: number;
      bounds: ControlPositionBoundsPct;
    } | null>(null);

    const releaseAllHeldControls = useCallback(() => {
      bgMousePointer.current = null;
      bgRectRef.current = null;
      stickPointerId.current = null;
      stickRectRef.current = null;
      prevStickDirKey.current = '0000';
      btnPointerIdsRef.current = {};
      if (bgMouseGlowRef.current) bgMouseGlowRef.current.style.opacity = '0';
      if (stickKnobRef.current) stickKnobRef.current.style.transform = 'translate3d(0px, 0px, 0)';
      const actions = holdManagerRef.current.releaseAll();
      if (actions.length > 0) {
        dispatchTargetActions(actions, {
          onKeyEvent,
          onJoystickChange,
          onMouseButton,
        });
      }
      setPressedButtons((prev) => (Object.keys(prev).length > 0 ? {} : prev));
      setStickActiveDirs((prev) =>
        prev.up || prev.down || prev.left || prev.right
          ? { up: false, down: false, left: false, right: false }
          : prev
      );
    }, [onJoystickChange, onKeyEvent, onMouseButton]);

    // Track surface dimensions via ResizeObserver (fires only on layout resize, zero game-loop CPU)
    useLayoutEffect(() => {
      const surface = touchSurfaceRef.current;
      if (!surface) return;

      const updateSize = () => {
        const w = surface.clientWidth;
        const h = surface.clientHeight;
        setSurfaceSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
      };

      updateSize();
      if (typeof ResizeObserver !== 'undefined') {
        const ro = new ResizeObserver(updateSize);
        ro.observe(surface);
        return () => ro.disconnect();
      }
      window.addEventListener('resize', updateSize);
      return () => window.removeEventListener('resize', updateSize);
    }, []);

    // Measure actual element sizes only when profile controls or edit mode change
    useLayoutEffect(() => {
      const surface = touchSurfaceRef.current;
      if (!surface) return;
      const nodes = surface.querySelectorAll<HTMLElement>('[data-custom-el-id]');
      const next: Record<string, { w: number; h: number }> = {};
      nodes.forEach((node) => {
        const id = node.dataset.customElId;
        if (id) {
          next[id] = { w: node.offsetWidth, h: node.offsetHeight };
        }
      });
      setMeasuredDims((prev) => {
        const prevKeys = Object.keys(prev);
        const nextKeys = Object.keys(next);
        if (prevKeys.length === nextKeys.length) {
          let same = true;
          for (let i = 0; i < nextKeys.length; i++) {
            const k = nextKeys[i];
            if (!prev[k] || prev[k].w !== next[k].w || prev[k].h !== next[k].h) {
              same = false;
              break;
            }
          }
          if (same) return prev;
        }
        return next;
      });
    }, [profile.buttons, profile.stick, editMode, surfaceSize]);

    // Release all active touches cleanly if entering editMode or switching profiles
    useEffect(() => {
      releaseAllHeldControls();
      dragRef.current = null;
      onEditDraggingChange?.(false);
    }, [editMode, profile.id, releaseAllHeldControls, onEditDraggingChange]);

    // Global safety net for lost focus / visibilitychange
    useEffect(() => {
      const handleLostFocus = () => releaseAllHeldControls();
      const handleVisibility = () => {
        if (document.hidden) releaseAllHeldControls();
      };
      window.addEventListener('blur', handleLostFocus);
      document.addEventListener('visibilitychange', handleVisibility);
      return () => {
        window.removeEventListener('blur', handleLostFocus);
        document.removeEventListener('visibilitychange', handleVisibility);
        if (bgClickTimer.current !== null) window.clearTimeout(bgClickTimer.current);
        releaseAllHeldControls();
      };
    }, [releaseAllHeldControls]);

    // ---------------- Background Borderless Mouse Trackpad ----------------
    const updateBgGlow = (clientX: number, clientY: number, visible: boolean) => {
      if (fullscreenOverlay) return;
      const glow = bgMouseGlowRef.current;
      const surface = touchSurfaceRef.current;
      if (!glow || !surface) return;
      if (!visible) {
        glow.style.opacity = '0';
        return;
      }
      let rect = bgRectRef.current;
      if (!rect) {
        const b = surface.getBoundingClientRect();
        rect = { left: b.left, top: b.top };
        bgRectRef.current = rect;
      }
      const lx = clientX - rect.left - 34;
      const ly = clientY - rect.top - 34;
      glow.style.transform = `translate3d(${lx.toFixed(1)}px, ${ly.toFixed(1)}px, 0px)`;
      glow.style.opacity = '1';
    };

    const handleBgPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.target !== e.currentTarget && e.target !== bgMouseGlowRef.current) return;
      e.preventDefault();
      onUserInteract();

      if (editMode) {
        onSelect(null);
        return;
      }

      if (bgMousePointer.current !== null) return;

      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore
      }

      if (!fullscreenOverlay) {
        const b = e.currentTarget.getBoundingClientRect();
        bgRectRef.current = { left: b.left, top: b.top };
        updateBgGlow(e.clientX, e.clientY, true);
      }

      const now = performance.now();
      const isTapHoldDrag = now - lastBgTapUpTime.current < 240;
      if (isTapHoldDrag) {
        onMouseButton(true, undefined);
        triggerHaptic(10);
      }

      bgMousePointer.current = {
        id: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        downTime: now,
        moved: false,
        tapHoldDrag: isTapHoldDrag,
      };
    };

    const handleBgPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
      const p = bgMousePointer.current;
      if (!p || p.id !== e.pointerId || editMode) return;
      e.preventDefault();
      updateBgGlow(e.clientX, e.clientY, true);

      const dx = e.clientX - p.lastX;
      const dy = e.clientY - p.lastY;
      p.lastX = e.clientX;
      p.lastY = e.clientY;

      if (!p.moved && Math.hypot(e.clientX - p.startX, e.clientY - p.startY) > 5) {
        p.moved = true;
      }

      if (dx !== 0 || dy !== 0) {
        const fx = bgSubpixelRem.current.x + dx * 1.45;
        const fy = bgSubpixelRem.current.y + dy * 1.45;
        const ix = Math.trunc(fx);
        const iy = Math.trunc(fy);
        bgSubpixelRem.current.x = fx - ix;
        bgSubpixelRem.current.y = fy - iy;
        if (ix !== 0 || iy !== 0) {
          onMouseMove(ix, iy);
        }
      }
    };

    const handleBgPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
      const p = bgMousePointer.current;
      if (!p || p.id !== e.pointerId) return;
      bgMousePointer.current = null;
      bgRectRef.current = null;
      updateBgGlow(0, 0, false);

      if (p.tapHoldDrag) {
        onMouseButton(false, undefined);
        lastBgTapUpTime.current = 0;
        return;
      }

      const now = performance.now();
      if (!p.moved && now - p.downTime < 260) {
        lastBgTapUpTime.current = now;
        triggerHaptic(8);
        if (bgClickTimer.current !== null) window.clearTimeout(bgClickTimer.current);
        onMouseButton(true, undefined);
        bgClickTimer.current = window.setTimeout(() => {
          onMouseButton(false, undefined);
          bgClickTimer.current = null;
        }, 65);
      }
    };

    // ---------------- Customizable 8-way Stick (Play Mode) ----------------
    const updatePlayStick = (clientX: number, clientY: number) => {
      const el = stickPadRef.current;
      const stickCfg = stickRef.current;
      if (!el || !stickCfg) return;
      let rect = stickRectRef.current;
      if (!rect) {
        const b = el.getBoundingClientRect();
        const knobW =
          stickKnobRef.current?.offsetWidth ?? STICK_SIZE_CLASSES[stickCfg.size].knobPx;
        rect = {
          left: b.left,
          top: b.top,
          width: b.width,
          maxTravel: computeStickMaxKnobTravelPx(b.width, knobW),
        };
        stickRectRef.current = rect;
      }
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.width * 0.5;
      const dx = clientX - cx;
      const dy = clientY - cy;
      const dist = Math.hypot(dx, dy);

      const maxTravel = rect.maxTravel;
      let kx = dx;
      let ky = dy;
      if (dist > maxTravel && dist > 0) {
        kx = (dx / dist) * maxTravel;
        ky = (dy / dist) * maxTravel;
      }

      if (stickKnobRef.current) {
        stickKnobRef.current.style.transform = `translate3d(${kx.toFixed(1)}px, ${ky.toFixed(1)}px, 0)`;
      }

      const deadzone = Math.max(6, maxTravel * 0.28);
      let up = false;
      let down = false;
      let left = false;
      let right = false;
      if (dist >= deadzone && dist > 0) {
        const nx = dx / dist;
        const ny = dy / dist;
        // cos(67.5deg) = 0.38268 -> classic 8-way sector split
        right = nx > 0.3827;
        left = nx < -0.3827;
        down = ny > 0.3827;
        up = ny < -0.3827;
      }

      const dirKey = `${up ? '1' : '0'}${down ? '1' : '0'}${left ? '1' : '0'}${right ? '1' : '0'}`;
      if (dirKey !== prevStickDirKey.current) {
        prevStickDirKey.current = dirKey;
        if (dirKey !== '0000') triggerHaptic(8);

        const nextTargets: SingleControlTarget[] = [];
        const seenKeys = new Set<string>();
        const appendDir = (active: boolean, dir: StickDirection) => {
          if (!active) return;
          const expanded = expandControlTarget(stickCfg[dir]);
          for (let i = 0; i < expanded.length; i++) {
            const single = expanded[i];
            const key = singleTargetKey(single);
            if (!seenKeys.has(key)) {
              seenKeys.add(key);
              nextTargets.push(single);
            }
          }
        };
        appendDir(up, 'up');
        appendDir(down, 'down');
        appendDir(left, 'left');
        appendDir(right, 'right');

        const actions = holdManagerRef.current.setSource('stick', nextTargets);
        dispatchTargetActions(actions, {
          onKeyEvent,
          onJoystickChange,
          onMouseButton,
        });
        setStickActiveDirs({ up, down, left, right });
      }
    };

    const handleStickPlayDown = (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      onUserInteract();
      if (stickPointerId.current !== null) return;
      stickPointerId.current = e.pointerId;
      const padEl = stickPadRef.current;
      const stickCfg = stickRef.current;
      if (padEl && stickCfg) {
        const b = padEl.getBoundingClientRect();
        const knobW =
          stickKnobRef.current?.offsetWidth ?? STICK_SIZE_CLASSES[stickCfg.size].knobPx;
        stickRectRef.current = {
          left: b.left,
          top: b.top,
          width: b.width,
          maxTravel: computeStickMaxKnobTravelPx(b.width, knobW),
        };
      }
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
      updatePlayStick(e.clientX, e.clientY);
    };

    const handleStickPlayMove = (e: React.PointerEvent<HTMLDivElement>) => {
      if (stickPointerId.current !== e.pointerId) return;
      e.preventDefault();
      e.stopPropagation();
      updatePlayStick(e.clientX, e.clientY);
    };

    const handleStickPlayUp = (e: React.PointerEvent<HTMLDivElement>) => {
      if (stickPointerId.current !== e.pointerId) return;
      e.stopPropagation();
      stickPointerId.current = null;
      stickRectRef.current = null;
      prevStickDirKey.current = '0000';
      if (stickKnobRef.current) {
        stickKnobRef.current.style.transform = 'translate3d(0px, 0px, 0)';
      }
      const cleared = { up: false, down: false, left: false, right: false };
      const actions = holdManagerRef.current.setSource('stick', []);
      dispatchTargetActions(actions, { onKeyEvent, onJoystickChange, onMouseButton });
      setStickActiveDirs(cleared);
    };

    // ---------------- Edit-Mode Zero-Render Dragging ----------------
    const startEditDrag = (
      kind: 'button' | 'stick',
      id: string,
      origXPct: number,
      origYPct: number,
      e: React.PointerEvent<HTMLElement>
    ) => {
      e.preventDefault();
      e.stopPropagation();
      if (dragRef.current !== null) return;
      const surface = touchSurfaceRef.current;
      const surfaceW = surface?.clientWidth ?? 0;
      const surfaceH = surface?.clientHeight ?? 0;
      const elW = e.currentTarget.offsetWidth;
      const elH = e.currentTarget.offsetHeight;
      const bounds = computeControlPositionBoundsPct(surfaceW, surfaceH, elW, elH, 2);
      const clampedOrigX = clampPct(origXPct, bounds.minX, bounds.maxX);
      const clampedOrigY = clampPct(origYPct, bounds.minY, bounds.maxY);

      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
      onSelect(kind === 'button' ? { kind: 'button', id } : { kind: 'stick' });
      dragRef.current = {
        kind,
        id,
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        origXPct: clampedOrigX,
        origYPct: clampedOrigY,
        latestXPct: clampedOrigX,
        latestYPct: clampedOrigY,
        moved: false,
        el: e.currentTarget,
        surfaceWidth: surfaceW,
        surfaceHeight: surfaceH,
        bounds,
      };
    };

    const moveEditDrag = (e: React.PointerEvent<HTMLElement>) => {
      const d = dragRef.current;
      if (!d || d.pointerId !== e.pointerId) return;
      e.preventDefault();
      e.stopPropagation();

      const dx = e.clientX - d.startX;
      const dy = e.clientY - d.startY;
      if (!d.moved && Math.hypot(dx, dy) > 5) {
        d.moved = true;
        onEditDraggingChange?.(true);
      }

      if (d.surfaceWidth <= 0 || d.surfaceHeight <= 0) return;

      const nextX = clampPct(d.origXPct + (dx / d.surfaceWidth) * 100, d.bounds.minX, d.bounds.maxX);
      const nextY = clampPct(d.origYPct + (dy / d.surfaceHeight) * 100, d.bounds.minY, d.bounds.maxY);
      d.latestXPct = nextX;
      d.latestYPct = nextY;

      d.el.style.left = `${nextX}%`;
      d.el.style.top = `${nextY}%`;
    };

    const endEditDrag = (e: React.PointerEvent<HTMLElement>) => {
      const d = dragRef.current;
      if (!d || d.pointerId !== e.pointerId) return;
      e.stopPropagation();
      dragRef.current = null;
      if (d.moved) {
        onEditDraggingChange?.(false);
      }

      if (d.moved) {
        if (d.kind === 'button') {
          onMoveButton(d.id, d.latestXPct, d.latestYPct);
        } else {
          onMoveStick(d.latestXPct, d.latestYPct);
        }
      } else if (d.kind === 'button') {
        onOpenButtonPicker(d.id);
      }
    };

    const stick = profile.stick;
    const stickDims = stick ? STICK_SIZE_CLASSES[stick.size] : null;
    const isStickSelected = editMode && selection?.kind === 'stick';
    const stickMeasured = measuredDims.stick;
    const stickFallbackSize = stickDims ? stickDims.padPx + (editMode ? 8 : 0) : 144;
    const stickRenderPos =
      stick && surfaceSize.w > 0 && surfaceSize.h > 0
        ? clampControlCenterPct(
            stick.xPct,
            stick.yPct,
            surfaceSize.w,
            surfaceSize.h,
            stickMeasured?.w ?? stickFallbackSize,
            stickMeasured?.h ?? stickFallbackSize,
            2
          )
        : stick
          ? { xPct: stick.xPct, yPct: stick.yPct }
          : null;

    return (
      <div
        ref={touchSurfaceRef}
        data-testid="custom-mouse-surface"
        onPointerDown={handleBgPointerDown}
        onPointerMove={handleBgPointerMove}
        onPointerUp={handleBgPointerUp}
        onPointerCancel={handleBgPointerUp}
        onContextMenu={(e) => e.preventDefault()}
        className={`relative w-full h-full overflow-hidden touch-none cursor-crosshair pointer-events-auto control-surface ${
          fullscreenOverlay ? 'zx-controls-translucent' : 'bg-[#13151a]/90'
        }`}
        aria-label="Кастомное управление"
      >
        {/* Subtle direct-DOM touch glow for mouse cursor feedback (non-fullscreen deck only) */}
        {!fullscreenOverlay && (
          <div
            ref={bgMouseGlowRef}
            data-testid="custom-mouse-glow"
            aria-hidden="true"
            className="pointer-events-none absolute top-0 left-0 w-[68px] h-[68px] rounded-full bg-white/15 blur-md opacity-0 transition-opacity duration-100 will-change-transform"
          />
        )}

        {/* Movable, Customizable 8-Way Stick */}
        {stick && stickDims && stickRenderPos && (
          <div
            data-testid="custom-stick"
            data-custom-el-id="stick"
            style={{
              left: `${stickRenderPos.xPct}%`,
              top: `${stickRenderPos.yPct}%`,
              transform: 'translate(-50%, -50%)',
            }}
            onPointerDown={(e) =>
              editMode
                ? startEditDrag('stick', 'stick', stickRenderPos.xPct, stickRenderPos.yPct, e)
                : undefined
            }
            onPointerMove={(e) => (editMode ? moveEditDrag(e) : undefined)}
            onPointerUp={(e) => (editMode ? endEditDrag(e) : undefined)}
            onPointerCancel={(e) => (editMode ? endEditDrag(e) : undefined)}
            className={`absolute z-20 select-none ${
              editMode
                ? `cursor-grab active:cursor-grabbing rounded-full p-1 bg-black/25 ${
                    isStickSelected ? 'ring-2 ring-amber-400' : 'ring-1 ring-dashed ring-white/45'
                  }`
                : ''
            }`}
          >
            <div
              ref={stickPadRef}
              role="application"
              aria-label="Настраиваемый 8-позиционный стик"
              onPointerDown={!editMode ? handleStickPlayDown : undefined}
              onPointerMove={!editMode ? handleStickPlayMove : undefined}
              onPointerUp={!editMode ? handleStickPlayUp : undefined}
              onPointerCancel={!editMode ? handleStickPlayUp : undefined}
              onContextMenu={(e) => e.preventDefault()}
              className={`relative rounded-full overflow-hidden flex items-center justify-center bg-[#14161b] border border-white/15 shadow-2xl ${stickDims.pad}`}
            >
              <img
                src={getControlAssetSrc(joystickBaseImg)}
                alt=""
                aria-hidden="true"
                draggable={false}
                loading="eager"
                decoding="sync"
                className="pointer-events-none select-none absolute inset-0 w-full h-full object-cover scale-[1.24]"
              />

              {editMode && (
                <>
                  <span className="absolute z-20 top-1.5 left-1/2 -translate-x-1/2 text-[10px] leading-none font-bold pointer-events-none text-zinc-200 zx-text-shadow">
                    {getTargetDisplayLabel(stick.up)}
                  </span>
                  <span className="absolute z-20 bottom-1.5 left-1/2 -translate-x-1/2 text-[10px] leading-none font-bold pointer-events-none text-zinc-200 zx-text-shadow">
                    {getTargetDisplayLabel(stick.down)}
                  </span>
                  <span className="absolute z-20 left-1.5 top-1/2 -translate-y-1/2 text-[10px] leading-none font-bold pointer-events-none text-zinc-200 zx-text-shadow">
                    {getTargetDisplayLabel(stick.left)}
                  </span>
                  <span className="absolute z-20 right-1.5 top-1/2 -translate-y-1/2 text-[10px] leading-none font-bold pointer-events-none text-zinc-200 zx-text-shadow">
                    {getTargetDisplayLabel(stick.right)}
                  </span>
                </>
              )}

              <div
                ref={stickKnobRef}
                className={`pointer-events-none relative z-10 shrink-0 rounded-full overflow-hidden shadow-[0_8px_18px_rgba(0,0,0,0.85)] flex items-center justify-center will-change-transform ${stickDims.knob}`}
              >
                <img
                  src={getControlAssetSrc(joystickKnobImg)}
                  alt=""
                  aria-hidden="true"
                  draggable={false}
                  loading="eager"
                  decoding="sync"
                  className="pointer-events-none select-none w-full h-full object-cover scale-[1.47]"
                />
              </div>
            </div>
          </div>
        )}

        {/* Movable Custom Buttons (textured to match QWERTY / Mouse / Gamepad) */}
        {profile.buttons.map((btn) => {
          const isSelected = editMode && selection?.kind === 'button' && selection.id === btn.id;
          const isPressed = Boolean(pressedButtons[btn.id]) && !editMode;
          const label = getTargetDisplayLabel(btn.target, btn.label);
          const isFireBtn = btn.target.kind === 'joy' && btn.target.dir === 'fire';
          const isMouseBtn = btn.target.kind === 'mouse';
          const isRightMouse = btn.target.kind === 'mouse' && btn.target.button === 'right';
          const isSymbolKey = btn.target.kind === 'key' && btn.target.id === 'SYMBOL';
          const isCapsKey = btn.target.kind === 'key' && btn.target.id === 'CAPS';

          const sizeCls = isFireBtn
            ? FIRE_SIZE_CLASSES[btn.size]
            : isMouseBtn
              ? MOUSE_SIZE_CLASSES[btn.size]
              : KEYCAP_SIZE_CLASSES[btn.size];

          const shapeAndStateCls = isFireBtn
            ? `bg-[#14161b] font-bold text-white ${
                isPressed
                  ? 'translate-y-[2px] scale-[0.95] border-red-200/90 ring-2 ring-red-400/75 shadow-[0_0_18px_rgba(239,68,68,0.65)]'
                  : 'border-white/15 shadow-2xl'
              }`
            : isMouseBtn
              ? `${
                  isRightMouse
                    ? 'rounded-r-[9px] rounded-l-[3px]'
                    : 'rounded-l-[9px] rounded-r-[3px]'
                } bg-[#1a1c22] font-semibold tracking-wider ${
                  isPressed
                    ? 'translate-y-[2.5px] scale-[0.97] border-black/85 text-zinc-300 shadow-[inset_0_6px_14px_rgba(0,0,0,0.94),inset_0_0_0_1px_rgba(0,0,0,0.7)]'
                    : 'border-white/15 text-zinc-100 shadow-[0_3px_5px_rgba(0,0,0,0.85),0_1px_0_rgba(255,255,255,0.08)]'
                }`
              : `bg-[#1a1c22] font-bold ${
                  isPressed
                    ? 'border-zinc-200 text-white translate-y-[1px]'
                    : isSymbolKey
                      ? 'border-red-900/70 text-red-200'
                      : isCapsKey
                        ? 'border-zinc-500/60 text-zinc-100'
                        : 'border-white/15 text-zinc-100'
                }`;

          const fallbackDims = isFireBtn
            ? FALLBACK_FIRE_DIMS[btn.size]
            : isMouseBtn
              ? FALLBACK_MOUSE_DIMS[btn.size]
              : FALLBACK_KEYCAP_DIMS[btn.size];
          const elKey = `btn:${btn.id}`;
          const btnMeasured = measuredDims[elKey];
          const btnRenderPos =
            surfaceSize.w > 0 && surfaceSize.h > 0
              ? clampControlCenterPct(
                  btn.xPct,
                  btn.yPct,
                  surfaceSize.w,
                  surfaceSize.h,
                  btnMeasured?.w ?? fallbackDims.w,
                  btnMeasured?.h ?? fallbackDims.h,
                  2
                )
              : { xPct: btn.xPct, yPct: btn.yPct };

          const editRingCls = isSelected
            ? 'ring-2 ring-amber-400 ring-offset-1 ring-offset-black cursor-grab active:cursor-grabbing'
            : editMode
              ? 'ring-1 ring-white/45 cursor-grab active:cursor-grabbing'
              : '';

          return (
            <button
              key={btn.id}
              type="button"
              data-testid={`custom-btn-${btn.id}`}
              data-custom-el-id={elKey}
              data-custom-btn="true"
              data-pressed={isPressed ? 'true' : 'false'}
              aria-label={getTargetAriaLabel(btn.target, btn.label)}
              style={{
                left: `${btnRenderPos.xPct}%`,
                top: `${btnRenderPos.yPct}%`,
                transform: 'translate(-50%, -50%)',
              }}
              onPointerDown={(e) => {
                if (editMode) {
                  startEditDrag('button', btn.id, btnRenderPos.xPct, btnRenderPos.yPct, e);
                  return;
                }
                e.preventDefault();
                e.stopPropagation();
                onUserInteract();
                if (btnPointerIdsRef.current[btn.id] !== undefined) return;
                btnPointerIdsRef.current[btn.id] = e.pointerId;
                triggerHaptic(10);
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  // Ignore
                }
                const actions = holdManagerRef.current.setSource(
                  `btn:${btn.id}`,
                  expandControlTarget(btn.target)
                );
                setPressedButtons((p) => ({ ...p, [btn.id]: true }));
                dispatchTargetActions(actions, {
                  onKeyEvent,
                  onJoystickChange,
                  onMouseButton,
                });
              }}
              onPointerMove={(e) => {
                if (editMode) moveEditDrag(e);
              }}
              onPointerUp={(e) => {
                if (editMode) {
                  endEditDrag(e);
                  return;
                }
                e.stopPropagation();
                if (btnPointerIdsRef.current[btn.id] !== e.pointerId) return;
                delete btnPointerIdsRef.current[btn.id];
                const actions = holdManagerRef.current.setSource(`btn:${btn.id}`, []);
                if (actions.length > 0) {
                  dispatchTargetActions(actions, {
                    onKeyEvent,
                    onJoystickChange,
                    onMouseButton,
                  });
                }
                setPressedButtons((p) => ({ ...p, [btn.id]: false }));
              }}
              onPointerCancel={(e) => {
                if (editMode) {
                  endEditDrag(e);
                  return;
                }
                if (btnPointerIdsRef.current[btn.id] !== e.pointerId) return;
                delete btnPointerIdsRef.current[btn.id];
                const actions = holdManagerRef.current.setSource(`btn:${btn.id}`, []);
                if (actions.length > 0) {
                  dispatchTargetActions(actions, {
                    onKeyEvent,
                    onJoystickChange,
                    onMouseButton,
                  });
                }
                setPressedButtons((p) => ({ ...p, [btn.id]: false }));
              }}
              onContextMenu={(e) => e.preventDefault()}
              className={`zx-control-key absolute z-20 overflow-hidden border flex items-center justify-center whitespace-nowrap select-none transition-transform duration-75 cursor-pointer ${sizeCls} ${shapeAndStateCls} ${editRingCls}`}
            >
              {isFireBtn ? (
                <>
                  <img
                    src={getControlAssetSrc(gamepadFireBtnImg)}
                    alt=""
                    aria-hidden="true"
                    draggable={false}
                    loading="eager"
                    decoding="sync"
                    className="pointer-events-none select-none absolute inset-0 w-full h-full object-cover scale-[1.64]"
                  />
                  {isPressed && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 bg-white/20"
                    />
                  )}
                </>
              ) : isMouseBtn ? (
                <>
                  <img
                    src={getControlAssetSrc(mouseBtnRetroImg)}
                    alt=""
                    aria-hidden="true"
                    draggable={false}
                    loading="eager"
                    decoding="sync"
                    referrerPolicy="no-referrer"
                    className={`pointer-events-none select-none absolute inset-0 w-full h-full object-fill ${
                      isRightMouse ? '-scale-x-[1.35]' : 'scale-x-[1.35]'
                    } scale-y-[1.60] transition-[filter] duration-75 ${
                      isPressed ? 'brightness-[0.72] contrast-[1.08]' : 'opacity-95'
                    }`}
                  />
                  {isPressed && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/50 via-black/20 to-black/5 shadow-[inset_0_4px_10px_rgba(0,0,0,0.85)]"
                    />
                  )}
                </>
              ) : (
                <>
                  <img
                    src={getControlAssetSrc(keycapRubberImg)}
                    alt=""
                    aria-hidden="true"
                    draggable={false}
                    loading="eager"
                    decoding="sync"
                    referrerPolicy="no-referrer"
                    className="pointer-events-none select-none absolute inset-0 w-full h-full object-fill scale-x-[1.28] scale-y-[1.31] opacity-95"
                  />
                  {isSymbolKey && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 bg-red-950/40"
                    />
                  )}
                  {isPressed && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 bg-white/15"
                    />
                  )}
                </>
              )}
              <span className="relative z-10 zx-text-shadow">{label}</span>
            </button>
          );
        })}
      </div>
    );
  }
);

CustomControlsOverlay.displayName = 'CustomControlsOverlay';
