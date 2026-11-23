# Blender 无头建模：吉他。坐标系与 web/src/three/Fretboard.tsx 完全一致，
# 导出 glTF(Y-up) 后 Three.js 可直接复用拾取/高亮/指法数学。
# 运行: blender --background --python model_guitar.py
import bpy, math, os

OUT = r"F:/自动编码器/web/public/models/guitar.glb"
os.makedirs(os.path.dirname(OUT), exist_ok=True)

SCALE = 14.0
def fret_pos(f): return SCALE - SCALE / (2 ** (f / 12))
FRET_COUNT = 22
LEN = fret_pos(FRET_COUNT) + 0.6
WIDTH = 2.4
def string_z(s): return -1.0 + s * (2.0 / 5)
def string_r(s): return 0.055 - s * 0.007

# three(x,y,z) -> Blender(x,-z,y)  (Blender Z-up, export_yup 转回 Y-up)
def L(p): return (p[0], -p[2], p[1])
def S(s): return (s[0], s[2], s[1])

bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete()
for m in list(bpy.data.materials): bpy.data.materials.remove(m)
for me in list(bpy.data.meshes): bpy.data.meshes.remove(me)

def mat(name, rgb):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*rgb, 1)
    bsdf.inputs["Roughness"].default_value = 0.6
    return m

M = {
    "wood": mat("wood", (0.72, 0.55, 0.35)),
    "woodDark": mat("woodDark", (0.45, 0.28, 0.13)),
    "metal": mat("metal", (0.8, 0.83, 0.9)),
    "metalDark": mat("metalDark", (0.45, 0.5, 0.6)),
    "ink": mat("ink", (0.05, 0.06, 0.1)),
    "white": mat("white", (0.9, 0.9, 0.92)),
}

def box(name, loc, scale, m):
    bpy.ops.mesh.primitive_cube_add(size=2, location=L(loc))
    o = bpy.context.active_object
    o.name = name
    o.scale = S(scale)
    o.data.materials.append(M[m])
    return o

def cyl_x(name, loc, r, length, m):
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=length, location=L(loc), rotation=(0, math.pi / 2, 0), vertices=16)
    o = bpy.context.active_object
    o.name = name
    o.data.materials.append(M[m])
    return o

def cyl_up(name, loc, r, h, m):
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=h, location=L(loc), vertices=24)
    o = bpy.context.active_object
    o.name = name
    o.data.materials.append(M[m])
    return o

# 指板 / 品丝 / 琴枕
box("fretboard", (LEN / 2, -0.06, 0), (LEN / 2, 0.06, WIDTH / 2), "wood")
for f in range(1, FRET_COUNT + 1):
    box(f"fret_{f}", (fret_pos(f), 0.02, 0), (0.035, 0.035, WIDTH / 2), "metal")
box("nut", (0, 0.02, 0), (0.06, 0.05, WIDTH / 2), "white")

# 弦（可交互，命名 string_0..5）
for s in range(6):
    cyl_x(f"string_{s}", ((LEN + 2) / 2, 0.09, string_z(s)), string_r(s), LEN + 2, "metalDark" if s < 3 else "metal")

# 品位点
for f in [3, 5, 7, 9, 12, 15, 17, 19, 21]:
    x = (fret_pos(f - 1) + fret_pos(f)) / 2
    if f == 12:
        cyl_up(f"marker_{f}a", (x, 0.01, -0.5), 0.11, 0.02, "white")
        cyl_up(f"marker_{f}b", (x, 0.01, 0.5), 0.11, 0.02, "white")
    else:
        cyl_up(f"marker_{f}", (x, 0.01, 0), 0.11, 0.02, "white")

# 琴体（两椭圆重叠成轮廓）+ 琴桥
cyl_up("body_lower", (LEN + 2.2, -0.12, 0), 1.0, 0.5, "woodDark")
bpy.context.active_object.scale = (2.6, 3.1, 1)
cyl_up("body_upper", (LEN + 0.9, -0.12, 0), 1.0, 0.5, "woodDark")
bpy.context.active_object.scale = (1.9, 2.3, 1)
box("bridge", (LEN + 1.7, 0.12, 0), (0.15, 0.06, 1.1), "ink")
cyl_up("soundhole", (LEN + 1.6, 0.14, 0), 0.7, 0.02, "ink")

# 琴头 + 弦钮
box("headstock", (-1.3, -0.02, 0), (0.9, 0.07, 1.0), "woodDark")
for i in range(6):
    z = -0.8 + (i % 3) * 0.8
    x = -0.7 - (i // 3) * 0.7
    cyl_up(f"peg_{i}", (x, 0.1, z), 0.09, 0.18, "metalDark")

bpy.ops.object.select_all(action='DESELECT')
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_apply=True, export_yup=True)
print("EXPORTED", OUT)