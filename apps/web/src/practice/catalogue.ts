import type { Task } from "@deliberate/shared";

export const catalogueQuery = {
  published: 1 as const,
  sort: "newest",
  tags: [] as string[],
  allPages: true,
};
export const pathNames = ["alliance", "systemic", "schema", "act"] as const;
export type PathName = (typeof pathNames)[number];

const paths = {
  alliance: {
    image: "dialogue",
    match: /common factors|facteurs communs/i,
    sequence: [
      /alliance.framing|cadrage/i,
      /goal.task/i,
      /feedback/i,
      /process.inquiry|processus/i,
      /loop.mapping|boucle/i,
      /escalation|escalade/i,
    ],
  },
  systemic: {
    image: "birds",
    match: /systemic|syst[eé]mique/i,
    sequence: [
      /containment|contenir/i,
      /alliance/i,
      /de.triangulation/i,
      /engagement/i,
      /common.cause/i,
      /negotiation/i,
      /unbalancing/i,
    ],
  },
  schema: {
    image: "tree",
    match: /sch[eé]ma/i,
    sequence: [/critic|critique/i, /reparent/i, /confrontation/i],
  },
  act: {
    image: "anchor",
    match: /\bact\b|acceptance and commitment|acceptation et.*engagement/i,
    sequence: [/anchor/i],
  },
} as const;
export type PracticePath = { key: PathName; image: string; tasks: Task[] };

export function pathFor(domain: string) {
  return pathNames.find((name) => paths[name].match.test(domain));
}

export function artFor(task: Task) {
  const domain = pathFor(task.skill_domain);
  if (/repair|réparation|rupture|escalation|escalade/i.test(task.title))
    return "repair";
  if (/linking|alliance.framing|cadrage|reparent/i.test(task.title))
    return "bridge";
  if (/voice|feedback|critique|critic/i.test(task.title)) return "voice";
  if (/inquiry|enquête|introspection/i.test(task.title)) return "shell";
  return domain ? paths[domain].image : "compass";
}

export function inLanguage(tasks: Task[], locale: string) {
  const language = locale.toLowerCase().split(/[-_]/)[0];
  return tasks.filter(
    (task) =>
      task.is_published &&
      task.language?.toLowerCase().split(/[-_]/)[0] === language,
  );
}

export function practicePaths(tasks: Task[], locale: string): PracticePath[] {
  const eligible = inLanguage(tasks, locale);
  return pathNames.flatMap((key) => {
    const { image, sequence } = paths[key];
    const step = (task: Task) => {
      const match = sequence.findIndex((pattern) =>
        pattern.test(task.slug + " " + task.title),
      );
      return match === -1 ? sequence.length : match;
    };
    const selected = eligible
      .filter((task) => pathFor(task.skill_domain) === key)
      .sort(
        (a, b) =>
          step(a) - step(b) ||
          a.base_difficulty - b.base_difficulty ||
          a.id.localeCompare(b.id),
      );
    return selected.length ? [{ key, image, tasks: selected }] : [];
  });
}
