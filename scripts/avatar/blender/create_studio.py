"""Build an editable, packed Blender project from the web scene export.

Run from Blender's background process, using factory startup. All dimensions
are metres. The script never reads a learner session or contacts a service.
"""

import hashlib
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
            roughness=0.72, cutout=0, contact=False, terrain=False,
            tissue=None, portrait=None):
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
            threshold.inputs[1].default_value = float(cutout)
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
    if tissue == 'KnitCollar':
        # The GLB carries a second, blended projection for the exposed neck.
        attr = node('Attribute', -1240, -490)
        attr.attribute_name = '_NECK'
        split = node('SeparateXYZ', -1040, -490)
        connect(attr.outputs['Vector'], split.inputs[0])
        vertical = node('Math', -850, -510)
        vertical.operation = 'SUBTRACT'
        vertical.inputs[0].default_value = 1.0
        connect(split.outputs['Y'], vertical.inputs[1])
        uv = node('CombineXYZ', -660, -440)
        connect(split.outputs['X'], uv.inputs['X'])
        connect(vertical.outputs[0], uv.inputs['Y'])
        neck = node('TexImage', -471, -400)
        neck.image = portrait
        neck.extension = 'EXTEND'
        connect(uv.outputs[0], neck.inputs['Vector'])
        weight = node('MapRange', -233, -358)
        weight.interpolation_type = 'SMOOTHSTEP'
        weight.inputs['To Max'].default_value = 0.92
        connect(split.outputs['Z'], weight.inputs[0])
        mix = node('MixRGB', 18, -200)
        connect(weight.outputs[0], mix.inputs[0])
        connect(color, mix.inputs[1])
        connect(neck.outputs[0], mix.inputs[2])
        color = mix.outputs[0]
    if gain != 1 and color is not None:
        scale = node('VectorMath', -120, 100)
        scale.operation = 'SCALE'
        scale.inputs['Scale'].default_value = gain
        connect(color, scale.inputs[0])
        color = scale.outputs[0]
    if tissue == 'Complexion':
        # Work in metres. Prevent blue or green light travelling as far as
        # red in the dermis. The lip and oil masks travel with the skin.
        bsdf.inputs['Subsurface Weight'].default_value = 0.17
        bsdf.inputs['Subsurface Scale'].default_value = 0.0018
        bsdf.inputs['Subsurface Radius'].default_value = (1, 0.52, 0.24)
        bsdf.subsurface_method = 'RANDOM_WALK_SKIN'
        bsdf.inputs['Subsurface IOR'].default_value = 1.4
        bsdf.inputs['Specular IOR Level'].default_value = 0.34
        masks = node('VertexColor', -740, -495)
        masks.layer_name = '_SURFACE'
        parts = node('SeparateColor', -530, -475)
        connect(masks.outputs['Color'], parts.inputs[0])
        lip = node('Math', -325, -475)
        lip.operation = 'MULTIPLY_ADD'
        lip.inputs[1].default_value = -0.233
        lip.inputs[2].default_value = 0.66
        connect(parts.outputs[0], lip.inputs[0])
        oil = node('Math', -100, -494)
        oil.operation = 'MULTIPLY_ADD'
        oil.inputs[1].default_value = -0.14
        connect(parts.outputs[1], oil.inputs[0])
        connect(lip.outputs[0], oil.inputs[2])
        connect(oil.outputs[0], bsdf.inputs['Roughness'])
        # The fourth channel also identifies the tapered individual lashes.
        lash = node('MapRange', -128, -135)
        lash.interpolation_type = 'SMOOTHSTEP'
        lash.inputs['From Min'].default_value = 0.55
        lash.inputs['From Max'].default_value = 0.95
        lash.inputs['To Min'].default_value = 1
        lash.inputs['To Max'].default_value = 0.26
        connect(masks.outputs['Alpha'], lash.inputs[0])
        tint = node('VectorMath', 113, 54)
        tint.operation = 'SCALE'
        connect(lash.outputs[0], tint.inputs['Scale'])
        connect(color, tint.inputs[0])
        color = tint.outputs[0]
    elif tissue == 'Iris':
        bsdf.inputs['Coat Weight'].default_value = 0.34
        bsdf.inputs['Coat IOR'].default_value = 1.376
        bsdf.inputs['Coat Roughness'].default_value = 0.13
    elif tissue == 'Hair':
        bsdf.inputs['Anisotropic'].default_value = 0.55
        bsdf.inputs['Anisotropic Rotation'].default_value = 0.25
        tangent = node('Tangent', -115, -436)
        tangent.direction_type = 'UV_MAP'
        connect(tangent.outputs[0], bsdf.inputs['Tangent'])
    elif tissue in ('Knit', 'KnitCollar'):
        bsdf.inputs['Sheen Weight'].default_value = 0.067
        bsdf.inputs['Sheen Roughness'].default_value = 0.68
    elif tissue == 'Fingers':
        bsdf.inputs['Subsurface Weight'].default_value = 0.095
        bsdf.inputs['Subsurface Radius'].default_value = (1, 0.52, 0.24)
        bsdf.inputs['Subsurface Scale'].default_value = 0.0016

    if tissue in ('Complexion', 'Knit', 'KnitCollar', 'Fingers', 'Leather') and texture:
        # Texture relief is intentionally limited to a fraction of a millimetre.
        bump = node('Bump', 162, -682)
        bump.inputs['Distance'].default_value = 0.00016 if tissue == 'Complexion' else 0.00036
        bump.inputs['Strength'].default_value = 0.23
        connect(tex.outputs['Color'], bump.inputs['Height'])
        connect(bump.outputs['Normal'], bsdf.inputs['Normal'])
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


def prepare_actor(objects, person):
    """Build one reusable performance and tag parts before linking the sets."""
    materials = {}
    for obj in objects:
        obj['part'] = obj.name.split('.')[0]
        obj['character_id'] = person['id']
        obj.name = person['name'] + ' | ' + obj['part']
    head = next(o for o in objects if o['part'] == 'Head')
    root = next(o for o in objects if o['part'] == 'PatientPortrait')
    assert root['patient'] == person['id']
    rest = tuple(head['restEuler'])
    head['restLocation'] = list(head.location)
    head.rotation_mode = 'QUATERNION'
    assert head_rotation(*rest).rotation_difference(head.rotation_quaternion).angle < 0.001

    def image_for(src):
        return next((n.image for n in src.node_tree.nodes if n.type == 'TEX_IMAGE'), None)

    face = next(o for o in objects if o['part'] == 'Face')
    portrait = image_for(face.data.materials[0])
    assert portrait is not None and '_SURFACE' in face.data.color_attributes
    for obj in objects:
        if obj.type != 'MESH':
            continue
        src = obj.data.materials[0]
        mat_name = src.name.split('.')[0]
        part = obj['part']
        tissue = {'HandsAndFingers': 'Fingers', 'LacedShoes': 'Leather'}.get(part, mat_name)
        key = (src, tissue)
        if key not in materials:
            roughness = {'Knit': 0.92, 'KnitCollar': 0.88, 'Leather': 0.62,
                         'Fingers': 0.67, 'Iris': 0.29, 'Hair': 0.61}
            gain = {'Complexion': 0.88, 'Iris': 0.88, 'Enamel': 0.69, 'Hair': 0.90}
            cutout = 0.43 if person['id'] == 'violet' else 0.245
            materials[key] = surface(
                person['name'] + ' | ' + tissue, image_for(src), 'Color' in obj.data.color_attributes,
                mat_name in ('Enamel', 'Oral'), gain.get(tissue, 1.0),
                roughness.get(tissue, 0.73), cutout if mat_name == 'Hair' else 0,
                tissue=tissue, portrait=portrait)
        obj.data.materials[0] = materials[key]
        if part in ('Flyaways', 'FaceFramingLayers', 'TempleLayers'):
            obj.visible_shadow = False
    animate_actor(objects, person['poses'])


def animate_actor(objects, poses):
    head = next(o for o in objects if o['part'] == 'Head')
    origin = Vector(head['restLocation'])
    rest = tuple(head['restEuler'])
    for obj in objects:
        if obj.type == 'MESH' and obj.data.shape_keys:
            part = obj['part']
            keys = obj.data.shape_keys.key_blocks
            if part == 'Face':
                assert len(keys) == 35 and 'viseme_TH' in keys
            for k in list(keys)[1:]:
                for frame, pose in enumerate(poses, 1):
                    value = pose['weights'].get(k.name, pose['posture'].get(k.name))
                    assert value is not None, k.name
                    if part == 'Incisors' and k.name == 'jawOpen':
                        value += pose['lowerJaw']
                    k.value = value
                    k.keyframe_insert('value', frame=frame, group=k.name)
    for frame, pose in enumerate(poses, 1):
        head.location = origin + Vector(axes(pose['joint']))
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
        material = surface(name, image, True, cutout=0.43)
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


def set_light(scene, light, radiance):
    scene.world = bpy.data.worlds.new(scene.name + ' | Sky')
    if bpy.app.version < (5, 0, 0):
        scene.world.use_nodes = True
    background = scene.world.node_tree.nodes.get('Background')
    tree = scene.world.node_tree
    environment = tree.nodes.new('ShaderNodeTexEnvironment')
    environment.location = (-425, 260)
    environment.label = 'Diffuse environment'
    environment.image = bpy.data.images.load(str(radiance), check_existing=True)
    assert tuple(environment.image.size) == (128, 64) and environment.image.is_float
    tree.links.new(environment.outputs['Color'], background.inputs['Color'])
    background.inputs['Strength'].default_value = 1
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
        name = scene.name if dialogue else scene.name + ' | ' + shot['view'].title()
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


def import_cast(source, people, scene):
    actors = []
    for person in people:
        previous = set(scene.objects)
        result = bpy.ops.import_scene.gltf(filepath=str(source / (person['id'] + '.glb')))
        assert 'FINISHED' in result
        objects = [obj for obj in scene.objects if obj not in previous]
        prepare_actor(objects, person)
        parents = {obj: obj.parent for obj in objects}
        actors.append((person, parents))
    return actors


def independent_performance(objects, take):
    # Isolate animated shape keys and the head action. Static geometry,
    # materials and textures can still be shared with the comparison layer.
    for obj in objects:
        obj.name = scene_label(take) + ' | ' + obj['part']
        obj.animation_data_clear()
        if obj.type == 'MESH' and obj.data.shape_keys:
            original = obj.data.shape_keys
            obj.data = obj.data.copy()
            assert obj.data.shape_keys != original
            obj.data.shape_keys.animation_data_clear()
    animate_actor(objects, take['poses'])


def scene_label(take):
    return take['name'] + ' ' + take['language'].upper()


def eye_line_group(gaze):
    # Add the gaze part of the web pose after the linked shape keys.
    # Each camera can opt in without forking the facial animation action.
    group = bpy.data.node_groups.new('Look at listener', 'GeometryNodeTree')
    group.interface.new_socket(name='Geometry', in_out='INPUT', socket_type='NodeSocketGeometry')
    strength = group.interface.new_socket(name='Amount', in_out='INPUT', socket_type='NodeSocketFloat')
    strength.default_value, strength.min_value, strength.max_value = gaze, 0, 1
    group.interface.new_socket(name='Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry')
    source = group.nodes.new('NodeGroupInput')
    source.location = (-540, 180)
    delta = group.nodes.new('GeometryNodeInputNamedAttribute')
    delta.location = (-540, -40)
    delta.data_type = 'FLOAT_VECTOR'
    delta.inputs['Name'].default_value = 'TowardListener'
    scale = group.nodes.new('ShaderNodeVectorMath')
    scale.location = (-260, -80)
    scale.operation = 'SCALE'
    move = group.nodes.new('GeometryNodeSetPosition')
    move.location = (-20, 180)
    output = group.nodes.new('NodeGroupOutput')
    output.location = (200, 180)
    group.links.new(delta.outputs['Attribute'], scale.inputs[0])
    group.links.new(source.outputs['Amount'], scale.inputs['Scale'])
    group.links.new(scale.outputs[0], move.inputs['Offset'])
    group.links.new(source.outputs['Geometry'], move.inputs['Geometry'])
    group.links.new(move.outputs['Geometry'], output.inputs['Geometry'])
    return group


def eye_line(obj, group):
    if obj.type != 'MESH' or obj['part'] not in ('Face', 'EyeLeft', 'EyeRight'):
        return
    mesh = obj.data
    if 'TowardListener' not in mesh.attributes:
        keys = mesh.shape_keys.key_blocks
        targets = [k for k in keys if k.name in ('eyeLookInLeft', 'eyeLookOutRight')]
        assert len(targets) == (2 if obj['part'] == 'Face' else 1)
        direction = mesh.attributes.new('TowardListener', 'FLOAT_VECTOR', 'POINT')
        for i, v in enumerate(keys[0].data):
            direction.data[i].vector = sum((k.data[i].co - v.co for k in targets), Vector())
    obj.modifiers.new(name='Eye line', type='NODES').node_group = group


def cast_layers(scene, actors, index, setting, accompanied, turn, eye_group, take=None):
    # A view layer excludes five collections. The set and foreground remain
    # linked and the head actions and expression meshes are shared across sets.
    collections = []
    for person, parents in actors:
        label = person['name']
        group = bpy.data.collections.new(scene.name[:2] + ' | ' + label)
        scene.collection.children.link(group)
        collections.append(group)
        copies = {o: (o.copy() if index else o) for o in parents}
        for obj, clone in copies.items():
            if not index:
                for parent in list(obj.users_collection):
                    parent.objects.unlink(obj)
            group.objects.link(clone)
            clone.parent = copies.get(parents[obj])
            if obj['part'] == 'PatientPortrait':
                clone.scale = (setting['scale'],) * 3
                clone.location = axes(setting['position'])
        if take:
            assert index and len(actors) == 1 and take['id'] == person['id']
            independent_performance(copies.values(), take)
        head = next(o for o in copies.values() if o['part'] == 'Head')
        attention = bpy.data.objects.new(label + ' | Eye line', None)
        group.objects.link(attention)
        attention.parent = head.parent
        head.parent = attention
        if accompanied:
            attention.rotation_euler.z = turn['yaw']
            for obj in copies.values():
                eye_line(obj, eye_group)
    for i, (person, _) in enumerate(actors):
        layer = scene.view_layers.new(person['name']) if i else scene.view_layers[0]
        layer.name = person['name']
        layer['character_id'] = person['id']
        for j, group in enumerate(collections):
            layer.layer_collection.children[group.name].exclude = j != i
    scene.render.use_single_layer = True


def performance_setup(scene, take, source, dialogue):
    assert take['file'] == take['id'] + '-' + take['language'] + '.wav'
    path = source / 'performances' / take['file']
    assert hashlib.sha256(path.read_bytes()).hexdigest() == take['sha256']
    scene['line'] = take['text']
    scene['language'] = take['language']
    scene['room'] = take['room']
    scene['character'] = take['id']
    scene['audio_sha256'] = take['sha256']
    audio = scene.sequence_editor_create().strips.new_sound(scene_label(take), str(path), 1, 1)
    assert abs(audio.duration - len(take['poses'])) <= 1
    if not dialogue:
        # A bound camera cut stays editable in the Timeline after reopening.
        scene.timeline_markers.new('Full body', frame=1).camera = scene.camera
        name = take['shot'].title()
        camera = next(obj for obj in scene.objects if obj.type == 'CAMERA' and obj.name.endswith(name))
        scene.timeline_markers.new(name, frame=take['cut']).camera = camera


def main():
    source, output, *plates = [Path(v).resolve() for v in sys.argv[sys.argv.index('--') + 1:]]
    assert len(plates) <= 1, 'Expected assets folder, output file and optionally original plates'
    data = json.loads((source / 'sets.json').read_text(encoding='utf-8'))
    images = plates[0] if plates else Path(__file__).resolve().parents[3] / 'apps/web/public/avatars/scenes'
    optics = data['lens'] if plates else None
    bpy.ops.wm.read_factory_settings(use_empty=True)
    first = bpy.context.scene
    cast = data['cast']
    actors = import_cast(source, cast, first)
    frames = len(cast[0]['poses'])
    assert all(len(person['poses']) == frames for person in cast)
    names = ['Consulting room', 'Cedar grove', 'Shaman', 'Lakeside bench', 'Oak tree', 'Meadow']
    # Dialogue has a separate scene with the same set, lighting and linked
    # performance. This works when the file is opened with auto-execution
    # disabled and when rendering several shots from the command line.
    sets = {}
    turn = data['listenerTurn']
    eye_group = eye_line_group(turn['gaze'])
    setups = [(i, dialogue, None) for dialogue in (False, True) for i in range(len(names))]
    for take in data.get('performances', []):
        i = next(i for i, info in enumerate(data['sets']) if info['id'] == take['room'])
        setups.append((i, take['shot'] == 'dialogue', take))
    for index, (i, dialogue, take) in enumerate(setups):
        setting = data['sets'][i]
        selected = actors
        label = names[i]
        if take:
            frames = len(take['poses'])
            selected = [actor for actor in actors if actor[0]['id'] == take['id']]
            label = scene_label(take) + ' | ' + label
        scene = bpy.data.scenes.new(names[i]) if index else first
        scene.name = f'{index + 1:02} {label}' + (' | Dialogue' if dialogue else '')
        # New scenes allocate their first layer collection on activation.
        bpy.context.window.scene = scene
        two_shot = dialogue or setting['id'] == 'ritual'
        cast_layers(scene, selected, index, setting, two_shot, turn, eye_group, take)
        if i in sets:
            world, pieces = sets[i]
            scene.world = world
            for obj in pieces:
                scene.collection.objects.link(obj)
        else:
            pieces = [set_piece(scene, setting, part, images, optics=optics) for part in setting['meshes']]
            set_light(scene, setting['light'], source / (setting['id'] + '-light.hdr'))
            pieces.extend(o for o in scene.objects if o.type == 'LIGHT')
            sets[i] = (scene.world, pieces)
        cameras(scene, setting, data['lens'], dialogue)
        if two_shot:
            refs = Path(__file__).resolve().parents[1] / 'reference'
            seated_listener(scene, data, setting, frames, refs, dialogue)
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
        scene.frame_end = max(1, frames)
        scene.sync_mode = 'AUDIO_SYNC'
        scene.use_audio_scrub = True
        if take:
            performance_setup(scene, take, source, dialogue)
        elif frames and (source / 'example.wav').exists():
            editor = scene.sequence_editor_create()
            editor.strips.new_sound('Synthetic example', str(source / 'example.wav'), 1, 1)
        scene.frame_set(1)
        print(scene.name, len(scene.objects), scene.frame_end, flush=True)
    bpy.context.window.scene = first
    bpy.context.window.view_layer = first.view_layers[0]
    guide = bpy.data.texts.new('Studio guide')
    guide.write(
        'Select a location from the Scene menu, then select the speaker in View Layer.\n'
        'Scenes 01 to 06 have Wide, Medium and Close cameras. Scenes 07 to 12 open in Dialogue.\n')
    if (source / 'example.wav').exists() and cast[0]['poses']:
        guide.write('In these comparison scenes the layers use the same audio with separate movement.\n')
    if data.get('performances'):
        guide.write(
            'Scenes 13 to 24 have individual English and French voices. Select a scene to change the take.\n'
            'Solo shots cut to a closer camera at the second marker. Dialogue uses a single moving lens.\n'
            'The script for each take is in the scene’s custom properties under line.\n')
    guide.write(
        'Use Rendered mode for Cycles lighting and depth of field. F12 renders the active layer.\n'
        'Play or scrub the timeline to see the performance.\n'
        'For a command-line render select a layer explicitly. Verification examples are in scripts/avatar/README.md.\n')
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
