import * as F from "./facts.ts";
import { wrap, type Command, type Sim } from "./sim.ts";

type Goal = { x: number; y: number; h: number };

const clip = (x: number, most: number) => Math.min(most, Math.max(-most, x));
const CORNERS = [
  [1.08, 1.02],
  [-1.08, 1.02],
  [-1.08, -1.02],
  [1.08, -1.02],
] as const;

/** does the straight way from a to b run through the HIVE's frame? */
function blocked(ax: number, ay: number, bx: number, by: number) {
  let t0 = 0;
  let t1 = 1;
  for (const [a, b, w] of [[ax, bx, 1.0], [ay, by, 0.87]]) {
    const d = b - a;
    if (Math.abs(d) < 1e-6) {
      if (Math.abs(a) >= w) return false;
      continue;
    }
    const p = (-w - a) / d;
    const q = (w - a) / d;
    t0 = Math.max(t0, Math.min(p, q));
    t1 = Math.min(t1, Math.max(p, q));
  }
  return t1 - t0 > 0.02;
}

/** A driver for when nobody is at the controls: empties FLOWERS, picks up what fell, fires, all with the same robot. */
export class Pilot {
  private job: "fetch" | "dock" | "out" | "loose" | "fire" = "fetch";
  private flower = 0;
  private clock = 0;
  private skip = new Set<number>();
  /** nothing left that it can reach */
  done = false;

  reset() {
    this.job = "fetch";
    this.clock = 0;
    this.skip.clear();
    this.done = false;
  }

  drive(s: Sim, dt: number): Command {
    this.clock += dt;
    const c: Command = { vx: 0, vy: 0, turn: 0, rampDown: false, fire: false };
    const full = s.load.length === F.FULL;
    if (this.job === "fetch" || this.job === "loose") {
      if (full) this.go("fire");
      else if (this.clock > 9) {
        this.skip.add(this.flower);
        this.go("fetch");
      }
    }
    if (this.job === "fire") {
      if (!s.load.length && !s.volley) this.go("fetch");
      else {
        // in front of the raised side, turned so that the turret can reach it
        const at = { x: -0.32 + (s.x > 0 ? 0.25 : -0.15), y: s.side * 1.3, h: 0 };
        at.h = this.face(s, s.side < 0 ? Math.PI : 0);
        this.steer(s, c, at, 0.9);
        c.fire = Math.hypot(at.x - s.x, at.y - s.y) < 0.5 && !s.hold;
        if (this.clock > 12) this.go("out");
        return c;
      }
    }
    if (this.job === "fetch") {
      const left = F.FLOWERS.map((f, k) => ({ f, k, n: s.pieces.filter((b) => b.at === "flower" && b.flower === k).length })).filter(
        (q) => q.n && !this.skip.has(q.k),
      );
      if (!left.length || s.load.length > 1) this.go("loose");
      else {
        left.sort((a, b) => Math.hypot(a.f.x - s.x, a.f.y - s.y) - Math.hypot(b.f.x - s.x, b.f.y - s.y));
        const { f, k } = left.find((q) => q.k === this.flower && this.clock > dt) ?? left[0];
        this.flower = k;
        const at = this.before(k, 0.62);
        this.steer(s, c, at, 1.35);
        const there = Math.hypot(at.x - s.x, at.y - s.y) < 0.06 && Math.abs(wrap(at.h - s.h)) < 0.05;
        c.rampDown = Math.hypot(at.x - s.x, at.y - s.y) < 0.12 && Math.hypot(f.x - s.x, f.y - s.y) > 0.55;
        if (there && s.ramp < 2) this.go("dock");
        return c;
      }
    }
    if (this.job === "dock") {
      const at = this.before(this.flower, F.DOCK - 0.01);
      c.rampDown = true;
      const slow = s.dock() >= 0 ? 0.25 : 0.5;
      this.steer(s, c, at, slow);
      const empty = !s.pieces.some((b) => b.at === "flower" && b.flower === this.flower);
      if (full || empty || this.clock > 5) {
        if (!full && !empty) this.skip.add(this.flower);
        this.go("out");
      }
      return c;
    }
    if (this.job === "out") {
      const at = this.before(this.flower, 0.75);
      const far = Math.hypot(F.FLOWERS[this.flower].x - s.x, F.FLOWERS[this.flower].y - s.y);
      this.steer(s, c, at, 1);
      if (far > 0.6 || this.clock > 2) this.go(s.load.length > 2 ? "fire" : "fetch");
      return c;
    }
    // what lies about
    let best = Infinity;
    let at: Goal | null = null;
    s.pieces.forEach((b) => {
      if (b.at !== "loose" || b.nectar || b.p.z > 0.1) return;
      if (Math.max(Math.abs(b.p.x), Math.abs(b.p.y)) > 1.62 || (Math.abs(b.p.x) < 0.95 && Math.abs(b.p.y) < 0.8)) return;
      const d = Math.hypot(b.p.x - s.x, b.p.y - s.y);
      if (d >= best) return;
      best = d;
      const h = d > 0.3 ? Math.atan2(-(b.p.x - s.x), b.p.y - s.y) : s.h;
      at = { x: b.p.x + Math.sin(h) * 0.12, y: b.p.y - Math.cos(h) * 0.12, h };
    });
    if (at) this.steer(s, c, at, 1.0);
    else if (s.load.length) this.go("fire");
    else this.done = true;
    return c;
  }

  private go(job: Pilot["job"]) {
    this.job = job;
    this.clock = 0;
  }

  private before(k: number, d: number): Goal {
    const f = F.FLOWERS[k];
    return { x: f.x - f.wx * d, y: f.y - f.wy * d, h: Math.atan2(-f.wx, f.wy) };
  }

  /** the nearest heading to the present one that keeps the raised side well inside the turret's travel */
  private face(s: Sim, away: number) {
    const off = wrap(s.h - away);
    return wrap(away + clip(off, 1.6));
  }

  /** drive there, round the HIVE if it is in the way */
  private steer(s: Sim, c: Command, at: Goal, top: number) {
    let way: readonly (readonly [number, number])[] = [];
    if (blocked(s.x, s.y, at.x, at.y)) {
      let best = Infinity;
      const long = (w: readonly (readonly [number, number])[]) => {
        let d = 0;
        let x = s.x;
        let y = s.y;
        for (const [a, b] of [...w, [at.x, at.y] as const]) {
          if (blocked(x, y, a, b)) return Infinity;
          d += Math.hypot(a - x, b - y);
          x = a;
          y = b;
        }
        return d;
      };
      for (let i = 0; i < 4; i++)
        for (const w of [[i], [i, (i + 1) % 4], [i, (i + 3) % 4], [i, (i + 1) % 4, (i + 2) % 4], [i, (i + 3) % 4, (i + 2) % 4]]) {
          const d = long(w.map((k) => CORNERS[k]));
          if (d < best) {
            best = d;
            way = w.map((k) => CORNERS[k]);
          }
        }
    }
    const [x, y] = way[0] ?? [at.x, at.y];
    const dx = x - s.x;
    const dy = y - s.y;
    const d = Math.hypot(dx, dy);
    const v = way.length ? top : Math.min(top, Math.sqrt(2 * 1.6 * d), d * 6);
    c.vx = d ? (dx / d) * v : 0;
    c.vy = d ? (dy / d) * v : 0;
    const e = wrap(at.h - s.h);
    c.turn = Math.abs(e) < 0.01 ? 0 : clip(e * 4.5, 2.8);
  }
}
