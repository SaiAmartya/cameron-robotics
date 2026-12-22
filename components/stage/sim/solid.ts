/** Shapes seen from above, as convex outlines that run counter-clockwise, and what happens when two of them meet. */
export type Pt = readonly [number, number];
export type Poly = readonly Pt[];

/** The move that takes one outline out of the other: `depth` along (nx, ny), and where they touch. */
export type Hit = { depth: number; nx: number; ny: number; px: number; py: number };

export const box = (x0: number, y0: number, x1: number, y1: number): Poly => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

export function place(poly: Poly, x: number, y: number, turn: number): Poly {
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  return poly.map(([a, b]) => [x + a * c - b * s, y + a * s + b * c] as const);
}

export function hull(points: Poly): Poly {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: Pt[]) => {
    const out: Pt[] = [];
    for (const q of list) {
      while (out.length > 1) {
        const a = out[out.length - 2];
        const b = out[out.length - 1];
        if ((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]) > 0) break;
        out.pop();
      }
      out.push(q);
    }
    out.pop();
    return out;
  };
  return [...half(p), ...half(p.reverse())];
}

/** the side of `a` that `b` is nearest to leaving through: how far `b` is in, and that side */
function leastDeep(a: Poly, b: Poly): [number, number] {
  let best = -Infinity;
  let side = 0;
  for (let i = 0; i < a.length; i++) {
    const p = a[i];
    const q = a[(i + 1) % a.length];
    const ex = q[0] - p[0];
    const ey = q[1] - p[1];
    const n = Math.hypot(ex, ey);
    let near = Infinity;
    for (const v of b) near = Math.min(near, ((v[0] - p[0]) * ey - (v[1] - p[1]) * ex) / n);
    if (near > best) {
      best = near;
      side = i;
    }
    if (best > 0) break;
  }
  return [best, side];
}

/** Does `a` overlap `b`? The answer pushes `a` out. */
export function overlap(a: Poly, b: Poly): Hit | null {
  const [db, sb] = leastDeep(b, a);
  if (db > 0) return null;
  const [da, sa] = leastDeep(a, b);
  if (da > 0) return null;
  // the side that has to be crossed is a side of `ref`; the corners that crossed it belong to `inc`
  const byB = db >= da - 1e-6;
  const ref = byB ? b : a;
  const inc = byB ? a : b;
  const i = byB ? sb : sa;
  const p = ref[i];
  const q = ref[(i + 1) % ref.length];
  const n = Math.hypot(q[0] - p[0], q[1] - p[1]);
  const tx = (q[0] - p[0]) / n;
  const ty = (q[1] - p[1]) / n;
  const nx = ty;
  const ny = -tx;
  // the part of `inc` behind that side, cut off at its two ends
  let sum = 0;
  let px = 0;
  let py = 0;
  let from = Infinity;
  let to = -Infinity;
  for (let k = 0; k < inc.length; k++) {
    const u = inc[k];
    const v = inc[(k + 1) % inc.length];
    let s0 = (u[0] - p[0]) * tx + (u[1] - p[1]) * ty;
    let s1 = (v[0] - p[0]) * tx + (v[1] - p[1]) * ty;
    let d0 = -((u[0] - p[0]) * nx + (u[1] - p[1]) * ny);
    let d1 = -((v[0] - p[0]) * nx + (v[1] - p[1]) * ny);
    if (s0 > s1) [s0, s1, d0, d1] = [s1, s0, d1, d0];
    if (s1 < 0 || s0 > n || (d0 <= 0 && d1 <= 0)) continue;
    const at = (s: number) => (s1 - s0 < 1e-9 ? Math.max(d0, d1) : d0 + ((d1 - d0) * (s - s0)) / (s1 - s0));
    for (const s of [Math.max(0, s0), Math.min(n, s1)]) {
      const d = at(s);
      if (d <= 0) continue;
      from = Math.min(from, s);
      to = Math.max(to, s);
      const w = d * d;
      sum += w;
      px += w * (p[0] + tx * s);
      py += w * (p[1] + ty * s);
    }
  }
  if (!sum) return null;
  const sign = byB ? 1 : -1;
  return { depth: -Math.max(db, da), nx: nx * sign, ny: ny * sign, px: px / sum, py: py / sum };
}

/** how far a point is outside an outline (negative inside), and the way out */
export function away(poly: Poly, x: number, y: number): [number, number, number] {
  let inside = true;
  let side = -Infinity;
  let sx = 0;
  let sy = 0;
  let near = Infinity;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < poly.length; i++) {
    const [ax, ay] = poly[i];
    const [bx, by] = poly[(i + 1) % poly.length];
    const ex = bx - ax;
    const ey = by - ay;
    const n = Math.hypot(ex, ey);
    const d = ((x - ax) * ey - (y - ay) * ex) / n;
    if (d > 0) inside = false;
    if (d > side) {
      side = d;
      sx = ey / n;
      sy = -ex / n;
    }
    const t = Math.min(1, Math.max(0, ((x - ax) * ex + (y - ay) * ey) / (n * n)));
    const qx = x - ax - ex * t;
    const qy = y - ay - ey * t;
    const q = qx * qx + qy * qy;
    if (q < near) {
      near = q;
      cx = qx;
      cy = qy;
    }
  }
  if (inside) return [side, sx, sy];
  const d = Math.sqrt(near);
  return d > 1e-9 ? [d, cx / d, cy / d] : [0, sx, sy];
}

export type Touch = { depth: number; nx: number; ny: number; nz: number };

/** A ball against an upright block. The answer pushes the ball out. */
export function ball(x: number, y: number, z: number, r: number, poly: Poly, z0: number, z1: number): Touch | null {
  const up = z > z1 ? z - z1 : z < z0 ? z - z0 : 0;
  if (Math.abs(up) >= r) return null;
  const [d, nx, ny] = away(poly, x, y);
  if (d >= r) return null;
  if (d > 0) {
    const n = Math.hypot(d, up);
    return n < r ? { depth: r - n, nx: (nx * d) / n, ny: (ny * d) / n, nz: up / n } : null;
  }
  if (up) return { depth: r - Math.abs(up), nx: 0, ny: 0, nz: Math.sign(up) };
  const top = z1 - z;
  const bottom = z - z0;
  if (-d <= top && -d <= bottom) return { depth: r - d, nx, ny, nz: 0 };
  return top < bottom ? { depth: r + top, nx: 0, ny: 0, nz: 1 } : { depth: r + bottom, nx: 0, ny: 0, nz: -1 };
}
