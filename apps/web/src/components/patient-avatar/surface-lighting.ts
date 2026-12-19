import {
  DataTexture,
  DoubleSide,
  LinearFilter,
  MeshStandardMaterial,
  type MeshBasicMaterial,
  type Vector3,
} from "three";
import { cosines, curvatures, integrateDiffusion } from "./diffusion";

let pixels: ReturnType<typeof integrateDiffusion> | undefined;
function profile() {
  pixels ??= integrateDiffusion();
  const lut = new DataTexture(pixels, cosines, curvatures);
  lut.name = "Diffuse profile";
  lut.magFilter = lut.minFilter = LinearFilter;
  lut.needsUpdate = true;
  return lut;
}

const dermis = `
uniform sampler2D tissueLight;
float curvatureIndex;
void lightSkin(in IncidentLight lamp,in vec3 position,in vec3 n,in vec3 eye,
               in vec3 coat,in PhysicalMaterial mat,inout ReflectedLight light) {
  RE_Direct_Physical(lamp,position,n,eye,coat,mat,light);
  float cosine=dot(n,lamp.direction);
  vec2 q=vec2(cosine*0.5+0.5,curvatureIndex);
  vec2 size=vec2(${cosines}.0,${curvatures}.0);
  vec3 wrap=(texture2D(tissueLight,(q*(size-1.0)+0.5)/size).rgb-128./255.)*0.5;
  vec3 through=vec3(.103,.024,.011)*vTissue.b*smoothstep(.14,.9,-cosine);
  light.directDiffuse+=lamp.color*BRDF_Lambert(mat.diffuseContribution)*(wrap+through);
}
#undef RE_Direct
#define RE_Direct lightSkin
`;

// Spatial gradients are taken on the deformed geometry and projected atlas.
// Bound the perturbation at silhouettes and rapidly changing UV seams.
const detail = `
float value=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
float grain=log2(0.035+value);
vec2 slope=clamp(vec2(dFdx(grain),dFdy(grain)),vec2(-.21),vec2(.21));
vec3 viewNormal=normal;
float facing=saturate(dot(viewNormal,normalize(vViewPosition)));
`;

const skinSurface = `
float radiusChange=length(fwidth(viewNormal))/max(0.0008,length(fwidth(vViewPosition)));
curvatureIndex=sqrt(saturate((radiusChange+vTissue.b*70.)/320.));
float lip=vTissue.r;
float oil=vTissue.g;
roughnessFactor=clamp(.66-.143*oil-.206*lip+.12*length(slope),.35,.73);
normal=normalize(normal-vec3(slope,0.)*facing*.165);
diffuseColor.rgb*=1.-min(.52,vTissue.a)*.24;
`;

// The highlight on the cornea stays in view space as the underlying iris
// rotates. Include a narrow reflected strip of sky and lid occlusion.
const irisSurface = `
vec2 xy=vTissue.rg*2.-1.;
float radial=length(xy);
float iris=1.-smoothstep(.326,.395,radial);
float pupil=1.-smoothstep(.125,.176,radial);
float limbus=exp(-pow(abs(radial-.34)*26.,2.));
float lid=smoothstep(.12,.42,-xy.y);
roughnessFactor=.38-.086*iris;
diffuseColor.rgb*=(1.+.155*iris-.20*limbus-.26*pupil)*(1.-.23*lid);
`;

const lashLine = `
outgoingLight*=1.-.58*smoothstep(.56,.95,vTissue.a);
`;
const reflections = `
vec3 r=reflect(-geometryViewDir,normal);
float cornea=1.-smoothstep(.32,.51,radial);
float glint=0.;
vec3 source=vec3(1.);
#if NUM_DIR_LIGHTS > 0
  vec3 lightDirection=directionalLights[0].direction;
  source=directionalLights[0].color;
  source/=max(.001,max(source.r,max(source.g,source.b)));
  vec3 d=r-normalize(mix(vec3(0.,0.,1.),lightDirection,.55));
  glint=exp(-dot(d.xy*vec2(16.,10.),d.xy*vec2(16.,10.)));
#endif
float skyReflection=exp(-pow(abs(r.y-.37)*7.,2.))*(.1+.9*smoothstep(-.62,-.1,r.x));
outgoingLight+=cornea*(1.-lid)*(.23*glint*source+vec3(.018,.023,.032)*skyReflection);
`;

// Approximate a comb direction from the vertical lines of the hair atlas.
// A long narrow primary reflection and broader pigmented secondary reflection
// shift in opposite directions as the view moves past the key and rim.
const fibres = `
vec3 gx=dFdx(-vViewPosition),gy=dFdy(-vViewPosition);
vec3 along=gx*dFdy(vMapUv.x)-gy*dFdx(vMapUv.x);
vec3 fibre=along*inversesqrt(max(1.e-20,dot(along,along)));
fibre*=mix(1.,-1.,step(0.,fibre.y));
vec3 lustre=vec3(0.);
#if NUM_DIR_LIGHTS > 0
for(int j=0;j<NUM_DIR_LIGHTS;j++){
  vec3 l=directionalLights[j].direction;
  vec3 h=normalize(l+geometryViewDir);
  float theta=dot(fibre,h);
  float forward=smoothstep(-.65,.58,dot(normal,l));
  float parallel=saturate(1.-abs(dot(fibre,l)));
  float shine=exp(-78.*(theta+.075)*(theta+.075));
  float shimmer=exp(-24.*(theta-.15)*(theta-.15));
  lustre+=directionalLights[j].color*forward*parallel*(
    vec3(.014)*shine+sqrt(max(diffuseColor.rgb,vec3(0.)))*.093*shimmer);
}
#endif
outgoingLight+=lustre*(.35+.65*facing);
`;

const textile = `
float knot=0.5+0.5*cos(vMapUv.x*1648.)*cos(vMapUv.y*1789.);
float resolved=1.-smoothstep(.002,.004,length(fwidth(vMapUv)));
diffuseColor.rgb*=1.+.031*resolved*(knot-.5);
normal=normalize(normal-vec3(slope,0.)*.24*facing);
roughnessFactor=clamp(roughnessFactor+.085*resolved*(knot-.5),.74,.97);
`;
const contact = `
vec3 shadowAxis=vWorldSite-chin;
float under=smoothstep(-.023,.021,-shadowAxis.y);
vec3 fade=shadowAxis*vec3(11.,8.,8.);
float occlusion=under*exp(-dot(fade,fade));
outgoingLight*=1.-.43*occlusion;
float fuzz=pow(1.-facing,3.)*.125;
outgoingLight+=fuzz*sqrt(max(diffuseColor.rgb,vec3(0.)));
`;

export function portraitMaterial(
  original: MeshBasicMaterial,
  chin: Vector3,
  masks: boolean,
) {
  const eye = original.name === "Iris",
    skin = original.name === "Complexion";
  const hair = original.name === "Hair" || original.name === "VioletLocks";
  const cloth = original.name === "Knit";
  const mapped = (eye || skin) && masks;
  const material = new MeshStandardMaterial({
    name: original.name,
    map: original.map,
    color: original.color,
    vertexColors: original.vertexColors,
    roughness: eye ? 0.31 : hair ? 0.69 : cloth ? 0.91 : 0.67,
    metalness: 0,
    side: DoubleSide,
    alphaTest: original.alphaTest,
    alphaToCoverage: original.alphaTest > 0,
  });
  if (material.map) material.map.anisotropy = 4;
  if (skin || eye) material.color.multiplyScalar(eye ? 0.91 : 0.86);
  if (!(mapped || cloth || hair)) return material;
  const lut = skin ? profile() : undefined;
  if (lut) material.addEventListener("dispose", () => lut.dispose());
  material.customProgramCacheKey = () => "studio-" + original.name + "-1";
  material.onBeforeCompile = (shader) => {
    if (lut) shader.uniforms.tissueLight = { value: lut };
    if (cloth) shader.uniforms.chin = { value: chin };
    const vary = mapped
      ? "varying vec4 vTissue;"
      : cloth
        ? "varying vec3 vWorldSite;"
        : "";
    shader.vertexShader =
      vary +
      (mapped ? "attribute vec4 _surface;" : "") +
      "\n" +
      shader.vertexShader.replace(
        "#include <project_vertex>",
        `#include <project_vertex>
      ${mapped ? "vTissue=_surface;" : cloth ? "vWorldSite=(modelMatrix*vec4(transformed,1.)).xyz;" : ""}`,
      );
    shader.fragmentShader =
      vary +
      (cloth ? "uniform vec3 chin;" : "") +
      "\n" +
      shader.fragmentShader
        .replace(
          "#include <lights_physical_pars_fragment>",
          `#include <lights_physical_pars_fragment>
        ${skin ? dermis : ""}`,
        )
        .replace(
          "#include <normal_fragment_maps>",
          `#include <normal_fragment_maps>
        ${detail}
        ${skin ? skinSurface : eye ? irisSurface : cloth ? textile : ""}`,
        )
        .replace(
          "#include <opaque_fragment>",
          `
        ${skin ? lashLine : eye ? reflections : hair ? fibres : cloth ? contact : ""}
        #include <opaque_fragment>`,
        );
  };
  return material;
}
