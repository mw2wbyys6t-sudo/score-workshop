# Blender 4.2 无头：高品质原声吉他（Phase 2）。
# 坐标系与 web 指板一致：Blender Z-up (x=琴长, y=宽, z=上)，export_yup 转 Y-up。
# three: x 同, y=Blender z, z=-Blender y。弦 y=-stringZ(s)。
# 运行: blender --background --python model_guitar.py
import bpy, math, os, random

OUT = r"F:/自动编码器/web/public/models/guitar.glb"
os.makedirs(os.path.dirname(OUT), exist_ok=True)

SCALE = 14.0
def fret_pos(f): return SCALE - SCALE / (2 ** (f / 12))
FRET_COUNT = 22
LEN = fret_pos(FRET_COUNT) + 0.6
BX = LEN + 2.2
def string_z(s): return -1.0 + s * 0.4
def string_r(s): return 0.05 - s * 0.006

bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete()
for m in list(bpy.data.materials): bpy.data.materials.remove(m)
for me in list(bpy.data.meshes): bpy.data.meshes.remove(me)
for im in list(bpy.data.images):
    if im.users == 0: bpy.data.images.remove(im)

# ---- 程序化木纹贴图（云杉面板）----
random.seed(11)
N = 256
img = bpy.data.images.new("spruce_grain", N, N)
px = []
for y in range(N):
    row_jit = math.sin(y * 0.02) * 3.0 + random.random() * 1.5
    for x in range(N):
        g = math.sin((x + row_jit) * 0.11) * 0.5 + 0.5
        fine = math.sin((x + row_jit) * 0.9) * 0.04
        v = 0.62 + 0.2 * g + fine + random.random() * 0.03
        px += [v * 0.92, v * 0.74, v * 0.52, 1.0]
img.pixels.foreach_set(px)
img.pack()

def mat(name, base=None, rough=0.4, metal=0.0, coat=0.0, tex=None):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes.get("Principled BSDF")
    if tex:
        t = m.node_tree.nodes.new("ShaderNodeTexImage"); t.image = tex
        m.node_tree.links.new(t.outputs["Color"], b.inputs["Base Color"])
    elif base:
        b.inputs["Base Color"].default_value = (*base, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if coat: b.inputs["Coat Weight"].default_value = coat
    return m

M = {
    "spruce": mat("spruce", rough=0.28, coat=0.6, tex=img),
    "rosewood": mat("rosewood", (0.30, 0.17, 0.10), 0.35, coat=0.4),
    "ebony": mat("ebony", (0.06, 0.05, 0.05), 0.4),
    "metal": mat("metal", (0.85, 0.87, 0.90), 0.25, 1.0),
    "string": mat("string", (0.80, 0.80, 0.83), 0.3, 1.0),
    "bone": mat("bone", (0.92, 0.90, 0.84), 0.4),
    "rosette": mat("rosette", (0.12, 0.09, 0.06), 0.4),
}

def box(name, loc, scale, m, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=2, location=loc, rotation=rot)
    o = bpy.context.active_object; o.name = name; o.scale = scale
    o.data.materials.append(M[m]); return o

def cyl(name, loc, r, d, m, rot=(0, 0, 0), verts=24):
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=d, location=loc, rotation=rot, vertices=verts)
    o = bpy.context.active_object; o.name = name; o.data.materials.append(M[m]); return o

# ---- 琴体：bezier 轮廓 + solidify + bevel ----
pts = [(-2.7, 0), (-2.3, 1.1), (-1.4, 1.6), (-0.4, 1.65), (0.3, 1.3),
       (1.1, 1.85), (2.1, 1.9), (2.8, 1.2), (2.95, 0),
       (2.8, -1.2), (2.1, -1.9), (1.1, -1.85), (0.3, -1.3),
       (-0.4, -1.65), (-1.4, -1.6), (-2.3, -1.1)]
cu = bpy.data.curves.new("body_curve", 'CURVE'); cu.dimensions = '2D'; cu.fill_mode = 'BOTH'
sp = cu.splines.new('BEZIER'); sp.bezier_points.add(len(pts) - 1)
for bp, (dx, dy) in zip(sp.bezier_points, pts):
    bp.co = (BX + dx, dy, 0.02); bp.handle_left_type = bp.handle_right_type = 'AUTO'
sp.use_cyclic_u = True
body = bpy.data.objects.new("Body", cu); bpy.context.collection.objects.link(body)
bpy.context.view_layer.objects.active = body; body.select_set(True)
bpy.ops.object.convert(target='MESH')
sol = body.modifiers.new("sol", 'SOLIDIFY'); sol.thickness = 0.5; sol.offset = -1
bev = body.modifiers.new("bev", 'BEVEL'); bev.width = 0.06; bev.segments = 3
body.data.materials.append(M["spruce"])

# 音孔 + 罗圈 + 琴桥 + 下弦枕
cyl("SoundHole", (BX - 0.7, 0, 0.03), 0.62, 0.06, "ebony")
bpy.ops.mesh.primitive_torus_add(major_radius=0.72, minor_radius=0.05, location=(BX - 0.7, 0, 0.04), major_segments=48, minor_segments=12)
ro = bpy.context.active_object; ro.name = "Rosette"; ro.data.materials.append(M["rosette"])
box("Bridge", (BX + 0.8, 0, 0.07), (0.28, 1.0, 0.05), "ebony")
box("Saddle", (BX + 0.72, 0, 0.12), (0.04, 0.9, 0.03), "bone")

# ---- 琴颈 + 指板 + 品丝 + 琴枕 + 品位点 ----
box("Neck", (LEN / 2, 0, -0.08), (LEN / 2, 1.0, 0.1), "rosewood")
box("Fretboard", (LEN / 2, 0, 0.02), (LEN / 2, 1.2, 0.05), "ebony")
for f in range(1, FRET_COUNT + 1):
    cyl(f"fret_{f}", (fret_pos(f), 0, 0.075), 0.02, 2.4, "metal", rot=(math.pi / 2, 0, 0), verts=12)
box("Nut", (0, 0, 0.09), (0.06, 1.2, 0.07), "bone")
for f in [3, 5, 7, 9, 12, 15, 17, 19, 21]:
    x = (fret_pos(f - 1) + fret_pos(f)) / 2
    if f == 12:
        cyl(f"marker_{f}a", (x, -0.5, 0.075), 0.08, 0.02, "bone")
        cyl(f"marker_{f}b", (x, 0.5, 0.075), 0.08, 0.02, "bone")
    else:
        cyl(f"marker_{f}", (x, 0, 0.075), 0.08, 0.02, "bone")

# ---- 琴头 + 3+3 弦钮 ----
box("Headstock", (-1.3, 0, -0.02), (1.0, 1.05, 0.07), "rosewood", rot=(0, -0.18, 0))
for i in range(6):
    x = -0.7 - (i % 3) * 0.6
    y = 0.62 if i < 3 else -0.62
    cyl(f"peg_{i}", (x, y, 0.06), 0.06, 0.16, "metal")
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.09, location=(x, y * 1.25, 0.06), segments=16, ring_count=12)
    b = bpy.context.active_object; b.name = f"pegbtn_{i}"; b.data.materials.append(M["metal"])

# ---- 六弦（可交互）----
x0, x1 = -1.8, BX + 0.8
for s in range(6):
    cyl(f"string_{s}", ((x0 + x1) / 2, -string_z(s), 0.13), string_r(s), x1 - x0, "string", rot=(0, math.pi / 2, 0), verts=12)

bpy.ops.object.select_all(action='DESELECT')
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_apply=True, export_yup=True)
print("EXPORTED", OUT)