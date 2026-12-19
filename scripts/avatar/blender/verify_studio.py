"""Open the exported project with Blender in background mode before running."""
from pathlib import Path
import sys
import bpy
from bpy_extras.object_utils import world_to_camera_view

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
    for target in targets:
        n, camera, time = target.split('-')
        scene = scene_list[int(n)-1]
        bpy.context.window.scene = scene
        scene.camera = next(o for o in scene.objects if o.type == 'CAMERA' and o.name.lower().endswith(camera))
        scene.frame_set(int(time))
        scene.cycles.samples = 4
        scene.cycles.use_denoising = True
        scene.render.resolution_percentage = 50
        scene.render.filepath = str(folder / (target + '.png'))
        bpy.ops.render.render(write_still=True, scene=scene.name)
