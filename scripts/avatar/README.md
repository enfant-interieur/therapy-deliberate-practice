# Preparing the optional patient avatar

The application serves `patient-violet.glb` and `patient-violet.webp` from its own
origin. Once a learner enables the view, the renderer and model load in
parallel. With reduced motion, only the portrait loads. The portrait also
remains visible until a frame is drawn or when graphics are unavailable. The
patient view offers a separate switch to audio mode. It respects the existing
autoplay setting. Play, pause, seek and replay use the same native audio
element as the prompt. Switching back to text stops the voice.

Playback continues across pauses to the end of the line. The five-second
button and the native playback speed menu remain available when a 3D scene
cannot load or the player uses a direct audio URL.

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

## Build the portrait bust

The input is the original fictional adult portrait `young-violet.png` from
the Avatar studio gallery. The converter checks its SHA-256 before building.
Use Node.js 24 and a separate tools directory. The application does not
need the conversion libraries at runtime.

```sh
npm install --prefix "$TOOLS" --save-exact @gltf-transform/core@4.3.0 @gltf-transform/extensions@4.5.1 @gltf-transform/functions@4.3.0 meshoptimizer@1.3.0 sharp@0.35.5 delaunator@5.0.1
node scripts/avatar/prepare-patient-avatar.mjs "$TOOLS" "$PORTRAITS" "$OUTPUT"
```

An optional fourth argument points to a separate editable GLB file with
the original texture and uncompressed shape keys. Keep that file outside
the web assets. The optimized model embeds a WebP texture and uses Meshopt
compression. The fallback retains its own smaller WebP.

The surface builder turns reference landmarks and sculpted depth profiles
into 3D coordinates. A single frontal portrait cannot determine hidden
surfaces or exact depth. The skull, eye sockets, hair layers, neck and
shoulders use modeled cross sections. The visible skin uses a triangulation
around separate lids and lip edges. The mouth lining connects those edges
behind the teeth. The tongue and lower teeth move with the jaw. The eyes
have their own gaze controls and retract under the closing lids. These
meshes are designed for the modest turns of the practice camera.

The `Head` node, camera calibration and names of the 31 controls remain
compatible with older clients. The current player detects `VioletPortrait`
and applies a soft directional light to the complexion. It preserves
the earlier material settings and resting pose for older assets.
The view requests one model on demand from the same URL.

The web model contains 34,222 triangles in ten primitives and weighs
966,812 bytes. The portrait fallback is 52,062 bytes. The model SHA-256 is
`5d91c3974a21ed05689c6225e791e0547d584b6ae0c9e5aadf168910a378b6d7`.
See `apps/web/public/avatars/ATTRIBUTION.txt` for source details.
