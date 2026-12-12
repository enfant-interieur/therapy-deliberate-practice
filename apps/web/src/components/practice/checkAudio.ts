export type CheckResult =
  "heard" | "quiet" | "denied" | "unavailable" | "timeout" | "played";
export type CheckState =
  CheckResult | "idle" | "asking" | "listening" | "playing";

function stopTracks(stream?: MediaStream) {
  stream?.getTracks().forEach((track) => track.stop());
}

// A short, explicit device check. Only the tone connects to the speakers.
// The microphone feeds an analyser, never a recorder or network transport.
export function checkAudio(
  device: "speaker" | "microphone",
  signal: AbortSignal,
  report: (state: CheckState) => void,
  meter: (percent: number) => void,
) {
  if (signal.aborted) return;
  let context: AudioContext | undefined;
  let input: MediaStream | undefined;
  let timer: number | undefined;
  let interval: number | undefined;
  let disposed = false;

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    signal.removeEventListener("abort", dispose);
    window.clearTimeout(timer);
    window.clearInterval(interval);
    stopTracks(input);
    if (context && context.state !== "closed")
      void context.close().catch(() => {});
  };
  const finish = (result: CheckResult) => {
    if (disposed) return;
    dispose();
    meter(0);
    report(result);
  };
  signal.addEventListener("abort", dispose, { once: true });
  const start = async () => {
    timer = window.setTimeout(() => finish("timeout"), 15000);
    context = new AudioContext();
    if (device === "speaker") {
      report("playing");
      await context.resume();
      if (disposed) return;
      const oscillator = context.createOscillator();
      const volume = context.createGain();
      const now = context.currentTime;
      oscillator.frequency.value = 440;
      volume.gain.setValueAtTime(0, now);
      volume.gain.linearRampToValueAtTime(0.075, now + 0.03);
      volume.gain.linearRampToValueAtTime(0, now + 0.65);
      oscillator.connect(volume).connect(context.destination);
      oscillator.onended = () => finish("played");
      oscillator.start(now);
      oscillator.stop(now + 0.66);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      finish("unavailable");
      return;
    }
    report("asking");
    // Resume in the user gesture, including on browsers that pause new contexts.
    const permission = navigator.mediaDevices
      .getUserMedia({ audio: true })
      .then((stream) => {
        if (disposed) stopTracks(stream);
        else input = stream;
      });
    await Promise.all([permission, context.resume()]);
    if (disposed) return;
    if (
      !input ||
      !input.getAudioTracks().some((track) => track.readyState === "live")
    ) {
      finish("unavailable");
      return;
    }
    for (const track of input.getAudioTracks()) {
      track.addEventListener("ended", () => finish("unavailable"), {
        once: true,
        signal,
      });
    }
    const analyser = context.createAnalyser();
    analyser.fftSize = 1024;
    context.createMediaStreamSource(input).connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    let detected = 0;
    report("listening");
    window.clearTimeout(timer);
    timer = window.setTimeout(
      () => finish(detected >= 3 ? "heard" : "quiet"),
      4000,
    );
    interval = window.setInterval(() => {
      analyser.getFloatTimeDomainData(samples);
      let sum = 0;
      for (const x of samples) sum += x * x;
      const rms = Math.sqrt(sum / samples.length);
      if (rms > 0.006) detected++;
      meter(Math.min(100, Math.round(Math.sqrt(rms) * 300)));
    }, 80);
  };
  void start().catch((error) =>
    finish(error?.name === "NotAllowedError" ? "denied" : "unavailable"),
  );
}
