"""Open the exported project with Blender in background mode before running."""
from contextlib import contextmanager, nullcontext
from pathlib import Path
import hashlib
import json
import sys
import bpy
import bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from bpy_extras.object_utils import world_to_camera_view


@contextmanager
def unoccupied(layer):
    # The actor and furniture share a compression mark under the hips.
    # Use the full empty-seat plate for the location swatch, keeping
    # the foreground listener and the scene's actual lens and depth of field.
    def texture(suffix):
        item = next(o for o in layer.objects if o.name.endswith(' | ' + suffix))
        return next(n for n in item.active_material.node_tree.nodes if n.type == 'TEX_IMAGE')
    background = texture('Landscape')
    original, plate = background.image, texture('Upholstery').image
    assert tuple(plate.size) == tuple(original.size), 'Use the lossless plates for empty seats'
    skip = [o for o in layer.objects if not o.hide_render and
            ('part' in o or o.name.endswith((' | Upholstery', ' | Contact', ' | Grass')))]
    try:
        for obj in skip:
            obj.hide_render = True
        background.image = plate
        yield
    finally:
        background.image = original
        for obj in skip:
            obj.hide_render = False


def solid(obj):
    # Test the packed geometry before relying on projected silhouettes.
    bm = bmesh.new()
    try:
        bm.from_mesh(obj.data)
        assert all(e.is_manifold and e.is_contiguous for e in bm.edges), obj.name
        assert all(f.calc_area() > 1e-12 for f in bm.faces), obj.name
        assert bm.calc_volume(signed=True) > 0, obj.name
    finally:
        bm.free()


def world_tree(obj):
    return BVHTree.FromPolygons([obj.matrix_world @ v.co for v in obj.data.vertices],
                                [tuple(p.vertices) for p in obj.data.polygons])


def verify_fit(scene, root, parts, graph):
    upholstery = next(o for o in scene.objects if o.name.endswith(' | Upholstery'))
    solid(upholstery)
    seat = world_tree(upholstery.evaluated_get(graph))
    hips = [world_tree(parts[part])
            for part in ('SeatedDenim', 'CardiganAndTorso')]
    overlap = []
    # Sample a 10 mm grid through the hips, thighs and knees. Positive depth
    # indicates the seat meets the clothing. Excess depth indicates clipping.
    for x in range(-24, 24):
        for z in range(-33, 22):
            base = root.matrix_world @ Vector((x / 100, -z / 100, 0))
            low = Vector((base.x, base.y, -1.20))
            high = Vector((base.x, base.y, -0.44))
            seat_top = seat.ray_cast(high, (0, 0, -1), 0.44)[0]
            if seat_top is None:
                continue
            hits = [piece.ray_cast(low, (0, 0, 1))[0] for piece in hips]
            body = [p.z for p in hits if p is not None and -0.88 < p.z < -0.44]
            if body:
                overlap.append((seat_top.z - min(body), x, z))
    depth = max(overlap)[0]
    support = sum(1 for d, x, z in overlap if d >= 0 and abs(x) < 16 and z < -8)
    assert support >= 40 and 0 < depth < 0.015, (scene.name, support, max(overlap))
    print('Seat fit', scene.name, root['patient'], support, 'contacts', round(1000 * depth, 2), 'mm max', flush=True)


def check_eye_line(parts, graph, together):
    for role in ('EyeLeft', 'EyeRight', 'Face'):
        obj = parts[role]
        modifier = obj.modifiers.get('Eye line')
        assert bool(modifier) == together, (obj.name, modifier)
        if not together:
            continue
        control = modifier.node_group.interface.items_tree['Amount']
        strength = control.default_value
        assert abs(strength - 0.12) < 1e-6
        delta = obj.data.attributes['TowardListener'].data
        # Check the actual evaluated position on a high-motion vertex.
        index = max(range(len(delta)), key=lambda i: delta[i].vector.length_squared)
        offset = delta[index].vector * strength
        assert offset.length > 1e-6, obj.name
        keys = obj.data.shape_keys.key_blocks
        base = keys[0].data[index].co
        expected = base + offset
        for key in list(keys)[1:]:
            expected += key.value * (key.data[index].co - base)
        final = obj.evaluated_get(graph).data.vertices[index].co
        assert (final - expected).length < 2e-6, (obj.name, final, expected)


def check_keyframes(keys, poses):
    # Verify each frame against the same expression channels used on
    # the web, including quiet frames and the very end of the sample.
    track = keys.animation_data
    strip = track.action.layers[0].strips[0]
    curves = {c.data_path: c for c in strip.channelbag(track.action_slot).fcurves}
    for key in list(keys.key_blocks)[1:]:
        curve = curves[key.path_from_id('value')]
        assert len(curve.keyframe_points) == len(poses)
        for frame, pose in enumerate(poses, 1):
            expected = pose['weights'][key.name]
            assert 0 <= expected <= 1
            assert abs(curve.evaluate(frame) - expected) < 1e-5, (key.name, frame, expected)
    return len(poses) * len(curves)


def verify_performances(scenes, sources, actors):
    pairs = set()
    actions = set()
    recordings = set()
    frames, checked = 0, 0
    manifest = Path(bpy.data.filepath).parent / 'sets.json'
    if manifest.exists():
        takes = json.loads(manifest.read_text())['performances']
        reference = {(take['id'], take['language']): take for take in takes}
    else:
        reference = None
    for scene in scenes:
        bpy.context.window.scene = scene
        layer = scene.view_layers[0]
        assert len(scene.view_layers) == 1
        actor, language = scene['character'], scene['language']
        assert layer['character_id'] == actor
        assert scene['line'].strip() and scene.frame_start == 1
        assert scene.sync_mode == 'AUDIO_SYNC' and scene.use_audio
        assert len(scene.sequence_editor.strips) == 1
        strip = scene.sequence_editor.strips[0]
        checksum = hashlib.sha256(strip.sound.packed_file.data).hexdigest()
        assert checksum == scene['audio_sha256']
        assert abs(strip.duration - scene.frame_end) <= 1
        recordings.add(checksum)
        pairs.add((actor, language))
        parts = {o['part']: o for o in layer.objects if 'part' in o}
        assert len(parts) == 17 and parts['PatientPortrait']['patient'] == actor
        keys = parts['Face'].data.shape_keys
        assert keys != sources[actor].shape_keys
        assert keys.animation_data.action != sources[actor].shape_keys.animation_data.action
        actions.add(keys.animation_data.action)
        frames += scene.frame_end
        if reference:
            item = reference[(actor, language)]
            assert len(item['poses']) == scene.frame_end and item['sha256'] == checksum
            assert item['text'] == scene['line'] and item['room'] == scene['room']
            checked += check_keyframes(keys, item['poses'])
        scene.frame_set(1)
        dialogue = scene.name.endswith(' | Dialogue')
        check_eye_line(parts, bpy.context.evaluated_depsgraph_get(), dialogue or scene['room'] == 'ritual')
        if dialogue:
            assert not scene.timeline_markers and scene.camera.name.endswith('Dialogue')
            start = scene.camera.data.dof.focus_distance
            scene.frame_set(scene.frame_end)
            assert scene.camera.data.dof.focus_distance < start
        else:
            cuts = sorted(scene.timeline_markers, key=lambda m: m.frame)
            assert len(cuts) == 2 and cuts[0].frame == 1 and 1 < cuts[1].frame < scene.frame_end
            scene.frame_set(cuts[1].frame - 1)
            assert scene.camera == cuts[0].camera
            scene.frame_set(cuts[1].frame)
            assert scene.camera == cuts[1].camera
            assert cuts[0].camera.data.lens < cuts[1].camera.data.lens
        scene.frame_set(1)
    assert pairs == {(person, lang) for person in actors for lang in ('en', 'fr')}
    assert len(recordings) == len(actions) == len(pairs)
    print('Verified', len(pairs), 'independent performances,', frames, 'frames,',
          checked, 'control samples compared with the optional web manifest', flush=True)


scene_list = list(bpy.data.scenes)
assert len(scene_list) in (12, 24)
assert all(image.packed_file for image in bpy.data.images if image.type == 'IMAGE' and image.source == 'FILE')
assert all(sound.packed_file for sound in bpy.data.sounds)
assert bpy.data.texts.get('Studio guide')
actors = ['violet', 'malik', 'elise', 'kenji', 'nadia', 'rafael']
source_meshes = {}
verified = 0
for scene in scene_list[:12]:
    bpy.context.window.scene = scene
    cameras = [obj for obj in scene.objects if obj.type == 'CAMERA']
    dome = next(n for n in scene.world.node_tree.nodes if n.type == 'TEX_ENVIRONMENT')
    assert dome.image.is_float and dome.image.packed_file and dome.outputs['Color'].is_linked
    dialogue = scene.name.endswith(' | Dialogue')
    assert len(cameras) == (1 if dialogue else 3)
    assert scene.camera.name.endswith('Dialogue' if dialogue else 'Wide')
    assert scene.render.use_single_layer
    assert [layer['character_id'] for layer in scene.view_layers] == actors
    guide = next((o for o in scene.objects if o.name.endswith(' Clothing')), None)
    assert (guide is not None) == (dialogue or 'Shaman' in scene.name), scene.name
    if guide:
        for component in guide.parent.children:
            solid(component)
        assert not (guide.hide_render or guide.hide_viewport)
        assert abs(guide.parent.location.x - (0.078 if dialogue else 0.0)) < 0.00001
    for layer in scene.view_layers:
        bpy.context.window.view_layer = layer
        scene.frame_set(1)
        layer.update()
        patient = layer['character_id']
        parts = {o['part']: o for o in layer.objects if 'part' in o}
        assert len(parts) == 17 and parts['PatientPortrait']['patient'] == patient, (scene.name, patient)
        assert {o['character_id'] for o in layer.objects if 'character_id' in o} == {patient}
        if guide:
            assert guide.name in layer.objects
        shoes = parts['LacedShoes']
        if scene == scene_list[0]:
            for part in ('LacedShoes', 'SeatedDenim', 'CardiganAndTorso', 'HandsAndFingers', 'BentSleeves'):
                solid(parts[part])
            assert '_NECK' in parts['CardiganAndTorso'].data.attributes
            assert '_SURFACE' in parts['Face'].data.color_attributes
            source_meshes[patient] = parts['Face'].data
        else:
            assert parts['Face'].data == source_meshes[patient]
        # Source objects on inactive view layers can retain an identity
        # matrix. Read the render transforms from the evaluated dependency
        # graph for this layer, including the placement around the feet.
        graph = bpy.context.evaluated_depsgraph_get()
        check_eye_line(parts, graph, bool(guide))
        placed = {name: obj.evaluated_get(graph) for name, obj in parts.items()}
        if not dialogue:
            verify_fit(scene, placed['PatientPortrait'], placed, graph)
        boots = placed['LacedShoes']
        foot = [boots.matrix_world @ p.co for p in boots.data.vertices]
        assert abs(min(p.z for p in foot) + 1.027) < 1e-4, patient
        if not dialogue:
            corners = (world_to_camera_view(scene, scene.camera.evaluated_get(graph), p) for p in foot)
            assert all(0.0 < p.y < 1.0 and 0.0 < p.x < 1.0 for p in corners)
        head = parts['Head']
        assert head.parent.parent == shoes.parent
        assert (head.parent.rotation_euler.z < -0.07) == bool(guide)
        before = placed['Head'].matrix_world.translation.copy()
        face = parts['Face']
        assert len(face.data.shape_keys.key_blocks) == 35
        crown = placed.get('Crown', placed.get('Waves'))
        top = max((crown.matrix_world @ p.co for p in crown.data.vertices), key=lambda pt: pt.z)
        for camera in cameras:
            point = world_to_camera_view(scene, camera.evaluated_get(graph), top)
            assert 0 < point.y < 1 and 0 < point.x < 1, (scene.name, patient, camera.name, point)
            verified += 1
        if scene.frame_end > 1:
            scene.frame_set(min(55, scene.frame_end))
            posed = head.evaluated_get(bpy.context.evaluated_depsgraph_get())
            assert (posed.matrix_world.translation - before).length > 0.0005
            assert max(k.value for k in face.data.shape_keys.key_blocks) > 0
        scene.frame_set(1)
    if dialogue:
        if scene.frame_end > 1:
            initial = scene.camera.location.copy()
            focus = scene.camera.data.dof.focus_distance
            scene.frame_set(scene.frame_end)
            assert scene.camera.location.y > initial.y
            assert scene.camera.data.dof.focus_distance < focus
            assert abs(scene.camera.location.y - initial.y -
                       (focus - scene.camera.data.dof.focus_distance)) < 1e-5
            scene.frame_set(1)
        original = scene_list[int(scene.name[:2]) - 7]
        assert scene.world == original.world
        assert any(o.name.endswith(' Upholstery') and o.name in original.objects for o in scene.objects)
    print('Verified', scene.name, len(cameras), 'cameras', scene.frame_end, 'frames', flush=True)

assert len(set(source_meshes.values())) == len(actors)
assert verified == 144, verified
print('Verified', verified, 'shot and character combinations', flush=True)

if len(scene_list) == 24:
    verify_performances(scene_list[12:], source_meshes, actors)

if '--' in sys.argv:
    folder = Path(sys.argv[sys.argv.index('--') + 1])
    targets = sys.argv[sys.argv.index('--') + 2:]
    full = '--full' in targets
    if full:
        targets.remove('--full')
    for target in targets:
        fields = target.split('-')
        patient = fields.pop(0) if len(fields) == 4 else None
        n, camera, time = fields
        scene = scene_list[int(n)-1]
        bpy.context.window.scene = scene
        if not patient:
            patient = scene.view_layers[0]['character_id']
        empty = patient == 'empty'
        layer = next(layer for layer in scene.view_layers if layer['character_id'] == (actors[0] if empty else patient))
        bpy.context.window.view_layer = layer
        for entry in scene.view_layers:
            entry.use = entry == layer
        scene.frame_set(int(time))
        if camera != 'active':
            scene.camera = next(o for o in scene.objects if o.type == 'CAMERA' and o.name.lower().endswith(camera))
        if not full:
            scene.cycles.samples = 4
            scene.render.resolution_percentage = 50
        scene.cycles.use_denoising = True
        scene.render.filepath = str(folder / (target + '.png'))
        with unoccupied(layer) if empty else nullcontext():
            bpy.ops.render.render(write_still=True, scene=scene.name, layer=layer.name)
