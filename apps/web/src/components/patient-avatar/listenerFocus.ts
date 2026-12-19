import {
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  SRGBColorSpace,
  Texture,
  Vector2,
  WebGLRenderTarget,
  type WebGLRenderer,
  type PerspectiveCamera,
} from "three";
import type { Framing } from "./camera";
import { listenerGeometry, listenerPivot } from "./listeners";

// Draw the near actor in a separate depth buffer. Filtering the premultiplied
// image *after* rasterization lets the blur cross the shoulder silhouette
// without leaking foreground colour onto the in-focus patient's face.
export function createListener(image: HTMLImageElement, therapy: boolean) {
  const foreground = new Scene();
  const atlas = new Texture(image);
  atlas.colorSpace = SRGBColorSpace;
  atlas.needsUpdate = true;
  const material = new MeshBasicMaterial({
    map: atlas,
    alphaTest: 0.52,
    vertexColors: true,
    side: DoubleSide,
    color: 0xf8efe5,
  });
  const geometry = listenerGeometry(therapy);
  const head = new Group(),
    pivot = listenerPivot();
  for (const [name, shape] of Object.entries(geometry)) {
    const part = new Mesh(shape, material);
    part.name = name;
    if (name === "Head") {
      head.position.copy(pivot);
      part.position.copy(pivot).negate();
      head.add(part);
      foreground.add(head);
    } else foreground.add(part);
  }
  const target = new WebGLRenderTarget(384, 216);
  const screen = new Scene();
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const plane = new PlaneGeometry(2, 2);
  const step = new Vector2();
  const lens = new ShaderMaterial({
    uniforms: { photo: { value: target.texture }, texel: { value: step } },
    transparent: true,
    depthWrite: false,
    depthTest: false,
    vertexShader: `
      varying vec2 sampleAt;
      void main(){sampleAt=uv; gl_Position=vec4(position.xy,0.,1.);}
    `,
    fragmentShader: `
      varying vec2 sampleAt;
      uniform sampler2D photo;
      uniform vec2 texel;
      void main(){
        if(sampleAt.x>.58)discard;
        vec4 sum=texture2D(photo,sampleAt)*4.;
        for(int i=0;i<8;i++){
          float a=.78539816*float(i);
          vec2 ray=vec2(cos(a),sin(a));
          sum+=texture2D(photo,sampleAt+ray*texel)*2.;
          sum+=texture2D(photo,sampleAt+ray*texel*1.96);
        }
        if(sum.a<.01)discard;
        gl_FragColor=vec4(sum.rgb/sum.a,sum.a/28.);
        #include <colorspace_fragment>
      }
    `,
  });
  screen.add(new Mesh(plane, lens));
  return {
    render(
      renderer: WebGLRenderer,
      view: PerspectiveCamera,
      time: number,
      shot: Framing,
    ) {
      if (shot === "close") return;
      const focus = shot === "wide" ? 0 : shot === "medium" ? 0.6 : 0.34;
      foreground.position.x = shot === "dialogue" ? 0.078 : 0;
      const h = Math.round(384 / view.aspect);
      target.setSize(384, h);
      step.set((1.24 + focus) / 384, (1.24 + focus) / h);
      const t = time % 13.2;
      head.rotation.x =
        0.007 * Math.sin(t * 1.42) -
        0.029 * Math.exp(-(((t - 4.9) / 0.27) ** 2));
      head.rotation.y = 0.014 * Math.sin(t * 0.95);
      const previous = renderer.getRenderTarget(),
        clear = renderer.autoClear;
      try {
        renderer.setRenderTarget(target);
        renderer.render(foreground, view);
        renderer.setRenderTarget(previous);
        renderer.autoClear = false;
        renderer.render(screen, camera);
      } finally {
        renderer.autoClear = clear;
        renderer.setRenderTarget(previous);
      }
    },
    dispose() {
      Object.values(geometry).forEach((g) => g.dispose());
      atlas.dispose();
      material.dispose();
      target.dispose();
      lens.dispose();
      plane.dispose();
    },
  };
}
