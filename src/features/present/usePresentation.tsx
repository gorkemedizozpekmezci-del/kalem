import { useMemo, useState, type ReactNode } from 'react';
import { toClientQuote } from '../../domain/client-quote';
import type { Quote } from '../../domain/quote';
import { setMarginHidden, usePrivacy } from '../privacy';
import { Presentation } from './Presentation';
import { enterFullscreen } from './useFullscreen';

type Apply = { label: string; run: (chosenIds: string[], close: () => void) => void } | null;

/**
 * Shows a quote to the client. Costs are hidden along with it and stay so afterwards: the screen may
 * still be shared when the presentation is closed.
 */
export function usePresentation(quote: Quote, apply: Apply): [open: () => void, view: ReactNode] {
  const [isOpen, setIsOpen] = useState(false);
  const isMarginHidden = usePrivacy((state) => state.isMarginHidden);
  const clientQuote = useMemo(() => (isOpen ? toClientQuote(quote) : null), [isOpen, quote]);
  const open = () => {
    setMarginHidden(true);
    enterFullscreen();
    setIsOpen(true);
  };
  const close = () => {
    setIsOpen(false);
  };
  const view = clientQuote && isMarginHidden && (
    <Presentation
      quote={clientQuote}
      apply={
        apply && {
          label: apply.label,
          run: (chosenIds) => {
            apply.run(chosenIds, close);
          },
        }
      }
      onClose={close}
    />
  );
  return [open, view];
}
