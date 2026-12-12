# Preparing the optional patient avatar

The application serves `patient-violet.glb` and `patient-violet.webp` from its own
origin. Once a learner enables the view, the renderer and model load in
parallel. With reduced motion, only the portrait loads. The portrait also
remains visible until a frame is drawn or when graphics are unavailable. The
patient view offers a separate switch to audio mode. It respects the existing
autoplay setting. Play, pause, seek and replay use the same native audio
element as the prompt. Switching back to text stops the voice.

Once 3D is ready, the browser reads the current patient prompt from the audio
bank. It measures root mean square amplitude in 20 ms windows, smooths the
envelope and uses the playback position to drive jaw opening and the waveform.
This follows speech intensity and pauses. It does not match individual phonemes.
The offline decoder has no microphone input or audio output. Analysis accepts
up to 6 MiB, 120 seconds and two channels at 16 kHz. Late results expire after
five seconds. Native playback remains independent when analysis fails or the
player uses a direct fallback URL.

Rendering follows the visible media clock, capped at 30 frames per second.
Idle scenes repaint only on changes. Reduced motion and graphics errors use
the still portrait and keep the player controls available.

The input files are the `young-violet.glb` and `young-violet.png` exports from the
Avatar studio's generated gallery. The conversion checks their exact hashes.
Prepare the output with Node.js 24 and a separate tool installation containing
`@gltf-transform/core@4.3.0`, `@gltf-transform/functions@4.3.0`,
`@gltf-transform/extensions@4.5.1`, `meshoptimizer@1.3.0` and `sharp@0.35.5`:

```sh
node scripts/avatar/prepare-patient-avatar.mjs <tools-directory> <source-directory> <output-directory>
```

The source model is 9,993,496 bytes. The prepared model is 722,256 bytes, with
28,264 triangles, eight primitives and the jaw and two eyelid morphs. The
portrait fallback is 52,062 bytes. The model SHA-256 is
`932d9872aa8c8c7d64f45cf400d24b08f51ea224390a9e7de0b320c33c4fc116`.
Asset attribution is in `apps/web/public/avatars/ATTRIBUTION.txt`.
