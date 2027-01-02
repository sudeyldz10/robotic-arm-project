"""
Models the 4 DOF robot arm in Blender, saves it as .blend, exports it as GLB
and renders a preview image.

Run (from the project folder):
  /Applications/Blender.app/Contents/MacOS/Blender -b -P blender/robot_design.py -- <output_folder>

Dimensions are in mm; written to Blender in meters (multiplied by 0.001).
Axes: X forward, Y left, Z up (same as the robot coordinates).
The origin of every joint object lies on its own rotation axis:
  Robot (empty) -> Base_Fixed
                -> Body (rotates around Z)
                   -> Shoulder (rotates around Y)
                      -> Elbow
                         -> Wrist
                            -> FingerLeft, FingerRight (slide along Y)
"""
import bpy, bmesh, math, os, sys
from mathutils import Vector, Matrix

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = os.path.abspath(ARGS[0] if ARGS else os.path.join(os.path.dirname(__file__), '..'))
PREVIEW = '--no-preview' not in ARGS

# same dimensions as the simulation / Arduino (mm)
H, L1, L2, G = 70, 120, 120, 60
MM = 0.001

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
scene.unit_settings.length_unit = 'MILLIMETERS'


# ---------- materials ----------
def material(name, rgb, metal=0.0, rough=0.4):
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    bsdf = m.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (*rgb, 1)
    bsdf.inputs['Metallic'].default_value = metal
    bsdf.inputs['Roughness'].default_value = rough
    m.diffuse_color = (*rgb, 1)
    return m

WHITE   = material('White_Plastic', (0.86, 0.87, 0.88), 0.0, 0.32)
DARK    = material('Dark_Metal',    (0.05, 0.055, 0.06), 0.7, 0.38)
ORANGE = material('Orange',       (0.95, 0.36, 0.05), 0.0, 0.35)
METAL   = material('Steel',         (0.75, 0.76, 0.78), 1.0, 0.22)
RUBBER  = material('Rubber',        (0.02, 0.02, 0.02), 0.0, 0.85)
MATERIALS = [WHITE, DARK, ORANGE, METAL, RUBBER]
B, K, T, M, LS = range(5)


# ---------- geometry helpers (in mm) ----------
def bevel(bm, width, segment):
    """Round off sharp edges (bevel)."""
    if width <= 0:
        return
    edges = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > 0.6]
    bmesh.ops.bevel(bm, geom=edges, offset=width, segments=segment, profile=0.5,
                    affect='EDGES', clamp_overlap=True)

def box(sx, sy, sz, center, bev=2.0, seg=4):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = Vector((v.co.x * sx, v.co.y * sy, v.co.z * sz))
    bevel(bm, bev, seg)
    bmesh.ops.translate(bm, vec=Vector(center), verts=bm.verts)
    return bm

def cylinder(r, length, center, axis='Z', bev=1.0, seg=3, sides=48):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=sides,
                          radius1=r, radius2=r, depth=length)
    bevel(bm, bev, seg)
    if axis == 'Y':
        bmesh.ops.rotate(bm, cent=Vector(), matrix=Matrix.Rotation(math.radians(90), 3, 'X'), verts=bm.verts)
    elif axis == 'X':
        bmesh.ops.rotate(bm, cent=Vector(), matrix=Matrix.Rotation(math.radians(90), 3, 'Y'), verts=bm.verts)
    bmesh.ops.translate(bm, vec=Vector(center), verts=bm.verts)
    return bm


class Part:
    """Collects several primitive shapes into a single mesh object."""
    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()

    def add(self, source, mat):
        vmap = {v: self.bm.verts.new(v.co) for v in source.verts}
        for f in source.faces:
            yf = self.bm.faces.new([vmap[v] for v in f.verts])
            yf.material_index = mat
            yf.smooth = True
        source.free()
        return self

    def to_object(self, parent=None, location=(0, 0, 0)):
        for v in self.bm.verts:
            v.co *= MM
        mesh = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(mesh)
        self.bm.free()
        for m in MATERIALS:
            mesh.materials.append(m)
        # smooth shading, only real corners stay sharp
        if hasattr(mesh, 'set_sharp_from_angle'):
            mesh.set_sharp_from_angle(angle=math.radians(40))
        ob = bpy.data.objects.new(self.name, mesh)
        scene.collection.objects.link(ob)
        ob.parent = parent
        ob.location = Vector(location) * MM
        return ob


# ---------- robot ----------
root = bpy.data.objects.new('Robot', None)
scene.collection.objects.link(root)

# Fixed base
p = Part('Base_Fixed')
p.add(cylinder(56, 14, (0, 0, 7), bev=3, seg=4, sides=64), K)
p.add(cylinder(52, 3, (0, 0, 15), bev=0.8, seg=2, sides=64), T)
for i in range(4):
    a = math.radians(45 + 90 * i)
    p.add(cylinder(3.2, 3, (47 * math.cos(a), 47 * math.sin(a), 14.5), bev=0.8, seg=2, sides=16), M)
base = p.to_object(root)

# Rotating body (origin at the base center)
p = Part('Body')
p.add(cylinder(37, 36, (0, 0, 34), bev=4, seg=5, sides=64), B)
p.add(cylinder(31, 5, (0, 0, 54), bev=1.5, seg=3, sides=64), K)
for y in (19, -19):   # shoulder brackets, rounded top
    p.add(box(34, 6, 22, (0, y, 59), bev=1.5, seg=3), B)
    p.add(cylinder(17, 6, (0, y, H), axis='Y', bev=1.5, seg=3, sides=48), B)
    p.add(cylinder(6, 7.5, (0, y, H), axis='Y', bev=1, seg=2, sides=32), M)
p.add(box(24, 12, 30, (0, -28.5, H - 4), bev=2, seg=3), K)          # shoulder servo
p.add(box(12, 1.5, 16, (0, -35, H - 4), bev=0.5, seg=2), T)         # servo label
body = p.to_object(root, (0, 0, 0))

# Shoulder -> upper arm
p = Part('Shoulder')
p.add(cylinder(13, 31, (0, 0, 0), axis='Y', bev=2, seg=3), K)
p.add(box(L1, 22, 18, (L1 / 2, 0, 0), bev=6, seg=6), B)
for y in (11.2, -11.2):
    p.add(box(L1 * 0.55, 1.2, 7, (L1 / 2, y, 0), bev=0.5, seg=2), T)
p.add(cylinder(12, 25, (L1, 0, 0), axis='Y', bev=2, seg=3), K)
shoulder = p.to_object(body, (0, 0, H))

# Elbow -> forearm
p = Part('Elbow')
p.add(cylinder(8, 30, (0, 0, 0), axis='Y', bev=1, seg=2), M)
p.add(box(L2, 16, 14, (L2 / 2, 0, 0), bev=5, seg=6), B)
p.add(box(16, 17.5, 15.5, (L2 * 0.5, 0, 0), bev=3, seg=4), T)
p.add(cylinder(10, 21, (L2, 0, 0), axis='Y', bev=1.5, seg=3), K)
elbow = p.to_object(shoulder, (L1, 0, 0))

# Wrist + palm
p = Part('Wrist')
p.add(cylinder(6.5, 26, (0, 0, 0), axis='Y', bev=1, seg=2), M)
p.add(box(22, 66, 20, (15, 0, 0), bev=4, seg=5), B)
p.add(box(20, 13, 10, (14, 0, 13), bev=2, seg=3), K)               # gripper servo
for z in (5, -5):
    p.add(cylinder(2.2, 62, (29, 0, z), axis='Y', bev=0.4, seg=1, sides=20), M)  # slide rails
wrist = p.to_object(elbow, (L2, 0, 0))

# Fingers (origin at the wrist axis; they only slide in Y)
def finger(name, dir):
    p = Part(name)
    p.add(box(50, 5, 14, (G - 8, 0, 0), bev=1.8, seg=4), T)
    p.add(box(26, 1.6, 11, (G, -dir * 2.8, 0), bev=0.6, seg=2), LS)  # rubber pad on the inner face
    return p

OPEN = 50  # distance between fully open fingers (mm)
finger_left = finger('FingerLeft', +1).to_object(wrist, (0, OPEN / 2 + 2, 0))
finger_right = finger('FingerRight', -1).to_object(wrist, (0, -(OPEN / 2 + 2), 0))

robot_objects = [root, base, body, shoulder, elbow, wrist, finger_left, finger_right]

# ---------- GLB export (in rest pose: arm straight and horizontal) ----------
for ob in bpy.data.objects:
    ob.select_set(ob in robot_objects)
glb = os.path.join(OUT, 'robot_arm.glb')
bpy.ops.export_scene.gltf(filepath=glb, export_format='GLB', use_selection=True,
                          export_yup=True, export_apply=True)
print('GLB written:', glb)

# ---------- preview: pose the arm ----------
def ik(x, y, z):
    horizontal = math.hypot(x, y)
    r, zz = horizontal - G, z - H
    d = math.hypot(r, zz)
    b = math.acos(max(-1, min(1, (d * d - L1 * L1 - L2 * L2) / (2 * L1 * L2))))
    a = math.atan2(zz, r) + math.atan2(L2 * math.sin(b), L1 + L2 * math.cos(b))
    return math.atan2(y, x), a, b

yaw, a, b = ik(170, 40, 90)
body.rotation_euler.z = yaw
shoulder.rotation_euler.y = -a
elbow.rotation_euler.y = b
wrist.rotation_euler.y = a - b

# table, a few small objects, light, camera
bpy.ops.mesh.primitive_plane_add(size=2, location=(0.1, 0, 0))
table = bpy.context.active_object
table.name = 'Table'
table.data.materials.append(material('Table', (0.42, 0.3, 0.2), 0, 0.8))
colors = [(0.85, 0.15, 0.1), (0.1, 0.4, 0.85), (0.15, 0.7, 0.3), (0.95, 0.75, 0.1)]
for i, (x, y) in enumerate([(200, -60), (160, 110), (230, 40), (130, -130)]):
    bm = box(22, 22, 22, (0, 0, 11), bev=2.5, seg=3)
    me = bpy.data.meshes.new(f'Object{i}')
    for v in bm.verts:
        v.co *= MM
    bm.to_mesh(me); bm.free()
    for pl in me.polygons:
        pl.use_smooth = True
    me.materials.append(material(f'Object{i}', colors[i], 0, 0.4))
    ob = bpy.data.objects.new(f'Object{i}', me)
    ob.location = (x * MM, y * MM, 0)
    ob.rotation_euler.z = i * 0.6
    scene.collection.objects.link(ob)

bpy.ops.object.light_add(type='AREA', location=(0.15, -0.35, 0.6))
light = bpy.context.active_object
light.data.energy = 22
light.data.size = 0.6
light.rotation_euler = (math.radians(35), 0, math.radians(-10))
bpy.ops.object.light_add(type='AREA', location=(-0.3, 0.4, 0.4))
fill = bpy.context.active_object
fill.data.energy = 7
fill.data.size = 0.8
fill.rotation_euler = (math.radians(-50), math.radians(-30), 0)
world = bpy.data.worlds.new('World')
scene.world = world
try:
    world.use_nodes = True
except Exception:
    pass
background = world.node_tree.nodes.get('Background')
if background:
    background.inputs['Color'].default_value = (0.11, 0.12, 0.14, 1)
    background.inputs['Strength'].default_value = 0.6

bpy.ops.object.camera_add(location=(-0.33, -0.42, 0.32))
camera = bpy.context.active_object
scene.camera = camera
target = bpy.data.objects.new('CameraTarget', None)
target.location = (0.11, 0.0, 0.07)
scene.collection.objects.link(target)
track = camera.constraints.new('TRACK_TO')
track.target = target
camera.data.lens = 40

bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'blender', 'robot_arm.blend'))
print('BLEND written')

if PREVIEW:
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 48
    scene.cycles.use_denoising = True
    scene.cycles.device = 'CPU'
    scene.render.resolution_x, scene.render.resolution_y = 1100, 760
    scene.render.filepath = os.path.join(OUT, 'blender', 'preview.png')
    bpy.ops.render.render(write_still=True)
    print('PREVIEW written')
