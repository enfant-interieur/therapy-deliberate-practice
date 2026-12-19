"""Open the exported project with Blender in background mode before running."""
from pathlib import Path
import sys
import bpy
import bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from bpy_extras.object_utils import world_to_camera_view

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


def verify_fit(scene, root):
    upholstery = next(o for o in scene.objects if o.name.endswith(' | Upholstery'))
    solid(upholstery)
    seat = world_tree(upholstery)
    hips = [world_tree(next(o for o in scene.objects if o.name.startswith(part)))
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
    print('Seat fit', scene.name, support, 'contacts', round(1000 * depth, 2), 'mm max', flush=True)


scene_list = list(bpy.data.scenes)
assert len(scene_list) == 12
assert all(image.packed_file for image in bpy.data.images if image.type == 'IMAGE' and image.source == 'FILE')
assert all(sound.packed_file for sound in bpy.data.sounds)
for scene in scene_list:
    bpy.context.window.scene = scene
    scene.frame_set(1)
    bpy.context.view_layer.update()
    cameras = [obj for obj in scene.objects if obj.type == 'CAMERA']
    dialogue = scene.name.endswith(' | Dialogue')
    assert len(cameras) == (1 if dialogue else 3)
    assert scene.camera.name.endswith('Dialogue' if dialogue else 'Wide')
    shoes = next(obj for obj in scene.objects if obj.name.startswith('LacedShoes'))
    if scene == scene_list[0]:
        for part in ('LacedShoes', 'SeatedDenim', 'CardiganAndTorso', 'HandsAndFingers', 'BentSleeves'):
            solid(next(obj for obj in scene.objects if obj.name == part))
    if not dialogue:
        verify_fit(scene, shoes.parent)
    foot = [shoes.matrix_world @ p.co for p in shoes.data.vertices]
    assert abs(min(p.z for p in foot) + 1.027) < 1e-4
    if not dialogue:
        assert all(0.0 < world_to_camera_view(scene, scene.camera, p).y < 1.0 for p in foot)
    head = next(o for o in scene.objects if o.name.startswith('Head'))
    assert head.parent.parent == shoes.parent
    before = head.matrix_world.translation.copy()
    face = next(o for o in scene.objects if o.name.startswith('Face.0') or o.name == 'Face')
    assert len(face.data.shape_keys.key_blocks) == 35
    if scene.frame_end > 1:
        scene.frame_set(min(55, scene.frame_end))
        assert (head.matrix_world.translation - before).length > 0.0005
        assert max(k.value for k in face.data.shape_keys.key_blocks) > 0
    scene.frame_set(1)
    guide = next((o for o in scene.objects if o.name.endswith(' Clothing')), None)
    assert (guide is not None) == (dialogue or 'Shaman' in scene.name), scene.name
    if guide:
        for component in guide.parent.children:
            solid(component)
        assert not (guide.hide_render or guide.hide_viewport)
        assert head.parent.rotation_euler.z < -0.07
        assert abs(guide.parent.location.x - (0.078 if dialogue else 0.0)) < 0.00001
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
        assert any(o == face or o.data == face.data for o in original.objects)
        assert any(o.name.endswith(' Upholstery') and o.name in original.objects for o in scene.objects)
    print('Verified', scene.name, len(cameras), 'cameras', scene.frame_end, 'frames', flush=True)

if '--' in sys.argv:
    folder = Path(sys.argv[sys.argv.index('--') + 1])
    targets = sys.argv[sys.argv.index('--') + 2:]
    full = '--full' in targets
    if full:
        targets.remove('--full')
    for target in targets:
        n, camera, time = target.split('-')
        scene = scene_list[int(n)-1]
        bpy.context.window.scene = scene
        scene.camera = next(o for o in scene.objects if o.type == 'CAMERA' and o.name.lower().endswith(camera))
        scene.frame_set(int(time))
        if not full:
            scene.cycles.samples = 4
            scene.render.resolution_percentage = 50
        scene.cycles.use_denoising = True
        scene.render.filepath = str(folder / (target + '.png'))
        bpy.ops.render.render(write_still=True, scene=scene.name)
