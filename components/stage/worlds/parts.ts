import * as THREE from "three";
import { Balls } from "../balls";
import { aim, clamp, keys, mix, onScreen, RAD, smooth, Studio, studioLight, type Frame, type World } from "../look";
import type { Pack } from "../pack";
import { Robot } from "../robot";
import { G, lift } from "../sim/facts.ts";

export type Label = { x: number; y: number; on: number };

/** the bullet points take the first part of the scroll, in equal steps; then the robot comes apart */
const SHOWN = 0.42;
const STEPS = 5;
/** where the shooter looks meanwhile: over the robot's rear, a little to the side */
const GOAL = Math.PI - 0.75;
/** it drives straight across the picture as seen from here */
const ACROSS = 205 * RAD;
const VOLLEY = 4;
const SPEED = 5.2;

/** Robot Two: it does what the bullet points say, then the scroll bar takes it apart and puts it together again. */
export class Parts implements World {
  readonly studio: Studio;
  private robot?: Robot;
  private balls?: Balls;
  private anchors: { rest: THREE.Vector3; out: THREE.Vector3; delay: number; joint: number }[] = [];
  private last = { x: 0, y: 0, h: 0 };
  readonly labels: Label[] = [];

  constructor(renderer: THREE.WebGLRenderer) {
    const s = (this.studio = new Studio(
      { near: "#ffffff", far: "#d5dae3", shadow: "#4d5568", shadowOpacity: 0.34, glow: [0.1, 0.15, 1.1] },
      { shadowArea: 1.1 },
    ));
    s.scene.environment = studioLight(renderer, { wall: "#ffffff", floor: "#cfd6e2", wallLevel: 0.75, key: 0.8 });
    s.scene.environmentIntensity = 0.85;
    s.sun.intensity = 2.3;
    s.sun.position.set(1.4, 1.2, 3.6);
  }

  attach(pack: Pack, pollen: Pack, places: readonly (readonly number[])[]) {
    this.robot = new Robot(pack);
    this.balls = new Balls(pollen, VOLLEY);
    this.robot.contact.material.uniforms.uColor.value.set("#3a4152");
    this.studio.scene.add(this.robot.root, this.balls.group);
    const data = pack.table.image.data as Float32Array;
    this.anchors = places.map(([x, y, z]) => {
      const rest = new THREE.Vector3(x, y, z);
      let best = 0;
      let near = Infinity;
      for (let r = 0; r < pack.rows; r++) {
        const d = r * 16;
        const k = (data[d + 12] - x) ** 2 + (data[d + 13] - y) ** 2 + (data[d + 14] - z) ** 2;
        if (k < near) {
          near = k;
          best = d;
        }
      }
      this.labels.push({ x: 0, y: 0, on: 0 });
      return { rest, out: new THREE.Vector3(data[best], data[best + 1], data[best + 2]), delay: data[best + 3], joint: data[best + 10] };
    });
  }

  door(): [number, number] {
    const [x, y] = onScreen(P.set(0, 0, 0.3), this.studio.camera);
    return [x, y];
  }

  update(f: Frame) {
    const wide = f.aspect > 1;
    const lean = f.still ? 0 : 1;
    const apart = smooth(0.46, 0.664, f.p) * (1 - smooth(0.844, 0.988, f.p));
    const step = SHOWN / STEPS;
    // taken apart the way it is drawn in CAD: the shooter over the intake, the ramp down
    const drawn = smooth(SHOWN, 0.56, f.p);
    // the last two are for a tall screen, where the words stand below the robot: how much fits, how far up
    const [az, el, z, r, sx, sy, narrow, high] = keys(f.p, [
      [0, 212, 20, 0.15, 0.36, 0.42, 0.04, 0.36, 0.45],
      [step * 1.5, 204, 32, 0.17, 0.38, 0.44, 0.04, 0.38, 0.45],
      [step * 2.5, 205, 28, 0.14, 0.47, 0.44, 0.04, 0.47, 0.45],
      [step * 3.5, 236, 13, 0.24, 0.27, 0.5, 0.04, 0.34, 0.5],
      [step * 4.5, 222, 7, 0.6, 0.72, 0.44, 0.02, 0.7, 0.52],
      [0.45, 199, 12, 0.42, 0.61, 0.32, 0.03, 0.57, 0.5],
      [0.52, 176, 18, 0.24, 0.5, 0.2, 0.05, 0.43, 0.14],
      [0.676, 214, 15, 0.3, 0.72, 0, 0, 0.62, 0.14],
      [0.844, 262, 13, 0.3, 0.72, 0, 0, 0.62, 0.14],
      [1, 318, 14, 0.18, 0.36, -0.36, 0.1, 0.31, 0.14],
    ]);
    aim(
      this.studio.camera,
      {
        target: [0, 0, z],
        az: az + f.px * 5 * lean,
        el: el + f.py * 2 * lean,
        // in a window that is hardly wider than tall it keeps off the words
        r: wide ? r * Math.max(1, 1.8 / f.aspect) : narrow,
        fov: 26,
        shift: wide ? [sx, sy] : [0, high],
      },
      f,
    );
    const { robot, last } = this;
    if (!robot) return;

    // how far through each bullet point
    const k = f.p / step;
    const q = (n: number) => clamp(k - n);
    // it turns under its shooter, then goes straight to and fro while it turns back
    const h = -150 * RAD * smooth(0.1, 1, q(1)) * (1 - smooth(0.1, 0.9, q(2)));
    const go = Math.sin(smooth(0.05, 0.95, q(2)) * Math.PI * 2) * 0.17;
    const x = Math.cos(ACROSS) * go;
    const y = -Math.sin(ACROSS) * go;
    robot.place(x, y, h);
    const [dx, dy] = [x - last.x, y - last.y];
    robot.drive(Math.cos(h) * dy - Math.sin(h) * dx, Math.cos(h) * dx + Math.sin(h) * dy, h - last.h, 1);
    this.last = { x, y, h };

    // together again it folds the ramp up and turns the shooter back to where it can really look
    const again = smooth(0.87, 0.99, f.p);
    const look = mix(Math.PI, GOAL, smooth(0.8, 1.1, k));
    robot.yaw = mix(look - h, again * 1.3, drawn);
    robot.ramp = 85 * mix(1 - smooth(0.1, 0.5, k) * (1 - smooth(0.75, 1.15, k)), again, drawn);
    const arc = smooth(0.1, 0.45, q(3)) - 0.7 * smooth(0.55, 0.9, q(3));
    robot.hood = 6 + 18 * arc * (1 - drawn);
    robot.explode = apart;
    robot.spin(2.2 * lean, 9 * lean, f.dt);
    robot.pose();
    this.volley((k - 4) * 0.42);

    this.anchors.forEach((a, i) => {
      const t = Math.min(1, Math.max(0, apart * 1.55 - a.delay * 0.55));
      const out = t * t * (3 - 2 * t);
      P.copy(a.rest).applyMatrix4(robot.uniforms.uG.value[a.joint]).addScaledVector(a.out, out).sub(Robot.AXIS);
      const [x, y] = onScreen(P, this.studio.camera);
      const l = this.labels[i];
      l.x = x;
      l.y = y;
      const start = 0.616 + (i / this.anchors.length) * 0.108;
      l.on = f.p > start && f.p < 0.868 ? 1 : 0;
    });
  }

  /** four balls one behind the other, as far on their way as the scroll bar says */
  private volley(time: number) {
    const up = lift(6 + 18 * 0.3);
    this.balls?.list.forEach((b, i) => {
      const t = time - i * 0.058;
      const out = Robot.EXIT.out + Math.cos(up) * SPEED * t;
      b.mesh.visible = t > 0 && time < 0.6;
      b.mesh.position.set(-Math.sin(GOAL) * out, Math.cos(GOAL) * out, Robot.EXIT.up + Math.sin(up) * SPEED * t - (G / 2) * t * t);
      b.mesh.quaternion.setFromAxisAngle(SPIN, 24 * t + i);
    });
  }
}

const P = new THREE.Vector3();
const SPIN = new THREE.Vector3(Math.cos(GOAL), Math.sin(GOAL), 0);
