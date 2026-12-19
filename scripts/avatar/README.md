# The 3D patient

The optional practice view renders a seated fictional adult. The default camera
shows the patient from head to shoes. Seated frames the hands, Close-up shows
the face and Dialogue looks past a listening therapist. The Shaman setting
uses its own listener in the same cedar grove. All six settings support all
four shots. The dialogue camera travels 156 mm toward the patient over 8.4
seconds with a small lateral move and lens shift to keep the eyes in place.
Pauses freeze that move and a seek returns to the corresponding position. An independent checkbox controls the Studio palette. Only the
setting identifier and that preference go into local storage.

## Runtime

The site loads the renderer and character after the learner enables the view.
The selected room, furniture and any foreground listener decode separately.
Thumbnails are small. A failed selection retains the previous set and palette.
Reduced motion uses a pre-rendered wide shot. Loss of WebGL switches to the
same still and offers a retry without replacing the audio player.

The Three.js scene uses metre units, a right-handed Y-up coordinate system
and a camera looking down the negative Z axis. `optics.json` defines the
projection, horizon, floor, seat height and texture bounds for the five
physical sets. The sixth setting reuses the grove's geometry and maps.
The head, hands, legs, clothing and shoes are meshes. Eye and mouth surfaces
are articulated separately. Contact occlusion, ground shadows and grass
connect the speaker and furniture to the floor. Distant scenery uses a
calibrated depth surface. The listener is rendered at near focus in a
separate pass. These assets are intended for the authored frontal views
and small camera translations. Hidden surfaces inferred from the reference
images will break down in an unrestricted walk around the subject.

The native patient player supplies the current time. An offline audio context
decodes the existing bank entry to 16 kHz. A worker measures 25 ms windows
every 10 ms. English or French text hints help assign likely sounds to the
measured syllables. Each sample blends fourteen speech shapes, jaw and teeth,
with eye, brow, breath and hand motion. This is an estimate, especially for
names, code switching and unexpected pauses. The scene does not record, infer
emotion or send audio or text anywhere. Direct playback, missing voice data,
a five-second analysis timeout, clips over 6 MiB or 120 seconds and decoder
errors leave native playback available. Seeking samples a pose directly.

The renderer caps drawing at 30 fps. An idle or hidden scene has no continuous
draw loop. Slower playback devices can step down to 80% and 64% per dimension
while retaining the layout size. Pausing restores the full drawing resolution.
All production files are in `apps/web/public/avatars`. The browser build does
not need Blender, artwork or the conversion dependencies.

## Rebuild the assets

Run the following from the project root with Node 24 and the workspace
dependencies installed. Set `WORK` to a writable directory outside the web
root and `PLATES` to the directory of original environment PNGs in the art
archive. The originals are only needed to re-encode the environment maps.
The character and listener references live in `scripts/avatar/reference`.

```sh
mkdir -p "$WORK/tools" "$WORK/blender" "$WORK/shots"
npm install --prefix "$WORK/tools" --save-exact @gltf-transform/core@4.3.0 @gltf-transform/extensions@4.5.1 @gltf-transform/functions@4.3.0 meshoptimizer@1.3.0 sharp@0.35.5 delaunator@5.0.1
node scripts/avatar/prepare-patient-avatar.mjs "$WORK/tools" scripts/avatar/reference apps/web/public/avatars "$WORK/blender/Violet.glb"
node scripts/avatar/prepare-environments.mjs "$WORK/tools" "$PLATES" apps/web/public/avatars/scenes
node scripts/avatar/render-scenes.mjs "$WORK/shots" 5187
node scripts/avatar/prepare-environments.mjs "$WORK/tools" "$PLATES" apps/web/public/avatars/scenes "$WORK/shots"
```

The character converter verifies the source image hashes. The optimized
model contains 64,550 triangles in 15 meshes, under the 68,000 triangle
and 2 MiB limits. The optional fourth argument produces an uncompressed
editing copy with shape keys. Keep this larger file out of the web build.
Each artwork pair uses 1672 × 941 pixels. For example, `office.png` includes
the chair and `office-clean.png` supplies the room behind the chair.
Changing composition requires recalibrating the corresponding seat.

## Review and authoring

The render script uses Playwright Chromium with an intercepted local origin.
Install the Chromium binary for the workspace's Playwright version first.
Pass names such as `office-dialogue`, `grove-medium`, `ritual`, `oak-close`,
`bench` and `meadow` to select individual shots. The default renders all wide
stills. `--poses` captures individual mouth shapes, blinks and eye movements.
For `--take`, `--tour` and `--practice`, place an artificial reading of the line in
`demo-line.mjs` at `$WORK/shots/narration.wav`. Use a synthetic recording only.
The practice fixture serves a local production build with a mock account.
It exercises a missing listener, a missing seat and WebGL context loss.
`--take` steps through an uninterrupted shot at 24 fps. `--tour` adds a
two-second introduction before the voice and six seconds of cutaways at
the end. Use a fresh output directory for each frame sequence.
The single-file preview contains the actor, scenery and example narration
for review without a service or credentials.

```sh
npm run typecheck -w apps/web
npm run lint -w apps/web
npm test -w apps/web
npm run build -w apps/web
node scripts/avatar/render-scenes.mjs "$WORK/shots" 5187 --practice
node scripts/avatar/preview/build.mjs "$WORK/shots/narration.wav" "$WORK/shots/Therapy-3D-Preview.html"
node scripts/avatar/render-scenes.mjs "$WORK/shots" 5187 --preview
```

Blender imports the editable GLB and the actual set meshes exported from the
web modules. The commands below include the optional 24 fps example. Pass
the original plates directory at the end of the creation command for lossless textures.
Without that argument Blender uses the same compact WebP maps as the site.
Add `--full` after the output directory in the verification command to
render the selected frames at the project's full 1920 × 1080 and 32 samples.
Omit the raw audio argument to build a static project. The packed file can
be reopened with automatic script execution disabled. Scenes 01 through 06
have wide, seated and close cameras. Scenes 07 through 12 have the dialogue
camera and linked scenery and lighting. Select a scene from the top bar.
Use the active camera to inspect composition and the timeline to scrub the
performance. Cycles shading and depth of field differ from the real-time
WebGL approximation. The verification script checks the closed body,
seating and listener surfaces, planted shoes, motion, packed files and
focus distance. It casts vertical rays every centimetre across the seat
to confirm support below the hips and detect excessive intersections.

```sh
cp "$WORK/shots/narration.wav" "$WORK/blender/example.wav"
ffmpeg -i "$WORK/blender/example.wav" -ac 1 -ar 16000 -f f32le "$WORK/blender/line.raw"
node scripts/avatar/blender/export.mjs "$WORK/blender/sets.json" "$WORK/blender/line.raw"
blender --background --factory-startup --disable-autoexec --python-exit-code 1 --python scripts/avatar/blender/create_studio.py -- "$WORK/blender" "$WORK/blender/Therapy-Studio.blend" "$PLATES"
blender --background --factory-startup --disable-autoexec "$WORK/blender/Therapy-Studio.blend" --python-exit-code 1 --python scripts/avatar/blender/verify_studio.py -- "$WORK/blender" 1-wide-1 1-close-55 7-dialogue-70 3-wide-87 9-dialogue-98
```
