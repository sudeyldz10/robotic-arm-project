// Testler için sentetik MediaPipe el noktaları (21 nokta, 0..1 normalize, kamera görüntüsü aynalanmamış).
// aci: parmakların yönü (kullanıcının gördüğü aynalı görüntüde; 90 yukarı, 0 sağ, 180 sol, -90 aşağı)
// boy: avuç boyu (piksel), merkez: bileğin aynalı görüntüdeki yeri (piksel), yumruk: parmaklar kapalı mı,
// parmak: açık parmak sayısı (işaretten başlayarak)
export function sahteEl({ aci = 90, boy = 100, merkez = [320, 360], yumruk = false, parmak = yumruk ? 0 : 4, en = 640, yukseklik = 480 } = {}) {
  const r = aci * Math.PI / 180;
  const u = [Math.cos(r), -Math.sin(r)];          // parmak yönü (y aşağı)
  const n = [-u[1], u[0]];                          // avuç genişliği yönü
  const P = (a, b) => [merkez[0] + u[0] * a * boy + n[0] * b * boy, merkez[1] + u[1] * a * boy + n[1] * b * boy];
  const p = new Array(21);
  p[0] = P(0, 0);
  for (let t = 1; t <= 4; t++) p[t] = P(0.25 * t, -0.35 - 0.12 * t);   // başparmak
  const yan = [-0.3, -0.1, 0.1, 0.3];
  for (let k = 0; k < 4; k++) {
    const b = 5 + 4 * k;
    p[b] = P(1, yan[k]);
    if (k >= parmak) { p[b + 1] = P(1.35, yan[k]); p[b + 2] = P(1.15, yan[k]); p[b + 3] = P(0.85, yan[k]); }
    else { p[b + 1] = P(1.4, yan[k]); p[b + 2] = P(1.65, yan[k]); p[b + 3] = P(1.85, yan[k]); }
  }
  return p.map(([x, y]) => ({ x: 1 - x / en, y: y / yukseklik, z: 0 }));
}
