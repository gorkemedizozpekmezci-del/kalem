import { describe, expect, it } from 'vitest';
import { boundsOf, drawStrokes, PAD, toPadPoint } from './strokes';

describe('toPadPoint', () => {
  it('does not depend on how large the area is on the screen', () => {
    const box = { left: 10, top: 20, width: 300, height: 120 };
    expect(toPadPoint({ clientX: 10, clientY: 20 }, box)).toEqual({ x: 0, y: 0 });
    expect(toPadPoint({ clientX: 310, clientY: 140 }, box)).toEqual({ x: 600, y: 240 });
  });
});

describe('boundsOf', () => {
  it('is nothing without a line', () => {
    expect(boundsOf([])).toBeNull();
    expect(boundsOf([[]])).toBeNull();
  });

  it('has room for the width of the line around all strokes', () => {
    expect(boundsOf([[{ x: 100, y: 50 }], [{ x: 200, y: 80 }]])).toEqual({
      ...{ x: 96, y: 46, width: 108, height: 38 },
    });
  });

  it('ends at the edge of the area', () => {
    const corners = [
      { x: -50, y: -50 },
      { x: 900, y: 900 },
    ];
    expect(boundsOf([corners])).toEqual({ x: 0, y: 0, ...PAD });
    expect(boundsOf([[{ x: -50, y: 10 }]])).toBeNull();
  });
});

describe('drawStrokes', () => {
  const draw = (count: number) => {
    const calls: string[] = [];
    const note =
      (name: string) =>
      (...values: number[]) => {
        calls.push([name, ...values].join(' '));
      };
    const context = {
      ...{ beginPath: note('begin'), moveTo: note('move'), lineTo: note('line') },
      ...{ quadraticCurveTo: note('curve'), stroke: note('stroke') },
    };
    const stroke = Array.from({ length: count }, (_, index) => ({ x: index * 10, y: 0 }));
    drawStrokes(context as unknown as CanvasRenderingContext2D, [stroke]);
    return calls;
  };

  it('draws a dot, a line and a curve through the middles', () => {
    expect(draw(0)).toEqual([]);
    expect(draw(1)).toEqual(['begin', 'move 0 0', 'line 0 0', 'stroke']);
    expect(draw(2)).toEqual(['begin', 'move 0 0', 'line 10 0', 'stroke']);
    expect(draw(4)).toEqual([
      ...['begin', 'move 0 0', 'curve 10 0 15 0', 'curve 20 0 25 0', 'line 30 0', 'stroke'],
    ]);
  });
});
