import type { Character } from "../../components/patient-avatar/cast";

// Seconds from the start of the local MP3s. Interior marks are the
// midpoints of the quiet intervals between sentences. The final mark is
// the measured duration, also checked against the native player. These
// cues work with still scenes and without an audio decoder or WebGL.
export const recordedPhrases: Record<
  Character,
  Record<"en" | "fr", readonly number[]>
> = {
  violet: {
    en: [1.545, 5.435, 7.785, 10.643],
    fr: [2.65, 7.78, 10.235, 13.55],
  },
  malik: { en: [2.87, 4.325, 8.999], fr: [4.185, 6.58, 11.77] },
  elise: { en: [3.55, 6.365, 11.488], fr: [3.14, 5.26, 9.51] },
  kenji: { en: [1.635, 3.705, 7.23, 8.953], fr: [2.235, 4.405, 9.84, 11.84] },
  nadia: { en: [4.52, 6.605, 11.95], fr: [3.56, 5.35, 8.582] },
  rafael: { en: [2.91, 4.925, 9.759], fr: [1.96, 4.455, 6.705, 9.967] },
};

export const followUpPhrases: typeof recordedPhrases = {
  violet: { en: [3.04, 5.58, 9.518], fr: [2.995, 5.07, 8.724] },
  malik: { en: [3.53, 7.47, 9.393], fr: [3.015, 6.485, 9.262] },
  elise: { en: [2.78, 6.74, 8.871], fr: [2.71, 6.445, 8.252] },
  kenji: { en: [4.2, 5.55, 7.53, 10.344], fr: [3.7, 5.145, 6.825, 8.701] },
  nadia: { en: [2.245, 4.83, 7.031], fr: [2.11, 4.165, 7.5] },
  rafael: { en: [2.23, 4.835, 8.074], fr: [2.82, 5.92, 10.26] },
};
