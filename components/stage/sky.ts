import * as THREE from "three";
import type { Studio } from "./look";

const SIZE = 2048;

const depth = new THREE.DepthTexture(SIZE, SIZE, THREE.UnsignedIntType);
depth.compareFunction = THREE.LessEqualCompare;
depth.minFilter = depth.magFilter = THREE.LinearFilter;

/** Shared by every material: light from one direction of the sky, for the picture at rest. */
export const SKY = {
  /** 0 in a live picture, 1 at rest */
  uSky: { value: 0 },
  uSkyMap: { value: null as THREE.DepthTexture | null },
  uSkyFromEye: { value: new THREE.Matrix4() },
  uSkyDir: { value: new THREE.Vector3(0, 0, 1) },
  uSkyUp: { value: new THREE.Vector3(0, 0, 1) },
  uSkySeed: { value: 0 },
};

export const SKY_PARS = /* glsl */ `
uniform float uSky, uSkySeed; uniform highp sampler2DShadow uSkyMap; uniform vec3 uSkyDir, uSkyUp; varying vec4 vSky;
/** 1 where nothing stands between here and that direction; the edges are scattered from sample to sample */
float skySeen(float bias){
  vec3 q = vSky.xyz / vSky.w * .5 + .5;
  if (any(lessThan(q, vec3(.001))) || any(greaterThan(q, vec3(.999)))) return 1.;
  float a = fract(sin(dot(gl_FragCoord.xy + uSkySeed, vec2(12.9898, 78.233))) * 43758.5453) * 6.2832;
  vec2 o = vec2(cos(a), sin(a)) * ${(2.2 / SIZE).toFixed(7)};
  return .5 * (texture(uSkyMap, vec3(q.xy + o, q.z - bias)) + texture(uSkyMap, vec3(q.xy - o, q.z - bias)));
}
`;
const VERTEX_PARS = "uniform mat4 uSkyFromEye; varying vec4 vSky;\n";
const last = (shader: string, line: string) => shader.replace(/\}\s*$/, `${line}\n}`);

/**
 * Lets a standard material be lit by the sky at rest. Live, the light from all around is only
 * dimmed by the shade worked out beforehand (`baked`); at rest every sample asks one direction
 * whether it is open, and the average is what really gets in.
 */
export function underSky<T extends THREE.Material>(material: T): T {
  const before = material.onBeforeCompile;
  const key = before.toString();
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    Object.assign(shader.uniforms, SKY);
    shader.vertexShader = last(VERTEX_PARS + shader.vertexShader, "vSky = uSkyFromEye * mvPosition;");
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>\n${SKY_PARS}\nfloat baked = 1.;`).replace(
      "vec3 totalDiffuse =",
      /* glsl */ `if (uSky > 0.) {
        // what is shut off still gets some light from what stands in the way
        float seen = mix(.22, 1., skySeen(.0006));
        float up = .5 + .5 * dot(normal, uSkyUp);
        reflectedLight.indirectDiffuse *= 2. * max(dot(normal, uSkyDir), 0.) * seen + (1. - up) * baked;
        vec3 r = reflect(-normalize(vViewPosition), normal);
        float below = 1. - smoothstep(-.4, .4, dot(r, uSkyUp));
        reflectedLight.indirectSpecular *= 7. * pow(max(dot(r, uSkyDir), 0.), 6.) * seen + below * baked;
      }
      vec3 totalDiffuse =`,
    );
  };
  material.customProgramCacheKey = () => `${key} under the sky`;
  return material;
}

/** the same for the floor, which only shows what is missing of the light */
export function floorUnderSky(material: THREE.ShadowMaterial) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, SKY);
    shader.vertexShader = last(VERTEX_PARS + shader.vertexShader, "vSky = uSkyFromEye * mvPosition;");
    shader.fragmentShader = last(
      shader.fragmentShader.replace("#include <common>", `#include <common>\n${SKY_PARS}`),
      /* glsl */ `if (uSky > 0.) {
        float lost = .42 * 2. * dot(uSkyUp, uSkyDir) * (1. - skySeen(.0004));
        gl_FragColor.a = 1. - (1. - gl_FragColor.a) * (1. - lost);
      }`,
    );
  };
  return material;
}

const target = new THREE.WebGLRenderTarget(SIZE, SIZE, { depthTexture: depth, format: THREE.RedFormat, generateMipmaps: false });
const eye = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.5, 9);
const plain = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
const CASTS = 1;
eye.layers.set(CASTS);
eye.up.set(0, 1, 0);

/** draws what the n-th direction of the sky sees of the scene, and tells the materials */
export function lightFrom(renderer: THREE.WebGLRenderer, studio: Studio, n: number) {
  const { scene, sun } = studio;
  // spread evenly over the half sphere above the floor
  const z = 0.03 + 0.97 * ((n * 0.7548776662) % 1);
  const a = Math.PI * 2 * ((n * 0.569840291) % 1);
  const r = Math.sqrt(1 - z * z);
  D.set(Math.cos(a) * r, Math.sin(a) * r, z);

  const area = sun.shadow.camera.right;
  eye.left = eye.bottom = -area;
  eye.right = eye.top = area;
  eye.updateProjectionMatrix();
  eye.position.copy(sun.target.position).addScaledVector(D, 5);
  eye.lookAt(sun.target.position);
  eye.updateMatrixWorld();

  const own: [THREE.Mesh, THREE.Material | THREE.Material[]][] = [];
  scene.traverseVisible((o) => {
    if (!(o instanceof THREE.Mesh) || !o.castShadow) return;
    own.push([o, o.material]);
    o.layers.enable(CASTS);
    o.material = o.customDepthMaterial ?? plain;
  });
  renderer.setRenderTarget(target);
  renderer.clear(true, true, false);
  renderer.render(scene, eye);
  renderer.setRenderTarget(null);
  for (const [mesh, material] of own) mesh.material = material;
  SKY.uSkySeed.value = n * 1.618;
}

/** paints with that light; the eye has its own idea of where its direction is */
export function underIt(camera: THREE.PerspectiveCamera, draw: () => void) {
  const view = camera.matrixWorldInverse;
  SKY.uSkyFromEye.value.copy(eye.projectionMatrix).multiply(eye.matrixWorldInverse).multiply(camera.matrixWorld);
  SKY.uSkyDir.value.copy(D).transformDirection(view);
  SKY.uSkyUp.value.set(0, 0, 1).transformDirection(view);
  SKY.uSkyMap.value = depth;
  SKY.uSky.value = 1;
  draw();
  SKY.uSky.value = 0;
  SKY.uSkyMap.value = null;
}

const D = new THREE.Vector3();
