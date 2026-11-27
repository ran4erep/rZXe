/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import {
  ZXSpectrum48,
  SCREEN_WIDTH,
  SCREEN_HEIGHT,
  getBorderViewport,
} from './emulator/spectrum';
import { MachineId, getMachineProfile, getMachineFrameHz } from './emulator/machines';
import {
  createFramePacerState,
  resetFramePacerState,
  advanceFramePacer,
} from './emulator/framePacer';
import { SpectrumBeeper } from './emulator/beeper';
import { BuiltinGame } from './emulator/builtinGames';
import { createBlankTrdImage } from './emulator/betaDisk';
import {
  SavedDiskMeta,
  SessionDiskHistoryItem,
  listSavedDisks,
  getSavedDiskBytes,
  putSavedDisk,
  renameSavedDisk,
  deleteSavedDisk,
  generateNextDiskName,
  triggerDiskDownload,
  upsertSessionDiskHistory,
} from './emulator/diskStorage';
import { TopBar, FullscreenOverlayMode } from './components/TopBar';
import { SpectrumScreen } from './components/SpectrumScreen';
import {
  SpectrumKeyboard,
  CONTROL_BG_STYLE,
  preloadControlGraphics,
  PadMode,
} from './components/SpectrumKeyboard';
import { CustomEditToolbar, CustomSelection } from './components/CustomEditToolbar';
import { CustomControlsOverlay } from './components/CustomControlsOverlay';
import { SpectrumKeyPicker } from './components/SpectrumKeyPicker';
import { GamepadCalibrationModal } from './components/GamepadCalibrationModal';
import { GamesModal } from './components/GamesModal';
import { SettingsModal, EmulatorSettings } from './components/SettingsModal';
import { SaveStatesModal } from './components/SaveStatesModal';
import { loadEmulatorSettings, saveEmulatorSettings } from './emulator/settingsStorage';
import {
  clampPct,
  ControlButtonSize,
  ControlTarget,
  createDefaultStickConfig,
  createProfile,
  CustomButtonConfig,
  CustomProfilesState,
  deleteProfile,
  getActiveProfile,
  getTargetDisplayLabel,
  JoyStatePatch,
  loadCustomProfiles,
  renameProfile,
  saveCustomProfiles,
  StickDirection,
  updateActiveProfile,
} from './emulator/customProfiles';
import {
  clearGamepadCalibration,
  GamepadCalibrationProfile,
  loadGamepadCalibration,
  saveGamepadCalibration,
} from './emulator/gamepadCalibration';
import { PhysicalGamepadSink, PhysicalGamepadTracker } from './emulator/physicalGamepad';
import {
  SaveStateMeta,
  SaveStateSlot,
  buildSaveStateSlotId,
  sanitizeSaveStateSlot,
  loadSelectedSaveSlot,
  saveSelectedSaveSlot,
  listSaveStates,
  putSaveState,
  getSaveStateRecord,
  deleteSaveState,
  triggerSaveStateDownload,
  resolveSaveStateGameKey,
  doesSaveStateMatchGame,
  isReleaseScopedGameKey,
  extractZxArtProdIdFromKey,
} from './emulator/saveStateStorage';
import { ZxArtGameSummary } from './emulator/zxartCatalog';
import {
  ExtractedEntry,
  extractPlayableFiles,
  getFileExtension,
  getFormatBadge,
  isMountableDriveExtension,
} from './emulator/archiveExtractor';
import {
  SCREENSHOT_HEIGHT,
  SCREENSHOT_WIDTH,
  captureBorderless720pPngBlob,
  normalizeScreenshotFilename,
  triggerScreenshotDownload,
} from './emulator/screenshot';
import {
  loadFavorites,
  saveFavorites,
  toggleFavoriteGame,
} from './emulator/favoritesStorage';

type DriveMountSource =
  | { kind: 'none' }
  | { kind: 'external' }
  | { kind: 'blank' }
  | { kind: 'saved'; id: string; name: string; createdAt: number };

type CustomPickerContext =
  | { kind: 'button'; buttonId: string }
  | { kind: 'stickDir'; dir: StickDirection };

const STICK_DIR_TITLES: Record<StickDirection, string> = {
  up: 'Стик: Вверх',
  down: 'Стик: Вниз',
  left: 'Стик: Влево',
  right: 'Стик: Вправо',
};

function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  return coarse || window.innerWidth < 768;
}

export default function App() {
  // Singleton emulator & audio instances (never re-created on React renders)
  const spectrumRef = useRef<ZXSpectrum48 | null>(null);
  if (!spectrumRef.current) {
    spectrumRef.current = new ZXSpectrum48('128k');
  }
  const beeperRef = useRef<SpectrumBeeper | null>(null);
  if (!beeperRef.current) {
    beeperRef.current = new SpectrumBeeper();
  }

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [isTouchEnv, setIsTouchEnv] = useState<boolean>(() => detectTouchDevice());
  const [paused, setPaused] = useState(false);
  const [machineId, setMachineId] = useState<MachineId>('128k');
  const [gamesOpen, setGamesOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [saveStatesOpen, setSaveStatesOpen] = useState(false);
  const [saveStates, setSaveStates] = useState<SaveStateMeta[]>([]);
  const [selectedSaveSlot, setSelectedSaveSlot] = useState<SaveStateSlot>(() =>
    loadSelectedSaveSlot()
  );
  const [activeGameTitle, setActiveGameTitle] = useState<string | null>(null);
  const [activeGameKey, setActiveGameKey] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [diskNames, setDiskNames] = useState<[string | null, string | null]>([null, null]);
  const [driveReading, setDriveReading] = useState<[boolean, boolean]>([false, false]);
  const [savedDisks, setSavedDisks] = useState<SavedDiskMeta[]>([]);
  const savedDisksRef = useRef<SavedDiskMeta[]>(savedDisks);
  savedDisksRef.current = savedDisks;
  const [sessionDiskHistory, setSessionDiskHistory] = useState<SessionDiskHistoryItem[]>([]);

  const [settings, setSettings] = useState<EmulatorSettings>(() => loadEmulatorSettings());
  const [favorites, setFavorites] = useState<ZxArtGameSummary[]>(() => loadFavorites());
  const [lastZxArtGame, setLastZxArtGame] = useState<ZxArtGameSummary | null>(null);
  const [catalogLaunch, setCatalogLaunch] = useState<{
    targetDrive: 0 | 1 | null;
    openNonce: number;
    initialGame: ZxArtGameSummary | null;
  }>({
    targetDrive: null,
    openNonce: 0,
    initialGame: null,
  });
  const rootRef = useRef<HTMLElement | null>(null);
  const wasNativeFsRef = useRef(false);

  const [diskArchivePicker, setDiskArchivePicker] = useState<{
    drive: 0 | 1;
    archiveName: string;
    files: ExtractedEntry[];
  } | null>(null);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [fullscreenOverlayHidden, setFullscreenOverlayHidden] = useState(false);
  const [padMode, setPadMode] = useState<PadMode>('qwerty');
  const [customProfilesState, setCustomProfilesState] = useState<CustomProfilesState>(() =>
    loadCustomProfiles()
  );
  const [customEditMode, setCustomEditMode] = useState(false);
  const [customEditDragging, setCustomEditDragging] = useState(false);
  const [fullscreenToolbarDock, setFullscreenToolbarDock] = useState<'top' | 'bottom'>('top');
  const [customSelection, setCustomSelection] = useState<CustomSelection>(null);
  const [customPickerContext, setCustomPickerContext] = useState<CustomPickerContext | null>(null);
  const [calibrationOpen, setCalibrationOpen] = useState(false);
  const [gamepadCalibration, setGamepadCalibration] = useState<GamepadCalibrationProfile | null>(() =>
    loadGamepadCalibration()
  );

  const customJoyMaskRef = useRef(0);
  const gamepadTrackerRef = useRef<PhysicalGamepadTracker | null>(null);
  if (!gamepadTrackerRef.current) {
    gamepadTrackerRef.current = new PhysicalGamepadTracker();
    gamepadTrackerRef.current.setCalibration(gamepadCalibration);
  }
  const gamepadSinkRef = useRef<PhysicalGamepadSink | null>(null);

  // Refs synced with latest state so the RAF loop never restarts or allocates closures
  const anyModalOpen =
    gamesOpen ||
    settingsOpen ||
    saveStatesOpen ||
    diskArchivePicker !== null ||
    calibrationOpen ||
    customPickerContext !== null;
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const modalOpenRef = useRef(false);
  modalOpenRef.current = anyModalOpen;
  const loopSleepingRef = useRef(false);
  loopSleepingRef.current = paused || anyModalOpen;
  const paintFrameRef = useRef<(() => void) | null>(null);
  const hardwareGamepadActiveRef = useRef(false);

  const showStatus = useCallback((msg: string) => {
    setStatusBanner(msg);
  }, []);

  useEffect(() => {
    if (!statusBanner) return;
    const t = window.setTimeout(() => setStatusBanner(null), 2600);
    return () => window.clearTimeout(t);
  }, [statusBanner]);

  // Preload and decode all control panel images once on startup with minimal CPU overhead
  useEffect(() => {
    preloadControlGraphics();
  }, []);

  // Responsive touch/mobile detection
  useEffect(() => {
    const update = () => setIsTouchEnv(detectTouchDevice());
    const mq = window.matchMedia?.('(pointer: coarse)');
    mq?.addEventListener?.('change', update);
    window.addEventListener('resize', update);
    return () => {
      mq?.removeEventListener?.('change', update);
      window.removeEventListener('resize', update);
    };
  }, []);

  const unlockAudio = useCallback(() => {
    if (!settingsRef.current.soundEnabled) return;
    beeperRef.current?.start();
  }, []);

  if (!gamepadSinkRef.current) {
    gamepadSinkRef.current = {
      setJoystickMask: (mask5: number) =>
        spectrumRef.current?.keyboard.setHardwareJoystickMask(mask5),
      setKey: (keyId: string, isDown: boolean) =>
        spectrumRef.current?.keyboard.setHardwareKey(keyId, isDown),
      setMouseButtons: (left?: boolean, right?: boolean) => {
        const kb = spectrumRef.current?.keyboard;
        if (!kb) return;
        if (left !== undefined) kb.setKempstonMouseButton(0, left);
        if (right !== undefined) kb.setKempstonMouseButton(1, right);
      },
      onAnyPress: unlockAudio,
    };
  }

  useEffect(() => {
    const onFsChange = () => {
      const active = Boolean(document.fullscreenElement);
      if (active) {
        wasNativeFsRef.current = true;
        setIsFullscreen(true);
      } else if (wasNativeFsRef.current) {
        wasNativeFsRef.current = false;
        setIsFullscreen(false);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
    };
  }, []);

  const driveReadingRef = useRef<[boolean, boolean]>([false, false]);
  const driveTimersRef = useRef<[number | null, number | null]>([null, null]);
  const driveSourceRef = useRef<[DriveMountSource, DriveMountSource]>([
    { kind: 'none' },
    { kind: 'none' },
  ]);
  const diskSaveTimersRef = useRef<[number | null, number | null]>([null, null]);

  const flushDrivePersist = useCallback((drive: 0 | 1) => {
    if (diskSaveTimersRef.current[drive] !== null) {
      window.clearTimeout(diskSaveTimersRef.current[drive]!);
      diskSaveTimersRef.current[drive] = null;
    }
    const speccy = spectrumRef.current;
    const bytes = speccy?.bdi.disks[drive];
    if (!bytes) return;
    const src = driveSourceRef.current[drive];

    if (src.kind === 'blank') {
      const id =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `disk-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const name = generateNextDiskName(savedDisksRef.current);
      const now = Date.now();
      const meta: SavedDiskMeta = { id, name, createdAt: now, updatedAt: now };

      driveSourceRef.current[drive] = { kind: 'saved', id, name, createdAt: now };
      savedDisksRef.current = [meta, ...savedDisksRef.current];
      setSavedDisks(savedDisksRef.current);
      setDiskNames((prev) => {
        const next: [string | null, string | null] = [prev[0], prev[1]];
        next[drive] = name;
        return next;
      });
      void putSavedDisk(id, name, bytes, now);
    } else if (src.kind === 'saved') {
      const now = Date.now();
      const updatedMeta: SavedDiskMeta = {
        id: src.id,
        name: src.name,
        createdAt: src.createdAt,
        updatedAt: now,
      };
      const nextList = [
        updatedMeta,
        ...savedDisksRef.current.filter((item) => item.id !== src.id),
      ];
      savedDisksRef.current = nextList;
      setSavedDisks(nextList);
      void putSavedDisk(src.id, src.name, bytes, src.createdAt);
    }
  }, []);

  const scheduleDrivePersist = useCallback(
    (writeMask: number) => {
      for (const d of [0, 1] as const) {
        if ((writeMask & (1 << d)) === 0) continue;
        const src = driveSourceRef.current[d];
        if (src.kind !== 'blank' && src.kind !== 'saved') continue;
        if (diskSaveTimersRef.current[d] !== null) {
          window.clearTimeout(diskSaveTimersRef.current[d]!);
        }
        diskSaveTimersRef.current[d] = window.setTimeout(() => {
          diskSaveTimersRef.current[d] = null;
          flushDrivePersist(d);
        }, 400);
      }
    },
    [flushDrivePersist]
  );

  // Hydrate saved written disks & savestates from browser cache on startup
  useEffect(() => {
    let active = true;
    void listSavedDisks().then((list) => {
      if (active) {
        savedDisksRef.current = list;
        setSavedDisks(list);
      }
    });
    void listSaveStates().then((list) => {
      if (active) {
        setSaveStates(list);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const triggerDriveActivity = useCallback((mask: number) => {
    for (const d of [0, 1] as const) {
      if ((mask & (1 << d)) === 0) continue;
      if (driveTimersRef.current[d] !== null) {
        window.clearTimeout(driveTimersRef.current[d]!);
      }
      if (!driveReadingRef.current[d]) {
        driveReadingRef.current[d] = true;
        setDriveReading([driveReadingRef.current[0], driveReadingRef.current[1]]);
      }
      driveTimersRef.current[d] = window.setTimeout(() => {
        driveTimersRef.current[d] = null;
        if (driveReadingRef.current[d]) {
          driveReadingRef.current[d] = false;
          setDriveReading([driveReadingRef.current[0], driveReadingRef.current[1]]);
        }
      }, 220);
    }
  }, []);

  // Persist settings to localStorage whenever settings change
  useEffect(() => {
    saveEmulatorSettings(settings);
  }, [settings]);

  // Sync audio & emulator flags when settings change
  useEffect(() => {
    const speccy = spectrumRef.current!;
    const beeper = beeperRef.current!;
    speccy.soundEnabled = settings.soundEnabled;
    speccy.setFastTapeLoad(settings.fastTapeLoad);
    speccy.setCpuFreqMhz(settings.cpuFreqMhz);
    if (speccy.setGigascreenMode(settings.gigascreenMode)) {
      paintFrameRef.current?.();
    }
    speccy.keyboard.setJoystickMode(settings.joystickMode);
    beeper.setVolume(settings.volume);
    beeper.setMuted(!settings.soundEnabled || paused || anyModalOpen, !settings.soundEnabled);
    if (!settings.floppySoundEnabled) {
      beeper.stopFloppyAudio();
    }
    if (paused || anyModalOpen) {
      speccy.keyboard.releaseAllPhysical();
      if (gamepadSinkRef.current) {
        gamepadTrackerRef.current?.releaseAll(gamepadSinkRef.current);
      }
      if (customJoyMaskRef.current !== 0) {
        customJoyMaskRef.current = 0;
        speccy.keyboard.setCustomJoystickMask(0);
      }
    }
  }, [settings, paused, anyModalOpen]);

  // Main low-CPU 50Hz emulation loop (automatically sleeps when paused or tab is hidden)
  useEffect(() => {
    const speccy = spectrumRef.current!;
    const beeper = beeperRef.current!;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;

    const vp = getBorderViewport(settings.borderMode);
    const vpOffsetX = vp.offsetX;
    const vpOffsetY = vp.offsetY;
    const vpWidth = vp.width;
    const vpHeight = vp.height;
    const isFullBorder = vpOffsetX === 0 && vpOffsetY === 0;

    // Allocate ImageData & Uint32 view ONCE sized cleanly to visible viewport
    const imageData = isFullBorder
      ? ctx.createImageData(SCREEN_WIDTH, SCREEN_HEIGHT)
      : ctx.createImageData(vpWidth, vpHeight);
    const pixels32 = new Uint32Array(imageData.data.buffer);
    const rowViews = isFullBorder
      ? null
      : Array.from({ length: vpHeight }, (_, y) =>
          speccy.frameBuffer.subarray(
            (vpOffsetY + y) * SCREEN_WIDTH + vpOffsetX,
            (vpOffsetY + y) * SCREEN_WIDTH + vpOffsetX + vpWidth
          )
        );

    const paintBuffer = () => {
      if (isFullBorder) {
        pixels32.set(speccy.frameBuffer);
      } else {
        for (let y = 0; y < vpHeight; y++) {
          pixels32.set(rowViews![y], y * vpWidth);
        }
      }
      ctx.putImageData(imageData, 0, 0);
    };
    paintFrameRef.current = paintBuffer;

    // Draw initial frame immediately if not yet rendered
    if (!speccy.hasRenderedFrame) {
      speccy.renderFrame();
    }
    paintBuffer();

    let rafId = 0;
    const pacer = createFramePacerState();

    const tick = (now: number) => {
      rafId = 0;
      if (loopSleepingRef.current || document.hidden) {
        return;
      }

      const frameHz = getMachineFrameHz(speccy.profile);

      if (speccy.tapePlayer.active && settingsRef.current.fastTapeLoad) {
        const prevSound = speccy.soundEnabled;
        const prevFreq = speccy.cpuFreqMhz;
        speccy.soundEnabled = false;
        speccy.cpuFreqMhz = 3.5;
        const deadline = now + 7;
        try {
          for (let k = 0; k < 16 && speccy.tapePlayer.active; k++) {
            speccy.stepFrame(false);
            if (performance.now() >= deadline) break;
          }
        } finally {
          speccy.cpuFreqMhz = prevFreq;
          speccy.soundEnabled = prevSound;
        }
        speccy.audioTransitionCount = 0;
        speccy.renderFrame();
        speccy.cpu.vramDirty = false;
        speccy.borderDirty = false;
        paintBuffer();
        resetFramePacerState(pacer, now);
      } else {
        const steps = advanceFramePacer(pacer, now, frameHz, 2);
        const soundOn = settingsRef.current.soundEnabled;
        const hasAY = speccy.profile.hasAY;
        const frameT = speccy.profile.tstatesPerFrame;
        const stereoMode = settingsRef.current.stereoMode;
        const ayClockHz = speccy.profile.ayClockHz;

        if (
          hardwareGamepadActiveRef.current &&
          gamepadTrackerRef.current &&
          gamepadSinkRef.current &&
          typeof navigator !== 'undefined' &&
          typeof navigator.getGamepads === 'function'
        ) {
          gamepadTrackerRef.current.poll(navigator.getGamepads(), gamepadSinkRef.current);
        }

        const needPrevRaw = settingsRef.current.gigascreenMode !== 'off';
        let anyDirty = false;
        for (let s = 0; s < steps; s++) {
          const isLastStep = s === steps - 1;
          const dirty = speccy.stepFrame(isLastStep || needPrevRaw);
          if (dirty) {
            anyDirty = true;
          }
          if (soundOn) {
            beeper.pushFrame(
              speccy.audioTransitionsT,
              speccy.audioTransitionsVal,
              speccy.audioTransitionCount,
              speccy.audioInitialLevel,
              hasAY ? speccy.ay : null,
              frameT,
              frameHz,
              1,
              stereoMode,
              ayClockHz
            );
          }
        }
        // Blit framebuffer once per RAF tick after frame stepping completes
        if (anyDirty) {
          paintBuffer();
        }
      }

      const diskMask = speccy.bdi.readActivityMask;
      if (diskMask !== 0) {
        speccy.bdi.readActivityMask = 0;
        triggerDriveActivity(diskMask);
      }

      const soundSteps = speccy.bdi.soundStepCount;
      const soundEvents = speccy.bdi.soundEventMask;
      if (soundSteps !== 0 || soundEvents !== 0) {
        const lastTrack = speccy.bdi.soundLastTrack;
        speccy.bdi.soundStepCount = 0;
        speccy.bdi.soundEventMask = 0;
        if (
          settingsRef.current.soundEnabled &&
          settingsRef.current.floppySoundEnabled &&
          !speccy.tapePlayer.active
        ) {
          beeper.triggerFloppyActivity(soundSteps, soundEvents, lastTrack);
        }
      }

      const writeMask = speccy.bdi.writeDirtyMask;
      if (writeMask !== 0) {
        speccy.bdi.writeDirtyMask = 0;
        scheduleDrivePersist(writeMask);
      }

      rafId = requestAnimationFrame(tick);
    };

    const startLoop = () => {
      if (!rafId && !loopSleepingRef.current && !document.hidden) {
        resetFramePacerState(pacer, 0);
        rafId = requestAnimationFrame(tick);
      }
    };

    const handleVisibility = () => {
      if (document.hidden) {
        if (diskSaveTimersRef.current[0] !== null) flushDrivePersist(0);
        if (diskSaveTimersRef.current[1] !== null) flushDrivePersist(1);
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
        beeper.setMuted(true, true);
        speccy.keyboard.releaseAllPhysical();
        if (gamepadSinkRef.current) {
          gamepadTrackerRef.current?.releaseAll(gamepadSinkRef.current);
        }
      } else {
        beeper.setMuted(!settingsRef.current.soundEnabled || loopSleepingRef.current, !settingsRef.current.soundEnabled);
        startLoop();
      }
    };

    const handlePageHide = () => {
      if (diskSaveTimersRef.current[0] !== null) flushDrivePersist(0);
      if (diskSaveTimersRef.current[1] !== null) flushDrivePersist(1);
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handlePageHide);
    if (!paused && !anyModalOpen) {
      startLoop();
    }

    return () => {
      paintFrameRef.current = null;
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handlePageHide);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [paused, anyModalOpen, settings.borderMode, flushDrivePersist, scheduleDrivePersist, triggerDriveActivity]);

  // Hardware Gamepad API connect/disconnect listeners (zero CPU polling when no controller connected)
  useEffect(() => {
    const speccy = spectrumRef.current!;
    const refreshGamepadPresence = () => {
      if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
        hardwareGamepadActiveRef.current = false;
        return;
      }
      const pads = navigator.getGamepads();
      let active = false;
      if (pads) {
        for (let i = 0; i < pads.length; i++) {
          if (pads[i]?.connected) {
            active = true;
            break;
          }
        }
      }
      hardwareGamepadActiveRef.current = active;
      if (!active && gamepadSinkRef.current) {
        gamepadTrackerRef.current?.releaseAll(gamepadSinkRef.current);
      } else if (!active) {
        speccy.keyboard.setHardwareJoystickMask(0);
      }
    };

    const onGamepadConnected = () => {
      hardwareGamepadActiveRef.current = true;
    };

    const onGamepadDisconnected = () => {
      refreshGamepadPresence();
    };

    refreshGamepadPresence();
    window.addEventListener('gamepadconnected', onGamepadConnected);
    window.addEventListener('gamepaddisconnected', onGamepadDisconnected);
    window.addEventListener('focus', refreshGamepadPresence);
    return () => {
      window.removeEventListener('gamepadconnected', onGamepadConnected);
      window.removeEventListener('gamepaddisconnected', onGamepadDisconnected);
      window.removeEventListener('focus', refreshGamepadPresence);
    };
  }, []);

  // Cleanup Web Audio and timers on unmount
  useEffect(() => {
    const beeper = beeperRef.current;
    const timers = driveTimersRef.current;
    const saveTimers = diskSaveTimersRef.current;
    return () => {
      beeper?.destroy();
      for (const t of timers) {
        if (t !== null) window.clearTimeout(t);
      }
      for (const t of saveTimers) {
        if (t !== null) window.clearTimeout(t);
      }
    };
  }, []);

  // Physical desktop keyboard handler
  useEffect(() => {
    const speccy = spectrumRef.current!;

    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === 'Escape' &&
        customPickerContext === null &&
        (gamesOpen || settingsOpen || saveStatesOpen || diskArchivePicker !== null || calibrationOpen)
      ) {
        setGamesOpen(false);
        setSettingsOpen(false);
        setSaveStatesOpen(false);
        setDiskArchivePicker(null);
        setCalibrationOpen(false);
        return;
      }
      if (modalOpenRef.current) return;
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        (e.target instanceof HTMLElement && e.target.isContentEditable)
      ) {
        return;
      }
      if (e.metaKey) return;

      unlockAudio();
      const handled = speccy.keyboard.handlePhysicalKeyDown(e.code, e.key, e.shiftKey);
      if (handled) {
        e.preventDefault();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      speccy.keyboard.handlePhysicalKeyUp(e.code);
    };

    const onBlur = () => {
      speccy.keyboard.releaseAllPhysical();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [
    gamesOpen,
    settingsOpen,
    saveStatesOpen,
    diskArchivePicker,
    calibrationOpen,
    customPickerContext,
    unlockAudio,
  ]);

  const handleSelectMachine = useCallback(
    (id: MachineId) => {
      unlockAudio();
      const speccy = spectrumRef.current!;
      speccy.setMachine(id);
      setMachineId(speccy.machineId);
      setActiveGameTitle(null);
      setActiveGameKey(null);
      setLastZxArtGame(null);
      setPaused(false);
      showStatus(`BIOS: ${getMachineProfile(id).name}`);
    },
    [unlockAudio, showStatus]
  );

  const handleReset = useCallback(() => {
    unlockAudio();
    const speccy = spectrumRef.current!;
    speccy.hardReset();
    setActiveGameTitle(null);
    setActiveGameKey(null);
    setLastZxArtGame(null);
    setPaused(false);
    showStatus(`Сброс: ${speccy.profile.name}`);
  }, [unlockAudio, showStatus]);

  const handleLoadFile = useCallback(
    (
      filename: string,
      bytes: Uint8Array,
      displayTitle?: string,
      recommendedMachine?: MachineId | null,
      explicitGameKey?: string | null,
      zxArtGame?: ZxArtGameSummary | null
    ) => {
      unlockAudio();
      const speccy = spectrumRef.current!;
      const ext = getFileExtension(filename);
      const maybeDisk = isMountableDriveExtension(ext);
      if (recommendedMachine && speccy.machineId !== recommendedMachine) {
        speccy.setMachine(recommendedMachine);
      }
      if (maybeDisk) {
        if (diskSaveTimersRef.current[0] !== null) flushDrivePersist(0);
        driveSourceRef.current[0] = { kind: 'external' };
      }
      const msg = speccy.loadFile(filename, bytes, true);
      if (maybeDisk && speccy.bdi.disks[0] !== null) {
        setDiskNames((prev) => [filename, prev[1]]);
        setSessionDiskHistory((prev) => upsertSessionDiskHistory(prev, filename, bytes));
      }
      setMachineId(speccy.machineId);
      setActiveGameTitle(displayTitle ?? filename);
      setActiveGameKey(explicitGameKey ?? null);
      setLastZxArtGame(zxArtGame ?? null);
      setPaused(false);
      showStatus(msg);
    },
    [unlockAudio, showStatus, flushDrivePersist]
  );

  const handleSelectBuiltin = useCallback(
    (game: BuiltinGame) => {
      unlockAudio();
      const speccy = spectrumRef.current!;
      if (game.recommendedMachine && speccy.machineId !== game.recommendedMachine) {
        speccy.setMachine(game.recommendedMachine);
      }
      if (game.format === 'TRD') {
        if (diskSaveTimersRef.current[0] !== null) flushDrivePersist(0);
        driveSourceRef.current[0] = { kind: 'external' };
      }
      const bytes = game.buildBytes();
      const msg = speccy.loadFile(game.filename, bytes, true);
      if (game.format === 'TRD') {
        setDiskNames((prev) => [game.filename, prev[1]]);
      }
      setMachineId(speccy.machineId);
      setActiveGameTitle(game.title);
      setActiveGameKey(`builtin:${game.id}`);
      setLastZxArtGame(null);
      setPaused(false);
      showStatus(msg);
    },
    [unlockAudio, showStatus, flushDrivePersist]
  );

  const mountExtractedDisk = useCallback(
    (drive: 0 | 1, filename: string, bytes: Uint8Array) => {
      const speccy = spectrumRef.current!;
      if (diskSaveTimersRef.current[drive] !== null) flushDrivePersist(drive);
      speccy.mountDisk(drive, filename, bytes);
      driveSourceRef.current[drive] = { kind: 'external' };
      setSessionDiskHistory((prev) => upsertSessionDiskHistory(prev, filename, bytes));
      setDiskNames((prev) => {
        const next: [string | null, string | null] = [prev[0], prev[1]];
        next[drive] = filename;
        return next;
      });
      showStatus(`Дискета ${drive === 0 ? 'A' : 'B'}: ${filename}`);
    },
    [showStatus, flushDrivePersist]
  );

  const handleInsertDiskFromCatalog = useCallback(
    (drive: 0 | 1, filename: string, bytes: Uint8Array) => {
      unlockAudio();
      mountExtractedDisk(drive, filename, bytes);
    },
    [unlockAudio, mountExtractedDisk]
  );

  const handleInsertDisk = useCallback(
    async (drive: 0 | 1, filename: string, bytes: Uint8Array) => {
      unlockAudio();
      try {
        const extracted = await extractPlayableFiles(filename, bytes, 'disk');
        if (extracted.kind === 'single') {
          mountExtractedDisk(drive, extracted.file.name, extracted.file.bytes);
        } else {
          setDiskArchivePicker({
            drive,
            archiveName: extracted.archiveName,
            files: extracted.files,
          });
        }
      } catch (err) {
        showStatus(err instanceof Error ? err.message : 'Ошибка образа дискеты');
      }
    },
    [unlockAudio, showStatus, mountExtractedDisk]
  );

  const handleSelectHistoryDisk = useCallback(
    (drive: 0 | 1, item: SessionDiskHistoryItem) => {
      unlockAudio();
      const speccy = spectrumRef.current!;
      try {
        if (diskSaveTimersRef.current[drive] !== null) flushDrivePersist(drive);
        speccy.mountDisk(drive, item.name, item.bytes);
        driveSourceRef.current[drive] = { kind: 'external' };
        setDiskNames((prev) => {
          const next: [string | null, string | null] = [prev[0], prev[1]];
          next[drive] = item.name;
          return next;
        });
        showStatus(`Дискета ${drive === 0 ? 'A' : 'B'}: ${item.name}`);
      } catch (err) {
        showStatus(err instanceof Error ? err.message : 'Ошибка образа дискеты');
      }
    },
    [unlockAudio, showStatus, flushDrivePersist]
  );

  const handleInsertBlankDisk = useCallback(
    (drive: 0 | 1) => {
      unlockAudio();
      const speccy = spectrumRef.current!;
      if (diskSaveTimersRef.current[drive] !== null) flushDrivePersist(drive);
      const blankBytes = createBlankTrdImage('BLANK');
      speccy.bdi.insertDisk(drive, blankBytes);
      driveSourceRef.current[drive] = { kind: 'blank' };
      setDiskNames((prev) => {
        const next: [string | null, string | null] = [prev[0], prev[1]];
        next[drive] = 'Чистая дискета';
        return next;
      });
      showStatus(`Дискета ${drive === 0 ? 'A' : 'B'}: Чистая дискета`);
    },
    [unlockAudio, showStatus, flushDrivePersist]
  );

  const handleMountSavedDisk = useCallback(
    async (drive: 0 | 1, id: string) => {
      unlockAudio();
      const meta = savedDisksRef.current.find((d) => d.id === id);
      if (!meta) return;
      if (diskSaveTimersRef.current[drive] !== null) flushDrivePersist(drive);
      const bytes = await getSavedDiskBytes(id);
      if (!bytes) {
        showStatus('Не удалось загрузить дискету из кэша');
        return;
      }
      const speccy = spectrumRef.current!;
      speccy.bdi.insertDisk(drive, bytes);
      driveSourceRef.current[drive] = {
        kind: 'saved',
        id: meta.id,
        name: meta.name,
        createdAt: meta.createdAt,
      };
      setDiskNames((prev) => {
        const next: [string | null, string | null] = [prev[0], prev[1]];
        next[drive] = meta.name;
        return next;
      });
      showStatus(`Дискета ${drive === 0 ? 'A' : 'B'}: ${meta.name}`);
    },
    [unlockAudio, showStatus, flushDrivePersist]
  );

  const handleRenameSavedDisk = useCallback(
    async (id: string, newName: string) => {
      const updated = await renameSavedDisk(id, newName);
      if (!updated) return;
      const nextList = [
        updated,
        ...savedDisksRef.current.filter((item) => item.id !== id),
      ];
      savedDisksRef.current = nextList;
      setSavedDisks(nextList);

      for (const d of [0, 1] as const) {
        const src = driveSourceRef.current[d];
        if (src.kind === 'saved' && src.id === id) {
          driveSourceRef.current[d] = { ...src, name: updated.name };
          setDiskNames((prev) => {
            const next: [string | null, string | null] = [prev[0], prev[1]];
            next[d] = updated.name;
            return next;
          });
        }
      }
    },
    []
  );

  const handleDownloadSavedDisk = useCallback(
    async (id: string) => {
      const meta = savedDisksRef.current.find((d) => d.id === id);
      if (!meta) return;
      const speccy = spectrumRef.current!;
      for (const d of [0, 1] as const) {
        const src = driveSourceRef.current[d];
        if (src.kind === 'saved' && src.id === id && speccy.bdi.disks[d]) {
          if (diskSaveTimersRef.current[d] !== null) flushDrivePersist(d);
          triggerDiskDownload(meta.name, speccy.bdi.disks[d]!);
          return;
        }
      }
      const bytes = await getSavedDiskBytes(id);
      if (bytes) {
        triggerDiskDownload(meta.name, bytes);
      }
    },
    [flushDrivePersist]
  );

  const handleDeleteSavedDisk = useCallback(async (id: string) => {
    await deleteSavedDisk(id);
    const nextList = savedDisksRef.current.filter((item) => item.id !== id);
    savedDisksRef.current = nextList;
    setSavedDisks(nextList);
    for (const d of [0, 1] as const) {
      const src = driveSourceRef.current[d];
      if (src.kind === 'saved' && src.id === id) {
        if (diskSaveTimersRef.current[d] !== null) {
          window.clearTimeout(diskSaveTimersRef.current[d]!);
          diskSaveTimersRef.current[d] = null;
        }
        driveSourceRef.current[d] = { kind: 'external' };
      }
    }
  }, []);

  const handleEjectDisk = useCallback(
    (drive: 0 | 1) => {
      if (diskSaveTimersRef.current[drive] !== null) flushDrivePersist(drive);
      const speccy = spectrumRef.current!;
      speccy.ejectDisk(drive);
      driveSourceRef.current[drive] = { kind: 'none' };
      setDiskNames((prev) => {
        const next: [string | null, string | null] = [prev[0], prev[1]];
        next[drive] = null;
        return next;
      });
      if (driveTimersRef.current[drive] !== null) {
        window.clearTimeout(driveTimersRef.current[drive]!);
        driveTimersRef.current[drive] = null;
      }
      driveReadingRef.current[drive] = false;
      setDriveReading([driveReadingRef.current[0], driveReadingRef.current[1]]);
      showStatus(`Дискета ${drive === 0 ? 'A' : 'B'} извлечена`);
    },
    [showStatus, flushDrivePersist]
  );

  const handleSelectSaveSlot = useCallback((slot: SaveStateSlot) => {
    const normalized = sanitizeSaveStateSlot(slot);
    setSelectedSaveSlot(normalized);
    saveSelectedSaveSlot(normalized);
  }, []);

  const handleSaveState = useCallback(async () => {
    unlockAudio();
    const speccy = spectrumRef.current!;
    const snaBytes = speccy.createSnaSnapshot();
    let screenshotDataUrl = '';
    const canvas = canvasRef.current;
    if (canvas) {
      try {
        screenshotDataUrl = canvas.toDataURL('image/webp', 0.72);
      } catch {
        screenshotDataUrl = '';
      }
    }
    const slot = sanitizeSaveStateSlot(selectedSaveSlot);
    const title = activeGameTitle ?? diskNames[0] ?? getMachineProfile(speccy.machineId).name;
    const gameKey = resolveSaveStateGameKey(
      activeGameTitle,
      diskNames[0],
      speccy.machineId,
      activeGameKey
    );
    const id = buildSaveStateSlotId(gameKey, slot);
    const meta = await putSaveState({
      id,
      slot,
      title,
      gameKey,
      machineId: speccy.machineId,
      screenshotDataUrl,
      snaBytes,
    });
    setSaveStates((prev) => [meta, ...prev.filter((item) => item.id !== meta.id)]);
    showStatus(`Сохранено в слот ${slot}`);
  }, [selectedSaveSlot, activeGameTitle, activeGameKey, diskNames, unlockAudio, showStatus]);

  const handleLoadSaveState = useCallback(
    async (id: string, zxArtGame?: ZxArtGameSummary | null) => {
      unlockAudio();
      const rec = await getSaveStateRecord(id);
      if (!rec) {
        showStatus('Не удалось загрузить сохранение');
        return;
      }
      const speccy = spectrumRef.current!;
      if (speccy.machineId !== rec.machineId) {
        speccy.setMachine(rec.machineId);
      }
      speccy.loadFile('savestate.sna', rec.snaBytes, false);
      paintFrameRef.current?.();
      setMachineId(speccy.machineId);
      setActiveGameTitle(rec.title);
      setActiveGameKey(rec.gameKey ?? null);
      if (zxArtGame !== undefined) {
        setLastZxArtGame(zxArtGame);
      } else {
        const loadedProdId = extractZxArtProdIdFromKey(rec.gameKey ?? '');
        setLastZxArtGame((prev) => (prev && loadedProdId === prev.id ? prev : null));
      }
      setPaused(false);
      setSaveStatesOpen(false);
      setGamesOpen(false);
      showStatus(`Загружено: ${rec.title}`);
    },
    [unlockAudio, showStatus]
  );

  const handleDeleteSaveState = useCallback(async (id: string) => {
    await deleteSaveState(id);
    setSaveStates((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const handleDownloadSaveState = useCallback(
    async (id: string) => {
      const rec = await getSaveStateRecord(id);
      if (!rec) {
        showStatus('Не удалось скачать сохранение');
        return;
      }
      const downloadBase = rec.slot !== undefined ? `${rec.title}_slot${rec.slot}` : rec.title;
      triggerSaveStateDownload(downloadBase, rec.snaBytes);
    },
    [showStatus]
  );

  const currentGameKey = resolveSaveStateGameKey(
    activeGameTitle,
    diskNames[0],
    machineId,
    activeGameKey
  );
  const visibleSaveStates = useMemo(
    () =>
      saveStates.filter((item) =>
        doesSaveStateMatchGame(item, {
          gameKey: currentGameKey,
          title: activeGameTitle ?? diskNames[0],
          machineId,
        })
      ),
    [saveStates, currentGameKey, activeGameTitle, diskNames, machineId]
  );

  const isVersionScoped = isReleaseScopedGameKey(activeGameKey);

  const handleTogglePause = useCallback(() => {
    unlockAudio();
    setPaused((p) => !p);
  }, [unlockAudio]);

  const handleToggleSound = useCallback(() => {
    const next = !settingsRef.current.soundEnabled;
    if (next) {
      beeperRef.current?.setMuted(false);
      beeperRef.current?.start();
    }
    setSettings((s) => ({ ...s, soundEnabled: next }));
  }, []);

  const handleOpenGames = useCallback(() => {
    unlockAudio();
    setCatalogLaunch((prev) => ({
      targetDrive: null,
      openNonce: prev.openNonce + 1,
      initialGame: null,
    }));
    setGamesOpen(true);
  }, [unlockAudio]);

  const handleOpenCatalogForDrive = useCallback(
    (drive: 0 | 1) => {
      unlockAudio();
      setCatalogLaunch((prev) => ({
        targetDrive: drive,
        openNonce: prev.openNonce + 1,
        initialGame: lastZxArtGame,
      }));
      setGamesOpen(true);
    },
    [unlockAudio, lastZxArtGame]
  );

  const handleCloseGames = useCallback(() => setGamesOpen(false), []);

  const handleSaveStateClick = useCallback(() => {
    void handleSaveState();
  }, [handleSaveState]);

  const handleCaptureScreenshot = useCallback(async () => {
    const speccy = spectrumRef.current;
    if (!speccy) return;
    if (!speccy.hasRenderedFrame) {
      speccy.renderFrame();
    }
    const blob = await captureBorderless720pPngBlob(speccy.frameBuffer);
    if (!blob) {
      showStatus('Не удалось создать скриншот');
      return;
    }
    const title = activeGameTitle ?? diskNames[0] ?? getMachineProfile(speccy.machineId).name;
    triggerScreenshotDownload(normalizeScreenshotFilename(title), blob);
    showStatus(`Скриншот ${SCREENSHOT_WIDTH}×${SCREENSHOT_HEIGHT} сохранён`);
  }, [activeGameTitle, diskNames, showStatus]);

  const handleCaptureScreenshotClick = useCallback(() => {
    void handleCaptureScreenshot();
  }, [handleCaptureScreenshot]);

  const handleOpenSaveStates = useCallback(() => {
    unlockAudio();
    setSaveStatesOpen(true);
  }, [unlockAudio]);

  const handleCloseSaveStates = useCallback(() => setSaveStatesOpen(false), []);

  const handleOpenSettings = useCallback(() => {
    unlockAudio();
    setSettingsOpen(true);
  }, [unlockAudio]);

  const handleCloseSettings = useCallback(() => setSettingsOpen(false), []);

  const handleSettingsChange = useCallback((patch: Partial<EmulatorSettings>) => {
    if (patch.soundEnabled) {
      beeperRef.current?.setMuted(false);
      beeperRef.current?.start();
    }
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleToggleKeyboardLayout = useCallback(() => {
    setSettings((prev) => ({
      ...prev,
      keyboardLayout: prev.keyboardLayout === 'ru' ? 'en' : 'ru',
    }));
  }, []);

  const handleLoadSaveStateVoid = useCallback(
    (id: string, zxArtGame?: ZxArtGameSummary | null) => {
      void handleLoadSaveState(id, zxArtGame);
    },
    [handleLoadSaveState]
  );

  const handleDeleteSaveStateVoid = useCallback(
    (id: string) => {
      void handleDeleteSaveState(id);
    },
    [handleDeleteSaveState]
  );

  const handleDownloadSaveStateVoid = useCallback(
    (id: string) => {
      void handleDownloadSaveState(id);
    },
    [handleDownloadSaveState]
  );

  const handleToggleFavorite = useCallback((game: ZxArtGameSummary) => {
    setFavorites((prev) => {
      const { favorites: next } = toggleFavoriteGame(prev, game);
      saveFavorites(next);
      return next;
    });
  }, []);

  const handleToggleFullscreen = useCallback(async () => {
    unlockAudio();
    const doc = document as Document & {
      webkitExitFullscreen?: () => Promise<void> | void;
      webkitFullscreenElement?: Element | null;
    };
    const fsElement = doc.fullscreenElement || doc.webkitFullscreenElement;
    if (fsElement) {
      try {
        if (doc.exitFullscreen) await doc.exitFullscreen();
        else if (doc.webkitExitFullscreen) await doc.webkitExitFullscreen();
      } catch {
        // Ignore and still clear fallback state below
      }
      wasNativeFsRef.current = false;
      setIsFullscreen(false);
      return;
    }

    if (isFullscreen) {
      setIsFullscreen(false);
      return;
    }

    const target = rootRef.current as (HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    }) | null;
    try {
      if (target?.requestFullscreen) {
        await target.requestFullscreen();
        wasNativeFsRef.current = true;
        setIsFullscreen(true);
        return;
      }
      if (target?.webkitRequestFullscreen) {
        await target.webkitRequestFullscreen();
        wasNativeFsRef.current = true;
        setIsFullscreen(true);
        return;
      }
    } catch {
      // Fall back to full-viewport layout inside iframe/iOS Safari
    }
    wasNativeFsRef.current = false;
    setIsFullscreen(true);
  }, [isFullscreen, unlockAudio]);

  const fullscreenOverlayMode: FullscreenOverlayMode = fullscreenOverlayHidden ? 'hidden' : padMode;

  const handleChangeFullscreenOverlayMode = useCallback((mode: FullscreenOverlayMode) => {
    if (mode === 'hidden') {
      setFullscreenOverlayHidden(true);
      setCustomEditMode(false);
      setCustomSelection(null);
    } else {
      setFullscreenOverlayHidden(false);
      setPadMode(mode);
      if (mode !== 'custom') {
        setCustomEditMode(false);
        setCustomSelection(null);
      }
    }
  }, []);

  const handleChangePadMode = useCallback((nextMode: PadMode) => {
    setPadMode(nextMode);
    setFullscreenOverlayHidden(false);
    if (nextMode !== 'custom') {
      setCustomEditMode(false);
      setCustomSelection(null);
    }
  }, []);

  // ---- Custom Controls Profile CRUD & Input Handlers ----
  const activeCustomProfile = useMemo(
    () => getActiveProfile(customProfilesState),
    [customProfilesState]
  );

  const commitCustomProfiles = useCallback(
    (updater: (prev: CustomProfilesState) => CustomProfilesState) => {
      setCustomProfilesState((prev) => {
        const next = updater(prev);
        saveCustomProfiles(next);
        return next;
      });
    },
    []
  );

  const updateActiveCustomProfile = useCallback(
    (updater: (p: ReturnType<typeof getActiveProfile>) => ReturnType<typeof getActiveProfile>) => {
      commitCustomProfiles((prev) => updateActiveProfile(prev, updater));
    },
    [commitCustomProfiles]
  );

  const handleToggleCustomEdit = useCallback(() => {
    setFullscreenOverlayHidden(false);
    setPadMode('custom');
    setCustomEditMode((prev) => {
      if (prev) {
        setCustomSelection(null);
      }
      return !prev;
    });
  }, []);

  const handleSelectCustomProfile = useCallback(
    (profileId: string) => {
      commitCustomProfiles((prev) => ({ ...prev, activeProfileId: profileId }));
      setCustomSelection(null);
    },
    [commitCustomProfiles]
  );

  const handleCreateCustomProfile = useCallback(
    (name: string) => {
      commitCustomProfiles((prev) => createProfile(prev, name));
      setCustomSelection(null);
      showStatus(`Создан профиль «${name}»`);
    },
    [commitCustomProfiles, showStatus]
  );

  const handleRenameCustomProfile = useCallback(
    (name: string) => {
      commitCustomProfiles((prev) => renameProfile(prev, prev.activeProfileId, name));
    },
    [commitCustomProfiles]
  );

  const handleDeleteCustomProfile = useCallback(() => {
    commitCustomProfiles((prev) => deleteProfile(prev, prev.activeProfileId));
    setCustomSelection(null);
  }, [commitCustomProfiles]);

  const handleAddCustomButton = useCallback(() => {
    const newId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `btn_${crypto.randomUUID().slice(0, 8)}`
        : `btn_${Date.now().toString(36)}`;
    const count = activeCustomProfile.buttons.length;
    const xPct = clampPct(30 + ((count * 13) % 46), 8, 92);
    const yPct = clampPct(34 + ((count * 17) % 36), 12, 86);
    const nextBtn: CustomButtonConfig = {
      id: newId,
      target: { kind: 'key', id: 'SPACE' },
      xPct,
      yPct,
      size: 'md',
    };
    updateActiveCustomProfile((p) => ({ ...p, buttons: [...p.buttons, nextBtn] }));
    setCustomSelection({ kind: 'button', id: newId });
    setCustomPickerContext({ kind: 'button', buttonId: newId });
  }, [activeCustomProfile.buttons.length, updateActiveCustomProfile]);

  const handleAddCustomMouseButton = useCallback(
    (button: 'left' | 'right') => {
      const newId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? `btn_${crypto.randomUUID().slice(0, 8)}`
          : `btn_${Date.now().toString(36)}`;
      const count = activeCustomProfile.buttons.length;
      const xPct = clampPct(30 + ((count * 13) % 46), 8, 92);
      const yPct = clampPct(34 + ((count * 17) % 36), 12, 86);
      const nextBtn: CustomButtonConfig = {
        id: newId,
        target: { kind: 'mouse', button },
        xPct,
        yPct,
        size: 'md',
      };
      updateActiveCustomProfile((p) => ({ ...p, buttons: [...p.buttons, nextBtn] }));
      setCustomSelection({ kind: 'button', id: newId });
    },
    [activeCustomProfile.buttons.length, updateActiveCustomProfile]
  );

  const handleAddCustomStick = useCallback(() => {
    updateActiveCustomProfile((p) =>
      p.stick ? p : { ...p, stick: createDefaultStickConfig() }
    );
    setCustomSelection({ kind: 'stick' });
  }, [updateActiveCustomProfile]);

  const handleDeleteSelectedCustom = useCallback(() => {
    if (!customSelection) return;
    if (customSelection.kind === 'button') {
      const targetId = customSelection.id;
      updateActiveCustomProfile((p) => ({
        ...p,
        buttons: p.buttons.filter((b) => b.id !== targetId),
      }));
    } else if (customSelection.kind === 'stick') {
      updateActiveCustomProfile((p) => ({ ...p, stick: null }));
    }
    setCustomSelection(null);
  }, [customSelection, updateActiveCustomProfile]);

  const handleChangeSelectedCustomSize = useCallback(
    (size: ControlButtonSize) => {
      if (!customSelection) return;
      if (customSelection.kind === 'button') {
        const targetId = customSelection.id;
        updateActiveCustomProfile((p) => ({
          ...p,
          buttons: p.buttons.map((b) => (b.id === targetId ? { ...b, size } : b)),
        }));
      } else if (customSelection.kind === 'stick') {
        updateActiveCustomProfile((p) =>
          p.stick ? { ...p, stick: { ...p.stick, size } } : p
        );
      }
    },
    [customSelection, updateActiveCustomProfile]
  );

  const handleMoveCustomButton = useCallback(
    (buttonId: string, xPct: number, yPct: number) => {
      updateActiveCustomProfile((p) => ({
        ...p,
        buttons: p.buttons.map((b) => (b.id === buttonId ? { ...b, xPct, yPct } : b)),
      }));
    },
    [updateActiveCustomProfile]
  );

  const handleMoveCustomStick = useCallback(
    (xPct: number, yPct: number) => {
      updateActiveCustomProfile((p) =>
        p.stick ? { ...p, stick: { ...p.stick, xPct, yPct } } : p
      );
    },
    [updateActiveCustomProfile]
  );

  const handleCustomKeyEvent = useCallback((id: string, down: boolean) => {
    spectrumRef.current?.keyboard.setCustomKey(id, down);
  }, []);

  const handleCustomJoystickChange = useCallback((patch: JoyStatePatch) => {
    let next = customJoyMaskRef.current;
    if (patch.right !== undefined) next = patch.right ? (next | (1 << 0)) : (next & ~(1 << 0));
    if (patch.left !== undefined) next = patch.left ? (next | (1 << 1)) : (next & ~(1 << 1));
    if (patch.down !== undefined) next = patch.down ? (next | (1 << 2)) : (next & ~(1 << 2));
    if (patch.up !== undefined) next = patch.up ? (next | (1 << 3)) : (next & ~(1 << 3));
    if (patch.fire !== undefined) next = patch.fire ? (next | (1 << 4)) : (next & ~(1 << 4));
    if (next !== customJoyMaskRef.current) {
      customJoyMaskRef.current = next;
      spectrumRef.current?.keyboard.setCustomJoystickMask(next);
    }
  }, []);

  const handleCustomMouseMove = useCallback((dx: number, dy: number) => {
    spectrumRef.current?.keyboard.moveKempstonMouse(dx, dy);
  }, []);

  const handleCustomMouseButton = useCallback((left?: boolean, right?: boolean) => {
    const kb = spectrumRef.current?.keyboard;
    if (!kb) return;
    if (left !== undefined) kb.setKempstonMouseButton(0, left);
    if (right !== undefined) kb.setKempstonMouseButton(1, right);
  }, []);

  const handleOpenButtonPicker = useCallback((buttonId: string) => {
    setCustomPickerContext({ kind: 'button', buttonId });
  }, []);

  const handleOpenStickDirPicker = useCallback((dir: StickDirection) => {
    setCustomPickerContext({ kind: 'stickDir', dir });
  }, []);

  const handleDoneCustomEdit = useCallback(() => {
    setCustomEditMode(false);
    setCustomEditDragging(false);
    setCustomSelection(null);
  }, []);

  const handleToggleFullscreenDock = useCallback(() => {
    setFullscreenToolbarDock((prev) => (prev === 'top' ? 'bottom' : 'top'));
  }, []);

  // ---- Physical Gamepad Calibration Handlers ----
  const handleOpenGamepadCalibration = useCallback(() => {
    setSettingsOpen(false);
    setCalibrationOpen(true);
  }, []);

  const handleSaveGamepadCalibration = useCallback(
    (profile: GamepadCalibrationProfile) => {
      saveGamepadCalibration(profile);
      setGamepadCalibration(profile);
      gamepadTrackerRef.current?.setCalibration(profile);
      showStatus('Калибровка геймпада сохранена');
    },
    [showStatus]
  );

  const handleResetGamepadCalibration = useCallback(() => {
    clearGamepadCalibration();
    setGamepadCalibration(null);
    gamepadTrackerRef.current?.setCalibration(null);
    showStatus('Настройки геймпада сброшены');
  }, [showStatus]);

  const showKeyboard =
    settings.keyboardMode === 'show' ||
    (settings.keyboardMode === 'auto' && isTouchEnv);

  const showCustomEditorToolbar = customEditMode && padMode === 'custom';

  const customEditToolbarNode = showCustomEditorToolbar ? (
    <CustomEditToolbar
      profilesState={customProfilesState}
      activeProfile={activeCustomProfile}
      selection={customSelection}
      fullscreenOverlay={isFullscreen}
      fullscreenDock={fullscreenToolbarDock}
      onToggleFullscreenDock={handleToggleFullscreenDock}
      onSelectProfile={handleSelectCustomProfile}
      onCreateProfile={handleCreateCustomProfile}
      onRenameProfile={handleRenameCustomProfile}
      onDeleteProfile={handleDeleteCustomProfile}
      onAddButton={handleAddCustomButton}
      onAddMouseButton={handleAddCustomMouseButton}
      onAddStick={handleAddCustomStick}
      onDeleteSelected={handleDeleteSelectedCustom}
      onOpenButtonPicker={handleOpenButtonPicker}
      onOpenStickDirPicker={handleOpenStickDirPicker}
      onChangeSelectedSize={handleChangeSelectedCustomSize}
      onDone={handleDoneCustomEdit}
    />
  ) : null;

  const pickerButton =
    customPickerContext?.kind === 'button'
      ? activeCustomProfile.buttons.find((b) => b.id === customPickerContext.buttonId) ?? null
      : null;

  const pickerStickTarget =
    customPickerContext?.kind === 'stickDir' && activeCustomProfile.stick
      ? activeCustomProfile.stick[customPickerContext.dir]
      : null;

  return (
    <main
      ref={rootRef}
      onPointerDownCapture={unlockAudio}
      className={
        isFullscreen
          ? 'h-dvh w-screen overflow-hidden bg-black flex flex-row'
          : 'h-dvh w-screen overflow-hidden bg-[#0e0f12] flex flex-col'
      }
      data-testid="emulator-root"
      data-fullscreen={isFullscreen ? 'true' : 'false'}
      data-keyboard-visible={showKeyboard ? 'true' : 'false'}
      data-machine-id={machineId}
    >
      <TopBar
        paused={paused}
        soundEnabled={settings.soundEnabled}
        machineId={machineId}
        activeGameTitle={activeGameTitle}
        diskNames={diskNames}
        driveReading={driveReading}
        savedDisks={savedDisks}
        sessionDiskHistory={sessionDiskHistory}
        isFullscreen={isFullscreen}
        fullscreenOverlayMode={fullscreenOverlayMode}
        customEditMode={customEditMode}
        onToggleFullscreen={handleToggleFullscreen}
        onChangeFullscreenOverlayMode={handleChangeFullscreenOverlayMode}
        onToggleCustomEditMode={handleToggleCustomEdit}
        onSelectMachine={handleSelectMachine}
        onInsertDisk={handleInsertDisk}
        onInsertBlankDisk={handleInsertBlankDisk}
        onSelectHistoryDisk={handleSelectHistoryDisk}
        onMountSavedDisk={handleMountSavedDisk}
        onRenameSavedDisk={handleRenameSavedDisk}
        onDownloadSavedDisk={handleDownloadSavedDisk}
        onDeleteSavedDisk={handleDeleteSavedDisk}
        onEjectDisk={handleEjectDisk}
        onTogglePause={handleTogglePause}
        onToggleSound={handleToggleSound}
        onReset={handleReset}
        onOpenGames={handleOpenGames}
        onOpenCatalogForDrive={handleOpenCatalogForDrive}
        selectedSaveSlot={selectedSaveSlot}
        onSaveState={handleSaveStateClick}
        onCaptureScreenshot={handleCaptureScreenshotClick}
        onOpenSaveStates={handleOpenSaveStates}
        onOpenSettings={handleOpenSettings}
      />

      <div
        className={
          isFullscreen
            ? 'relative flex-1 min-w-0 h-full bg-black overflow-hidden flex flex-col'
            : 'flex-1 min-h-0 w-full flex flex-col overflow-hidden'
        }
        style={!isFullscreen && !isTouchEnv ? CONTROL_BG_STYLE : undefined}
      >
        <div
          className={
            !isFullscreen && showKeyboard
              ? 'relative flex-none sm:flex-1 min-h-0 w-full overflow-hidden flex flex-col'
              : 'relative flex-1 min-h-0 w-full overflow-hidden flex flex-col'
          }
        >
          <SpectrumScreen
            canvasRef={canvasRef}
            keyboard={spectrumRef.current.keyboard}
            scanlines={settings.scanlines}
            borderMode={settings.borderMode}
            screenScale={settings.screenScale}
            paused={paused}
            modalOpen={anyModalOpen}
            showKeyboard={showKeyboard}
            fullscreen={isFullscreen}
            statusBanner={statusBanner}
            onUnlockAudio={unlockAudio}
          />

          {isFullscreen && !fullscreenOverlayHidden && (
            <div className="absolute inset-0 z-20 pointer-events-none">
              {padMode === 'custom' ? (
                <CustomControlsOverlay
                  profile={activeCustomProfile}
                  editMode={customEditMode}
                  selection={customSelection}
                  fullscreenOverlay
                  onSelect={setCustomSelection}
                  onOpenButtonPicker={handleOpenButtonPicker}
                  onMoveButton={handleMoveCustomButton}
                  onMoveStick={handleMoveCustomStick}
                  onKeyEvent={handleCustomKeyEvent}
                  onJoystickChange={handleCustomJoystickChange}
                  onMouseMove={handleCustomMouseMove}
                  onMouseButton={handleCustomMouseButton}
                  onUserInteract={unlockAudio}
                  onEditDraggingChange={setCustomEditDragging}
                />
              ) : (
                <SpectrumKeyboard
                  keyboard={spectrumRef.current.keyboard}
                  onUnlockAudio={unlockAudio}
                  fullscreenOverlay
                  padMode={padMode}
                  onChangePadMode={handleChangePadMode}
                  activeGameKey={activeGameKey ?? activeGameTitle ?? diskNames[0] ?? null}
                  fallbackGameKey={isVersionScoped ? null : (activeGameTitle ?? diskNames[0] ?? null)}
                  activeGameLabel={activeGameTitle ?? diskNames[0] ?? null}
                  joystickMode={settings.joystickMode}
                  keyboardLayout={settings.keyboardLayout}
                  onToggleKeyboardLayout={handleToggleKeyboardLayout}
                />
              )}
            </div>
          )}

          {customEditToolbarNode && (
            <div
              className={
                isFullscreen
                  ? `absolute ${fullscreenToolbarDock === 'bottom' ? 'bottom-0' : 'top-0'} inset-x-0 z-30 shadow-2xl transition-opacity duration-150 ${
                      customEditDragging ? 'opacity-20 pointer-events-none' : 'pointer-events-auto'
                    }`
                  : 'absolute bottom-0 inset-x-0 z-30 pointer-events-none px-1.5 flex justify-center'
              }
            >
              {isFullscreen ? (
                customEditToolbarNode
              ) : (
                <div className="w-full max-w-4xl pointer-events-auto rounded-t-xl overflow-hidden border border-b-0 border-white/15 shadow-2xl">
                  {customEditToolbarNode}
                </div>
              )}
            </div>
          )}
        </div>

        {!isFullscreen && showKeyboard && (
          <SpectrumKeyboard
            keyboard={spectrumRef.current.keyboard}
            onUnlockAudio={unlockAudio}
            transparentBackground={!isTouchEnv}
            padMode={padMode}
            onChangePadMode={handleChangePadMode}
            customEditMode={customEditMode}
            onToggleCustomEditMode={handleToggleCustomEdit}
            customControlContent={
              <CustomControlsOverlay
                profile={activeCustomProfile}
                editMode={customEditMode}
                selection={customSelection}
                onSelect={setCustomSelection}
                onOpenButtonPicker={handleOpenButtonPicker}
                onMoveButton={handleMoveCustomButton}
                onMoveStick={handleMoveCustomStick}
                onKeyEvent={handleCustomKeyEvent}
                onJoystickChange={handleCustomJoystickChange}
                onMouseMove={handleCustomMouseMove}
                onMouseButton={handleCustomMouseButton}
                onUserInteract={unlockAudio}
              />
            }
            activeGameKey={activeGameKey ?? activeGameTitle ?? diskNames[0] ?? null}
            fallbackGameKey={isVersionScoped ? null : (activeGameTitle ?? diskNames[0] ?? null)}
            activeGameLabel={activeGameTitle ?? diskNames[0] ?? null}
            joystickMode={settings.joystickMode}
            keyboardLayout={settings.keyboardLayout}
            onToggleKeyboardLayout={handleToggleKeyboardLayout}
          />
        )}
      </div>

      <GamesModal
        open={gamesOpen}
        targetDrive={catalogLaunch.targetDrive}
        openNonce={catalogLaunch.openNonce}
        initialZxArtGame={catalogLaunch.initialGame}
        currentMachineId={machineId}
        saveStates={saveStates}
        favorites={favorites}
        onToggleFavorite={handleToggleFavorite}
        onClose={handleCloseGames}
        onSelectBuiltin={handleSelectBuiltin}
        onLoadFile={handleLoadFile}
        onInsertDiskFile={handleInsertDiskFromCatalog}
        onLoadSaveState={handleLoadSaveStateVoid}
        onDeleteSaveState={handleDeleteSaveStateVoid}
      />

      <SaveStatesModal
        open={saveStatesOpen}
        saveStates={visibleSaveStates}
        allSaveStates={saveStates}
        selectedSlot={selectedSaveSlot}
        activeGameLabel={activeGameTitle ?? diskNames[0] ?? null}
        isVersionScoped={isVersionScoped}
        onSelectSlot={handleSelectSaveSlot}
        onClose={handleCloseSaveStates}
        onLoadSaveState={handleLoadSaveStateVoid}
        onDownloadSaveState={handleDownloadSaveStateVoid}
        onDeleteSaveState={handleDeleteSaveStateVoid}
      />

      <SettingsModal
        open={settingsOpen}
        settings={settings}
        gamepadCalibration={gamepadCalibration}
        onOpenGamepadCalibration={handleOpenGamepadCalibration}
        onResetGamepadCalibration={handleResetGamepadCalibration}
        onChange={handleSettingsChange}
        onClose={handleCloseSettings}
      />

      <GamepadCalibrationModal
        open={calibrationOpen}
        overlayOnly={isFullscreen}
        existingCalibration={gamepadCalibration}
        onSave={handleSaveGamepadCalibration}
        onResetToDefault={handleResetGamepadCalibration}
        onClose={() => setCalibrationOpen(false)}
      />

      {pickerButton && (
        <SpectrumKeyPicker
          title={`Кнопка: ${getTargetDisplayLabel(pickerButton.target, pickerButton.label)}`}
          currentTarget={pickerButton.target}
          showSizeSelector
          currentSize={pickerButton.size}
          onChangeSize={(size) =>
            updateActiveCustomProfile((p) => ({
              ...p,
              buttons: p.buttons.map((b) =>
                b.id === pickerButton.id ? { ...b, size } : b
              ),
            }))
          }
          keyboardLayout={settings.keyboardLayout}
          onSelectTarget={(target: ControlTarget) =>
            updateActiveCustomProfile((p) => ({
              ...p,
              buttons: p.buttons.map((b) =>
                b.id === pickerButton.id ? { ...b, target, label: undefined } : b
              ),
            }))
          }
          onClose={() => setCustomPickerContext(null)}
        />
      )}

      {customPickerContext?.kind === 'stickDir' && pickerStickTarget && (
        <SpectrumKeyPicker
          title={STICK_DIR_TITLES[customPickerContext.dir]}
          currentTarget={pickerStickTarget}
          keyboardLayout={settings.keyboardLayout}
          onSelectTarget={(target: ControlTarget) => {
            const dir = customPickerContext.dir;
            updateActiveCustomProfile((p) =>
              p.stick ? { ...p, stick: { ...p.stick, [dir]: target } } : p
            );
          }}
          onClose={() => setCustomPickerContext(null)}
        />
      )}

      {diskArchivePicker && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="disk-archive-picker-title"
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDiskArchivePicker(null);
          }}
        >
          <div className="w-full sm:max-w-md bg-[#181a20] border-t sm:border border-white/12 rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85dvh]">
            <div className="flex items-center justify-between px-4 py-3.5 border-b border-white/10">
              <h2 id="disk-archive-picker-title" className="text-sm font-bold text-zinc-100 truncate">
                Дисковод {diskArchivePicker.drive === 0 ? 'A' : 'B'}: {diskArchivePicker.archiveName}
              </h2>
              <button
                type="button"
                onClick={() => setDiskArchivePicker(null)}
                aria-label="Закрыть"
                className="px-2.5 h-8 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-300 cursor-pointer"
              >
                Отмена
              </button>
            </div>
            <div className="p-4 space-y-1.5 overflow-y-auto">
              {diskArchivePicker.files.map((entry) => (
                <button
                  key={entry.path}
                  type="button"
                  onClick={() => {
                    try {
                      mountExtractedDisk(diskArchivePicker.drive, entry.name, entry.bytes);
                      setDiskArchivePicker(null);
                    } catch (err) {
                      showStatus(err instanceof Error ? err.message : 'Ошибка образа дискеты');
                    }
                  }}
                  className="w-full rounded-xl bg-zinc-900/80 hover:bg-zinc-800 border border-white/10 px-3 py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer"
                >
                  <span className="text-sm font-semibold text-zinc-100 truncate">{entry.name}</span>
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold shrink-0 bg-zinc-800 text-zinc-300 border border-white/10">
                    {getFormatBadge(entry.name)}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
