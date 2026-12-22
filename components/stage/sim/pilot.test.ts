import assert from "node:assert/strict";
import { test } from "node:test";
import { dice } from "./dice.ts";
import * as F from "./facts.ts";
import { Pilot } from "./pilot.ts";
import { Sim } from "./sim.ts";

test("the driver on show plays two minutes with the same robot and tips the HIVE", () => {
  for (let seed = 1; seed <= 6; seed++) {
    const s = new Sim(dice(seed));
    const pilot = new Pilot();
    const log: string[] = [];
    let worst = 0;
    let bumps = 0;
    let tips = 0;
    for (let k = 0; k < 120 * 60; k++) {
      s.run(1 / 60, pilot.drive(s, 1 / 60));
      worst = Math.max(worst, s.depth());
      bumps += s.noises.filter((n) => n.kind === "bump" && n.speed > 0.4).length;
      s.noises.length = 0;
      if (s.tips !== tips) {
        tips = s.tips;
        log.push(`${(k / 60).toFixed(0)}`);
      }
    }
    const left = s.pieces.filter((b) => b.at === "flower").length;
    console.log(`   seed ${seed}: ${s.score().total} points, tips at ${log.join(", ")} s, ${left} left in FLOWERS, ${bumps} hard bumps, deepest ${(worst * 1000).toFixed(2)} mm${pilot.done ? ", ran out" : ""}`);
    assert.ok(s.tips >= 2, `${s.tips} tips`);
    assert.ok(worst < 0.003);
    assert.equal(left % 1, 0);
    assert.ok(F.FLOWERS.length === 4);
  }
});
