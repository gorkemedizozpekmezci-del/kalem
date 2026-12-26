import { useEffect, useSyncExternalStore } from 'react';

const subscribe = (listener: () => void) => {
  document.addEventListener('fullscreenchange', listener);
  return () => {
    document.removeEventListener('fullscreenchange', listener);
  };
};

/** Only works in response to a click, and not at all in some browsers, such as on iPhones. */
export function enterFullscreen() {
  if (document.fullscreenEnabled) {
    document.documentElement.requestFullscreen().catch(() => undefined);
  }
}

export function exitFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined);
}

/** Leaves full screen together with the component. */
export function useFullscreen(): boolean {
  useEffect(() => exitFullscreen, []);
  return useSyncExternalStore(subscribe, () => document.fullscreenElement !== null);
}
