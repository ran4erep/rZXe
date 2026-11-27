import step0Url from '../assets/audio/floppy_step_0.wav';
import step1Url from '../assets/audio/floppy_step_1.wav';
import step2Url from '../assets/audio/floppy_step_2.wav';
import step3Url from '../assets/audio/floppy_step_3.wav';
import headLoadUrl from '../assets/audio/floppy_head_load.wav';
import write0Url from '../assets/audio/floppy_write_0.wav';
import write1Url from '../assets/audio/floppy_write_1.wav';
import motorLoopUrl from '../assets/audio/floppy_motor_loop.wav';
import type { FloppyAudioAssets } from './floppyAudio';

export const FLOPPY_AUDIO_ASSETS: FloppyAudioAssets = {
  steps: [step0Url, step1Url, step2Url, step3Url],
  headLoad: headLoadUrl,
  writes: [write0Url, write1Url],
  motorLoop: motorLoopUrl,
};
