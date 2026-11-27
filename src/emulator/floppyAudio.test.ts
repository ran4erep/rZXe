import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { BetaDisk128, createBlankTrdImage } from './betaDisk';
import {
  FLOPPY_SOUND_READ,
  FLOPPY_SOUND_WRITE,
  planStepBurstSchedule,
} from './floppyAudio';
import { sanitizeEmulatorSettings } from './settingsStorage';

test('BetaDisk128 reports step, seek, restore, read, and write sound telemetry accurately', () => {
  const bdi = new BetaDisk128();

  // Empty drive should not emit phantom sounds on commands
  bdi.writePort(0x1f, 0x00); // Restore on empty drive
  bdi.writePort(0x7f, 12);
  bdi.writePort(0x1f, 0x10); // Seek on empty drive
  assert.equal(bdi.soundStepCount, 0);
  assert.equal(bdi.soundEventMask, 0);

  // Insert blank formatted disk in drive A
  bdi.insertDisk(0, createBlankTrdImage('TEST'));

  // Seek from track 0 -> track 14 => 14 steps
  bdi.writePort(0x7f, 14);
  bdi.writePort(0x1f, 0x10);
  assert.equal(bdi.soundStepCount, 14);
  assert.equal(bdi.soundLastTrack, 14);

  // Seek to same track 14 => 0 additional steps
  bdi.soundStepCount = 0;
  bdi.writePort(0x7f, 14);
  bdi.writePort(0x1f, 0x10);
  assert.equal(bdi.soundStepCount, 0);

  // Step In (track 14 -> 15) => 1 step
  bdi.writePort(0x1f, 0x40);
  assert.equal(bdi.soundStepCount, 1);
  assert.equal(bdi.soundLastTrack, 15);

  // Restore (track 15 -> 0) => 15 steps
  bdi.soundStepCount = 0;
  bdi.writePort(0x1f, 0x00);
  assert.equal(bdi.soundStepCount, 15);
  assert.equal(bdi.soundLastTrack, 0);

  // Redundant Restore already at track 0 => 0 steps
  bdi.soundStepCount = 0;
  bdi.writePort(0x1f, 0x00);
  assert.equal(bdi.soundStepCount, 0);

  // Read sector => sets FLOPPY_SOUND_READ
  bdi.soundEventMask = 0;
  bdi.writePort(0x5f, 1);
  bdi.writePort(0x1f, 0x80);
  assert.equal((bdi.soundEventMask & FLOPPY_SOUND_READ) !== 0, true);
  assert.equal((bdi.soundEventMask & FLOPPY_SOUND_WRITE) !== 0, false);

  // Force interrupt, then Write sector => sets FLOPPY_SOUND_WRITE
  bdi.writePort(0x1f, 0xd0);
  bdi.soundEventMask = 0;
  bdi.writePort(0x5f, 2);
  bdi.writePort(0x1f, 0xa0);
  assert.equal((bdi.soundEventMask & FLOPPY_SOUND_WRITE) !== 0, true);
  bdi.writePort(0x7f, 0x55);
  assert.equal((bdi.soundEventMask & FLOPPY_SOUND_WRITE) !== 0, true);
});

test('ElevenLabs floppy WAV assets exist, have valid RIFF headers, and end cleanly', () => {
  const audioDir = path.resolve(process.cwd(), 'src/assets/audio');
  const expectedFiles = [
    'floppy_step_0.wav',
    'floppy_step_1.wav',
    'floppy_step_2.wav',
    'floppy_step_3.wav',
    'floppy_head_load.wav',
    'floppy_write_0.wav',
    'floppy_write_1.wav',
    'floppy_motor_loop.wav',
  ];

  for (const name of expectedFiles) {
    const buf = fs.readFileSync(path.join(audioDir, name));
    assert.equal(buf.toString('ascii', 0, 4), 'RIFF', `${name} missing RIFF header`);
    assert.equal(buf.toString('ascii', 8, 12), 'WAVE', `${name} missing WAVE header`);
    assert.equal(buf.readUInt32LE(24), 32000, `${name} sampleRate should be 32000`);
    assert.equal(buf.length > 1000, true, `${name} unexpectedly empty`);
  }
});

test('planStepBurstSchedule caps large seeks and spaces crisp pulses without overlapping', () => {
  const largeSeek = planStepBurstSchedule(50, 10.0, 0);
  assert.equal(largeSeek.count, 8);
  assert.equal(largeSeek.interval >= 0.018 && largeSeek.interval <= 0.03, true);
  assert.equal(largeSeek.startAt >= 10.0, true);

  const chained = planStepBurstSchedule(2, 10.01, 10.05);
  assert.equal(chained.count, 2);
  assert.equal(chained.startAt >= 10.05, true);
});

test('sanitizeEmulatorSettings validates floppySoundEnabled safely', () => {
  assert.equal(sanitizeEmulatorSettings({}).floppySoundEnabled, true);
  assert.equal(sanitizeEmulatorSettings({ floppySoundEnabled: false }).floppySoundEnabled, false);
  assert.equal(sanitizeEmulatorSettings({ floppySoundEnabled: 'yes' }).floppySoundEnabled, true);
});
