import { buildTrack, measureFrames } from "./articulation";
import type { Cue } from "./speechHints";

export type Work = { channels: Float32Array<ArrayBuffer>[]; cue?: Cue };

// One short-lived worker per prompt. Never send samples outside this origin.
// Only energy and the mouth weights come back to the renderer.
self.onmessage = async ({ data: { channels, cue } }: MessageEvent<Work>) => {
  const samples = {
    numberOfChannels: channels.length,
    length: channels[0].length,
    getChannelData: (index: number) => channels[index],
  };
  const track = await buildTrack(
    samples,
    measureFrames(samples),
    () => true,
    cue,
  );
  if (track)
    self.postMessage(track, {
      transfer: [track.levels.buffer, track.poses.buffer],
    });
};
