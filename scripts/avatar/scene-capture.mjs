// Compile the public renderer entry points together for deterministic captures.
// These exports live only in the local renderer, never in the website.
export { mountPatientScene } from "../../apps/web/src/components/patient-avatar/patientScene.ts";
export {
  environments,
  asSceneUrl,
} from "../../apps/web/src/components/patient-avatar/environments.ts";
export {
  rate,
  shapes,
  articulation,
  measureFrames,
} from "../../apps/web/src/components/patient-avatar/articulation.ts";
export { characters } from "../../apps/web/src/components/patient-avatar/cast.ts";
export { gazeTime } from "../../apps/web/src/components/patient-avatar/expression.ts";
