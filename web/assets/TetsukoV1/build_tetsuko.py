# Deformed (chibi) rough model of Tetsuko Kuroyanagi, seated.
# Run: blender -b --python build_tetsuko.py
# Front of the character faces -Y. Units are metres.
import bpy, math, os
from mathutils import Vector

OUT = os.path.dirname(os.path.abspath(__file__))

# ---------- clean scene ----------
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete()
for coll in list(bpy.data.collections):
    if coll.name != "Collection":
        bpy.data.collections.remove(coll)

def collection(name):
    c = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(c)
    return c

C_TETSUKO = collection("Tetsuko")
C_CHAIR = collection("Chair_ref")
C_STAGE = collection("Stage")

# ---------- materials ----------
def mat(name, rgb, rough=0.65, metallic=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    lin = tuple((c/12.92 if c <= 0.04045 else ((c+0.055)/1.055)**2.4) for c in rgb)
    bsdf.inputs["Base Color"].default_value = (*lin, 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metallic
    m.diffuse_color = (*rgb, 1.0)
    return m

SKIN   = mat("skin",   (0.98, 0.80, 0.68), 0.55)
CHEEK  = mat("cheek",  (0.98, 0.55, 0.55), 0.7)
HAIR   = mat("hair",   (0.05, 0.035, 0.03), 0.5)
EYE_W  = mat("eye_white", (1, 1, 1), 0.3)
BLACK  = mat("black",  (0.02, 0.02, 0.02), 0.4)
LIP    = mat("lip_red", (0.85, 0.05, 0.08), 0.35)
TEETH  = mat("teeth",  (1, 0.98, 0.95), 0.3)
BLUE   = mat("jacket_blue", (0.05, 0.16, 0.55), 0.6)
BLUE_D = mat("skirt_navy",  (0.04, 0.08, 0.30), 0.65)
PEARL  = mat("pearl",  (0.96, 0.93, 0.88), 0.25)
GOLD   = mat("gold",   (0.85, 0.62, 0.15), 0.3, 0.8)
CREAM  = mat("chair_cream", (0.92, 0.86, 0.72), 0.8)
WOOD   = mat("chair_wood",  (0.30, 0.15, 0.08), 0.55)
FLOOR  = mat("floor",  (0.88, 0.72, 0.70), 0.9)

# ---------- helpers ----------
def finish(obj, material, coll=C_TETSUKO, subdiv=1):
    if material:
        obj.data.materials.append(material)
    for p in obj.data.polygons:
        p.use_smooth = True
    if subdiv:
        mod = obj.modifiers.new("Subdivision", 'SUBSURF')
        mod.levels = subdiv
        mod.render_levels = subdiv
    # move to collection
    for c in obj.users_collection:
        c.objects.unlink(obj)
    coll.objects.link(obj)
    return obj

def sphere(name, loc, scale, material, coll=C_TETSUKO):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, location=loc)
    o = bpy.context.object; o.name = name; o.scale = scale
    return finish(o, material, coll)

def box(name, loc, scale, material, coll=C_TETSUKO, rot=(0,0,0), bevel=0.03):
    bpy.ops.mesh.primitive_cube_add(location=loc, rotation=rot)
    o = bpy.context.object; o.name = name; o.scale = scale
    if bevel:
        mod = o.modifiers.new("Bevel", 'BEVEL'); mod.width = bevel; mod.segments = 3
    return finish(o, material, coll, subdiv=0)

def cylinder_between(name, p1, p2, radius, material, coll=C_TETSUKO, radius2=None):
    p1, p2 = Vector(p1), Vector(p2)
    mid = (p1 + p2) / 2
    length = (p2 - p1).length
    bpy.ops.mesh.primitive_cone_add(
        vertices=24, radius1=radius, radius2=radius2 if radius2 is not None else radius,
        depth=length, location=mid)
    o = bpy.context.object; o.name = name
    o.rotation_mode = 'QUATERNION'
    o.rotation_quaternion = Vector((0, 0, 1)).rotation_difference((p2 - p1).normalized())
    return finish(o, material, coll, subdiv=0)

def cone(name, loc, r1, r2, depth, material, scale=(1,1,1), coll=C_TETSUKO):
    bpy.ops.mesh.primitive_cone_add(vertices=32, radius1=r1, radius2=r2, depth=depth, location=loc)
    o = bpy.context.object; o.name = name; o.scale = scale
    return finish(o, material, coll, subdiv=0)

def torus(name, loc, major, minor, material, rot=(0,0,0), scale=(1,1,1), coll=C_TETSUKO):
    bpy.ops.mesh.primitive_torus_add(major_radius=major, minor_radius=minor,
        major_segments=40, minor_segments=12, location=loc, rotation=rot)
    o = bpy.context.object; o.name = name; o.scale = scale
    return finish(o, material, coll)

# ============================================================
# CHAIR (reference, hide the collection if not needed)
# ============================================================
box("chair_seat", (0, 0.08, 0.46), (0.33, 0.32, 0.09), CREAM, C_CHAIR, bevel=0.06)
box("chair_back", (0, 0.38, 0.92), (0.35, 0.09, 0.52), CREAM, C_CHAIR, rot=(math.radians(6),0,0), bevel=0.06)
box("chair_back_wood", (0, 0.46, 0.94), (0.38, 0.04, 0.55), WOOD, C_CHAIR, rot=(math.radians(6),0,0), bevel=0.03)
for s in (-1, 1):
    box(f"chair_arm_{s}", (0.40*s, 0.02, 0.66), (0.06, 0.32, 0.05), WOOD, C_CHAIR, bevel=0.03)
    cylinder_between(f"chair_arm_post_{s}", (0.40*s, -0.24, 0.40), (0.40*s, -0.24, 0.64), 0.035, WOOD, C_CHAIR)
    cylinder_between(f"chair_leg_front_{s}", (0.32*s, -0.24, 0.0), (0.32*s, -0.24, 0.42), 0.035, WOOD, C_CHAIR)
    cylinder_between(f"chair_leg_back_{s}", (0.32*s, 0.36, 0.0), (0.32*s, 0.36, 0.42), 0.035, WOOD, C_CHAIR)

# ============================================================
# BODY (seated, blue jacket outfit)
# ============================================================
# long skirt: bell covering the legs, hem near the floor
cone("skirt", (0, -0.10, 0.42), 0.40, 0.24, 0.84, BLUE_D, scale=(1.0, 0.92, 1.0))
# shoes peeking out
for s in (-1, 1):
    sphere(f"shoe_{s}", (0.15*s, -0.42, 0.045), (0.07, 0.11, 0.045), BLACK)
# torso / jacket
sphere("torso_jacket", (0, 0.02, 0.98), (0.30, 0.24, 0.30), BLUE)
# black blouse front
sphere("blouse", (0, -0.18, 1.04), (0.115, 0.09, 0.18), BLACK)
# jacket collar
torus("collar", (0, -0.02, 1.20), 0.15, 0.045, BLUE, rot=(math.radians(78), 0, 0), scale=(1, 1, 1))
# big bow at the neck
for s in (-1, 1):
    sphere(f"bow_{s}", (0.07*s, -0.235, 1.17), (0.07, 0.03, 0.045), BLACK)
sphere("bow_center", (0, -0.255, 1.16), (0.04, 0.035, 0.04), BLACK)
# pearl necklace (two strands) + pendant
torus("necklace_1", (0, -0.10, 1.14), 0.145, 0.018, PEARL, rot=(math.radians(70), 0, 0))
torus("necklace_2", (0, -0.13, 1.09), 0.16, 0.016, PEARL, rot=(math.radians(70), 0, 0))
sphere("pendant", (0, -0.27, 1.02), (0.045, 0.025, 0.055), GOLD)
# gold buttons
for i, z in enumerate((0.92, 0.82)):
    sphere(f"button_{i}", (0.17, -0.225, z), (0.025, 0.015, 0.025), GOLD)
    sphere(f"button_l_{i}", (-0.17, -0.225, z), (0.025, 0.015, 0.025), GOLD)

# arms: puffy sleeves, forearms to hands resting on the lap
for s in (-1, 1):
    sphere(f"shoulder_puff_{s}", (0.30*s, 0.0, 1.10), (0.13, 0.13, 0.14), BLUE)
    cylinder_between(f"upper_arm_{s}", (0.32*s, 0.0, 1.08), (0.40*s, -0.10, 0.82), 0.095, BLUE, radius2=0.075)
    cylinder_between(f"forearm_{s}", (0.40*s, -0.10, 0.82), (0.17*s, -0.33, 0.70), 0.07, BLUE, radius2=0.055)
    sphere(f"cuff_{s}", (0.19*s, -0.315, 0.705), (0.05, 0.05, 0.045), PEARL)
    sphere(f"hand_{s}", (0.13*s, -0.38, 0.68), (0.065, 0.09, 0.04), SKIN)
    torus(f"ring_{s}", (0.10*s, -0.44, 0.69), 0.028, 0.008, GOLD, rot=(math.radians(90), 0, 0))

# neck
cylinder_between("neck", (0, 0, 1.16), (0, -0.02, 1.30), 0.075, SKIN)

# ============================================================
# HEAD (deformed: big head, hair is the silhouette)
# ============================================================
# hair mass behind / around the face
sphere("hair_main", (0, 0.07, 1.52), (0.35, 0.31, 0.35), HAIR)
# face emerging in front of the hair
sphere("face", (0, -0.09, 1.44), (0.245, 0.21, 0.26), SKIN)
# side hair puffs covering the ears
for s in (-1, 1):
    sphere(f"hair_side_{s}", (0.28*s, -0.02, 1.40), (0.13, 0.17, 0.21), HAIR)
# straight thick bangs
sphere("bangs", (0, -0.19, 1.64), (0.27, 0.13, 0.135), HAIR)
# small topknot / bow on top
sphere("topknot", (0, 0.02, 1.87), (0.06, 0.055, 0.05), HAIR)
for s in (-1, 1):
    sphere(f"topknot_bow_{s}", (0.055*s, 0.0, 1.885), (0.05, 0.03, 0.028), HAIR)
# earrings peeking below the hair
for s in (-1, 1):
    sphere(f"earring_{s}", (0.30*s, -0.10, 1.22), (0.035, 0.035, 0.05), GOLD)

# eyes: white + pupil + thick eyeliner ring (kakomi-me)
for s in (-1, 1):
    sphere(f"eye_white_{s}", (0.105*s, -0.275, 1.46), (0.058, 0.025, 0.045), EYE_W)
    sphere(f"pupil_{s}", (0.105*s, -0.295, 1.46), (0.024, 0.015, 0.028), BLACK)
    sphere(f"eye_highlight_{s}", (0.095*s, -0.308, 1.478), (0.010, 0.006, 0.010), EYE_W)
    torus(f"eyeliner_{s}", (0.105*s, -0.285, 1.46), 0.058, 0.014, BLACK,
          rot=(math.radians(90), 0, 0), scale=(1.0, 0.82, 1.0))
    # upper lid line, the signature second stroke
    torus(f"eyelid_line_{s}", (0.105*s, -0.278, 1.505), 0.055, 0.007, BLACK,
          rot=(math.radians(90), 0, 0), scale=(1.0, 0.5, 1.0))
# nose
sphere("nose", (0, -0.30, 1.38), (0.028, 0.03, 0.035), SKIN)
# cheeks
for s in (-1, 1):
    sphere(f"cheek_{s}", (0.16*s, -0.26, 1.34), (0.055, 0.012, 0.04), CHEEK)
# red lips, open smile with teeth
sphere("lips", (0, -0.275, 1.265), (0.11, 0.03, 0.038), LIP)
sphere("teeth", (0, -0.29, 1.278), (0.075, 0.02, 0.022), TEETH)
sphere("mouth_shadow", (0, -0.285, 1.252), (0.05, 0.018, 0.014), BLACK)

# ============================================================
# STAGE / LIGHT / CAMERA
# ============================================================
bpy.ops.mesh.primitive_plane_add(size=8, location=(0, 0, 0))
floor = bpy.context.object; floor.name = "floor"
finish(floor, FLOOR, C_STAGE, subdiv=0)

def light(name, loc, energy, size=2.0):
    data = bpy.data.lights.new(name, 'AREA'); data.energy = energy; data.shape = 'DISK'; data.size = size
    o = bpy.data.objects.new(name, data); o.location = loc
    C_STAGE.objects.link(o)
    o.rotation_euler = (Vector((0, 0, 1.0)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    return o

light("key_light", (-2.2, -3.0, 3.2), 900)
light("fill_light", (2.4, -2.4, 1.8), 350)
light("rim_light", (0.5, 2.6, 3.0), 600)

cam_data = bpy.data.cameras.new("camera"); cam_data.lens = 55
cam = bpy.data.objects.new("camera", cam_data)
C_STAGE.objects.link(cam)
bpy.context.scene.camera = cam

scene = bpy.context.scene
# Low-sample Cycles preview (CPU). Raise samples in the .blend for a final render.
scene.render.engine = 'CYCLES'
scene.cycles.samples = 12
scene.cycles.use_denoising = True
scene.cycles.device = 'CPU'
scene.render.resolution_x = 720
scene.render.resolution_y = 880
scene.world = bpy.data.worlds.new("world")
scene.world.use_nodes = True
scene.world.node_tree.nodes["Background"].inputs[0].default_value = (0.96, 0.90, 0.86, 1)
scene.world.node_tree.nodes["Background"].inputs[1].default_value = 0.7

def render(name, cam_loc, target=(0, 0, 0.95)):
    cam.location = cam_loc
    cam.rotation_euler = (Vector(target) - Vector(cam_loc)).to_track_quat('-Z', 'Y').to_euler()
    scene.render.filepath = os.path.join(OUT, name)
    bpy.ops.render.render(write_still=True)
    print("rendered", name)

render("preview_front.png", (0, -3.6, 1.25))
render("preview_three_quarter.png", (-2.4, -2.8, 1.45))
render("preview_side.png", (-3.6, -0.2, 1.25))

# default view for whoever opens the file: three-quarter
cam.location = (-2.4, -2.8, 1.45)
cam.rotation_euler = (Vector((0, 0, 0.95)) - cam.location).to_track_quat('-Z', 'Y').to_euler()

# ---------- save + export ----------
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "tetsuko_deformed.blend"))
# GLB without stage/camera/lights
bpy.ops.object.select_all(action='DESELECT')
for o in list(C_TETSUKO.objects) + list(C_CHAIR.objects):
    o.select_set(True)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, "tetsuko_deformed.glb"),
                          export_format='GLB', use_selection=True, export_apply=True)
print("saved blend + glb to", OUT)
