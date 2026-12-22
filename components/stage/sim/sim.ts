import * as F from "./facts.ts";
import { away, ball, box, overlap, place, type Hit, type Poly } from "./solid.ts";

export type V3 = { x: number; y: number; z: number };

export type Piece = {
  nectar: boolean;
  p: V3;
  v: V3;
  /** turning, radians a second */
  w: V3;
  r: number;
  m: number;
  /** loose on the field or in the air, inside the robot, in a FLOWER, or in our HIVE */
  at: "loose" | "robot" | "flower" | "hive";
  /** in the robot: how far along the lane, and how far off its middle */
  s: number;
  off: number;
  /** in a FLOWER: which one, how many lie under it, how far it still has to drop */
  flower: number;
  level: number;
  drop: number;
  /** in the HIVE: its place in the CELL (across, along, up), where it came in, and how far it has settled */
  seat: V3;
  from: V3;
  t: number;
  row: number;
  /** passes through the HIVE for this long: it is on its way out of it */
  ghost: number;
  /** caught in the robot's mouth */
  pocket: boolean;
};

export type Command = {
  /** wanted speed over the field, and turning speed (counter-clockwise) */
  vx: number;
  vy: number;
  turn: number;
  rampDown: boolean;
  fire: boolean;
};

/** a driver's sticks: away from the driver, to the driver's left, counter-clockwise; each -1..1 */
export type Sticks = { forward: number; left: number; turn: number; slow?: boolean; robotCentric?: boolean };

export type Hold = "empty" | "tipping" | "side" | "near" | "far" | "turret" | "fast" | "aiming" | null;

export type Noise =
  | { kind: "bump"; speed: number }
  | { kind: "intake" | "shot" | "land" | "tip" | "ramp" | "jam" | "rim"; speed?: number };

export type Score = { tips: number; cell: number; garden: number; park: number; total: number };

/** how thick the arms at the ramp's sides are taken to be */
const ARM = 0.012;
/** a ball seen from above, as an outline just around it */
const round = (x: number, y: number, r: number): Poly =>
  Array.from({ length: 12 }, (_, i) => {
    const a = (i / 6) * Math.PI;
    return [x + (Math.cos(a) * r) / Math.cos(Math.PI / 12), y + (Math.sin(a) * r) / Math.cos(Math.PI / 12)] as const;
  });

export const wrap = (a: number) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
const clip = (x: number, most: number) => Math.min(most, Math.max(-most, x));
const step = (from: number, to: number, most: number) => from + clip(to - from, most);
const shape = (v: number) => (Math.abs(v) <= F.DEADBAND ? 0 : Math.sign(v) * Math.min(1, (Math.abs(v) - F.DEADBAND) / (1 - F.DEADBAND)));

/** What the robot's TELEOP code asks of the drive for these sticks. Red's drivers look along +x. */
export function sticks(s: Sticks, heading: number): { vx: number; vy: number; turn: number } {
  const k = s.slow ? F.SLOW : 1;
  const forward = shape(s.forward) * F.STICK * k;
  const left = shape(s.left) * F.STICK * k;
  const turn = shape(s.turn) * F.TURN * k;
  if (!s.robotCentric) return { vx: forward, vy: left, turn };
  const c = Math.cos(heading);
  const n = Math.sin(heading);
  return { vx: -n * forward - c * left, vy: c * forward - n * left, turn };
}

const H = 1 / 240;
const BODY_LEGS = F.legs(...F.BODY_Z);
const HEAD_LEGS = F.legs(...F.HEAD_Z);
const PANELS: { poly: Poly; z0: number; z1: number }[] = [
  { poly: [[-0.383, 0.039], [0.383, 0.039], [0.383, 0.109], [-0.383, 0.109]], z0: 0.865, z1: 1.017 },
  { poly: [[-0.383, -0.109], [0.383, -0.109], [0.383, -0.039], [-0.383, -0.039]], z0: 0.865, z1: 1.017 },
  { poly: [[-0.305, -0.0127], [0.305, -0.0127], [0.305, 0.0127], [-0.305, 0.0127]], z0: 1.04, z1: 1.066 },
];

/** The BIOBUZZ field with our robot on it. No pictures here: it can run without a browser. */
export class Sim {
  x = 0;
  y = 0;
  /** heading */
  h = 0;
  vx = 0;
  vy = 0;
  w = 0;
  /** the turret's own angle, 0 over the rear */
  turret = 0;
  private turretRate = 0;
  hood = 10;
  /** the ramp's angle in degrees, 0 on the floor */
  ramp = F.RAMP_UP;
  jammed = false;
  /** why the robot is not firing, or null when it would */
  hold: Hold = null;
  side: 1 | -1 = -1;
  /** 0 as at the start of a match, 1 gone over */
  tilt = 0;
  tipping = 0;
  tips = 0;
  pieces: Piece[] = [];
  load: Piece[] = [];
  volley = false;
  /** everything that made a noise since it was last emptied */
  noises: Noise[] = [];
  private spun = 1;
  private kept: number | null = null;
  private sinceTurn = 0;
  private docked = 0;
  private dockedAt = -1;
  private left = 0;
  private held = 0;
  private moved = false;
  private startX = 0;
  private startY = 0;

  private random: () => number;

  constructor(random: () => number = Math.random) {
    this.random = random;
    this.reset();
  }

  /** How TELEOP looks for a team alone on the field: what the manual sets out, 40 POLLEN in all. */
  reset() {
    this.pieces = [];
    this.load = [];
    this.noises = [];
    this.side = -1;
    this.tilt = this.tipping = this.tips = this.left = 0;
    this.volley = this.jammed = this.moved = false;
    this.kept = null;
    this.docked = this.sinceTurn = 0;
    this.dockedAt = -1;
    this.spun = 1;
    // our left side on the audience wall, where our AUTO starts
    this.x = this.startX = -F.HIVE_X;
    this.y = this.startY = -1.616;
    this.h = Math.PI / 2;
    this.vx = this.vy = this.w = 0;
    this.turret = Math.PI / 2;
    this.turretRate = 0;
    this.hood = 10;
    this.ramp = F.RAMP_TUCKED;

    for (let i = 0; i < F.FULL; i++) {
      const b = this.add(false, 0, 0, 0, "robot");
      b.s = F.LANE_END - i * F.LANE_STEP;
      this.load.push(b);
    }
    F.FLOWERS.forEach((f, k) => {
      for (let i = 0; i < 4; i++) {
        const b = this.add(false, f.x, f.y, F.POLLEN.r + i * F.FLOWER_STEP, "flower");
        b.flower = k;
        b.level = i;
      }
    });
    const w = F.WALL - F.POLLEN.r;
    // the GARDENs
    for (const s of [1, -1]) for (let i = 0; i < 4; i++) this.add(false, s * -(w - i * 0.0734), s * -w, F.POLLEN.r, "loose");
    // robots that are not there leave their four in the LOADING ZONE, against the wall
    for (let i = 0; i < 4; i++) this.add(false, -w, 0.785 + i * 0.0734, F.POLLEN.r, "loose");
    for (let i = 0; i < 8; i++) this.add(false, w - Math.floor(i / 4) * 0.0734, -0.785 - (i % 4) * 0.0734, F.POLLEN.r, "loose");
    for (let i = 0; i < 3; i++) {
      const b = this.add(true, 0, 0, 0, "hive");
      this.sit(b, -0.2093 + i * 0.0919, 0);
      b.t = 1;
    }
    this.carry();
    this.settleHive();
  }

  private add(nectar: boolean, x: number, y: number, z: number, at: Piece["at"]): Piece {
    const k = nectar ? F.NECTAR : F.POLLEN;
    const zero = () => ({ x: 0, y: 0, z: 0 });
    const b: Piece = {
      nectar, p: { x, y, z }, v: zero(), w: zero(), r: k.r, m: k.m, at, s: 0, off: 0, flower: -1, level: 0, drop: 0,
      seat: zero(), from: zero(), t: 1, row: 0, ghost: 0, pocket: false,
    };
    this.pieces.push(b);
    return b;
  }

  /* ------------------------------------------------------------ one step */

  run(dt: number, c: Command) {
    // a page that slept does not have to catch up
    this.left = Math.min(this.left + dt, 0.25);
    while (this.left >= H) {
      this.left -= H;
      this.once(c, H);
    }
  }

  private once(c: Command, dt: number) {
    const { x, y, h, ramp, turret } = this;
    this.steer(c, dt);
    this.fold(c.rampDown, dt);
    this.shoot(c, dt);
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.h = wrap(this.h + this.w * dt);
    const deep = this.collide();
    if (deep > 0.002) {
      // wedged: whatever did it does not move
      const now = { x: this.x, y: this.y, h: this.h, ramp: this.ramp, turret: this.turret };
      Object.assign(this, { x, y, h, ramp, turret });
      if (this.depth() < deep) this.vx = this.vy = this.w = this.turretRate = 0;
      else Object.assign(this, now);
    }
    if (Math.hypot(this.x - this.startX, this.y - this.startY) > 0.05) this.moved = true;
    this.unload(dt);
    this.carry(dt);
    this.roll(dt);
    this.tip(dt);
  }

  /** the drive: limits, acceleration and heading hold of the TELEOP code, with this robot's own top speeds */
  private steer(c: Command, dt: number) {
    const cos = Math.cos(this.h);
    const sin = Math.sin(this.h);
    let f = -sin * c.vx + cos * c.vy;
    let r = cos * c.vx + sin * c.vy;
    let w = c.turn;
    const turning = Math.abs(c.turn) > 0.05;
    this.sinceTurn = turning ? 0 : this.sinceTurn + dt;
    if (turning) this.kept = null;
    else if (c.rampDown && Math.hypot(c.vx, c.vy) > 0.025 && this.square() !== null) {
      // driving up to a FLOWER with the ramp down, it squares up to the wall
      this.kept = this.square();
      w = clip(5 * wrap(this.kept! - this.h), 2.2);
    } else if (Math.hypot(c.vx, c.vy) > 0.025) {
      if (this.kept === null && (Math.abs(this.w) < 0.2 || this.sinceTurn > 0.3)) this.kept = this.h;
      if (this.kept !== null) w = clip(F.HOLD.gain * wrap(this.kept - this.h), F.HOLD.most);
    } else this.kept = null;
    const e = Math.hypot(f / F.TOP_FORWARD, r / F.TOP_SIDEWAYS);
    if (e > 1) {
      f /= e;
      r /= e;
    }
    const wheel = (Math.abs(f) + Math.abs(r) + Math.abs(w) * F.LEVER) / F.WHEEL_TOP;
    if (wheel > 1) {
      f /= wheel;
      r /= wheel;
      w /= wheel;
    }
    const df = f - (-sin * this.vx + cos * this.vy);
    const dr = r - (cos * this.vx + sin * this.vy);
    const need = Math.hypot(df / ((df > 0 ? F.PULL.forward : F.PULL.back) * dt), dr / (F.PULL.side * dt));
    const k = need > 1 ? 1 / need : 1;
    this.vx += (-sin * df + cos * dr) * k;
    this.vy += (cos * df + sin * dr) * k;
    this.w = step(this.w, w, F.TURN_PULL * dt);
  }

  /** the wall behind the FLOWER close in front, if the robot already faces it to within 20 degrees */
  private square(): number | null {
    const q = (Math.round(this.h / (Math.PI / 2)) * Math.PI) / 2;
    if (Math.abs(wrap(q - this.h)) > 20 * F.DEG) return null;
    const close = F.FLOWERS.some((f) => Math.hypot(f.x - this.x, f.y - this.y) < 0.9 && Math.cos(q) * f.wy - Math.sin(q) * f.wx > 0.9);
    return close ? wrap(q) : null;
  }

  /* -------------------------------------------------- the robot runs into things */

  private rampPoly(reach: number): Poly {
    return [
      [F.RAMP_LEFT, F.FRONT - 0.03],
      [F.RAMP_RIGHT, F.FRONT - 0.03],
      [F.RAMP_RIGHT, reach],
      [F.RAMP_LEFT, reach],
    ];
  }

  private near(blocks: Hit[], poly: Poly, z0: number, z1: number, legs: Poly[] | null, low = z0) {
    const add = (h: Hit | null) => h && blocks.push(h);
    if (Math.max(Math.abs(this.x), Math.abs(this.y)) > F.WALL - 0.46 && z0 < F.WALL_TOP) for (const b of F.WALLS) add(overlap(poly, b.poly));
    if (Math.abs(this.x) < 1.1 && Math.abs(this.y) < 0.96) {
      if (low < 0.0546) for (const b of F.BARS) add(overlap(poly, b.poly));
      for (const l of legs ?? F.legs(z0, z1)) add(overlap(poly, l));
    }
    for (const f of F.FLOWERS) {
      if (Math.hypot(this.x - f.x, this.y - f.y) > 0.56) continue;
      for (const b of f.blocks) if (z0 < b.z1 - 5e-4 && z1 > b.z0 + 5e-4) add(overlap(poly, b.poly));
    }
  }

  /** the lowest ball in a FLOWER comes in over the ramp's front edge, not through the arms at its sides */
  private arms(blocks: Hit[], r: F.RampShape) {
    if (r.low > 2 * F.POLLEN.r) return;
    F.FLOWERS.forEach((f, k) => {
      if (Math.hypot(this.x - f.x, this.y - f.y) > 0.56) return;
      if (!this.pieces.some((b) => b.at === "flower" && b.flower === k && b.level === 0)) return;
      const ball = round(f.x, f.y, F.POLLEN.r);
      for (const [from, to] of [
        [F.RAMP_LEFT, F.RAMP_LEFT + ARM],
        [F.RAMP_RIGHT - ARM, F.RAMP_RIGHT],
      ]) {
        const hit = overlap(place(box(from, F.FRONT - 0.03, to, r.reach), this.x, this.y, this.h), ball);
        if (hit) blocks.push(hit);
      }
    });
  }

  private touching(ramp = this.ramp, only = false): Hit[] {
    const out: Hit[] = [];
    const r = F.rampAt(ramp);
    if (r.reach > F.FRONT) {
      this.near(out, place(this.rampPoly(r.reach), this.x, this.y, this.h), r.under, r.top, null, r.low);
      this.arms(out, r);
    }
    if (only) return out;
    this.near(out, place(F.BODY, this.x, this.y, this.h), ...F.BODY_Z, BODY_LEGS);
    const a = this.h + Math.PI + this.turret;
    this.near(out, place(F.HEAD, this.x, this.y, a), ...F.HEAD_Z, HEAD_LEGS);
    return out;
  }

  /** how deep the worst part of the robot is inside something: for the tests */
  depth() {
    return this.touching().reduce((d, h) => Math.max(d, h.depth), 0);
  }

  /** push the robot out of everything; what is left is how deep it is still in */
  private collide(): number {
    for (let i = 0; ; i++) {
      let worst: Hit | null = null;
      for (const h of this.touching()) if (!worst || h.depth > worst.depth) worst = h;
      if (!worst || worst.depth < 1e-5) return 0;
      if (i > 11) return worst.depth;
      this.push(worst);
    }
  }

  private push(h: Hit) {
    this.x += h.nx * h.depth;
    this.y += h.ny * h.depth;
    const rx = h.px - this.x;
    const ry = h.py - this.y;
    const vx = this.vx - this.w * ry;
    const vy = this.vy + this.w * rx;
    const vn = vx * h.nx + vy * h.ny;
    if (vn >= 0) return;
    const arm = rx * h.ny - ry * h.nx;
    const j = (-1.08 * vn) / (1 / F.MASS + (arm * arm) / F.INERTIA);
    this.vx += (j * h.nx) / F.MASS;
    this.vy += (j * h.ny) / F.MASS;
    this.w += (j * arm) / F.INERTIA;
    // it rubs along
    const tx = -h.ny;
    const ty = h.nx;
    const vt = vx * tx + vy * ty;
    const armT = rx * ty - ry * tx;
    const jt = clip(-vt / (1 / F.MASS + (armT * armT) / F.INERTIA), 0.2 * j);
    this.vx += (jt * tx) / F.MASS;
    this.vy += (jt * ty) / F.MASS;
    this.w += (jt * armT) / F.INERTIA;
    if (vn < -0.12) this.noises.push({ kind: "bump", speed: -vn });
  }

  private fold(down: boolean, dt: number) {
    let want = down ? F.RAMP_DOWN : F.RAMP_UP;
    if (!down) {
      // folded right back when a wall is close in front, or its tip would keep the intake off the wall
      const sin = -Math.sin(this.h);
      const cos = Math.cos(this.h);
      const ahead = 0.4 + 0.15 * Math.max(0, sin * this.vx + cos * this.vy) + (this.ramp > F.RAMP_UP + 1 ? 0.06 : 0);
      if (Math.max(Math.abs(this.x + sin * ahead), Math.abs(this.y + cos * ahead)) > F.WALL) want = F.RAMP_TUCKED;
    }
    const next = step(this.ramp, want, F.RAMP_RATE * dt);
    if (next === this.ramp) {
      this.jammed = false;
      return;
    }
    const deep = (a: number) => this.touching(a, true).reduce((d, h) => Math.max(d, h.depth), 0);
    // it pushes the robot back from a wall, but it does not go through a FLOWER or the HIVE's frame
    const jam = deep(next) > deep(this.ramp) + 0.003;
    if (jam && !this.jammed) this.noises.push({ kind: "jam" });
    if (!jam && !this.jammed && Math.abs(this.ramp - want) > 30 && (this.ramp === F.RAMP_DOWN || this.ramp >= F.RAMP_UP)) this.noises.push({ kind: "ramp" });
    this.jammed = jam;
    if (!jam) this.ramp = next;
  }

  /* ------------------------------------------------------------ shooting */

  /** the way the shot points over the field: 0 along +y */
  get aim() {
    return wrap(this.h + Math.PI + this.turret);
  }

  /** the middle of the opening that faces up */
  goal() {
    return { x: -F.HIVE_X, y: this.side * 0.4191, z: 1.4803 };
  }

  /** the launch that drops a ball into the raised CELL from here: where to point, how steep, how fast */
  solve(): { aim: number; hood: number; speed: number; hold: Hold } {
    const c = this.goal();
    const dx = c.x - this.x;
    const dy = c.y - this.y;
    const d = Math.hypot(dx, dy);
    const face = Math.atan2(-dx, dy);
    const no = (hold: Hold) => ({ aim: face, hood: 10, speed: 5.3, hold });
    if (this.tipping) return no("tipping");
    const front = -dy * this.side;
    if (front < 0.15 || Math.abs(dx) > front * Math.tan(65 * F.DEG)) return no("side");
    if (d < 0.72) return no("near");
    if (d > 2) return no("far");
    const reach = d - F.EXIT.out;
    const drop = c.z + 0.02 - F.EXIT.up;
    const t = Math.min(1, Math.max(0, (d - 0.85) / 0.2));
    const e = F.lift(18 - 8 * t);
    const flat = Math.sqrt((F.G * reach * reach) / (2 * (reach * Math.tan(e) - drop)));
    // take the robot's own speed off, so that a ball fired on the move still lands
    const ux = -Math.sin(face);
    const uy = Math.cos(face);
    const x = (ux * flat) - (this.vx - this.w * uy * F.EXIT.out);
    const y = (uy * flat) - (this.vy + this.w * ux * F.EXIT.out);
    const z = flat * Math.tan(e);
    const level = Math.hypot(x, y);
    const hood = 10 + (Math.atan2(z, level) / F.DEG - 66.4) / 0.8875;
    const speed = Math.hypot(level, z);
    const fast = Math.hypot(this.vx, this.vy) > F.FIRE_SPEED || Math.abs(this.w) > F.FIRE_TURN || hood < F.HOOD[0] || hood > F.HOOD[1] || speed < F.BALL_SPEED[0] || speed > F.BALL_SPEED[1];
    return { aim: Math.atan2(-x, y), hood, speed, hold: fast ? "fast" : null };
  }

  private shoot(c: Command, dt: number) {
    const s = this.solve();
    // the turret: straight to the angle if it can reach it, otherwise it waits at the end it is at
    const want = wrap(s.aim - this.h - Math.PI);
    const can = Math.abs(want) <= F.TURRET_LIMIT;
    const to = can ? want : (this.turret < 0 ? -1 : 1) * F.TURRET_LIMIT;
    const error = to - this.turret;
    const lead = can && Math.abs(error) < 0.5 ? -this.w : 0;
    this.turretRate = step(this.turretRate, clip(error * 16 + lead, F.TURRET_RATE), F.TURRET_PUSH * dt);
    this.turret = clip(this.turret + this.turretRate * dt, F.TURRET_LIMIT);
    this.hood = step(this.hood, Math.min(F.HOOD[1], Math.max(F.HOOD[0], s.hood)), 60 * dt);
    this.spun = Math.min(1, this.spun + dt / 0.35);

    const g = this.goal();
    const width = Math.min(5, Math.max(1, Math.atan(0.0762 / Math.hypot(g.x - this.x, g.y - this.y)) / F.DEG)) * F.DEG;
    const ready = this.load.length > 0 && this.load[0].s > F.LANE_END - 0.004;
    this.hold =
      !this.load.length ? "empty" : s.hold ? s.hold : !can ? "turret" : Math.abs(error) > width || Math.abs(this.hood - s.hood) > 1.5 || this.spun < 1 || !ready ? "aiming" : null;
    if (c.fire && !this.hold) this.volley = true;
    if (!this.load.length && this.volley) {
      this.volley = false;
      this.spun = 0;
    }
    if (!this.volley) return;
    // the gate is open: whatever is on board runs through
    for (const b of this.load) b.s += F.VOLLEY_SPEED * dt;
    const b = this.load[0];
    if (!b || b.s < F.LANE_END + 0.02) return;
    this.load.shift();
    const n = (k: number) => (this.random() + this.random() - 1) * k;
    const a = this.aim + n(0.9 * F.DEG);
    const e = F.lift(this.hood) + n(0.7 * F.DEG);
    const v = s.speed * (1 + n(0.014));
    const ux = -Math.sin(a);
    const uy = Math.cos(a);
    b.at = "loose";
    b.p = { x: this.x + ux * F.EXIT.out, y: this.y + uy * F.EXIT.out, z: F.EXIT.up };
    b.v = {
      x: ux * v * Math.cos(e) + this.vx - this.w * uy * F.EXIT.out,
      y: uy * v * Math.cos(e) + this.vy + this.w * ux * F.EXIT.out,
      z: v * Math.sin(e),
    };
    b.w = { x: uy * 157, y: -ux * 157, z: 0 };
    b.pocket = false;
    b.ghost = 0;
    this.noises.push({ kind: "shot" });
  }

  /* ------------------------------------------------------- balls on board */

  /** the FLOWER in front of the ramp, if the robot is docked at it */
  dock(): number {
    if (this.ramp > 4) return -1;
    const cos = Math.cos(this.h);
    const sin = Math.sin(this.h);
    return F.FLOWERS.findIndex((f) => {
      const dx = f.x - this.x;
      const dy = f.y - this.y;
      const ahead = -sin * dx + cos * dy;
      const right = cos * dx + sin * dy;
      return ahead > 0.29 && ahead < F.DOCK + 0.025 && Math.abs(right) < 0.1;
    });
  }

  private unload(dt: number) {
    const k = this.dock();
    if (k < 0 || k !== this.dockedAt) {
      this.dockedAt = k;
      this.docked = -0.45;
      if (k < 0) return;
    }
    this.docked += dt;
    if (this.docked < 0.235 && !(this.docked >= 0 && this.docked - dt < 0)) return;
    if (this.docked >= 0.235) this.docked = 0;
    if (this.load.length >= F.FULL || this.volley) return;
    const stack = this.pieces.filter((b) => b.at === "flower" && b.flower === k);
    const b = stack.find((o) => o.level === 0);
    if (!b) return;
    for (const o of stack)
      if (o !== b) {
        o.level--;
        o.drop += F.FLOWER_STEP;
      }
    const f = F.FLOWERS[k];
    this.take(b, 0, Math.cos(this.h) * (f.x - this.x) + Math.sin(this.h) * (f.y - this.y));
  }

  private take(b: Piece, s: number, off: number) {
    b.at = "robot";
    b.s = s;
    b.off = off;
    b.pocket = false;
    this.load.push(b);
    this.noises.push({ kind: "intake" });
  }

  private carry(dt = 0) {
    const cos = Math.cos(this.h);
    const sin = Math.sin(this.h);
    this.load.forEach((b, i) => {
      if (!this.volley) b.s = Math.min(b.s + F.LANE_SPEED * dt, Math.max(b.s, F.LANE_END - i * F.LANE_STEP));
      b.off *= Math.exp(-9 * dt);
      let k = 1;
      while (k < F.LANE.length - 1 && F.LANE_AT[k] < b.s) k++;
      const t = Math.min(1.2, (b.s - F.LANE_AT[k - 1]) / (F.LANE_AT[k] - F.LANE_AT[k - 1]));
      const f = F.LANE[k - 1][0] + (F.LANE[k][0] - F.LANE[k - 1][0]) * t;
      b.p = {
        x: this.x + cos * b.off - sin * f,
        y: this.y + sin * b.off + cos * f,
        z: F.LANE[k - 1][1] + (F.LANE[k][1] - F.LANE[k - 1][1]) * t,
      };
      b.v = { x: this.vx, y: this.vy, z: 0 };
      b.w = { x: cos * 22, y: sin * 22, z: 0 };
      if (b.s >= F.LANE_END - i * F.LANE_STEP - 1e-4) b.w = { x: 0, y: 0, z: 0 };
    });
    for (const b of this.pieces) {
      if (b.at !== "flower") continue;
      if (b.drop > 0) {
        b.v.z += F.G * dt;
        b.drop = Math.max(0, b.drop - b.v.z * dt);
        if (!b.drop) b.v.z = 0;
      }
      b.p.z = F.POLLEN.r + b.level * F.FLOWER_STEP + b.drop;
    }
  }

  /* ----------------------------------------------------------- loose balls */

  private roll(dt: number) {
    const loose = this.pieces.filter((b) => b.at === "loose");
    for (const b of loose) {
      b.ghost = Math.max(0, b.ghost - dt);
      b.v.z -= F.G * dt;
      b.p.x += b.v.x * dt;
      b.p.y += b.v.y * dt;
      b.p.z += b.v.z * dt;
      if (b.p.z < b.r) {
        b.p.z = b.r;
        b.v.z = b.v.z < -0.35 ? -0.5 * b.v.z : 0;
        const v = Math.hypot(b.v.x, b.v.y);
        // it skids when it lands and rolls out on the foam
        const slow = v ? Math.max(0, v - (b.v.z ? 0.12 * v : (0.16 + 0.55 * v) * dt)) / v : 0;
        b.v.x *= slow;
        b.v.y *= slow;
        b.w = { x: -b.v.y / b.r, y: b.v.x / b.r, z: 0 };
      }
    }
    for (let k = 0; k < 3; k++) {
      for (let i = 0; i < loose.length; i++) for (let j = i + 1; j < loose.length; j++) knock(loose[i], loose[j]);
      for (const b of loose) if (b.at === "loose") this.meetRobot(b, k === 0);
      for (const b of loose) if (b.at === "loose") this.meetField(b);
    }
    // a ball that is jammed between the robot and something solid stops the robot
    const cos = Math.cos(this.h);
    const sin = Math.sin(this.h);
    for (const b of loose) {
      if (b.at !== "loose" || b.p.z > F.BODY_Z[1]) continue;
      const dx = b.p.x - this.x;
      const dy = b.p.y - this.y;
      const r = cos * dx + sin * dy;
      const f = -sin * dx + cos * dy;
      const [d, nx, ny] = this.outside(b, r, f);
      if (d > b.r - 0.004) continue;
const ox = nx * cos - ny * sin;
      const oy = nx * sin + ny * cos;
      const { x, y } = this;
      this.push({ depth: Math.min(0.01, (b.r - d) * 0.5), nx: -ox, ny: -oy, px: b.p.x - ox * b.r, py: b.p.y - oy * b.r });
      if (this.depth() > 0.002) Object.assign(this, { x, y });
    }
  }

  /** how far a ball on the floor is from the robot's outline, in the robot's frame: POLLEN goes into the mouth, NECTAR does not */
  private outside(b: Piece, r: number, f: number): [number, number, number] {
    const inMouth = !b.nectar && (Math.abs(r) < F.MOUTH || b.pocket);
    let best: [number, number, number] = inMouth ? away(MOUTH_BODY, r, f) : away(F.BODY, r, f);
    const ramp = F.rampAt(this.ramp);
    if (ramp.under < 2 * b.r && !b.pocket) {
      const q = away(this.rampPoly(ramp.reach), r, f);
      if (q[0] < best[0]) best = q;
    }
    return best;
  }

  private meetRobot(b: Piece, first: boolean) {
    const dx = b.p.x - this.x;
    const dy = b.p.y - this.y;
    if (dx * dx + dy * dy > 0.3 || b.p.z > F.HEAD_Z[1] + b.r) return;
    const cos = Math.cos(this.h);
    const sin = Math.sin(this.h);
    let r = cos * dx + sin * dy;
    const f = -sin * dx + cos * dy;
    let n: [number, number, number] | null = null;
    let depth = 0;
    if (b.p.z > 0.12) {
      // coming down on it
      if (b.v.z > 1) return;
      const t = ball(r, f, b.p.z, b.r, F.BODY, 0, 0.2) ?? ball(r, f, b.p.z, b.r, HEAD_ROUND, 0.171, 0.345);
      if (!t) return;
      depth = t.depth;
      n = [t.nx, t.ny, t.nz];
    } else {
      const inMouth = !b.nectar && Math.abs(r) < F.MOUTH && f > 0.1 && f < F.FRONT + b.r;
      if (inMouth && this.ramp > 45) b.pocket = true;
      else if (f > F.FRONT + b.r + 0.01 || Math.abs(r) > F.MOUTH + 0.01) b.pocket = false;
      if (b.pocket && Math.abs(r) > F.MOUTH - 0.002) {
        // the side plates keep it in
        r = clip(r, F.MOUTH - 0.002);
        b.p.x = this.x + cos * r - sin * f;
        b.p.y = this.y + sin * r + cos * f;
      }
      if (first && b.pocket && f < F.ROLLER + 0.003 && this.load.length < F.FULL && !this.volley) {
        const last = this.load[this.load.length - 1];
        if (!last || last.s > F.LANE_ROLLER + 0.06) return this.take(b, F.LANE_ROLLER, r);
      }
      const [d, x, y] = this.outside(b, r, f);
      if (d >= b.r) return;
      depth = Math.min(b.r - d, 0.012);
      n = [x, y, 0];
    }
    const nx = n[0] * cos - n[1] * sin;
    const ny = n[0] * sin + n[1] * cos;
    bounce(b, depth, nx, ny, n[2], this.vx - this.w * dy, this.vy + this.w * dx, 0.35);
  }

  private meetField(b: Piece) {
    const lim = F.WALL - b.r;
    if (Math.abs(b.p.x) > lim) bounce(b, Math.abs(b.p.x) - lim, -Math.sign(b.p.x), 0, 0, 0, 0, 0.45);
    if (Math.abs(b.p.y) > lim) bounce(b, Math.abs(b.p.y) - lim, 0, -Math.sign(b.p.y), 0, 0, 0, 0.45);
    if (Math.max(Math.abs(b.p.x), Math.abs(b.p.y)) > F.WALL - 0.24 && b.p.z < F.FLOWER_TOP + b.r)
      for (const f of F.FLOWERS) this.meet(b, f.solid, 0, F.FLOWER_TOP);
    if (Math.abs(b.p.x) > 0.75 || Math.abs(b.p.y) > 0.75) return;
    if (b.p.z < 0.0546 + b.r) for (const q of F.BARS) this.meet(b, q.poly, q.z0, q.z1);
    if (b.ghost) return;
    if (b.p.z < F.LEG_TOP) for (const l of F.legs(b.p.z - 0.01, b.p.z + 0.01)) this.meet(b, l, 0, F.LEG_TOP);
    else {
      for (const q of PANELS) this.meet(b, q.poly, q.z0, q.z1);
      this.meetHives(b);
    }
  }

  private meet(b: Piece, poly: Poly, z0: number, z1: number) {
    const t = ball(b.p.x, b.p.y, b.p.z, b.r, poly, z0, z1);
    if (t) bounce(b, t.depth, t.nx, t.ny, t.nz, 0, 0, 0.4);
  }

  /** how far the CELL on this side of a HIVE is raised */
  private raise(red: boolean, side: number) {
    const up = red ? F.REST * (1 - 2 * this.tilt) : -F.REST;
    return side < 0 ? up : -up;
  }

  private meetHives(b: Piece) {
    for (const red of [true, false]) {
      const x = b.p.x - (red ? -F.HIVE_X : F.HIVE_X);
      if (Math.abs(x) > F.CELL_W + b.r) continue;
      for (const side of [1, -1]) {
        const e = this.raise(red, side);
        const c = Math.cos(e);
        const s = Math.sin(e);
        const z = b.p.z - F.PIVOT;
        const a = b.p.y * side * c + z * s;
        const h = -b.p.y * side * s + z * c;
        const open = red && side === this.side && !this.swinging;
        if (open && a > F.CELL_A[0] + b.r) {
          const [d] = away(F.CELL, x, h);
          if (d < -0.7 * b.r) {
            if (a < F.CELL_A[1] - 0.01) this.land(b, x);
            continue;
          }
        }
        const t = ball(x, h, a, b.r, F.CELL, F.CELL_A[0], F.CELL_A[1]);
        if (!t) continue;
        if (Math.hypot(b.v.x, b.v.y, b.v.z) > 1) this.noises.push({ kind: "rim" });
        bounce(b, t.depth, t.nx, side * (t.nz * c - t.ny * s), t.nz * s + t.ny * c, 0, 0, 0.35);
      }
    }
  }

  /* ------------------------------------------------------------- the HIVE */

  private get swinging() {
    return this.tipping > F.TIP_WAIT;
  }

  get inHive() {
    return this.pieces.filter((b) => b.at === "hive");
  }

  /** give a piece a place in the raised CELL */
  private sit(b: Piece, x: number, row: number) {
    b.at = "hive";
    b.row = row;
    b.seat = { x, y: F.CELL_A[0] + b.r + row * 0.0616, z: F.CELL_B + b.r };
    b.t = 0;
  }

  private land(b: Piece, x: number) {
    const inside = this.inHive;
    for (let row = 0; ; row++) {
      const here = inside.filter((o) => o.row === row);
      const free: number[] = [];
      for (let k = 0; k < 7 - (row % 2); k++) {
        const at = (k - (6 - (row % 2)) / 2) * 0.071 + (here.some((o) => o.nectar) ? 0.015 : 0);
        if (Math.abs(at) + b.r <= F.CELL_W + 0.001 && here.every((o) => Math.abs(o.seat.x - at) > o.r + b.r - 0.004)) free.push(at);
      }
      if (!free.length) continue;
      b.from = { ...b.p };
      this.sit(b, free.reduce((p, q) => (Math.abs(q - x) < Math.abs(p - x) ? q : p)), row);
      break;
    }
    this.noises.push({ kind: "land" });
  }

  /** weight times lever in the raised CELL */
  moment() {
    return this.inHive.reduce((m, b) => m + b.m * (b.seat.y * Math.cos(F.REST) - b.seat.z * Math.sin(F.REST)), 0);
  }

  private settleHive() {
    const e = this.raise(true, this.side);
    const c = Math.cos(e);
    const s = Math.sin(e);
    for (const b of this.pieces) {
      if (b.at !== "hive") continue;
      const u = 1 - (1 - b.t) ** 2;
      const y = this.side * (b.seat.y * c - b.seat.z * s);
      const z = F.PIVOT + b.seat.y * s + b.seat.z * c;
      const x = -F.HIVE_X + b.seat.x;
      b.p = { x: b.from.x + (x - b.from.x) * u, y: b.from.y + (y - b.from.y) * u, z: b.from.z + (z - b.from.z) * u };
      if (b.t === 1) b.p = { x, y, z };
    }
  }

  private tip(dt: number) {
    for (const b of this.pieces) if (b.at === "hive" && b.t < 1) b.t = Math.min(1, b.t + dt * 5);
    if (!this.tipping) {
      if (this.moment() >= F.TIP_AT) this.tipping = dt;
      return this.settleHive();
    }
    const before = this.swinging;
    this.tipping += dt;
    if (!this.swinging) return this.settleHive();
    if (!before) this.noises.push({ kind: "tip" });
    const u = Math.min(1, (this.tipping - F.TIP_WAIT) / F.TIP_TIME) ** 1.3;
    const swing = u * u * (3 - 2 * u);
    this.tilt = this.side < 0 ? swing : 1 - swing;
    this.settleHive();
    const e = this.raise(true, this.side);
    for (const b of this.inHive) {
      if (e > (-4 - (2 - Math.min(2, b.row)) * 5) * F.DEG) continue;
      // out it goes, on the side that came down
      b.at = "loose";
      b.ghost = 0.6;
      const far = Math.min(1.5, -0.45 * Math.log(1 - 0.96 * this.random()));
      b.v = { x: (this.random() - 0.5) * 0.7, y: this.side * (0.95 + far), z: -0.3 };
      b.w = { x: this.side * -20, y: 4, z: 0 };
    }
    if (u < 1) return;
    this.tipping = 0;
    this.side = this.side < 0 ? 1 : -1;
    this.tilt = this.side < 0 ? 0 : 1;
    this.tips++;
  }

  /* ------------------------------------------------------------- the score */

  get parked() {
    if (!this.moved) return false;
    if (overlap(place(F.BODY, this.x, this.y, this.h), F.LOADING)) return true;
    const { reach } = F.rampAt(this.ramp);
    return reach > F.FRONT && !!overlap(place(this.rampPoly(reach), this.x, this.y, this.h), F.LOADING);
  }

  /** what a match that ended now would give us */
  score(): Score {
    // while the HIVE goes over, what was in it still counts: the tip is not in yet
    if (!this.swinging) this.held = this.inHive.length * 2;
    const cell = this.held;
    const garden = this.pieces.filter((b) => b.at === "loose" && b.p.z < 0.06 && b.p.x < F.GARDEN.x + b.r && b.p.y < F.GARDEN.y + b.r).length;
    const park = this.parked ? 5 : 0;
    return { tips: this.tips, cell, garden, park, total: this.tips * 20 + cell + garden + park };
  }

  /** has everything come to rest after the end of a match? */
  get quiet() {
    return !this.tipping && !this.volley && this.pieces.every((b) => b.at !== "loose" || b.p.z < 0.1);
  }
}

/** the robot as a ball on the floor in front of the intake meets it: open up to the front roller */
const MOUTH_BODY: Poly = [
  [-F.MOUTH, -0.2144],
  [F.MOUTH, -0.2144],
  [F.MOUTH, F.ROLLER - F.POLLEN.r],
  [-F.MOUTH, F.ROLLER - F.POLLEN.r],
];
const HEAD_ROUND: Poly = Array.from({ length: 10 }, (_, i) => [0.15 * Math.cos((i * Math.PI) / 5), 0.15 * Math.sin((i * Math.PI) / 5)] as const);

function bounce(b: Piece, depth: number, nx: number, ny: number, nz: number, vx: number, vy: number, back: number) {
  b.p.x += nx * depth;
  b.p.y += ny * depth;
  b.p.z += nz * depth;
  const vn = (b.v.x - vx) * nx + (b.v.y - vy) * ny + b.v.z * nz;
  if (vn >= 0) return;
  const k = (1 + (vn < -0.15 ? back : 0)) * vn;
  b.v.x -= k * nx;
  b.v.y -= k * ny;
  b.v.z -= k * nz;
}

function knock(a: Piece, b: Piece) {
  if (a.at !== "loose" || b.at !== "loose") return;
  const dx = a.p.x - b.p.x;
  const dy = a.p.y - b.p.y;
  const dz = a.p.z - b.p.z;
  const r = a.r + b.r;
  const q = dx * dx + dy * dy + dz * dz;
  if (q >= r * r || q < 1e-12) return;
  const d = Math.sqrt(q);
  const nx = dx / d;
  const ny = dy / d;
  const nz = dz / d;
  const share = b.m / (a.m + b.m);
  const out = r - d;
  a.p.x += nx * out * share;
  a.p.y += ny * out * share;
  a.p.z += nz * out * share;
  b.p.x -= nx * out * (1 - share);
  b.p.y -= ny * out * (1 - share);
  b.p.z -= nz * out * (1 - share);
  const vn = (a.v.x - b.v.x) * nx + (a.v.y - b.v.y) * ny + (a.v.z - b.v.z) * nz;
  if (vn >= 0) return;
  const j = -(1 + (vn < -0.15 ? 0.5 : 0)) * vn;
  a.v.x += j * share * nx;
  a.v.y += j * share * ny;
  a.v.z += j * share * nz;
  b.v.x -= j * (1 - share) * nx;
  b.v.y -= j * (1 - share) * ny;
  b.v.z -= j * (1 - share) * nz;
}
