/** What the author draws as a signature, in the units of the drawing area whatever its size. */

export interface Point {
  x: number;
  y: number;
}
export type Stroke = readonly Point[];

export const PAD = { width: 600, height: 240 };
const LINE_WIDTH = 4;
const INK = '#17324d';

/** Where a pointer is in the drawing area. */
export const toPadPoint = (
  { clientX, clientY }: { clientX: number; clientY: number },
  box: { left: number; top: number; width: number; height: number },
): Point => ({
  x: ((clientX - box.left) / box.width) * PAD.width,
  y: ((clientY - box.top) / box.height) * PAD.height,
});

/**
 * The part of the drawing area with something in it, or `null` if there is nothing. The curves stay
 * between the points, so these and the width of the line are all that counts.
 */
export function boundsOf(strokes: readonly Stroke[]) {
  const points = strokes.flat();
  if (points.length === 0) return null;
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { x, y } of points) {
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }
  // A pointer that leaves the area while it is pressed still draws, but only up to the edge.
  left = Math.max(0, left - LINE_WIDTH);
  top = Math.max(0, top - LINE_WIDTH);
  right = Math.min(PAD.width, right + LINE_WIDTH);
  bottom = Math.min(PAD.height, bottom + LINE_WIDTH);
  return right > left && bottom > top
    ? { x: left, y: top, width: right - left, height: bottom - top }
    : null;
}

/** Curves from middle to middle, which hides the corners between the points. */
export function drawStrokes(context: CanvasRenderingContext2D, strokes: readonly Stroke[]) {
  context.strokeStyle = INK;
  context.lineWidth = LINE_WIDTH;
  context.lineCap = 'round';
  context.lineJoin = 'round';
  for (const stroke of strokes) {
    const [first] = stroke;
    const last = stroke.at(-1);
    if (!first || !last) continue;
    context.beginPath();
    context.moveTo(first.x, first.y);
    stroke.slice(1, -1).forEach((point, index) => {
      const next = stroke[index + 2] ?? last;
      context.quadraticCurveTo(point.x, point.y, (point.x + next.x) / 2, (point.y + next.y) / 2);
    });
    // Also for a single point, which the round ends turn into a dot.
    context.lineTo(last.x, last.y);
    context.stroke();
  }
}
