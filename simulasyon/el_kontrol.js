// El hareketiyle (Computer Vision) robot kol yönetimi: jest sınıflandırma.
// MediaPipe Hand Landmarker'ın verdiği 21 el noktasından robot komutlarını çıkarır.
// Kameraya bağlı değildir; simülasyon ve testler bu dosyayı kullanır.
//
// Referans fotoğraflardaki jestler:
//   Açık el, parmaklar yukarı      -> yukarı
//   Açık el, parmaklar aşağı       -> aşağı
//   Açık el, parmaklar sola/sağa   -> sola / sağa   (yönler kullanıcıya göre, ayna görüntüsü)
//   2 parmak yukarı (işaret + orta)-> ileri
//   1 parmak yukarı (işaret)       -> geri   (ikisinde de tutulan cisim bırakılmaz)
//   Yumruk (parmaklar kapalı)      -> kıskaç kapanır (tut); el açılınca kıskaç açılır (bırak)
//   Yumruk yaparken eli kaydır     -> tutulan cismi taşı (yumruğun yapıldığı yere göre)
//   El çapraz ya da kadrajda yok -> dur
(function (kok) {
  // El noktası numaraları (MediaPipe)
  const BILEK = 0, MCP = [5, 9, 13, 17], PIP = [6, 10, 14, 18], UC = [8, 12, 16, 20];

  const E = {
    YON_ACI: 30,        // yukarı/aşağı: parmaklar dikeyden en fazla bu kadar derece sapabilir
    PARMAK_ACI: 60,     // ileri/geri: işaret parmağı dikeyden en fazla bu kadar sapabilir
    YATAY_ACI: 42,      // sola/sağa: bilek yana tam bükülemediği için daha geniş
    YUMRUK_KAYMA: 0.6,  // yumrukla taşımada ölü bölge (avuç boyu cinsinden)
    KARARLI_KARE: 3,    // bir jestin geçerli olması için art arda görülmesi gereken kare
    KAYIP_KARE: 6,      // el bu kadar kare görünmezse dur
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
    const parmaklar = UC.map((u, k) => uzak(p[u], bilek) > uzak(p[PIP[k]], bilek) * 1.1);   // işaret, orta, yüzük, serçe
    const acik = parmaklar.filter(Boolean).length;
    // Yön parmaklardan alınır; bilek bükükse büküldüğü yöne yarısı kadar eklenir.
    // Böylece bileği yana büken el sola/sağa sayılır, düz bilekle çapraz tutulan el "dur" kalır.
    const uc = ort(UC.map(i => p[i]));
    const acisi = (a, b) => Math.atan2(a.y - b.y, b.x - a.x) * 180 / Math.PI;   // 0 sağ, 90 yukarı, ±180 sol, -90 aşağı
    const sar = d => ((d + 540) % 360) - 180;
    const parmak = acisi(avuc, uc), bukulme = sar(parmak - acisi(bilek, avuc));
    const aci = sar(parmak + bukulme / 2);
    const isaret = parmaklar[0], isaretAci = acisi(p[5], p[8]);
    return { acikParmak: acik, tek: acik === 1 && isaret, cift: acik === 2 && isaret && parmaklar[1],
             yumruk: acik === 0 || (acik === 1 && !isaret), acikEl: acik >= 3, aci, isaretAci, olcek, merkez: avuc };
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

  // Durum makinesi: kareler arası kararlılık, kıskaç ve yumrukla taşıma
  E.olustur = function () {
    const d = {
      aday: null, adaySayac: 0, jest: 'yok', kayip: 0,
      yumrukCapa: null, tutuyor: false, komutlar: new Set(), kiskac: null,
    };

    function jestBul(o) {
      if (o.yumruk) return 'yumruk';
      if (o.cift || o.tek) {
        // Aşağı sarkan elde parmakların bir kısmı kameraya kısa görünür; bu ileri/geri değil, aşağıdır
        if (o.isaretAci < -45 && o.isaretAci > -135) return 'asagi';
        if (Math.abs(o.isaretAci - 90) > E.PARMAK_ACI) return 'dur';
        return o.cift ? 'ileri' : 'geri';
      }
      // İleri/geri sırasında üçüncü parmak yarı açık görünürse kol yana kaymasın; yön için el tam açılmalı
      if (!o.acikEl || (o.acikParmak === 3 && (d.jest === 'ileri' || d.jest === 'geri'))) return 'belirsiz';
      return E.yon(o.aci) || 'dur';
    }

    // lm: tek elin 21 noktası (yoksa null). Döner: { jest, komutlar:Set, kiskac:'ac'|'kapat'|null }
    d.kare = function (lm, en, boy) {
      d.kiskac = null;
      if (!lm) {
        if (++d.kayip >= E.KAYIP_KARE) { d.jest = 'yok'; d.aday = null; d.komutlar = new Set(); d.yumrukCapa = null; }
        return d.sonuc();
      }
      d.kayip = 0;
      const o = E.olc(lm, en, boy);

      const j = jestBul(o);
      if (j === d.aday) d.adaySayac++; else { d.aday = j; d.adaySayac = 1; }
      if (d.adaySayac >= E.KARARLI_KARE && j !== d.jest && j !== 'belirsiz') {
        d.jest = j;
        if (j === 'yumruk') { d.kiskac = 'kapat'; d.tutuyor = true; d.yumrukCapa = { merkez: o.merkez, olcek: o.olcek }; }
        // tutuyor: yumrukken el bir an kaybolsa da açılınca kıskaç açılır; 1-2 parmak (ileri/geri) cismi bırakmaz
        else if (d.tutuyor && o.acikEl) { d.kiskac = 'ac'; d.tutuyor = false; d.yumrukCapa = null; }
      }

      const k = new Set();
      if (d.jest === 'yumruk' && d.yumrukCapa) {
        // Yumrukla taşıma: yumruğun yapıldığı noktaya göre kayma
        const c = d.yumrukCapa, olcu = c.olcek;
        const dx = (o.merkez.x - c.merkez.x) / olcu, dy = (o.merkez.y - c.merkez.y) / olcu;
        if (dx > E.YUMRUK_KAYMA) k.add('sag'); else if (dx < -E.YUMRUK_KAYMA) k.add('sol');
        if (dy < -E.YUMRUK_KAYMA) k.add('yukari'); else if (dy > E.YUMRUK_KAYMA) k.add('asagi');
      } else if (['yukari', 'asagi', 'sol', 'sag', 'ileri', 'geri'].includes(d.jest)) {
        k.add(d.jest);
      }
      d.komutlar = k;
      return d.sonuc();
    };

    d.sonuc = () => ({ jest: d.jest, komutlar: d.komutlar, kiskac: d.kiskac });
    return d;
  };

  kok.ElKontrol = E;
  if (typeof module !== 'undefined') module.exports = E;
})(typeof window !== 'undefined' ? window : globalThis);
