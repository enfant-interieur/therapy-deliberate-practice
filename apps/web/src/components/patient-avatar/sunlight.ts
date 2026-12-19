import {
  DataTexture,
  LinearFilter,
  RedFormat,
  RepeatWrapping,
  Vector4,
  type WebGLProgramParametersWithUniforms,
} from "three";
import type { Environment } from "./locations";

// A sun projection perpendicular to the fixed key direction. This is
// world-anchored, including during a dolly, nod or shoulder movement.
// Strength, spatial frequency in cycles/metre and two offsets in cycles.
const projection: Record<Environment, [number, number, number, number]> = {
  office: [0, 1, 0, 0],
  meadow: [0, 1, 0, 0],
  grove: [0.94, 1.07, 0.641, 0.203],
  ritual: [0.85, 1.07, 0.625, 0.156],
  oak: [1.1, 0.82, 0.5, 0.547],
  bench: [0.49, 0.78, 0.672, 0.516],
};

const size = 192;
let pixels: Uint8Array<ArrayBuffer> | undefined;
export function canopy() {
  if (pixels) return pixels;
  let seed = 1771;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const index = (x: number, y: number) =>
    ((y + size) % size) * size + ((x + size) % size);
  const cover = new Uint8Array(size * size).fill(255);
  // Overlapping leaves grouped around branches, with periodic boundaries.
  // Blur the light passing between them, not the individual leaf edges.
  for (let branch = 0; branch < 83; branch++) {
    const x = size * rnd(),
      y = size * rnd(),
      a = Math.PI * 2 * rnd();
    const tx = Math.cos(a),
      ty = Math.sin(a);
    for (let i = 0; i < 12; i++) {
      const along = (rnd() - 0.5) * 48;
      const across = (rnd() - 0.5) * 21;
      const px = x + along * tx + across * ty,
        py = y + along * ty - across * tx;
      const angle = a + (rnd() - 0.5) * 2.34;
      const c = Math.cos(angle),
        s = Math.sin(angle);
      const length = 4 + rnd() * 9,
        width = length * (0.28 + 0.33 * rnd());
      for (let j = Math.floor(py - length); j <= py + length; j++) {
        for (let k = Math.floor(px - length); k <= px + length; k++) {
          const u = ((k - px) * c + (j - py) * s) / length;
          const v = ((j - py) * c - (k - px) * s) / width;
          if (u * u + v * v < 1) cover[index(k, j)] = 0;
        }
      }
    }
  }
  // Two passes of a separable box give a tent filter. At this scale the
  // softness reads as light through a canopy several metres above the seat.
  let input = cover,
    output = new Uint8Array(cover.length);
  const radius = 2;
  for (let pass = 0; pass < 4; pass++) {
    for (let y = 0; y < size; y++) {
      let sum = 0;
      for (let x = -radius; x <= radius; x++) sum += input[index(x, y)];
      for (let x = 0; x < size; x++) {
        output[x * size + y] = Math.round(sum / (2 * radius + 1));
        sum += input[index(x + radius + 1, y)] - input[index(x - radius, y)];
      }
    }
    [input, output] = [output, input];
  }
  pixels = input;
  return input;
}

export class Sunlight {
  readonly placement = new Vector4(0, 1, 0, 0);
  private texture?: DataTexture;
  get visibility() {
    if (!this.texture) {
      const map = (this.texture = new DataTexture(
        canopy(),
        size,
        size,
        RedFormat,
      ));
      map.wrapS = map.wrapT = RepeatWrapping;
      map.minFilter = map.magFilter = LinearFilter;
      map.name = "Canopy visibility";
      map.needsUpdate = true;
    }
    return this.texture;
  }
  select(id: Environment) {
    this.placement.fromArray(projection[id]);
  }
  // The seat and all actor materials sample the same world-space field.
  // Uniform identity is stable across room changes and speaker replacement.
  attach(shader: WebGLProgramParametersWithUniforms) {
    shader.uniforms.canopyMap = { value: this.visibility };
    shader.uniforms.canopyProjection = { value: this.placement };
    const world = "varying vec3 vWorldSite;\n";
    shader.vertexShader =
      world +
      shader.vertexShader.replace(
        "#include <project_vertex>",
        "#include <project_vertex>\nvWorldSite=(modelMatrix*vec4(transformed,1.)).xyz;",
      );
    shader.fragmentShader =
      sunUniforms +
      world +
      shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        sunlight + "\n#include <opaque_fragment>",
      );
  }
  dispose() {
    this.texture?.dispose();
    this.texture = undefined;
  }
}

const sunUniforms = `
uniform sampler2D canopyMap;
uniform vec4 canopyProjection;
`;
const sunlight = `
#if NUM_DIR_LIGHTS > 0
if (canopyProjection.x > 0.) {
  vec3 site=vWorldSite;
  vec2 plane=vec2(dot(site,vec3(.398,0.,.917)),dot(site,vec3(.698,.647,-.303)));
  float gap=texture2D(canopyMap,plane*canopyProjection.y+canopyProjection.zw).r;
  vec3 sun=directionalLights[0].color;
  sun/=max(.001,max(sun.r,max(sun.g,sun.b)));
  float incident=.15+.85*smoothstep(-.16,.94,dot(normal,directionalLights[0].direction));
  float influence=canopyProjection.x*incident;
  outgoingLight*=1.-.125*influence;
  outgoingLight+=(outgoingLight+.28*diffuseColor.rgb)*sun*(gap*.92*influence);
}
#endif
`;
