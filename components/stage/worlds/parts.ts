import * as THREE from "three";
import { aim, keys, onScreen, smooth, Studio, studioLight, type Frame, type World } from "../look";
import type { Pack } from "../pack";
import { Robot } from "../robot";

export type Label = { x: number; y: number; on: number };

/** The CAD, taken apart and put together again by the scroll bar. */
export class Parts implements World {
  readonly studio: Studio;
  private robot?: Robot;
  private anchors: { rest: THREE.Vector3; out: THREE.Vector3; delay: number }[] = [];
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

  attach(pack: Pack, places: readonly (readonly number[])[]) {
    this.robot = new Robot(pack);
    this.robot.contact.material.uniforms.uColor.value.set("#3a4152");
    this.studio.scene.add(this.robot.root);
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
      return { rest, out: new THREE.Vector3(data[best], data[best + 1], data[best + 2]), delay: data[best + 3] };
    });
  }

  door(): [number, number] {
    const [x, y] = onScreen(P.set(0, 0, 0.3), this.studio.camera);
    return [x, y];
  }

  update(f: Frame) {
    const robot = this.robot;
    const wide = f.aspect > 1;
    const apart = smooth(0.1, 0.44, f.p) * (1 - smooth(0.74, 0.98, f.p));
    const [az, el, z, r, sx, sy] = keys(f.p, [
      [0, 152, 16, 0.17, 0.37, wide ? 0.42 : 0, 0.1],
      [0.2, 176, 18, 0.24, 0.5, wide ? 0.2 : 0, 0.05],
      [0.46, 214, 15, 0.3, 0.72, 0, 0],
      [0.74, 262, 13, 0.3, 0.72, 0, 0],
      [1, 318, 14, 0.18, 0.36, wide ? -0.36 : 0, 0.1],
    ]);
    const lean = f.still ? 0 : 1;
    aim(
      this.studio.camera,
      { target: [0, 0, z], az: az + f.px * 5 * lean, el: el + f.py * 2 * lean, r: r * (wide ? 1 : 0.86), fov: 26, shift: [sx, wide ? sy : 0.14] },
      f,
    );
    if (!robot) return;
    robot.place(0, 0, 0);
    robot.explode = apart;
    // the way it is drawn in CAD
    robot.yaw = robot.ramp = 0;
    robot.hood = 6;
    robot.spin(2.2 * lean, 9 * lean, f.dt);
    robot.pose();
    this.anchors.forEach((a, i) => {
      const t = Math.min(1, Math.max(0, apart * 1.55 - a.delay * 0.55));
      const out = t * t * (3 - 2 * t);
      P.copy(a.rest).addScaledVector(a.out, out).sub(Robot.AXIS);
      const [x, y] = onScreen(P, this.studio.camera);
      const l = this.labels[i];
      l.x = x;
      l.y = y;
      const n = this.anchors.length;
      const start = 0.36 + (i / n) * 0.18;
      l.on = f.p > start && f.p < 0.78 ? 1 : 0;
    });
  }
}

const P = new THREE.Vector3();
