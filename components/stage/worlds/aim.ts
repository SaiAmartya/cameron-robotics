import * as THREE from "three";
import { aim, clamp, keys, mix, onScreen, smooth, Studio, studioLight, type Frame, type World } from "../look";
import { packMesh, runs, type Pack } from "../pack";
import { Field } from "../field";
import { Robot, wrap } from "../robot";
import { BLUE_NECTAR } from "./match";
import pass from "../pass.json";

const TRACE = pass as unknown as { dt: number; t0: number; robot: number[][]; balls: (number[] | null)[][] };

/**
 * One simulated volley (the robot slides past the HIVE and turns while it fires four),
 * played by the scroll bar: scroll slowly and the balls hang in the air.
 */
export class Aim implements World {
  readonly studio: Studio;
  private robot?: Robot;
  private field?: Field;
  private balls: THREE.Object3D[] = [];
  private nectar: THREE.Object3D[] = [];
  private lastX = 0;

  constructor(renderer: THREE.WebGLRenderer) {
    const s = (this.studio = new Studio(
      { near: "#ffe14a", far: "#f7a600", shadow: "#8a4a00", shadowOpacity: 0.42, glow: [0.1, 0.2, 1.2] },
      { shadowArea: 2.1 },
    ));
    s.scene.environment = studioLight(renderer, { wall: "#ffd95a", floor: "#f2b21a", wallLevel: 0.7, key: 0.8 });
    s.scene.environmentIntensity = 0.85;
    s.sun.position.set(-1.8, -1.4, 3.6);
    s.lamp = 0.1;
    s.sun.target.position.set(-0.4, -0.7, 0);
  }

  attach(robot: Pack, field: Pack, glass: Pack, pollen: Pack, nectar: Pack) {
    const scene = this.studio.scene;
    this.robot = new Robot(robot);
    this.robot.contact.material.uniforms.uColor.value.set("#6b3a00");
    this.field = new Field(field, glass);
    this.field.reach = 1.25;
    scene.add(this.robot.root, this.field.group);
    const one = (pack: Pack, n: number, list: THREE.Object3D[], tint?: string) => {
      const { mesh, uniforms } = packMesh(pack);
      if (tint) {
        uniforms.uTint.value.set(tint);
        uniforms.uTintAmount.value = 1;
      }
      for (let i = 0; i < n; i++) {
        const m = new THREE.Mesh(mesh.geometry, mesh.material);
        m.customDepthMaterial = mesh.customDepthMaterial;
        m.castShadow = true;
        m.frustumCulled = false;
        runs(m, pack);
        list.push(m);
        scene.add(m);
      }
    };
    one(pollen, 4, this.balls);
    one(nectar, 3, this.nectar);
    one(nectar, 3, this.nectar, BLUE_NECTAR);
    [
      [-0.48, -0.243], [-0.373, -0.243], [-0.265, -0.243],
      [0.222, 0.243], [0.346, 0.243], [0.463, 0.243],
    ].forEach(([x, y], i) => this.nectar[i].position.set(x, y, 1.266));
  }

  door(): [number, number] {
    const [x, y] = onScreen(P.set(-0.32, -0.42, 1.48), this.studio.camera);
    return [x, y];
  }

  update(f: Frame) {
    const wide = f.aspect > 1;
    const lean = f.still ? 0 : 1;
    // the volley fills the middle of the stretch: slow while the balls fly
    const [t] = keys(clamp(f.p), [
      [0, -0.62],
      [0.2, -0.06],
      [0.74, 0.62],
      [0.88, 1.15],
      [1, 1.7],
    ]);
    const n = clamp((t - TRACE.t0) / TRACE.dt, 0, TRACE.robot.length - 1.001);
    const i = Math.floor(n);
    const u = n - i;
    const lerp = (a: number[], b: number[]) => a.map((v, k) => mix(v, b[k], u));
    const [x, y, h, a] = lerp(TRACE.robot[i], TRACE.robot[i + 1]);

    const [az, el, tx, ty, tz, r, sx] = keys(f.p, [
      [0, 28, 14, -0.7, -0.9, 0.72, 1.02, wide ? 0.24 : -0.2],
      [0.35, 12, 8, -0.5, -0.9, 0.74, 0.96, wide ? 0.26 : -0.2],
      [0.75, -14, 4, -0.4, -0.75, 0.8, 1.0, wide ? 0.28 : -0.2],
      [1, -34, 9, -0.35, -0.6, 0.98, 0.86, wide ? 0.28 : -0.2],
    ]);
    aim(
      this.studio.camera,
      { target: [tx, ty, tz], az: az + f.px * 4 * lean, el: el + f.py * 2 * lean, r: r * (wide ? 1.05 : 0.9), fov: 34, shift: [sx, wide ? 0 : 0.34 + 0.24 * smooth(0.6, 1, f.p)] },
      f,
    );
    if (!this.robot || !this.field) return;
    const robot = this.robot;
    const heading = h - Math.PI / 2;
    robot.drive((x - this.lastX) * Math.cos(h), (x - this.lastX) * Math.sin(h), 0, 1);
    this.lastX = x;
    robot.place(x, y, heading);
    robot.yaw = wrap(a - h);
    robot.hood = 10;
    robot.spin(8 * lean, 40 * lean, f.dt);
    robot.pose();
    this.field.pose();
    this.balls.forEach((b, k) => {
      const p0 = TRACE.balls[k][i];
      const p1 = TRACE.balls[k][i + 1];
      b.visible = !!p0 && !!p1;
      const first = TRACE.balls[k].findIndex((p) => p);
      if (p0 && p1) {
        const p = lerp(p0, p1);
        b.position.set(p[0], p[1], p[2]);
        const age = (n - first) * TRACE.dt;
        b.quaternion.setFromAxisAngle(P.set(Math.sin(a), -Math.cos(a), 0), age * 24);
      }
    });
  }
}

const P = new THREE.Vector3();
