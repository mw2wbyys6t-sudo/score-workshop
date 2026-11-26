import math
from pathlib import Path

import bpy


def reset_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete()
    for surface in list(bpy.data.materials):
        bpy.data.materials.remove(surface)
    for mesh in list(bpy.data.meshes):
        bpy.data.meshes.remove(mesh)
    for image in list(bpy.data.images):
        if image.users == 0:
            bpy.data.images.remove(image)


def material(name, color, roughness=0.4, metallic=0.0, coat=0.0):
    result = bpy.data.materials.new(name)
    result.use_nodes = True
    shader = result.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color, 1.0)
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = metallic
    if coat:
        shader.inputs["Coat Weight"].default_value = coat
    return result


def box(name, location, dimensions, surface, rotation=(0.0, 0.0, 0.0)):
    bpy.ops.mesh.primitive_cube_add(size=2, location=location, rotation=rotation)
    result = bpy.context.active_object
    result.name = name
    result.scale = tuple(dimension / 2 for dimension in dimensions)
    result.data.materials.append(surface)
    return result


def cylinder(name, location, radius, depth, surface, rotation=(0.0, 0.0, 0.0), vertices=32):
    bpy.ops.mesh.primitive_cylinder_add(radius=radius, depth=depth, location=location, rotation=rotation, vertices=vertices)
    result = bpy.context.active_object
    result.name = name
    result.data.materials.append(surface)
    return result


def cone(name, location, radius_top, radius_bottom, depth, surface, vertices=64):
    bpy.ops.mesh.primitive_cone_add(vertices=vertices, radius1=radius_top, radius2=radius_bottom, depth=depth, location=location)
    result = bpy.context.active_object
    result.name = name
    result.data.materials.append(surface)
    return result


def sphere(name, location, radius, surface, segments=24, rings=16):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=radius, location=location, segments=segments, ring_count=rings)
    result = bpy.context.active_object
    result.name = name
    result.data.materials.append(surface)
    return result


def torus(name, location, major_radius, minor_radius, surface, rotation=(0.0, 0.0, 0.0), major_segments=64, minor_segments=12):
    bpy.ops.mesh.primitive_torus_add(
        major_radius=major_radius,
        minor_radius=minor_radius,
        location=location,
        rotation=rotation,
        major_segments=major_segments,
        minor_segments=minor_segments,
    )
    result = bpy.context.active_object
    result.name = name
    result.data.materials.append(surface)
    return result


def outline_solid(name, points, thickness, bevel, surface):
    curve = bpy.data.curves.new(f"{name}_curve", "CURVE")
    curve.dimensions = "2D"
    curve.fill_mode = "BOTH"
    spline = curve.splines.new("BEZIER")
    spline.bezier_points.add(len(points) - 1)
    for point, (x, y, z) in zip(spline.bezier_points, points):
        point.co = (x, y, z)
        point.handle_left_type = "AUTO"
        point.handle_right_type = "AUTO"
    spline.use_cyclic_u = True
    body = bpy.data.objects.new(name, curve)
    bpy.context.collection.objects.link(body)
    bpy.context.view_layer.objects.active = body
    body.select_set(True)
    bpy.ops.object.convert(target="MESH")
    solidify = body.modifiers.new("solidify", "SOLIDIFY")
    solidify.thickness = thickness
    solidify.offset = -1
    bevel_modifier = body.modifiers.new("bevel", "BEVEL")
    bevel_modifier.width = bevel
    bevel_modifier.segments = 3
    body.data.materials.append(surface)
    return body


def export_glb(path):
    output = Path(path)
    output.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    bpy.ops.export_scene.gltf(filepath=str(output), export_format="GLB", export_apply=True, export_yup=True)
    print("EXPORTED", output)


def fret_position(fret, scale):
    return scale - scale / (2 ** (fret / 12))
