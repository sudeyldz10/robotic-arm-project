// Türkçe sesli komut: yazıya çevrilmiş cümleden robot komutu çıkarır.
// Mikrofona bağlı değildir; simülasyon ve testler bu dosyayı kullanır.
(function (kok) {
  // Sıra, simulasyon.html'deki RENKLER dizisiyle aynı olmalı
  const RENK = ['kırmızı', 'mavi', 'yeşil', 'sarı', 'mor', 'turkuaz', 'pembe'];
  const YON = { yukarı: 'yukari', aşağı: 'asagi', sola: 'sol', sol: 'sol', sağa: 'sag', sağ: 'sag', ileri: 'ileri', geri: 'geri' };
  const SAYI = { bir: 1, iki: 2, üç: 3, dört: 4, beş: 5, altı: 6, yedi: 7, sekiz: 8, dokuz: 9, on: 10 };
  const sade = s => s.toLocaleLowerCase('tr').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();

  // adlar: öğretilmiş hareketlerin adları. Anlaşılmazsa null döner.
  function coz(cumle, adlar = []) {
    const tam = sade(cumle);
    const alan = /yeşil (alan|bölge)/.test(tam);
    const k = tam.replace(/yeşil (alan|bölge)\p{L}*/gu, '').split(' ').filter(Boolean);
    const var_ = (...s) => k.some(x => s.includes(x));
    const basi = (...s) => k.some(x => s.some(b => x.startsWith(b)));

    if (var_('dur', 'durdur', 'stop')) return { tip: 'dur' };
    // Öğretilmiş hareket adı geçiyorsa o çalışır (uzun ad önce)
    const ad = adlar.map((a, i) => [sade(a), i]).filter(([a]) => a && ` ${tam} `.includes(` ${a} `)).sort((a, b) => b[0].length - a[0].length)[0];
    if (ad) return { tip: 'oynat', i: ad[1] };

    const renk = RENK.findIndex(r => k.includes(r));
    const sekil = basi('küp', 'küb') ? 'küp' : basi('silindir') ? 'silindir' : var_('top', 'topu', 'topun') || basi('toplar') ? 'top' : null;
    const koy = alan || basi('koy', 'taşı', 'götür', 'yerleştir');
    const hepsi = / her şey/.test(' ' + tam) || basi('hepsi', 'tüm', 'bütün', 'cisimler', 'nesneler', 'eşyalar', 'küpler', 'toplar', 'silindirler');
    // "tüm küpleri": yalnız o türdekiler; renk/sekil null ise bütün cisimler
    if (hepsi && (koy || var_('topla'))) return { tip: 'hepsi', renk: renk < 0 ? null : renk, sekil };
    if (renk >= 0 || sekil) {
      const cisim = { renk: renk < 0 ? null : renk, sekil };
      if (koy) return { tip: 'tasi', ...cisim };
      return var_('al', 'tut', 'kaldır', 'getir', 'yakala') ? { tip: 'al', ...cisim } : null;
    }
    if (alan) return { tip: 'tasi', renk: null, sekil: null };   // eldeki cismi yeşil alana koy
    if (var_('sıfırla', 'eve', 'başa')) return { tip: 'sifirla' };
    const y = k.find(x => Object.hasOwn(YON, x));
    if (y) {
      const n = k.map(x => SAYI[x] ?? (/^\d+$/.test(x) ? +x : null)).find(x => x !== null);
      const mm = n === undefined ? 40 : basi('mm', 'milim') ? n : n * 10;   // birim söylenmezse santim
      return { tip: 'yon', yon: YON[y], mm };
    }
    if (var_('bırak', 'aç')) return { tip: 'ac' };
    if (var_('tut', 'kapat', 'yakala')) return { tip: 'kapat' };
    return null;
  }

  kok.SesliKomut = { coz, RENK };
  if (typeof module !== 'undefined') module.exports = kok.SesliKomut;
})(typeof window !== 'undefined' ? window : globalThis);
