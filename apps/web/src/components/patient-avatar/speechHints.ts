import type { Shape } from "./articulation";

export type Cue = { text: string; language: string };
export type Hint = Shape | "pause";

// These are visual cues, not a phonetic transcript. Use language-specific
// clusters and common exceptions only where they change the visible mouth.
const english: Record<string, Shape[]> = {
  i: ["aa", "I"],
  "i'm": ["aa", "I", "PP"],
  my: ["PP", "aa", "I"],
  the: ["TH", "E"],
  this: ["TH", "I", "SS"],
  you: ["I", "U"],
  to: ["DD", "U"],
  two: ["DD", "U"],
  too: ["DD", "U"],
  of: ["aa", "FF"],
  one: ["U", "aa", "DD"],
  what: ["U", "aa", "DD"],
  me: ["PP", "I"],
  feel: ["FF", "I", "L"],
  have: ["E", "FF"],
  love: ["L", "aa", "FF"],
  know: ["DD", "O"],
  no: ["DD", "O"],
  are: ["aa", "RR"],
  for: ["FF", "O", "RR"],
  they: ["TH", "E"],
  it: ["I", "DD"],
  is: ["I", "SS"],
  be: ["PP", "I"],
  with: ["U", "I", "TH"],
  like: ["L", "aa", "I", "kk"],
  but: ["PP", "aa", "DD"],
};
const french: Record<string, Shape[]> = {
  je: ["CH", "E"],
  suis: ["SS", "U", "I"],
  tu: ["DD", "U"],
  plus: ["PP", "L", "U"],
  ai: ["E"],
  vous: ["FF", "U"],
  nous: ["DD", "U"],
  oui: ["U", "I"],
  moi: ["PP", "U", "aa"],
  est: ["E"],
  et: ["E"],
  que: ["kk", "E"],
  des: ["DD", "E"],
  pas: ["PP", "aa"],
  veux: ["FF", "U"],
  faire: ["FF", "E", "RR"],
};

function visualWord(word: string, fr: boolean): Shape[] {
  const words = fr ? french : english;
  if (Object.hasOwn(words, word)) return words[word];
  const letters = fr
    ? word.replace(/(?:ent|[esxtd])$/, (end) => (word.length > 3 ? "" : end))
    : word.replace(/e$/, word.length > 3 ? "" : "e");
  const groups = letters.match(
    fr
      ? /eau|e[ui]|au|ou|oi|ai|an|on|in|ph|ch|gn|qu|[a-zéèêàâîôûçùëï]/g
      : /igh|tch|tion|th|sh|ch|ph|oo|ee|ea|ai|ay|ow|ou|oa|qu|ck|ng|[a-z]/g,
  );
  const result: Shape[] = [];
  const add = (shape: Shape) => {
    if (shape !== result.at(-1)) result.push(shape);
  };
  for (const cluster of groups ?? []) {
    switch (cluster) {
      case "m":
      case "p":
      case "b":
        add("PP");
        break;
      case "f":
      case "v":
      case "ph":
        add("FF");
        break;
      case "th":
        add("TH");
        break;
      case "l":
        add("L");
        break;
      case "s":
      case "z":
      case "ç":
      case "x":
        add("SS");
        break;
      case "ch":
      case "sh":
      case "tch":
      case "j":
      case "tion":
        add("CH");
        break;
      case "r":
        add("RR");
        break;
      case "k":
      case "g":
      case "q":
      case "c":
      case "ck":
      case "ng":
        add("kk");
        break;
      case "qu":
        add("kk");
        if (!fr) add("U");
        break;
      case "n":
      case "d":
      case "t":
      case "gn":
        add("DD");
        break;
      case "oi":
        add("U");
        add("aa");
        break;
      case "ow":
        add("O");
        add("U");
        break;
      case "igh":
        add("aa");
        add("I");
        break;
      case "ou":
        if (!fr) add("aa");
        add("U");
        break;
      case "u":
        add(fr ? "U" : "aa");
        break;
      case "w":
      case "oo":
      case "eu":
      case "û":
      case "ù":
        add("U");
        break;
      case "oa":
      case "o":
      case "ô":
      case "on":
      case "au":
      case "eau":
        add("O");
        break;
      case "i":
      case "y":
      case "ee":
      case "ea":
      case "î":
      case "ï":
        add("I");
        break;
      case "a":
      case "à":
      case "â":
      case "an":
        add("aa");
        break;
      case "h":
        break;
      default:
        add("E");
    }
  }
  return result;
}

export function speechHints(cue?: Cue): Hint[] {
  if (!cue || cue.text.length > 3600 || !/^(en|fr)(-|$)/i.test(cue.language))
    return [];
  const fr = /^fr/i.test(cue.language);
  const tokens = cue.text
    .toLowerCase()
    .replaceAll("’", "'")
    .match(/[a-zà-ÿ']+|[.,!?…:;]+/g);
  const hints: Hint[] = [];
  for (const token of tokens ?? []) {
    if (/^[.,!?…:;]/.test(token)) {
      if (hints.length && hints.at(-1) !== "pause") hints.push("pause");
    } else {
      hints.push(...visualWord(token, fr));
    }
    if (hints.length > 1400) return [];
  }
  if (hints.at(-1) === "pause") hints.pop();
  return hints;
}
