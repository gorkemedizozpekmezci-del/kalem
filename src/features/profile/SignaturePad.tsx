import { useEffect, useId, useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import { useI18n } from '../../i18n/useI18n';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { renderSignature } from './image';
import { drawStrokes, PAD, toPadPoint, type Stroke } from './strokes';

/** Sharp on screens with more than one pixel per point. */
const DENSITY = 2;

interface SignaturePadProps {
  onDone: (dataUrl: string) => void;
  onClose: () => void;
}

/** Draws with a finger, a pen or the mouse. Those who cannot have the upload next to it. */
export function SignaturePad({ onDone, onClose }: SignaturePadProps) {
  const { t } = useI18n();
  const hintId = useId();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const activePointer = useRef<number | null>(null);
  const [strokes, setStrokes] = useState<readonly Stroke[]>([]);

  useLayoutEffect(() => {
    const context = canvasRef.current?.getContext('2d');
    if (!context) return;
    context.setTransform(DENSITY, 0, 0, DENSITY, 0, 0);
    context.clearRect(0, 0, PAD.width, PAD.height);
    drawStrokes(context, strokes);
  }, [strokes]);

  // A line that ends with a flick would count as scrolling, and browsers then ignore the next tap.
  useEffect(() => {
    const canvas = canvasRef.current;
    const keepFromScrolling = (event: TouchEvent) => {
      event.preventDefault();
    };
    canvas?.addEventListener('touchstart', keepFromScrolling, { passive: false });
    return () => {
      canvas?.removeEventListener('touchstart', keepFromScrolling);
    };
  }, []);

  const pointsOf = ({ currentTarget, nativeEvent }: PointerEvent<HTMLCanvasElement>) => {
    const box = currentTarget.getBoundingClientRect();
    // A fast hand moves several times between two frames.
    // Some versions of Safari do not know this function.
    const moves =
      typeof nativeEvent.getCoalescedEvents === 'function' ? nativeEvent.getCoalescedEvents() : [];
    return (moves.length > 0 ? moves : [nativeEvent]).map((move) => toPadPoint(move, box));
  };
  const finish = ({ pointerId }: PointerEvent) => {
    if (activePointer.current === pointerId) activePointer.current = null;
  };

  const signature = () => {
    const url = renderSignature(strokes);
    if (url === null) return;
    onDone(url);
    onClose();
  };

  return (
    <Dialog
      title={t('signature.draw')}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button variant="primary" disabled={strokes.length === 0} onClick={signature}>
            {t('signature.use')}
          </Button>
        </>
      }
    >
      <p id={hintId}>{t('signature.draw.hint')}</p>
      <div className="relative mt-3 overflow-hidden rounded-md border border-field bg-white">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-6 bottom-1/4 border-b border-dashed border-stone-300"
        />
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={t('signature.area')}
          aria-describedby={hintId}
          width={PAD.width * DENSITY}
          height={PAD.height * DENSITY}
          className="relative block aspect-5/2 w-full cursor-crosshair touch-none select-none"
          onPointerDown={(event) => {
            // One finger at a time, and only the main button of the mouse.
            if (activePointer.current !== null || event.button !== 0) return;
            activePointer.current = event.pointerId;
            event.currentTarget.setPointerCapture(event.pointerId);
            const points = pointsOf(event);
            setStrokes((current) => [...current, points]);
          }}
          onPointerMove={(event) => {
            if (activePointer.current !== event.pointerId) return;
            const points = pointsOf(event);
            setStrokes((current) => [
              ...current.slice(0, -1),
              [...(current.at(-1) ?? []), ...points],
            ]);
          }}
          onPointerUp={finish}
          onPointerCancel={finish}
          onLostPointerCapture={finish}
        />
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button
          icon="back"
          disabled={strokes.length === 0}
          onClick={() => {
            setStrokes((current) => current.slice(0, -1));
          }}
        >
          {t('signature.undo')}
        </Button>
        <Button
          variant="quiet"
          disabled={strokes.length === 0}
          onClick={() => {
            setStrokes([]);
          }}
        >
          {t('signature.clear')}
        </Button>
      </div>
    </Dialog>
  );
}
