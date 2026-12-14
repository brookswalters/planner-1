import { describe, expect, it } from "vitest";
import { addPoint, compact, exportFrame, hitStrokes, inkBounds, pressureOf, widthAt, type Stroke } from "@/lib/ink";

const line = (x0: number, y0: number, x1: number, y1: number, size = 2): Stroke => ({
  color: "#000",
  size,
  points: [
    { x: x0, y: y0, p: 0.5 },
    { x: x1, y: y1, p: 0.5 },
  ],
});

describe("ink", () => {
  it("weighs pressure only for the pencil", () => {
    expect(pressureOf({ pointerType: "pen", pressure: 0.9 })).toBe(0.9);
    expect(pressureOf({ pointerType: "pen", pressure: 0 })).toBe(0.5);
    expect(pressureOf({ pointerType: "touch", pressure: 1 })).toBe(0.5);
    expect(widthAt(2, 1)).toBeGreaterThan(widthAt(2, 0.1));
  });

  it("erases strokes the eraser crosses, including mid-segment", () => {
    const strokes = [line(0, 0, 100, 0), line(0, 50, 100, 50), line(200, 200, 210, 210)];
    expect([...hitStrokes(strokes, 50, 3, 4)]).toEqual([0]);
    expect([...hitStrokes(strokes, 50, 25, 4)]).toEqual([]);
    expect([...hitStrokes(strokes, 205, 205, 2)]).toEqual([2]);
  });

  it("crops to the ink and scales for legibility within the size cap", () => {
    expect(inkBounds([])).toBeNull();
    expect(exportFrame([])).toBeNull();
    const f = exportFrame([line(100, 100, 400, 200)], { margin: 20 })!;
    expect(f.x).toBeLessThan(100);
    expect(f.scale).toBe(2); // small page: 2× for legibility
    const big = exportFrame([line(0, 0, 3000, 1000)])!;
    expect(big.width).toBeLessThanOrEqual(2000);
    expect(big.scale).toBeLessThan(1); // a huge page shrinks to fit
  });

  it("thins out points that barely moved and rounds for storage", () => {
    const pts = [{ x: 0, y: 0, p: 0.3 }];
    expect(addPoint(pts, { x: 0.2, y: 0.1, p: 0.8 })).toBe(false);
    expect(pts[0].p).toBe(0.8);
    expect(addPoint(pts, { x: 3, y: 0, p: 0.5 })).toBe(true);
    expect(compact([{ color: "#000", size: 2, points: [{ x: 1.234, y: 5.678, p: 0.4567 }] }])[0].points[0]).toEqual({ x: 1.2, y: 5.7, p: 0.46 });
  });
});
