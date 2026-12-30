import type { Articulation } from "./articulation";
import type { Character } from "./cast";

// The head turns toward the other chair. A smaller movement of both
// eyes completes the eyeline. Blender exports these same two values.
export const listenerTurn = { yaw: -0.076, gaze: 0.12 } as const;

// A short performance is deterministic across play, seek and export. Only
// the non-verbal gestures vary. Consonant closures always use the media clock.
const cadence = {
  violet: { look: 1, breathing: 1, nod: 1, sway: 1, reflect: false },
  malik: { look: 0.89, breathing: 0.95, nod: 0.82, sway: 0.74, reflect: true },
  elise: { look: 1.06, breathing: 0.86, nod: 0.73, sway: 0.83, reflect: false },
  kenji: { look: 1.12, breathing: 1.07, nod: 1.08, sway: 0.95, reflect: true },
  nadia: { look: 0.96, breathing: 1.12, nod: 1.12, sway: 1.09, reflect: false },
  rafael: { look: 0.92, breathing: 1.03, nod: 0.94, sway: 0.9, reflect: true },
} satisfies Record<
  Character,
  {
    look: number;
    breathing: number;
    nod: number;
    sway: number;
    reflect: boolean;
  }
>;

export const gazeTime = (seconds: number, person: Character) =>
  seconds / cadence[person].look;

function smooth(t: number) {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

// Deterministic fixations, a quick lid sweep and a slower release. The
// head follows a saccade, then settles after eye contact is re-established.
function gaze(time: number, person: Character, rests?: readonly number[]) {
  const { look: rate, reflect } = cadence[person];
  const t = (time * rate) % 23.6;
  let blink = 0;
  for (const peak of [1.87, 5.16, 9.84, 12.6, 12.98, 16.52, 21.05]) {
    // Move a nearby single blink into a real speech pause. Keep paired
    // blinks together and leave the eye movement itself on its own clock.
    const when = time * rate - t + peak;
    const rest =
      peak === 12.6 || peak === 12.98
        ? undefined
        : rests?.find((at) => Math.abs(at * rate - when) < 0.39);
    const offset = rest === undefined ? t - peak : (time - rest) * rate;
    blink = Math.max(
      blink,
      smooth(
        1 -
          Math.max(0, Math.abs(offset) - 0.017) / (offset < 0 ? 0.075 : 0.145),
      ),
    );
  }
  const look = (start: number, end: number) =>
    smooth((t - start) / 0.084) - smooth((t - end) / 0.14);
  const left =
    look(1.83, 2.57) +
    look(8.34, 9.79) +
    look(14.76, 15.4) +
    look(20.98, 21.45);
  const right = look(4.32, 5.12) + look(12.58, 13.54) + look(17.46, 18.2);
  return reflect ? { blink, left: right, right: left } : { blink, left, right };
}

export function expression(
  time: number,
  motion?: Articulation,
  portrait = false,
  person: Character = "violet",
) {
  const { lips, gesture, phrase = 0 } = motion ?? {};
  // Restore eye contact a beat before the head follows. The torso relaxes
  // more slowly. Never fade a final phoneme to finish a body movement.
  const remaining = gesture?.remaining ?? Infinity;
  const body = smooth((remaining - 0.04) / 0.72);
  const head = smooth((remaining - 0.05) / 0.48);
  const eyes = smooth((remaining - 0.36) / 0.19);
  const emphasis = (motion?.emphasis ?? 0) * head;
  const lift = (motion?.lift ?? 0) * head;
  const style = cadence[person];
  const cycle = time * style.breathing;
  const look = gaze(time, person, gesture?.rests);
  const left = look.left * eyes,
    right = look.right * eyes;
  const blink = look.blink * smooth((remaining - 0.05) / 0.22);
  const follow = gaze(Math.max(0, time - 0.165), person);
  const ease = smooth(time / 0.35) * body;
  const sway = Math.sin(cycle * 1.13) * ease * style.sway;
  // Sway can exceed 1 on more animated heads. Brow shape keys are
  // one-sided in the editable rig, including during silent holds.
  const browBias = Math.max(-1, Math.min(1, sway));
  const breath = Math.sin(cycle * 1.52) * ease;
  // A breath takes several seconds. Hand pressure and the lean relax
  // between phrases independently of the mouth and the blink cycle.
  const base =
    0.5 - 0.5 * Math.cos(cycle * 1.45 + 0.5 * Math.sin(cycle * 0.65));
  const inhale = (base + (1 - base) * (gesture?.breath ?? 0)) * ease;
  const posture: Record<string, number> = {
    breathIn: inhale * (1 - 0.36 * phrase),
    leanForward:
      smooth(time / 0.88) *
      body *
      (0.62 * phrase +
        0.17 * (1 - Math.cos(1.13 * cycle + 0.73 * Math.sin(cycle * 0.47)))),
    handPress: ease * (0.65 * phrase + 0.28 * lift + 0.07 * inhale),
  };
  const nod = (0.035 * emphasis - 0.066 * lift) * style.nod;
  const down = left * 0.085 + right * 0.057;
  const up = 0.018 * ease * (1 - left - right);
  const lid = portrait ? blink : 0.134 + 0.865 * blink;
  const tension = Math.max(0, emphasis - lift) * 0.28;
  const jaw = lips
    ? 0.105 * lips.aa +
      0.082 * lips.O +
      0.055 * lips.E +
      0.042 * lips.I +
      0.024 * lips.U +
      0.04 * lips.kk
    : 0;
  const weights: Record<string, number> = {
    jawOpen: jaw,
    viseme_PP: 0.84 * (lips?.PP ?? 0),
    viseme_O: 0.88 * (lips?.O ?? 0),
    viseme_U: 0.86 * (lips?.U ?? 0),
    viseme_aa: 0.65 * (lips?.aa ?? 0),
    viseme_E: 0.84 * (lips?.E ?? 0),
    viseme_I: 0.81 * (lips?.I ?? 0),
    viseme_FF: 0.91 * (lips?.FF ?? 0),
    viseme_SS: 0.75 * (lips?.SS ?? 0),
    viseme_CH: 0.77 * (lips?.CH ?? 0),
    viseme_DD: 0.66 * (lips?.DD ?? 0),
    viseme_RR: 0.77 * (lips?.RR ?? 0),
    viseme_TH: 0.87 * (lips?.TH ?? 0),
    viseme_L: 0.85 * (lips?.L ?? 0),
    viseme_kk: 0.71 * (lips?.kk ?? 0),
    eyeBlinkLeft: lid,
    eyeBlinkRight: lid,
    eyeLookInLeft: 0.15 * left,
    eyeLookOutRight: 0.15 * left,
    eyeLookInRight: 0.14 * right,
    eyeLookOutLeft: 0.14 * right,
    eyeLookDownLeft: down,
    eyeLookDownRight: down,
    eyeLookUpLeft: up,
    eyeLookUpRight: up,
    browInnerUp: (portrait ? 0 : 0.05) + 0.47 * lift + 0.14 * emphasis,
    browOuterUpLeft: 0.35 * lift + 0.036 * ease * (1 + browBias),
    browOuterUpRight: 0.24 * lift + 0.032 * ease * (1 - browBias),
    browDownLeft: tension * 0.83,
    browDownRight: tension,
    cheekSquintLeft: 0.11 * emphasis + 0.055 * blink,
    cheekSquintRight: 0.135 * emphasis + 0.055 * blink,
    mouthFrownLeft: 0.045 * emphasis,
    mouthFrownRight: 0.032 * emphasis,
  };
  return {
    weights,
    lowerJaw: lips
      ? 0.1 * lips.O +
        0.08 * lips.aa +
        0.055 * lips.E +
        0.05 * lips.I +
        0.083 * lips.U
      : 0,
    pitch: 0.009 * breath + 0.025 * follow.left * head + nod,
    yaw:
      (portrait ? 0 : 0.018) +
      0.022 * sway +
      0.058 * (follow.right - follow.left) * head,
    roll:
      0.013 * Math.sin(cycle * 0.89) * ease * style.sway +
      0.028 * lift -
      0.021 * follow.right * head,
    posture,
  };
}
