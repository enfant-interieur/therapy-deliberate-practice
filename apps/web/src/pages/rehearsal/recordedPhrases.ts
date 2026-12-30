import type { Character } from "../../components/patient-avatar/cast";

// Seconds from the start of the local MP3s. Interior marks are the
// midpoints of the quiet intervals between sentences. The final mark is
// the measured duration, also checked against the native player. These
// cues work with still scenes and without an audio decoder or WebGL.
export const recordedPhrases: Record<
  Character,
  Record<"en" | "fr", readonly number[]>
> = {
  violet: { en: [2.21, 5.33, 7.29, 10.82], fr: [2.1, 6.08, 7.49, 10.2] },
  malik: { en: [3.04, 4.76, 10.35], fr: [3.58, 5.38, 9.65] },
  elise: { en: [2.92, 5.06, 8.7], fr: [3.21, 5.16, 8.4] },
  kenji: { en: [1.49, 2.81, 6.36, 8.67], fr: [1.99, 3.78, 7.48, 9.15] },
  nadia: { en: [3.68, 5.42, 9.62], fr: [4.4, 6.08, 9.37] },
  rafael: { en: [3.0, 4.71, 10.95], fr: [2.87, 5.88, 8.11, 11.6] },
};

export const followUpPhrases: typeof recordedPhrases = {
  violet: {
    en: [2.62, 5.29, 9.3],
    fr: [2.88, 4.72, 8.52],
  },
  malik: {
    en: [3.46, 6.41, 9.1],
    fr: [3.58, 6.19, 8.97],
  },
  elise: {
    en: [2.52, 5.74, 8.62],
    fr: [2.26, 5.49, 7.37],
  },
  kenji: {
    en: [3.25, 4.21, 5.75, 8.22],
    fr: [3.88, 4.77, 6.05, 8.17],
  },
  nadia: {
    en: [2.98, 5.3, 8.32],
    fr: [2.7, 4.61, 7.76],
  },
  rafael: {
    en: [2.86, 5.44, 10.05],
    fr: [2.94, 5.7, 9.47],
  },
};
