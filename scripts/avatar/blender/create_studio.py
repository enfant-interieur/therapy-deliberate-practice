"""Build an editable, packed Blender project from the web scene export.

Run from Blender's background process, using factory startup. All dimensions
are metres. The script never reads a learner session or contacts a service.
"""

import json
import math
from pathlib import Path
import sys

import bpy
from mathutils import Quaternion, Vector


def axes(v):
    return (v[0], -v[2], v[1])


def head_rotation(pitch, yaw, roll):
    # Three's intrinsic XYZ axes, expressed in Blender's Z-up convention.
    return (Quaternion((1, 0, 0), pitch) @ Quaternion((0, 0, 1), yaw)
            @ Quaternion((0, -1, 0), roll))


def groups(values, step):
    return [values[i:i + step] for i in range(0, len(values), step)]


def surface(name, texture=None, vertex_color=False, unlit=False, gain=1.0,
            roughness=0.72, cutout=False, contact=False, terrain=False):
    mat = bpy.data.materials.new(name)
    if bpy.app.version < (5, 0, 0):
        mat.use_nodes = True
    nodes = mat.node_tree.nodes
    nodes.clear()
    connect = mat.node_tree.links.new

    def node(kind, x, y):
        n = nodes.new('ShaderNode' + kind)
        n.location = (x, y)
        return n

    end = node('OutputMaterial', 740, 80)
    bsdf = node('BsdfPrincipled', 455, 80)
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Specular IOR Level'].default_value = 0.22
    connect(bsdf.outputs[0], end.inputs[0])
    color = None
    if texture:
        tex = node('TexImage', -770, 130)
        tex.image = texture
        tex.extension = 'EXTEND'
        nodes.active = tex
        color = tex.outputs['Color']
        if cutout:
            threshold = node('Math', -435, -300)
            threshold.operation = 'GREATER_THAN'
            threshold.inputs[1].default_value = 0.43
            connect(tex.outputs['Alpha'], threshold.inputs[0])
            connect(threshold.outputs[0], bsdf.inputs['Alpha'])
    if vertex_color:
        paint = node('VertexColor', -740, -110)
        paint.layer_name = 'Color'
        if color is not None:
            modulate = node('MixRGB', -370, 100)
            modulate.blend_type = 'MULTIPLY'
            modulate.inputs[0].default_value = 1
            connect(color, modulate.inputs[1])
            connect(paint.outputs[0], modulate.inputs[2])
            color = modulate.outputs[0]
        else:
            color = paint.outputs[0]
    if gain != 1 and color is not None:
        scale = node('VectorMath', -120, 100)
        scale.operation = 'SCALE'
        scale.inputs['Scale'].default_value = gain
        connect(color, scale.inputs[0])
        color = scale.outputs[0]
    if terrain:
        # Preserve the light in the environment plate while allowing shoes,
        # furniture and nearby grass to occlude the light reaching the ground.
        occlusion = node('AmbientOcclusion', -325, -90)
        occlusion.samples = 8
        occlusion.inputs['Distance'].default_value = 0.32
        connect(color, occlusion.inputs['Color'])
        color = occlusion.outputs['Color']
    if color is not None:
        if unlit:
            bsdf.inputs['Base Color'].default_value = (0, 0, 0, 1)
            bsdf.inputs['Specular IOR Level'].default_value = 0
            connect(color, bsdf.inputs['Emission Color'])
            bsdf.inputs['Emission Strength'].default_value = 1
        else:
            # Fine overlapping strands already carry the directional key in
            # the atlas. Keep their fill bright enough to avoid double shadows.
            if cutout:
                diffuse = node('VectorMath', 155, 290)
                diffuse.operation = 'SCALE'
                diffuse.inputs['Scale'].default_value = 0.23
                connect(color, diffuse.inputs[0])
                connect(diffuse.outputs[0], bsdf.inputs['Base Color'])
                bsdf.inputs['Specular IOR Level'].default_value = 0.09
            else:
                connect(color, bsdf.inputs['Base Color'])
            connect(color, bsdf.inputs['Emission Color'])
            bsdf.inputs['Emission Strength'].default_value = 0.81 if cutout else 0.067
    if contact:
        coords = node('TexCoord', -740, 0)
        radius = node('VectorMath', -485, 0)
        radius.operation = 'DISTANCE'
        radius.inputs[1].default_value = (0.5, 0.5, 0)
        connect(coords.outputs['UV'], radius.inputs[0])
        falloff = node('MapRange', -215, 0)
        falloff.interpolation_type = 'SMOOTHERSTEP'
        falloff.inputs['From Max'].default_value = 0.57
        falloff.inputs['To Min'].default_value = 0.92
        falloff.inputs['To Max'].default_value = 0
        connect(radius.outputs['Value'], falloff.inputs[0])
        connect(falloff.outputs[0], bsdf.inputs['Alpha'])
        bsdf.inputs['Base Color'].default_value = (0.003, 0.002, 0.001, 1)
        bsdf.inputs['Specular IOR Level'].default_value = 0
    return mat


def prepare_actor(objects, poses):
    materials = {}
    head = next(o for o in objects if o.name == 'Head')
    rest = (-0.014, -0.16, 0.156)
    assert head_rotation(*rest).rotation_difference(head.rotation_quaternion).angle < 0.001
    head.rotation_mode = 'QUATERNION'
    for obj in objects:
        if obj.type != 'MESH':
            continue
        src = obj.data.materials[0]
        mat_name = src.name.split('.')[0]
        if src not in materials:
            image = next((n.image for n in src.node_tree.nodes if n.type == 'TEX_IMAGE'), None)
            roughness = {'Knit': 0.94, 'Iris': 0.29, 'VioletLocks': 0.64}
            gain = {'Complexion': 0.88, 'Iris': 0.88, 'Enamel': 0.69, 'VioletLocks': 0.90}
            materials[src] = surface(
                'Studio | ' + src.name, image, bool(obj.data.color_attributes),
                mat_name in ('Enamel', 'Oral'), gain.get(mat_name, 1.0),
                roughness.get(mat_name, 0.73), mat_name == 'VioletLocks')
        obj.data.materials[0] = materials[src]
        if obj.name in ('Flyaways', 'FaceFramingLayers'):
            obj.visible_shadow = False
        if obj.data.shape_keys:
            keys = obj.data.shape_keys.key_blocks
            if obj.name == 'Face':
                assert len(keys) == 35 and 'viseme_TH' in keys
            for k in list(keys)[1:]:
                for frame, pose in enumerate(poses, 1):
                    value = pose['weights'].get(k.name, pose['posture'].get(k.name))
                    assert value is not None, k.name
                    if obj.name == 'Incisors' and k.name == 'jawOpen':
                        value += pose['lowerJaw']
                    k.value = value
                    k.keyframe_insert('value', frame=frame, group=k.name)
    for frame, pose in enumerate(poses, 1):
        head.location = axes(pose['joint'])
        head.rotation_quaternion = head_rotation(
            rest[0] + pose['pitch'], rest[1] + pose['yaw'], rest[2] + pose['roll'])
        head.keyframe_insert('location', frame=frame, group='Neck')
        head.keyframe_insert('rotation_quaternion', frame=frame, group='Neck')


def object_in(scene, name, data):
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    return obj


def set_piece(scene, info, part, images, observer=None, optics=None):
    # Use the full-aperture original for authoring when it is supplied.
    # The web seat atlas only contains a crop within this image.
    kind = part['name']
    name = scene.name + ' | ' + ((observer + ' ') if observer else '') + kind
    mesh = bpy.data.meshes.new(name)
    points = [axes(p) for p in groups(part['vertices'], 3)]
    mesh.from_pydata(points, [], groups(part['faces'], 3))
    mesh.update()
    if part['uv']:
        uv_layer = mesh.uv_layers.new(name='UVMap')
        uv = groups(part['uv'], 2)
        if optics and kind == 'Upholstery':
            rect = optics['seating'][info['physical']]
            uv = [((rect['left'] + u * rect['width']) / optics['width'],
                   1 - (rect['top'] + (1 - v) * rect['height']) / optics['height'])
                  for u, v in uv]
        for loop in mesh.loops:
            uv_layer.data[loop.index].uv = uv[loop.vertex_index]
    if part['color']:
        colors = mesh.color_attributes.new(name='Color', type='FLOAT_COLOR', domain='POINT')
        for index, c in enumerate(groups(part['color'], 3)):
            colors.data[index].color = (*c, 1.0)
    obj = object_in(scene, name, mesh)
    if observer:
        image = bpy.data.images.load(str(images / (observer + '.png')), check_existing=True)
        material = surface(name, image, True, cutout=True)
        obj.visible_shadow = False
        for polygon in mesh.polygons:
            polygon.use_smooth = True
    elif kind == 'Upholstery':
        suffix = '.png' if optics else '-seat.webp'
        image = bpy.data.images.load(str(images / (info['physical'] + suffix)), check_existing=True)
        material = surface(name, image, True, roughness=0.87)
        for polygon in mesh.polygons:
            polygon.use_smooth = True
    elif kind == 'Landscape':
        suffix = '-clean.png' if optics else '.webp'
        image = bpy.data.images.load(str(images / (info['physical'] + suffix)), check_existing=True)
        material = surface(name, image, unlit=True, terrain=True)
        obj.visible_shadow = obj.visible_diffuse = obj.visible_glossy = False
    elif kind == 'Grass':
        material = surface(name, vertex_color=True, unlit=True)
    elif kind == 'Contact':
        material = surface(name, contact=True)
        obj.visible_shadow = False
    else:
        raise ValueError(kind)
    if optics and kind in ('Landscape', 'Upholstery'):
        assert tuple(image.size) == (optics['width'], optics['height']), image.name
    mesh.materials.append(material)
    return obj


def set_light(scene, light):
    scene.world = bpy.data.worlds.new(scene.name + ' | Sky')
    if bpy.app.version < (5, 0, 0):
        scene.world.use_nodes = True
    background = scene.world.node_tree.nodes.get('Background')
    background.inputs['Color'].default_value = (*light['sky'], 1)
    background.inputs['Strength'].default_value = light['brightness'] / math.pi
    for name, position, color, power, softness in [
        ('Window', (-3.8, 4.87, 1.65), light['key'], light['strength'], 0.24),
        ('Rim', (-3.2, 1.62, -3.51), light['rim'], light['edge'], 0.29)
    ]:
        data = bpy.data.lights.new(name, 'SUN')
        data.color = color
        data.energy = power
        data.angle = softness
        lamp = object_in(scene, name, data)
        lamp.location = axes(position)
        lamp.rotation_euler = (-lamp.location).to_track_quat('-Z', 'Y').to_euler()


def cameras(scene, info, lens, dialogue):
    for shot in info['shots']:
        if (shot['view'] == 'dialogue') != dialogue:
            continue
        name = scene.name + ' | ' + shot['view'].title()
        data = bpy.data.cameras.new(name)
        cam = object_in(scene, name, data)
        data.sensor_fit = 'HORIZONTAL'
        data.sensor_width = 36
        data.lens = data.sensor_width * lens['focal'] / shot['w']
        data.shift_x = (shot['centerX'] - lens['width'] / 2) / shot['w']
        data.shift_y = (lens['horizon'] - shot['centerY']) / shot['w']
        data.clip_start, data.clip_end = 0.04, 28
        data.dof.use_dof = True
        data.dof.focus_distance = lens['distance'] - info['position'][2] - 0.071
        two_shot = info['id'] == 'ritual' or shot['view'] == 'dialogue'
        data.dof.aperture_fstop = 1.6 if two_shot else {'wide': 5.6, 'medium': 4.5, 'close': 4.0}[shot['view']]
        data.dof.aperture_blades = 9
        data.passepartout_alpha = 1.0
        cam.location = axes((lens['left'], lens['eye'], lens['distance']))
        cam.rotation_euler = (math.pi / 2, 0, 0)
        if dialogue:
            start_x, start_y = data.shift_x, data.shift_y
            for frame, slide in enumerate(info['dolly'], 1):
                cam.location = axes((lens['left'] + slide['dx'], lens['eye'] + slide['dy'],
                                     lens['distance'] - slide['push']))
                data.shift_x = start_x + slide['shiftX'] / shot['w']
                data.shift_y = start_y - slide['shiftY'] / shot['w']
                data.dof.focus_distance = slide['depth']
                cam.keyframe_insert('location', frame=frame, group='Dolly')
                data.keyframe_insert('shift_x', frame=frame, group='Reframe')
                data.keyframe_insert('shift_y', frame=frame, group='Reframe')
                data.dof.keyframe_insert('focus_distance', frame=frame, group='Focus')
        if dialogue or shot['view'] == 'wide':
            scene.camera = cam


def seated_listener(scene, data, setting, count, references, dialogue):
    name = 'forest-listener' if setting['id'] == 'ritual' else 'therapist'
    pivot = Vector(axes(data['pivot']))
    listener = object_in(scene, scene.name + ' | Listener', None)
    listener.location.x = 0.078 if dialogue else 0.0
    for part in data['listeners'][name]:
        obj = set_piece(scene, setting, part, references, name)
        obj.parent = listener
        if part['name'] == 'Head':
            for v in obj.data.vertices:
                v.co -= pivot
            obj.location = pivot
            for frame in range(1, count + 1):
                t = ((frame - 1) / data['fps']) % 13.2
                obj.rotation_euler.x = 0.007 * math.sin(1.42 * t) - 0.029 * math.exp(-(((t - 4.9) / 0.27) ** 2))
                obj.rotation_euler.z = 0.014 * math.sin(t * 0.95)
                obj.keyframe_insert('rotation_euler', frame=frame, group='Listening')


def main():
    source, output, *plates = [Path(v).resolve() for v in sys.argv[sys.argv.index('--') + 1:]]
    assert len(plates) <= 1, 'Expected assets folder, output file and optionally original plates'
    data = json.loads((source / 'sets.json').read_text(encoding='utf-8'))
    images = plates[0] if plates else Path(__file__).resolve().parents[3] / 'apps/web/public/avatars/scenes'
    optics = data['lens'] if plates else None
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(source / 'Violet.glb'))
    first = bpy.context.scene
    actor = list(first.objects)
    prepare_actor(actor, data['poses'])
    parents = {obj: obj.parent for obj in actor}
    names = ['Consulting room', 'Cedar grove', 'Shaman', 'Lakeside bench', 'Oak tree', 'Meadow']
    # Dialogue has a separate scene with the same set, lighting and linked
    # performance. This works when the file is opened with auto-execution
    # disabled and when rendering several shots from the command line.
    sets = {}
    setups = [(i, setting, dialogue) for dialogue in (False, True)
              for i, setting in enumerate(data['sets'])]
    for index, (i, setting, dialogue) in enumerate(setups):
        scene = bpy.data.scenes.new(names[i]) if index else first
        scene.name = f'{index + 1:02} {names[i]}' + (' | Dialogue' if dialogue else '')
        copies = {o: (o.copy() if index else o) for o in actor}
        for obj, clone in copies.items():
            if index:
                scene.collection.objects.link(clone)
                clone.parent = copies.get(parents[obj])
            if obj.name == 'VioletPortrait':
                clone.scale = (setting['scale'],) * 3
                clone.location = axes(setting['position'])
        if dialogue:
            world, pieces = sets[i]
            scene.world = world
            for obj in pieces:
                scene.collection.objects.link(obj)
        else:
            pieces = [set_piece(scene, setting, part, images, optics=optics) for part in setting['meshes']]
            set_light(scene, setting['light'])
            pieces.extend(o for o in scene.objects if o.type == 'LIGHT')
            sets[i] = (scene.world, pieces)
        cameras(scene, setting, data['lens'], dialogue)
        two_shot = dialogue or setting['id'] == 'ritual'
        if two_shot:
            refs = Path(__file__).resolve().parents[1] / 'reference'
            seated_listener(scene, data, setting, len(data['poses']), refs, dialogue)
        head = copies[next(o for o in actor if o.name == 'Head')]
        head.rotation_mode = 'QUATERNION'
        # Use a separate parent so all copies retain the linked head action.
        attention = object_in(scene, 'Look toward listener', None)
        attention.parent = head.parent
        head.parent = attention
        attention.rotation_euler.z = -0.076 if two_shot else 0.0
        scene.view_settings.view_transform = 'Standard'
        scene.render.engine = 'CYCLES'
        scene.cycles.samples = 32
        scene.cycles.use_denoising = True
        scene.cycles.max_bounces = 2
        scene.render.resolution_x, scene.render.resolution_y = 1920, 1080
        scene.render.resolution_percentage = 100
        scene.render.fps = data['fps']
        scene.render.use_sequencer = False
        scene.frame_start = 1
        scene.frame_end = max(1, len(data['poses']))
        if data['poses'] and (source / 'example.wav').exists():
            editor = scene.sequence_editor_create()
            editor.strips.new_sound('Synthetic example', str(source / 'example.wav'), 1, 1)
        scene.frame_set(1)
        print(scene.name, len(scene.objects), scene.frame_end, flush=True)
    bpy.context.window.scene = first
    bpy.ops.object.select_all(action='DESELECT')
    for area in bpy.context.screen.areas:
        if area.type == 'VIEW_3D':
            space = area.spaces.active
            space.region_3d.view_perspective = 'CAMERA'
            space.region_3d.view_camera_zoom = 13
            space.overlay.show_overlays = False
            space.shading.type = 'MATERIAL'
            space.shading.use_scene_world = space.shading.use_scene_lights = True
    bpy.context.preferences.filepaths.save_version = 0
    bpy.context.preferences.filepaths.file_preview_type = 'NONE'
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=str(output), compress=True)


if __name__ == '__main__':
    main()
