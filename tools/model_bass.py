import math
import sys
from pathlib import Path

import bpy

sys.path.insert(0, str(Path(__file__).resolve().parent))
from model_common import box, cylinder, export_glb, fret_position, material, outline_solid, reset_scene, sphere

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "web" / "public" / "models" / "bass.glb"
SCALE = 16.0
FRET_COUNT = 24
LEN = fret_position(FRET_COUNT, SCALE) + 0.6
BX = LEN + 2.4


def string_z(index):
    return (index - 1.5) * 0.6


reset_scene()
M = {
    "sunburst": material("bass_sunburst", (0.42, 0.16, 0.055), 0.24, coat=0.85),
    "rosewood": material("bass_rosewood", (0.25, 0.11, 0.055), 0.38, coat=0.35),
    "ebony": material("bass_ebony", (0.035, 0.03, 0.028), 0.32, coat=0.25),
    "pickguard": material("bass_pickguard", (0.025, 0.03, 0.045), 0.22, coat=0.7),
    "metal": material("bass_metal", (0.78, 0.80, 0.84), 0.22, metallic=1.0),
    "string": material("bass_string", (0.82, 0.84, 0.88), 0.26, metallic=1.0),
    "bone": material("bass_bone", (0.92, 0.89, 0.80), 0.38),
    "black": material("bass_black", (0.018, 0.02, 0.026), 0.28, coat=0.4),
    "amber": material("bass_amber", (0.85, 0.32, 0.06), 0.25, coat=0.6),
}

points = [
    (-2.8, 0.0), (-2.5, 0.95), (-1.65, 1.35), (-0.75, 1.45),
    (0.05, 1.05), (0.65, 1.65), (1.65, 1.85), (2.55, 1.45),
    (2.95, 0.75), (3.10, 0.0), (2.95, -0.75), (2.55, -1.45),
    (1.65, -1.85), (0.65, -1.65), (0.05, -1.05), (-0.75, -1.45),
    (-1.65, -1.35), (-2.5, -0.95),
]
outline_solid("Body", [(BX + x, y, 0.02) for x, y in points], 0.5, 0.07, M["sunburst"])
box("Pickguard", (BX - 0.1, -0.55, 0.10), (1.35, 0.85, 0.035), M["pickguard"], rotation=(0.0, 0.0, -0.08))
box("Neck", (LEN / 2, 0.0, -0.08), (LEN / 2, 0.62, 0.10), M["rosewood"])
box("Fretboard", (LEN / 2, 0.0, 0.02), (LEN / 2, 1.1, 0.05), M["ebony"])

for fret in range(1, FRET_COUNT + 1):
    cylinder(f"fret_{fret}", (fret_position(fret, SCALE), 0.0, 0.075), 0.018, 2.2, M["metal"], rotation=(math.pi / 2, 0.0, 0.0), vertices=12)

box("Nut", (0.0, 0.0, 0.09), (0.07, 2.2, 0.07), M["bone"])
for fret in [3, 5, 7, 9, 12, 15, 17, 19, 21, 24]:
    x = (fret_position(fret - 1, SCALE) + fret_position(fret, SCALE)) / 2
    if fret in (12, 24):
        cylinder(f"marker_{fret}a", (x, -0.5, 0.075), 0.075, 0.018, M["bone"], vertices=24)
        cylinder(f"marker_{fret}b", (x, 0.5, 0.075), 0.075, 0.018, M["bone"], vertices=24)
    else:
        cylinder(f"marker_{fret}", (x, 0.0, 0.075), 0.075, 0.018, M["bone"], vertices=24)

box("Bridge", (BX + 0.85, 0.0, 0.10), (0.26, 1.55, 0.08), M["metal"])
box("Saddle", (BX + 0.78, 0.0, 0.15), (0.045, 1.45, 0.035), M["bone"])
for pickup, x in [("NeckPickup", BX - 1.15), ("BridgePickup", BX + 0.25)]:
    box(pickup, (x, 0.0, 0.13), (0.18, 1.25, 0.07), M["black"])
    for pole in range(4):
        cylinder(f"{pickup}_pole_{pole}", (x, string_z(pole), 0.18), 0.035, 0.025, M["metal"], vertices=16)

for index, (x, y) in enumerate([(BX + 0.65, 0.85), (BX + 0.65, 1.25), (BX + 1.25, 0.85), (BX + 1.25, 1.25)]):
    cylinder(f"control_{index}", (x, y, 0.14), 0.10, 0.10, M["metal"], vertices=24)
    cylinder(f"control_cap_{index}", (x, y, 0.20), 0.075, 0.02, M["amber"], vertices=24)

box("Headstock", (-1.25, 0.0, -0.01), (1.15, 0.95, 0.08), M["sunburst"], rotation=(0.0, -0.16, 0.0))
for index in range(4):
    x = -0.65 - (index % 2) * 0.75
    y = 0.60 if index < 2 else -0.60
    cylinder(f"peg_{index}", (x, y, 0.08), 0.055, 0.18, M["metal"], vertices=20)
    sphere(f"pegbtn_{index}", (x, y * 1.18, 0.08), 0.105, M["metal"], segments=20, rings=12)

x0, x1 = -1.9, BX + 0.85
for index in range(4):
    cylinder(
        f"string_{index}",
        ((x0 + x1) / 2, -string_z(index), 0.16),
        0.048 - index * 0.005,
        x1 - x0,
        M["string"],
        rotation=(0.0, math.pi / 2, 0.0),
        vertices=12,
    )

export_glb(OUT)
