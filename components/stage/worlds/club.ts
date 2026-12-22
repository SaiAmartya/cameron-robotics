import * as THREE from "three";
import { aim, clamp, damp, keys, Studio, studioLight, type Frame, type World } from "../look";
import type { Pack } from "../pack";
import { Robot } from "../robot";

/** One robot in the four steps the club works in: it starts white, gets its motors, comes alive, gets its colours. */
export class Club implements World {
  readonly studio: Studio;
  private robot?: Robot;
  private stage = 0;
  private live = 0;
  /** 0 to 3 */
  step = 0;

  constructor(renderer: THREE.WebGLRenderer) {
    const s = (this.studio = new Studio(
      { near: "#ffffff", far: "#e9e6da", shadow: "#6b6655", shadowOpacity: 0.32, glow: [0.3, 0.1, 1.1] },
      { shadowArea: 1 },
    ));
    s.scene.environment = studioLight(renderer, { wall: "#ffffff", floor: "#e4e0d2", wallLevel: 0.75, key: 0.75 });
    s.scene.environmentIntensity = 0.85;
    s.sun.intensity = 2.2;
    s.sun.position.set(-1.3, 1.4, 3.6);
  }

  attach(robot: Pack) {
    this.robot = new Robot(robot);
    this.robot.contact.material.uniforms.uColor.value.set("#45402f");
    this.studio.scene.add(this.robot.root);
  }

  update(f: Frame) {
    const wide = f.aspect > 1;
    const lean = f.still ? 0 : 1;
    this.step = Math.min(3, Math.floor(clamp(f.p) * 4));
    const [az, el, r] = keys(f.p, [
      [0, 205, 20, 0.36],
      [0.35, 160, 24, 0.33],
      [0.65, 120, 18, 0.32],
      [1, 60, 22, 0.35],
    ]);
    aim(
      this.studio.camera,
      { target: [0, 0, 0.16], az: az + f.px * 5 * lean, el: el + f.py * 2 * lean, r: r * (wide ? 1.1 : 0.88), fov: 26, shift: [wide ? 0.42 : 0, wide ? 0.1 : 0.4] },
      f,
    );
    const robot = this.robot;
    if (!robot) return;
    this.stage = f.still ? this.step : damp(this.stage, this.step, 6, f.dt);
    this.live = damp(this.live, this.step >= 2 ? 1 : 0, 4, f.dt) * lean;
    robot.progress(this.stage, "#ece9e0");
    // from the third step on it looks at the pointer and everything runs
    const look = f.seen ? f.px * -1.5 : Math.sin(f.time * 0.9) * 0.8;
    robot.yaw = damp(robot.yaw, Math.PI + this.live * look, 9, f.dt);
    robot.hood = 8 + this.live * (f.seen ? (f.py + 1) * 7 : 6 + Math.sin(f.time * 1.7) * 6);
    robot.drive(this.live * 0.8, 0, 0, f.dt);
    robot.spin(16 * this.live, 90 * this.live, f.dt);
    robot.pose();
  }
}
