import * as THREE from "three";
import { floorUnderSky } from "./sky";

/** What every world gets told once a frame. */
export type Frame = {
  time: number;
  dt: number;
  width: number;
  height: number;
  /** the height that stays in sight while a phone's bars are out */
  low: number;
  aspect: number;
  /** pointer, -1..1 from the left and from the bottom; `seen` once it has moved */
  px: number;
  py: number;
  seen: boolean;
  /** 0..1 through the part of the page that belongs to this world alone */
  p: number;
  /** 0..1 while it opens, 0..1 while the next one opens over it */
  enter: number;
  leave: number;
  still: boolean;
};

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const damp = (a: number, b: number, rate: number, dt: number) => mix(a, b, 1 - Math.exp(-rate * dt));
export const RAD = Math.PI / 180;

/** Values at points along 0..1, joined smoothly (Catmull-Rom). */
export function keys(x: number, points: [number, ...number[]][]): number[] {
  const last = points.length - 1;
  if (x <= points[0][0]) return points[0].slice(1);
  if (x >= points[last][0]) return points[last].slice(1);
  let i = 0;
  while (x > points[i + 1][0]) i++;
  const a = points[Math.max(0, i - 1)];
  const b = points[i];
  const c = points[i + 1];
  const d = points[Math.min(last, i + 2)];
  const t = (x - b[0]) / (c[0] - b[0]);
  return b.slice(1).map((_, k) => {
    const j = k + 1;
    const m0 = i === 0 ? 0 : ((c[j] - a[j]) / (c[0] - a[0])) * (c[0] - b[0]);
    const m1 = i + 1 === last ? 0 : ((d[j] - b[j]) / (d[0] - b[0])) * (c[0] - b[0]);
    const t2 = t * t;
    const t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * b[j] + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * c[j] + (t3 - t2) * m1;
  });
}

export type Shot = {
  target: [number, number, number];
  /** degrees: 0 looks along +y (from behind the robot), 180 looks at its intake */
  az: number;
  el: number;
  /** how much of the subject fits in half of the screen's shorter side, metres */
  r: number;
  fov?: number;
  /** where the subject sits, in half screens from the middle */
  shift?: [number, number];
};

const V = new THREE.Vector3();

export function aim(camera: THREE.PerspectiveCamera, shot: Shot, f: Pick<Frame, "width" | "height" | "aspect">) {
  const fov = shot.fov ?? 26;
  camera.fov = fov;
  camera.aspect = f.aspect;
  const half = Math.tan((fov * RAD) / 2) * Math.min(1, f.aspect);
  const distance = shot.r / half;
  const a = shot.az * RAD;
  const e = shot.el * RAD;
  V.set(...shot.target);
  camera.up.set(0, 0, 1);
  camera.position.set(
    V.x - Math.sin(a) * Math.cos(e) * distance,
    V.y - Math.cos(a) * Math.cos(e) * distance,
    V.z + Math.sin(e) * distance,
  );
  camera.lookAt(V);
  camera.near = Math.max(0.02, distance * 0.05);
  camera.far = distance + 14;
  const [sx, sy] = shot.shift ?? [0, 0];
  if (sx || sy) camera.setViewOffset(f.width, f.height, (-sx * f.width) / 2, (sy * f.height) / 2, f.width, f.height);
  else camera.clearViewOffset();
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

export type Palette = {
  /** behind the subject, and away from it */
  near: string;
  far: string;
  shadow: string;
  shadowOpacity?: number;
  /** where the glow sits, in half screens from the middle, and how wide it is */
  glow?: [number, number, number];
};

const F = new Float32Array(1);
const N = new Int32Array(F.buffer);

/** A flat, softly lit studio in one colour: the floor and the wall are the same paint. */
export class Studio {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(26, 1, 0.05, 40);
  readonly sun: THREE.DirectionalLight;
  readonly fill: THREE.HemisphereLight;
  readonly floor: THREE.Mesh<THREE.PlaneGeometry, THREE.ShadowMaterial>;
  readonly paint: THREE.ShaderMaterial;
  /** for the picture at rest: the size of the lamp and, for a depth of field, of the lens; metres */
  lamp = 0.3;
  lens: { wide: number; focus: number } | null = null;
  private cast = 0;

  constructor(palette: Palette, options: { shadowSize?: number; shadowArea?: number } = {}) {
    this.paint = new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: {
        uNear: { value: new THREE.Color(palette.near) },
        uFar: { value: new THREE.Color(palette.far) },
        uGlow: { value: new THREE.Vector3(...(palette.glow ?? [0, 0, 1.2])) },
        uAspect: { value: 1 },
      },
      vertexShader: "varying vec2 q; void main(){ q = position.xy; gl_Position = vec4(position.xy, 1., 1.); }",
      fragmentShader: /* glsl */ `
        varying vec2 q; uniform vec3 uNear, uFar, uGlow; uniform float uAspect;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main(){
          vec2 d = (q - uGlow.xy) * (uAspect > 1. ? vec2(uAspect, 1.) : vec2(1., 1. / uAspect));
          float k = exp(-dot(d, d) / (uGlow.z * uGlow.z));
          gl_FragColor = vec4(mix(uFar, uNear, k), 1.);
          #include <colorspace_fragment>
          gl_FragColor.rgb += (hash(gl_FragCoord.xy) - .5) / 200.;
        }`,
    });
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.paint);
    wall.frustumCulled = false;
    wall.renderOrder = -100;
    this.scene.add(wall);

    const area = options.shadowArea ?? 1.2;
    this.sun = new THREE.DirectionalLight("#ffffff", 2.6);
    this.sun.position.set(-1.6, 1.5, 3.4);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.setScalar(options.shadowSize ?? 2048);
    this.sun.shadow.camera.left = this.sun.shadow.camera.bottom = -area;
    this.sun.shadow.camera.right = this.sun.shadow.camera.top = area;
    this.sun.shadow.camera.near = 0.2;
    this.sun.shadow.camera.far = 12;
    this.sun.shadow.bias = -0.0002;
    this.sun.shadow.normalBias = 0.004;
    this.sun.shadow.radius = 5;
    this.scene.add(this.sun, this.sun.target);

    this.fill = new THREE.HemisphereLight("#ffffff", palette.far, 0.5);
    this.fill.position.set(0, 0, 1);
    this.scene.add(this.fill);

    this.floor = new THREE.Mesh(
      new THREE.PlaneGeometry(30, 30),
      floorUnderSky(new THREE.ShadowMaterial({ color: palette.shadow, opacity: palette.shadowOpacity ?? 0.4, depthWrite: false })),
    );
    this.floor.receiveShadow = true;
    this.floor.renderOrder = -10;
    this.scene.add(this.floor);

    // the shadows are only drawn again when something has moved
    this.sun.shadow.autoUpdate = false;
    this.scene.onBeforeRender = () => {
      const now = this.outline();
      if (now !== this.cast) this.sun.shadow.needsUpdate = true;
      this.cast = now;
    };
  }

  /** a number that changes when anything that casts a shadow does */
  private outline() {
    let h = 7;
    const take = (list: ArrayLike<number>) => {
      for (let i = 0; i < list.length; i++) {
        F[0] = list[i];
        h = Math.imul(h ^ N[0], 0x01000193) ^ (h >>> 15);
      }
    };
    take(this.sun.matrixWorld.elements);
    this.scene.traverseVisible((o) => {
      if (!o.castShadow || !(o instanceof THREE.Mesh)) return;
      take(o.matrixWorld.elements);
      if (o instanceof THREE.InstancedMesh) take([o.instanceMatrix.version, o.count]);
      const stir = o.userData.stir as (() => ArrayLike<number>[]) | undefined;
      stir?.().forEach(take);
    });
    return h;
  }

  resize(aspect: number) {
    this.paint.uniforms.uAspect.value = aspect;
  }
}

/** Softboxes in a room painted like the world, so that metal and carbon pick up its colour. */
export function studioLight(
  renderer: THREE.WebGLRenderer,
  room: { wall: string; floor: string; wallLevel?: number; key?: number; rim?: string; rimLevel?: number },
) {
  const scene = new THREE.Scene();
  const wall = new THREE.Color(room.wall).multiplyScalar(room.wallLevel ?? 0.8);
  const floor = new THREE.Color(room.floor).multiplyScalar(room.wallLevel ?? 0.8);
  const shell = new THREE.Mesh(
    new THREE.SphereGeometry(10, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: { a: { value: wall }, b: { value: floor } },
      vertexShader: "varying vec3 p; void main(){ p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
      fragmentShader: "varying vec3 p; uniform vec3 a, b; void main(){ gl_FragColor = vec4(mix(b, a, smoothstep(-.25, .5, p.z)), 1.); }",
    }),
  );
  scene.add(shell);
  const box = (x: number, y: number, z: number, w: number, h: number, level: number, color = "#ffffff") => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(level), side: THREE.DoubleSide }),
    );
    m.position.set(x, y, z);
    m.up.set(0, 0, 1);
    m.lookAt(0, 0, 0);
    scene.add(m);
  };
  const key = room.key ?? 1;
  box(0, 0, 8, 7, 5, 9 * key);
  box(-7, 3, 4, 2.2, 6, 7 * key);
  box(7, -2, 3.5, 2, 6, 6 * key);
  box(2, -8, 3, 6, 1.6, 4 * key);
  box(-3, 8, 2.5, 5, 1.2, (room.rimLevel ?? 5) * key, room.rim ?? "#ffffff");
  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(scene, 0.02, 0.1, 30, { size: 512 });
  pmrem.dispose();
  scene.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    }
  });
  return target.texture;
}

/** a window lower than this is a phone held sideways */
export const SHORT = 480;

export interface World {
  readonly studio: Studio;
  /** true while it moves by itself and has to be drawn all the time */
  readonly restless?: boolean;
  /** true while somebody plays with it, touching the page or not (a gamepad does not) */
  readonly busy?: boolean;
  /** a picture made in advance: there is nothing to develop */
  readonly flat?: boolean;
  /** the picture is about to be developed: hold everything still */
  hold?(): void;
  update(f: Frame): void;
  /** where the hexagon into the next world opens, in half screens from the middle */
  door?(): [number, number];
  click?(x: number, y: number): void;
}

const Q = new THREE.Vector3();
/** a point in the world, in half screens from the middle */
export function onScreen(p: THREE.Vector3, camera: THREE.PerspectiveCamera): [number, number, number] {
  Q.copy(p).project(camera);
  return [Q.x, Q.y, Q.z];
}
