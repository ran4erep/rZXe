export function triggerHaptic(ms = 10): void {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  try {
    navigator.vibrate(ms);
  } catch {
    // Ignore if blocked before user gesture
  }
}
