import * as THREE from "three";
import { refine } from "./fine";
import type { Studio } from "./look";
import { rest } from "./pack";
import { lightFrom, underIt } from "./sky";

const SAMPLES = 96;
/** the first few are too rough to look at */
const HIDDEN = 6;
const SHOWN = 42;

/**
 * What happens to a picture at rest. The same scene is drawn again and again, each time a
 * fraction of a pixel to the side, with the lamp and the lens moved a little and light from
 * another part of the sky, and the average replaces the live picture: edges without steps,
 * shadows that soften with distance, dark corners where light does not get in. After the last
 * one nothing needs drawing any more.
 */
export class Develop {
  private count = 0;
  private live = new THREE.FramebufferTexture(1, 1);
  private one = new THREE.FramebufferTexture(1, 1);
  private sum: THREE.WebGLRenderTarget;
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  private flat = new THREE.OrthographicCamera();
  private add: THREE.ShaderMaterial;
  private show: THREE.ShaderMaterial;
  private size = new THREE.Vector2();
  /** how much of the finished picture still lies over the live one after a touch */
  private left = 0;
  /** the picture to fade from is there already */
  private kept = false;

  constructor(private renderer: THREE.WebGLRenderer) {
    this.sum = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
    const vertexShader = "varying vec2 v; void main(){ v = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }";
    const common = { vertexShader, depthTest: false, depthWrite: false, toneMapped: false };
    this.add = new THREE.ShaderMaterial({
      ...common,
      uniforms: { one: { value: this.one } },
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      // light adds up, the numbers on a screen do not
      fragmentShader: "varying vec2 v; uniform sampler2D one; void main(){ gl_FragColor = vec4(pow(texture2D(one, v).rgb, vec3(2.2)), 1.); }",
    });
    this.show = new THREE.ShaderMaterial({
      ...common,
      transparent: true,
      uniforms: { sum: { value: this.sum.texture }, live: { value: this.live }, mixed: { value: 0 }, over: { value: 1 } },
      fragmentShader: /* glsl */ `
        varying vec2 v; uniform sampler2D sum, live; uniform float mixed, over;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main(){
          vec4 s = texture2D(sum, v);
          vec3 c = pow(s.rgb / max(s.a, 1.), vec3(1. / 2.2)) + (hash(gl_FragCoord.xy) - .5) / 255.;
          gl_FragColor = vec4(mix(texture2D(live, v).rgb, c, mixed), over);
        }`,
    });
    this.quad.frustumCulled = false;
  }

  get done() {
    return this.count >= SAMPLES;
  }

  /** one more sample; `draw` paints the scene to the canvas. Call `sharpen` first for a finer canvas. */
  step(studio: Studio, draw: () => void, sharpen: () => void) {
    const r = this.renderer;
    if (!this.count) {
      if (!this.kept) {
        // keep the last live picture to fade from, before the canvas gets its full resolution
        draw();
        this.fit(this.live);
        r.copyFramebufferToTexture(this.live);
        sharpen();
      }
      this.kept = false;
      this.fit(this.one);
      this.sum.setSize(this.size.x, this.size.y);
      const before = r.getClearColor(C).clone();
      const alpha = r.getClearAlpha();
      r.setClearColor(0, 0);
      r.setRenderTarget(this.sum);
      r.clear(true, false, false);
      r.setRenderTarget(null);
      r.setClearColor(before, alpha);
    }
    const n = ++this.count;
    rest.on = true;
    lightFrom(r, studio, n);
    const back = disturb(studio, n, this.size);
    const light = refine(studio.scene);
    underIt(studio.camera, draw);
    light();
    back();
    rest.on = false;
    r.copyFramebufferToTexture(this.one);
    this.paint(this.add, this.sum);
    this.show.uniforms.mixed.value = THREE.MathUtils.smoothstep(n, HIDDEN, SHOWN);
    this.show.uniforms.over.value = 1;
    this.paint(this.show, null);
    this.left = n > SHOWN ? 1 : 0;
  }

  /** a finer model has arrived: the same once more, from what shows now */
  again() {
    if (!this.count) return;
    this.paint(this.show, null);
    this.fit(this.live);
    this.renderer.copyFramebufferToTexture(this.live);
    this.kept = true;
    this.count = 0;
  }

  /** somebody touched something: the live picture takes over within a few frames */
  wake(cut: boolean) {
    this.kept = false;
    this.count = 0;
    if (cut) this.left = 0;
  }

  fade(dt: number) {
    if (this.left <= 0) return;
    this.left -= dt * 7;
    if (this.left <= 0) return;
    this.show.uniforms.mixed.value = 1;
    this.show.uniforms.over.value = this.left;
    this.paint(this.show, null);
  }

  private fit(t: THREE.FramebufferTexture) {
    this.renderer.getDrawingBufferSize(this.size);
    if (t.image.width === this.size.x && t.image.height === this.size.y) return;
    t.dispose();
    t.image.width = this.size.x;
    t.image.height = this.size.y;
    t.needsUpdate = true;
  }

  private paint(material: THREE.Material, target: THREE.WebGLRenderTarget | null) {
    const r = this.renderer;
    this.quad.material = material;
    r.setRenderTarget(target);
    r.render(this.quad, this.flat);
    r.setRenderTarget(null);
  }

  dispose() {
    this.live.dispose();
    this.one.dispose();
    this.sum.dispose();
    this.add.dispose();
    this.show.dispose();
  }
}

/** 0..1, spread evenly however many are taken */
function halton(i: number, base: number) {
  let f = 1;
  let r = 0;
  for (; i > 0; i = Math.floor(i / base)) r += (f /= base) * (i % base);
  return r;
}

/** moves the picture, the lamp and the lens by a little for the n-th sample; the answer puts them back */
function disturb({ camera, sun, lens, lamp }: Studio, n: number, size: THREE.Vector2) {
  const was = camera.projectionMatrix.clone();
  const eye = camera.position.clone();
  const light = sun.position.clone();
  const blur = sun.shadow.radius;
  const e = camera.projectionMatrix.elements;

  // a tent two pixels wide
  const tent = (u: number) => (u < 0.5 ? Math.sqrt(2 * u) - 1 : 1 - Math.sqrt(2 - 2 * u));
  e[8] += (tent(halton(n, 2)) * 2 * 0.75) / size.x;
  e[9] += (tent(halton(n, 3)) * 2 * 0.75) / size.y;

  if (lens) {
    const a = halton(n, 11) * Math.PI * 2;
    const r = Math.sqrt(halton(n, 13)) * lens.wide;
    const [x, y] = [Math.cos(a) * r, Math.sin(a) * r];
    camera.position.addScaledVector(X.setFromMatrixColumn(camera.matrixWorld, 0), x).addScaledVector(X.setFromMatrixColumn(camera.matrixWorld, 1), y);
    // what is at the focus stays where it is
    e[8] -= (x / lens.focus) * e[0];
    e[9] -= (y / lens.focus) * e[5];
  }
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  camera.updateMatrixWorld();

  // the lamp is a round softbox
  const a = halton(n, 5) * Math.PI * 2;
  const r = Math.sqrt(halton(n, 7)) * lamp;
  X.subVectors(light, sun.target.position).normalize();
  Y.set(0, 0, 1).cross(X).normalize();
  Z.crossVectors(X, Y);
  sun.position.addScaledVector(Y, Math.cos(a) * r).addScaledVector(Z, Math.sin(a) * r);
  sun.shadow.radius = 1.5;

  return () => {
    camera.projectionMatrix.copy(was);
    camera.projectionMatrixInverse.copy(was).invert();
    camera.position.copy(eye);
    camera.updateMatrixWorld();
    sun.position.copy(light);
    sun.shadow.radius = blur;
  };
}

const X = new THREE.Vector3();
const Y = new THREE.Vector3();
const Z = new THREE.Vector3();
const C = new THREE.Color();
