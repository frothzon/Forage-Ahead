import { Capacitor } from '@capacitor/core';

let cachedMobile: boolean | null = null;
let cachedWidth = -1;
let cachedNative: boolean | null = null;
let cachedCoarseQuery: MediaQueryList | null | undefined;

/**
 * Returns true when running on a native mobile platform or a touch-first coarse-pointer device.
 * Safe to call in headless/test environments where `window` may be undefined.
 * Cached by viewport width so hot-path callers never repeatedly invoke window.matchMedia().
 */
export function isMobileTouchDevice(): boolean {
  if (cachedNative === null) {
    try {
      cachedNative = Boolean(Capacitor.isNativePlatform());
    } catch {
      cachedNative = false;
    }
  }
  if (cachedNative) return true;
  if (typeof window === 'undefined') return false;

  const w = window.innerWidth;
  if (cachedMobile !== null && cachedWidth === w) {
    return cachedMobile;
  }
  if (cachedCoarseQuery === undefined) {
    cachedCoarseQuery =
      typeof window.matchMedia === 'function' ? window.matchMedia('(pointer: coarse)') : null;
  }
  const isCoarse = Boolean(cachedCoarseQuery?.matches);
  const hasTouch = 'ontouchstart' in window || (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0);
  cachedWidth = w;
  cachedMobile = isCoarse || (hasTouch && w <= 1150);
  return cachedMobile;
}

/** Prefix a world/UI prompt with `[KEY] ` on desktop, or omit the key hint on mobile. */
export function fmtKeyPrompt(key: string, label: string): string {
  return isMobileTouchDevice() ? label : `[${key}] ${label}`;
}

/** Suffix a UI label with ` [KEY]` on desktop, or omit the key hint on mobile. */
export function fmtKeySuffix(label: string, key: string): string {
  return isMobileTouchDevice() ? label : `${label} [${key}]`;
}
