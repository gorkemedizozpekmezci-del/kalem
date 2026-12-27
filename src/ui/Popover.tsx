import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

interface PopoverProps {
  /** The content of the button. */
  label: ReactNode;
  /** Names the button if the label alone does not. */
  title?: string;
  className?: string;
  children: ReactNode;
}

const isInButton = (target: EventTarget) =>
  target instanceof Element && target.closest('button') !== null;

/**
 * A button that shows a small panel below itself. Choosing a button in the panel closes it, as do
 * Escape and going elsewhere. The focus is back on the opener before the choice runs, so that a
 * dialog opened by it returns there. On phones it spans the bar that holds the button, which has to
 * be positioned.
 */
export function Popover({ label, title, className = '', children }: PopoverProps) {
  const [isOpen, setIsOpen] = useState(false);
  const panelId = useId();
  const root = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);

  // The opener may sit in a bar that sticks to the top; the page must not move for it.
  const focusOpener = () => opener.current?.focus({ preventScroll: true });

  useEffect(() => {
    if (!isOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setIsOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [isOpen]);

  return (
    <div
      ref={root}
      className="sm:relative"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !isOpen) return;
        setIsOpen(false);
        focusOpener();
      }}
      onBlur={(event) => {
        const next = event.relatedTarget;
        if (next && !event.currentTarget.contains(next)) setIsOpen(false);
      }}
    >
      <button
        ref={opener}
        type="button"
        title={title}
        aria-expanded={isOpen}
        aria-controls={isOpen ? panelId : undefined}
        className={`inline-flex min-h-9 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-colors hover:bg-stone-200/70 aria-expanded:bg-stone-200/70 ${className}`}
        onClick={() => {
          setIsOpen(!isOpen);
        }}
      >
        {label}
      </button>
      {isOpen && (
        <div
          id={panelId}
          className="absolute top-full z-20 mt-1 max-h-[calc(100dvh-4rem)] overflow-y-auto rounded-lg border border-stone-200 bg-white p-1.5 text-sm text-stone-900 shadow-lg max-sm:inset-x-4 sm:right-0 sm:w-max sm:max-w-88"
          // Before the choice runs, and without closing yet: that would take the button away.
          onClickCapture={(event) => {
            if (isInButton(event.target)) focusOpener();
          }}
          onClick={(event) => {
            if (isInButton(event.target)) setIsOpen(false);
          }}
        >
          {children}
        </div>
      )}
    </div>
  );
}

interface PopoverChoiceProps {
  icon: IconName;
  label: string;
  /** Says in one sentence what it is for. */
  hint: string;
  disabled?: boolean;
  onClick: () => void;
}

export function PopoverChoice({ icon, label, hint, ...button }: PopoverChoiceProps) {
  const hintId = useId();
  return (
    <div className="relative flex items-start gap-2.5 rounded-md px-2.5 py-2 hover:bg-paper has-disabled:opacity-50">
      <Icon name={icon} className="mt-0.5 text-brand" />
      <div className="min-w-0">
        {/* Spread over the whole box, while its name stays short. */}
        <button
          type="button"
          aria-describedby={hintId}
          className="text-left font-medium text-stone-900 outline-none after:absolute after:inset-0 after:rounded-md focus-visible:after:outline-2 focus-visible:after:outline-brand disabled:cursor-not-allowed"
          {...button}
        >
          {label}
        </button>
        <p id={hintId} className="mt-0.5 text-xs text-stone-600">
          {hint}
        </p>
      </div>
    </div>
  );
}
