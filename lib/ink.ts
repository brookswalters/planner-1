// Apple Pencil ink: the stroke model, drawing with pressure, the eraser hit test, and the export crop.
// Pure except for the CanvasRenderingContext2D passed in, so the math is testable.

export type InkPoint = { x: number; y: number; p: number }; // p = pressure 0–1
export type Stroke = { color: string; size: number; points: InkPoint[] };

export const INK_COLORS = [
  { key: "#1c1917", label: "Black" },
  { key: "#1d4ed8", label: "Blue" },
  { key: "#dc2626", label: "Red" },
  { key: "#15803d", label: "Green" },
];
export const INK_SIZES = [
  { size: 2, label: "Fine" },
  { size: 3.5, label: "Medium" },
  { size: 6, label: "Bold" },
];

/** Mouse and finger report 0 (or 0.5) pressure; give them a steady middle weight. */
export const pressureOf = (e: { pointerType: string; pressure: number }) =>
  e.pointerType === "pen" ? Math.max(0.05, Math.min(1, e.pressure || 0.5)) : 0.5;

/** Line width for a point: light touch is thin, pressing harder is thicker. */
export const widthAt = (size: number, p: number) => size * (0.35 + p * 1.3);

/** Draw one stroke with smooth curves through the midpoints, varying width with pressure. */
export function drawStroke(g: CanvasRenderingContext2D, s: Stroke, scale = 1, dx = 0, dy = 0) {
  const pts = s.points;
  if (!pts.length) return;
  g.strokeStyle = s.color;
  g.fillStyle = s.color;
  g.lineCap = "round";
  g.lineJoin = "round";
  const X = (pt: InkPoint) => (pt.x - dx) * scale;
  const Y = (pt: InkPoint) => (pt.y - dy) * scale;
  if (pts.length === 1) {
    g.beginPath();
    g.arc(X(pts[0]), Y(pts[0]), (widthAt(s.size, pts[0].p) * scale) / 2, 0, Math.PI * 2);
    g.fill();
    return;
  }
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const prevMid = i > 1 ? { x: (pts[i - 2].x + a.x) / 2, y: (pts[i - 2].y + a.y) / 2 } : a;
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    g.lineWidth = widthAt(s.size, (a.p + b.p) / 2) * scale;
    g.beginPath();
    g.moveTo((prevMid.x - dx) * scale, (prevMid.y - dy) * scale);
    g.quadraticCurveTo(X(a), Y(a), (mid.x - dx) * scale, (mid.y - dy) * scale);
    if (i === pts.length - 1) g.lineTo(X(b), Y(b));
    g.stroke();
  }
}

/** Strokes the eraser at (x, y) with radius r touches. */
export function hitStrokes(strokes: Stroke[], x: number, y: number, r: number): Set<number> {
  const hit = new Set<number>();
  strokes.forEach((s, i) => {
    const pad = r + s.size;
    for (let k = 0; k < s.points.length; k++) {
      const a = s.points[k];
      const b = s.points[k + 1] ?? a;
      // distance from the eraser to the segment a→b
      const vx = b.x - a.x;
      const vy = b.y - a.y;
      const len2 = vx * vx + vy * vy;
      const t = len2 ? Math.max(0, Math.min(1, ((x - a.x) * vx + (y - a.y) * vy) / len2)) : 0;
      const px = a.x + t * vx - x;
      const py = a.y + t * vy - y;
      if (px * px + py * py <= pad * pad) {
        hit.add(i);
        break;
      }
    }
  });
  return hit;
}

/** Bounding box of all ink, or null for an empty page. */
export function inkBounds(strokes: Stroke[]) {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const s of strokes) {
    const w = widthAt(s.size, 1);
    for (const p of s.points) {
      x0 = Math.min(x0, p.x - w);
      y0 = Math.min(y0, p.y - w);
      x1 = Math.max(x1, p.x + w);
      y1 = Math.max(y1, p.y + w);
    }
  }
  return Number.isFinite(x0) ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}

/**
 * Where to crop and how much to scale for the PNG sent to Claude: just the ink plus a margin,
 * up to 2× for legibility but never more than `max` px on the long side.
 */
export function exportFrame(strokes: Stroke[], { margin = 24, max = 2000, maxScale = 2 } = {}) {
  const b = inkBounds(strokes);
  if (!b) return null;
  const x = b.x - margin;
  const y = b.y - margin;
  const w = b.w + margin * 2;
  const h = b.h + margin * 2;
  // Up to 2× for legibility, never past `max` px on the long side (huge pages may go below 1:1).
  const scale = Math.min(maxScale, max / Math.max(w, h));
  return { x, y, w, h, scale, width: Math.round(w * scale), height: Math.round(h * scale) };
}

/** Thin out points closer than `min` px apart (iPad sends ~240 Hz with coalesced events). */
export function addPoint(points: InkPoint[], pt: InkPoint, min = 0.75) {
  const last = points[points.length - 1];
  if (last && Math.abs(last.x - pt.x) < min && Math.abs(last.y - pt.y) < min) {
    last.p = Math.max(last.p, pt.p);
    return false;
  }
  points.push(pt);
  return true;
}

/** Round coordinates for storage (the draft is kept in localStorage between visits). */
export const compact = (strokes: Stroke[]): Stroke[] =>
  strokes.map((s) => ({ ...s, points: s.points.map((p) => ({ x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10, p: Math.round(p.p * 100) / 100 })) }));
