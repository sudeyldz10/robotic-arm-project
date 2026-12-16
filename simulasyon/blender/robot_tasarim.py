"""
Karton / dondurma çubuğu robot kolu (gorseller/robot_kol.jpg) Blender'da modeller,
.blend olarak kaydeder, GLB olarak dışa aktarır ve bir önizleme görüntüsü alır.

Çalıştırma (simulasyon klasöründen):
  /Applications/Blender.app/Contents/MacOS/Blender -b -P blender/robot_tasarim.py -- <cikis_klasoru>

Ölçüler mm; Blender'a metre olarak yazılır (0.001 ile çarpılır).
Eksenler: X ileri, Y sol, Z yukarı (robot koordinatları ile aynı).
Her eklem nesnesinin orijini kendi dönme ekseni üzerindedir. Dinlenme pozu = açılış pozu
(tüm eklemler 0: üst kol dik, ön kol yatay, kıskaç kapalı):
  Robot (boş) -> Taban_Sabit                      karton taban, 3 katman
              -> Govde      (Z ekseninde döner)   döner tabla, omuz servoları (pin 5, 6)
                 -> Omuz    (Y ekseninde döner)   çift dondurma çubuğu üst kol, dirsek servosu (pin 9)
                    -> Dirsek (Y ekseninde döner) ön kol, kıskaç servoları (pin 10, 11)
                       -> ParmakSol, ParmakSag    çeneler (Z ekseninde döner)
"""
import bpy, bmesh, math, os, sys
from mathutils import Vector, Matrix

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = os.path.abspath(ARGS[0] if ARGS else os.path.join(os.path.dirname(__file__), '..'))
ONIZLEME = '--onizleme-yok' not in ARGS

# src/main.cpp ve kinematik.js ile aynı ölçüler (mm)
H, L1, GX, GZ = 71, 60, 115, 11.5
GOVDE_Z = 40              # döner tablanın oturduğu yükseklik (karton tabanın üstü)
PARMAK_X, PARMAK_Y = 55, 6.5   # çene menteşeleri (ön kol çerçevesinde), çene uzunluğu 83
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

KARTON  = malzeme('Karton',        (0.36, 0.21, 0.09), 0.0, 0.95)
KARTON2 = malzeme('Karton_Acik',   (0.46, 0.29, 0.13), 0.0, 0.95)
CUBUK   = malzeme('Dondurma_Cubugu', (0.78, 0.58, 0.33), 0.0, 0.7)
SERVO   = malzeme('SG90_Mavi',     (0.02, 0.07, 0.32), 0.0, 0.45)
BEYAZ   = malzeme('Servo_Kolu',    (0.92, 0.92, 0.92), 0.0, 0.4)
ETIKET  = malzeme('Etiket',        (0.85, 0.15, 0.45), 0.0, 0.5)
MALZ = [KARTON, KARTON2, CUBUK, SERVO, BEYAZ, ETIKET]
KA, KA2, CU, SV, BY, ET = range(6)


# ---------- geometri yardımcıları (mm cinsinden) ----------
def pahla(bm, genislik, segment):
    """Keskin kenarları yuvarlat (bevel)."""
    if genislik <= 0:
        return
    kenarlar = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > 0.6]
    bmesh.ops.bevel(bm, geom=kenarlar, offset=genislik, segments=segment, profile=0.5,
                    affect='EDGES', clamp_overlap=True)

def kutu(sx, sy, sz, merkez, pah=0.6, seg=2):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = Vector((v.co.x * sx, v.co.y * sy, v.co.z * sz))
    pahla(bm, pah, seg)
    bmesh.ops.translate(bm, vec=Vector(merkez), verts=bm.verts)
    return bm

def silindir(r, boy, merkez, eksen='Z', pah=0.4, seg=2, kenar=32):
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

def cubuk(boy, en, kalinlik, merkez, yon='X', kalinlik_ekseni='Y'):
    """Yuvarlak uçlu dondurma çubuğu. yon: uzunluk ekseni, kalinlik_ekseni: ince kenar ekseni."""
    bm = bmesh.new()
    r = en / 2
    kenar = 12
    noktalar = []
    for i in range(kenar + 1):                       # sağ yarım daire
        a = -math.pi / 2 + math.pi * i / kenar
        noktalar.append((boy / 2 - r + r * math.cos(a), r * math.sin(a)))
    for i in range(kenar + 1):                       # sol yarım daire
        a = math.pi / 2 + math.pi * i / kenar
        noktalar.append((-boy / 2 + r + r * math.cos(a), r * math.sin(a)))
    alt = [bm.verts.new((u, v, -kalinlik / 2)) for u, v in noktalar]
    ust = [bm.verts.new((u, v, kalinlik / 2)) for u, v in noktalar]
    bm.faces.new(list(reversed(alt)))
    bm.faces.new(ust)
    n = len(noktalar)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new([alt[i], alt[j], ust[j], ust[i]])
    pahla(bm, 0.35, 1)
    # yerel: uzunluk X, en Y, kalınlık Z  ->  istenen eksenlere çevir
    eksen = {'X': Vector((1, 0, 0)), 'Y': Vector((0, 1, 0)), 'Z': Vector((0, 0, 1))}
    u, k = eksen[yon], eksen[kalinlik_ekseni]
    v = k.cross(u)
    donus = Matrix((u, v, k)).transposed()
    bmesh.ops.transform(bm, matrix=donus.to_4x4(), verts=bm.verts)
    bmesh.ops.translate(bm, vec=Vector(merkez), verts=bm.verts)
    return bm

def sg90(parca, merkez, eksen='Y'):
    """SG90 servo kutusu (22.5 x 12.2 x 22.7) + etiket; eksen: kutunun ince olduğu yön."""
    x, y, z = merkez
    if eksen == 'Y':
        parca.ekle(kutu(22.5, 12.2, 22.7, (x, y, z), pah=0.8), SV)
        parca.ekle(kutu(14, 12.6, 6, (x, y, z + 3), pah=0.2), ET)
    else:   # 'X'
        parca.ekle(kutu(12.2, 22.5, 22.7, (x, y, z), pah=0.8), SV)
        parca.ekle(kutu(12.6, 14, 6, (x, y, z + 3), pah=0.2), ET)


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

# Sabit karton taban: 3 katman (kinematik.js zemin() ile aynı ölçüler)
p = Parca('Taban_Sabit')
p.ekle(kutu(170, 130, 14, (0, 0, 7), pah=1.2), KA)
p.ekle(kutu(140, 110, 14, (0, 0, 21), pah=1.2), KA2)
p.ekle(kutu(100, 80, 12, (0, 0, 34), pah=1.2), KA)
sg90(p, (0, 0, 20), eksen='Y')    # taban servosu (pin 3), tabanın içinde
taban = p.nesne(kok)

# Döner tabla + omuz braketleri + omuz servoları (orijin tabla merkezinde, z = 40)
p = Parca('Govde')
p.ekle(kutu(96, 80, 6, (0, 0, 3), pah=1), KA2)
for s in (1, -1):
    p.ekle(kutu(40, 6, 40, (0, s * 24, 26), pah=1), KA)            # karton braket
    sg90(p, (0, s * 38.4, 36.3), eksen='Y')                         # omuz servosu (pin 5 / 6)
    p.ekle(silindir(6, 2.5, (0, s * 28.5, H - GOVDE_Z), eksen='Y'), BY)   # servo kolu
govde = p.nesne(kok, (0, 0, GOVDE_Z))

# Üst kol: iki katman çift dondurma çubuğu, dik (orijin omuz ekseninde)
p = Parca('Omuz')
for s in (1, -1):
    for x in (-8, 8):
        p.ekle(cubuk(88, 16, 2.5, (x, s * 12, 30), yon='Z', kalinlik_ekseni='Y'), CU)
p.ekle(kutu(14, 18, 20, (0, 0, 30), pah=1), KA2)                     # aradaki karton takoz
sg90(p, (0, 26.4, L1 - 5), eksen='Y')                                # dirsek servosu (pin 9)
p.ekle(silindir(6, 2.5, (0, 16.5, L1), eksen='Y'), BY)
p.ekle(silindir(3, 6, (0, -17, L1), eksen='Y'), BY)                  # karşı taraftaki pim
omuz = p.nesne(govde, (0, 0, H - GOVDE_Z))

# Ön kol: üstte ve altta yatay çubuk, uçta kıskaç plakası ve iki kıskaç servosu
p = Parca('Dirsek')
for s in (1, -1):
    p.ekle(cubuk(62, 16, 2.5, (17, 0, s * 11), yon='X', kalinlik_ekseni='Y'), CU)
p.ekle(kutu(30, 6, 30, (0, 0, 0), pah=1), KA2)
p.ekle(kutu(38, 40, 6, (51, 0, 0), pah=1), KA)                       # kıskaç plakası
for s in (1, -1):
    p.ekle(kutu(22.5, 12.2, 22.7, (49.75, s * 9, -14.35), pah=0.8), SV)   # kıskaç servoları (pin 10 / 11)
    p.ekle(silindir(5.5, 2.5, (PARMAK_X, s * 9, 4.25)), BY)
dirsek = p.nesne(omuz, (0, 0, L1))

# Çeneler: dondurma çubuğu, menteşe orijinde, Z ekseninde döner
def parmak(ad):
    p = Parca(ad)
    p.ekle(cubuk(83, 14, 3, (37.5, 0, 0), yon='X', kalinlik_ekseni='Y'), CU)
    return p

parmak_sol = parmak('ParmakSol').nesne(dirsek, (PARMAK_X, PARMAK_Y, GZ))
parmak_sag = parmak('ParmakSag').nesne(dirsek, (PARMAK_X, -PARMAK_Y, GZ))

robot_nesneleri = [kok, taban, govde, omuz, dirsek, parmak_sol, parmak_sag]

# ---------- GLB dışa aktarım (dinlenme pozunda) ----------
for ob in bpy.data.objects:
    ob.select_set(ob in robot_nesneleri)
glb = os.path.join(OUT, 'robot_kol.glb')
bpy.ops.export_scene.gltf(filepath=glb, export_format='GLB', use_selection=True,
                          export_yup=True, export_apply=True)
print('GLB yazildi:', glb)

# ---------- önizleme: kırmızı küpü tutarken ----------
govde.rotation_euler.z = math.radians(-25)
omuz.rotation_euler.y = math.radians(40)
dirsek.rotation_euler.y = math.radians(10)
parmak_sol.rotation_euler.z = math.radians(15)
parmak_sag.rotation_euler.z = math.radians(-15)

bpy.ops.mesh.primitive_plane_add(size=2, location=(0.1, 0, 0))
masa = bpy.context.active_object
masa.name = 'Masa'
masa.data.materials.append(malzeme('Masa', (0.3, 0.2, 0.12), 0, 0.8))
renkler = [(0.85, 0.15, 0.12), (0.12, 0.6, 0.3), (0.15, 0.3, 0.85)]
for i, yaw in enumerate((-70, -40, -10)):
    bm = kutu(10, 10, 10, (0, 0, 5), pah=0.6)
    me = bpy.data.meshes.new(f'Kup{i}')
    for v in bm.verts:
        v.co *= MM
    bm.to_mesh(me); bm.free()
    me.materials.append(malzeme(f'Kup{i}', renkler[i], 0, 0.5))
    ob = bpy.data.objects.new(f'Kup{i}', me)
    a = math.radians(yaw)
    ob.location = (120 * math.cos(a) * MM, 120 * math.sin(a) * MM, 0)
    scene.collection.objects.link(ob)

bpy.ops.object.light_add(type='AREA', location=(0.1, -0.3, 0.45))
isik = bpy.context.active_object
isik.data.energy = 9
isik.data.size = 0.5
isik.rotation_euler = (math.radians(35), 0, math.radians(-10))
bpy.ops.object.light_add(type='AREA', location=(-0.25, 0.3, 0.3))
dolgu = bpy.context.active_object
dolgu.data.energy = 3
dolgu.data.size = 0.6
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

bpy.ops.object.camera_add(location=(-0.2, -0.36, 0.26))
kamera = bpy.context.active_object
scene.camera = kamera
hedef = bpy.data.objects.new('KameraHedef', None)
hedef.location = (0.04, -0.02, 0.07)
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
