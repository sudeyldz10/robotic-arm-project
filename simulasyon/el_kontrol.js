// El hareketiyle (Computer Vision) robot kol yönetimi: jest sınıflandırma.
// MediaPipe Hand Landmarker'ın verdiği 21 el noktasından robot komutlarını çıkarır.
// Kameraya bağlı değildir; simülasyon ve testler bu dosyayı kullanır.
//
// Referans fotoğraflardaki jestler:
//   Açık el, parmaklar yukarı      -> yukarı
//   Açık el, parmaklar aşağı       -> aşağı
//   Açık el, parmaklar sola/sağa   -> sola / sağa   (yönler kullanıcıya göre, ayna görüntüsü)
//   Açık eli kameraya yaklaştır    -> ileri
//   Açık eli kameradan uzaklaştır  -> geri
//   Yumruk (parmaklar kapalı)      -> kıskaç kapanır (tut); el açılınca kıskaç açılır (bırak)
//   Yumruk yaparken eli kaydır     -> tutulan cismi taşı (yumruğun yapıldığı yere göre)
//   El çapraz ya da kadrajda yok -> dur
(function (kok) {
  // El noktası numaraları (MediaPipe)
  const BILEK = 0, MCP = [5, 9, 13, 17], PIP = [6, 10, 14, 18], UC = [8, 12, 16, 20];

  const E = {
    YON_ACI: 30,        // yukarı/aşağı: parmaklar dikeyden en fazla bu kadar derece sapabilir
    YATAY_ACI: 42,      // sola/sağa: bilek yana tam bükülemediği için daha geniş
    YAKIN: 1.3,         // el boyu / referans boy bundan büyükse -> ileri
    UZAK: 0.75,         // bundan küçükse -> geri
    YUMRUK_KAYMA: 0.6,  // yumrukla taşımada ölü bölge (avuç boyu cinsinden)
    YUMRUK_YAKIN: 1.2, YUMRUK_UZAK: 0.83,
    KARARLI_KARE: 3,    // bir jestin geçerli olması için art arda görülmesi gereken kare
    KAYIP_KARE: 6,      // el bu kadar kare görünmezse dur
    KALIBRASYON_KARE: 12,
  };

  const uzak = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const ort = ps => ({ x: ps.reduce((s, p) => s + p.x, 0) / ps.length, y: ps.reduce((s, p) => s + p.y, 0) / ps.length });

  // Tek karenin ölçümleri: el açık mı, hangi yöne bakıyor, ne büyüklükte
  E.olc = function (lm, en = 640, boy = 480) {
    const p = lm.map(q => ({ x: (1 - q.x) * en, y: q.y * boy }));   // ayna görüntüsünde piksel (x sağa, y aşağı)
    const bilek = p[BILEK];
    const avuc = ort(MCP.map(i => p[i]));
    // Avuç boyu: bilekten parmak köklerine ve kökler arasına olan mesafelerin en büyüğü (el dönse de az değişir)
    const olcek = Math.max(uzak(bilek, p[9]), uzak(bilek, p[5]), uzak(bilek, p[17]), uzak(p[5], p[17]));
    // Parmak açık: ucu bileğe, orta ekleminden belirgin uzaksa
    let acik = 0;
    for (let k = 0; k < 4; k++) if (uzak(p[UC[k]], bilek) > uzak(p[PIP[k]], bilek) * 1.1) acik++;
    // Yön parmaklardan alınır; bilek bükükse büküldüğü yöne yarısı kadar eklenir.
    // Böylece bileği yana büken el sola/sağa sayılır, düz bilekle çapraz tutulan el "dur" kalır.
    const uc = ort(UC.map(i => p[i]));
    const acisi = (a, b) => Math.atan2(a.y - b.y, b.x - a.x) * 180 / Math.PI;   // 0 sağ, 90 yukarı, ±180 sol, -90 aşağı
    const sar = d => ((d + 540) % 360) - 180;
    const parmak = acisi(avuc, uc), bukulme = sar(parmak - acisi(bilek, avuc));
    const aci = sar(parmak + bukulme / 2);
    return { acikParmak: acik, yumruk: acik <= 1, acikEl: acik >= 3, aci, olcek, merkez: avuc };
  };

  // Açık elin parmak yönü -> 'yukari' | 'asagi' | 'sol' | 'sag' | null (çapraz = dur)
  E.yon = function (aci) {
    const y = E.YON_ACI, x = E.YATAY_ACI;
    if (Math.abs(aci - 90) <= y) return 'yukari';
    if (Math.abs(aci + 90) <= y) return 'asagi';
    if (Math.abs(aci) <= x) return 'sag';
    if (180 - Math.abs(aci) <= x) return 'sol';
    return null;
  };

  // Durum makinesi: kareler arası kararlılık, kalibrasyon, kıskaç ve yumrukla taşıma
  E.olustur = function () {
    const d = {
      referans: null, kalibrasyon: [],
      aday: null, adaySayac: 0, jest: 'yok', kayip: 0,
      yumrukCapa: null, tutuyor: false, komutlar: new Set(), kiskac: null,
    };

    d.kalibreEt = () => { d.referans = null; d.kalibrasyon = []; };

    function jestBul(o) {
      if (o.yumruk) return 'yumruk';
      if (!o.acikEl) return 'belirsiz';
      if (d.referans) {
        const oran = o.olcek / d.referans;
        if (oran > E.YAKIN) return 'ileri';
        if (oran < E.UZAK) return 'geri';
      }
      return E.yon(o.aci) || 'dur';
    }

    // lm: tek elin 21 noktası (yoksa null). Döner: { jest, komutlar:Set, kiskac:'ac'|'kapat'|null, kalibre, kalibrasyonIlerleme }
    d.kare = function (lm, en, boy) {
      d.kiskac = null;
      if (!lm) {
        if (++d.kayip >= E.KAYIP_KARE) { d.jest = 'yok'; d.aday = null; d.komutlar = new Set(); d.yumrukCapa = null; }
        return d.sonuc();
      }
      d.kayip = 0;
      const o = E.olc(lm, en, boy);

      // Referans el boyu: kalibrasyonda açık elin ortanca boyu
      if (!d.referans) {
        if (o.acikEl) d.kalibrasyon.push(o.olcek);
        if (d.kalibrasyon.length >= E.KALIBRASYON_KARE) {
          const s = [...d.kalibrasyon].sort((a, b) => a - b);
          d.referans = s[s.length >> 1];
        }
      }

      const j = jestBul(o);
      if (j === d.aday) d.adaySayac++; else { d.aday = j; d.adaySayac = 1; }
      if (d.adaySayac >= E.KARARLI_KARE && j !== d.jest && j !== 'belirsiz') {
        d.jest = j;
        if (j === 'yumruk') { d.kiskac = 'kapat'; d.tutuyor = true; d.yumrukCapa = { merkez: o.merkez, olcek: o.olcek }; }
        // tutuyor: yumrukken el bir an kaybolsa da açılınca kıskaç açılır
        else if (d.tutuyor) { d.kiskac = 'ac'; d.tutuyor = false; d.yumrukCapa = null; }
      }

      const k = new Set();
      if (!d.referans) {
        // Kalibrasyon bitene kadar kol hareket etmez (el boyu henüz bilinmiyor)
      } else if (d.jest === 'yumruk' && d.yumrukCapa) {
        // Yumrukla taşıma: yumruğun yapıldığı noktaya göre kayma
        const c = d.yumrukCapa, olcu = c.olcek;
        const dx = (o.merkez.x - c.merkez.x) / olcu, dy = (o.merkez.y - c.merkez.y) / olcu;
        if (dx > E.YUMRUK_KAYMA) k.add('sag'); else if (dx < -E.YUMRUK_KAYMA) k.add('sol');
        if (dy < -E.YUMRUK_KAYMA) k.add('yukari'); else if (dy > E.YUMRUK_KAYMA) k.add('asagi');
        const oran = o.olcek / c.olcek;
        if (oran > E.YUMRUK_YAKIN) k.add('ileri'); else if (oran < E.YUMRUK_UZAK) k.add('geri');
      } else if (['yukari', 'asagi', 'sol', 'sag', 'ileri', 'geri'].includes(d.jest)) {
        k.add(d.jest);
      }
      d.komutlar = k;
      return d.sonuc();
    };

    d.sonuc = () => ({ jest: d.jest, komutlar: d.komutlar, kiskac: d.kiskac, kalibre: !!d.referans,
                       kalibrasyonIlerleme: Math.min(1, d.kalibrasyon.length / E.KALIBRASYON_KARE) });
    return d;
  };

  kok.ElKontrol = E;
  if (typeof module !== 'undefined') module.exports = E;
})(typeof window !== 'undefined' ? window : globalThis);
