# Blender 4.2 无头：88 键钢琴（Phase 3）。A0=21..C8=108。
# Blender Z-up (x=键列, y=深, z=上)，export_yup → three y=上, z=-Blender y。
# 白键宽 WW，黑键置于白键交界、靠后（Blender +y）。键命名 key_<midi>。
import bpy, os

OUT = r"F:/自动编码器/web/public/models/piano.glb"
os.makedirs(os.path.dirname(OUT), exist_ok=True)

LOW, HIGH = 21, 108
WW, WD, WH = 0.235, 1.5, 0.12
BW, BD, BH = 0.14, 0.95, 0.16
BLACK_PC = {1, 3, 6, 8, 10}
def is_black(m): return (m % 12) in BLACK_PC

bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete()
for m in list(bpy.data.materials): bpy.data.materials.remove(m)
for me in list(bpy.data.meshes): bpy.data.meshes.remove(me)

def mat(name, base, rough, coat=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = (*base, 1)
    b.inputs["Roughness"].default_value = rough
    if coat: b.inputs["Coat Weight"].default_value = coat
    return m
M = {
    "ivory": mat("ivory", (0.93, 0.92, 0.88), 0.3, 0.3),
    "ebony": mat("ebony", (0.05, 0.05, 0.06), 0.35, 0.2),
    "case": mat("case", (0.08, 0.08, 0.10), 0.2, 0.8),
    "felt": mat("felt", (0.55, 0.12, 0.15), 0.7),
}
def box(name, loc, scale, m):
    bpy.ops.mesh.primitive_cube_add(size=2, location=loc)
    o = bpy.context.active_object; o.name = name; o.scale = scale
    o.data.materials.append(M[m]); return o

whites = 0
L = 0
for m in range(LOW, HIGH + 1):
    if is_black(m):
        x = whites * WW
        box(f"key_{m}", (x, WD / 2 - BD / 2, WH + BH / 2), (BW / 2, BD / 2, BH / 2), "ebony")
    else:
        x = whites * WW + WW / 2
        box(f"key_{m}", (x, 0, WH / 2), (WW / 2 - 0.004, WD / 2, WH / 2), "ivory")
        whites += 1
L = whites * WW

# 琴体 / 背板 / 侧木 / 呢毡
box("Case", (L / 2, 0.12, -0.1), (L / 2 + 0.3, WD / 2 + 0.3, 0.1), "case")
box("BackPanel", (L / 2, WD / 2 + 0.16, 0.12), (L / 2 + 0.3, 0.12, 0.22), "case")
box("CheekL", (-0.18, 0, 0.06), (0.12, WD / 2 + 0.1, 0.16), "case")
box("CheekR", (L + 0.18, 0, 0.06), (0.12, WD / 2 + 0.1, 0.16), "case")
box("Felt", (L / 2, WD / 2 - 0.06, WH + 0.01), (L / 2, 0.03, 0.02), "felt")

bpy.ops.object.select_all(action='DESELECT')
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_apply=True, export_yup=True)
print("EXPORTED", OUT, "whites", whites, "L", round(L, 2))