import json
import math
import re
import sys
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
MODELS = ROOT / "web" / "public" / "models"

REQUIRED = {
    "bass": [
        "Body",
        "Neck",
        "Fretboard",
        "Nut",
        "Bridge",
        "Saddle",
        "NeckPickup",
        "BridgePickup",
        "Headstock",
        *[f"string_{index}" for index in range(4)],
        *[f"fret_{fret}" for fret in range(1, 25)],
        "marker_3",
        "marker_5",
        "marker_7",
        "marker_9",
        "marker_12a",
        "marker_12b",
        "marker_15",
        "marker_17",
        "marker_19",
        "marker_21",
        "marker_24a",
        "marker_24b",
    ],
    "drums": [
        "pad_kick",
        "pad_snare",
        "pad_tom_22",
        "pad_tom_18",
        "pad_tom_15",
        "pad_tom_14",
        "cymbal_hi_hat",
        "cymbal_ride",
        "cymbal_crash",
        "stool_seat",
        "pedal_board",
    ],
}


def validate(name):
    path = MODELS / ("bass.glb" if name == "bass" else "drum_kit.glb")
    errors = []
    if not path.is_file():
        return {"model": name, "path": str(path), "errors": ["missing GLB"]}

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(path))
    bpy.context.view_layer.update()
    objects = {obj.name: obj for obj in bpy.context.scene.objects}
    meshes = [obj for obj in objects.values() if obj.type == "MESH"]

    for node in REQUIRED[name]:
        if node not in objects:
            errors.append(f"missing node: {node}")
        elif objects[node].type != "MESH":
            errors.append(f"required node is not a mesh: {node}")

    for mesh in meshes:
        if not mesh.data.materials:
            errors.append(f"mesh without material: {mesh.name}")
            continue
        for surface in mesh.data.materials:
            if not surface or not surface.use_nodes:
                errors.append(f"non-node material: {mesh.name}")
                continue
            if not any(node.type == "BSDF_PRINCIPLED" for node in surface.node_tree.nodes):
                errors.append(f"non-PBR material: {mesh.name}/{surface.name}")

    coordinates = [mesh.matrix_world @ Vector(corner) for mesh in meshes for corner in mesh.bound_box]
    bounds = None
    if not coordinates:
        errors.append("no mesh bounds")
    elif not all(math.isfinite(value) for coordinate in coordinates for value in coordinate):
        errors.append("non-finite bounds")
    else:
        minimum = [min(coordinate[axis] for coordinate in coordinates) for axis in range(3)]
        maximum = [max(coordinate[axis] for coordinate in coordinates) for axis in range(3)]
        extent = [maximum[axis] - minimum[axis] for axis in range(3)]
        bounds = {"minimum": minimum, "maximum": maximum, "extent": extent}
        if any(value <= 0 for value in extent):
            errors.append(f"zero extent: {extent}")

    if name == "bass":
        string_nodes = sorted((node for node in objects if re.fullmatch(r"string_\d+", node)), key=lambda node: int(node.rsplit("_", 1)[1]))
        fret_nodes = sorted((node for node in objects if re.fullmatch(r"fret_\d+", node)), key=lambda node: int(node.rsplit("_", 1)[1]))
        if string_nodes != [f"string_{index}" for index in range(4)]:
            errors.append(f"unexpected string nodes: {string_nodes}")
        if fret_nodes != [f"fret_{fret}" for fret in range(1, 25)]:
            errors.append(f"unexpected fret nodes: {fret_nodes}")
        if all(node in objects for node in ["fret_1", "fret_24", "string_0"]):
            if objects["fret_24"].matrix_world.translation.x <= objects["fret_1"].matrix_world.translation.x:
                errors.append("bass frets do not advance along +X")
            axis = (objects["string_0"].matrix_world.to_3x3() @ Vector((0, 0, 1))).normalized()
            if axis.dot(Vector((1, 0, 0))) < 0.99:
                errors.append("bass string is not X-aligned")

    if name == "drums" and all(node in objects for node in REQUIRED["drums"]):
        drum_axis = (objects["pad_kick"].matrix_world.to_3x3() @ Vector((0, 0, 1))).normalized()
        if drum_axis.dot(Vector((0, -1, 0))) < 0.99:
            errors.append("kick head normal does not face Three.js +Z")
        for node in ["cymbal_hi_hat", "cymbal_ride", "cymbal_crash"]:
            cymbal_axis = (objects[node].matrix_world.to_3x3() @ Vector((0, 0, 1))).normalized()
            if abs(cymbal_axis.dot(Vector((0, 0, 1)))) < 0.99:
                errors.append(f"{node} is not horizontal")

    return {
        "model": name,
        "path": str(path),
        "object_count": len(objects),
        "mesh_count": len(meshes),
        "required_nodes": REQUIRED[name],
        "bounds": bounds,
        "errors": errors,
    }


arguments = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
selected = "both"
if len(arguments) == 1 and arguments[0] in (*REQUIRED, "both"):
    selected = arguments[0]
elif len(arguments) == 2 and arguments[0] == "--only" and arguments[1] in REQUIRED:
    selected = arguments[1]
elif arguments:
    raise ValueError(f"invalid model selector: {arguments}")

reports = []
for name in (["bass", "drums"] if selected == "both" else [selected]):
    reports.append(validate(name))
print(json.dumps(reports, ensure_ascii=False, indent=2))
if any(report["errors"] for report in reports):
    raise RuntimeError("Phase B model contract validation failed")
