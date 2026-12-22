import * as THREE from "three";
import { underSky } from "./sky";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

/**
 * A "pack" is one CAD assembly as a single mesh: every vertex carries the number of
 * its part, and a small table says what each part is made of, which joint it hangs on
 * and where it goes in the exploded view. One draw call for the whole robot.
 *
 * Its triangles come in three runs: what can be seen from outside, what only shows once
 * the robot is taken apart (a file of its own, fetched later), and a coarse copy for shadows.
 */
export type Pack = {
  geometry: THREE.BufferGeometry;
  table: THREE.DataTexture;
  groups: { n: string; p: [number, number, number] }[];
  offset: THREE.Vector3;
  scale: number;
  rows: number;
  runs: Runs;
  /** the same with many more triangles, once it is here */
  fine?: { geometry: THREE.BufferGeometry; runs: Runs };
  /** fetches the inside */
  fill(): Promise<void>;
};

type Runs = { outside: number; all: number; far: [number, number] };
export type Bytes = [start: number, length: number];
type Header = {
  off: [number, number, number];
  scale: number;
  /** vertices: outside, all; indices: outside, inside, far */
  nv: [number, number];
  ni: [number, number, number];
  rows: number;
  v: Bytes;
  i: Bytes;
  far: Bytes;
  t: Bytes;
  rest?: { v: Bytes; i: Bytes };
  groups: { n: string; p: [number, number, number] }[];
};

const TABLE_WIDTH = 1024;
export const cut = (from: Uint8Array, [start, length]: Bytes) => from.subarray(start, start + length);

export async function loadPack(url: string, onProgress?: (f: number) => void): Promise<Pack> {
  const [head, body] = await Promise.all([
    fetchJson<Header>(`${url}.json`),
    fetchBytes(`${url}.binz`, onProgress),
    MeshoptDecoder.ready,
  ]);
  const [near, all] = head.nv;
  const [outside, inside, far] = head.ni;

  const vertices = new Uint8Array(all * 12);
  MeshoptDecoder.decodeVertexBuffer(vertices.subarray(0, near * 12), near, 12, cut(body, head.v));
  const indices = new Uint32Array(outside + inside + far);
  const decode = (at: number, count: number, source: Uint8Array) => {
    if (count) MeshoptDecoder.decodeIndexBuffer(new Uint8Array(indices.buffer, at * 4, count * 4), count, 4, source);
  };
  decode(0, outside, cut(body, head.i));
  decode(outside + inside, far, cut(body, head.far));
  const rows = new Int16Array(body.slice(head.t[0], head.t[0] + head.t[1]).buffer);

  // place, part, normal and shade in three whole numbers; the shader takes them apart
  const points = new THREE.BufferAttribute(new Uint32Array(vertices.buffer), 3);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("aPoint", points);
  // three only checks that these are there
  for (const name of ["position", "normal"]) geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(3), 3));
  const index = new THREE.BufferAttribute(indices, 1);
  geometry.setIndex(index);
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e3);
  geometry.setDrawRange(0, outside);

  const texels = head.rows * 4;
  const height = Math.ceil(texels / TABLE_WIDTH);
  const data = new Float32Array(TABLE_WIDTH * height * 4);
  for (let r = 0; r < head.rows; r++) {
    const s = r * 16;
    const d = r * 16;
    // 0: exploded offset (m), delay
    data[d] = rows[s] / 1e4;
    data[d + 1] = rows[s + 1] / 1e4;
    data[d + 2] = rows[s + 2] / 1e4;
    data[d + 3] = rows[s + 3] / 1e3;
    // 1: colour (linear), roughness
    data[d + 4] = (rows[s + 4] / 1e3) ** 2.2;
    data[d + 5] = (rows[s + 5] / 1e3) ** 2.2;
    data[d + 6] = (rows[s + 6] / 1e3) ** 2.2;
    data[d + 7] = rows[s + 7] / 1e3;
    // 2: metalness, kind, joint, discipline
    data[d + 8] = rows[s + 8] / 1e3;
    data[d + 9] = rows[s + 9];
    data[d + 10] = rows[s + 10];
    data[d + 11] = rows[s + 11];
    // 3: middle of the part, how much of it shows
    data[d + 12] = rows[s + 12] / 1e4;
    data[d + 13] = rows[s + 13] / 1e4;
    data[d + 14] = rows[s + 14] / 1e4;
    data[d + 15] = rows[s + 15] / 1e3;
  }
  const table = new THREE.DataTexture(data, TABLE_WIDTH, height, THREE.RGBAFormat, THREE.FloatType);
  table.needsUpdate = true;

  const pack: Pack = {
    geometry,
    table,
    groups: head.groups,
    offset: new THREE.Vector3(...head.off),
    scale: head.scale,
    rows: head.rows,
    runs: { outside, all: outside, far: far ? [outside + inside, far] : [0, outside] },
    async fill() {
      if (!head.rest || pack.runs.all > outside) return;
      const more = await fetchBytes(`${url}-in.binz`);
      MeshoptDecoder.decodeVertexBuffer(vertices.subarray(near * 12), all - near, 12, cut(more, head.rest.v));
      decode(outside, inside, cut(more, head.rest.i));
      points.addUpdateRange(near * 3, (all - near) * 3);
      points.needsUpdate = true;
      index.addUpdateRange(outside, inside);
      index.needsUpdate = true;
      pack.runs.all = outside + inside;
    },
  };
  return pack;
}

/** which run of the triangles is drawn: the picture takes what can be seen, the shadow its coarse copy */
export function runs(mesh: THREE.Mesh, pack: Pack, apart: () => boolean = () => false) {
  const of = (geometry: THREE.BufferGeometry) => (geometry === pack.fine?.geometry ? pack.fine.runs : pack.runs);
  mesh.userData.pack = pack;
  mesh.onBeforeRender = (_r, _s, _c, geometry) => geometry.setDrawRange(0, apart() ? of(geometry).all : of(geometry).outside);
  mesh.onBeforeShadow = (_r, _s, _c, _light, geometry) => {
    const { all, far } = of(geometry);
    if (apart()) geometry.setDrawRange(0, all);
    else geometry.setDrawRange(...far);
  };
}

/** The packs are stored gzipped; the browser unpacks them while they arrive. */
/** a request that got lost is made again, twice */
async function again<T>(job: () => Promise<T>): Promise<T> {
  for (const wait of [500, 1500]) {
    try {
      return await job();
    } catch {
      await new Promise((done) => setTimeout(done, wait));
    }
  }
  return job();
}

export const fetchJson = <T>(url: string) =>
  again(async () => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url}: ${response.status}`);
    return (await response.json()) as T;
  });

export const fetchBytes = (url: string, onProgress?: (f: number) => void) => again(() => unpack(url, onProgress));

async function unpack(url: string, onProgress?: (f: number) => void): Promise<Uint8Array> {
  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error(`${url}: ${response.status}`);
  const total = Number(response.headers.get("content-length")) || 0;
  let seen = 0;
  const counted = response.body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        seen += chunk.byteLength;
        if (total) onProgress?.(Math.min(1, seen / total));
        controller.enqueue(chunk);
      },
    }),
  );
  const plain = counted.pipeThrough(new DecompressionStream("gzip") as unknown as TransformStream<Uint8Array, Uint8Array>);
  const bytes = new Uint8Array(await new Response(plain).arrayBuffer());
  onProgress?.(1);
  return bytes;
}

export type PackUniforms = {
  uParts: { value: THREE.DataTexture };
  uG: { value: THREE.Matrix4[] };
  uOff: { value: THREE.Vector3 };
  uScale: { value: number };
  uX: { value: number };
  /** how far from the middle the parts have arrived, metres (used by the field) */
  uReach: { value: number };
  uFocus: { value: THREE.Vector2 };
  uClay: { value: THREE.Color };
  uGlow: { value: number };
  uTint: { value: THREE.Color };
  uTintAmount: { value: number };
};

const VERTEX_PARS = /* glsl */ `
attribute uvec3 aPoint;
uniform highp sampler2D uParts;
uniform mat4 uG[JOINTS];
uniform vec3 uOff;
uniform float uScale;
uniform float uX;
uniform float uReach;
varying vec3 vCol;
varying vec4 vMat;
varying vec3 vObj;
varying vec3 vObjN;
varying float vAO;
vec4 partRow(int part, int k){ int n = part * 4 + k; return texelFetch(uParts, ivec2(n & 1023, n >> 10), 0); }
float partOut(float delay){ float t = clamp(uX * 1.55 - delay * .55, 0., 1.); return t * t * (3. - 2. * t); }
`;

const PLACE = /* glsl */ `
int part = int(aPoint.y >> 16u);
vec4 row0 = partRow(part, 0);
vec4 row2 = partRow(part, 2);
mat4 joint = uG[int(row2.z + .5)];
vec3 atRest = uOff + uScale * vec3(aPoint.x & 0xffffu, aPoint.x >> 16u, aPoint.y & 0xffffu) / 65535.;
vec4 row3 = partRow(part, 3);
float arrived = clamp((uReach - length(row3.xy)) / .5, 0., 1.) * step(-.0152, row3.z);
`;
const MOVE = /* glsl */ `
vec3 transformed = (joint * vec4(atRest, 1.)).xyz + row0.xyz * partOut(row0.w);
transformed.z -= pow(1. - arrived, 3.) * .7;
transformed *= step(.0001, arrived);`;


/** Adds the part table, the joints and the exploded view to three's standard material. */
export function packMaterials(pack: Pack, options: { transparent?: boolean } = {}) {
  const uniforms: PackUniforms = {
    uParts: { value: pack.table },
    uG: { value: pack.groups.map(() => new THREE.Matrix4()) },
    uOff: { value: pack.offset },
    uScale: { value: pack.scale },
    uX: { value: 0 },
    uReach: { value: 99 },
    uFocus: { value: new THREE.Vector2(0, 0) },
    uClay: { value: new THREE.Color("#ffffff") },
    uGlow: { value: 1 },
    uTint: { value: new THREE.Color("#ffffff") },
    uTintAmount: { value: 0 },
  };
  const defines = { JOINTS: pack.groups.length };

  const material = new THREE.MeshStandardMaterial({
    color: "#ffffff",
    transparent: !!options.transparent,
    opacity: options.transparent ? 0.22 : 1,
    side: options.transparent ? THREE.DoubleSide : THREE.FrontSide,
    depthWrite: !options.transparent,
  });
  material.defines = { ...material.defines, ...defines };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${VERTEX_PARS}`)
      .replace(
        "#include <beginnormal_vertex>",
        /* glsl */ `${PLACE}
        vec3 facing = max(vec3(int(aPoint.z << 24u) >> 24, int(aPoint.z << 16u) >> 24, int(aPoint.z << 8u) >> 24) / 127., -1.);
        vec3 objectNormal = mat3(joint) * facing;
        vec4 row1 = partRow(part, 1);
        vCol = row1.rgb; vMat = vec4(row1.a, row2.x, row2.y, row2.w);
        vObj = atRest; vObjN = facing;
        vAO = mix(float(aPoint.z >> 24u) / 255., 1., .8 * partOut(row0.w) * min(1., uX * 4.));`,
      )
      .replace(
        "#include <begin_vertex>",
        MOVE,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        /* glsl */ `#include <common>
        uniform vec2 uFocus; uniform vec3 uClay; uniform float uGlow; uniform vec3 uTint; uniform float uTintAmount;
        varying vec3 vCol; varying vec4 vMat; varying vec3 vObj; varying vec3 vObjN; varying float vAO;
        float gFade; float gWeave;
        // 2 x 2 twill, 3 mm a tow, faded out where a tow is smaller than a pixel
        float twill(vec2 p, out float fade){
          p /= .0032; vec2 w = fwidth(p); fade = 1. - smoothstep(.25, .9, max(w.x, w.y));
          vec2 c = floor(p); float over = step(1.5, mod(c.x + c.y, 4.));
          vec2 f = fract(p) - .5; float round_ = over > .5 ? f.x : f.y;
          return mix(.42, 1., over) * (1. - 1.6 * round_ * round_);
        }`,
      )
      .replace(
        "#include <color_fragment>",
        /* glsl */ `#include <color_fragment>
        diffuseColor.rgb = vCol;
        int kind = int(vMat.z + .5);
        gFade = 0.; gWeave = .7;
        if (kind == 1) {
          vec3 n = abs(vObjN); vec2 p = n.x > n.y && n.x > n.z ? vObj.yz : n.y > n.z ? vObj.xz : vObj.xy;
          gWeave = twill(p, gFade);
          diffuseColor.rgb *= mix(1.4, .4 + 2.1 * gWeave, gFade);
        }
        // the colour comes in with the work: first what is wired, then what is coded, then everything
        float turnOf = abs(vMat.w - 2.) < .5 ? 0. : abs(vMat.w - 3.) < .5 ? 1. : 2.;
        float unfocused = uFocus.y * (1. - smoothstep(turnOf, turnOf + 1., uFocus.x));
        diffuseColor.rgb = mix(diffuseColor.rgb, uClay, unfocused);
        diffuseColor.rgb = mix(diffuseColor.rgb, uTint, uTintAmount * (1. - unfocused));`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        /* glsl */ `float roughnessFactor = mix(vMat.x, .92, unfocused);
        if (kind == 1) roughnessFactor = mix(roughnessFactor, mix(.34, .52, gWeave), gFade * (1. - unfocused));`,
      )
      .replace("#include <metalnessmap_fragment>", /* glsl */ `float metalnessFactor = vMat.y * (1. - unfocused);`)
      .replace(
        "#include <emissivemap_fragment>",
        /* glsl */ `if (kind == 3) totalEmissiveRadiance += vCol * uGlow * (1. - unfocused);`,
      )
      .replace(
        "#include <aomap_fragment>",
        /* glsl */ `#include <aomap_fragment>
        float shade = clamp(vAO * 1.25, 0., 1.);
        if (kind == 1) shade = mix(1., shade, .2);
        baked = shade;
        reflectedLight.indirectDiffuse *= mix(shade, 1., uSky);
        reflectedLight.indirectSpecular *= mix(mix(shade * shade, 1., .12), 1., uSky);
        reflectedLight.directDiffuse *= mix(1., shade, .55);
        reflectedLight.directSpecular *= mix(1., shade, .7);`,
      );
  };

  underSky(material);

  const depth = new THREE.MeshDepthMaterial();
  depth.defines = { ...depth.defines, ...defines };
  depth.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${VERTEX_PARS}`)
      .replace(
        "#include <begin_vertex>",
        `${PLACE}${MOVE}`,
      );
  };
  return { material, depth, uniforms };
}

export function packMesh(pack: Pack, options: { transparent?: boolean } = {}) {
  const { material, depth, uniforms } = packMaterials(pack, options);
  const mesh = new THREE.Mesh(pack.geometry, material);
  mesh.customDepthMaterial = depth;
  mesh.frustumCulled = false;
  mesh.castShadow = !options.transparent;
  mesh.receiveShadow = !options.transparent;
  runs(mesh, pack, () => uniforms.uX.value > 0);
  mesh.userData.stir = () => [...uniforms.uG.value.map((m) => m.elements), [uniforms.uX.value, uniforms.uReach.value, pack.runs.all]];
  return { mesh, uniforms, material };
}
