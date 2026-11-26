import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from model_common import box, cone, cylinder, export_glb, material, reset_scene, sphere, torus

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "web" / "public" / "models" / "drum_kit.glb"


def point(x, y, z):
    return (x, -z, y)


def strut(name, start, end, radius, surface):
    a, b = Vector(start), Vector(end)
    direction = b - a
    result = cylinder(name, (a + b) / 2, radius, direction.length, surface, vertices=16)
    result.rotation_mode = "QUATERNION"
    result.rotation_quaternion = direction.to_track_quat("Z", "Y")
    return result


reset_scene()
M = {
    "shell": material("drum_shell", (0.16, 0.25, 0.31), 0.24, metallic=0.35, coat=0.85),
    "shell_warm": material("drum_shell_warm", (0.38, 0.16, 0.09), 0.26, metallic=0.3, coat=0.8),
    "head": material("drum_head", (0.92, 0.91, 0.87), 0.42, coat=0.2),
    "rim": material("drum_rim", (0.72, 0.75, 0.79), 0.2, metallic=1.0),
    "dark_metal": material("drum_dark_metal", (0.09, 0.11, 0.14), 0.3, metallic=0.9),
    "cymbal": material("drum_cymbal", (0.78, 0.62, 0.26), 0.25, metallic=0.95),
    "cymbal_dark": material("drum_cymbal_dark", (0.56, 0.43, 0.16), 0.3, metallic=0.95),
    "wood": material("drum_wood", (0.58, 0.34, 0.14), 0.36, coat=0.25),
    "felt": material("drum_felt", (0.08, 0.09, 0.11), 0.72),
}


def drum(node, x, y, z, radius, depth, surface):
    cylinder(f"shell_{node}", point(x, y, z - depth / 2), radius, depth, surface, rotation=(math.pi / 2, 0, 0), vertices=64)
    cylinder(node, point(x, y, z + depth / 2 + 0.025), radius * 0.93, 0.05, M["head"], rotation=(math.pi / 2, 0, 0), vertices=64)
    torus(f"rim_{node}", point(x, y, z + depth / 2 + 0.055), radius * 0.97, 0.045, M["rim"], rotation=(math.pi / 2, 0, 0))
    for index in range(8):
        angle = index * math.tau / 8
        lug_x = x + math.cos(angle) * radius
        lug_y = y + math.sin(angle) * radius
        sphere(f"lug_{node}_{index}", point(lug_x, lug_y, z - depth / 2), 0.055, M["rim"], segments=16, rings=10)


def stand(name, x, y, z, height):
    cylinder(f"post_{name}", point(x, -z, height / 2), 0.035, height, M["dark_metal"], vertices=16)
    base = point(x, -z, 0.08)
    for index in range(3):
        angle = index * math.tau / 3
        end = point(x + math.cos(angle) * 0.42, -z + math.sin(angle) * 0.42, 0.04)
        strut(f"leg_{name}_{index}", base, end, 0.025, M["dark_metal"])
    sphere(f"joint_{name}", point(x, -z, height), 0.075, M["rim"], segments=16, rings=10)


def cymbal(node, x, y, z, radius, surface):
    cone(node, point(x, -z, y), radius * 0.13, radius, 0.12, surface, vertices=64)
    sphere(f"bell_{node}", point(x, -z, y + 0.10), radius * 0.15, surface, segments=24, rings=12)
    torus(f"edge_{node}", point(x, -z, y - 0.025), radius * 0.96, 0.018, M["cymbal_dark"], major_segments=64, minor_segments=8)
    stand(node, x, y, z, y)


drum("pad_kick", 0.0, 0.72, 0.0, 1.05, 0.78, M["shell"])
cylinder("kick_port", point(0.42, 0.48, 0.405), 0.17, 0.035, M["dark_metal"], rotation=(math.pi / 2, 0, 0), vertices=32)
for side in (-1, 1):
    strut(f"kick_spur_{side}", point(side * 0.55, 0.62, 0.1), point(side * 1.25, 0.92, 0.06), 0.035, M["dark_metal"])

drum("pad_snare", 0.05, 1.03, 0.72, 0.57, 0.34, M["shell_warm"])
stand("snare", 0.05, 1.03, 0.72, 0.8)

drum("pad_tom_22", -0.68, 1.58, -0.06, 0.48, 0.42, M["shell"])
drum("pad_tom_18", 0.02, 1.72, 0.08, 0.45, 0.42, M["shell"])
drum("pad_tom_15", 0.67, 1.58, 0.28, 0.42, 0.4, M["shell"])
drum("pad_tom_14", 1.24, 1.02, 0.48, 0.50, 0.5, M["shell_warm"])
for name, x, z in [("tom22", -0.68, -0.06), ("tom18", 0.02, 0.08), ("tom15", 0.67, 0.28), ("tom14", 1.24, 0.48)]:
    for side in (-1, 1):
        strut(f"mount_{name}_{side}", point(x + side * 0.25, -z, 1.25), point(x + side * 0.2, -z, 1.55), 0.03, M["dark_metal"])
    if name == "tom14":
        for side in (-1, 1):
            strut(f"floor_leg_{side}", point(x + side * 0.3, -z, 0.9), point(x + side * 0.42, -z + 0.1, 0.04), 0.03, M["dark_metal"])

cymbal("cymbal_hi_hat", -1.58, 1.55, 0.86, 0.54, M["cymbal"])
cymbal("cymbal_hi_hat_lower", -1.58, 1.48, 0.86, 0.52, M["cymbal_dark"])
cymbal("cymbal_ride", 1.62, 1.74, -0.42, 0.72, M["cymbal_dark"])
cymbal("cymbal_crash", -1.72, 2.08, -0.58, 0.78, M["cymbal"])

cylinder("stool_seat", point(0.0, -2.05, 0.68), 0.36, 0.12, M["felt"], vertices=32)
for index in range(3):
    angle = index * math.tau / 3
    strut(f"stool_leg_{index}", point(0.0, -2.05, 0.62), point(math.cos(angle) * 0.42, -2.05 + math.sin(angle) * 0.42, 0.03), 0.035, M["dark_metal"])
cylinder("pedal_board", point(0.35, 0.0, 0.08), 0.16, 0.55, M["dark_metal"], rotation=(0.18, 0, 0), vertices=24)
strut("pedal_link", point(0.35, 0.0, 0.15), point(0.35, -0.2, 0.48), 0.025, M["rim"])
strut("stick_left", point(-0.55, -0.1, 1.58), point(0.48, -0.34, 1.7), 0.026, M["wood"])
strut("stick_right", point(-0.25, -0.25, 1.62), point(0.78, -0.5, 1.76), 0.026, M["wood"])

export_glb(OUT)
