// Türkçe sesli komut: yazıya çevrilmiş cümleden robot komutu çıkarır.
// Mikrofona bağlı değildir; simülasyon ve testler bu dosyayı kullanır.
(function (kok) {
  // Sıra, simulasyon.html'deki RENKLER dizisiyle aynı olmalı
  const RENK = ['kırmızı', 'mavi', 'yeşil', 'sarı', 'mor', 'turkuaz', 'pembe'];
  // Sözler "sade" biçimde (Türkçe harfsiz) karşılaştırılır; tanıyıcı "kup", "köy" yazsa da anlaşılır
  const YON = { yukari: 'yukari', yukariya: 'yukari', asagi: 'asagi', asagiya: 'asagi', sol: 'sol', sola: 'sol', soluna: 'sol',
                sag: 'sag', saga: 'sag', sagina: 'sag', ileri: 'ileri', ileriye: 'ileri', one: 'ileri', geri: 'geri', geriye: 'geri', arkaya: 'geri' };
  const SAYI = { bir: 1, iki: 2, uc: 3, dort: 4, bes: 5, alti: 6, yedi: 7, sekiz: 8, dokuz: 9, on: 10 };
  const sade = s => s.toLocaleLowerCase('tr').normalize('NFD').replace(/\p{M}/gu, '').replace(/ı/g, 'i')
    .replace(/(\d)(?=\p{L})/gu, '$1 ').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();

  // adlar: öğretilmiş hareketlerin adları. Anlaşılmazsa null döner.
  function coz(cumle, adlar = []) {
    const tam = sade(cumle).replace(/^sait$/, 'saga git');   // Chrome "sağa git"i böyle duyabiliyor
    const alan = /yesil (alan|bolge|olana)/.test(tam);
    const k = tam.replace(/yesil (alan|bolge|olana)\p{L}*/gu, '').split(' ').filter(Boolean);
    const var_ = (...s) => k.some(x => s.some(b => x === sade(b)));
    const basi = (...s) => k.some(x => s.some(b => x.startsWith(sade(b))));

    if (var_('dur', 'durun', 'durdur', 'stop')) return { tip: 'dur' };
    // Öğretilmiş hareket adı geçiyorsa o çalışır (uzun ad önce)
    const ad = adlar.map((a, i) => [sade(a), i]).filter(([a]) => a && ` ${tam} `.includes(` ${a} `)).sort((a, b) => b[0].length - a[0].length)[0];
    if (ad) return { tip: 'oynat', i: ad[1] };

    const renk = RENK.findIndex(r => basi(r));
    const sekil = basi('küp', 'küb', 'kutu') ? 'küp' : basi('silindir') ? 'silindir' : var_('top', 'topu', 'topun') || basi('toplar') ? 'top' : null;
    const koy = alan || basi('koy', 'taşı', 'götür', 'yerleştir');
    const hepsi = / her sey/.test(' ' + tam) || basi('hepsi', 'tüm', 'bütün', 'cisimler', 'nesneler', 'eşyalar', 'küpler', 'toplar', 'silindirler');
    // "tüm küpleri": yalnız o türdekiler; renk/sekil null ise bütün cisimler
    if (hepsi && (koy || var_('topla'))) return { tip: 'hepsi', renk: renk < 0 ? null : renk, sekil };
    if (renk >= 0 || sekil) {
      const cisim = { renk: renk < 0 ? null : renk, sekil };
      if (koy) return { tip: 'tasi', ...cisim };
      return var_('al', 'alın', 'alır', 'tut', 'kaldır', 'getir', 'yakala') ? { tip: 'al', ...cisim } : null;
    }
    if (alan) return { tip: 'tasi', renk: null, sekil: null };   // eldeki cismi yeşil alana koy
    if (var_('sıfırla', 'eve', 'başa')) return { tip: 'sifirla' };
    const y = k.find(x => Object.hasOwn(YON, x));
    if (y) {
      const n = k.map(x => SAYI[x] ?? (/^\d+$/.test(x) ? +x : null)).find(x => x !== null);
      const mm = n === undefined ? 40 : basi('mm', 'milim') ? n : n * 10;   // birim söylenmezse santim
      return { tip: 'yon', yon: YON[y], mm };
    }
    if (var_('bırak', 'bırakın', 'bırakır', 'aç')) return { tip: 'ac' };
    if (var_('tut', 'kapat', 'yakala')) return { tip: 'kapat' };
    return null;
  }

  // Tanıyıcının tahminlerinden anlaşılan ilk cümle, yoksa undefined
  const sec = (tahminler, adlar = []) => tahminler.find(s => coz(s, adlar));

  kok.SesliKomut = { coz, sec, RENK };
  if (typeof module !== 'undefined') module.exports = kok.SesliKomut;
})(typeof window !== 'undefined' ? window : globalThis);
