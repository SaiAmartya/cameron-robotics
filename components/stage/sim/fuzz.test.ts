import assert from "node:assert/strict";
import { test } from "node:test";
import { dice } from "./dice.ts";
import * as F from "./facts.ts";
import { Sim, sticks, type Command } from "./sim.ts";

const [from, to] = (process.env.SEEDS ?? "1-6").split("-").map(Number);
const still: Command = { vx: 0, vy: 0, turn: 0, rampDown: false, fire: false };

test("nothing on the field for long random driving: no overlaps, no lost pieces, no wild numbers", () => {
  let worst = 0;
  let ms = 0;
  let sim = 0;
  for (let seed = from; seed <= to; seed++) {
    const r = dice(seed * 77);
    const s = new Sim(dice(seed));
    let c: Command = still;
    for (let k = 0; k < 60 * 60; k++) {
      if (k % 25 === 0) {
        const q = r() < 0.7 ? 1 : r();
        c = {
          ...sticks({ forward: (r() * 2 - 1) * 1.6 * q, left: (r() * 2 - 1) * 1.6 * q, turn: r() < 0.5 ? 0 : r() * 2 - 1, slow: r() < 0.1 }, s.h),
          rampDown: r() < 0.3,
          fire: r() < 0.5,
        };
      }
      const t = performance.now();
      s.run(1 / 60, c);
      ms += performance.now() - t;
      sim += 1 / 60;
      const deep = s.depth();
      if (deep > worst) worst = deep;
      assert.ok(deep < 0.003, `seed ${seed}, ${(k / 60).toFixed(2)} s: ${deep} m inside something at ${s.x.toFixed(3)}, ${s.y.toFixed(3)}, ${s.h.toFixed(2)}, ramp ${s.ramp}`);
      assert.ok(Math.abs(s.x) < F.WALL && Math.abs(s.y) < F.WALL && Number.isFinite(s.h + s.vx + s.vy + s.w));
      assert.ok(Math.hypot(s.vx, s.vy) < 2.2 && Math.abs(s.w) < 9, `speed ${Math.hypot(s.vx, s.vy)} ${s.w}`);
      assert.ok(Math.abs(s.turret) <= F.TURRET_LIMIT + 1e-9);
      assert.equal(s.pieces.length, 43);
      assert.ok(s.load.length <= 4);
      for (const b of s.pieces) {
        const { x, y, z } = b.p;
        assert.ok(Number.isFinite(x + y + z), "a number");
        if (b.at !== "loose") continue;
        assert.ok(Math.abs(x) < F.WALL + 0.01 && Math.abs(y) < F.WALL + 0.01 && z > b.r - 0.02 && z < 4, `seed ${seed}: ball at ${x}, ${y}, ${z}`);
        assert.ok(Math.hypot(b.v.x, b.v.y, b.v.z) < 14, `seed ${seed}: ball speed ${Math.hypot(b.v.x, b.v.y, b.v.z)}`);
      }
    }
  }
  console.log(`   seeds ${from} to ${to}: worst overlap ${(worst * 1000).toFixed(2)} mm, ${((ms / sim) * (1 / 60)).toFixed(3)} ms a picture`);
});
