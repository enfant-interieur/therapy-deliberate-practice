import {
  DataTexture,
  DoubleSide,
  LinearFilter,
  MeshStandardMaterial,
  type MeshBasicMaterial,
  type Vector3,
  type Texture,
} from "three";
import type { Sunlight } from "./sunlight";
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
float groove=clamp(.26*length(slope),0.,.11);
roughnessFactor=clamp(.652-.16*oil-.219*lip+groove,.35,.73);
normal=normalize(normal-vec3(slope,0.)*facing*(.22+.10*lip));
diffuseColor.rgb*=1.-min(.52,vTissue.a)*.24;
`;

// The highlight on the cornea stays in view space as the underlying iris
// rotates. Include a narrow reflected strip of sky and lid occlusion.
const irisSurface = `
vec2 xy=vTissue.rg*2.-1.;
float radial=length(xy);
float iris=1.-smoothstep(.326,.395,radial);
float pupil=1.-smoothstep(.122,.176,radial);
float limbus=exp(-pow(abs(radial-.34)*26.,2.));
float lid=smoothstep(.12,.42,-xy.y);
roughnessFactor=.358-.096*iris;
diffuseColor.rgb*=(1.+.215*iris-.236*limbus-.37*pupil)*(1.-.21*lid);
`;

const lashLine = `
outgoingLight*=1.-.58*smoothstep(.56,.95,vTissue.a);
`;
const reflections = `
float cornea=1.-smoothstep(.32,.51,radial);
vec3 globe=normalize(vec3(xy.x,-xy.y,.71));
vec3 wetNormal=normalize(mix(normal,globe,.27*cornea));
vec3 r=reflect(-geometryViewDir,wetNormal);
float glint=0.;
vec3 source=vec3(1.);
#if NUM_DIR_LIGHTS > 0
  vec3 lightDirection=directionalLights[0].direction;
  source=directionalLights[0].color;
  source/=max(.001,max(source.r,max(source.g,source.b)));
  vec3 d=r-normalize(mix(vec3(0.,0.,1.),lightDirection,.55));
  // Integrate the soft borders of the key across tiny corneas. The
  // catchlight must stay coherent as the iris moves under the upper lid.
  vec2 extent=vec2(.083,.115);
  vec2 footprint=min(fwidth(r.xy)*.46,vec2(.3));
  vec2 span=sqrt(extent*extent+footprint*footprint);
  vec2 q=d.xy/span;
  glint=exp(-dot(q,q))*(extent.x*extent.y)/(span.x*span.y);
  glint+=.26*exp(-dot(q*.54,q*.54))*smoothstep(.02,.058,abs(d.x+.018));
#endif
float skyReflection=exp(-pow(abs(r.y-.37)*7.,2.))*(.1+.9*smoothstep(-.62,-.1,r.x));
outgoingLight+=cornea*(1.-lid)*(.52*glint*source+vec3(.023,.029,.042)*skyReflection);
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

// A second registration uses the full-resolution portrait under the jaw
// while preserving the exact collar line from the wardrobe texture.
const throat = `
float skinMix=smoothstep(.02,.98,vNeck.z);
vec3 throat=texture2D(complexion,vNeck.xy).rgb;
diffuseColor.rgb=mix(diffuseColor.rgb,throat*.89,skinMix);
`;
const textile = `
vec2 atlas=vMapUv*vec2(684.,796.);
float pixelSize=max(length(dFdx(atlas)),length(dFdy(atlas)));
float weave=1.-smoothstep(.23,.56,pixelSize);
// The hands, neck and cloth share a wardrobe atlas. Keep thread glints
// off the exposed portion of the wrists and collar.
vec2 neckSite=abs(atlas-vec2(460.,49.))/vec2(68.,89.);
vec2 handSite=abs(atlas-vec2(430.,372.))/vec2(119.,74.);
weave*=smoothstep(.82,1.06,max(neckSite.x,neckSite.y))*smoothstep(.86,1.08,max(handSite.x,handSite.y));
if(weave>0.){
// Fade the thread relief before it can shimmer. Both yarns are fixed in
// garment space. The coarser atlas supplies the folds and the ribbing.
vec2 p=atlas*vec2(5.5,4.8);
p.y+=.83*sin(p.x*.21);
float knot=cos(p.x)*sin(p.y);
vec3 local=sampledDiffuseColor.rgb;
vec3 base=textureLod(map,vMapUv,1.48).rgb;
float gain=clamp(dot((local-base)/(.084+base),vec3(.27,.61,.12)),-.28,.28);
float fabric=weave*facing;
diffuseColor.rgb*=1.+fabric*(.063*knot+.39*gain);
roughnessFactor=clamp(roughnessFactor+.056*fabric*knot,.74,.97);
}
normal=normalize(normal-vec3(slope,0.)*.265*facing);
`;
const contact = `
vec3 shadowAxis=vWorldSite-chin;
// The diffuse shadow spreads back onto the sternomastoid as the
// jaw protrudes. Keep a warmer, tighter contact below the mandible.
vec3 fade=(shadowAxis-vec3(.024,.006,-.052))*vec3(11.5,9.2,9.);
float occlusion=exp(-dot(fade,fade));
vec3 core=(shadowAxis-vec3(.022,.009,-.047))*vec3(15.,26.,13.);
float contactShadow=exp(-dot(core,core));
// Approximate the lower edge of the jaw above the neck. The shadow
// broadens behind the hinge and recedes as the chin lifts.
float lateral=clamp((shadowAxis.x-.009)*13.,-1.,1.);
float distanceUnder=.039*lateral*lateral-shadowAxis.y;
float shade=(1.-smoothstep(.0,.072,distanceUnder))*
  (1.-smoothstep(.052,.116,abs(shadowAxis.x-.016)))*
  smoothstep(.003,.038,-shadowAxis.z)*(1.-smoothstep(.085,.155,-shadowAxis.z));
outgoingLight*=(1.-vec3(.43,.48,.51)*occlusion-.28*contactShadow)*
  (1.-vec3(.55,.61,.62)*shade);
float fuzz=pow(1.-facing,3.)*.125;
outgoingLight+=fuzz*sqrt(max(diffuseColor.rgb,vec3(0.)));
`;

export function portraitMaterial(
  original: MeshBasicMaterial,
  sun: Sunlight,
  chin: Vector3,
  masks: boolean,
  complexion?: Texture | null,
) {
  const eye = original.name === "Iris",
    skin = original.name === "Complexion";
  const hair = original.name === "Hair" || original.name === "VioletLocks";
  const cloth = original.name === "Knit" || original.name === "KnitCollar";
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
  material.customProgramCacheKey = () =>
    "studio-" + original.name + (complexion ? "-neck" : "-1");
  material.onBeforeCompile = (shader) => {
    if (lut) shader.uniforms.tissueLight = { value: lut };
    if (cloth) shader.uniforms.chin = { value: chin };
    if (complexion) shader.uniforms.complexion = { value: complexion };
    const vary =
      (mapped ? "varying vec4 vTissue;" : "") +
      (complexion ? "varying vec3 vNeck;" : "");
    shader.vertexShader =
      vary +
      (mapped
        ? "attribute vec4 _surface;"
        : complexion
          ? "attribute vec3 _neck;"
          : "") +
      "\n" +
      shader.vertexShader.replace(
        "#include <project_vertex>",
        `#include <project_vertex>
      ${complexion ? "vNeck=_neck;" : ""}
      ${mapped ? "vTissue=_surface;" : ""}`,
      );
    shader.fragmentShader =
      vary +
      (cloth ? "uniform vec3 chin;" : "") +
      (complexion ? "uniform sampler2D complexion;" : "") +
      "\n" +
      shader.fragmentShader
        .replace(
          "#include <map_fragment>",
          `#include <map_fragment>
        ${complexion ? throat : ""}`,
        )
        .replace(
          "#include <lights_physical_pars_fragment>",
          `#include <lights_physical_pars_fragment>
        ${skin ? dermis : ""}`,
        )
        .replace(
          "#include <normal_fragment_maps>",
          `#include <normal_fragment_maps>
        ${detail}
        ${skin ? skinSurface : eye ? irisSurface : cloth ? textile : ""}
        ${complexion ? "roughnessFactor=mix(roughnessFactor,.67,skinMix);" : ""}`,
        )
        .replace(
          "#include <opaque_fragment>",
          `
        ${skin ? lashLine : eye ? reflections : hair ? fibres : cloth ? contact : ""}
        #include <opaque_fragment>`,
        );
    sun.attach(shader);
  };
  return material;
}
