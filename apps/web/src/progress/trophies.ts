import { type PracticeProgress, practicePoints } from "@deliberate/shared";

export function trophies(progress: PracticeProgress) {
  const { total, responses, exercises } = progress;
  return [
    { id: "key", count: Math.min(1, practicePoints(progress)), target: 1 },
    { id: "chair", count: responses, target: 1 },
    { id: "listening", count: total.listen ?? 0, target: 3 },
    { id: "dialogue", count: total.rewrite ?? 0, target: 1 },
    { id: "book", count: (total.save ?? 0) + (total.queue ?? 0), target: 3 },
    {
      id: "compass",
      count: [total.today, total.path, total.exercise].filter(Boolean).length,
      target: 3,
    },
    {
      id: "stage",
      count: (total.followUp ?? 0) + (total.round ?? 0),
      target: 3,
    },
    { id: "time", count: total.today ?? 0, target: 3 },
    { id: "summit", count: exercises, target: 5 },
    {
      id: "lantern",
      count: (total.compare ?? 0) + (total.feedback ?? 0),
      target: 5,
    },
    { id: "tree", count: responses, target: 25 },
    { id: "cup", count: responses, target: 100 },
  ].map((item) => ({ ...item, unlocked: item.count >= item.target }));
}

export const pinAsset = (name: string) => "/quoti/progress/" + name + ".webp";
export const companionAsset = (stage: number) => pinAsset("mica-" + stage);
