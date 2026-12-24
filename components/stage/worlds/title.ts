import * as THREE from "three";
import { aim, damp, keys, mix, onScreen, RAD, SHORT, smooth, Studio, studioLight, type Frame, type World } from "../look";
import type { Pack } from "../pack";
import { Robot, wrap } from "../robot";
import { Voxels } from "../voxels";
import { Balls, lob } from "../balls";

type Order = { target: THREE.Vector3; local: THREE.Vector3; aimed: number };

/**
 * The robot in front of the club's name. It looks at the pointer; a click on the
 * lettering makes it turn round and knock the blocks out with a ball.
 */
export class Title implements World {
  readonly studio: Studio;
  private wide: Voxels;
  private tall: Voxels;
  private robot?: Robot;
  private balls?: Balls;
  private speed = 0;
  private orders: Order[] = [];
  private flying: { ball: Balls["list"][number]; order: Order; time: number }[] = [];
  private idle = 0;
  /** shots it has fired by itself */
  private turns = 0;
  private playing = true;
  private started = 0;
  private clicked = false;
  private ray = new THREE.Raycaster();
  private portrait = false;
  /** the lettering can be drawn; and so can the robot, which has been there for so many seconds */
  ready = false;
  landed = false;
  private there = 0;

  constructor(
    renderer: THREE.WebGLRenderer,
    private copy: { wide: string[]; tall: string[]; closing?: boolean },
  ) {
    const s = (this.studio = new Studio(
      { near: "#2f7dff", far: "#0a35d8", shadow: "#021063", shadowOpacity: 0.55, glow: [0, 0.1, 1.15] },
      { shadowArea: 1.7 },
    ));
    s.scene.environment = studioLight(renderer, { wall: "#3f83ff", floor: "#1d4fe0", rim: "#ffe9a8" });
    s.scene.environmentIntensity = 0.75;
    s.sun.intensity = 2.5;
    s.sun.position.set(1.7, 2.4, 3.2);
    this.wide = new Voxels(copy.wide, { pixel: 0.0098 });
    this.tall = new Voxels(copy.tall, { pixel: 0.0098, leading: 6 });
    for (const v of [this.wide, this.tall]) {
      v.mesh.rotation.z = Math.PI;
      s.scene.add(v.mesh);
    }
  }

  get letters() {
    return this.portrait ? this.tall : this.wide;
  }

  attach(robot: Pack, pollen: Pack) {
    this.robot = new Robot(robot);
    this.robot.contact.material.uniforms.uColor.value.set("#020d57");
    this.balls = new Balls(pollen, 14);
    this.robot.root.visible = false;
    this.studio.scene.add(this.robot.root, this.balls.group);
  }

  get restless() {
    return this.playing || !!this.orders.length || !!this.letters.busy || !!this.balls?.list.some((b) => b.live);
  }

  door(): [number, number] {
    const [x, y] = onScreen(P.set(0, 0, 0.2), this.studio.camera);
    return [x, y];
  }

  /** x and y in -1..1 */
  click(x: number, y: number) {
    this.clicked = true;
    this.order(x, y);
  }

  private order(x: number, y: number) {
    if (!this.robot || this.orders.length > 3) return;
    const v = this.letters;
    this.ray.setFromCamera(new THREE.Vector2(x, y), this.studio.camera);
    const face = v.mesh.position.y + (v.depth * v.pixel) / 2;
    const { origin, direction } = this.ray.ray;
    const t = (face - origin.y) / direction.y;
    if (t <= 0) return;
    const target = origin.clone().addScaledVector(direction, t);
    if (target.z < 0.04) return;
    this.orders.push({ target, local: v.mesh.worldToLocal(target.clone()), aimed: 0 });
  }

  update(f: Frame) {
    const s = this.studio;
    const { dt } = f;
    const { closing } = this.copy;
    this.portrait = f.aspect < 0.85;
    const v = this.letters;
    const other = this.portrait ? this.wide : this.tall;
    other.mesh.visible = false;
    v.mesh.visible = s.floor.visible = this.ready;
    // the name fills the width; the robot stands in front of it, always the same size on screen
    const back = -0.66;
    // on a phone held sideways it leaves room for the words below it
    const high = f.height < SHORT ? 0.8 : this.portrait ? 1.02 : 1.08;
    const half = Math.max(v.width / 2 / (this.portrait ? 0.86 : 0.93) / f.aspect, v.height / high);
    const tan = Math.tan((FOV / 2) * RAD);
    const eye = back + half / tan;
    const near = this.portrait ? (f.height < 740 ? 3.35 : 2.75) : 1.7;
    const stand = eye - near;
    // on a phone the last page has more to say under the robot
    const floor = this.portrait ? (closing ? Math.max(0.16, 1 - 700 / f.height) : 0.37) : 0.84;
    const level = floor * near * tan;
    // its top edge stays just under the page's header
    const header = (2 * BAR) / f.height;
    v.mesh.position.set(0, back, level + half * (1 - header) - v.height);

    if (this.ready) this.started += f.still ? 9 : dt;
    v.form = closing ? (f.still ? 1 : smooth(0.0, 0.75, f.enter)) : Math.min(1, this.started / 1.5);
    v.shine = mix(-v.width, v.width * 1.6, ((this.started - 1.2) % 6) / 1.5);
    v.update(Math.min(dt, 1 / 30));

    // slow drift with the pointer; scrolling pushes in on the robot
    const go = closing ? 0 : smooth(0, 1, f.p) * (this.portrait ? (f.height < 740 ? 0.06 : 0.15) : 0.35) + f.leave * 0.65;
    const lean = f.still ? 0 : 1;
    const [ty, z, el, r] = keys(go, [
      [0, back, level, 0.6, half * Math.min(1, f.aspect)],
      [1, stand, 0.2, 13, 0.27],
    ]);
    aim(
      s.camera,
      { target: [0, ty, z], az: 180 + f.px * 3.5 * lean, el: el + (f.py + 1) * 0.8 * lean, r, fov: FOV },
      f,
    );

    const robot = this.robot;
    if (!robot || !this.balls || !this.landed) return;
    robot.root.visible = true;
    // it drops in once most of the letters stand, or as soon as it is here
    if (this.started > 0.55) this.there += dt;
    const drop = f.still || closing ? 1 : smooth(0, 0.6, this.there);
    robot.lift = (1 - drop) * 1.4;
    robot.place(0, stand, (f.still ? 24 : 24 + Math.sin(f.time * 0.3) * 3) * (Math.PI / 180));

    // who to look at
    let want: number;
    const order = this.orders[0];
    if (order) want = robot.yawTo(order.target.x, order.target.y);
    else {
      const e = s.camera.position;
      const reach = 1.1;
      const gx = f.seen ? -f.px * reach : Math.sin(f.time * 0.7) * 0.5;
      want = robot.yawTo(mix(e.x, gx, 0.85), stand + 1.1);
    }
    const error = robot.toward(want);
    const limit = 13;
    const pull = order ? 26 : 9;
    this.speed = damp(this.speed, Math.max(-limit, Math.min(limit, error * pull)), 28, dt);
    robot.yaw = wrap(robot.yaw + this.speed * dt);
    robot.hood = damp(robot.hood, order ? 12 : 4 + f.py * 5, 8, dt);
    robot.spin(order ? 26 : 0, order ? 300 : 40, dt);

    if (order && Math.abs(error) < 0.05) {
      order.aimed += dt;
      if (order.aimed > 0.06) {
        const from = robot.muzzle(new THREE.Vector3());
        const time = 0.5 + order.target.z * 0.1 + from.distanceTo(order.target) * 0.05;
        this.flying.push({ ball: this.balls.launch(from, lob(from, order.target, time)), order, time });
        this.orders.shift();
      }
    }
    this.balls.update(dt);
    for (const shot of [...this.flying]) {
      if (shot.ball.age < shot.time) continue;
      this.flying.splice(this.flying.indexOf(shot), 1);
      if (!v.at(shot.order.local.x, shot.order.local.z, 3).length) continue;
      // into the lettering: its local +y points away from the robot
      v.hit(shot.order.local.x, shot.order.local.z, P.set(0, 5.5, 0));
      shot.ball.v.set(shot.ball.v.x * 0.4, 1.1, 0.8);
      shot.ball.w.multiplyScalar(-0.4);
    }

    // until somebody plays, it plays by itself
    this.playing = !f.still && (drop < 1 || (!this.clicked && this.turns < TURNS));
    if (this.playing && !this.clicked && drop === 1 && f.leave === 0) {
      this.idle += dt;
      if (this.idle > (this.started < 4 ? 1.3 : 4.2)) {
        this.idle = 0;
        this.turns++;
        const x = (Math.random() - 0.5) * 1.2;
        const [, y] = onScreen(P.set(0, back, v.mesh.position.z + v.height * (0.25 + Math.random() * 0.6)), s.camera);
        this.order(x, y);
      }
    }
    robot.pose();
  }
}

const FOV = 32;
/** then it waits for somebody to play */
const TURNS = 5;
const BAR = 80;
const P = new THREE.Vector3();
