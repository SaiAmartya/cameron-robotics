import * as THREE from "three";
import { aim, clamp, damp, keys, onScreen, smooth, Studio, studioLight, type Frame, type World } from "../look";
import { packMesh, type Pack, type PackUniforms } from "../pack";
import { wrap } from "../robot";
import { trophy } from "../trophy";

const HALF = 0.15;
const MIDDLE = new THREE.Vector3(1.05, 0.1, 0);

type Module = { root: THREE.Group; uniforms: PackUniforms; steer: number; roll: number; x: number; y: number };

/** The trophy, then what it was given for: four swerve modules that all follow the pointer. */
export class Award implements World {
  readonly studio: Studio;
  private cup = trophy(0.34);
  private modules: Module[] = [];
  private pack?: Pack;
  private goal = new THREE.Vector3(0.6, -0.6, 0);
  private ray = new THREE.Raycaster();
  private turnTo = 0;

  constructor(renderer: THREE.WebGLRenderer) {
    const s = (this.studio = new Studio(
      { near: "#f4263c", far: "#a50018", shadow: "#3a0009", shadowOpacity: 0.6, glow: [0.15, 0.1, 1.2] },
      { shadowArea: 1.1 },
    ));
    s.scene.environment = studioLight(renderer, { wall: "#c9a9a2", floor: "#8a3a40", wallLevel: 0.75, key: 1.1, rim: "#fff0d0" });
    s.scene.environmentIntensity = 1;
    s.sun.intensity = 2.4;
    s.sun.position.set(-1.0, -1.9, 3.0);
    s.sun.target.position.set(0.5, 0, 0);
    s.scene.add(this.cup);
  }

  attach(pack: Pack) {
    this.pack = pack;
    for (const [x, y] of [[-HALF, HALF], [HALF, HALF], [-HALF, -HALF], [HALF, -HALF]]) {
      const { mesh, uniforms } = packMesh(pack);
      const root = new THREE.Group();
      root.add(mesh);
      root.position.set(MIDDLE.x + x, MIDDLE.y + y, 0);
      // the drive motors sit toward the outside
      root.rotation.z = Math.atan2(y, x) - Math.PI / 4;
      this.studio.scene.add(root);
      this.modules.push({ root, uniforms, steer: 0, roll: 0, x: root.position.x, y: root.position.y });
    }
  }

  door(): [number, number] {
    const [x, y] = onScreen(P.set(MIDDLE.x, MIDDLE.y, 0.1), this.studio.camera);
    return [x, y];
  }

  update(f: Frame) {
    const wide = f.aspect > 1;
    const lean = f.still ? 0 : 1;
    const go = smooth(0.38, 0.62, f.p);
    const [x, y, z, az, el, r, sx, sy] = keys(go, [
      [0, 0, 0, 0.175, 0, 5, wide ? 0.235 : 0.175, wide ? 0.42 : 0, wide ? 0 : 0.2],
      [1, MIDDLE.x, MIDDLE.y, 0.075, 24, 24, wide ? 0.3 : 0.27, wide ? 0.46 : 0, wide ? 0.02 : 0.24],
    ]);
    const drift = f.still ? 0 : Math.sin(f.time * 0.5) * 2;
    aim(this.studio.camera, { target: [x, y, z], az: az + (f.px * 5 + drift) * lean, el: el + f.py * 2 * lean, r, fov: 26, shift: [sx, sy] }, f);

    // the cup turns once as its world opens, then rocks with the pointer
    const want = f.still ? -0.12 : (1 - smooth(0.1, 1, f.enter)) * -4.4 + f.px * 0.5 - 0.15 + go * 1.2;
    this.turnTo = f.still ? want : damp(this.turnTo, want, 6, f.dt);
    this.cup.rotation.z = this.turnTo;

    // every wheel points at the same spot on the floor, each by its own angle
    if (!this.pack) return;
    if (f.seen && go > 0.5) {
      this.ray.setFromCamera(new THREE.Vector2(f.px, f.py), this.studio.camera);
      const { origin, direction } = this.ray.ray;
      if (direction.z < -0.02) this.goal.copy(origin).addScaledVector(direction, -origin.z / direction.z);
    } else {
      const a = f.still ? 0.8 : f.time * 0.8;
      this.goal.set(MIDDLE.x + Math.cos(a) * 0.45, MIDDLE.y + Math.sin(a) * 0.45, 0);
    }
    for (const m of this.modules) {
      const dx = this.goal.x - m.x;
      const dy = this.goal.y - m.y;
      // a wheel is the same backwards, so it never needs more than a quarter turn
      const aimAt = Math.atan2(dy, dx) - m.root.rotation.z - Math.PI / 2;
      let error = wrap(aimAt - m.steer);
      let sign = 1;
      if (Math.abs(error) > Math.PI / 2) {
        error = wrap(error + Math.PI);
        sign = -1;
      }
      m.steer += error * (f.still ? 1 : 1 - Math.exp(-f.dt * 9));
      m.roll += sign * clamp(Math.hypot(dx, dy) * 9, 0, 9) * f.dt * lean;
      pose(this.pack, m);
    }
  }
}

const P = new THREE.Vector3();
const Rz = new THREE.Matrix4();
const T1 = new THREE.Matrix4();
const T2 = new THREE.Matrix4();
const X = new THREE.Matrix4();
function pose(pack: Pack, m: Module) {
  const g = m.uniforms.uG.value;
  const p = pack.groups[2].p;
  Rz.makeRotationZ(m.steer);
  g[1].copy(Rz);
  g[2]
    .copy(Rz)
    .multiply(T1.makeTranslation(p[0], p[1], p[2]))
    .multiply(X.makeRotationX(-m.roll))
    .multiply(T2.makeTranslation(-p[0], -p[1], -p[2]));
}
