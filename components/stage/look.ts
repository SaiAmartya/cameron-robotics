import * as THREE from "three";
import { again, asset } from "./asset";
import { floorUnderSky, SKY } from "./sky";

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
const D = new THREE.Vector3();
const SIZE = new THREE.Vector2();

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
      new THREE.PlaneGeometry(1, 1),
      floorUnderSky(new THREE.ShadowMaterial({ color: palette.shadow, opacity: palette.shadowOpacity ?? 0.4, depthWrite: false })),
    );
    this.floor.receiveShadow = true;
    this.floor.renderOrder = -10;
    this.scene.add(this.floor);

    // the shadows are only drawn again when something has moved
    this.sun.shadow.autoUpdate = false;
    this.scene.onBeforeRender = (renderer, _scene, camera) => {
      const now = this.outline(camera, renderer.getDrawingBufferSize(SIZE).y);
      if (now !== this.cast) this.sun.shadow.needsUpdate = true;
      this.cast = now;
      this.spread(area);
    };
  }

  /** the floor only shows shadows: live, it is no larger than the place where the sun's can fall */
  private spread(area: number) {
    const { sun, floor } = this;
    const up = D.subVectors(sun.position, sun.target.position).normalize().z;
    const size = SKY.uSky.value ? 30 : Math.min(30, (2 * Math.SQRT2 * area) / up);
    if (floor.scale.x === size) return;
    floor.scale.set(size, size, 1);
    floor.position.set(sun.target.position.x, sun.target.position.y, 0);
    floor.updateMatrixWorld();
  }

  /** a number that changes when anything that casts a shadow does */
  private outline(camera: THREE.Camera, height: number) {
    let h = 7;
    const take = (list: ArrayLike<number>) => {
      for (let i = 0; i < list.length; i++) {
        F[0] = list[i];
        h = Math.imul(h ^ N[0], 0x01000193) ^ (h >>> 15);
      }
    };
    take(this.sun.matrixWorld.elements);
    this.scene.traverseVisible((o) => {
      const look = o.userData.look as ((camera: THREE.Camera, height: number) => number) | undefined;
      const detail = look?.(camera, height) ?? 0;
      if (!o.castShadow || !(o instanceof THREE.Mesh)) return;
      take([detail]);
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

  /** gets the shaders of this scene ready while the page goes on: three does it for what is seen, but not for shadows */
  async compile(renderer: THREE.WebGLRenderer) {
    const { scene, camera } = this;
    const casters: THREE.Mesh[] = [];
    scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || !o.castShadow || Array.isArray(o.material)) return;
      const { side, map = null } = o.material as THREE.MeshStandardMaterial;
      const material = (o.customDepthMaterial ?? new THREE.MeshDepthMaterial()) as THREE.MeshDepthMaterial;
      material.side = BEHIND[side];
      material.map = map;
      casters.push(Object.create(o, { material: { value: material } }) as THREE.Mesh);
    });
    const shadows = { traverse: (job: (o: THREE.Object3D) => void) => casters.forEach(job), traverseVisible() {} } as unknown as THREE.Object3D;
    const seen = renderer.compileAsync(scene, camera);
    renderer.setRenderTarget(DARK);
    const cast = renderer.compileAsync(shadows, camera, scene);
    renderer.setRenderTarget(null);
    await Promise.all([seen, cast]);
    // the first drawing asks about each of them, and the page would stand still until all earlier drawing is done: so let it get done
    const gl = renderer.getContext() as WebGL2RenderingContext;
    const done = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    for (let i = 0; done && i < 80 && gl.getSyncParameter(done, gl.SYNC_STATUS) === gl.UNSIGNALED; i++) await new Promise((r) => setTimeout(r, 10));
    gl.deleteSync(done);
  }
}

/** the sides that shadows are drawn from */
const BEHIND = { [THREE.FrontSide]: THREE.BackSide, [THREE.BackSide]: THREE.FrontSide, [THREE.DoubleSide]: THREE.DoubleSide } as const;
/** a stand-in for the shadow map: shaders differ with what they draw into */
const DARK = new THREE.WebGLRenderTarget(1, 1);

/** what three's filter for reflections keeps to itself */
type Filter = THREE.PMREMGenerator & {
  _allocateTarget(): THREE.WebGLCubeRenderTarget;
  _cubeMapGenerator: { render(target: THREE.WebGLCubeRenderTarget, lod: number, material: THREE.ShaderMaterial): void };
};
type Room = { filter: Filter; mixer: THREE.ShaderMaterial };
const rooms = new WeakMap<THREE.WebGLRenderer, Room>();

/** the filter's shaders work on three channels: this makes it four */
const four = (shader: string) => {
  const s = shader
    .replace(/\.rgb/g, "")
    .replace(/vec3 (prefilteredColor|accumColor)\b/g, "vec4 $1")
    .replace(/(prefilteredColor|accumColor) = vec3\(/g, "$1 = vec4(")
    .replace(/gl_FragColor = vec4\( (.+), 1\.0 \);/g, "gl_FragColor = $1;");
  if (!/gl_FragColor = (prefiltered|accum)Color/.test(s)) throw new Error("three has changed its filter for reflections");
  return s;
};

/**
 * Filtering light for reflections is the heaviest thing on the page. Light adds up, so all scenes share one filtering of the same
 * studio, with its walls, floor, lamps and rim lamp each in a channel of their own; a scene mixes the four in its colours.
 */
function room(renderer: THREE.WebGLRenderer): Room {
  const filter = new THREE.PMREMGenerator(renderer) as Filter;
  for (const name of ["_blurMaterial", "_ggxMaterial", "_integrationMaterial"]) {
    let material: THREE.ShaderMaterial | null = null;
    Object.defineProperty(filter, name, {
      get: () => material,
      set(m: THREE.ShaderMaterial | null) {
        if (m) m.fragmentShader = four(m.fragmentShader);
        material = m;
      },
    });
  }
  const scene = new THREE.Scene();
  const put = (g: THREE.BufferGeometry, side: THREE.Side, light: string) => {
    const vertexShader = "varying vec3 p; void main(){ p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }";
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ side, vertexShader, fragmentShader: `varying vec3 p; void main(){ float s = smoothstep(-.25, .5, p.z); gl_FragColor = ${light}; }` }));
    scene.add(m);
    return m;
  };
  put(new THREE.SphereGeometry(10, 32, 16), THREE.BackSide, "vec4(s, 1. - s, 0, 0)");
  [
    [0, 0, 8, 7, 5, "0, 0, 9, 0"],
    [-7, 3, 4, 2.2, 6, "0, 0, 7, 0"],
    [7, -2, 3.5, 2, 6, "0, 0, 6, 0"],
    [2, -8, 3, 6, 1.6, "0, 0, 4, 0"],
    [-3, 8, 2.5, 5, 1.2, "0, 0, 0, 1"],
  ].forEach(([x, y, z, w, h, light]) => {
    const m = put(new THREE.PlaneGeometry(+w, +h), THREE.DoubleSide, `vec4(${light})`);
    m.position.set(+x, +y, +z);
    m.up.set(0, 0, 1);
    m.lookAt(0, 0, 0);
  });
  const mixer = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    blending: THREE.NoBlending,
    depthTest: false,
    depthWrite: false,
    uniforms: { parts: { value: filter.fromScene(scene, 0.02, 0.1, 30, { size: 512 }).texture }, lod: { value: 0 }, colors: { value: [0, 1, 2, 3].map(() => new THREE.Color()) } },
    vertexShader: THREE.ShaderChunk.cube_vert,
    fragmentShader:
      "varying vec3 vWorldDirection; uniform samplerCube parts; uniform float lod; uniform vec3 colors[4]; void main(){ vec4 c = textureLod(parts, vWorldDirection, lod); gl_FragColor = vec4(c.r * colors[0] + c.g * colors[1] + c.b * colors[2] + c.a * colors[3], 1.); }",
  });
  return { filter, mixer };
}

/** Softboxes in a room painted like the world, so that metal and carbon pick up its colour. */
export function studioLight(
  renderer: THREE.WebGLRenderer,
  paint: { wall: string; floor: string; wallLevel?: number; key?: number; rim?: string; rimLevel?: number },
) {
  const { filter, mixer } = rooms.get(renderer) ?? rooms.set(renderer, room(renderer)).get(renderer)!;
  const { wallLevel = 0.8, key = 1, rimLevel = 5 } = paint;
  const [wall, floor, lamps, rim] = mixer.uniforms.colors.value as THREE.Color[];
  wall.set(paint.wall).multiplyScalar(wallLevel);
  floor.set(paint.floor).multiplyScalar(wallLevel);
  lamps.setScalar(key);
  rim.set(paint.rim ?? "#ffffff").multiplyScalar(rimLevel * key);
  const light = filter._allocateTarget();
  light.texture.mipmaps.forEach((_, lod) => {
    mixer.uniforms.lod.value = lod;
    filter._cubeMapGenerator.render(light, lod, mixer);
  });
  return light.texture;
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

/** a picture for a scene that would stay empty without it: it is asked for until it comes */
export function picture(path: Parameters<typeof asset>[0], done?: (t: THREE.Texture) => void) {
  const t = new THREE.Texture<HTMLImageElement>();
  again(() => new THREE.ImageLoader().loadAsync(asset(path)), 100).then(
    (image) => {
      t.image = image;
      t.needsUpdate = true;
      done?.(t);
    },
    () => {},
  );
  return t;
}
