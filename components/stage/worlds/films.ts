import * as THREE from "three";
import { aim, mix, picture, SHORT, smooth, Studio, studioLight, type Frame, type World } from "../look";
import { asset } from "../asset";
import type { Pack } from "../pack";
import { Robot } from "../robot";

const W = 0.72;
const H = 1.28;
const FOOT = 0.1;
/** from the middle of one film to the middle of the next: side by side, or one at a time */
const PITCH = { wide: 0.84, short: 1.36 };
const SLIDE = 1.15;
/** the margin to the right of the films */
const EDGE = 0.13;
/** pixels kept free above and below a film, for the title and for what is written under it */
const ROOM = { wide: [90, 142], short: [64, 124], tall: [150, 140], tablet: [186, 140] };
/** seconds somebody has to stay before a film starts to load */
const STAY = 0.4;
const CORNER = new THREE.Vector3();

/** The garage: two upright films, honeycomb lights overhead, the robot watching. */
export class Films implements World {
  readonly studio: Studio;
  private robot?: Robot;
  private screens: { group: THREE.Group; face: THREE.MeshBasicMaterial; back: THREE.MeshBasicMaterial; next?: THREE.Texture; poster?: THREE.Texture; film?: THREE.VideoTexture; video?: HTMLVideoElement }[] = [];
  private active = -1;
  /** where each film stands on the screen (-1 to 1), and how much of a turn it has */
  readonly frames: { left: number; right: number; foot: number; near: number }[] = [];
  /** set by the page: how a click on a film opens it */
  open: (index: number) => void = () => {};
  private ray = new THREE.Raycaster();
  private live = false;
  private stood = 0;
  private at = 0;
  private spare = !!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
  private comb: THREE.LineSegments;

  constructor(
    private renderer: THREE.WebGLRenderer,
    private names: string[],
  ) {
    const s = (this.studio = new Studio(
      { near: "#1a1c24", far: "#050608", shadow: "#000000", shadowOpacity: 0.7, glow: [0, 0.5, 1.1] },
      { shadowArea: 1 },
    ));
    s.scene.environment = studioLight(renderer, { wall: "#30343f", floor: "#0a0b0e", wallLevel: 0.5, key: 0.9 });
    s.scene.environmentIntensity = 1;
    s.sun.intensity = 1.6;
    s.sun.position.set(0.4, -1.2, 3);
    names.forEach((_, i) => {
      const group = new THREE.Group();
      const face = new THREE.MeshBasicMaterial({ color: "#15171d", toneMapped: false });
      const back = new THREE.MeshBasicMaterial({ color: "#15171d", toneMapped: false, transparent: true, opacity: 0.2 });
      const plane = new THREE.PlaneGeometry(W, H).rotateX(Math.PI / 2);
      const screen = new THREE.Mesh(plane, face);
      screen.position.z = FOOT + H / 2;
      screen.userData.film = i;
      // the polished floor
      const mirror = new THREE.Mesh(plane, back);
      mirror.scale.z = -1;
      mirror.position.z = -FOOT - H / 2;
      back.side = THREE.DoubleSide;
      group.add(screen, mirror);
      this.screens.push({ group, face, back });
      this.frames.push({ left: 0, right: 0, foot: 0, near: 0 });
      s.scene.add(group);
    });
    this.comb = honeycomb();
    s.scene.add(this.comb);
  }

  attach(robot: Pack) {
    this.robot = new Robot(robot);
    this.robot.contact.material.uniforms.uColor.value.set("#000000");
    this.studio.scene.add(this.robot.root);
    this.names.forEach((n, i) =>
      picture(`/films/${n}.webp`, (t) => {
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = 4;
        this.screens[i].poster = t;
        void this.show(i, t);
      }),
    );
  }

  /** changes the picture on a screen and in the floor, once the shaders for it are ready: a twin that nobody sees gets them made */
  private async show(i: number, t: THREE.Texture) {
    const s = this.screens[i];
    s.next = t;
    const twin = s.group.clone();
    for (const m of twin.children as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[]) {
      m.material = m.material.clone();
      m.material.map = t;
    }
    // counted as loading, so that the scene is drawn again when it is done
    THREE.DefaultLoadingManager.itemStart(t.uuid);
    await this.renderer.compileAsync(twin, this.studio.camera, this.studio.scene);
    if (s.next === t) {
      for (const m of [s.face, s.back]) {
        m.map = t;
        m.needsUpdate = true;
      }
    }
    THREE.DefaultLoadingManager.itemEnd(t.uuid);
  }

  /** only the film in front plays, and only while the garage is open: a small copy without sound */
  private play(on: boolean) {
    this.screens.forEach((s, i) => {
      const want = on && i === this.active;
      if (want && !s.video) {
        const v = document.createElement("video");
        v.muted = v.loop = v.playsInline = true;
        v.preload = "auto";
        v.src = asset(`/films/${this.names[i]}-loop.mp4`);
        s.video = v;
        v.addEventListener("playing", () => {
          if (!s.film) {
            s.film = new THREE.VideoTexture(v);
            s.film.colorSpace = THREE.SRGBColorSpace;
          }
          void this.show(i, s.film);
        });
      }
      if (want && s.video?.paused) void s.video.play().catch(() => {});
      if (!want && s.video && !s.video.paused) {
        s.video.pause();
        if (s.poster) void this.show(i, s.poster);
      }
    });
  }

  get restless() {
    return this.screens.some((s) => s.video && !s.video.paused);
  }

  hold() {
    for (const s of this.screens) s.video?.pause();
  }

  hush() {
    if (this.live) this.play(false);
    this.live = false;
  }

  click(x: number, y: number) {
    this.ray.setFromCamera(new THREE.Vector2(x, y), this.studio.camera);
    const hit = this.ray.intersectObjects(this.screens.map((s) => s.group.children[0]))[0];
    if (hit) this.open(hit.object.userData.film as number);
  }

  update(f: Frame) {
    const wide = f.aspect > 1.2;
    const lean = f.still ? 0 : 1;
    const short = wide && f.height < SHORT;
    const pitch = short ? PITCH.short : PITCH.wide;
    const last = this.names.length - 1;
    // each film holds for a while; the change between them is quick
    const at = smooth(0.4, 0.6, f.p) * last;
    this.active = Math.round(at);
    this.live = true;
    this.stood = Math.abs(f.p - this.at) > 0.002 || f.enter < 1 ? 0 : this.stood + f.dt;
    this.at = f.p;
    const playing = this.screens[this.active].video?.paused === false;
    this.play(!f.still && !this.spare && f.enter > 0.4 && f.leave < 0.6 && (playing || this.stood > STAY));
    this.screens.forEach((s, i) => {
      const near = 1 - Math.min(1, Math.abs(i - at));
      const x = wide ? (i - last / 2) * pitch : (i - at) * SLIDE;
      s.group.position.set(x, wide ? -0.1 * near : 0, 0);
      s.group.rotation.z = wide ? (last / 2 - i) * 0.2 * (1 - near) : (at - i) * 0.5;
      const level = s.face.map ? mix(0.42, 1, near) : 0.015;
      s.face.color.setScalar(level);
      s.back.color.setScalar(level);
    });
    // the films stand against the right edge; a narrow page shows one in the middle
    const both = last * pitch + W;
    const [above, below] = short ? ROOM.short : wide ? ROOM.wide : f.width > 600 ? ROOM.tablet : ROOM.tall;
    const free = f.height - above - below;
    const tall = Math.max(200, Math.min(free, (wide ? 0.64 * f.width * (W / both) : f.width - 48) * (H / W)));
    const unit = H / tall;
    const span = (f.width / 2) * unit;
    const camera = this.studio.camera;
    aim(
      camera,
      {
        target: [0, 0, FOOT + H / 2 + (above + free / 2 - f.height / 2) * unit],
        az: f.px * 4 * lean,
        el: 4 + f.py * 1.5 * lean,
        r: (Math.min(f.width, f.height) / 2) * unit,
        fov: 34,
        shift: [wide ? 1 - (both / 2 + EDGE) / span : 0, 0],
      },
      f,
    );
    this.screens.forEach((s, i) => {
      s.group.updateMatrixWorld();
      const to = this.frames[i];
      to.left = s.group.localToWorld(CORNER.set(-W / 2, 0, FOOT)).project(camera).x;
      to.foot = CORNER.y;
      s.group.localToWorld(CORNER.set(W / 2, 0, FOOT)).project(camera);
      to.right = CORNER.x;
      to.foot = Math.min(to.foot, CORNER.y);
      to.near = wide ? 1 : smooth(0.55, 1, 1 - Math.abs(i - at));
    });
    const robot = this.robot;
    if (!robot) return;
    // it stands below the title, further back where there is little room, and turns to the film that is playing
    const gap = 2 * span - both - EDGE;
    const y = gap < 0.95 ? 0.4 : -0.5;
    const far = ((Math.min(f.width, f.height) / 2) * unit) / Math.tan(camera.fov * 0.5 * (Math.PI / 180)) / Math.min(1, f.aspect);
    robot.root.visible = wide;
    robot.place((-(both + gap) / 2) * (1 + y / far), y, -0.75);
    robot.yaw += robot.toward(robot.yawTo((this.active - last / 2) * pitch, 0)) * (1 - Math.exp(-7 * f.dt));
    robot.hood = 6;
    robot.spin(0, 14 * lean, f.dt);
    robot.pose();
  }
}

function honeycomb() {
  const points: number[] = [];
  const s = 0.42;
  const w = Math.sqrt(3) * s;
  for (let r = -4; r < 6; r++)
    for (let c = -7; c < 8; c++) {
      const x = c * w + (r % 2 ? w / 2 : 0);
      const y = r * 1.5 * s - 0.6;
      for (let k = 0; k < 3; k++) {
        const a = ((k + 0.5) * Math.PI) / 3;
        const b = ((k + 1.5) * Math.PI) / 3;
        points.push(x + Math.cos(a) * s, y + Math.sin(a) * s, 2.05, x + Math.cos(b) * s, y + Math.sin(b) * s, 2.05);
      }
    }
  const quads: number[] = [];
  const width = 0.016;
  for (let i = 0; i < points.length; i += 6) {
    const [ax, ay, az, bx, by] = points.slice(i, i + 6);
    const l = Math.hypot(bx - ax, by - ay);
    const nx = (-(by - ay) / l) * width;
    const ny = ((bx - ax) / l) * width;
    quads.push(ax + nx, ay + ny, az, bx + nx, by + ny, az, bx - nx, by - ny, az, ax + nx, ay + ny, az, bx - nx, by - ny, az, ax - nx, ay - ny, az);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(quads, 3));
  return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: "#fff6dd", side: THREE.DoubleSide, toneMapped: false })) as unknown as THREE.LineSegments;
}
