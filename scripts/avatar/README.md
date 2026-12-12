# Preparing the optional patient avatar

The application serves `patient-violet.glb` and `patient-violet.webp` from its own
origin. Once a learner enables the view, the renderer and model load in
parallel. With reduced motion, only the portrait loads. The portrait also
remains visible until a frame is drawn or when graphics are unavailable. The
patient view offers a separate switch to audio mode. It respects the existing
autoplay setting. Play, pause, seek and replay use the same native audio
element as the prompt. Switching back to text stops the voice.

Use the five-second button to hear the preceding moment again. The speed
menu changes the native playback rate. When the voice contains distinct
pauses, **Listen in parts** lets the learner replay one section and stop
automatically. A manual seek or full replay cancels the section boundary.
The player detects pauses of at least 320 milliseconds in the existing
energy envelope. It offers up to six sections, each lasting at least one
second with at least 240 milliseconds of audible material. The divisions
approximate pauses and can fall within a sentence. Direct or portrait-only
playback keeps speed and rewind available without analysing the audio.

The patient audio bank allows 350 milliseconds for a disk cache read.
If the cache is unavailable, the browser can still play the downloaded
voice and animate the face from memory. Saving to the cache runs in the
background. A slow network download can still use the native player’s
direct fallback after five seconds.

Once 3D is ready, the browser reads the current patient prompt from the audio
bank. It measures root mean square amplitude in 20 ms windows, smooths the
envelope and displays the waveform. It uses 256-sample Hann windows at
16 kHz to compare energy across frequency bands. A frequency weighting compensates for strong
low harmonics in the vowel estimate. These estimates blend eleven
mouth shapes with a small jaw adjustment, anticipating the next sound by
about 17 ms. Speech energy over longer intervals affects brow, cheek and head
movement. Gaze and irregular blinks follow the same playback clock. Seeking
or replaying returns to the same pose. The shapes approximate speech sounds
and do not identify individual phonemes or infer a patient's emotional state.
The offline decoder has no microphone input or audio output. Analysis accepts
up to 6 MiB, 120 seconds and two channels at 16 kHz. Late results expire after
five seconds. Native playback remains independent when analysis fails or the
player uses a direct fallback URL.

Rendering follows the visible media clock, capped at 30 frames per second.
If eight of twelve playback intervals exceed 44 ms the drawing buffer steps
down to 80% and then 64% per dimension. Recovery requires at least 90 consecutive
intervals under 40 ms and 4.5 seconds since the last change. The displayed
size stays fixed. Idle scenes repaint only on changes. Reduced motion and graphics errors use
the still portrait and keep the player controls available.

The input files are the `young-violet.glb` and `young-violet.png` exports from the
Avatar studio's generated gallery. The conversion checks their exact hashes.
Prepare the output with Node.js 24 and a separate tool installation containing
`@gltf-transform/core@4.3.0`, `@gltf-transform/functions@4.3.0`,
`@gltf-transform/extensions@4.5.1`, `meshoptimizer@1.3.0` and `sharp@0.35.5`:

```sh
node scripts/avatar/prepare-patient-avatar.mjs <tools-directory> <source-directory> <output-directory>
```

The converter reshapes the cheeks and jaw in the neutral face and each
retained expression, including the teeth and tongue. It adds a curved fringe
with a generated strand texture to the original hair. The fringe follows the
head bone and adds one primitive. It requires no additional runtime request.

The source model is 9,993,496 bytes. The prepared model is 1,242,592 bytes, with
33,896 triangles, nine primitives and 31 facial controls. The
portrait fallback is 52,062 bytes. The model SHA-256 is
`c3c8943bca89e96f0911d29791127677c6f825cb48190bc09c4a659366f0c785`.
Asset attribution is in `apps/web/public/avatars/ATTRIBUTION.txt`.
