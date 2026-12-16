// Karton / dondurma çubuğu robot kolun kinematiği. Simülasyon ve testler bu dosyayı kullanır.
// Ölçüler ve açı tanımları ana koddaki (src/main.cpp) ve robot_kol/robot_kol.ino'daki değerlerle AYNI.
//
// Eklemler (derece, hepsi 0'dayken servolar 90°):
//   yaw    taban, Rz.  + = sola           (-90 .. 90)
//   omuz   Ry.  0 = üst kol dik, + = öne  (-60 .. 80)
//   dirsek Ry.  0 = ön kol yatay, + = aşağı (-80 .. 80)
//   kiskac çeneler, 0 = kapalı, + = açık  (0 .. 60)
// Koordinatlar robota göre: X ileri, Y sol, Z yukarı (mm). Konum = kıskacın tutma noktası.
(function (kok) {
  const K = {
    H: 71,       // masadan omuz eksenine (PIVOT_H)
    L1: 60,      // omuz -> dirsek (üst kol)
    GX: 115,     // tutma noktası: ön kol ekseni boyunca (GRIP_X)
    GZ: 11.5,    // tutma noktası: ön kol düzleminin üstünde (GRIP_Z)
    SINIR: { yaw: [-90, 90], omuz: [-60, 80], dirsek: [-80, 80], kiskac: [0, 60] },
    Z_MIN: 3,    // tutma noktası masaya bundan fazla yaklaşamaz
    R_MIN: 20,   // tabanın tam üstü (yön belirsiz) kullanılmaz
    MAKS_SICRAMA: 20,   // önceki çözüme göre bundan büyük eklem sıçraması kabul edilmez (derece)
    EV: { yaw: 0, omuz: 0, dirsek: 0 },   // açılış pozu: üst kol dik, ön kol yatay
    KISKAC_ACIK: 30,   // görevde kullanılan açık kıskaç (OPEN_DEG)
  };
  const R = Math.PI / 180;
  const D = Math.hypot(K.GX, K.GZ), DELTA = Math.atan2(K.GZ, K.GX);
  const icinde = (v, [lo, hi]) => v >= lo - 1e-9 && v <= hi + 1e-9;
  const sar = t => Math.atan2(Math.sin(t), Math.cos(t));

  // Karton tabanın (x, y) noktasındaki üst yüzey yüksekliği: üç katman, 170x130, 140x110, 100x80 mm
  K.zemin = (x, y) => {
    const ax = Math.abs(x), ay = Math.abs(y);
    if (ax < 50 && ay < 40) return 40;
    if (ax < 70 && ay < 55) return 28;
    if (ax < 85 && ay < 65) return 14;
    return 0;
  };

  // Eklem açıları -> tutma noktası (main.cpp gripPlanar ile aynı formül)
  K.fk = function (J) {
    const t2 = J.omuz * R, phi = (J.omuz + J.dirsek) * R, c = Math.cos(phi), s = Math.sin(phi);
    const r = K.L1 * Math.sin(t2) + K.GX * c + K.GZ * s;
    const z = K.L1 * Math.cos(t2) - K.GX * s + K.GZ * c;
    return { x: r * Math.cos(J.yaw * R), y: r * Math.sin(J.yaw * R), z: K.H + z };
  };
  K.HOME = K.fk(K.EV);   // { x: 115, y: 0, z: 142.5 }

  // Ters kinematik (analitik). İki çözüm (dirsek yukarı / aşağı) varsa önceki açılara yakın olanı seçer.
  // onceki verilirse ve en yakın çözüm bile MAKS_SICRAMA'dan fazla uzaksa null döner (kol sıçramasın).
  K.ik = function (x, y, z, onceki) {
    if (z < K.zemin(x, y) + K.Z_MIN) return null;
    const pr = Math.hypot(x, y);
    if (pr < K.R_MIN) return null;
    const yaw = Math.atan2(y, x) / R;
    if (!icinde(yaw, K.SINIR.yaw)) return null;
    const pz = z - K.H, d = Math.hypot(pr, pz);
    if (d > K.L1 + D - 0.5 || d < D - K.L1 + 0.5) return null;
    const gamma = Math.acos(Math.max(-1, Math.min(1, (d * d + K.L1 * K.L1 - D * D) / (2 * d * K.L1))));
    const beta = Math.atan2(pr, pz);   // hedefin dikeyle açısı
    const ref = onceki || K.EV;
    let enIyi = null, enIyiFark = Infinity;
    for (const t2 of [beta - gamma, beta + gamma]) {
      const ex = K.L1 * Math.sin(t2), ez = K.L1 * Math.cos(t2);
      const psi = Math.atan2(-(pz - ez), pr - ex);
      const J = { yaw, omuz: sar(t2) / R, dirsek: sar(psi + DELTA - t2) / R };
      if (!icinde(J.omuz, K.SINIR.omuz) || !icinde(J.dirsek, K.SINIR.dirsek)) continue;
      const fark = Math.max(Math.abs(J.yaw - ref.yaw), Math.abs(J.omuz - ref.omuz), Math.abs(J.dirsek - ref.dirsek));
      if (fark < enIyiFark) { enIyi = J; enIyiFark = fark; }
    }
    if (enIyi && onceki && enIyiFark > K.MAKS_SICRAMA) return null;
    return enIyi;
  };

  // ---------------- Dönme matrisleriyle düz kinematik (main.cpp'deki Rz, Ry gibi) ----------------
  // T = Rz(yaw) · Öteleme(0,0,H) · Ry(omuz) · Öteleme(0,0,L1) · Ry(dirsek), tutma noktası T · (GX, 0, GZ)
  const carp = (A, B) => A.map(r => B[0].map((_, j) => r.reduce((s, v, k) => s + v * B[k][j], 0)));
  K.Rz = t => { const c = Math.cos(t), s = Math.sin(t); return [[c, -s, 0, 0], [s, c, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]]; };
  K.Ry = t => { const c = Math.cos(t), s = Math.sin(t); return [[c, 0, s, 0], [0, 1, 0, 0], [-s, 0, c, 0], [0, 0, 0, 1]]; };
  const tz = d => [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, d], [0, 0, 0, 1]];
  K.fkMatrisT = J => [K.Rz(J.yaw * R), tz(K.H), K.Ry(J.omuz * R), tz(K.L1), K.Ry(J.dirsek * R)].reduce(carp);
  K.fkMatris = J => {
    const T = K.fkMatrisT(J), p = [K.GX, 0, K.GZ, 1];
    return [0, 1, 2].map(i => T[i].reduce((s, v, k) => s + v * p[k], 0));
  };

  // Servo açıları, main.cpp ile aynı: servo = 90 + eklem açısı, ikiz servo = 180 - servo
  // [taban, omuz (pin 5), omuz (pin 6), dirsek, kıskaç (pin 10), kıskaç (pin 11)]
  K.servolar = (J, kiskac) => {
    const s = v => Math.round(Math.min(180, Math.max(0, 90 + v)));
    const omuz = s(J.omuz), kis = s(kiskac);
    return [s(J.yaw), omuz, 180 - omuz, s(J.dirsek), kis, 180 - kis];
  };

  kok.Kinematik = K;
  if (typeof module !== 'undefined') module.exports = K;
})(typeof window !== 'undefined' ? window : globalThis);
