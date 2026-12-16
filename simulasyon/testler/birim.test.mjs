// Birim testleri: kinematik, Arduino kodu (bilgisayarda derlenerek), Blender modeli.
// Çalıştırma (simulasyon klasöründen): node --test testler/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const KOK = join(dirname(fileURLToPath(import.meta.url)), '..');
const K = createRequire(import.meta.url)(join(KOK, 'kinematik.js'));
const rad = d => d * Math.PI / 180;
const kutupsal = (r, yawDeg, z) => [r * Math.cos(rad(yawDeg)), r * Math.sin(rad(yawDeg)), z];
const uzaklik = (p, [x, y, z]) => Math.hypot(p.x - x, p.y - y, p.z - z);
function* izgara(adim = 10) {
  for (let x = -100; x <= 200; x += adim)
    for (let y = -200; y <= 200; y += adim)
      for (let z = 0; z <= 230; z += adim) yield [x, y, z];
}

// ---------------- Kinematik ----------------
test('açılış pozu: üst kol dik, ön kol yatay, tutma noktası (115, 0, 142.5)', () => {
  assert.deepEqual(K.EV, { yaw: 0, omuz: 0, dirsek: 0 });
  assert.ok(uzaklik(K.HOME, [115, 0, 142.5]) < 1e-9);
  const J = K.ik(K.HOME.x, K.HOME.y, K.HOME.z);
  assert.ok(Math.abs(J.yaw) < 1e-9 && Math.abs(J.omuz) < 1e-9 && Math.abs(J.dirsek) < 1e-9, JSON.stringify(J));
});

test('ölçüler src/main.cpp ile aynı', () => {
  const ana = readFileSync(join(KOK, '..', 'src', 'main.cpp'), 'utf8');
  const sabit = ad => Number(ana.match(new RegExp(`${ad}\\s*=\\s*([\\d.]+)`))[1]);
  assert.equal(K.H, sabit('PIVOT_H'));
  assert.equal(K.GX, sabit('GRIP_X'));
  assert.equal(K.GZ, sabit('GRIP_Z'));
  assert.equal(K.L1, sabit('L1'));
  assert.equal(K.KISKAC_ACIK, sabit('OPEN_DEG'));
  assert.match(ana, /\{"base",\s*'z',\s*3,\s*-1,\s*2,\s*4,\s*-90,\s*90/);
  assert.match(ana, /\{"shoulder",\s*'y',\s*5,\s*6,\s*7,\s*8,\s*-60,\s*80/);
  assert.match(ana, /\{"elbow",\s*'y',\s*9,\s*-1,\s*12,\s*13,\s*-80,\s*80/);
  assert.match(ana, /\{"grip",\s*'z',\s*10,\s*11,\s*A0,\s*A1,\s*0,\s*60/);
});

test('düz kinematik main.cpp gripPlanar formülüyle aynı', () => {
  for (let i = 0; i < 1000; i++) {
    const J = { yaw: -90 + Math.random() * 180, omuz: -60 + Math.random() * 140, dirsek: -80 + Math.random() * 160 };
    const t2 = rad(J.omuz), phi = rad(J.omuz + J.dirsek);
    const r = 60 * Math.sin(t2) + 115 * Math.cos(phi) + 11.5 * Math.sin(phi);
    const z = 60 * Math.cos(t2) - 115 * Math.sin(phi) + 11.5 * Math.cos(phi);
    assert.ok(uzaklik(K.fk(J), [r * Math.cos(rad(J.yaw)), r * Math.sin(rad(J.yaw)), 71 + z]) < 1e-9);
  }
});

test('ters kinematik -> düz kinematik aynı noktaya döner (0.01 mm), açılar sınırlarda', () => {
  let sayac = 0;
  for (const p of izgara()) {
    const J = K.ik(...p);
    if (!J) continue;
    assert.ok(uzaklik(K.fk(J), p) < 0.01, `${p} -> ${JSON.stringify(K.fk(J))}`);
    for (const n of ['yaw', 'omuz', 'dirsek'])
      assert.ok(J[n] >= K.SINIR[n][0] - 1e-6 && J[n] <= K.SINIR[n][1] + 1e-6, `${p} ${n}=${J[n]}`);
    for (const s of K.servolar(J, 30)) assert.ok(s >= 0 && s <= 180);
    sayac++;
  }
  assert.ok(sayac > 5000, `yeterli erişilebilir nokta yok: ${sayac}`);
});

test('dönme matrisleriyle (Rz·Ry·Ry) düz kinematik analitik çözümle aynı', () => {
  for (let i = 0; i < 2000; i++) {
    const J = { yaw: -90 + Math.random() * 180, omuz: -60 + Math.random() * 140, dirsek: -80 + Math.random() * 160 };
    assert.ok(uzaklik(K.fk(J), K.fkMatris(J)) < 1e-9, JSON.stringify(J));
    const T = K.fkMatrisT(J);
    assert.deepEqual(T[3], [0, 0, 0, 1]);
    // ön kolun yönü: Ry(omuz + dirsek) kadar aşağı eğik, taban yönünde
    assert.ok(Math.abs(T[2][0] + Math.sin(rad(J.omuz + J.dirsek))) < 1e-12);
  }
});

test('görevdeki tüm küplere ve hedeflere uzanılabiliyor (main.cpp: r=120, z=5 ve 45)', () => {
  for (const yaw of [-70, -40, -10, 55, 85, 25])
    for (const z of [5, 45]) {
      const J = K.ik(...kutupsal(120, yaw, z));
      assert.ok(J, `yaw=${yaw} z=${z}`);
      assert.ok(Math.abs(J.yaw - yaw) < 1e-9);
    }
  // tabanı döndürmek yarıçapı ve yüksekliği değiştirmez: -90..90 arası her açı erişilebilir
  for (let yaw = -90; yaw <= 90; yaw += 5) assert.ok(K.ik(...kutupsal(120, yaw, 45)), `yaw=${yaw}`);
});

test('ulaşılamaz noktalar reddediliyor', () => {
  assert.equal(K.ik(150, 0, 1), null, 'masanın içine');
  assert.equal(K.ik(250, 0, 50), null, 'çok uzak');
  assert.equal(K.ik(5, 5, 120), null, 'tabanın tam üstü');
  assert.equal(K.ik(-120, 10, 80), null, 'robotun arkası (taban sınırı ±90°)');
  assert.equal(K.ik(45, 0, 30), null, 'karton tabanın içine');
  assert.equal(K.ik(115, 0, 260), null, 'çok yüksek');
});

test('2 mm adımlarla gezinirken eklemler sıçramıyor (≤ 20°)', () => {
  let J = { ...K.EV }, p = { ...K.HOME }, adim = 0;
  for (let s = 0; s < 20000; s++) {
    const ax = 'xyz'[s % 3], c = { ...p };
    c[ax] += Math.sin(s * 0.37) > 0 ? 2 : -2;
    const m = K.ik(c.x, c.y, c.z, J);
    if (!m) continue;
    for (const n of ['yaw', 'omuz', 'dirsek']) assert.ok(Math.abs(m[n] - J[n]) <= K.MAKS_SICRAMA, `${n} ${J[n]} -> ${m[n]}`);
    p = c; J = m; adim++;
  }
  assert.ok(adim > 10000, `${adim} adım`);
});

test('servo açıları main.cpp ile aynı (90 + açı, ikiz servolar ters)', () => {
  assert.deepEqual(K.servolar(K.EV, 0), [90, 90, 90, 90, 90, 90]);
  assert.deepEqual(K.servolar({ yaw: -40, omuz: 62, dirsek: -2 }, 30), [50, 152, 28, 88, 120, 60]);
});

// ---------------- Arduino kodu ----------------
const derlemeKlasoru = mkdtempSync(join(tmpdir(), 'robotkol-'));
const kosucu = join(derlemeKlasoru, 'kosucu');
function arduino(satirlar) {
  const r = spawnSync(kosucu, { input: satirlar.join('\n') + '\n', encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
}
const durumOku = satir => {
  const m = satir.match(/(-?[\d.]+) (-?[\d.]+) (-?[\d.]+) \| (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) \| servo ((?:-?\d+ ?){6}) \| pin ((?:-?\d+ ?){6})/);
  const n = s => s.trim().split(' ').map(Number);
  return { x: +m[1], y: +m[2], z: +m[3], eklem: { yaw: +m[4], omuz: +m[5], dirsek: +m[6] }, kiskac: +m[7], servo: n(m[8]), pin: n(m[9]) };
};
const seri = (satirlar, i = 0) => durumOku(arduino(satirlar).split('\n').filter(s => s.startsWith('SERI'))[i]);

test('Arduino kodu uyarısız derleniyor', () => {
  const r = spawnSync('clang++', ['-std=c++17', '-Wall', '-Wextra', '-Werror',
    '-I', join(KOK, 'testler/arduino_mock'), join(KOK, 'testler/arduino_mock/kosucu.cpp'), '-o', kosucu], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
});

test('Arduino ters kinematiği simülasyonla aynı sonucu veriyor', () => {
  const noktalar = [];
  for (let x = -60; x <= 200; x += 13)
    for (let y = -200; y <= 200; y += 17)
      for (let z = 0; z <= 230; z += 11) noktalar.push([x, y, z]);
  const cikti = arduino(noktalar.map(p => `IK ${p.join(' ')}`)).split('\n').filter(s => s.startsWith('IK'));
  assert.equal(cikti.length, noktalar.length);
  let ortak = 0;
  noktalar.forEach(([x, y, z], i) => {
    const js = K.ik(x, y, z), c = cikti[i].split(' ');
    if (c[1] === 'yok') { assert.equal(js, null, `JS ulaşıyor, Arduino ulaşmıyor: ${x},${y},${z}`); return; }
    assert.ok(js, `Arduino ulaşıyor, JS ulaşmıyor: ${x},${y},${z}`);
    const [yaw, omuz, dirsek] = c.slice(2).map(Number);
    assert.ok(Math.abs(yaw - js.yaw) < 0.01 && Math.abs(omuz - js.omuz) < 0.01 && Math.abs(dirsek - js.dirsek) < 0.01,
      `${x},${y},${z}: arduino ${yaw},${omuz},${dirsek} js ${js.yaw},${js.omuz},${js.dirsek}`);
    ortak++;
  });
  assert.ok(ortak > 1000, `${ortak} ortak nokta`);
});

test('Arduino açılışta açılış pozunda, servolar main.cpp pinlerinde ve sıçramasız başlıyor', () => {
  const ilk = arduino([]).split('\n')[0];
  const d = durumOku(ilk);
  assert.deepEqual([d.x, d.y, d.z, d.kiskac], [115, 0, 142.5, 0]);
  assert.deepEqual(d.pin, [3, 5, 6, 9, 10, 11]);
  assert.deepEqual(d.servo, [90, 90, 90, 90, 90, 90]);
  assert.match(ilk, /erken 1/, 'açı attach() öncesi yazılmalı');
});

test('Arduino klavye komutları doğru ekseni 5 mm hareket ettiriyor', () => {
  const H = K.HOME;
  const beklenen = { w: [H.x, 0, H.z + 5], s: [H.x, 0, H.z - 5], a: [H.x, 5, H.z], d: [H.x, -5, H.z], r: [H.x + 5, 0, H.z], f: [H.x - 5, 0, H.z] };
  for (const [tus, p] of Object.entries(beklenen)) {
    const d = seri([`SERI ${tus}\\n`]);
    assert.ok(uzaklik(d, p) < 0.01, `tuş ${tus}: ${JSON.stringify(d)}`);
  }
  assert.ok(Math.abs(seri(['SERI rrrr\\n']).x - (H.x + 20)) < 0.01, '"rrrr" 4 adım ilerlemeli');
});

test('Arduino kıskaç ve sıfırlama komutları', () => {
  const out = arduino(['SERI oooooo\\n', 'SERI k\\n', 'SERI kkkkkkkkkkkkkkkkk\\n', 'SERI ooo\\n', 'SERI rrrrwwwaa\\n', 'SERI v\\n'])
    .split('\n').filter(s => s.startsWith('SERI')).map(durumOku);
  assert.equal(out[0].kiskac, 30);
  assert.deepEqual(out[0].servo.slice(4), [120, 60], 'kıskaç servoları ters dönmeli');
  assert.equal(out[1].kiskac, 25);
  assert.equal(out[2].kiskac, 0, 'kıskaç 0 altına inmemeli');
  assert.equal(out[3].kiskac, 15);
  const sifir = out[5];
  assert.deepEqual([sifir.x, sifir.y, sifir.z, sifir.kiskac], [115, 0, 142.5, 0]);
  assert.deepEqual(sifir.servo, [90, 90, 90, 90, 90, 90]);
});

test('Arduino sınırda durur ve uyarı verir', () => {
  const out = arduino(['SERI ' + 's'.repeat(60) + '\\n']);
  const d = durumOku(out.split('\n').find(s => s.startsWith('SERI')));
  assert.ok(d.z >= K.Z_MIN && d.z < K.Z_MIN + 5, `z=${d.z}`);
  assert.match(out, /Ulasilamaz konum/);
});

test('Arduino simülasyonun J komutunu işliyor, servolar simülasyondakiyle aynı', () => {
  const out = arduino(['SERI J-40,62,-2,30\\n']).split('\n');
  const d = durumOku(out.find(s => s.startsWith('SERI')));
  const J = { yaw: -40, omuz: 62, dirsek: -2 };
  assert.deepEqual([d.eklem.yaw, d.eklem.omuz, d.eklem.dirsek, d.kiskac], [-40, 62, -2, 30]);
  assert.deepEqual(d.servo, K.servolar(J, 30));
  assert.ok(uzaklik(d, Object.values(K.fk(J))) < 0.01);
  // yumuşatma: her 15 ms'de en fazla ~1.5° değişim
  assert.ok(Number(out.find(s => s.startsWith('MAKSADIM')).split(' ')[1]) <= 2);
});

test('Arduino P komutunu (x,y,z,kıskaç) işliyor', () => {
  const [x, y, z] = kutupsal(120, 55, 45);
  const d = seri([`SERI P${Math.round(x)},${Math.round(y)},${Math.round(z)},20\\n`]);
  assert.ok(uzaklik(d, [Math.round(x), Math.round(y), Math.round(z)]) < 0.01);
  assert.equal(d.kiskac, 20);
});

test('Arduino bozuk, sınır dışı veya ulaşılamaz komutları yok sayıyor', () => {
  const out = arduino(['SERI P1,2\\n', 'SERI P999,0,50,50\\n', 'SERI Pabc,def\\n', 'SERI J0,95,0,0\\n', 'SERI J-100,0,0,0\\n', 'SERI J1,2\\n'])
    .split('\n').filter(s => s.startsWith('SERI')).map(durumOku);
  for (const d of out) assert.deepEqual([d.x, d.y, d.z, d.kiskac], [115, 0, 142.5, 0]);
});

// ---------------- Blender modeli ----------------
function glbOku(yol) {
  const b = readFileSync(yol);
  assert.equal(b.readUInt32LE(0), 0x46546c67, 'glTF imzası');
  assert.equal(b.readUInt32LE(4), 2, 'glTF sürüm 2');
  const len = b.readUInt32LE(12);
  return { json: JSON.parse(b.subarray(20, 20 + len).toString()), bayt: b };
}

test('Blender modeli doğru eklem hiyerarşisine ve ölçülere sahip', () => {
  const { json } = glbOku(join(KOK, 'robot_kol.glb'));
  const ad = n => json.nodes.find(x => x.name === n);
  const indeks = n => json.nodes.findIndex(x => x.name === n);
  const zincir = [['Robot', 'Govde'], ['Govde', 'Omuz'], ['Omuz', 'Dirsek'], ['Dirsek', 'ParmakSol'], ['Dirsek', 'ParmakSag'], ['Robot', 'Taban_Sabit']];
  for (const [ebeveyn, cocuk] of zincir)
    assert.ok((ad(ebeveyn).children || []).includes(indeks(cocuk)), `${cocuk}, ${ebeveyn} altında olmalı`);
  // glTF eksenleri: x ileri, y yukarı, z = robotun sağı
  const t = n => (ad(n).translation || [0, 0, 0]).map(v => v * 1000);
  const yakin = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 0.01);
  assert.ok(Math.abs(t('Govde')[1] + t('Omuz')[1] - K.H) < 0.01, 'omuz yüksekliği H');
  assert.ok(yakin(t('Dirsek'), [0, K.L1, 0]), 'üst kol L1 (dik)');
  assert.ok(yakin(t('ParmakSol'), [55, K.GZ, -6.5]) && yakin(t('ParmakSag'), [55, K.GZ, 6.5]), 'çene menteşeleri');
  for (const n of json.nodes) assert.ok(!n.rotation && !n.scale, `${n.name} dinlenme pozunda olmalı`);
  for (const m of json.meshes) for (const p of m.primitives) assert.ok('NORMAL' in p.attributes, `${m.name} normalleri`);
  assert.ok(json.materials.length >= 4);
});

test('robot_model.js güncel GLB dosyasını içeriyor', () => {
  const { bayt } = glbOku(join(KOK, 'robot_kol.glb'));
  const js = readFileSync(join(KOK, 'robot_model.js'), 'utf8');
  const b64 = js.match(/window\.ROBOT_GLB = "([^"]+)"/)[1];
  assert.ok(Buffer.from(b64, 'base64').equals(bayt), 'node araclar/model_gom.mjs çalıştırın');
});
