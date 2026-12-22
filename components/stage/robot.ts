import * as THREE from "three";
import { packMesh, type Pack, type PackUniforms } from "./pack";
import { SKY } from "./sky";
import { RAMP_UP, TURRET_LIMIT } from "./sim/facts.ts";

const X = new THREE.Vector3(1, 0, 0);
const Z = new THREE.Vector3(0, 0, 1);
const D = Math.PI / 180;
const WHEEL_RADIUS = 0.052;

/**
 * Complete Robot #2. CAD frame: x to the right, y toward the intake, z up, metres.
 * `root` stands on the turret's axis, so position and heading are the turret's.
 */
export class Robot {
  readonly root = new THREE.Group();
  readonly body = new THREE.Group();
  readonly uniforms: PackUniforms;
  readonly material: THREE.MeshStandardMaterial;
  readonly contact: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  /** turret axis in the CAD frame */
  static readonly AXIS = new THREE.Vector3(0, -0.0681, 0);
  /** where a ball leaves, from the turret's axis: forward and up */
  static readonly EXIT = { out: 0.115, up: 0.375 };

  /** 0 = over the intake, where the turret's travel ends: it reaches 162 degrees either way from the rear */
  yaw = Math.PI;
  hood = 8;
  /** 0 = on the floor; driving, it is up */
  ramp = RAMP_UP;
  explode = 0;
  lift = 0;
  private wheels = [0, 0, 0, 0];
  private rollers = 0;
  private fly = 0;
  private joints: Record<string, number> = {};

  constructor(private pack: Pack) {
    const { mesh, uniforms, material } = packMesh(pack);
    this.uniforms = uniforms;
    this.material = material;
    pack.groups.forEach((g, i) => (this.joints[g.n] = i));
    this.body.position.copy(Robot.AXIS).negate();
    this.body.add(mesh);
    this.contact = contactShadow();
    this.contact.position.set(0, 0.0, 0.0015).sub(Robot.AXIS).add(new THREE.Vector3(0, -0.06, 0));
    this.contact.position.z = 0.0015;
    this.root.add(this.body, this.contact);
    this.pose();
  }

  /** heading 0 faces +y */
  place(x: number, y: number, heading: number) {
    this.root.position.set(x, y, 0);
    this.root.rotation.set(0, 0, heading);
  }

  /** turn the wheels as a mecanum drive does, for a speed in the robot's own frame */
  drive(forward: number, right: number, turn: number, dt: number) {
    const k = dt / WHEEL_RADIUS;
    const r = turn * 0.257;
    this.wheels[0] += (forward + right - r) * k;
    this.wheels[1] += (forward - right + r) * k;
    this.wheels[2] += (forward - right - r) * k;
    this.wheels[3] += (forward + right + r) * k;
  }

  spin(intake: number, flywheel: number, dt: number) {
    this.rollers += intake * dt;
    this.fly += flywheel * dt;
  }

  /** the turret's angle that points the shot at a place on the floor plan */
  yawTo(x: number, y: number) {
    const aim = Math.atan2(-(x - this.root.position.x), y - this.root.position.y);
    return wrap(aim - this.root.rotation.z);
  }

  /** how far the turret has to turn for that angle: not over the intake, but round the rear, or to the end of its travel */
  toward(yaw: number) {
    const now = wrap(this.yaw - Math.PI);
    const want = wrap(yaw - Math.PI);
    return (Math.abs(want) <= TURRET_LIMIT ? want : Math.sign(now || 1) * TURRET_LIMIT) - now;
  }

  /** where a joint has moved its parts, in the CAD frame */
  joint(name: string) {
    return this.uniforms.uG.value[this.joints[name]];
  }

  muzzle(target = new THREE.Vector3()) {
    const a = this.root.rotation.z + this.yaw;
    return target.set(
      this.root.position.x - Math.sin(a) * Robot.EXIT.out,
      this.root.position.y + Math.cos(a) * Robot.EXIT.out,
      Robot.EXIT.up + this.lift,
    );
  }

  pose() {
    const g = this.uniforms.uG.value;
    const p = (n: string) => this.pack.groups[this.joints[n]].p;
    const turn = (n: string, axis: THREE.Vector3, angle: number, parent?: string) => {
      const c = p(n);
      const m = g[this.joints[n]];
      m.makeTranslation(c[0], c[1], c[2]);
      m.multiply(R.makeRotationAxis(axis, angle)).multiply(T.makeTranslation(-c[0], -c[1], -c[2]));
      if (parent) m.premultiply(g[this.joints[parent]]);
    };
    turn("turret", Z, this.yaw);
    turn("hood", X, this.hood * D, "turret");
    turn("fly", X, this.fly, "turret");
    turn("kick", X, this.fly * 0.5, "turret");
    turn("ramp", X, this.ramp * D);
    turn("wFL", X, -this.wheels[0]);
    turn("wFR", X, -this.wheels[1]);
    turn("wRL", X, -this.wheels[2]);
    turn("wRR", X, -this.wheels[3]);
    for (const n of ["r1", "r2", "r3"]) turn(n, X, this.rollers);
    for (const n of ["r4", "r5", "r6", "r7", "r8"]) turn(n, X, -this.rollers);
    turn("tg1", Z, -this.yaw * 2.75);
    turn("tg2", Z, -this.yaw * 2.75);
    this.uniforms.uX.value = this.explode;
    this.body.position.z = this.lift;
    const up = 1 - Math.min(1, this.explode * 2.5 + this.lift * 6);
    this.contact.material.uniforms.uStrength.value = up;
  }

  /** 0: a bare white design, 1: wired, 2: coded, 3: built */
  progress(stage: number, clay: THREE.ColorRepresentation) {
    this.uniforms.uFocus.value.set(stage, 1);
    this.uniforms.uClay.value.set(clay);
  }
}

const R = new THREE.Matrix4();
const T = new THREE.Matrix4();

export function wrap(a: number) {
  return a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
}

/** the darkening where the robot meets the floor */
function contactShadow() {
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    uniforms: { uColor: { value: new THREE.Color("#000000") }, uStrength: { value: 1 }, uSky: SKY.uSky },
    vertexShader: "varying vec2 p; void main(){ p = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
    fragmentShader: /* glsl */ `
      varying vec2 p; uniform vec3 uColor; uniform float uStrength, uSky;
      void main(){
        vec2 q = abs(p) - vec2(.150, .205); float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.);
        float a = .78 * (1. - smoothstep(-.03, .035, d)) + .34 * exp(-max(d, 0.) * 13.) * smoothstep(-.03, .035, d);
        gl_FragColor = vec4(uColor, a * uStrength * (1. - .6 * uSky));
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.2), material);
  mesh.renderOrder = -5;
  return mesh;
}
