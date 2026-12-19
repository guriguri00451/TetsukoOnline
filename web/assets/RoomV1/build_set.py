# Rough layout (blockout) model of the Tetsuko no Heya set, 4th generation, normal daytime episode.
# Run: blender -b --python build_set.py
# Units are metres. Camera side is -Y, back wall is +Y, guest sofa left (-X), Tetsuko chair right (+X).
# Dimensions are estimates from photos, not official measurements.
import bpy, bmesh, math, os, random
from mathutils import Vector

OUT = os.path.dirname(os.path.abspath(__file__))
random.seed(19)

# 席を近づける量(m)。写真ベースの元配置は座席間が約4mで、会話には遠い。
# 変えたら web/src/studio/seats.ts の SEAT_LAYOUT も合わせる（glb 座標では x がそのまま、y は Blender の -z）
GUEST_SIDE_SHIFT_X = 1.0   # ソファ・ガラステーブルを中央(+X)へ
HOST_SIDE_SHIFT_X = -0.37  # アームチェア・サイドテーブル・スツールを中央(-X)へ

# 大きな花の飾りは視界を塞ぐので既定では出さない。別モデルへの置き換えが決まるまでの暫定。
# DECOR_FLOWERS=1 で元の球の花を戻せる
DECOR_FLOWERS = os.environ.get("DECOR_FLOWERS", "0") == "1"

bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete()
for coll in list(bpy.data.collections):
    if coll.name != "Collection":
        bpy.data.collections.remove(coll)

def collection(name):
    c = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(c)
    return c

C_ARCH = collection("Architecture")
C_FURN = collection("Furniture")
C_FLOW = collection("Flowers")
C_PROP = collection("Props")
C_STAGE = collection("Stage_cameras_lights")

def mat(name, rgb, rough=0.75, metallic=0.0, alpha=1.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    lin = tuple((c/12.92 if c <= 0.04045 else ((c+0.055)/1.055)**2.4) for c in rgb)
    bsdf.inputs["Base Color"].default_value = (*lin, 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Alpha"].default_value = alpha
    if alpha < 1.0:
        m.surface_render_method = 'DITHERED'
    m.diffuse_color = (*rgb, alpha)
    return m

WALL   = mat("wall_peach", (0.93, 0.68, 0.47), 0.9)
CREAM  = mat("trim_cream", (1.00, 0.94, 0.85), 0.85)
GREEN  = mat("window_green", (0.10, 0.38, 0.29), 0.55)
GREEN_D= mat("railing_green", (0.13, 0.34, 0.27), 0.45, 0.35)
SKY    = mat("backdrop_sky", (0.45, 0.75, 0.90), 1.0)
HILL   = mat("backdrop_hill", (0.38, 0.70, 0.32), 1.0)
TREE   = mat("backdrop_tree", (0.30, 0.58, 0.30), 1.0)
FLOOR  = mat("floor_oak", (0.78, 0.59, 0.40), 0.8)
CARPET = mat("carpet_pink", (0.82, 0.62, 0.60), 1.0)
UPHOL  = mat("upholstery_cream_damask", (0.88, 0.79, 0.62), 0.95)
WOOD   = mat("wood_mahogany", (0.32, 0.16, 0.11), 0.55)
WOOD_L = mat("wood_light", (0.72, 0.52, 0.34), 0.7)
GLASS  = mat("glass", (0.80, 0.92, 0.94), 0.12, 0.0, 0.12)
ACRYL  = mat("acrylic_clear", (0.88, 0.95, 0.96), 0.18, 0.0, 0.28)
LACE   = mat("lace_white", (0.98, 0.96, 0.92), 0.95)
BLUE   = mat("painting_blue_dress", (0.08, 0.20, 0.62), 0.85)
CANVAS = mat("painting_canvas", (0.96, 0.88, 0.72), 0.95)
GOLD   = mat("gold_frame", (0.78, 0.58, 0.22), 0.4, 0.6)
WHITE  = mat("white", (0.98, 0.98, 0.96), 0.8)
GREY   = mat("vase_grey", (0.45, 0.45, 0.46), 0.6)
HEART  = mat("heart_patch_pink", (0.92, 0.45, 0.55), 0.9)
FLOWER_MATS = [
    mat("flower_pink", (0.95, 0.55, 0.65), 0.9),
    mat("flower_red", (0.80, 0.12, 0.18), 0.9),
    mat("flower_white", (0.98, 0.96, 0.90), 0.9),
    mat("flower_cream", (0.96, 0.85, 0.65), 0.9),
    mat("flower_purple", (0.62, 0.45, 0.78), 0.9),
    mat("leaf_green", (0.28, 0.52, 0.28), 0.95),
]
BOOK_MATS = [mat(f"book_{i}", c, 0.85) for i, c in enumerate(
    [(0.55,0.15,0.12),(0.12,0.25,0.55),(0.15,0.45,0.30),(0.75,0.55,0.20),(0.45,0.25,0.55),(0.70,0.70,0.65)])]

def finish(obj, material, coll, bevel=0.0, subdiv=0, smooth=False):
    if material:
        obj.data.materials.append(material)
    if smooth:
        for p in obj.data.polygons:
            p.use_smooth = True
    if bevel:
        mod = obj.modifiers.new("Bevel", 'BEVEL')
        mod.width = bevel
        mod.segments = 2
    if subdiv:
        mod = obj.modifiers.new("Subdivision", 'SUBSURF')
        mod.levels = subdiv
        mod.render_levels = subdiv
    # move to target collection
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    coll.objects.link(obj)
    return obj

def box(name, loc, dims, material, coll=C_ARCH, rot=(0,0,0), bevel=0.0, parent=None):
    bpy.ops.mesh.primitive_cube_add(location=loc, rotation=rot)
    o = bpy.context.object; o.name = name; o.dimensions = dims
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    finish(o, material, coll, bevel=bevel)
    if parent: o.parent = parent
    return o

def cyl(name, loc, radius, depth, material, coll=C_ARCH, rot=(0,0,0), parent=None, vertices=24):
    bpy.ops.mesh.primitive_cylinder_add(radius=radius, depth=depth, location=loc, rotation=rot, vertices=vertices)
    o = bpy.context.object; o.name = name
    finish(o, material, coll, smooth=True)
    if parent: o.parent = parent
    return o

def sphere(name, loc, scale, material, coll=C_PROP, parent=None):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=1.0, location=loc, segments=14, ring_count=10)
    o = bpy.context.object; o.name = name; o.scale = scale
    finish(o, material, coll, subdiv=0, smooth=True)
    if parent: o.parent = parent
    return o

def cone(name, loc, r1, r2, depth, material, coll=C_PROP, rot=(0,0,0), parent=None):
    bpy.ops.mesh.primitive_cone_add(radius1=r1, radius2=r2, depth=depth, location=loc, rotation=rot, vertices=24)
    o = bpy.context.object; o.name = name
    finish(o, material, coll, smooth=True)
    if parent: o.parent = parent
    return o

def torus(name, loc, major, minor, material, coll=C_ARCH, rot=(0,0,0), scale=(1,1,1), parent=None):
    bpy.ops.mesh.primitive_torus_add(major_radius=major, minor_radius=minor, location=loc, rotation=rot,
                                     major_segments=36, minor_segments=10)
    o = bpy.context.object; o.name = name; o.scale = scale
    finish(o, material, coll, smooth=True)
    if parent: o.parent = parent
    return o

def empty(name, loc, rot=(0,0,0), coll=C_FURN):
    o = bpy.data.objects.new(name, None)
    o.location = loc; o.rotation_euler = rot; o.empty_display_size = 0.25
    coll.objects.link(o)
    return o

def flower_cluster(prefix, center, spread, count, rmin=0.045, rmax=0.085, flat=0.65, always=False):
    if not (DECOR_FLOWERS or always):
        return
    cx, cy, cz = center; sx, sy, sz = spread
    for i in range(count):
        loc = (cx + random.uniform(-sx, sx), cy + random.uniform(-sy, sy),
               cz + random.uniform(-sz, sz) * flat + abs(random.gauss(0, sz*0.35)))
        r = random.uniform(rmin, rmax)
        m = random.choice(FLOWER_MATS)
        sphere(f"{prefix}_{i:02d}", loc, (r, r*0.9, r*0.8), m, C_FLOW)

# ============================================================
# FLOOR / CARPET
# ============================================================
box("floor_wood", (0, 0.1, -0.03), (10.4, 5.8, 0.06), FLOOR)
box("carpet_pink_normal", (-0.25, -0.05, 0.012), (6.4, 3.7, 0.025), CARPET, bevel=0.01)

# ============================================================
# BACK WALL + BACKDROP
# Wall is built as segments so the big windows stay open.
# ============================================================
WALL_Y = 2.35
# backdrop painting behind windows
box("backdrop_sky", (-1.6, 2.85, 1.9), (7.6, 0.08, 3.8), SKY)
for i, (x, sx, sz) in enumerate([(-3.9,2.0,0.75),(-2.2,2.3,0.95),(-0.5,2.1,0.8),(1.2,1.8,0.65),(2.7,1.6,0.6)]):
    sphere(f"backdrop_hill_{i}", (x, 2.72, 0.15), (sx, 0.18, sz), HILL, C_ARCH)
for i, x in enumerate([-4.1, -2.9, -1.5, -0.2, 1.1, 2.4]):
    cyl(f"backdrop_tree_trunk_{i}", (x, 2.70, 0.85), 0.045, 0.9, WOOD, C_ARCH)
    sphere(f"backdrop_tree_top_{i}", (x, 2.70, 1.55), (0.34, 0.14, 0.48), TREE, C_ARCH)

# right peach wall (painting + arch windows + stairs side), with arch window holes faked by inset panes
box("wall_right_peach", (2.55, WALL_Y, 2.0), (5.1, 0.16, 4.0), WALL)
box("wall_mid_peach", (-0.48, WALL_Y+0.04, 2.0), (1.05, 0.16, 4.0), WALL)
# left wall pieces around big windows: bottom, top, pillars
box("wall_left_bottom", (-2.55, WALL_Y, 0.15), (5.1, 0.16, 0.30), CREAM)
box("wall_left_top", (-2.55, WALL_Y, 3.55), (5.1, 0.16, 0.90), WALL)
for i, x in enumerate([-4.95, -3.65, -2.30, -0.95, 0.05]):
    box(f"wall_pillar_{i}", (x, WALL_Y, 1.70), (0.34, 0.20, 2.85), CREAM)
    box(f"wall_pillar_cap_{i}", (x, WALL_Y-0.03, 3.02), (0.44, 0.24, 0.16), CREAM)
    box(f"wall_pillar_base_{i}", (x, WALL_Y-0.03, 0.42), (0.44, 0.24, 0.30), CREAM)
# cornice
box("cornice", (0, WALL_Y-0.05, 3.92), (10.2, 0.30, 0.18), CREAM)
# side returns (short, so it reads as a set not a full room)
box("wall_return_left", (-5.05, 1.55, 2.0), (0.16, 1.8, 4.0), WALL)
box("wall_return_right", (5.05, 1.55, 2.0), (0.16, 1.8, 4.0), WALL)

# ============================================================
# BIG GREEN WINDOWS x3
# ============================================================
def big_window(cx, idx):
    y = WALL_Y - 0.02; w, h, z0 = 1.12, 2.80, 0.30
    # frame
    box(f"bigwin{idx}_frame_l", (cx-w/2, y, z0+h/2), (0.07, 0.10, h), GREEN)
    box(f"bigwin{idx}_frame_r", (cx+w/2, y, z0+h/2), (0.07, 0.10, h), GREEN)
    box(f"bigwin{idx}_frame_t", (cx, y, z0+h), (w+0.07, 0.10, 0.07), GREEN)
    box(f"bigwin{idx}_frame_b", (cx, y, z0), (w+0.07, 0.10, 0.07), GREEN)
    # mullions
    box(f"bigwin{idx}_mull_v", (cx, y, z0+h/2), (0.045, 0.06, h), GREEN)
    for j, z in enumerate([z0+0.72, z0+1.42, z0+2.10]):
        box(f"bigwin{idx}_mull_h{j}", (cx, y, z), (w, 0.06, 0.045), GREEN)
    # decorative circles near top
    for s in (-1, 1):
        torus(f"bigwin{idx}_circle_{s}", (cx+0.28*s, y-0.02, z0+2.45), 0.26, 0.022, GREEN,
              rot=(math.radians(90), 0, 0))
    # faint glass
    box(f"bigwin{idx}_glass", (cx, y+0.05, z0+h/2), (w, 0.015, h), GLASS)
    # flower box at sill
    box(f"bigwin{idx}_flowerbox", (cx, y-0.14, z0+0.02), (w, 0.20, 0.14), GREEN_D)
    flower_cluster(f"bigwin{idx}_sillflowers", (cx, y-0.16, z0+0.14), (w/2-0.08, 0.05, 0.05), 14, 0.035, 0.06, always=True)

for i, cx in enumerate([-4.30, -2.98, -1.63]):
    big_window(cx, i)

# vertical flower garlands on pillars
for i, x in enumerate([-3.65, -2.30, -0.95]):
    flower_cluster(f"garland_{i}", (x, WALL_Y-0.22, 1.95), (0.09, 0.05, 0.85), 34, 0.04, 0.075, flat=1.0)

# ============================================================
# PAINTING (blue dress) + ARCH WINDOWS x2
# ============================================================
box("painting_frame", (0.62, WALL_Y-0.12, 2.05), (0.72, 0.07, 1.02), GOLD, C_PROP)
box("painting_canvas", (0.62, WALL_Y-0.16, 2.05), (0.62, 0.03, 0.92), CANVAS, C_PROP)
cone("painting_dress", (0.62, WALL_Y-0.20, 1.88), 0.17, 0.06, 0.58, BLUE, C_PROP)
sphere("painting_head", (0.62, WALL_Y-0.20, 2.30), (0.075, 0.03, 0.09), mat("painting_skin", (0.96,0.80,0.68), 0.9), C_PROP)
flower_cluster("painting_bouquet", (0.62, WALL_Y-0.24, 2.08), (0.09, 0.02, 0.09), 10, 0.03, 0.05, always=True)

def arch_window(cx, idx):
    y = WALL_Y - 0.10; w, z0, ztop = 0.92, 0.95, 2.75
    # pane: rectangle + half-disc top (flattened cylinder)
    box(f"archwin{idx}_pane", (cx, y, (z0+ztop)/2), (w, 0.04, ztop-z0), SKY)
    sphere(f"archwin{idx}_pane_top", (cx, y+0.015, ztop), (w/2, 0.025, w/2), SKY, C_ARCH)
    sphere(f"archwin{idx}_hill", (cx, y-0.03, z0+0.05), (w/2, 0.03, 0.42), HILL, C_ARCH)
    # frame
    box(f"archwin{idx}_frame_l", (cx-w/2, y-0.02, (z0+ztop)/2), (0.07, 0.09, ztop-z0), GREEN)
    box(f"archwin{idx}_frame_r", (cx+w/2, y-0.02, (z0+ztop)/2), (0.07, 0.09, ztop-z0), GREEN)
    box(f"archwin{idx}_sill", (cx, y-0.05, z0-0.03), (w+0.18, 0.16, 0.08), CREAM)
    torus(f"archwin{idx}_arch", (cx, y-0.02, ztop), w/2, 0.04, GREEN, rot=(math.radians(90),0,0))
    # mullions
    box(f"archwin{idx}_mull_v", (cx, y-0.03, (z0+ztop)/2+0.2), (0.04, 0.05, ztop-z0+0.4), GREEN)
    for j, z in enumerate([1.45, 1.95, 2.45]):
        box(f"archwin{idx}_mull_h{j}", (cx, y-0.03, z), (w, 0.05, 0.04), GREEN)

arch_window(1.55, 0)
arch_window(2.85, 1)

# ============================================================
# CENTRAL STEPS + STAIRCASE (right)
# ============================================================
for i in range(3):
    box(f"central_step_{i}", (1.55, 1.78-0.28*i, 0.075+0.15*(2-i)), (2.5, 0.30, 0.15+0.30*(2-i)), CREAM)
    box(f"central_step_riser_pattern_{i}", (1.55, 1.62-0.28*i, 0.16+0.15*(2-i)), (2.5, 0.03, 0.10), CARPET)

# staircase rising to +X along back-right
stair_x0, stair_y, steps = 2.75, 1.72, 10
for i in range(steps):
    x = stair_x0 + 0.24*i
    h = 0.24*(i+1)
    box(f"stair_step_{i:02d}", (x, stair_y, h/2), (0.26, 1.15, h), CREAM)
# sloped stringer / side wall under railing
ang = math.atan2(0.24*steps, 0.24*steps)
box("stair_stringer", (stair_x0+1.08, stair_y-0.60, 1.05), (3.15, 0.10, 0.55), WALL, rot=(0, -ang, 0))
# railing: handrail + balusters + scrolls
rail_y = stair_y - 0.58
cyl("stair_handrail", (stair_x0+1.08, rail_y, 2.05), 0.035, 3.30, GREEN_D, C_ARCH,
    rot=(0, math.radians(90)-ang, 0))
for i in range(11):
    x = stair_x0 - 0.05 + 0.24*i
    zbase = 0.24*i
    cyl(f"stair_baluster_{i:02d}", (x, rail_y, zbase+0.45), 0.018, 0.90, GREEN_D, C_ARCH)
    if i % 2 == 0:
        torus(f"stair_scroll_{i:02d}", (x+0.12, rail_y, zbase+0.55), 0.11, 0.016, GREEN_D,
              rot=(0, math.radians(90), 0))
# newel post with white sphere (seen by the central steps)
box("newel_post", (2.62, 1.12, 0.55), (0.20, 0.20, 1.10), CREAM)
sphere("newel_sphere", (2.62, 1.12, 1.22), (0.13, 0.13, 0.13), WHITE, C_ARCH)

# ============================================================
# UNDER-STAIR SHELVES + CONSOLE (far right)
# ============================================================
shelf = empty("shelf_unit", (4.42, 0.88, 0), coll=C_PROP)
box("shelf_back", (0, 0.22, 0.85), (1.05, 0.06, 1.70), CREAM, C_PROP, parent=shelf)
for i, z in enumerate([0.06, 0.48, 0.90, 1.32, 1.68]):
    box(f"shelf_board_{i}", (0, 0, z), (1.05, 0.42, 0.05), CREAM, C_PROP, parent=shelf)
for s in (-1, 1):
    box(f"shelf_side_{s}", (0.50*s, 0, 0.87), (0.05, 0.42, 1.68), CREAM, C_PROP, parent=shelf)
box("shelf_divider", (0.05, 0, 1.10), (0.04, 0.40, 1.16), CREAM, C_PROP, parent=shelf)
# books bottom shelf
for i in range(9):
    box(f"shelf_book_{i}", (-0.42+0.085*i, -0.02, 0.26), (0.06, 0.26, 0.34),
        random.choice(BOOK_MATS), C_PROP, parent=shelf)
# plates / cups / certificate
for i, x in enumerate([-0.30, 0.28]):
    cyl(f"shelf_plate_{i}", (x, 0.10, 1.50), 0.13, 0.03, WHITE, C_PROP,
        rot=(math.radians(80),0,0), parent=shelf)
    cyl(f"shelf_plate_rim_{i}", (x, 0.085, 1.50), 0.09, 0.035, BLUE, C_PROP,
        rot=(math.radians(80),0,0), parent=shelf)
box("shelf_certificate", (0.28, 0.08, 1.10), (0.34, 0.03, 0.42), WHITE, C_PROP, parent=shelf)
box("shelf_certificate_frame", (0.28, 0.10, 1.10), (0.38, 0.02, 0.46), WOOD, C_PROP, parent=shelf)
for i, x in enumerate([-0.35, -0.15]):
    cyl(f"shelf_cup_{i}", (x, 0, 1.02), 0.055, 0.12, GREY, C_PROP, parent=shelf)
sphere("shelf_panda_body", (-0.28, -0.02, 0.62), (0.09, 0.08, 0.10), WHITE, C_PROP, parent=shelf)
sphere("shelf_panda_head", (-0.28, -0.02, 0.78), (0.075, 0.07, 0.07), WHITE, C_PROP, parent=shelf)
for s in (-1, 1):
    sphere(f"shelf_panda_ear_{s}", (-0.28+0.055*s, -0.02, 0.845), (0.028,0.025,0.028),
           mat("panda_black", (0.05,0.05,0.05), 0.9), C_PROP, parent=shelf)

# console table left of shelves, under stairs
console = empty("console_table", (3.55, 1.18, 0), coll=C_FURN)
box("console_top", (0, 0, 0.78), (0.95, 0.38, 0.05), WOOD_L, C_FURN, bevel=0.01, parent=console)
box("console_drawer", (0, -0.16, 0.68), (0.85, 0.04, 0.14), CREAM, C_FURN, parent=console)
for sx in (-1, 1):
    for sy in (-1, 1):
        cyl(f"console_leg_{sx}_{sy}", (0.42*sx, 0.14*sy, 0.38), 0.025, 0.76, WOOD, C_FURN, parent=console)
flower_cluster("console_flowers", (3.55, 1.18, 0.92), (0.22, 0.10, 0.08), 16, 0.04, 0.07)

# ============================================================
# FURNITURE
# ============================================================
def sofa_like(name, loc, rot_z, width, seats):
    root = empty(name, loc, rot=(0, 0, rot_z))
    d = 0.82
    box(f"{name}_base", (0, 0, 0.30), (width, d, 0.28), UPHOL, C_FURN, bevel=0.05, parent=root)
    box(f"{name}_back", (0, d/2-0.11, 0.68), (width, 0.22, 0.62), UPHOL, C_FURN, bevel=0.06, parent=root)
    # wooden top rail on back
    box(f"{name}_back_wood_rail", (0, d/2-0.08, 1.00), (width+0.04, 0.10, 0.07), WOOD, C_FURN, bevel=0.02, parent=root)
    for s in (-1, 1):
        box(f"{name}_arm_{s}", (s*(width/2-0.11), 0, 0.55), (0.22, d, 0.42), UPHOL, C_FURN, bevel=0.06, parent=root)
        box(f"{name}_arm_wood_{s}", (s*(width/2-0.11), -0.05, 0.78), (0.16, d-0.15, 0.06), WOOD, C_FURN, bevel=0.02, parent=root)
        for sy in (-1, 1):
            cyl(f"{name}_leg_{s}_{sy}", (s*(width/2-0.14), sy*(d/2-0.12), 0.09), 0.035, 0.18, WOOD, C_FURN, parent=root)
    cw = (width - 0.44) / seats
    for i in range(seats):
        x = -width/2 + 0.22 + cw*(i+0.5)
        box(f"{name}_seat_cushion_{i}", (x, -0.05, 0.46), (cw-0.04, d-0.30, 0.14), UPHOL, C_FURN, bevel=0.05, parent=root)
        box(f"{name}_back_cushion_{i}", (x, d/2-0.26, 0.72), (cw-0.04, 0.16, 0.48), UPHOL, C_FURN, bevel=0.06, parent=root)
    return root

guest_sofa = sofa_like("guest_sofa", (-2.35 + GUEST_SIDE_SHIFT_X, 0.72, 0), math.radians(6), 1.95, 2)
# heart patch = guest seat marker (right cushion)
sphere("guest_sofa_heart_patch", (0.42, -0.05, 0.545), (0.11, 0.10, 0.018), HEART, C_FURN, parent=guest_sofa)

tetsuko_chair = sofa_like("tetsuko_armchair", (2.05 + HOST_SIDE_SHIFT_X, 0.55, 0), math.radians(-78), 0.82, 1)

# glass table in front of guest sofa
gt = empty("glass_table", (-2.25 + GUEST_SIDE_SHIFT_X, -0.28, 0), rot=(0, 0, math.radians(6)))
box("glass_table_top", (0, 0, 0.42), (1.30, 0.64, 0.035), GLASS, C_FURN, parent=gt)
for s in (-1, 1):
    box(f"glass_table_acrylic_leg_{s}", (0.52*s, 0, 0.20), (0.035, 0.52, 0.40), ACRYL, C_FURN, parent=gt)
flower_cluster("glass_table_flowers", (-2.25 + GUEST_SIDE_SHIFT_X, -0.28, 0.52), (0.48, 0.16, 0.07), 42, 0.04, 0.075)

# round pedestal side table by Tetsuko
rt = empty("round_side_table", (1.18 + HOST_SIDE_SHIFT_X, -0.02, 0))
cyl("round_table_top", (0, 0, 0.66), 0.30, 0.035, WOOD, C_FURN, parent=rt)
cyl("round_table_column", (0, 0, 0.36), 0.045, 0.58, WOOD, C_FURN, parent=rt)
for i in range(3):
    a = math.radians(120*i + 30)
    cyl(f"round_table_foot_{i}", (0.16*math.cos(a), 0.16*math.sin(a), 0.07), 0.028, 0.34, WOOD,
        C_FURN, rot=(math.radians(65)*math.sin(a), -math.radians(65)*math.cos(a), 0), parent=rt)
flower_cluster("round_table_flowers", (1.02 + HOST_SIDE_SHIFT_X, 0.08, 0.76), (0.14, 0.11, 0.06), 20, 0.035, 0.065)
box("tetsuko_memo_papers", (1.34 + HOST_SIDE_SHIFT_X, -0.14, 0.69), (0.30, 0.22, 0.012), WHITE, C_PROP, rot=(0, 0, math.radians(-18)))

# lace-covered pedestal + big flower arrangement, centre back
box("flower_pedestal", (0.28, 1.02, 0.28), (0.58, 0.52, 0.56), LACE, C_FURN, bevel=0.02)
box("flower_pedestal_lace_trim", (0.28, 0.75, 0.50), (0.60, 0.03, 0.12), WHITE, C_FURN)
if DECOR_FLOWERS:
    cone("big_vase", (0.28, 1.02, 0.78), 0.17, 0.11, 0.42, GREY, C_PROP)
flower_cluster("big_arrangement", (0.28, 1.02, 1.32), (0.42, 0.26, 0.30), 70, 0.05, 0.10)
# a few tall stems
for i in range(7 if DECOR_FLOWERS else 0):
    a = random.uniform(0, math.tau)
    cyl(f"big_arrangement_stem_{i}", (0.28+0.25*math.cos(a), 1.02+0.16*math.sin(a), 1.45),
        0.012, 0.65, FLOWER_MATS[5], C_FLOW, rot=(random.uniform(-0.35,0.35), random.uniform(-0.35,0.35), 0))
    sphere(f"big_arrangement_tip_{i}", (0.28+0.38*math.cos(a), 1.02+0.24*math.sin(a), 1.78),
           (0.055, 0.055, 0.07), random.choice(FLOWER_MATS[:5]), C_FLOW)

# small lace stool beside Tetsuko chair (seen in SP / some episodes)
box("lace_stool", (2.78 + HOST_SIDE_SHIFT_X, -0.18, 0.26), (0.52, 0.48, 0.52), LACE, C_FURN, bevel=0.03)

# ============================================================
# TEXTURES (prep_textures.py で作った画像。TEXTURES=0 で単色に戻せる)
# 既存の単色マテリアルを差し替え、メッシュには寸法に合わせた UV を振る
# ============================================================
TEXTURES = os.environ.get("TEXTURES", "1") == "1"
TEX_DIR = os.path.join(OUT, "textures")

def box_project_uv(obj, tile_m, aspect=1.0, grain=False):
    """面の法線で投影方向を選ぶ箱型 UV。1 タイルの幅 = tile_m メートル（寸法が違っても柄の大きさが揃う）。
    aspect = 画像の高さ/幅。grain=True は画像の横方向（木目）を、パーツの一番長い軸に沿わせる"""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    uv = bm.loops.layers.uv.verify()
    extents = [max(v.co[i] for v in bm.verts) - min(v.co[i] for v in bm.verts) for i in range(3)]
    longest = max(range(3), key=lambda i: extents[i])
    for face in bm.faces:
        n = face.normal
        ax = max(range(3), key=lambda i: abs(n[i]))
        i, j = [(1, 2), (0, 2), (0, 1)][ax]
        if grain and longest == j:
            i, j = j, i  # 長い軸を u（木目の向き）に回す
        for loop in face.loops:
            c = loop.vert.co
            loop[uv].uv = (c[i] / tile_m, c[j] / (tile_m * aspect))
    bm.to_mesh(obj.data)
    bm.free()

def textured_material(name, tex_name, rough, normal_strength, nor_name=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    bsdf = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Roughness"].default_value = rough
    def image_node(file_name, colorspace):
        n = nodes.new("ShaderNodeTexImage")
        n.image = bpy.data.images.load(os.path.join(TEX_DIR, file_name))
        n.image.colorspace_settings.name = colorspace
        return n
    diff = image_node(f"{tex_name}_diff.jpg", "sRGB")
    nor = image_node(f"{nor_name or tex_name}_nor.jpg", "Non-Color")
    nmap = nodes.new("ShaderNodeNormalMap")
    nmap.inputs["Strength"].default_value = normal_strength
    links.new(diff.outputs["Color"], bsdf.inputs["Base Color"])
    links.new(nor.outputs["Color"], nmap.inputs["Color"])
    links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    return m

if TEXTURES:
    # 元の単色マテリアル -> (画像名, 1タイルの幅 m, 粗さ, 法線の強さ, 画像の高さ/幅, 法線の画像名, 木目あり)
    TEXTURED = {
        FLOOR: ("floor", 3.2, 0.55, 0.8, 1.0, None, False),
        CARPET: ("carpet", 2.0, 1.0, 1.0, 1.0, None, False),
        WALL: ("wall", 4.0, 0.9, 0.6, 1.0, None, False),
        UPHOL: ("upholstery", 1.0, 0.95, 1.0, 1.5, None, False),
        WOOD: ("wood_dark", 0.6, 0.5, 0.8, 1.0, "wood", True),
        WOOD_L: ("wood_light", 0.6, 0.65, 0.8, 1.0, "wood", True),
    }
    replacement = {src: textured_material(src.name + "_tex", spec[0], spec[2], spec[3], spec[5]) for src, spec in TEXTURED.items()}
    for o in bpy.data.objects:
        if o.type != 'MESH' or not o.data.materials:
            continue
        src = o.data.materials[0]
        if src in TEXTURED:
            box_project_uv(o, TEXTURED[src][1], TEXTURED[src][4], TEXTURED[src][6])
            o.data.materials[0] = replacement[src]

# ============================================================
# DECOR MODELS (Office_2 の FBX。パレット1枚のテクスチャを共有)
# 花の球の代わりに置く暫定案。高さ(m)は実寸ではなく見た目で決めた値
# ============================================================
DECOR_DIR = os.path.join(OUT, "decor")
DECOR_MODELS = os.environ.get("DECOR_MODELS", "1") == "1"

def _palette_material():
    m = bpy.data.materials.new("office2_palette")
    m.use_nodes = True
    tex = m.node_tree.nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(os.path.join(DECOR_DIR, "Texture.png"))
    tex.interpolation = 'Closest'  # パレットの色境界がにじまないように
    bsdf = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Roughness"].default_value = 0.9
    m.node_tree.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    return m

def place_decor(name, fbx, loc, height, rot_z=0.0, coll=C_FLOW):
    """FBX を読み込み、高さ height に正規化して、底面中心を loc に置く"""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=os.path.join(DECOR_DIR, fbx))
    imported = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in imported if o.type == 'MESH']
    bpy.context.view_layer.update()
    for o in imported:
        if o.type != 'MESH':
            bpy.data.objects.remove(o)
    pts = [o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    k = height / (hi.z - lo.z)
    root = empty(name, (0, 0, 0), coll=coll)
    for o in meshes:
        mw = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = mw
        o.parent = root
        o.data.materials.clear()
        o.data.materials.append(DECOR_MAT)
        for c in list(o.users_collection):
            c.objects.unlink(o)
        coll.objects.link(o)
    centre = (lo + hi) / 2
    offset = Vector((-centre.x, -centre.y, -lo.z)) * k
    offset.rotate(Euler((0, 0, rot_z)))
    root.scale = (k, k, k)
    root.rotation_euler = (0, 0, rot_z)
    root.location = Vector(loc) + offset
    return root

if DECOR_MODELS:
    from mathutils import Euler
    DECOR_MAT = _palette_material()
    # 花台の上: 白い杯形の鉢にピンクの木
    place_decor("decor_pedestal_urn", "Flowerpot_008.fbx", (0.28, 1.02, 0.56), 0.35)
    place_decor("decor_pedestal_tree", "Flower_005.fbx", (0.28, 1.02, 0.88), 0.85)
    # ガラステーブル: 低く、ゲストの視線を塞がない
    place_decor("decor_glass_pot", "Flowerpot_014.fbx", (-2.25 + GUEST_SIDE_SHIFT_X, -0.28, 0.44), 0.13)
    place_decor("decor_glass_flower", "Flower_016.fbx", (-2.25 + GUEST_SIDE_SHIFT_X, -0.28, 0.55), 0.28)
    # 徹子側の丸テーブル
    place_decor("decor_round_pot", "Flowerpot_023.fbx", (1.02 + HOST_SIDE_SHIFT_X, 0.08, 0.68), 0.11)
    place_decor("decor_round_flower", "Flower_013.fbx", (1.02 + HOST_SIDE_SHIFT_X, 0.08, 0.77), 0.24)
    # コンソール
    place_decor("decor_console_pot", "Flowerpot_042.fbx", (3.55, 1.18, 0.80), 0.12)
    place_decor("decor_console_flower", "Flower_015.fbx", (3.55, 1.18, 0.90), 0.30)
    # 窓柱の飾り: 垂れる蔦
    for i, x in enumerate([-3.65, -2.30, -0.95]):
        place_decor(f"decor_ivy_{i}", "Flower_025.fbx", (x, WALL_Y - 0.22, 1.2), 1.3)
    # ゲスト側の床置きランプ
    place_decor("decor_floor_lamp", "Lamp_Floor_005.fbx", (-2.85, 1.30, 0.0), 1.45)

# ============================================================
# LIGHTS / CAMERAS
# ============================================================
def light(name, loc, energy, size=3.0, target=(0, 0.6, 1.0)):
    data = bpy.data.lights.new(name, 'AREA'); data.energy = energy; data.shape = 'DISK'; data.size = size
    o = bpy.data.objects.new(name, data); o.location = loc
    C_STAGE.objects.link(o)
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    return o

light("key_light", (-3.5, -4.5, 4.2), 900, 4.0)
light("fill_light", (3.5, -4.0, 2.6), 450, 4.0)
light("top_light", (0, 0.5, 5.0), 550, 5.0)

cam_data = bpy.data.cameras.new("camera"); cam_data.lens = 38
cam = bpy.data.objects.new("camera", cam_data)
C_STAGE.objects.link(cam)
bpy.context.scene.camera = cam

scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = 8
scene.cycles.use_denoising = True
scene.cycles.device = 'CPU'
scene.render.resolution_x = 1100
scene.render.resolution_y = 688
scene.world = bpy.data.worlds.new("world")
scene.world.use_nodes = True
_bg = next(n for n in scene.world.node_tree.nodes if n.type == "BACKGROUND")
_bg.inputs[0].default_value = (0.96, 0.90, 0.86, 1)
_bg.inputs[1].default_value = 0.35

def render(name, cam_loc, target=(0, 0.7, 1.15), lens=38):
    cam_data.lens = lens
    cam.location = cam_loc
    cam.rotation_euler = (Vector(target) - Vector(cam_loc)).to_track_quat('-Z', 'Y').to_euler()
    scene.render.filepath = os.path.join(OUT, name)
    bpy.ops.render.render(write_still=True)
    print("rendered", name)

_only = os.environ.get("PREVIEW_ONLY", "")
for _name, _loc, _kw in [
    ("preview_front.png", (0, -8.6, 2.6), {}),
    ("preview_three_quarter.png", (-6.4, -6.8, 3.4), {}),
    ("preview_top.png", (0, -1.2, 11.5), {"target": (0, 0.55, 0), "lens": 35}),
    ("preview_broadcast.png", (-0.3, -6.4, 1.9), {"target": (0.0, 0.8, 1.05), "lens": 38}),
]:
    if not _only or _name.split("_")[1].split(".")[0] in _only:
        render(_name, _loc, **_kw)

# default view: broadcast-ish
cam_data.lens = 38
cam.location = (-0.3, -6.4, 1.9)
cam.rotation_euler = (Vector((0.1, 0.8, 1.05)) - cam.location).to_track_quat('-Z', 'Y').to_euler()

# ---------- save + export ----------
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "tetsuko_no_heya_set_blockout.blend"))
bpy.ops.object.select_all(action='DESELECT')
for coll in (C_ARCH, C_FURN, C_FLOW, C_PROP):
    for o in coll.objects:
        o.select_set(True)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, "tetsuko_no_heya_set_blockout.glb"),
                          export_format='GLB', use_selection=True, export_apply=True)
print("saved blend + glb to", OUT)
print("objects:", len(bpy.data.objects))
