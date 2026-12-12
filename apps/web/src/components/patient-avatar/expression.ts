import type { Articulation } from "./articulation";

function smooth(t: number) {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

// Brief lid closures with a slower release. The gaze moves first, the head
// follows. Hold each fixation, avoiding a constant wander across the screen.
function gazeAt(time: number) {
  const t = time % 17.1;
  let blink = 0;
  for (const peak of [1.87, 5.16, 9.84, 12.6, 12.98, 16.52]) {
    const delta = t - peak;
    blink = Math.max(
      blink,
      smooth(1 - Math.abs(delta) / (delta < 0 ? 0.098 : 0.165)),
    );
  }
  const glance = (start: number, end: number) =>
    smooth((t - start) / 0.115) - smooth((t - end) / 0.16);
  const left = glance(1.83, 2.57) + glance(8.34, 9.79) + glance(14.76, 15.4);
  const right = glance(4.32, 5.12) + glance(12.58, 13.54);
  return { blink, left, right };
}

export function expression(
  time: number,
  motion?: Articulation,
  portrait = false,
) {
  const { lips, emphasis = 0, lift = 0 } = motion ?? {};
  const { blink, left, right } = gazeAt(time);
  const follow = gazeAt(Math.max(0, time - 0.17));
  const ease = smooth(time / 0.48);
  const tilt = Math.sin(time * 1.47) * ease;
  const down = 0.12 * left + 0.056 * right;
  const up = 0.035 * ease * (1 - left - right);
  const lid = portrait ? blink : 0.134 + 0.865 * blink;
  const brow = (portrait ? 0 : 0.05) + lift * 0.58 + emphasis * 0.18;
  const tension = Math.max(0, emphasis - lift) * 0.32;
  // These sculpted shapes already move the teeth, tongue and chin. Add
  // only a little extra jaw rotation, and none during a lip closure.
  const weights: Record<string, number> = {
    jawOpen: lips
      ? 0.076 * lips.aa +
        0.082 * lips.O +
        0.068 * lips.E +
        0.045 * lips.I +
        0.03 * lips.U
      : 0,
    viseme_PP: 0.62 * (lips?.PP ?? 0),
    viseme_O: 0.76 * (lips?.O ?? 0),
    viseme_U: 0.68 * (lips?.U ?? 0),
    viseme_aa: 0.48 * (lips?.aa ?? 0),
    viseme_E: 0.72 * (lips?.E ?? 0),
    viseme_I: 0.67 * (lips?.I ?? 0),
    viseme_FF: 0.55 * (lips?.FF ?? 0),
    viseme_SS: 0.55 * (lips?.SS ?? 0),
    viseme_CH: 0.61 * (lips?.CH ?? 0),
    viseme_DD: 0.58 * (lips?.DD ?? 0),
    viseme_RR: 0.65 * (lips?.RR ?? 0),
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
    browInnerUp: brow,
    browOuterUpLeft: lift * 0.31 + 0.04 * ease * (1 + tilt),
    browOuterUpRight: lift * 0.23 + 0.035 * ease * (1 - tilt),
    browDownLeft: tension * 0.84,
    browDownRight: tension,
    cheekSquintLeft: 0.11 * emphasis + 0.08 * blink,
    cheekSquintRight: 0.135 * emphasis + 0.08 * blink,
    mouthFrownLeft: 0.068 * emphasis,
    mouthFrownRight: 0.045 * emphasis,
  };
  return {
    weights,
    // This portrait fit leaves the lower incisors high in rounded vowels.
    // Articulate the inner jaw separately without stretching the lip opening.
    lowerJaw: lips
      ? 0.17 * lips.O +
        0.13 * lips.aa +
        0.085 * lips.E +
        0.09 * lips.I +
        0.12 * lips.U
      : 0,
    pitch: 0.011 * tilt + 0.027 * follow.left - 0.045 * lift + 0.025 * emphasis,
    yaw:
      (portrait ? 0 : 0.018) +
      0.017 * Math.sin(time * 1.13) * ease +
      0.05 * (follow.right - follow.left),
    roll:
      0.016 * Math.sin(time * 0.89) * ease + 0.026 * lift - 0.02 * follow.right,
  };
}
