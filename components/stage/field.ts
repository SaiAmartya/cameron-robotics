import * as THREE from "three";
import { picture } from "./look";
import { underSky } from "./sky";
import { packMesh, type Pack, type PackUniforms } from "./pack";

type Decal = { file: string; joint: 0 | 1 | 2; corners: [number, number, number][] };

// where FIRST's field model puts the stickers: AprilTags under the CELLs, the name on the panels
const DECALS: Decal[] = [
  { file: "tag-ba", joint: 2, corners: [[0.1082, -0.2344, 0.9371], [0.54, -0.2344, 0.9371], [0.54, -0.3443, 0.8736], [0.1082, -0.3443, 0.8736]] },
  { file: "tag-bs", joint: 2, corners: [[0.54, 0.2724, 1.2297], [0.1082, 0.2724, 1.2297], [0.1082, 0.3824, 1.2932], [0.54, 0.3824, 1.2932]] },
  { file: "tag-ra", joint: 1, corners: [[-0.5395, -0.2724, 1.2297], [-0.1077, -0.2724, 1.2297], [-0.1077, -0.3824, 1.2932], [-0.5395, -0.3824, 1.2932]] },
  { file: "tag-rs", joint: 1, corners: [[-0.1077, 0.2344, 0.9371], [-0.5395, 0.2344, 0.9371], [-0.5395, 0.3443, 0.8736], [-0.1077, 0.3443, 0.8736]] },
  { file: "panel", joint: 0, corners: [[0.3832, 0.109, 0.8668], [-0.3828, 0.109, 0.8668], [-0.3828, 0.0423, 1.0166], [0.3832, 0.0423, 1.0166]] },
  { file: "panel", joint: 0, corners: [[-0.3828, -0.1088, 0.8667], [0.3832, -0.1088, 0.8667], [0.3832, -0.0421, 1.0165], [-0.3828, -0.0421, 1.0165]] },
];

const textures = new Map<string, THREE.Texture>();
function texture(file: string) {
  let t = textures.get(file);
  if (!t) {
    t = picture(`/3d/${file}.webp`);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    textures.set(file, t);
  }
  return t;
}

/** The BIOBUZZ field. `tilt` is 0 at the start of a match and 1 once a HIVE has tipped. */
export class Field {
  readonly group = new THREE.Group();
  tiltRed = 0;
  tiltBlue = 0;
  reach = 99;
  private sets: PackUniforms[] = [];
  private stickers: { mesh: THREE.Mesh; joint: number }[] = [];
  static readonly PIVOT = 1.11633;
  static readonly HIVE_X = 0.32385;

  constructor(
    private pack: Pack,
    glass: Pack,
  ) {
    const solid = packMesh(pack);
    const clear = packMesh(glass, { transparent: true });
    clear.material.opacity = 0.2;
    clear.mesh.renderOrder = 4;
    this.group.add(solid.mesh, clear.mesh);
    this.sets.push(solid.uniforms, clear.uniforms);
    for (const d of DECALS) {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(d.corners.flat(), 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
      g.setIndex([0, 1, 2, 0, 2, 3]);
      g.computeVertexNormals();
      const mesh = new THREE.Mesh(
        g,
        underSky(new THREE.MeshStandardMaterial({ map: texture(d.file), roughness: 0.5, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })),
      );
      mesh.matrixAutoUpdate = false;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.stickers.push({ mesh, joint: d.joint });
    }
  }

  pose() {
    const turn = (Math.PI / 3) as number;
    const m = [ID, tilt(this.pack.groups[1].p, this.tiltRed * turn, A), tilt(this.pack.groups[2].p, -this.tiltBlue * turn, B)];
    for (const u of this.sets) {
      u.uReach.value = this.reach;
      m.forEach((x, i) => u.uG.value[i]?.copy(x));
    }
    for (const s of this.stickers) {
      s.mesh.matrix.copy(m[s.joint]);
      s.mesh.visible = this.reach > 1;
      s.mesh.matrixWorldNeedsUpdate = true;
    }
  }
}

const ID = new THREE.Matrix4();
const A = new THREE.Matrix4();
const B = new THREE.Matrix4();
const T = new THREE.Matrix4();
function tilt(p: [number, number, number], a: number, out: THREE.Matrix4) {
  return out.makeTranslation(...p).multiply(T.makeRotationX(a)).multiply(T.makeTranslation(-p[0], -p[1], -p[2]));
}
