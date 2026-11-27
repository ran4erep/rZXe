import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  ChevronLeft,
  Gamepad2,
  RotateCcw,
  SkipForward,
  X,
} from 'lucide-react';
import {
  captureGamepadBaseline,
  describeLiveGamepadActivity,
  detectGamepadCalibrationInput,
  formatGamepadInputSource,
  GAMEPAD_CALIBRATION_STEPS,
  GamepadBaseline,
  GamepadCalibrationBindings,
  GamepadCalibrationGroup,
  GamepadCalibrationProfile,
  GamepadCalibrationStepMeta,
  isGamepadAtRest,
} from '../emulator/gamepadCalibration';
import { GamepadLike } from '../emulator/keyboard';

interface GamepadCalibrationModalProps {
  open: boolean;
  overlayOnly?: boolean;
  existingCalibration: GamepadCalibrationProfile | null;
  onSave: (profile: GamepadCalibrationProfile) => void;
  onResetToDefault: () => void;
  onClose: () => void;
}

function findActiveGamepad(): { pad: GamepadLike & { id?: string }; id: string } | null {
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
    return null;
  }
  const pads = navigator.getGamepads();
  for (let i = 0; i < pads.length; i++) {
    const p = pads[i];
    if (p && p.connected !== false) {
      return { pad: p, id: p.id || `Геймпад #${i + 1}` };
    }
  }
  return null;
}

export const GamepadCalibrationModal: React.FC<GamepadCalibrationModalProps> = ({
  open,
  overlayOnly = false,
  existingCalibration,
  onSave,
  onResetToDefault,
  onClose,
}) => {
  const [padId, setPadId] = useState<string | null>(null);
  const [stepIndex, setStepIndex] = useState(0);
  const [bindings, setBindings] = useState<GamepadCalibrationBindings>({});
  const [waitingRelease, setWaitingRelease] = useState(false);
  const [lastCapturedText, setLastCapturedText] = useState<string | null>(null);
  const [liveActivityText, setLiveActivityText] = useState<string | null>(null);
  const [singleRebindMode, setSingleRebindMode] = useState(false);

  const baselineRef = useRef<GamepadBaseline | null>(null);
  const waitingReleaseRef = useRef(false);
  const stepIndexRef = useRef(0);
  const singleRebindRef = useRef(false);
  const advanceTimerRef = useRef<number | null>(null);
  const liveActivityRef = useRef<string | null>(null);

  stepIndexRef.current = stepIndex;
  singleRebindRef.current = singleRebindMode;

  const setLiveTextIfChanged = (next: string | null) => {
    if (liveActivityRef.current === next) return;
    liveActivityRef.current = next;
    setLiveActivityText(next);
  };

  const resetWizardState = useCallback(() => {
    if (advanceTimerRef.current !== null) {
      window.clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
    const found = findActiveGamepad();
    setPadId(found?.id ?? null);
    setStepIndex(0);
    setBindings(existingCalibration ? { ...existingCalibration.bindings } : {});
    setLastCapturedText(null);
    setLiveTextIfChanged(null);
    setSingleRebindMode(false);
    if (found) {
      baselineRef.current = captureGamepadBaseline(found.pad);
      const atRest = isGamepadAtRest(found.pad, baselineRef.current);
      waitingReleaseRef.current = !atRest;
      setWaitingRelease(!atRest);
    } else {
      baselineRef.current = null;
      waitingReleaseRef.current = false;
      setWaitingRelease(false);
    }
  }, [existingCalibration]);

  useEffect(() => {
    if (!open) {
      if (advanceTimerRef.current !== null) {
        window.clearTimeout(advanceTimerRef.current);
        advanceTimerRef.current = null;
      }
      return;
    }
    resetWizardState();
  }, [open, resetWizardState]);

  const isSummaryStep = stepIndex >= GAMEPAD_CALIBRATION_STEPS.length;

  useEffect(() => {
    if (!open) return;

    let disposed = false;
    let rafId = 0;

    const handlePadChange = () => {
      const found = findActiveGamepad();
      setPadId(found?.id ?? null);
      if (found && !baselineRef.current) {
        baselineRef.current = captureGamepadBaseline(found.pad);
      } else if (!found) {
        baselineRef.current = null;
        setLiveTextIfChanged(null);
      }
    };

    window.addEventListener('gamepadconnected', handlePadChange);
    window.addEventListener('gamepaddisconnected', handlePadChange);

    if (isSummaryStep) {
      return () => {
        window.removeEventListener('gamepadconnected', handlePadChange);
        window.removeEventListener('gamepaddisconnected', handlePadChange);
      };
    }

    const pollLoop = () => {
      if (disposed) return;

      const found = findActiveGamepad();
      if (!found) {
        setPadId((prev) => (prev !== null ? null : prev));
        baselineRef.current = null;
        setLiveTextIfChanged(null);
        rafId = requestAnimationFrame(pollLoop);
        return;
      }

      setPadId((prev) => (prev !== found.id ? found.id : prev));

      if (!baselineRef.current) {
        baselineRef.current = captureGamepadBaseline(found.pad);
        const atRest = isGamepadAtRest(found.pad, baselineRef.current);
        waitingReleaseRef.current = !atRest;
        setWaitingRelease(!atRest);
        rafId = requestAnimationFrame(pollLoop);
        return;
      }

      setLiveTextIfChanged(describeLiveGamepadActivity(found.pad, baselineRef.current));

      if (waitingReleaseRef.current) {
        if (isGamepadAtRest(found.pad, baselineRef.current)) {
          waitingReleaseRef.current = false;
          setWaitingRelease(false);
          baselineRef.current = captureGamepadBaseline(found.pad);
        }
        rafId = requestAnimationFrame(pollLoop);
        return;
      }

      const detected = detectGamepadCalibrationInput(found.pad, baselineRef.current);
      if (!detected) {
        rafId = requestAnimationFrame(pollLoop);
        return;
      }

      const curStep = GAMEPAD_CALIBRATION_STEPS[stepIndexRef.current];
      if (!curStep) {
        rafId = requestAnimationFrame(pollLoop);
        return;
      }

      waitingReleaseRef.current = true;
      setWaitingRelease(true);
      setLastCapturedText(formatGamepadInputSource(detected));
      setBindings((prev) => ({ ...prev, [curStep.id]: detected }));

      if (advanceTimerRef.current !== null) {
        window.clearTimeout(advanceTimerRef.current);
      }
      const nextStep = singleRebindRef.current
        ? GAMEPAD_CALIBRATION_STEPS.length
        : stepIndexRef.current + 1;
      advanceTimerRef.current = window.setTimeout(() => {
        if (disposed) return;
        advanceTimerRef.current = null;
        setLastCapturedText(null);
        setSingleRebindMode(false);
        setStepIndex(nextStep);
      }, 240);
      rafId = requestAnimationFrame(pollLoop);
    };

    rafId = requestAnimationFrame(pollLoop);

    return () => {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (advanceTimerRef.current !== null) {
        window.clearTimeout(advanceTimerRef.current);
        advanceTimerRef.current = null;
      }
      window.removeEventListener('gamepadconnected', handlePadChange);
      window.removeEventListener('gamepaddisconnected', handlePadChange);
    };
  }, [open, isSummaryStep]);

  if (!open) return null;

  const totalSteps = GAMEPAD_CALIBRATION_STEPS.length;
  const isSummary = stepIndex >= totalSteps;
  const currentStep = !isSummary ? GAMEPAD_CALIBRATION_STEPS[stepIndex] : null;
  const assignedCount = GAMEPAD_CALIBRATION_STEPS.filter((s) => Boolean(bindings[s.id])).length;

  const handleBack = () => {
    if (advanceTimerRef.current !== null) {
      window.clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
    setLastCapturedText(null);
    setSingleRebindMode(false);
    setStepIndex((idx) => Math.max(0, idx - 1));
  };

  const handleSkip = () => {
    if (!currentStep) return;
    if (advanceTimerRef.current !== null) {
      window.clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
    setLastCapturedText(null);
    setBindings((prev) => ({ ...prev, [currentStep.id]: null }));
    if (singleRebindMode) {
      setSingleRebindMode(false);
      setStepIndex(totalSteps);
    } else {
      setStepIndex((idx) => Math.min(totalSteps, idx + 1));
    }
  };

  const handleSkipGroup = (group: GamepadCalibrationGroup) => {
    if (advanceTimerRef.current !== null) {
      window.clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
    setLastCapturedText(null);
    setBindings((prev) => {
      const next = { ...prev };
      for (const s of GAMEPAD_CALIBRATION_STEPS) {
        if (s.group === group && next[s.id] === undefined) {
          next[s.id] = null;
        }
      }
      return next;
    });
    const nextIdx = GAMEPAD_CALIBRATION_STEPS.findIndex(
      (s, idx) => idx > stepIndex && s.group !== group
    );
    setSingleRebindMode(false);
    setStepIndex(nextIdx === -1 ? totalSteps : nextIdx);
  };

  const handleRebindSingle = (idx: number) => {
    if (advanceTimerRef.current !== null) {
      window.clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
    setLastCapturedText(null);
    const found = findActiveGamepad();
    if (found) {
      baselineRef.current = captureGamepadBaseline(found.pad);
      waitingReleaseRef.current = !isGamepadAtRest(found.pad, baselineRef.current);
      setWaitingRelease(waitingReleaseRef.current);
    }
    setSingleRebindMode(true);
    setStepIndex(idx);
  };

  const handleSave = () => {
    const profile: GamepadCalibrationProfile = {
      version: 2,
      padId: padId || existingCalibration?.padId || 'Физический геймпад',
      updatedAt: Date.now(),
      bindings,
    };
    onSave(profile);
    onClose();
  };

  const renderStepIcon = (step: GamepadCalibrationStepMeta) => {
    switch (step.direction) {
      case 'up':
        return <ArrowUp className="w-7 h-7 text-amber-400" />;
      case 'down':
        return <ArrowDown className="w-7 h-7 text-amber-400" />;
      case 'left':
        return <ArrowLeft className="w-7 h-7 text-amber-400" />;
      case 'right':
        return <ArrowRight className="w-7 h-7 text-amber-400" />;
      default:
        return <Gamepad2 className="w-7 h-7 text-amber-400" />;
    }
  };

  const isFirstOfSkippableGroup =
    currentStep &&
    (currentStep.group === 'dpad' || currentStep.group === 'right_stick') &&
    GAMEPAD_CALIBRATION_STEPS[stepIndex - 1]?.group !== currentStep.group;

  return (
    <div
      className={
        overlayOnly
          ? 'fixed inset-0 z-[55] flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-xs p-0 sm:p-4'
          : 'fixed inset-0 z-[55] flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-xs p-0 sm:p-4'
      }
      role="dialog"
      aria-modal="true"
      aria-label="Калибровка геймпада"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-md max-h-[88dvh] bg-[#181a20] border-t sm:border border-white/12 rounded-t-2xl sm:rounded-2xl flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Gamepad2 className="w-5 h-5 text-amber-400 shrink-0" />
            <h2 className="text-base font-bold text-zinc-100 truncate">Калибровка геймпада</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть калибровку геймпада"
            className="w-9 h-9 rounded-lg bg-zinc-800/80 hover:bg-zinc-700 flex items-center justify-center text-zinc-300 shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Controller Status */}
          <div className="bg-zinc-900/80 border border-white/10 rounded-lg px-3 py-2 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-zinc-400">
                Геймпад
              </div>
              <div
                data-testid="calibration-pad-status"
                className="text-xs font-medium text-zinc-100 truncate"
              >
                {padId ?? 'Не обнаружен — подключите и нажмите любую кнопку'}
              </div>
              {padId && liveActivityText && (
                <div className="text-[10px] font-mono text-amber-400 truncate mt-0.5">
                  {liveActivityText}
                </div>
              )}
            </div>
            {existingCalibration && (
              <button
                type="button"
                data-testid="calibration-reset-default-btn"
                onClick={() => {
                  onResetToDefault();
                  onClose();
                }}
                title="Сбросить на стандартную схему"
                className="h-7 px-2.5 rounded bg-zinc-800 hover:bg-zinc-700 text-[11px] font-medium text-zinc-300 inline-flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Сброс
              </button>
            )}
          </div>

          {!isSummary && currentStep ? (
            <div className="space-y-4">
              {/* Step Progress */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-zinc-400">
                  <span>
                    {currentStep.groupLabel} · {stepIndex + 1}/{totalSteps}
                  </span>
                  <span className="font-mono text-amber-400">
                    Определено: {assignedCount}
                  </span>
                </div>
                <div className="w-full h-1.5 bg-zinc-900 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-red-600 to-amber-500 transition-all duration-200"
                    style={{ width: `${((stepIndex + 1) / totalSteps) * 100}%` }}
                  />
                </div>
              </div>

              {/* Active Prompt Card */}
              <div
                data-testid="calibration-active-step"
                data-step-id={currentStep.id}
                className="bg-[#12141a] border border-white/10 rounded-xl p-5 flex flex-col items-center text-center gap-3"
              >
                <div className="w-14 h-14 rounded-2xl bg-zinc-900 border border-amber-500/30 flex items-center justify-center">
                  {renderStepIcon(currentStep)}
                </div>
                <div className="space-y-1">
                  <h3 className="text-base font-bold text-zinc-100">{currentStep.title}</h3>
                  <p className="text-xs text-zinc-400">{currentStep.prompt}</p>
                </div>

                <div className="min-h-[34px] flex items-center justify-center">
                  {lastCapturedText ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-emerald-950/60 border border-emerald-500/40 text-xs font-mono text-emerald-300">
                      <Check className="w-3.5 h-3.5" />
                      {lastCapturedText}
                    </span>
                  ) : waitingRelease ? (
                    <span className="text-xs font-medium text-amber-400">
                      Отпустите кнопку и верните стики в центр...
                    </span>
                  ) : (
                    <span className="text-xs text-zinc-500">
                      Ожидание сигнала от геймпада...
                    </span>
                  )}
                </div>

                {bindings[currentStep.id] !== undefined && (
                  <p className="text-[11px] font-mono text-zinc-400">
                    Сейчас: {formatGamepadInputSource(bindings[currentStep.id])}
                  </p>
                )}

                {isFirstOfSkippableGroup && !singleRebindMode && (
                  <button
                    type="button"
                    data-testid={`calibration-skip-group-${currentStep.group}`}
                    onClick={() => handleSkipGroup(currentStep.group)}
                    className="text-[11px] font-medium text-zinc-400 hover:text-amber-400 underline underline-offset-2 cursor-pointer"
                  >
                    {currentStep.group === 'right_stick'
                      ? 'Нет правого стика — пропустить весь блок'
                      : 'Пропустить блок крестовины'}
                  </button>
                )}
              </div>
            </div>
          ) : (
            /* Summary Screen */
            <div className="space-y-3" data-testid="calibration-summary">
              <div className="bg-zinc-900/70 border border-emerald-500/30 rounded-lg p-3 flex items-center gap-2.5">
                <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-zinc-100">
                    Калибровка завершена ({assignedCount} из {totalSteps})
                  </p>
                  <p className="text-[11px] text-zinc-400">
                    Нажмите на любой пункт, чтобы переназначить стик или кнопку.
                  </p>
                </div>
              </div>

              <div className="space-y-1.5">
                {GAMEPAD_CALIBRATION_STEPS.map((step, idx) => {
                  const bound = bindings[step.id];
                  return (
                    <button
                      key={step.id}
                      type="button"
                      onClick={() => handleRebindSingle(idx)}
                      className="w-full px-3 py-2 rounded-lg bg-zinc-900/70 hover:bg-zinc-800 border border-white/8 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer"
                    >
                      <span className="text-xs font-medium text-zinc-100">{step.title}</span>
                      <span
                        className={`text-[11px] font-mono ${
                          bound ? 'text-amber-400' : 'text-zinc-500'
                        }`}
                      >
                        {bound === undefined
                          ? 'Не назначено'
                          : formatGamepadInputSource(bound)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-4 py-3 border-t border-white/10 bg-[#14161b] flex items-center justify-between gap-2 shrink-0">
          {!isSummary ? (
            <>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleBack}
                  disabled={stepIndex === 0}
                  className="h-9 px-3 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-xs font-semibold text-zinc-200 inline-flex items-center gap-1 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                  Назад
                </button>
                <button
                  type="button"
                  data-testid="calibration-skip-btn"
                  onClick={handleSkip}
                  disabled={!padId}
                  className="h-9 px-3 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-xs font-semibold text-zinc-200 inline-flex items-center gap-1 cursor-pointer"
                >
                  <SkipForward className="w-3.5 h-3.5" />
                  Пропустить
                </button>
              </div>
              <button
                type="button"
                data-testid="calibration-finish-early-btn"
                onClick={handleSave}
                disabled={assignedCount === 0}
                className="h-9 px-3.5 rounded-lg bg-red-600 hover:bg-red-500 disabled:opacity-40 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                Сохранить
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setStepIndex(0)}
                className="h-9 px-3 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-zinc-200 cursor-pointer"
              >
                Пройти заново
              </button>
              <button
                type="button"
                data-testid="calibration-save-btn"
                onClick={handleSave}
                disabled={assignedCount === 0}
                className="h-9 px-4 rounded-lg bg-red-600 hover:bg-red-500 disabled:opacity-40 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                Сохранить калибровку
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
