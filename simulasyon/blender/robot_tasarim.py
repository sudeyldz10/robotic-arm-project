"""
4 DOF robot kolu Blender'da modeller, .blend olarak kaydeder, GLB olarak dışa aktarır
ve bir önizleme görüntüsü alır.

Çalıştırma (proje klasöründen):
  /Applications/Blender.app/Contents/MacOS/Blender -b -P blender/robot_tasarim.py -- <cikis_klasoru>

Ölçüler mm; Blender'a metre olarak yazılır (0.001 ile çarpılır).
Eksenler: X ileri, Y sol, Z yukarı (robot koordinatları ile aynı).
Her eklem nesnesinin orijini kendi dönme ekseni üzerindedir:
  Robot (boş) -> Taban_Sabit
              -> Govde (Z ekseninde döner)
                 -> Omuz (Y ekseninde döner)
                    -> Dirsek
                       -> Bilek
                          -> ParmakSol, ParmakSag (Y yönünde kayar)
"""
import bpy, bmesh, math, os, sys
from mathutils import Vector, Matrix

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = os.path.abspath(ARGS[0] if ARGS else os.path.join(os.path.dirname(__file__), '..'))
ONIZLEME = '--onizleme-yok' not in ARGS

# simulasyon / Arduino ile aynı ölçüler (mm)
H, L1, L2, G = 70, 120, 120, 60
MM = 0.001

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
scene.unit_settings.length_unit = 'MILLIMETERS'


# ---------- malzemeler ----------
def malzeme(ad, rgb, metal=0.0, puruz=0.4):
    m = bpy.data.materials.new(ad)
    try:
        m.use_nodes = True
    except Exception:
        pass
    bsdf = m.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (*rgb, 1)
    bsdf.inputs['Metallic'].default_value = metal
    bsdf.inputs['Roughness'].default_value = puruz
    m.diffuse_color = (*rgb, 1)
    return m

BEYAZ   = malzeme('Beyaz_Plastik', (0.86, 0.87, 0.88), 0.0, 0.32)
KOYU    = malzeme('Koyu_Metal',    (0.05, 0.055, 0.06), 0.7, 0.38)
TURUNCU = malzeme('Turuncu',       (0.95, 0.36, 0.05), 0.0, 0.35)
METAL   = malzeme('Celik',         (0.75, 0.76, 0.78), 1.0, 0.22)
LASTIK  = malzeme('Lastik',        (0.02, 0.02, 0.02), 0.0, 0.85)
MALZ = [BEYAZ, KOYU, TURUNCU, METAL, LASTIK]
B, K, T, M, LS = range(5)


# ---------- geometri yardımcıları (mm cinsinden) ----------
def pahla(bm, genislik, segment):
    """Keskin kenarları yuvarlat (bevel)."""
    if genislik <= 0:
        return
    kenarlar = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > 0.6]
    bmesh.ops.bevel(bm, geom=kenarlar, offset=genislik, segments=segment, profile=0.5,
                    affect='EDGES', clamp_overlap=True)

def kutu(sx, sy, sz, merkez, pah=2.0, seg=4):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = Vector((v.co.x * sx, v.co.y * sy, v.co.z * sz))
    pahla(bm, pah, seg)
    bmesh.ops.translate(bm, vec=Vector(merkez), verts=bm.verts)
    return bm

def silindir(r, boy, merkez, eksen='Z', pah=1.0, seg=3, kenar=48):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=kenar,
                          radius1=r, radius2=r, depth=boy)
    pahla(bm, pah, seg)
    if eksen == 'Y':
        bmesh.ops.rotate(bm, cent=Vector(), matrix=Matrix.Rotation(math.radians(90), 3, 'X'), verts=bm.verts)
    elif eksen == 'X':
        bmesh.ops.rotate(bm, cent=Vector(), matrix=Matrix.Rotation(math.radians(90), 3, 'Y'), verts=bm.verts)
    bmesh.ops.translate(bm, vec=Vector(merkez), verts=bm.verts)
    return bm


class Parca:
    """Birden çok ilkel şekli tek bir mesh nesnesinde toplar."""
    def __init__(self, ad):
        self.ad = ad
        self.bm = bmesh.new()

    def ekle(self, kaynak, malz):
        harita = {v: self.bm.verts.new(v.co) for v in kaynak.verts}
        for f in kaynak.faces:
            yf = self.bm.faces.new([harita[v] for v in f.verts])
            yf.material_index = malz
            yf.smooth = True
        kaynak.free()
        return self

    def nesne(self, ebeveyn=None, konum=(0, 0, 0)):
        for v in self.bm.verts:
            v.co *= MM
        mesh = bpy.data.meshes.new(self.ad)
        self.bm.to_mesh(mesh)
        self.bm.free()
        for m in MALZ:
            mesh.materials.append(m)
        # yumuşak gölgelendirme, sadece gerçek köşeler keskin kalsın
        if hasattr(mesh, 'set_sharp_from_angle'):
            mesh.set_sharp_from_angle(angle=math.radians(40))
        ob = bpy.data.objects.new(self.ad, mesh)
        scene.collection.objects.link(ob)
        ob.parent = ebeveyn
        ob.location = Vector(konum) * MM
        return ob


# ---------- robot ----------
kok = bpy.data.objects.new('Robot', None)
scene.collection.objects.link(kok)

# Sabit taban
p = Parca('Taban_Sabit')
p.ekle(silindir(56, 14, (0, 0, 7), pah=3, seg=4, kenar=64), K)
p.ekle(silindir(52, 3, (0, 0, 15), pah=0.8, seg=2, kenar=64), T)
for i in range(4):
    a = math.radians(45 + 90 * i)
    p.ekle(silindir(3.2, 3, (47 * math.cos(a), 47 * math.sin(a), 14.5), pah=0.8, seg=2, kenar=16), M)
taban = p.nesne(kok)

# Dönen gövde (orijin taban merkezinde)
p = Parca('Govde')
p.ekle(silindir(37, 36, (0, 0, 34), pah=4, seg=5, kenar=64), B)
p.ekle(silindir(31, 5, (0, 0, 54), pah=1.5, seg=3, kenar=64), K)
for y in (19, -19):   # omuz braketleri, üstü yuvarlak
    p.ekle(kutu(34, 6, 22, (0, y, 59), pah=1.5, seg=3), B)
    p.ekle(silindir(17, 6, (0, y, H), eksen='Y', pah=1.5, seg=3, kenar=48), B)
    p.ekle(silindir(6, 7.5, (0, y, H), eksen='Y', pah=1, seg=2, kenar=32), M)
p.ekle(kutu(24, 12, 30, (0, -28.5, H - 4), pah=2, seg=3), K)          # omuz servosu
p.ekle(kutu(12, 1.5, 16, (0, -35, H - 4), pah=0.5, seg=2), T)         # servo etiketi
govde = p.nesne(kok, (0, 0, 0))

# Omuz -> üst kol
p = Parca('Omuz')
p.ekle(silindir(13, 31, (0, 0, 0), eksen='Y', pah=2, seg=3), K)
p.ekle(kutu(L1, 22, 18, (L1 / 2, 0, 0), pah=6, seg=6), B)
for y in (11.2, -11.2):
    p.ekle(kutu(L1 * 0.55, 1.2, 7, (L1 / 2, y, 0), pah=0.5, seg=2), T)
p.ekle(silindir(12, 25, (L1, 0, 0), eksen='Y', pah=2, seg=3), K)
omuz = p.nesne(govde, (0, 0, H))

# Dirsek -> ön kol
p = Parca('Dirsek')
p.ekle(silindir(8, 30, (0, 0, 0), eksen='Y', pah=1, seg=2), M)
p.ekle(kutu(L2, 16, 14, (L2 / 2, 0, 0), pah=5, seg=6), B)
p.ekle(kutu(16, 17.5, 15.5, (L2 * 0.5, 0, 0), pah=3, seg=4), T)
p.ekle(silindir(10, 21, (L2, 0, 0), eksen='Y', pah=1.5, seg=3), K)
dirsek = p.nesne(omuz, (L1, 0, 0))

# Bilek + avuç
p = Parca('Bilek')
p.ekle(silindir(6.5, 26, (0, 0, 0), eksen='Y', pah=1, seg=2), M)
p.ekle(kutu(22, 66, 20, (15, 0, 0), pah=4, seg=5), B)
p.ekle(kutu(20, 13, 10, (14, 0, 13), pah=2, seg=3), K)               # kıskaç servosu
for z in (5, -5):
    p.ekle(silindir(2.2, 62, (29, 0, z), eksen='Y', pah=0.4, seg=1, kenar=20), M)  # kızaklar
bilek = p.nesne(dirsek, (L2, 0, 0))

# Parmaklar (orijin bilek ekseninde; sadece Y'de kayarlar)
def parmak(ad, yon):
    p = Parca(ad)
    p.ekle(kutu(50, 5, 14, (G - 8, 0, 0), pah=1.8, seg=4), T)
    p.ekle(kutu(26, 1.6, 11, (G, -yon * 2.8, 0), pah=0.6, seg=2), LS)  # iç yüzde lastik ped
    return p

ACIK = 50  # tam açık parmak arası (mm)
parmak_sol = parmak('ParmakSol', +1).nesne(bilek, (0, ACIK / 2 + 2, 0))
parmak_sag = parmak('ParmakSag', -1).nesne(bilek, (0, -(ACIK / 2 + 2), 0))

robot_nesneleri = [kok, taban, govde, omuz, dirsek, bilek, parmak_sol, parmak_sag]

# ---------- GLB dışa aktarım (dinlenme pozunda: kol düz ve yatay) ----------
for ob in bpy.data.objects:
    ob.select_set(ob in robot_nesneleri)
glb = os.path.join(OUT, 'robot_kol.glb')
bpy.ops.export_scene.gltf(filepath=glb, export_format='GLB', use_selection=True,
                          export_yup=True, export_apply=True)
print('GLB yazildi:', glb)

# ---------- önizleme: ev konumuna pozla ----------
def ik(x, y, z):
    yatay = math.hypot(x, y)
    r, zz = yatay - G, z - H
    d = math.hypot(r, zz)
    b = math.acos(max(-1, min(1, (d * d - L1 * L1 - L2 * L2) / (2 * L1 * L2))))
    a = math.atan2(zz, r) + math.atan2(L2 * math.sin(b), L1 + L2 * math.cos(b))
    return math.atan2(y, x), a, b

yaw, a, b = ik(170, 40, 90)
govde.rotation_euler.z = yaw
omuz.rotation_euler.y = -a
dirsek.rotation_euler.y = b
bilek.rotation_euler.y = a - b

# masa, birkaç küçük cisim, ışık, kamera
bpy.ops.mesh.primitive_plane_add(size=2, location=(0.1, 0, 0))
masa = bpy.context.active_object
masa.name = 'Masa'
masa.data.materials.append(malzeme('Masa', (0.42, 0.3, 0.2), 0, 0.8))
renkler = [(0.85, 0.15, 0.1), (0.1, 0.4, 0.85), (0.15, 0.7, 0.3), (0.95, 0.75, 0.1)]
for i, (x, y) in enumerate([(200, -60), (160, 110), (230, 40), (130, -130)]):
    bm = kutu(22, 22, 22, (0, 0, 11), pah=2.5, seg=3)
    me = bpy.data.meshes.new(f'Cisim{i}')
    for v in bm.verts:
        v.co *= MM
    bm.to_mesh(me); bm.free()
    for pl in me.polygons:
        pl.use_smooth = True
    me.materials.append(malzeme(f'Cisim{i}', renkler[i], 0, 0.4))
    ob = bpy.data.objects.new(f'Cisim{i}', me)
    ob.location = (x * MM, y * MM, 0)
    ob.rotation_euler.z = i * 0.6
    scene.collection.objects.link(ob)

bpy.ops.object.light_add(type='AREA', location=(0.15, -0.35, 0.6))
isik = bpy.context.active_object
isik.data.energy = 22
isik.data.size = 0.6
isik.rotation_euler = (math.radians(35), 0, math.radians(-10))
bpy.ops.object.light_add(type='AREA', location=(-0.3, 0.4, 0.4))
dolgu = bpy.context.active_object
dolgu.data.energy = 7
dolgu.data.size = 0.8
dolgu.rotation_euler = (math.radians(-50), math.radians(-30), 0)
dunya = bpy.data.worlds.new('Dunya')
scene.world = dunya
try:
    dunya.use_nodes = True
except Exception:
    pass
arka = dunya.node_tree.nodes.get('Background')
if arka:
    arka.inputs['Color'].default_value = (0.11, 0.12, 0.14, 1)
    arka.inputs['Strength'].default_value = 0.6

bpy.ops.object.camera_add(location=(-0.33, -0.42, 0.32))
kamera = bpy.context.active_object
scene.camera = kamera
hedef = bpy.data.objects.new('KameraHedef', None)
hedef.location = (0.11, 0.0, 0.07)
scene.collection.objects.link(hedef)
iz = kamera.constraints.new('TRACK_TO')
iz.target = hedef
kamera.data.lens = 40

bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'blender', 'robot_kol.blend'))
print('BLEND yazildi')

if ONIZLEME:
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 48
    scene.cycles.use_denoising = True
    scene.cycles.device = 'CPU'
    scene.render.resolution_x, scene.render.resolution_y = 1100, 760
    scene.render.filepath = os.path.join(OUT, 'blender', 'onizleme.png')
    bpy.ops.render.render(write_still=True)
    print('ONIZLEME yazildi')
