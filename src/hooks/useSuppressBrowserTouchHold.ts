import { RefObject, useEffect } from 'react';

const NATIVE_INTERACTION_SELECTOR =
  'input, textarea, select, [role="toolbar"], [role="listbox"], [role="option"], [data-native-tap="true"]';

/**
 * Attaches native non-passive touchstart / contextmenu / selectstart listeners
 * so Android Chrome & mobile Safari do NOT start their built-in long-press
 * haptic feedback, text selection, or context menu timers when holding a button,
 * while Pointer Events (pointerdown/move/up/cancel) continue firing normally
 * and native toolbar/form/select taps retain click & focus behavior.
 */
export function useSuppressBrowserTouchHold(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const preventTouchHold = (e: Event) => {
      if (e.type === 'touchstart') {
        const target = e.target as Element | null;
        if (target && target.closest(NATIVE_INTERACTION_SELECTOR)) {
          return;
        }
      }
      if (e.cancelable) e.preventDefault();
    };

    const preventMenuOrSelect = (e: Event) => {
      const target = e.target as Element | null;
      if (target && target.closest('input, textarea')) {
        return;
      }
      if (e.cancelable) e.preventDefault();
    };

    el.addEventListener('touchstart', preventTouchHold, { passive: false });
    el.addEventListener('contextmenu', preventMenuOrSelect, { passive: false });
    el.addEventListener('selectstart', preventMenuOrSelect, { passive: false });
    el.addEventListener('dragstart', preventMenuOrSelect, { passive: false });

    return () => {
      el.removeEventListener('touchstart', preventTouchHold);
      el.removeEventListener('contextmenu', preventMenuOrSelect);
      el.removeEventListener('selectstart', preventMenuOrSelect);
      el.removeEventListener('dragstart', preventMenuOrSelect);
    };
  }, [ref]);
}
