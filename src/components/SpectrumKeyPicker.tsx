import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, X } from 'lucide-react';
import {
  ControlButtonSize,
  ControlTarget,
  normalizeComboTargets,
  SingleControlTarget,
  singleTargetsEqual,
  targetsEqual,
} from '../emulator/customProfiles';
import {
  SPECTRUM_KEYS,
  SpectrumKeySpec,
  KeyboardLayout,
  getSpectrumKeyDisplayLabel,
} from '../emulator/keyboard';
import { triggerHaptic } from '../emulator/haptics';
import { PickerGestureSession, PickerGestureSnapshot } from '../emulator/pickerGesture';
import { useSuppressBrowserTouchHold } from '../hooks/useSuppressBrowserTouchHold';

interface SpectrumKeyPickerProps {
  title: string;
  currentTarget: ControlTarget;
  showSizeSelector?: boolean;
  currentSize?: ControlButtonSize;
  onChangeSize?: (size: ControlButtonSize) => void;
  hideFireButtons?: boolean;
  keyboardLayout?: KeyboardLayout;
  onSelectTarget: (target: ControlTarget) => void;
  onClose: () => void;
}

const ARROW_TARGETS: ReadonlyArray<{
  id: string;
  label: string;
  ariaLabel: string;
  Icon: React.FC<{ className?: string }>;
  target: ControlTarget;
}> = [
  {
    id: 'ARROW_LEFT',
    label: 'CAPS+5',
    ariaLabel: 'Стрелка влево (CAPS + 5)',
    Icon: ArrowLeft,
    target: { kind: 'combo', targets: [{ kind: 'key', id: 'CAPS' }, { kind: 'key', id: '5' }] },
  },
  {
    id: 'ARROW_DOWN',
    label: 'CAPS+6',
    ariaLabel: 'Стрелка вниз (CAPS + 6)',
    Icon: ArrowDown,
    target: { kind: 'combo', targets: [{ kind: 'key', id: 'CAPS' }, { kind: 'key', id: '6' }] },
  },
  {
    id: 'ARROW_UP',
    label: 'CAPS+7',
    ariaLabel: 'Стрелка вверх (CAPS + 7)',
    Icon: ArrowUp,
    target: { kind: 'combo', targets: [{ kind: 'key', id: 'CAPS' }, { kind: 'key', id: '7' }] },
  },
  {
    id: 'ARROW_RIGHT',
    label: 'CAPS+8',
    ariaLabel: 'Стрелка вправо (CAPS + 8)',
    Icon: ArrowRight,
    target: { kind: 'combo', targets: [{ kind: 'key', id: 'CAPS' }, { kind: 'key', id: '8' }] },
  },
];

function mapKeyboardCodeToSpectrumKeyId(code: string): string | null {
  if (code.startsWith('Key') && code.length === 4) {
    return code.slice(3);
  }
  if (code.startsWith('Digit') && code.length === 6) {
    return code.slice(5);
  }
  if (code.startsWith('Numpad') && code.length === 7 && code[6] >= '0' && code[6] <= '9') {
    return code[6];
  }
  switch (code) {
    case 'Enter':
    case 'NumpadEnter':
      return 'ENTER';
    case 'Space':
      return 'SPACE';
    case 'ShiftLeft':
    case 'ShiftRight':
      return 'CAPS';
    case 'ControlLeft':
    case 'ControlRight':
    case 'AltLeft':
    case 'AltRight':
      return 'SYMBOL';
    default:
      return null;
  }
}

export const SpectrumKeyPicker: React.FC<SpectrumKeyPickerProps> = ({
  title,
  currentTarget,
  showSizeSelector = false,
  currentSize = 'md',
  onChangeSize,
  hideFireButtons = false,
  keyboardLayout = 'en',
  onSelectTarget,
  onClose,
}) => {
  const pickerRef = useRef<HTMLDivElement | null>(null);
  useSuppressBrowserTouchHold(pickerRef);

  const sessionRef = useRef<PickerGestureSession>(new PickerGestureSession());
  const onSelectRef = useRef(onSelectTarget);
  onSelectRef.current = onSelectTarget;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const [gestureSnapshot, setGestureSnapshot] = useState<PickerGestureSnapshot>(() =>
    sessionRef.current.getSnapshot()
  );

  const syncUiFromSession = useCallback(() => {
    setGestureSnapshot(sessionRef.current.getSnapshot());
  }, []);

  const commitAndCloseIfReady = useCallback((committed: ControlTarget | null) => {
    if (!committed) return;
    onSelectRef.current(committed);
    onCloseRef.current();
  }, []);

  useEffect(() => {
    const session = sessionRef.current;

    const handleWindowKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        session.reset();
        onCloseRef.current();
        return;
      }
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        (e.target instanceof HTMLElement && e.target.isContentEditable)
      ) {
        return;
      }
      if (e.repeat) return;
      const specId = mapKeyboardCodeToSpectrumKeyId(e.code);
      if (!specId) return;
      e.preventDefault();
      e.stopPropagation();
      session.physicalKeyDown(e.code, { kind: 'key', id: specId });
      syncUiFromSession();
    };

    const handleWindowKeyUp = (e: KeyboardEvent) => {
      if (!session.hasPhysicalKey(e.code)) return;
      e.preventDefault();
      e.stopPropagation();
      const committed = session.physicalKeyUp(e.code);
      syncUiFromSession();
      commitAndCloseIfReady(committed);
    };

    const handleBlur = () => {
      session.reset();
      syncUiFromSession();
    };

    window.addEventListener('keydown', handleWindowKeyDown, true);
    window.addEventListener('keyup', handleWindowKeyUp, true);
    window.addEventListener('blur', handleBlur);
    return () => {
      session.reset();
      window.removeEventListener('keydown', handleWindowKeyDown, true);
      window.removeEventListener('keyup', handleWindowKeyUp, true);
      window.removeEventListener('blur', handleBlur);
    };
  }, [commitAndCloseIfReady, syncUiFromSession]);

  const stagedComboTarget: ControlTarget | null =
    gestureSnapshot.capturedTargets.length >= 2
      ? {
          kind: 'combo',
          targets: normalizeComboTargets(
            gestureSnapshot.capturedTargets[0],
            gestureSnapshot.capturedTargets[1]
          ),
        }
      : gestureSnapshot.capturedTargets[0] ?? null;

  const isTargetHighlighted = (target: SingleControlTarget): boolean => {
    const active = stagedComboTarget ?? currentTarget;
    if (active.kind === 'combo') {
      return active.targets.some((t) => targetsEqual(t, target));
    }
    return targetsEqual(active, target);
  };

  const isTargetPressed = (target: SingleControlTarget): boolean =>
    gestureSnapshot.heldTargets.some((t) => singleTargetsEqual(t, target));

  const handleTargetPointerDown = (
    target: SingleControlTarget,
    e: React.PointerEvent<HTMLButtonElement>
  ) => {
    e.preventDefault();
    e.stopPropagation();
    triggerHaptic(8);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore in synthetic environments
    }
    sessionRef.current.pointerDown(e.pointerId, target);
    syncUiFromSession();
  };

  const handleTargetPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const committed = sessionRef.current.pointerUp(e.pointerId);
    syncUiFromSession();
    commitAndCloseIfReady(committed);
  };

  const handleTargetPointerCancel = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    sessionRef.current.pointerCancel(e.pointerId);
    syncUiFromSession();
  };

  const handleTargetKeyboardClick = (
    target: SingleControlTarget,
    e: React.MouseEvent<HTMLButtonElement>
  ) => {
    if (e.detail !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    commitAndCloseIfReady(target);
  };

  const renderKeyCap = (spec: SpectrumKeySpec) => {
    const target: SingleControlTarget = { kind: 'key', id: spec.id };
    const isActive = isTargetHighlighted(target);
    const isPressed = isTargetPressed(target);
    const displayLabel = getSpectrumKeyDisplayLabel(spec, keyboardLayout);

    const variantCls =
      spec.id === 'SYMBOL'
        ? 'bg-red-950/75 border-red-700/70 text-red-100 hover:bg-red-900/80'
        : spec.id === 'CAPS'
          ? 'bg-zinc-700/90 border-zinc-400/50 text-white hover:bg-zinc-600'
          : 'bg-zinc-800 border-white/15 text-zinc-100 hover:bg-zinc-700';

    return (
      <button
        key={spec.id}
        type="button"
        aria-label={displayLabel !== spec.label ? `${displayLabel} (${spec.label})` : spec.label}
        data-pressed={isPressed ? 'true' : 'false'}
        onPointerDown={(e) => handleTargetPointerDown(target, e)}
        onPointerUp={handleTargetPointerUp}
        onPointerCancel={handleTargetPointerCancel}
        onClick={(e) => handleTargetKeyboardClick(target, e)}
        onContextMenu={(e) => e.preventDefault()}
        className={`relative flex-1 ${spec.widthClass ?? ''} h-full min-w-0 rounded-md border flex flex-col items-center justify-center leading-none transition-transform select-none cursor-pointer ${variantCls} ${
          isPressed ? 'scale-95 border-white' : ''
        } ${isActive ? 'z-10 outline-2 outline-amber-400 outline-offset-0' : ''}`}
      >
        <span
          className={`font-bold tracking-tight truncate px-0.5 pointer-events-none ${
            displayLabel.length >= 5
              ? 'text-[7.5px] sm:text-[9px]'
              : displayLabel.length >= 4
                ? 'text-[8.5px] sm:text-[9.5px]'
                : displayLabel.length >= 2
                  ? 'text-[10px]'
                  : 'text-[12px]'
          }`}
        >
          {displayLabel}
        </span>
        {spec.symbol && (
          <span className="text-[7px] font-semibold text-red-400 leading-none pointer-events-none truncate max-w-full">
            {spec.symbol}
          </span>
        )}
      </button>
    );
  };

  const renderExtraTargetBtn = (
    target: SingleControlTarget,
    label: string,
    variant: 'accent' | 'ivory' | 'grey' = 'grey'
  ) => {
    const isActive = isTargetHighlighted(target);
    const isPressed = isTargetPressed(target);
    const cls =
      variant === 'accent'
        ? 'bg-red-600 hover:bg-red-500 border-red-400/60 text-white'
        : variant === 'ivory'
          ? 'bg-zinc-200 hover:bg-white border-white/70 text-zinc-950'
          : 'bg-zinc-800 hover:bg-zinc-700 border-white/15 text-zinc-100';

    return (
      <button
        key={label}
        type="button"
        data-pressed={isPressed ? 'true' : 'false'}
        onPointerDown={(e) => handleTargetPointerDown(target, e)}
        onPointerUp={handleTargetPointerUp}
        onPointerCancel={handleTargetPointerCancel}
        onClick={(e) => handleTargetKeyboardClick(target, e)}
        onContextMenu={(e) => e.preventDefault()}
        className={`h-7 px-2.5 rounded-md border text-[10px] font-semibold whitespace-nowrap select-none cursor-pointer ${cls} ${
          isPressed ? 'scale-95 border-white' : ''
        } ${isActive ? 'z-10 outline-2 outline-amber-400 outline-offset-0' : ''}`}
      >
        {label}
      </button>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-[1.5px] p-1 sm:p-3"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={pickerRef}
        className="w-full max-w-[680px] bg-[#181a20] border border-white/15 rounded-xl shadow-2xl overflow-hidden flex flex-col touch-none select-none"
        onContextMenu={(e) => e.preventDefault()}
      >
        {/* Compact Header */}
        <div className="px-3 py-2 bg-[#14161b] border-b border-white/10 flex items-center justify-between gap-2 flex-wrap">
          <div className="min-w-0">
            <span className="text-xs sm:text-sm font-bold text-zinc-100 truncate block">
              {title}
            </span>
            <span className="text-[10px] text-zinc-400 block">
              Нажмите клавишу или удерживайте CAPS/SYMBOL и выберите вторую для сочетания
            </span>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap" data-native-tap="true">
            {showSizeSelector && onChangeSize && (
              <div className="flex items-center gap-0.5 bg-zinc-900 p-0.5 rounded-md border border-white/10">
                {(['sm', 'md', 'lg'] as ControlButtonSize[]).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => onChangeSize(s)}
                    className={`h-6 px-2 rounded text-[10px] font-semibold uppercase cursor-pointer ${
                      currentSize === s ? 'bg-red-600 text-white' : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Закрыть клавиатуру"
              className="w-7 h-7 rounded-md bg-zinc-800 hover:bg-zinc-700 flex items-center justify-center text-zinc-200 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Extra Mouse & Joystick Actions Strip */}
        <div className="px-2 py-1.5 bg-[#12141a] border-b border-white/10 flex flex-wrap items-center gap-1.5">
          <div className="flex items-center gap-1">
            <span className="text-[10px] font-semibold text-zinc-400 mr-0.5">Мышь:</span>
            {renderExtraTargetBtn({ kind: 'mouse', button: 'left' }, 'ЛКМ', 'ivory')}
            {renderExtraTargetBtn({ kind: 'mouse', button: 'right' }, 'ПКМ', 'ivory')}
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <span className="text-[10px] font-semibold text-zinc-400 mr-0.5">Джойстик:</span>
            {!hideFireButtons &&
              renderExtraTargetBtn({ kind: 'joy', dir: 'fire' }, 'FIRE', 'accent')}
            {renderExtraTargetBtn({ kind: 'joy', dir: 'up' }, 'JOY ↑')}
            {renderExtraTargetBtn({ kind: 'joy', dir: 'down' }, 'JOY ↓')}
            {renderExtraTargetBtn({ kind: 'joy', dir: 'left' }, 'JOY ←')}
            {renderExtraTargetBtn({ kind: 'joy', dir: 'right' }, 'JOY →')}
          </div>
        </div>

        {/* Authentic 40-Key ZX Spectrum Keyboard + Cursor Arrow Combos */}
        <div className="p-2 flex flex-col gap-1.5 touch-none">
          {SPECTRUM_KEYS.map((row, rIdx) => (
            <div key={rIdx} className="h-[34px] sm:h-[38px] flex gap-1">
              {row.map((spec) => renderKeyCap(spec))}
            </div>
          ))}

          {/* Quick 2-key Cursor Arrow Combos */}
          <div className="h-[30px] flex gap-1 pt-0.5" data-native-tap="true">
            {ARROW_TARGETS.map((arrow) => {
              const Icon = arrow.Icon;
              const active = targetsEqual(currentTarget, arrow.target);
              return (
                <button
                  key={arrow.id}
                  type="button"
                  aria-label={arrow.ariaLabel}
                  onClick={() => commitAndCloseIfReady(arrow.target)}
                  onContextMenu={(e) => e.preventDefault()}
                  className={`flex-1 h-full rounded-md border bg-zinc-800 hover:bg-zinc-700 border-white/15 text-zinc-100 flex items-center justify-center gap-1 text-[10px] font-semibold cursor-pointer ${
                    active ? 'outline-2 outline-amber-400 outline-offset-0' : ''
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline text-zinc-400">{arrow.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
