// Low-CPU Mechanical Floppy Drive Audio Player (ElevenLabs pre-baked WAV samples)
// Decodes tiny static WAV buffers ONCE per AudioContext; runtime playback spawns only
// short native AudioBufferSourceNodes during actual disk I/O (0.00% CPU when idle).

export const FLOPPY_SOUND_READ = 1 << 0;
export const FLOPPY_SOUND_WRITE = 1 << 1;

const MOTOR_TARGET_GAIN = 0.34;
const MOTOR_SPINUP_GAIN_S = 0.18;
const MOTOR_SPINUP_PITCH_S = 0.24;
const MOTOR_HOLD_S = 0.28;
const MOTOR_COAST_MID_S = 0.60;
const MOTOR_COAST_END_S = 0.94;
const MOTOR_CLEANUP_MS = 1040;
const HEAD_UNLOAD_DELAY_MS = 240;

export interface FloppyAudioAssets {
  steps: readonly string[];
  headLoad: string;
  writes: readonly string[];
  motorLoop: string;
}

export interface StepBurstPlan {
  count: number;
  interval: number;
  startAt: number;
}

/**
 * Caps and spaces stepper bursts cleanly so large seeks produce an authentic crisp
 * mechanical "trrrr" without overlapping samples or spawning excessive AudioNodes.
 */
export function planStepBurstSchedule(
  stepCount: number,
  now: number,
  nextFreeSlot: number
): StepBurstPlan {
  if (stepCount <= 0) {
    return { count: 0, interval: 0.022, startAt: now };
  }
  const count = stepCount > 8 ? 8 : stepCount;
  const interval = count > 4 ? 0.021 : 0.025;
  const minStart = now + 0.001;
  const startAt =
    nextFreeSlot > minStart ? Math.min(now + 0.09, nextFreeSlot) : minStart;
  return { count, interval, startAt };
}

function holdAndCancelParam(param: AudioParam, now: number, minVal = 0): number {
  const paramWithHold = param as AudioParam & {
    cancelAndHoldAtTime?: (cancelTime: number) => AudioParam;
  };
  if (typeof paramWithHold.cancelAndHoldAtTime === 'function') {
    paramWithHold.cancelAndHoldAtTime(now);
    const held = Math.max(minVal, param.value);
    param.setValueAtTime(held, now);
    return held;
  }
  const cur = Math.max(minVal, param.value);
  param.cancelScheduledValues(now);
  param.setValueAtTime(cur, now);
  return cur;
}

async function fetchAndDecodeAudio(
  ctx: AudioContext,
  url: string
): Promise<AudioBuffer | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const raw = await res.arrayBuffer();
    if (ctx.state === 'closed') return null;
    return await ctx.decodeAudioData(raw);
  } catch {
    return null;
  }
}

export class FloppyAudioEngine {
  private readonly assets: FloppyAudioAssets;
  private boundCtx: AudioContext | null = null;
  private busGain: GainNode | null = null;
  private motorGain: GainNode | null = null;
  private motorSource: AudioBufferSourceNode | null = null;
  private motorStopTimer: number | null = null;
  private headUnloadTimer: number | null = null;

  private loading = false;
  private loaded = false;
  private loadSeq = 0;

  private stepBuffers: AudioBuffer[] = [];
  private headLoadBuffer: AudioBuffer | null = null;
  private writeBuffers: AudioBuffer[] = [];
  private motorBuffer: AudioBuffer | null = null;

  private pendingSteps = 0;
  private pendingMask = 0;
  private pendingTrack = 0;

  private stepVariantCursor = 0;
  private writeVariantCursor = 0;
  private nextStepSlot = 0;
  private lastWriteTickTime = 0;

  constructor(assets: FloppyAudioAssets) {
    this.assets = assets;
  }

  private ensureGraph(ctx: AudioContext, destination: AudioNode): void {
    if (this.boundCtx === ctx && this.busGain) return;

    this.stop();
    this.loadSeq++;
    this.boundCtx = ctx;
    this.loading = false;
    this.loaded = false;
    this.stepBuffers = [];
    this.headLoadBuffer = null;
    this.writeBuffers = [];
    this.motorBuffer = null;

    const bus = ctx.createGain();
    bus.gain.value = 0.72;
    bus.connect(destination);
    this.busGain = bus;

    const mGain = ctx.createGain();
    mGain.gain.value = 0;
    mGain.connect(bus);
    this.motorGain = mGain;
  }

  private startDecode(ctx: AudioContext, destination: AudioNode): void {
    this.ensureGraph(ctx, destination);
    if (this.loaded || this.loading) return;

    this.loading = true;
    const seq = this.loadSeq;

    void (async () => {
      const [steps, headLoad, writes, motorLoop] = await Promise.all([
        Promise.all(this.assets.steps.map((u) => fetchAndDecodeAudio(ctx, u))),
        fetchAndDecodeAudio(ctx, this.assets.headLoad),
        Promise.all(this.assets.writes.map((u) => fetchAndDecodeAudio(ctx, u))),
        fetchAndDecodeAudio(ctx, this.assets.motorLoop),
      ]);

      if (seq !== this.loadSeq || this.boundCtx !== ctx || ctx.state === 'closed') {
        return;
      }

      this.stepBuffers = steps.filter((b): b is AudioBuffer => b !== null);
      this.headLoadBuffer = headLoad;
      this.writeBuffers = writes.filter((b): b is AudioBuffer => b !== null);
      this.motorBuffer = motorLoop;
      this.loading = false;
      this.loaded = true;

      if (this.pendingSteps > 0 || this.pendingMask !== 0) {
        const s = this.pendingSteps;
        const m = this.pendingMask;
        const t = this.pendingTrack;
        this.pendingSteps = 0;
        this.pendingMask = 0;
        this.playActivity(ctx, s, m, t);
      }
    })();
  }

  public preload(ctx: AudioContext, destination: AudioNode): void {
    this.startDecode(ctx, destination);
  }

  private clearTimers(): void {
    if (typeof window === 'undefined') return;
    if (this.motorStopTimer !== null) {
      window.clearTimeout(this.motorStopTimer);
      this.motorStopTimer = null;
    }
    if (this.headUnloadTimer !== null) {
      window.clearTimeout(this.headUnloadTimer);
      this.headUnloadTimer = null;
    }
  }

  private playOneShot(
    ctx: AudioContext,
    buffer: AudioBuffer,
    when: number,
    playbackRate = 1,
    level = 1
  ): void {
    if (!this.busGain) return;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    if (playbackRate !== 1) {
      src.playbackRate.value = playbackRate;
    }
    if (level !== 1) {
      const g = ctx.createGain();
      g.gain.value = level;
      src.connect(g);
      g.connect(this.busGain);
    } else {
      src.connect(this.busGain);
    }
    src.start(when);
  }

  private kickMotor(ctx: AudioContext, now: number): boolean {
    if (!this.motorGain || !this.motorBuffer) return false;

    let spunUpFromIdle = false;
    if (!this.motorSource) {
      const src = ctx.createBufferSource();
      src.buffer = this.motorBuffer;
      src.loop = true;
      src.connect(this.motorGain);
      src.start(now);
      this.motorSource = src;
      spunUpFromIdle = true;
    }

    const src = this.motorSource;
    const g = this.motorGain.gain;
    const rate = src.playbackRate;

    if (spunUpFromIdle) {
      // Natural spindle motor spin-up from rest to 300 RPM
      g.cancelScheduledValues(now);
      g.setValueAtTime(0.0001, now);
      g.linearRampToValueAtTime(MOTOR_TARGET_GAIN, now + MOTOR_SPINUP_GAIN_S);

      rate.cancelScheduledValues(now);
      rate.setValueAtTime(0.46, now);
      rate.exponentialRampToValueAtTime(1.0, now + MOTOR_SPINUP_PITCH_S);
    } else {
      // Smoothly re-engage / accelerate if drive was coasting down
      holdAndCancelParam(g, now, 0.0001);
      g.linearRampToValueAtTime(MOTOR_TARGET_GAIN, now + 0.055);

      const curRate = holdAndCancelParam(rate, now, 0.36);
      if (curRate < 0.995) {
        rate.exponentialRampToValueAtTime(1.0, now + 0.09);
      }
    }

    // Hold full RPM briefly after last I/O, then coast smoothly to 0 RPM & silence
    const holdUntil = now + MOTOR_HOLD_S;
    g.setValueAtTime(MOTOR_TARGET_GAIN, holdUntil);
    g.exponentialRampToValueAtTime(0.07, now + MOTOR_COAST_MID_S);
    g.linearRampToValueAtTime(0, now + MOTOR_COAST_END_S);

    rate.setValueAtTime(1.0, holdUntil);
    rate.exponentialRampToValueAtTime(0.36, now + MOTOR_COAST_END_S);

    this.clearTimers();
    if (typeof window !== 'undefined') {
      // Soft head-unload / disengage click once I/O pauses and motor starts coasting
      this.headUnloadTimer = window.setTimeout(() => {
        this.headUnloadTimer = null;
        if (
          this.boundCtx === ctx &&
          ctx.state === 'running' &&
          this.headLoadBuffer &&
          this.motorSource === src
        ) {
          this.playOneShot(ctx, this.headLoadBuffer, ctx.currentTime + 0.002, 0.84, 0.38);
        }
      }, HEAD_UNLOAD_DELAY_MS);

      // Stop and detach source ONLY after gain has faded cleanly to 0
      this.motorStopTimer = window.setTimeout(() => {
        this.motorStopTimer = null;
        if (this.motorSource === src) {
          try {
            src.stop();
            src.disconnect();
          } catch {
            // Ignore already-stopped source
          }
          this.motorSource = null;
        }
      }, MOTOR_CLEANUP_MS);
    }

    return spunUpFromIdle;
  }

  private playActivity(
    ctx: AudioContext,
    stepCount: number,
    eventMask: number,
    track: number
  ): void {
    const now = ctx.currentTime;
    const spunUpFromIdle = this.kickMotor(ctx, now);

    // Mechanical head-load snap slightly after spindle starts spinning up
    if (
      spunUpFromIdle &&
      (eventMask & (FLOPPY_SOUND_READ | FLOPPY_SOUND_WRITE)) !== 0 &&
      this.headLoadBuffer
    ) {
      this.playOneShot(ctx, this.headLoadBuffer, now + 0.045, 1, 0.7);
    }

    // Stepper motor clicks / rapid seek chatter
    if (stepCount > 0 && this.stepBuffers.length > 0) {
      const plan = planStepBurstSchedule(stepCount, now, this.nextStepSlot);
      const stepDelay = spunUpFromIdle ? 0.045 : 0;
      const clampedTrack = track < 0 ? 0 : track > 79 ? 79 : track;
      const trackPitch = 0.95 + (clampedTrack / 79) * 0.11;
      for (let i = 0; i < plan.count; i++) {
        const buf = this.stepBuffers[this.stepVariantCursor % this.stepBuffers.length];
        this.stepVariantCursor = (this.stepVariantCursor + 1) % this.stepBuffers.length;
        this.playOneShot(ctx, buf, plan.startAt + stepDelay + i * plan.interval, trackPitch, 0.95);
      }
      this.nextStepSlot = plan.startAt + stepDelay + plan.count * plan.interval;
    }

    // Sector write chatter
    if ((eventMask & FLOPPY_SOUND_WRITE) !== 0 && this.writeBuffers.length > 0) {
      if (now - this.lastWriteTickTime >= 0.075) {
        this.lastWriteTickTime = now;
        const buf = this.writeBuffers[this.writeVariantCursor % this.writeBuffers.length];
        this.writeVariantCursor = (this.writeVariantCursor + 1) % this.writeBuffers.length;
        this.playOneShot(ctx, buf, now + (spunUpFromIdle ? 0.05 : 0.004), 1, 0.85);
      }
    }
  }

  public trigger(
    ctx: AudioContext,
    destination: AudioNode,
    stepCount: number,
    eventMask: number,
    track: number
  ): void {
    if (stepCount <= 0 && eventMask === 0) return;
    this.startDecode(ctx, destination);

    if (!this.loaded) {
      this.pendingSteps += stepCount;
      this.pendingMask |= eventMask;
      this.pendingTrack = track;
      return;
    }

    this.playActivity(ctx, stepCount, eventMask, track);
  }

  public stop(): void {
    this.clearTimers();
    this.pendingSteps = 0;
    this.pendingMask = 0;
    this.nextStepSlot = 0;
    this.lastWriteTickTime = 0;

    if (this.motorSource) {
      try {
        this.motorSource.stop();
        this.motorSource.disconnect();
      } catch {
        // Ignore already stopped
      }
      this.motorSource = null;
    }

    if (this.motorGain && this.boundCtx && this.boundCtx.state !== 'closed') {
      try {
        const now = this.boundCtx.currentTime;
        this.motorGain.gain.cancelScheduledValues(now);
        this.motorGain.gain.setValueAtTime(0, now);
      } catch {
        // Ignore closed context
      }
    }
  }

  public destroy(): void {
    this.loadSeq++;
    this.stop();
    if (this.motorGain) {
      this.motorGain.disconnect();
      this.motorGain = null;
    }
    if (this.busGain) {
      this.busGain.disconnect();
      this.busGain = null;
    }
    this.stepBuffers = [];
    this.headLoadBuffer = null;
    this.writeBuffers = [];
    this.motorBuffer = null;
    this.loaded = false;
    this.loading = false;
    this.boundCtx = null;
  }
}
