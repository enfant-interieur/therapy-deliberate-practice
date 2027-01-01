# Seated patients in Quoti Therapy

In practice, choose **Show 3D patient**. Choose Violet, Malik, Élise, Kenji,
Nadia or Rafael below the picture. The appearance, setting and shot can change
during the same exercise. The assigned patient audio, clock, playback speed,
draft and attempt stay in place. A separate checkbox matches Studio colours
to the selected setting. The scene remembers the character ID, setting ID
and colour preference in local storage where available.

| Shot      | Composition                                                         |
| --------- | ------------------------------------------------------------------- |
| Full body | Head to planted shoes, including the seat and floor                 |
| Seated    | Face, torso and hands together                                      |
| Close-up  | Eye contact and articulation                                        |
| Dialogue  | Over the listener’s shoulder, with a gentle push toward the patient |

**Cinema** is available when a recording has enough space between phrases.
It opens wide, then cuts to the seated view or a close-up in a pause. Each
cut holds for at least 1.85 seconds of recording time. The move into the
closer shots uses a real camera translation with the eyes held in place by
lens shift. Scrubbing returns to the same shot and camera position. Choosing
a fixed angle switches off Cinema. Camera selection does not request more
assets or change the audio. In portrait on phones, the picture stays above
the controls until the response section comes into view.

Office, Forest, Shaman, Bench, Oak and Meadow each support all four shots.
Forest and Shaman share the same cedar grove. In the Shaman setting a
second adult with a drum sits in the foreground. The other settings add a
listening therapist for Dialogue. The camera moves 156 mm forward, 27 mm
sideways and 6 mm up over 8.4 seconds. Lens shift keeps the eyes in position.
The move settles once. Pause holds the frame and seek retrieves a pose
directly from the media clock.

The expand button uses native full screen when available. In mobile and
embedded browsers without that capability it expands in the current window.
In short landscape views only the picture, transport and voice disclosure
remain visible. The controls button restores appearance, framing, playback
options and settings. Escape or the exit button returns to the draft.

## Public rehearsal

**Try 3D practice** in the library opens `/rehearsal` without setup or sign-in.
Each character has an opening and a scripted follow-up. The next line is
the same for everyone. Each part has its own prompt, first draft, example
and revision, held in memory separately by patient and language. Changing
the patient, part or language stops playback. Returning to a visited line
reuses the clip but starts paused at the beginning.

The single native player loads only selected recordings. Keeping their
object URLs until the learner leaves also lets WebKit finish any pending
range reads. A retry replaces only the failed clip. Drafts clear on exit
or account change. No recording, evaluation or credit transaction occurs.

The 24 public clips use GPT-Live 1.2. Brise and Sillage are the natural
French voices. The six English voices in `record-dialogue.mjs` have different
native accents. Each actor keeps the same voice for both turns in a language.
Recordings are made offline. The browser never starts a Live session for
these examples. Existing clips replay without any provider cost.

### Record and encode the dialogue

Run from the repository root with Node, ffmpeg and the project dependencies.
Set `DIALOGUE` and `OUTPUT` to private scratch folders outside Git. The
recording command uses the backend's configured `OPENAI_API_KEY` and incurs
voice usage. Give one or more clip names for a selective retake. Use a fresh
folder to replace an accepted take. Existing WAVs are skipped on restart.

```sh
node --import tsx scripts/avatar/record-dialogue.mjs "$DIALOGUE" opening/violet-fr
node --import tsx scripts/avatar/record-dialogue.mjs "$DIALOGUE" --all
node scripts/avatar/encode-dialogue.mjs "$DIALOGUE" "$OUTPUT" --measure
```

The renderer requires the final transcript to match the words in
`demo-cast.mjs`. Listen for dropped syllables, wrong accents, and
changes in delivery between turns. The encoder applies constant gain
using measured loudness and peak level. The measurement pass prints
the opening and follow-up phrase ends in seconds. Check the actual
sentence breaks and update `recordedPhrases.ts` with these values.
Retake a line if it has no clear pause between sentences. Then run

```sh
node scripts/avatar/encode-dialogue.mjs "$DIALOGUE" "$OUTPUT"
```

Copy the 24 checked MP3s to `apps/web/public/rehearsal` together with
the updated timings. Follow-up filenames end in `-2.mp3`. The packer
can also retag existing clips via `node --import tsx scripts/avatar/pack-rehearsal.mjs`
and a second run with `--follow-up`.

The packer measures the encoded audio with the same analyzer used for
practice. It writes one [ID3v2.4 private frame](https://id3.org/id3v2.4.0-frames)
into each MP3. It checks that the MPEG audio is unchanged, that each
sentence pause matches the control marks, and that packing changes each
weight by less than 0.004. The tagged files contain only the original
speech and the animation data. Running the packer again replaces the
metadata. Use it on these project examples only.

The 10 ms frames contain one level and fourteen mouth weights, each on
a 0–127 scale. Only the public rehearsal loader extracts the tag from the
download buffer. It keeps a small copy with a weak reference to the clip,
so the first frame can use it without rereading the Blob during WebGL startup.
The player checks the duration and number of shapes before using the data.
Missing or invalid tags fall back to the ordinary practice analyzer. Private
recordings always follow the bounded audio analysis path.

Each file must fit in 160 KiB. The recordings and translated prompts are
paired by character ID, language and part. Keep `rehearsal3d.stories`
and `rehearsal3d.followUps` aligned with the recorded speech. Use
`apps/web/tests/rehearsal.spec.ts` to verify navigation, playback,
failure recovery, draft isolation and the mobile layout.

## Listen by phrase

With the prompt visible, select **Listen by phrase** beside the speed
control. The caption follows the regular player. Select the line to hear
only that phrase, or either arrow to play a neighbouring phrase. Play,
seek, replay and skip back resume ordinary transport. Hiding the prompt
also closes the captions.

For the 24 recordings, `recordedPhrases.ts` records the midpoints of the
sentence pauses and each file's duration in seconds. Update these when
replacing a recording. They work in the still view. For regular practice,
the same 10 ms energy profile used for animation supplies the pauses.
These cuts are estimates. Prompts without a close match between sentences
and pauses retain the normal controls. The page never requests a second
clip, a transcript or a timing service for this feature.

## Geometry and light

The runtime in `apps/web/src/components/patient-avatar` uses Three.js,
WebGL 2 and local Meshopt glTF. All production assets are under
`apps/web/public/avatars`. Only the requested patient loads after opt-in.
A slow or failed replacement keeps the previous person or setting. A
lost graphics context offers a matching still and retry. The player keeps
its prepared speech and camera cues through the retry. Reduced motion
uses a still for each person and place without loading 3D models.

In the public rehearsal, an opening shot that takes more than 350 ms to
prepare can display the same matched still at low download priority.
Browsers reporting Data Saver skip this extra request. The voice remains
available while the model loads.

The outgoing character retains its materials until the replacement submits
its first frame. This lets Three.js reuse shader programs during a switch.
The renderer skips idle frames and caps speech animation at 30 fps. Under
sustained load it lowers the drawing resolution, with two additional steps
for very slow devices. Pointer movement uses elapsed time, so a slower
display completes the same small camera move in fewer frames. The last
paused frame returns to full resolution once the camera settles. The audio
clock continues independently throughout.

The renderer uses metres, Y up and a camera looking down negative Z.
`optics.json` holds the five physical sets’ lens, horizon, floor and seat
measurements. One character uses 15 primitives and at most 68,000 triangles
and 2 MiB on the wire. Individual landmarks, head contours, hair, wardrobe
fitting and materials follow two fictional references per patient. Each
uses 34 facial controls and three posture controls. Eye surfaces, lips,
teeth, jaw and tongue move separately. The body, footwear, seat and listener
have geometry. The far landscape is an image projected onto a calibrated
depth surface. These reconstructions suit the four front-facing cameras,
small translations and a seated performance. Hidden surfaces are inferred.
Free orbit and walking need additional geometry and references.

The web shader evaluates a curvature-dependent RGB diffusion table, local
skin roughness, corneal reflections, hair highlights and textile detail.
See [Penner’s pre-integrated skin presentation](https://advances.realtimerendering.com/s2011/)
and [NVIDIA’s skin rendering chapter](https://developer.nvidia.com/gpugems/gpugems3/part-iii-rendering/chapter-14-advanced-techniques-realistic-real-time-skin)
for background. Each clean setting supplies low-frequency directional fill
via [spherical harmonics](https://graphics.stanford.edu/papers/envmap/) and
a [Three.js light probe](https://threejs.org/docs/pages/LightProbe.html).
Light beyond the visible field is estimated. Local occlusion, cast
shadows and a world-space sunlight pattern tie the clothes and upholstery
to the same light. The defocused listener has a separate pass. The renderer
caps animation at 30 fps and suspends idle and hidden frames. Playback can
step down to 80% or 64% per dimension under load. Pause restores full detail.

## Local speech animation

The visual layer never opens a microphone or makes an analysis request. It
reuses the decoded practice cue. A worker measures 25 ms windows on a 10 ms
grid at 16 kHz. Every other frame supplies 32 mel bands to a 41,151-parameter
temporal classifier with signed 8-bit convolution weights. English and French
pronunciation cues, acoustic energy and the predicted speech shapes drive
coarticulation, lip closure and expressive timing. Each person has independent
blink, glance, breath, nod and posture timing. A quiet interval between
voiced phrases can cue a breath or bring a nearby blink into the pause.
The eyes return to the listener before the head comes to rest. The body
settles on the same clock as the recording, leaving the final consonants
intact. These movements make no inference about clinical state.

Direct playback, missing cues, decode errors,
analysis exceeding five seconds, clips over 6 MiB or longer than 120 seconds
leave the native player available.

The 57 KB profile is trained offline on synthetic speech. The art archive
contains `speech/` with code, features, validation data, checks and provenance.
The synthesis and recognition models are absent from the site. On 41 separate
synthetic lines, closures within 30 ms of the adjusted p, b and m reference
times improved from 135/180 to 160/180. At the sampled vowel centres the
count of unintended closures fell from 4/515 to 3/515. These measurements use
recognizer landmarks. They do not measure human perception. Pronunciation, names,
code switching, noise and unusual pauses can still produce mistimed shapes.

## Rebuild the assets

Run from the source root in Bash with Node 24. Use `npm ci` once for the
workspace. The website builds directly from the checked-in assets. Rebuilding
artwork additionally needs the extracted `Therapy-Art-Sources` folder and
Playwright Chromium. Set `ART` to the absolute path of that folder. This
example keeps the conversion dependencies and editable meshes out of the
browser build. It deliberately replaces the generated files in the checkout.

```bash
set -e
WORK="$(mktemp -d)"
PUB=apps/web/public/avatars
RIG=apps/web/src/components/patient-avatar
TOOLS="$ART/builder"
PLATES="$ART/plates"
PEOPLE=(violet malik elise kenji nadia rafael)
mkdir -p "$WORK"/{blender,shots,practice,review}
npm ci --prefix "$TOOLS"
npx playwright install chromium

for id in "${PEOPLE[@]}"; do
  node scripts/avatar/prepare-patient-avatar.mjs "$TOOLS" scripts/avatar/reference \
    "$PUB" "$WORK/blender/$id.glb" "$id"
done
node scripts/avatar/prepare-environments.mjs "$TOOLS" "$PLATES" "$PUB/scenes"
node scripts/avatar/bake-probes.mjs "$TOOLS" "$PUB/scenes" "$RIG/probes.json"
node scripts/avatar/render-scenes.mjs "$WORK/shots" 5187 \
  {violet,malik,elise,kenji,nadia,rafael}:{office,grove,ritual,bench,oak,meadow}{,-medium,-close,-dialogue}
node scripts/avatar/prepare-stills.mjs "$TOOLS" "$WORK/shots" "$PUB"
```

On macOS, `export AVATAR_METAL=1` before captures or Playwright tests to use
Metal with Chromium. Leave it unset for software rendering coverage. The scripts
otherwise use Chromium’s software renderer. Captures run against an intercepted
local origin. A shot named `nadia:bench-dialogue` produces `nadia-bench-dialogue.png`.
Plain `nadia:bench` produces the full-body view. For still generation only, use
`{violet,malik,elise,kenji,nadia,rafael}:{office,grove,ritual,bench,oak,meadow}`
plus `{violet,malik,elise,kenji,nadia,rafael}:office-close`. For a single-person
mouth, blink and gaze sheet, run `--poses kenji` in a fresh output directory.

### Reference fits

`scripts/avatar/reference/cast-prompts.json` records the inputs for the five
additional identities. The fitted landmarks and manual contours belong to the
exact portrait and seated artwork. The builder checks the SHA-256 digests
and requires a 1312 × 1199 portrait and 1672 × 941 seated reference. For
new poses, recheck the skull, hair, neck, wardrobe and registration controls
alongside the automatic fit. A new camera or environment composition also
requires recalibrating the seat and floor in `optics.json`.

The saved fits are sufficient to rebuild all six people. To remeasure,
install `npm ci --prefix "$ART/landmarks"` and place the
[face model](https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task)
and [full pose model](https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task)
in `$ART/landmarks` under their original filenames. The script checks the
model hashes and runs [MediaPipe](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker/web_js)
on synthetic artwork locally. Inspect the results before replacing saved fits.

```bash
node scripts/avatar/measure-references.mjs "$ART/landmarks" "$WORK/fits" \
  {,seated-}{violet,malik,elise,kenji,nadia,rafael}
```

## Standalone rehearsal

After building the web application, make a self-contained rehearsal
using the same bilingual prompts, controls, visuals and reply editor as
`/rehearsal`. Use an output folder outside the source tree.

```bash
mkdir -p "$WORK/rehearsal"
node scripts/avatar/preview/build.mjs --rehearsal \
  "$WORK/rehearsal/Therapy-Studio-Rehearsal.html"
node scripts/avatar/preview/check-rehearsal.mjs "$WORK/rehearsal"
```

Open the resulting HTML file in a browser with JavaScript enabled. The
file embeds the assets for all six people, six places and 24 recordings.
The application only decodes the selected model, scene and story. There
is no server, sign-in, microphone or connection to an exercise bank.
Closing or reloading the file clears the responses.

The check opens the local file on desktop Chromium, mobile WebKit and a
narrow reduced-motion layout. It blocks HTTP requests on all three. It
also simulates offline mode in Chromium. WebKit's offline flag blocks local
files and blob URLs as well, so that check uses the request block alone.

## Check practice, the offline preview and the films

The practice fixture uses local production files, a mock account and artificial
audio. It checks missing scenery, missing listeners and WebGL context loss.
The standalone preview embeds all 12 synthetic examples. At rest it follows
the selected voice and language. A line already in progress stays available
through swaps until the reviewer requests the new line or playback ends.
This sample library is separate from the exercise bank.

```bash
npm run typecheck -w apps/web
npm run lint -w apps/web
npm test -w apps/web
npm run build -w apps/web
(cd apps/web && ../../node_modules/.bin/playwright test \
  patientCast.spec.ts patientPlayback.spec.ts patientScreen.spec.ts --workers=1)
cp "$ART/clips/line.wav" "$WORK/practice/narration.wav"
node scripts/avatar/render-scenes.mjs "$WORK/practice" 5187 --practice
node scripts/avatar/preview/build.mjs "$ART/examples" "$WORK/review/Therapy-3D-Preview.html"
node scripts/avatar/render-scenes.mjs "$WORK/review" 5187 --preview
node scripts/avatar/benchmark.mjs "$WORK/review/Therapy-3D-Preview.html" \
  "$WORK/review/dialogue.json" dialogue kenji
node scripts/avatar/film.mjs "$ART/clips" "$WORK/frames" "$WORK/review"
```

The benchmark records WebGL submissions, idle draws and resources through
eight swaps. Keep other GPU work idle during measurement. The film exporter
requires FFmpeg and FFprobe with H.264 and AAC. It samples the web camera at
24 fps for the six-person film and continuous office take, encodes English
and French subtitle tracks, and verifies durations. Use `--reuse` only when
re-encoding the same source frames. The review movies and audio files stay
outside the public directory.

## Edit the packed project in Blender

In Blender 5.3 choose a comparison scene or a voiced performance from
**Scene**. In the comparison scenes, pick the patient in **View Layer**.
Scenes 01–06 have Wide, Medium and Close cameras. Scenes 07–12 contain linked
sets and the moving Dialogue camera. Switch to the active camera, select
Rendered shading and scrub the timeline. F12 renders the selected layer.
Linked actions give all six characters the same synthetic line with
individual nonverbal movement. In two-person scenes the **Eye line**
modifier adds the gaze offset after the linked animation. Its **Amount**
control is editable. Automatic script execution can remain off.

Scenes 13–24 are individual performances. Each has one patient, one
language, its own audio, independent animation and a transcript under
**Scene Properties → Custom Properties → line**. Solo compositions
begin wide and cut to a closer camera at the second timeline marker.
Dialogue compositions use a continuous move. The embedded `Studio guide`
explains the controls.

| Patient | English scene | French scene | Setting |
| ------- | ------------- | ------------ | ------- |
| Violet  | 13            | 14           | Office  |
| Malik   | 15            | 16           | Meadow  |
| Élise   | 17            | 18           | Forest  |
| Kenji   | 19            | 20           | Oak     |
| Nadia   | 21            | 22           | Bench   |
| Rafael  | 23            | 24           | Shaman  |

The exporter below takes the editable GLBs from `$WORK/blender`. It writes
the set geometry, per-person animation and six floating-point environment
maps. Pass the original plate directory for lossless textures, or omit it to
use the compact web textures. Omit the final examples directory to build
only the 12 comparison scenes. Omit both audio arguments for a static
project. Changing the audio requires matching transcripts in
`demo-line.mjs` and `demo-cast.mjs`. Blender uses Cycles lighting and lens depth of
field. The web shaders approximate those effects and include a separate
pattern for sunlight through leaves.

```bash
STUDIO="$WORK/blender"
cp "$ART/clips/line.wav" "$STUDIO/example.wav"
ffmpeg -i "$STUDIO/example.wav" -ac 1 -ar 16000 -f f32le "$STUDIO/line.raw"
node scripts/avatar/blender/export.mjs "$STUDIO/sets.json" "$STUDIO/line.raw" "$ART/examples"
blender --background --factory-startup --disable-autoexec --python-exit-code 1 \
  --python scripts/avatar/blender/create_studio.py -- \
  "$STUDIO" "$STUDIO/Therapy-Studio.blend" "$PLATES"
blender --background --factory-startup --disable-autoexec "$STUDIO/Therapy-Studio.blend" \
  --python-exit-code 1 --python scripts/avatar/blender/verify_studio.py -- \
  "$STUDIO" --full violet-1-wide-1 malik-6-wide-1 elise-9-dialogue-82 \
  kenji-5-close-55 nadia-4-medium-13 rafael-3-close-1
```

Use `person-scene-camera-frame`, with scene and frame starting at one.
In scenes 13–24, use `13-active-189` or `20-active-169` to follow the
timeline camera. Omit `--full` for fast proofs. The verifier checks the
packed sound hashes and per-take camera changes. Keeping `sets.json`
beside the project during verification also checks all 34 facial controls
against the web animation at every frame. The script opens the packed file
and checks 144 compositions, layer isolation, lighting, closed geometry,
planted feet, motion, focus and support under the hips. It samples the seat
every centimetre. For a new Shaman location thumbnail, render
`empty-3-wide-1` without `--full` using lossless plates. Copy
`empty-3-wide-1.png` to the plate directory and rerun the environment builder.
The empty-seat render retains the guide and removes the patient's weight
from the seat for this thumbnail only.
