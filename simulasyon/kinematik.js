// 4 DOF robot kol kinematiği. Simülasyon ve testler bu dosyayı kullanır.
// Ölçüler Arduino kodundaki (robot_kol/robot_kol.ino) değerlerle AYNI olmalı.
(function (kok) {
  const K = {
    H: 70,    // masadan omuz eksenine (mm)
    L1: 120,  // omuz -> dirsek
    L2: 120,  // dirsek -> bilek
    G: 60,    // bilek -> kıskaç merkezi
    Z_MIN: 8, Z_MAX: 260,
    HOME: { x: 150, y: 0, z: 110 },
  };
  const deg = r => r * 180 / Math.PI;

  // Kıskaç merkezi (x ileri, y sol, z yukarı) -> eklem açıları (derece) veya null.
  // Kıskaç her zaman yatay kalır.
  K.ik = function (x, y, z) {
    const { H, L1, L2, G, Z_MIN, Z_MAX } = K;
    if (z < Z_MIN || z > Z_MAX) return null;
    const yatay = Math.hypot(x, y);
    if (yatay < G + 30) return null;
    const r = yatay - G, zz = z - H;
    const d = Math.hypot(r, zz);
    if (d > L1 + L2 - 1 || d < Math.abs(L1 - L2) + 20) return null;
    const cb = (d * d - L1 * L1 - L2 * L2) / (2 * L1 * L2);
    const b = Math.acos(Math.max(-1, Math.min(1, cb)));
    const a = Math.atan2(zz, r) + Math.atan2(L2 * Math.sin(b), L1 + L2 * Math.cos(b));
    const J = { yaw: deg(Math.atan2(y, x)), a: deg(a), b: deg(b) };
    if (J.yaw < -90 || J.yaw > 90 || J.a < 0 || J.a > 180 || J.b < 0 || J.b > 160) return null;
    return J;
  };

  // Eklem açılarından kıskaç merkezini hesapla (testlerde doğrulama için)
  K.fk = function (J) {
    const { H, L1, L2, G } = K;
    const r = Math.PI / 180, a = J.a * r, b = J.b * r, yaw = J.yaw * r;
    const yatay = L1 * Math.cos(a) + L2 * Math.cos(a - b) + G;
    return { x: yatay * Math.cos(yaw), y: yatay * Math.sin(yaw), z: H + L1 * Math.sin(a) + L2 * Math.sin(a - b) };
  };

  // ---------------- Matris tabanlı kinematik (DH + Jacobian) ----------------
  // DH tablosu (θ değişken, d, a, α):
  //   1 Taban : θ1 = yaw          d = H  a = 0   α = 90°
  //   2 Omuz  : θ2 = a            d = 0  a = L1  α = 0
  //   3 Dirsek: θ3 = −b           d = 0  a = L2  α = 0
  //   4 Bilek : θ4 = −(θ2+θ3)     d = 0  a = G   α = 0   (kıskacı yatay tutar)
  const carp = (A, B) => A.map(r => B[0].map((_, j) => r.reduce((s, x, k) => s + x * B[k][j], 0)));
  function dh(t, d, a, al) {
    const c = Math.cos(t), s = Math.sin(t), ca = Math.cos(al), sa = Math.sin(al);
    return [[c, -s * ca,  s * sa, a * c],
            [s,  c * ca, -c * sa, a * s],
            [0,  sa,      ca,     d    ],
            [0,  0,       0,      1    ]];
  }
  K.dhTablosu = th => [
    [th[0], K.H, 0, Math.PI / 2],
    [th[1], 0, K.L1, 0],
    [th[2], 0, K.L2, 0],
    [-(th[1] + th[2]), 0, K.G, 0],
  ];
  // T04 = A1·A2·A3·A4 (4x4 homojen matris)
  K.fkMatrisT = th => K.dhTablosu(th).map(s => dh(...s)).reduce(carp);
  // θ (radyan, [θ1, θ2, θ3]) -> kıskaç merkezi [x, y, z]
  K.fkMatris = th => { const T = K.fkMatrisT(th); return [T[0][3], T[1][3], T[2][3]]; };

  // 3x3 doğrusal sistem çöz (Cramer)
  const det3 = m => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1])
                  - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0])
                  + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
  function coz3(M, v) {
    const D = det3(M);
    return [0, 1, 2].map(i => det3(M.map((r, k) => r.map((x, j) => (j === i ? v[k] : x)))) / D);
  }

  const R = Math.PI / 180;
  const sar = t => Math.atan2(Math.sin(t), Math.cos(t));   // açıyı (-π, π] aralığına getir
  const EV_TH = [0, Math.PI / 2, -2.3];   // varsayılan başlangıç: dirsek yukarı

  // Ters kinematik, sönümlü en küçük kareler: Δθ = Jᵀ (J Jᵀ + λ² I)⁻¹ e
  // baslangic: bir önceki çözüm {yaw, a, b} (derece) verilirse birkaç adımda yakınsar.
  // Dönüş: ik() ile aynı biçim {yaw, a, b} (+ iter: kullanılan iterasyon sayısı) veya null.
  K.ikMatris = function (x, y, z, baslangic) {
    const { H, L1, L2, G, Z_MIN, Z_MAX } = K;
    // çalışma alanı sınırları analitik çözümle aynı
    if (z < Z_MIN || z > Z_MAX) return null;
    const yatay = Math.hypot(x, y);
    if (yatay < G + 30) return null;
    const d = Math.hypot(yatay - G, z - H);
    if (d > L1 + L2 - 1 || d < Math.abs(L1 - L2) + 20) return null;

    const yawHedef = Math.atan2(y, x);
    // başlangıç: önceki çözüm, yoksa dirsek yukarı ev pozu (taban açısı doğrudan hedefe dönük)
    let th = baslangic ? [baslangic.yaw * R, baslangic.a * R, -baslangic.b * R] : [yawHedef, EV_TH[1], EV_TH[2]];
    const hedef = [x, y, z], lambda = 0.5, h = 1e-6, MAKS_ADIM = 0.25;
    for (let it = 0; it < 100; it++) {
      const p = K.fkMatris(th);
      const e = hedef.map((v, i) => v - p[i]);
      if (Math.hypot(...e) < 0.01) {
        const J = { yaw: sar(th[0]) / R, a: sar(th[1]) / R, b: -sar(th[2]) / R, iter: it };
        // sayısal yuvarlama sınırda (örn. yaw = -90.0000001) çözümü düşürmesin
        const EPS = 1e-4, sinir = (v, lo, hi) => (v < lo - EPS || v > hi + EPS ? NaN : Math.min(hi, Math.max(lo, v)));
        J.yaw = sinir(J.yaw, -90, 90); J.a = sinir(J.a, 0, 180); J.b = sinir(J.b, 0, 160);
        if ([J.yaw, J.a, J.b].some(Number.isNaN)) return null;
        // kıskaç hedefe dönük olmalı (omzun üstünden geriye uzanan çözüm geçersiz)
        if (Math.abs(sar(th[0] - yawHedef)) > R) return null;
        return J;
      }
      // sayısal Jacobian (3x3): sütun j = ∂p/∂θj
      const Jm = [[], [], []];
      for (let j = 0; j < 3; j++) {
        const t2 = [...th]; t2[j] += h;
        const p2 = K.fkMatris(t2);
        for (let i = 0; i < 3; i++) Jm[i][j] = (p2[i] - p[i]) / h;
      }
      const JJt = [0, 1, 2].map(i => [0, 1, 2].map(k =>
        Jm[i].reduce((s, _, j) => s + Jm[i][j] * Jm[k][j], 0) + (i === k ? lambda * lambda : 0)));
      const u = coz3(JJt, e);
      const dth = [0, 1, 2].map(j => Jm.reduce((s, r, i) => s + r[j] * u[i], 0));
      // adım boyunu sınırla: büyük sıçramalar çözümü başka kola veya 360° katlarına atar
      const olcek = Math.min(1, MAKS_ADIM / Math.max(...dth.map(Math.abs)));
      for (let j = 0; j < 3; j++) th[j] = sar(th[j] + dth[j] * olcek);
    }
    return null; // yakınsamadı
  };

  // Arduino'daki servo açılarıyla aynı eşleme (varsayılan kalibrasyon)
  K.servolar = (J, kiskac) => [
    Math.min(180, Math.max(0, 90 + J.yaw)),
    Math.min(180, Math.max(0, J.a)),
    Math.min(180, Math.max(0, J.b)),
    Math.round(30 + (90 - 30) * kiskac / 100),
  ];

  kok.Kinematik = K;
  if (typeof module !== 'undefined') module.exports = K;
})(typeof window !== 'undefined' ? window : globalThis);
