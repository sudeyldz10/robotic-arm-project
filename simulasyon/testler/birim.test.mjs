// Birim testleri: kinematik, Arduino kodu (bilgisayarda derlenerek), Blender modeli.
// Çalıştırma: node --test testler/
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
const robot = (r, yawDeg, z) => ({ x: r * Math.cos(rad(yawDeg)), y: r * Math.sin(rad(yawDeg)), z });

// ---------------- Kinematik ----------------
test('ev konumuna ulaşılabiliyor', () => {
  assert.ok(K.ik(K.HOME.x, K.HOME.y, K.HOME.z));
});

test('ters kinematik -> düz kinematik aynı noktaya döner (0.01 mm)', () => {
  let sayac = 0;
  for (let x = -100; x <= 320; x += 10)
    for (let y = -300; y <= 300; y += 10)
      for (let z = 0; z <= 270; z += 10) {
        const J = K.ik(x, y, z);
        if (!J) continue;
        const p = K.fk(J);
        assert.ok(Math.hypot(p.x - x, p.y - y, p.z - z) < 0.01, `(${x},${y},${z}) -> ${JSON.stringify(p)}`);
        sayac++;
      }
  assert.ok(sayac > 5000, `yeterli erişilebilir nokta yok: ${sayac}`);
});

test('masadaki tüm cisim konumlarına ve bırakma alanına uzanılabiliyor', () => {
  // simülasyon cisimleri r=130..240 mm, yaw=-45..80° aralığında dizer; kıskaç yüksekliği 11-13 mm
  for (let r = 130; r <= 240; r += 5)
    for (let yaw = -45; yaw <= 80; yaw += 5)
      for (const z of [11, 13, 40])
        assert.ok(K.ik(...Object.values(robot(r, yaw, z))), `r=${r} yaw=${yaw} z=${z}`);
  // bırakma alanının köşeleri (merkez x=33, y=-187, 80x80)
  for (const dx of [-30, 0, 30]) for (const dy of [-30, 0, 30])
    assert.ok(K.ik(33 + dx, -187 + dy, 30), `alan ${dx},${dy}`);
});

test('ulaşılamaz noktalar reddediliyor', () => {
  assert.equal(K.ik(150, 0, 5), null, 'masanın içine');
  assert.equal(K.ik(400, 0, 50), null, 'çok uzak');
  assert.equal(K.ik(40, 0, 80), null, 'gövdeye çok yakın');
  assert.equal(K.ik(-150, 10, 80), null, 'robotun arkası (taban sınırı ±90°)');
  assert.equal(K.ik(150, 0, 300), null, 'Z_MAX üstü');
});

test('eklem açıları servo sınırları içinde', () => {
  for (let x = -100; x <= 320; x += 15)
    for (let y = -300; y <= 300; y += 15)
      for (let z = 0; z <= 270; z += 15) {
        const J = K.ik(x, y, z);
        if (!J) continue;
        for (const s of K.servolar(J, 50)) assert.ok(s >= 0 && s <= 180);
      }
});

// ---------------- Matris tabanlı kinematik (DH + Jacobian) ----------------
const thRad = J => [J.yaw * Math.PI / 180, J.a * Math.PI / 180, -J.b * Math.PI / 180];

test('DH matrisli düz kinematik, analitik düz kinematikle aynı (1e-9 mm)', () => {
  for (let i = 0; i < 2000; i++) {
    const J = { yaw: -90 + Math.random() * 180, a: Math.random() * 180, b: Math.random() * 160 };
    const [x, y, z] = K.fkMatris(thRad(J)), p = K.fk(J);
    assert.ok(Math.hypot(x - p.x, y - p.y, z - p.z) < 1e-9, JSON.stringify(J));
  }
});

test('T04 matrisi: kıskaç her açıda yatay ve tabanla aynı yöne bakıyor', () => {
  for (let i = 0; i < 500; i++) {
    const J = { yaw: -90 + Math.random() * 180, a: Math.random() * 180, b: Math.random() * 160 };
    const T = K.fkMatrisT(thRad(J));
    const yaw = J.yaw * Math.PI / 180;
    assert.ok(Math.abs(T[2][0]) < 1e-12, 'kıskaç ekseninin z bileşeni 0 olmalı');
    assert.ok(Math.abs(T[0][0] - Math.cos(yaw)) < 1e-12 && Math.abs(T[1][0] - Math.sin(yaw)) < 1e-12);
    assert.deepEqual(T[3], [0, 0, 0, 1]);
  }
});

test('ikMatris ev konumunda analitik çözümü veriyor', () => {
  const m = K.ikMatris(150, 0, 110), a = K.ik(150, 0, 110);
  assert.ok(Math.abs(m.yaw) < 1e-6);
  assert.ok(Math.abs(m.a - a.a) < 0.01 && Math.abs(m.b - a.b) < 0.01, JSON.stringify(m));
});

test('ikMatris tüm çalışma alanında analitik ik ile aynı (ulaşılabilirlik + 0.05°)', () => {
  let ortak = 0, maksIter = 0;
  for (let x = -100; x <= 320; x += 10)
    for (let y = -300; y <= 300; y += 10)
      for (let z = 0; z <= 270; z += 10) {
        const a = K.ik(x, y, z), m = K.ikMatris(x, y, z);
        assert.equal(!!m, !!a, `(${x},${y},${z}) analitik=${!!a} matris=${!!m}`);
        if (!a) continue;
        assert.ok(Math.abs(a.yaw - m.yaw) < 0.05 && Math.abs(a.a - m.a) < 0.05 && Math.abs(a.b - m.b) < 0.05,
          `(${x},${y},${z}) analitik ${JSON.stringify(a)} matris ${JSON.stringify(m)}`);
        const [px, py, pz] = K.fkMatris(thRad(m));
        assert.ok(Math.hypot(px - x, py - y, pz - z) < 0.01);
        maksIter = Math.max(maksIter, m.iter);
        ortak++;
      }
  assert.ok(ortak > 25000, `${ortak} nokta`);
  assert.ok(maksIter <= 20, `soğuk başlangıçta en fazla ${maksIter} iterasyon`);
});

test('ikMatris önceki çözümden başlayınca ≤3 iterasyonda yakınsıyor ve yolda çözüm kaybetmiyor', () => {
  let J = K.ikMatris(150, 0, 110), p = { x: 150, y: 0, z: 110 }, adim = 0;
  for (let s = 0; s < 20000; s++) {
    const ax = 'xyz'[s % 3], c = { ...p };
    c[ax] += Math.sin(s * 0.37) > 0 ? 2 : -2;   // simülasyondaki gibi kare başına ~2 mm
    const a = K.ik(c.x, c.y, c.z), m = K.ikMatris(c.x, c.y, c.z, J);
    assert.equal(!!m, !!a, `(${c.x},${c.y},${c.z}) sıcak başlangıçta`);
    if (!m) continue;
    assert.ok(m.iter <= 3, `${m.iter} iterasyon`);
    p = c; J = m; adim++;
  }
  assert.ok(adim > 10000);
});

test('ikMatris geriye uzanan ve ulaşılamaz çözümleri reddediyor', () => {
  assert.equal(K.ikMatris(-100, -110, 170), null, 'robotun arkası (omzun üstünden çözüm olmamalı)');
  assert.equal(K.ikMatris(150, 0, 5), null);
  assert.equal(K.ikMatris(400, 0, 50), null);
  assert.equal(K.ikMatris(40, 0, 80), null);
  assert.ok(K.ikMatris(0, -200, 60), 'tam -90° taban açısı geçerli');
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
  const [, x, y, z, g, s0, s1, s2, s3] = satir.match(/(-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (\d+) \| (-?\d+) (-?\d+) (-?\d+) (-?\d+)/).map(Number);
  return { x, y, z, g, servo: [s0, s1, s2, s3] };
};

test('Arduino kodu uyarısız derleniyor', () => {
  const r = spawnSync('clang++', ['-std=c++17', '-Wall', '-Wextra', '-Werror',
    '-I', join(KOK, 'testler/arduino_mock'), join(KOK, 'testler/arduino_mock/kosucu.cpp'), '-o', kosucu], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
});

test('Arduino ters kinematiği simülasyonla aynı sonucu veriyor', () => {
  const noktalar = [];
  for (let x = -60; x <= 310; x += 17)
    for (let y = -290; y <= 290; y += 23)
      for (let z = 0; z <= 270; z += 19) noktalar.push([x, y, z]);
  const cikti = arduino(noktalar.map(p => `IK ${p.join(' ')}`)).split('\n').filter(s => s.startsWith('IK'));
  assert.equal(cikti.length, noktalar.length);
  let ortak = 0;
  noktalar.forEach(([x, y, z], i) => {
    const js = K.ik(x, y, z), c = cikti[i].split(' ');
    if (c[1] === 'yok') { assert.equal(js, null, `JS ulaşıyor, Arduino ulaşmıyor: ${x},${y},${z}`); return; }
    assert.ok(js, `Arduino ulaşıyor, JS ulaşmıyor: ${x},${y},${z}`);
    const [yaw, a, b] = c.slice(2).map(Number);
    assert.ok(Math.abs(yaw - js.yaw) < 0.01 && Math.abs(a - js.a) < 0.01 && Math.abs(b - js.b) < 0.01,
      `${x},${y},${z}: arduino ${yaw},${a},${b} js ${js.yaw},${js.a},${js.b}`);
    ortak++;
  });
  assert.ok(ortak > 300);
});

test('Arduino açılışta ev konumunda, servolar doğru pinlerde ve sıçramasız başlıyor', () => {
  const ilk = arduino([]).split('\n')[0];
  const d = durumOku(ilk);
  assert.deepEqual([d.x, d.y, d.z, d.g], [150, 0, 110, 100]);
  assert.match(ilk, /pin 3 5 6 9/);
  assert.match(ilk, /erken 1/, 'açı attach() öncesi yazılmalı');
});

test('Arduino klavye komutları doğru ekseni 5 mm hareket ettiriyor', () => {
  // w yukarı, s aşağı, a sol, d sağ, r ileri, f geri
  const beklenen = { w: [150, 0, 115], s: [150, 0, 105], a: [150, 5, 110], d: [150, -5, 110], r: [155, 0, 110], f: [145, 0, 110] };
  for (const [tus, [x, y, z]] of Object.entries(beklenen)) {
    const satir = arduino([`SERI ${tus}\\n`]).split('\n').find(s => s.startsWith('SERI'));
    const d = durumOku(satir);
    assert.deepEqual([d.x, d.y, d.z], [x, y, z], `tuş ${tus}`);
  }
  const d = durumOku(arduino(['SERI rrrr\\n']).split('\n').find(s => s.startsWith('SERI')));
  assert.equal(d.x, 170, '"rrrr" 4 adım ilerlemeli');
  // eski tuşlar artık hareket ettirmemeli / sıfırlamamalı
  const eski = durumOku(arduino(['SERI rr\\n', 'SERI h\\n']).split('\n').filter(s => s.startsWith('SERI'))[1]);
  assert.equal(eski.x, 160, '"h" artık sıfırlamamalı');
});

test('Arduino kıskaç ve sıfırlama komutları', () => {
  const out = arduino(['SERI kkk\\n', 'SERI o\\n', 'SERI rrrrwwwaa\\n', 'SERI v\\n']).split('\n').filter(s => s.startsWith('SERI'));
  assert.equal(durumOku(out[0]).g, 70);
  assert.equal(durumOku(out[1]).g, 80);
  const sifir = durumOku(out[3]);
  assert.deepEqual([sifir.x, sifir.y, sifir.z, sifir.g], [150, 0, 110, 100]);
  assert.deepEqual(sifir.servo, durumOku(arduino([]).split('\n')[0]).servo);
});

test('Arduino sınırda durur ve uyarı verir', () => {
  const out = arduino(['SERI ' + 's'.repeat(40) + '\\n']);
  const d = durumOku(out.split('\n').find(s => s.startsWith('SERI')));
  assert.ok(d.z >= K.Z_MIN && d.z < K.Z_MIN + 5, `z=${d.z}`);
  assert.match(out, /Ulasilamaz konum/);
});

test('Arduino simülasyon komutunu (P x,y,z,g) işliyor, servolar simülasyondakiyle aynı', () => {
  const out = arduino(['SERI P200,50,30,40\\n']).split('\n');
  const d = durumOku(out.find(s => s.startsWith('SERI')));
  assert.deepEqual([d.x, d.y, d.z, d.g], [200, 50, 30, 40]);
  const beklenen = K.servolar(K.ik(200, 50, 30), 40);
  d.servo.forEach((s, i) => assert.ok(Math.abs(s - beklenen[i]) <= 1, `servo ${i}: ${s} / ${beklenen[i]}`));
  // yumuşatma: her 15 ms'de en fazla ~1.5° değişim
  assert.ok(Number(out.find(s => s.startsWith('MAKSADIM')).split(' ')[1]) <= 2);
});

test('Arduino bozuk veya ulaşılamaz P komutlarını yok sayıyor', () => {
  const out = arduino(['SERI P1,2\\n', 'SERI P999,0,50,50\\n', 'SERI Pabc,def\\n']).split('\n').filter(s => s.startsWith('SERI'));
  for (const s of out) {
    const d = durumOku(s);
    assert.deepEqual([d.x, d.y, d.z], [150, 0, 110]);
  }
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
  const zincir = [['Robot', 'Govde'], ['Govde', 'Omuz'], ['Omuz', 'Dirsek'], ['Dirsek', 'Bilek'], ['Bilek', 'ParmakSol'], ['Bilek', 'ParmakSag'], ['Robot', 'Taban_Sabit']];
  for (const [ebeveyn, cocuk] of zincir)
    assert.ok((ad(ebeveyn).children || []).includes(indeks(cocuk)), `${cocuk}, ${ebeveyn} altında olmalı`);
  const t = n => (ad(n).translation || [0, 0, 0]).map(v => v * 1000);
  const yakin = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 0.01);
  assert.ok(yakin(t('Omuz'), [0, K.H, 0]), 'omuz yüksekliği H');
  assert.ok(yakin(t('Dirsek'), [K.L1, 0, 0]), 'üst kol L1');
  assert.ok(yakin(t('Bilek'), [K.L2, 0, 0]), 'ön kol L2');
  assert.ok(yakin(t('ParmakSol'), [0, 0, -27]) && yakin(t('ParmakSag'), [0, 0, 27]), 'parmaklar tam açık');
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

// ---------------- Vision: el hareketi tanıma ----------------
const EL = createRequire(import.meta.url)(join(KOK, 'el_kontrol.js'));
const { sahteEl } = await import('./sahte_el.mjs');
const kareler = (d, el, n = 5) => { let r; for (let i = 0; i < n; i++) r = d.kare(el); return r; };

test('vision: referans fotoğraflardaki açık el yönleri doğru komutu veriyor', () => {
  for (const [aci, beklenen] of [[90, 'yukari'], [-90, 'asagi'], [180, 'sol'], [0, 'sag'], [100, 'yukari'], [-170, 'sol']]) {
    const r = kareler(EL.olustur(), sahteEl({ aci }));
    assert.deepEqual([...r.komutlar], [beklenen], `açı ${aci}`);
  }
});

test('vision: çapraz el veya elin kaybolması kolu durduruyor', () => {
  const d = EL.olustur();
  kareler(d, sahteEl({ aci: 90 }));
  assert.equal(kareler(d, sahteEl({ aci: 45 })).komutlar.size, 0);
  kareler(d, sahteEl({ aci: 90 }));
  assert.equal(kareler(d, null, EL.KAYIP_KARE).komutlar.size, 0);
});

test('vision: 2 parmak ileri, 1 parmak geri; elin uzaklığı önemsiz', () => {
  const d = EL.olustur();
  assert.equal(kareler(d, sahteEl({ parmak: 1, aci: 180 })).komutlar.size, 0, 'yana bakan tek parmak: dur');
  for (const boy of [60, 100, 150]) for (const aci of [90, 45]) {
    assert.deepEqual([...kareler(d, sahteEl({ parmak: 2, boy, aci })).komutlar], ['ileri']);
    assert.deepEqual([...kareler(d, sahteEl({ parmak: 1, boy, aci })).komutlar], ['geri']);
  }
  assert.deepEqual([...kareler(d, sahteEl({ boy: 150 })).komutlar], ['yukari']);
});

test('vision: ileri/geri sırasında üçüncü parmak görünse de kol yana kaymıyor, el tam açılınca yön değişiyor', () => {
  for (const [parmak, komut] of [[2, 'ileri'], [1, 'geri']]) {
    const d = EL.olustur();
    kareler(d, sahteEl({ parmak, aci: 90 }));
    assert.deepEqual([...kareler(d, sahteEl({ parmak: 3, aci: 0 })).komutlar], [komut]);
    assert.deepEqual([...kareler(d, GERCEK.sag).komutlar], ['sag']);
  }
});

test('vision: cisim tutulurken 1-2 parmak kıskacı açmıyor, açık el açıyor', () => {
  const d = EL.olustur(), olaylar = [];
  for (const p of [0, 2, 1, 0, 4]) for (let i = 0; i < 5; i++) olaylar.push(d.kare(sahteEl({ parmak: p })).kiskac);
  assert.deepEqual(olaylar.filter(Boolean), ['kapat', 'kapat', 'ac']);
});

test('vision: yumruk kıskacı kapatıyor, el açılınca kıskaç açılıyor (bir kez)', () => {
  const d = EL.olustur();
  const olaylar = [];
  for (let i = 0; i < 8; i++) olaylar.push(d.kare(sahteEl({ yumruk: true })).kiskac);
  assert.deepEqual(olaylar.filter(Boolean), ['kapat']);
  assert.equal(d.jest, 'yumruk');
  assert.equal(d.komutlar.size, 0, 'yumruk yapınca kol yerinde durmalı');
  olaylar.length = 0;
  for (let i = 0; i < 8; i++) olaylar.push(d.kare(sahteEl({ aci: 135 })).kiskac);
  assert.deepEqual(olaylar.filter(Boolean), ['ac']);
});

test('vision: yumrukken el kaydırılınca tutulan cisim taşınıyor', () => {
  const d = EL.olustur();
  kareler(d, sahteEl({ yumruk: true, merkez: [320, 360] }));
  assert.deepEqual([...kareler(d, sahteEl({ yumruk: true, merkez: [400, 360] })).komutlar], ['sag']);
  assert.deepEqual([...kareler(d, sahteEl({ yumruk: true, merkez: [240, 290] })).komutlar].sort(), ['sol', 'yukari']);
  assert.equal(kareler(d, sahteEl({ yumruk: true, boy: 130 })).komutlar.size, 0, 'yaklaşınca ileri gitmemeli');
  assert.equal(kareler(d, sahteEl({ yumruk: true })).komutlar.size, 0);
});

test('vision: tek karelik titreşim jesti değiştirmiyor', () => {
  const d = EL.olustur();
  kareler(d, sahteEl({ aci: 90 }));
  const r = d.kare(sahteEl({ aci: -90 }));
  assert.deepEqual([...r.komutlar], ['yukari']);
});

// el_ornekleri.json: MediaPipe'ın referans el fotoğraflarında bulduğu noktalar (gerçek el)
const GERCEK = Object.fromEntries(Object.entries(JSON.parse(readFileSync(join(KOK, 'testler', 'el_ornekleri.json'), 'utf8')))
  .map(([ad, lm]) => [ad, lm.map(([x, y]) => ({ x, y, z: 0 }))]));

test('vision: gerçek el fotoğrafları doğru komutu veriyor (bilek bükükken sağa dahil)', () => {
  for (const [ad, beklenen] of [['yukari', 'yukari'], ['asagi', 'asagi'], ['sol', 'sol'], ['sag', 'sag'], ['yakin', 'yukari'], ['uzak', 'yukari'],
    ['asagi_tek', 'asagi'], ['asagi_cift', 'asagi'], ['iki_parmak', 'ileri'], ['tek_parmak', 'geri']]) {
    const d = EL.olustur();
    assert.deepEqual([...kareler(d, GERCEK[ad]).komutlar], [beklenen], ad);
  }
  const d = EL.olustur();
  assert.equal(kareler(d, GERCEK.yumruk).jest, 'yumruk');
  assert.equal(d.komutlar.size, 0);
});

test('vision: yumrukken el bir an kaybolsa da el açılınca kıskaç açılıyor', () => {
  const d = EL.olustur();
  kareler(d, sahteEl({ yumruk: true }));
  const olaylar = [];
  for (const el of [...Array(EL.KAYIP_KARE + 2).fill(null), ...Array(8).fill(sahteEl({ aci: 135 }))]) olaylar.push(d.kare(el).kiskac);
  assert.deepEqual(olaylar.filter(Boolean), ['ac']);
});

// ---------------- Sesli komut ----------------
const SES = createRequire(import.meta.url)(join(KOK, 'sesli_komut.js'));

test('ses: Türkçe cümleler doğru komuta çevriliyor', () => {
  for (const [cumle, beklenen] of [
    ['Kırmızı küpü yeşil alana koy.', { tip: 'tasi', renk: 0, sekil: 'küp' }],
    ['yeşil topu yeşil alana götür', { tip: 'tasi', renk: 2, sekil: 'top' }],
    ['MAVİ SİLİNDİRİ AL', { tip: 'al', renk: 1, sekil: 'silindir' }],
    ['sarı olanı taşı', { tip: 'tasi', renk: 3, sekil: null }],
    ['yeşil alana koy', { tip: 'tasi', renk: null, sekil: null }],
    ['hepsini yeşil alana koy', { tip: 'hepsi', renk: null, sekil: null }], ['bütün cisimleri topla', { tip: 'hepsi', renk: null, sekil: null }],
    ['tüm cisimleri yeşil alana koy', { tip: 'hepsi', renk: null, sekil: null }], ['cisimleri yeşil alana koy', { tip: 'hepsi', renk: null, sekil: null }],
    ['her şeyi yeşil alana koy', { tip: 'hepsi', renk: null, sekil: null }], ['tüm küpleri yeşil alana koy', { tip: 'hepsi', renk: null, sekil: 'küp' }],
    ['bütün topları topla', { tip: 'hepsi', renk: null, sekil: 'top' }],
    ['beş santim yukarı çık', { tip: 'yon', yon: 'yukari', mm: 50 }], ['sağa 30 milimetre git', { tip: 'yon', yon: 'sag', mm: 30 }],
    ['sola git', { tip: 'yon', yon: 'sol', mm: 40 }],
    ['bırak', { tip: 'ac' }], ['kıskacı kapat', { tip: 'kapat' }], ['başa dön', { tip: 'sifirla' }],
    ['tamam dur artık', { tip: 'dur' }], ['kırmızı küpü bırakma dur', { tip: 'dur' }],
    ['kırmızıyı al', { tip: 'al', renk: 0, sekil: null }], ['mavi kutuyu alın', { tip: 'al', renk: 1, sekil: 'küp' }],
    ['kirmizi kupu yesil alana köy', { tip: 'tasi', renk: 0, sekil: 'küp' }], ['mavi topu yeşil olana koy', { tip: 'tasi', renk: 1, sekil: 'top' }],
    ['yeşil olanı al', { tip: 'al', renk: 2, sekil: null }],
    ['yukarıya çık', { tip: 'yon', yon: 'yukari', mm: 40 }], ['5cm ileriye', { tip: 'yon', yon: 'ileri', mm: 50 }],
    ['bugün hava çok güzel', null], ['kırmızı küp', null], ['', null],
  ]) assert.deepEqual(SES.coz(cumle), beklenen, cumle);
});

test('ses: Chrome gerçek denemede böyle duydu, yine doğru komut çıkıyor', () => {
  const c = t => SES.coz(SES.sec(t) ?? '');
  assert.deepEqual(c(['kırmızı küpe al', 'kırmızı küpü al']), { tip: 'al', renk: 0, sekil: 'küp' });
  assert.deepEqual(c(['yeşil Topal', 'yeşil topu al']), { tip: 'al', renk: 2, sekil: 'top' });
  assert.deepEqual(c(['Sait']), { tip: 'yon', yon: 'sag', mm: 40 });
  assert.deepEqual(c(['sarı gibi yeşil alana koy']), { tip: 'tasi', renk: 3, sekil: null });
  assert.deepEqual(c(['Turkuaz topu yeşil alanına koy']), { tip: 'tasi', renk: 5, sekil: 'top' });
  assert.equal(SES.sec(['Tabii ki al', 'Tabii ki de al']), undefined);
});

test('ses: öğretilmiş hareket adıyla çağrılıyor, uzun ad öncelikli', () => {
  const adlar = ['Küpü taşı', 'küpü taşı hızlı', 'el salla'];
  assert.deepEqual(SES.coz('küpü taşı', adlar), { tip: 'oynat', i: 0 });
  assert.deepEqual(SES.coz('Küpü taşı hızlı!', adlar), { tip: 'oynat', i: 1 });
  assert.deepEqual(SES.coz('şimdi el salla', adlar), { tip: 'oynat', i: 2 });
  assert.deepEqual(SES.coz('el salla ama dur', adlar), { tip: 'dur' });
});

test('ses: renk adları simülasyondaki renk sayısıyla eşleşiyor', () => {
  const html = readFileSync(join(KOK, 'simulasyon.html'), 'utf8');
  assert.equal(html.match(/const RENKLER = \[([^\]]+)\]/)[1].split(',').length, SES.RENK.length);
});
