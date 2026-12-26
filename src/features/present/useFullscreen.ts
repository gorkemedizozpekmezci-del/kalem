import { useLayoutEffect, useRef, useSyncExternalStore } from 'react';

const subscribe = (listener: () => void) => {
  document.addEventListener('fullscreenchange', listener);
  return () => {
    document.removeEventListener('fullscreenchange', listener);
  };
};

function exitFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined);
}

/**
 * Fills the screen with the element as soon as it is there, and leaves full screen together with it.
 * That only works in response to a click, and not at all in some browsers, such as on iPhones. It has
 * to be an element inside of the open dialog: Safari shows the whole page in front of it otherwise.
 */
export function useFullscreen<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const isFullscreen = useSyncExternalStore(subscribe, () => document.fullscreenElement !== null);
  const enter = () => {
    if (document.fullscreenEnabled) ref.current?.requestFullscreen().catch(() => undefined);
  };
  useLayoutEffect(() => {
    enter();
    return exitFullscreen;
  }, []);
  return { ref, isFullscreen, toggle: isFullscreen ? exitFullscreen : enter };
}
