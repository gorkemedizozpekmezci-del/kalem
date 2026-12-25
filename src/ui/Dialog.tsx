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

/** A modal on the native `<dialog>`, which brings the focus trap and focus restoration along. */
export function Dialog({ title, size = 'normal', onClose, children, actions }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  // The page behind is out of reach, and so is its notice bar.
  const notice = useNotice((state) => state.notice);
  const [earlierNotice] = useState(notice);
  const failure = notice !== earlierNotice && notice?.kind === 'error' ? notice.text : null;

  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => {
      dialog?.close();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={() => {
        // Also fires late for the close() in the effect cleanup, when it is open again.
        if (!ref.current?.open) onClose();
      }}
      className={`m-auto ${size === 'wide' ? 'w-[min(48rem,calc(100vw-2rem))]' : 'w-[min(36rem,calc(100vw-2rem))]'} rounded-lg bg-white p-0 text-left text-stone-900 shadow-xl backdrop:bg-stone-900/40`}
    >
      <div className="flex max-h-[calc(100dvh-4rem)] flex-col">
        <h2 id={titleId} className="px-6 pt-5 text-lg font-semibold">
          {title}
        </h2>
        <div className="min-h-0 overflow-y-auto px-6 py-4 text-sm leading-relaxed text-stone-700">
          {children}
        </div>
        {failure !== null && (
          <p
            role="alert"
            className="mx-6 mb-3 rounded-md bg-red-50 px-3 py-2.5 text-sm text-red-900"
          >
            {failure}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2 border-t border-stone-200 px-6 py-3">
          {actions}
        </div>
      </div>
    </dialog>
  );
}
