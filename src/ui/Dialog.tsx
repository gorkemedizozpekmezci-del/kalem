import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useNotice } from './notice';

interface DialogProps {
  title: string;
  size?: 'normal' | 'wide';
  /** Called on Escape. The parent closes the dialog by no longer rendering it. */
  onClose: () => void;
  children: ReactNode;
  actions: ReactNode;
}

/**
 * The native `<dialog>` as a modal, which brings the focus trap and focus restoration along. The page
 * behind it does not scroll (see index.css); unless the dialog covers it, it does not move either.
 */
export function useModal(onClose: () => void, { coversPage = false } = {}) {
  const ref = useRef<HTMLDialogElement>(null);
  // The page behind is out of reach, and so is its notice bar.
  const notice = useNotice((state) => state.notice);
  const [earlierNotice] = useState(notice);
  const failure = notice !== earlierNotice && notice?.kind === 'error' ? notice.text : null;

  useLayoutEffect(() => {
    const dialog = ref.current;
    const opener = document.activeElement;
    const hasScrollbar = window.innerWidth > document.documentElement.clientWidth;
    dialog?.toggleAttribute('data-keeps-gutter', hasScrollbar && !coversPage);
    dialog?.showModal();
    return () => {
      dialog?.close();
      // Nothing outside of a full screen element can have the focus until it is closed as well.
      if (document.fullscreenElement && opener instanceof HTMLElement) {
        const returnFocus = () => {
          if (document.activeElement === document.body) opener.focus({ preventScroll: true });
        };
        document.addEventListener('fullscreenchange', returnFocus, { once: true });
      }
    };
  }, [coversPage]);

  const props = {
    ref,
    onClose: () => {
      // Also fires late for the close() in the effect cleanup, when it is open again.
      if (!ref.current?.open) onClose();
    },
  };
  return { props, failure };
}

export function DialogFailure({ text }: { text: string | null }) {
  return (
    text !== null && (
      <p role="alert" className="mx-6 mb-3 rounded-md bg-red-50 px-3 py-2.5 text-sm text-red-900">
        {text}
      </p>
    )
  );
}

export function Dialog({ title, size = 'normal', onClose, children, actions }: DialogProps) {
  const { props, failure } = useModal(onClose);
  const titleId = useId();
  return (
    <dialog
      {...props}
      aria-labelledby={titleId}
      className={`m-auto ${size === 'wide' ? 'w-[min(48rem,calc(100vw-2rem))]' : 'w-[min(36rem,calc(100vw-2rem))]'} rounded-lg bg-white p-0 text-left text-stone-900 shadow-xl backdrop:bg-stone-900/40`}
    >
      <div className="flex max-h-[calc(100dvh-4rem)] flex-col">
        <h2 id={titleId} className="mx-6 mt-5 line-clamp-3 text-lg font-semibold wrap-anywhere">
          {title}
        </h2>
        <div className="min-h-0 overflow-y-auto overscroll-contain px-6 py-4 text-sm leading-relaxed text-stone-700">
          {children}
        </div>
        <DialogFailure text={failure} />
        <div className="flex flex-wrap justify-end gap-2 border-t border-stone-200 px-6 py-3">
          {actions}
        </div>
      </div>
    </dialog>
  );
}
