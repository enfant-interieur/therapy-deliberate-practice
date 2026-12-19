import {
  BufferGeometry,
  Float32BufferAttribute,
  HemisphereLight,
  LightProbe,
  DirectionalLight,
  Mesh,
  Scene,
  ShaderMaterial,
  SRGBColorSpace,
  Texture,
  type Group,
  type WebGLRenderer,
  type PerspectiveCamera,
} from "three";
import type { Backdrop, Environment } from "./environments";
import type { Framing } from "./camera";
import { createListener } from "./listenerFocus";
import { buildSeating } from "./seating";
import optics from "./optics.json";
import type { Sunlight } from "./sunlight";
import probes from "./probes.json";
import { physicalSet } from "./locations";
export { default as lens } from "./optics.json";

const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const band = (x: number, center: number, radius: number) =>
  smooth(radius, radius * 0.68, Math.abs(x - center));

// Approximate distances from the lens in metres for the room and landscape.
// The terrain is continuous beneath the independent furniture meshes. Keep the
// plane just below the shadow receiver to avoid seams at the chair feet.
export function sceneryDepth(id: Environment, u: number, v: number) {
  const floorDepth =
    (optics.focal * (optics.eye - optics.floor + 0.021)) /
    Math.max(1, v * optics.height - optics.horizon);
  switch (id) {
    case "office": {
      const wall = Math.min(6.26, 4.02 + 5.22 * u);
      const plant =
        band(u, 0.484, 0.073) * smooth(0.11, 0.22, v) * smooth(0.705, 0.626, v);
      const lamp = band(u, 0.854, 0.053) * smooth(0.79, 0.66, v);
      const table = smooth(0.195, 0.135, u) * smooth(0.314, 0.49, v);
      const foreground = smooth(0.339, 0.105, u) * smooth(0.655, 0.933, v);
      return Math.min(
        floorDepth,
        wall - 0.65 * plant - 0.54 * lamp,
        6.52 - 2.73 * table,
        6.72 - 4.46 * foreground,
      );
    }
    case "bench": {
      const tree = smooth(0.146, 0.08, u - 0.035 * v);
      const leaves = smooth(0.325, 0.121, v) * (1 - smooth(0.46, 0.68, u));
      const foreground = smooth(0.759, 0.976, v) * smooth(0.39, 0.14, u);
      return Math.min(
        floorDepth,
        22 - 17.31 * Math.max(tree, leaves),
        10 - 7.66 * foreground,
      );
    }
    case "ritual":
    case "grove": {
      const trunk = band(u, 0.48, 0.16) * smooth(0.6, 0.36, v);
      const drum =
        smooth(0.26, 0.194, u) *
        smooth(0.31, 0.413, v) *
        smooth(0.832, 0.686, v);
      const fern = smooth(0.704, 0.933, v) * smooth(0.54, 0.21, u);
      return Math.min(
        floorDepth,
        12.43 - 4.31 * trunk,
        9.43 - 4.61 * drum,
        6.56 - 4.12 * fern,
      );
    }
    case "oak": {
      const trunk = smooth(0.779, 0.934, u + 0.29 * (v - 0.34) ** 2);
      const branches = smooth(0.372, 0.19, v + 0.058 * Math.sin(4 * u));
      const grass = smooth(0.623, 0.971, v) * smooth(0.21, 0.095, u);
      return Math.min(
        floorDepth,
        20.84 - 15.63 * Math.max(trunk, branches),
        10.4 - 8.18 * grass,
      );
    }
    case "meadow": {
      const foreground = smooth(0.476, 0.91, v) * smooth(0.337, 0.16, u);
      return Math.min(
        floorDepth,
        21 - 10 * smooth(0.39, 0.541, v),
        11.55 - 9.03 * foreground,
      );
    }
  }
}

// Projective coordinates preserve straight architectural lines across varying
// depths. The extra perimeter absorbs small shifts in the optical centre.
export function buildScenery(id: Environment) {
  const cols = 96,
    rows = 64,
    positions = [],
    indices = [],
    projection = [];
  for (let row = 0; row <= rows; row++) {
    const v = (1.048 * row) / rows - 0.024;
    for (let col = 0; col <= cols; col++) {
      const u = (1.048 * col) / cols - 0.024,
        d = sceneryDepth(id, u, v),
        k = d / optics.focal;
      positions.push(
        optics.left + optics.width * (u - 0.5) * k,
        optics.eye + (optics.horizon - v * optics.height) * k,
        optics.distance - d,
      );
      projection.push(u * d, (1 - v) * d, d);
      if (col && row) {
        const i = row * (cols + 1) + col,
          a = i - cols - 1;
        indices.push(a - 1, i - 1, a, a, i - 1, i);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute(
    "projection",
    new Float32BufferAttribute(projection, 3),
  );
  geometry.setIndex(indices);
  return geometry;
}
type Lighting = {
  sky: number;
  bounce: number;
  key: number;
  rim: number;
  brightness: number;
  strength: number;
  edge: number;
  scale: number;
  depth: number;
  shift: number;
};
export const lighting: Record<Environment, Lighting> = {
  office: {
    sky: 0xfff7ec,
    bounce: 0xeee3db,
    key: 0xffe7c5,
    rim: 0xffcb8c,
    brightness: 2.8,
    strength: 0.77,
    edge: 1.21,
    scale: 0.963,
    depth: -0.058,
    shift: 0,
  },
  grove: {
    sky: 0xe2f4ff,
    bounce: 0xbfd6bb,
    key: 0xffedc9,
    rim: 0xffca87,
    brightness: 2.65,
    strength: 1.15,
    edge: 1.6,
    scale: 0.956,
    depth: -0.244,
    shift: 0,
  },
  ritual: {
    sky: 0xfff8e6,
    bounce: 0xc2d7bd,
    key: 0xffdfa9,
    rim: 0xffbd68,
    brightness: 2.67,
    strength: 1.14,
    edge: 1.65,
    scale: 0.956,
    depth: -0.244,
    shift: 0.049,
  },
  bench: {
    sky: 0xeaf4ff,
    bounce: 0xfff0dc,
    key: 0xfff7e4,
    rim: 0xffd68e,
    brightness: 3.31,
    strength: 1.13,
    edge: 1.81,
    scale: 0.955,
    depth: -0.061,
    shift: -0.048,
  },
  oak: {
    sky: 0xfffce9,
    bounce: 0xd2e8bb,
    key: 0xffebbf,
    rim: 0xffe091,
    brightness: 3.12,
    strength: 1.11,
    edge: 1.63,
    scale: 0.958,
    depth: -0.091,
    shift: -0.088,
  },
  meadow: {
    sky: 0xeee8ff,
    bounce: 0xf8e2ed,
    key: 0xffd9c5,
    rim: 0xffac75,
    brightness: 2.88,
    strength: 0.86,
    edge: 1.55,
    scale: 0.959,
    depth: -0.134,
    shift: -0.078,
  },
};
// Share the precise floor and joint calibration with the model exporter.
export function placeSpeaker(actor: Group, id: Environment) {
  const profile = lighting[id];
  // Scale around the floor contact so a change in seat height never leaves
  // a gap under the shoes or changes the patient's proportions.
  actor.scale.setScalar(profile.scale);
  actor.position.set(
    profile.shift,
    optics.floor * (1 - profile.scale),
    profile.depth,
  );
}

// Replace some broad hemispherical fill with the direction-dependent
// irradiance of the set. Share the calibrated exposure with Cycles.
export function setFill(
  id: Environment,
  sky: HemisphereLight,
  probe: LightProbe,
) {
  const profile = lighting[id];
  sky.color.setHex(profile.sky);
  sky.groundColor.setHex(profile.bounce);
  const amount = 0.39;
  sky.intensity = profile.brightness * (1 - amount);
  const { color, groundColor } = sky;
  const energy =
    0.1063 * (color.r + groundColor.r) +
    0.3576 * (color.g + groundColor.g) +
    0.0361 * (color.b + groundColor.b);
  probe.sh.fromArray(probes[physicalSet(id)]);
  probe.intensity = (amount * profile.brightness * energy) / Math.PI;
}

export function createSet(scene: Scene, actor: Group, sun: Sunlight) {
  const sky = new HemisphereLight(),
    probe = new LightProbe(),
    key = new DirectionalLight(),
    rim = new DirectionalLight();
  key.position.set(-3.8, 4.87, 1.65);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, {
    left: -1.54,
    right: 1.53,
    top: 1.2,
    bottom: -1.76,
    near: 0.5,
    far: 12,
  });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.bias = -0.00056;
  key.shadow.normalBias = 0.003;
  key.shadow.radius = 10;
  rim.position.set(-3.2, 1.62, -3.51);
  scene.add(sky, probe, key, rim);
  const material = new ShaderMaterial({
    uniforms: { map: { value: null }, focus: { value: 0 } },
    vertexShader: `
     attribute vec3 projection;
     varying vec3 imageCoord;
     void main(){
       imageCoord=projection;
       gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
     }`,
    fragmentShader: `
     varying vec3 imageCoord;
     uniform sampler2D map;
     uniform float focus;
     void main(){
       vec2 uv=imageCoord.xy/imageCoord.z;
       float coc=min(1.,abs(1.-3.91/imageCoord.z)*1.8);
       float lod=max(0.,log2(max(1.,fwidth(uv.x)*1672.))-.3);
       float radius=coc*focus*2.45;
       vec3 rgb;
       // A small disk in linear light keeps the out-of-focus highlights
       // round. The full-body gate takes the single-sample path.
       if(radius>.52){
         vec2 stepUV=vec2(radius)/vec2(textureSize(map,0));
         float level=max(lod,log2(1.+radius*.57));
         rgb=textureLod(map,uv,level).rgb;
         for(int i=0;i<6;i++){
           float azimuth=1.04719755*float(i)+.25;
           rgb+=textureLod(map,uv+stepUV*vec2(cos(azimuth),sin(azimuth)),level).rgb;
         }
         rgb*=.14285714;
       }else{
         rgb=textureLod(map,uv,max(lod,.8*coc+.05)).rgb;
       }
       vec2 delta=uv-vec2(.559,.55);
       gl_FragColor=vec4(rgb*(1.-.34*dot(delta,delta)),1.);
       #include <colorspace_fragment>
     }`,
  });
  let shot: Framing = "wide";
  let listener: ReturnType<typeof createListener> | undefined;
  let furniture: ReturnType<typeof buildSeating> | undefined;
  let mesh: Mesh<BufferGeometry, ShaderMaterial> | undefined;
  let texture: Texture | undefined;
  return {
    focus(view: Framing) {
      shot = view;
      material.uniforms.focus.value =
        view === "wide"
          ? 0
          : view === "medium"
            ? 0.6
            : view === "dialogue"
              ? 0.34
              : 1.23;
    },
    get accompanied() {
      return !!listener;
    },
    foreground(
      renderer: WebGLRenderer,
      camera: PerspectiveCamera,
      time: number,
    ) {
      listener?.render(renderer, camera, time, shot);
    },
    change({ id, image, seat, guide }: Backdrop) {
      if (texture?.image === image && Boolean(listener) === Boolean(guide))
        return;
      if (id === "ritual" && !guide) throw Error("listener_image_missing");
      listener?.dispose();
      listener = guide ? createListener(guide, id !== "ritual") : undefined;
      if (texture?.image === image) return;
      const profile = lighting[id];
      placeSpeaker(actor, id);
      const next = buildSeating(id, seat, actor, sun);
      if (furniture) {
        scene.remove(furniture.group);
        furniture.dispose();
      }
      furniture = next;
      scene.add(furniture.group);
      setFill(id, sky, probe);
      key.color.setHex(profile.key);
      key.intensity = profile.strength;
      rim.color.setHex(profile.rim);
      rim.intensity = profile.edge;
      const geometry = buildScenery(id);
      if (mesh) {
        mesh.geometry.dispose();
        mesh.geometry = geometry;
      } else {
        mesh = new Mesh(geometry, material);
        mesh.renderOrder = -1;
        scene.add(mesh);
      }
      texture?.dispose();
      texture = new Texture(image);
      texture.colorSpace = SRGBColorSpace;
      texture.needsUpdate = true;
      material.uniforms.map.value = texture;
    },
    dispose() {
      texture?.dispose();
      listener?.dispose();
      furniture?.dispose();
      key.shadow.dispose();
      mesh?.geometry.dispose();
      material.dispose();
    },
  };
}
