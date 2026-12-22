import assert from "node:assert/strict";
import { test } from "node:test";
import * as F from "./facts.ts";
import { Sim, sticks, wrap, type Command } from "./sim.ts";
import { dice } from "./dice.ts";

const still: Command = { vx: 0, vy: 0, turn: 0, rampDown: false, fire: false };
const put = (s: Sim, x: number, y: number, h: number) => {
  Object.assign(s, { x, y, h, vx: 0, vy: 0, w: 0 });
};
const go = (s: Sim, seconds: number, c: Partial<Command> = {}) => {
  for (let t = 0; t < seconds; t += 1 / 60) s.run(1 / 60, { ...still, ...c });
};
const near = (a: number, b: number, by: number, what: string) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} is not ${b} ± ${by}`);

test("the stick is field-centric, whatever way the robot faces", () => {
  for (const h of [0, 1, 2, 3, -2, -1]) {
    const s = new Sim(dice(1));
    s.load = [];
    put(s, -1, -1, h);
    go(s, 0.8, sticks({ forward: 1, left: 0, turn: 0 }, s.h));
    assert.ok(s.x > -0.4, `forward goes away from the driver at heading ${h}: x ${s.x}`);
    near(s.y, -1, 0.02, "and nowhere else");
    near(wrap(s.h - h), 0, 0.03, "without turning");
  }
});

test("robot-centric: the stick follows the intake", () => {
  const c = sticks({ forward: 1, left: 0, turn: 0, robotCentric: true }, Math.PI / 2);
  near(c.vx, -F.STICK, 1e-9, "heading 90 drives toward the red wall");
  near(c.vy, 0, 1e-9, "only");
});

test("speeds stay inside the drivetrain's", () => {
  const s = new Sim(dice(1));
  put(s, -1.1, 0, 0);
  go(s, 1, { vx: 0, vy: 1.605 });
  assert.ok(Math.hypot(s.vx, s.vy) < 1.62);
  put(s, 0, -1.1, 0);
  go(s, 0.7, { vx: 1.605 });
  assert.ok(Math.abs(s.vx) <= F.TOP_SIDEWAYS + 0.01, `sideways ${s.vx}`);
});

test("the turret never passes its limits, and goes the long way round", () => {
  const s = new Sim(dice(2));
  put(s, -F.HIVE_X, -1.3, 0);
  let before = s.turret;
  for (let k = 0; k < 60 * 20; k++) {
    s.run(1 / 60, { ...still, turn: 2 });
    assert.ok(Math.abs(s.turret) <= F.TURRET_LIMIT + 1e-9);
    assert.ok(Math.abs(s.turret - before) < F.TURRET_RATE / 60 + 0.03, `jump of ${s.turret - before}`);
    before = s.turret;
  }
  // facing the HIVE: the shot would have to leave over the intake
  put(s, -F.HIVE_X, -1.25, 0);
  go(s, 2);
  assert.equal(s.hold, "turret");
  near(Math.abs(s.turret), F.TURRET_LIMIT, 1e-6, "it waits at the end");
  put(s, -F.HIVE_X, -1.25, 25 * F.DEG);
  go(s, 2);
  assert.equal(s.hold, null);
});

test("a FLOWER: ramp down, drive in, four POLLEN, back out, ramp up", () => {
  F.FLOWERS.forEach((f, k) => {
    const s = new Sim(dice(3));
    s.pieces = s.pieces.filter((b) => b.at !== "robot");
    s.load = [];
    const h = Math.atan2(-f.wx, f.wy);
    put(s, f.x - f.wx * 0.62, f.y - f.wy * 0.62, h);
    go(s, 0.7, { rampDown: true });
    assert.ok(s.ramp < 1, `ramp is down: ${s.ramp}`);
    go(s, 1.2, { rampDown: true, vx: f.wx * 0.5, vy: f.wy * 0.5 });
    near(Math.hypot(f.x - s.x, f.y - s.y), F.DOCK, 0.006, "docked");
    assert.equal(s.dock(), k);
    go(s, 1.6, { rampDown: true, vx: f.wx * 0.2, vy: f.wy * 0.2 });
    assert.equal(s.load.length, 4);
    // it cannot rise while it is under the FLOWER
    go(s, 0.5, { vx: f.wx * 0.2, vy: f.wy * 0.2 });
    assert.ok(s.ramp < 25 && s.jammed, `ramp held at ${s.ramp}`);
    go(s, 0.8, { vx: -f.wx * 0.8, vy: -f.wy * 0.8 });
    near(s.ramp, F.RAMP_UP, 0.1, "ramp up again");
  });
});

test("the POLLEN in a FLOWER gets onto the lowered ramp from the front, never through its sides", () => {
  const f = F.FLOWERS.find((o) => o.wy < -0.5)!;
  const { reach } = F.rampAt(F.RAMP_DOWN);
  for (const speed of [0.3, 0.8, -0.3, -0.8]) {
    for (const deep of [0.003, 0.012, 0.03]) {
      const s = new Sim(dice(7));
      put(s, f.x - Math.sign(speed) * 0.4, f.y + F.DOCK + deep, Math.PI);
      s.ramp = F.RAMP_DOWN;
      let was = [9, 9];
      let bumped = false;
      for (let t = 0; t < 2.5; t += 1 / 240) {
        go(s, 1 / 240, { rampDown: true, vx: speed });
        const [dx, dy] = [f.x - s.x, f.y - s.y];
        const now = [Math.cos(s.h) * dx + Math.sin(s.h) * dy, -Math.sin(s.h) * dx + Math.cos(s.h) * dy];
        const on = ([r, a]: number[]) => r > F.RAMP_LEFT && r < F.RAMP_RIGHT && a < reach - 0.01;
        if (on(now) && !on(was)) assert.ok(was[1] >= reach - 0.02, `came in through the side at ${was}`);
        was = now;
        bumped ||= Math.abs(wrap(s.h - Math.PI)) > 0.02 || Math.abs(s.vx) < Math.abs(speed) * 0.3;
        assert.ok(s.depth() < 2e-3);
      }
      assert.ok(bumped, "it feels the FLOWER");
    }
  }
});

test("with the ramp down the robot turns by itself only when it drives up to a FLOWER", () => {
  const s = new Sim(dice(8));
  put(s, 1.05, 0, 12 * F.DEG);
  go(s, 1.5, { rampDown: true });
  near(s.h, 12 * F.DEG, 1e-3, "standing");
  go(s, 0.5, { rampDown: true, vy: -0.5 });
  near(s.h, 12 * F.DEG, 0.02, "driving in the open");
});

test("the points for the raised CELL stay until its tip counts", () => {
  const s = new Sim(dice(9));
  put(s, -0.32, -1.4, Math.PI / 2);
  go(s, 1);
  let most = s.score().total;
  const start = most;
  for (let t = 0; t < 6 && !s.tips; t += 1 / 60) {
    go(s, 1 / 60, { fire: t < 0.4 });
    const { total } = s.score();
    assert.ok(total >= most, `points went down from ${most} to ${total}`);
    most = total;
  }
  assert.equal(s.tips, 1);
  assert.ok(most >= start + 14, `${start} to ${most}`);
});

test("the ramp does not go through a wall, a FLOWER or the HIVE's frame", () => {
  // raised, it holds the robot off a FLOWER
  const s = new Sim(dice(4));
  const f = F.FLOWERS[1];
  put(s, f.x, f.y - 0.6, 0);
  go(s, 2, { vy: 0.8 });
  assert.ok(s.depth() < 2e-3);
  assert.ok(f.y - s.y > 0.3, `raised ramp ends at ${f.y - s.y}`);
  assert.equal(s.load.length, 4);
  // folded right back, the intake reaches the wall; lowered, the ramp pushes the robot away from it
  put(s, 1.2, 1.4, 0);
  go(s, 1.5, { vy: 0.8 });
  near(F.WALL - s.y, 0.2475, 0.004, "intake at the wall");
  go(s, 1.5, { rampDown: true });
  assert.ok(F.WALL - s.y > 0.349, `pushed back to ${F.WALL - s.y}`);
  assert.ok(s.depth() < 2e-3);
});

test("the lowered ramp pushes balls, the raised one passes over them and the intake takes them", () => {
  for (const down of [true, false]) {
    const s = new Sim(dice(5));
    s.load = [];
    s.pieces = s.pieces.filter((b) => b.nectar || b.at === "flower");
    s.pieces.push({ ...structuredClone(s.pieces[0]), nectar: false, at: "loose", r: F.POLLEN.r, m: F.POLLEN.m, p: { x: 1.1, y: 0, z: F.POLLEN.r } });
    const b = s.pieces[s.pieces.length - 1];
    put(s, 1.1, -1, 0);
    s.ramp = down ? 0 : F.RAMP_UP;
    go(s, 1.3, { vy: 1, rampDown: down });
    if (down) assert.ok(b.at === "loose" && b.p.y > s.y + 0.36, "pushed ahead of the ramp");
    else assert.equal(b.at, "robot");
  }
});

test("NECTAR does not go in", () => {
  const s = new Sim(dice(6));
  s.load = [];
  const b = s.pieces.find((o) => o.nectar)!;
  b.at = "loose";
  b.p = { x: 1.1, y: 0, z: b.r };
  put(s, 1.1, -1, 0);
  go(s, 1.2, { vy: 1 });
  assert.equal(b.at, "loose");
  assert.ok(b.p.y > s.y + F.FRONT, "it is pushed");
});

test("volleys land in the raised CELL; three POLLEN on the NECTAR tip it, then it takes eight", () => {
  let shots = 0;
  let landed = 0;
  for (const [x, y] of [[-0.32, -1.62], [-0.32, -1.35], [-0.8, -1.3], [0.1, -1.4], [-1.0, -1.45], [-0.32, -1.85 + 0.2]]) {
    for (let seed = 1; seed <= 10; seed++) {
      const s = new Sim(dice(seed));
      put(s, x, y, Math.PI / 2);
      go(s, 1);
      assert.equal(s.hold, null, `ready at ${x},${y}: ${s.hold}`);
      go(s, 0.4, { fire: true });
      shots += 4;
      go(s, 0.9);
      landed += s.inHive.length - 3;
      go(s, 4);
    }
  }
  assert.ok(landed / shots > 0.8, `${landed} of ${shots}`);
  console.log(`   ${landed} of ${shots} landed`);
  const s = new Sim(dice(9));
  put(s, -0.32, -1.4, Math.PI / 2);
  go(s, 1);
  go(s, 0.4, { fire: true });
  go(s, 4);
  assert.equal(s.tips, 1);
  assert.equal(s.side, 1);
  assert.ok(s.inHive.length <= 1);
});
