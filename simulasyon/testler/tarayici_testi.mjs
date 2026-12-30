// Uçtan uca tarayıcı testi: simulasyon.html'i gerçek Chromium'da açar, robotu
// KLAVYE tuşlarıyla sürer, bir cismi alıp yeşil alana bırakır ve ekran görüntüsü alır.
// Çalıştırma (testler klasöründen): npm install && npx playwright install chromium && node tarayici_testi.mjs
import { chromium } from 'playwright';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { sahteEl } from './sahte_el.mjs';

const KOK = join(dirname(fileURLToPath(import.meta.url)), '..');
const URL = pathToFileURL(join(KOK, 'simulasyon.html')).href;
const sonuclar = [];
let hataVar = false;
async function adim(ad, fn) {
  const t = Date.now();
  try { const not = await fn(); sonuclar.push(`✔ ${ad}${not ? ' — ' + not : ''} (${Date.now() - t} ms)`); }
  catch (e) { hataVar = true; sonuclar.push(`✖ ${ad}\n    ${e.message}`); }
}
// Simülasyonun kendi saatiyle bekler: yavaş bilgisayarda (20 FPS altı) simülasyon gerçek zamanın gerisinde kalır
const bekle = async ms => {
  const bitis = (await durum()).zaman + ms;
  await sayfa.waitForFunction(b => window.sim.durum().zaman >= b, bitis, { timeout: ms * 10 + 5000 });
};
function dogrula(kosul, mesaj) { if (!kosul) throw new Error(mesaj); }

// Sahte kamera: Vision düğmesi gerçek kamera izni sormadan test edilir
const tarayici = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader',
  '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const sayfa = await tarayici.newPage({ viewport: { width: 1280, height: 800 } });
await sayfa.addInitScript(() => { window.SpeechRecognition = class { constructor() { window.__tanima = this; } start() { this.onaudiostart(); } stop() { this.onend(); } }; });
const hatalar = [];
sayfa.on('pageerror', e => hatalar.push(e.message));
sayfa.on('console', m => { if (m.type() === 'error') hatalar.push(m.text()); });
const durum = () => sayfa.evaluate(() => window.sim.durum());

// Klavyeyle hedefe sür: her eksende tuşa bas, yavaşlama mesafesine girince bırak
const TUS = { x: ['ArrowUp', 'ArrowDown'], y: ['ArrowLeft', 'ArrowRight'], z: ['KeyW', 'KeyS'] };
async function klavyeyleGit(hedef, tolerans = 3, zamanAsimi = 20000) {
  const basili = new Set();
  const bas = async k => { if (!basili.has(k)) { basili.add(k); await sayfa.keyboard.down(k); } };
  const birak = async k => { if (basili.has(k)) { basili.delete(k); await sayfa.keyboard.up(k); } };
  const bas0 = Date.now();
  try {
    while (Date.now() - bas0 < zamanAsimi) {
      const d = await durum();
      let tamam = true;
      for (const ax of ['x', 'y', 'z']) {
        if (hedef[ax] === undefined) continue;
        const fark = hedef[ax] - d.hedef[ax];
        const durmaMesafesi = Math.abs(d.hiz[ax]) / 8 + 1;
        const [arti, eksi] = TUS[ax];
        if (Math.abs(fark) > tolerans) tamam = false;
        if (fark > durmaMesafesi) { await birak(eksi); await bas(arti); }
        else if (fark < -durmaMesafesi) { await birak(arti); await bas(eksi); }
        else { await birak(arti); await birak(eksi); }
      }
      if (tamam) {
        // tüm tuşları bırak, kolun durmasını bekle, hâlâ toleranstaysa bitti
        for (const k of [...basili]) await birak(k);
        await bekle(500);
        const s = await durum();
        if (['x', 'y', 'z'].every(ax => hedef[ax] === undefined || Math.abs(hedef[ax] - s.hedef[ax]) <= tolerans + 1.5)) return s;
      }
      await bekle(25);
    }
    throw new Error(`hedefe varılamadı: ${JSON.stringify(hedef)} -> ${JSON.stringify((await durum()).hedef)}`);
  } finally { for (const k of [...basili]) await birak(k); }
}

// Yeşil alanın üstüne git; önce ileri çık ki yol gövdenin dibindeki uzanılamayan bölgeden geçmesin
async function alanaGit() {
  const Z = await sayfa.evaluate(() => window.sim.ZONE);
  await klavyeyleGit({ x: 150, z: 80 }, 8); await klavyeyleGit({ y: Z.y }, 8); await klavyeyleGit({ x: Z.x, y: Z.y }, 8);
}

await adim('Sayfa açılıyor, Blender modeli yükleniyor', async () => {
  await sayfa.goto(URL);
  await sayfa.waitForFunction(() => window.sim && window.sim.durum().model !== 'yükleniyor', null, { timeout: 30000 });
  const d = await durum();
  dogrula(d.model === 'blender', `model durumu: ${d.model}`);
  const tasan = await sayfa.evaluate(() => [...document.querySelectorAll('#panel > div')].filter(b => b.scrollWidth > b.clientWidth).map(b => b.querySelector('h1, h2').textContent));
  dogrula(!tasan.length, `panelde taşan bölüm: ${tasan}`);
  return `${d.toplam} küçük cisim masada`;
});

await adim('Konsolda hata yok', async () => { dogrula(hatalar.length === 0, hatalar.join(' | ')); });

await adim('3D modeldeki kıskaç merkezi, kinematiğin hesapladığı noktada (eksenler doğru)', async () => {
  const noktalar = [[150, 0, 110], [200, 80, 40], [120, -150, 160], [240, 0, 15]];
  let maks = 0;
  for (const [x, y, z] of noktalar) {
    const d = await klavyeyleGit({ x, y, z }, 3);
    await bekle(800);  // eklem yumuşatmasının oturması için
    const s = await durum();
    const hata = Math.hypot(s.kiskacMerkezi.x - s.hedef.x, s.kiskacMerkezi.y - s.hedef.y, s.kiskacMerkezi.z - s.hedef.z);
    maks = Math.max(maks, hata);
    dogrula(hata < 1, `(${x},${y},${z}) noktasında sapma ${hata.toFixed(2)} mm`);
  }
  return `en büyük sapma ${maks.toFixed(3)} mm`;
});

await adim('Simülasyon matris IK kullanıyor, hareket sırasında ≤3 iterasyon', async () => {
  await sayfa.keyboard.press('KeyV'); await bekle(800);
  let maks = 0;
  await sayfa.keyboard.down('ArrowLeft'); await sayfa.keyboard.down('KeyW');
  for (let i = 0; i < 30; i++) { maks = Math.max(maks, (await durum()).ikIter); await bekle(30); }
  await sayfa.keyboard.up('ArrowLeft'); await sayfa.keyboard.up('KeyW');
  const d = await durum();
  dogrula(typeof d.ikIter === 'number', 'ikIter yok');
  dogrula(maks <= 3, `en fazla ${maks} iterasyon`);
  const p = await sayfa.evaluate(c => window.Kinematik.fkMatris([c.yaw, c.a, -c.b].map(v => v * Math.PI / 180)), d.cozum);
  dogrula(Math.hypot(p[0] - d.hedef.x, p[1] - d.hedef.y, p[2] - d.hedef.z) < 0.01, 'çözüm hedefi vermiyor');
  return `en fazla ${maks} iterasyon`;
});

await adim('Yön tuşları doğru eksende hareket ettiriyor, bırakınca yumuşakça duruyor', async () => {
  await sayfa.keyboard.press('KeyV'); await bekle(1500);
  // w yukarı, s aşağı, a sol, d sağ, r ileri, f geri (+ ok tuşları)
  const kontroller = [['KeyW', 'z', +1], ['KeyS', 'z', -1], ['KeyA', 'y', +1], ['KeyD', 'y', -1],
                      ['KeyR', 'x', +1], ['KeyF', 'x', -1], ['ArrowUp', 'x', +1], ['ArrowDown', 'x', -1],
                      ['ArrowLeft', 'y', +1], ['ArrowRight', 'y', -1]];
  for (const [tus, ax, isaret] of kontroller) {
    const once = (await durum()).hedef;
    await sayfa.keyboard.down(tus); await bekle(400); await sayfa.keyboard.up(tus);
    const birakinca = await durum();
    dogrula(birakinca.hiz[ax] * isaret > 20, `${tus}: hız ${birakinca.hiz[ax]}`);   // ivmelenmiş
    await bekle(700);
    const sonra = await durum();
    const fark = (sonra.hedef[ax] - once[ax]) * isaret;
    dogrula(fark > 15 && fark < 80, `${tus}: ${ax} ekseninde ${fark.toFixed(1)} mm`);
    for (const diger of ['x', 'y', 'z'].filter(a => a !== ax))
      dogrula(Math.abs(sonra.hedef[diger] - once[diger]) < 0.01, `${tus} ${diger} eksenini de oynattı`);
    dogrula(Math.abs(sonra.hiz[ax]) < 1, `${tus}: bırakınca durmadı`);
  }
});

await adim('Hareket yumuşak (kare başına sıçrama yok)', async () => {
  await sayfa.keyboard.press('KeyV'); await bekle(1500);
  await sayfa.evaluate(() => {
    window.__ornek = [];
    const al = () => { const d = window.sim.durum(); window.__ornek.push({ t: performance.now(), x: d.hedef.x, a: d.eklem.a }); if (window.__ornek.length < 120) requestAnimationFrame(al); };
    requestAnimationFrame(al);
  });
  await sayfa.keyboard.down('ArrowUp'); await bekle(900); await sayfa.keyboard.up('ArrowUp');
  await bekle(1200);
  const o = await sayfa.evaluate(() => window.__ornek);
  let maksHiz = 0, maksIvme = 0;
  for (let i = 2; i < o.length; i++) {
    const dt1 = (o[i].t - o[i - 1].t) / 1000, dt0 = (o[i - 1].t - o[i - 2].t) / 1000;
    if (dt1 <= 0 || dt0 <= 0) continue;
    const v1 = (o[i].x - o[i - 1].x) / dt1, v0 = (o[i - 1].x - o[i - 2].x) / dt0;
    maksHiz = Math.max(maksHiz, Math.abs(v1));
    maksIvme = Math.max(maksIvme, Math.abs(v1 - v0) / Math.max(dt1, 1 / 60));
  }
  const fps = (o.length - 1) / ((o.at(-1).t - o[0].t) / 1000);
  dogrula(maksHiz <= 121, `hız sınırı aşıldı: ${maksHiz.toFixed(1)} mm/s`);
  dogrula(maksIvme < 2000, `ani hız değişimi: ${maksIvme.toFixed(0)} mm/s²`);
  return `en yüksek hız ${maksHiz.toFixed(0)} mm/s, en yüksek ivme ${maksIvme.toFixed(0)} mm/s², ~${fps.toFixed(0)} FPS (yazılımsal GPU)`;
});

await adim('Sıfırlama (V) ev konumuna döndürüyor ve kıskacı açıyor', async () => {
  await klavyeyleGit({ x: 200, y: 60, z: 50 });
  await sayfa.keyboard.press('Space'); await bekle(800);
  dogrula((await durum()).kiskac < 5, 'kıskaç kapanmadı');
  await sayfa.keyboard.press('KeyH'); await bekle(500);   // eski sıfırlama tuşu artık çalışmamalı
  dogrula((await durum()).hedef.x > 190, 'H tuşu hâlâ sıfırlıyor');
  await sayfa.keyboard.press('KeyV'); await bekle(1200);
  const d = await durum();
  dogrula(d.hedef.x === 150 && d.hedef.y === 0 && d.hedef.z === 110, JSON.stringify(d.hedef));
  dogrula(d.kiskac > 99, `kıskaç ${d.kiskac}`);
});

await adim('Klavyeyle bir cismi alıp yeşil alana bırakma', async () => {
  const d0 = await durum();
  const hedefCisim = d0.cisimler.filter(c => c.x > 100).sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y))[0];
  dogrula(hedefCisim, 'uygun cisim yok');
  await klavyeyleGit({ x: hedefCisim.x, y: hedefCisim.y, z: 70 });
  await klavyeyleGit({ x: hedefCisim.x, y: hedefCisim.y, z: hedefCisim.h / 2 }, 2);
  await bekle(700);
  await sayfa.keyboard.press('Space');            // kapat
  await bekle(900);
  let d = await durum();
  dogrula(d.tutulan === hedefCisim.ad, `tutulan: ${d.tutulan}, beklenen ${hedefCisim.ad}`);
  dogrula(d.kiskac > 0, 'kıskaç cismin içinden geçti');
  await klavyeyleGit({ z: 80 });
  d = await durum();
  const tasinan = d.cisimler.find(c => c.ad === hedefCisim.ad);
  dogrula(tasinan.z > 60, `cisim kaldırılmadı (z=${tasinan.z.toFixed(1)})`);
  const Z = await sayfa.evaluate(() => window.sim.ZONE);
  // kullanıcının takıldığı durum: alanın ötesine, tam uzanmış konuma git
  await klavyeyleGit({ x: Math.max(d.hedef.x, 150), y: -255, z: 65 });
  let ipucu = await sayfa.textContent('#ipucu');
  dogrula(/F ile geri/.test(ipucu) && /A ile sola/.test(ipucu), `ipucu: ${ipucu}`);
  // sadece paneldeki ipucunu okuyarak, söylenen tuşa basarak alana git
  const TUS_IPUCU = { 'R ile ileri': 'KeyR', 'F ile geri': 'KeyF', 'A ile sola': 'KeyA', 'D ile sağa': 'KeyD' };
  for (let i = 0; i < 400 && !/Alanın üstündesin/.test(ipucu); i++) {
    const tus = Object.entries(TUS_IPUCU).find(([m]) => ipucu.includes(m))[1];
    await sayfa.keyboard.down(tus); await bekle(60); await sayfa.keyboard.up(tus); await bekle(40);
    ipucu = await sayfa.textContent('#ipucu');
  }
  dogrula(/Alanın üstündesin/.test(ipucu), `ipucu takip edilerek alana varılamadı: ${ipucu}`);
  await klavyeyleGit({ z: 50 });
  await bekle(600);
  await sayfa.keyboard.press('Space');            // aç, bırak
  await bekle(1500);
  d = await durum();
  dogrula(d.tutulan === null, 'cisim bırakılmadı');
  const son = d.cisimler.find(c => c.ad === hedefCisim.ad);
  dogrula(!son.dusuyor && Math.abs(son.z - son.h / 2) < 0.5, `cisim masaya inmedi (z=${son.z.toFixed(1)})`);
  dogrula(d.alanda >= 1, `alandaki cisim sayısı ${d.alanda}`);
  await sayfa.screenshot({ path: join(KOK, 'testler', 'ekran_goruntusu.png') });
  return `${hedefCisim.ad} yeşil alana taşındı`;
});

await adim('Arduino\'ya gidecek komut doğru biçimde', async () => {
  const d = await durum();
  dogrula(/^P-?\d+,-?\d+,-?\d+,\d+\n$/.test(d.arduinoMesaji), JSON.stringify(d.arduinoMesaji));
  return d.arduinoMesaji.trim();
});

await adim('Ekran tuşları (fare) çalışıyor', async () => {
  await sayfa.keyboard.press('KeyV'); await bekle(1200);
  const once = (await durum()).hedef.z;
  const btn = sayfa.locator('button[data-act="yukari"]');
  await btn.hover(); await sayfa.mouse.down(); await bekle(500); await sayfa.mouse.up();
  await bekle(600);
  const fark = (await durum()).hedef.z - once;
  dogrula(fark > 15, `Yukarı düğmesi z'yi ${fark.toFixed(1)} mm değiştirdi`);
  await sayfa.click('#sifirla'); await bekle(1200);
  dogrula((await durum()).hedef.z === 110, 'Sıfırla düğmesi çalışmadı');
});

// Vision: sentetik el noktaları, gerçek kameradaki gibi saniyede ~30 kare beslenir
const elGoster = el => sayfa.evaluate(lm => {
  clearInterval(window.__vi);
  window.__vi = setInterval(() => window.sim.visionIsle(lm, 640, 480), 33);
}, el);
// el kadrajdan çıktı: birkaç boş kare sonra kol durur
const elDurdur = () => sayfa.evaluate(() => { clearInterval(window.__vi); for (let i = 0; i < 10; i++) window.sim.visionIsle(null, 640, 480); });

await adim('Vision: el hareketleri kolu doğru eksende hareket ettiriyor', async () => {
  await sayfa.keyboard.press('KeyV'); await bekle(1200);
  await sayfa.evaluate(() => window.sim.visionSifirla());
  await elGoster(sahteEl({ aci: 135 })); await bekle(800);           // çapraz el, kol durur
  const kontroller = [[{ aci: 90 }, 'z', +1, 'Yukarı'], [{ aci: -90 }, 'z', -1, 'Aşağı'], [{ aci: 180 }, 'y', +1, 'Sola'],
                      [{ aci: 0 }, 'y', -1, 'Sağa'], [{ parmak: 2 }, 'x', +1, 'İleri'], [{ parmak: 1 }, 'x', -1, 'Geri']];
  for (const [el, ax, isaret, ad] of kontroller) {
    const once = (await durum()).hedef;
    await elGoster(sahteEl(el)); await bekle(500);
    await elGoster(sahteEl({ aci: 135 }));                          // dur: hız sönene kadar bekle (durmazsa aşağıda hata verir)
    await sayfa.waitForFunction(ax => document.getElementById('jest').textContent === 'Dur' && Math.abs(window.sim.durum().hiz[ax]) < 0.05, ax, { timeout: 3000 }).catch(() => {});
    const sonra = await durum();
    const fark = (sonra.hedef[ax] - once[ax]) * isaret;
    dogrula(fark > 15, `${ad}: ${ax} ekseninde ${fark.toFixed(1)} mm`);
    for (const diger of ['x', 'y', 'z'].filter(a => a !== ax))
      dogrula(Math.abs(sonra.hedef[diger] - once[diger]) < 0.01, `${ad} ${diger} eksenini de oynattı`);
    dogrula(Math.abs(sonra.hiz[ax]) < 1, `${ad}: el çevrilince durmadı`);
    dogrula((await sayfa.textContent('#jest')) === 'Dur', 'panelde jest yazmıyor');
  }
  await elDurdur();
});

await adim('Vision: sahne fareyle çevrilince yönler ekrana göre kalıyor', async () => {
  const cevir = async dx => { await sayfa.mouse.move(640, 700); await sayfa.mouse.down(); await sayfa.mouse.move(640 + dx, 700, { steps: 5 }); await sayfa.mouse.up(); await bekle(1500); };
  await sayfa.keyboard.press('KeyV'); await bekle(1200);
  await cevir(200);                                                 // 800 px yükseklikte 200 px = 90°
  const once = (await durum()).hedef;
  await elGoster(sahteEl({ parmak: 2 })); await bekle(500); await elDurdur(); await bekle(700);
  const sonra = (await durum()).hedef, dx = sonra.x - once.x, dy = sonra.y - once.y;
  await cevir(-200);
  dogrula(Math.abs(dy) > 15 && Math.abs(dx) < Math.abs(dy) * .2, `90° dönük bakışta ileri: x ${dx.toFixed(1)}, y ${dy.toFixed(1)}`);
  return `x ${dx.toFixed(1)}, y ${dy.toFixed(1)} mm`;
});

await adim('Vision: masaya yakınken yavaş, yakında cisim yokken yumruk kolu oynatmıyor', async () => {
  const yol = async z => {
    await sayfa.keyboard.press('KeyV'); await bekle(1200);
    await klavyeyleGit({ z });
    const once = (await durum()).hedef.x;
    await elGoster(sahteEl({ parmak: 2 })); await bekle(600); await elDurdur(); await bekle(700);
    return (await durum()).hedef.x - once;
  };
  const yuksek = await yol(110), alcak = await yol(30);
  dogrula(alcak > 10 && alcak < yuksek * .65, `yüksekte ${yuksek.toFixed(0)} mm, masada ${alcak.toFixed(0)} mm`);
  await sayfa.keyboard.press('KeyV'); await bekle(1200);
  const once = (await durum()).hedef;
  await elGoster(sahteEl({ yumruk: true })); await bekle(900);
  const d = await durum();
  dogrula(d.kiskac < 5 && ['x', 'y', 'z'].every(a => d.hedef[a] === once[a]), 'boşta yumruk kolu oynattı ya da kıskaç kapanmadı');
  await elGoster(sahteEl({ aci: 135 })); await bekle(900); await elDurdur();
  return `yüksekte ${yuksek.toFixed(0)} mm, masada ${alcak.toFixed(0)} mm`;
});

await adim('Vision açıkken klavye de çalışıyor', async () => {
  await elGoster(sahteEl({ aci: 90 }));                             // vision: yukarı
  const once = (await durum()).hedef;
  await sayfa.keyboard.down('KeyR'); await bekle(500); await sayfa.keyboard.up('KeyR');   // klavye: ileri
  await elDurdur(); await bekle(700);
  const sonra = (await durum()).hedef;
  dogrula(sonra.z - once.z > 15 && sonra.x - once.x > 15, `x +${(sonra.x - once.x).toFixed(1)}, z +${(sonra.z - once.z).toFixed(1)}`);
});

await adim('Vision: yumrukla cismi tut, yumruğu kaydırarak taşı, eli açıp bırak', async () => {
  await sayfa.keyboard.press('KeyN'); await sayfa.keyboard.press('KeyV'); await bekle(1200);
  const d0 = await durum();
  // çevresi en boş cisim; kıskaç tam üstüne değil ~25 mm yanına ve yukarısına getirilir, gerisini tutma yardımı yapar
  const bosluk = c => Math.min(...d0.cisimler.filter(o => o !== c).map(o => Math.hypot(o.x - c.x, o.y - c.y)));
  const c = d0.cisimler.filter(c => c.x > 100).sort((a, b) => bosluk(b) - bosluk(a))[0];
  const yan = { x: c.x - 20, y: c.y - Math.sign(c.y) * 15 };
  await klavyeyleGit({ ...yan, z: 70 });
  await klavyeyleGit({ ...yan, z: c.h / 2 + 15 }, 2);
  await bekle(700);
  await elGoster(sahteEl({ yumruk: true })); await bekle(2000);
  let d = await durum();
  dogrula(d.tutulan === c.ad, `tutulan: ${d.tutulan}`);
  await elGoster(sahteEl({ yumruk: true, merkez: [320, 280] })); await bekle(600);   // yumruk yukarı kaydı
  await elGoster(sahteEl({ yumruk: true })); await bekle(700);
  d = await durum();
  dogrula(d.tutulan === c.ad && d.hedef.z > c.h / 2 + 30, `cisim kaldırılmadı (z=${d.hedef.z.toFixed(1)})`);
  const onceY = d.hedef.y;
  await elGoster(sahteEl({ aci: 0 })); await bekle(700);                            // yolda açık el, sağa: cisim düşmez
  await elGoster(sahteEl({ aci: 135 })); await bekle(700);
  d = await durum();
  dogrula(d.tutulan === c.ad && d.hedef.y < onceY - 15, `açık elle taşırken cisim düştü ya da kol gitmedi (${d.tutulan})`);
  await alanaGit();
  await elGoster(sahteEl({ yumruk: true })); await bekle(500);
  await elGoster(sahteEl({ aci: 135 })); await bekle(1500);                         // yeşil alanda el açıldı: bırak
  d = await durum();
  dogrula(d.tutulan === null && d.kiskac > 90, `bırakılmadı (kıskaç %${d.kiskac.toFixed(0)})`);
  await elDurdur();
  return `${c.ad} el hareketiyle tutulup bırakıldı`;
});

await adim('Göster, öğrensin: öğretilen taşıma aynen tekrarlanıyor, yeniden açılınca da kayıtlı', async () => {
  await sayfa.keyboard.press('KeyN'); await sayfa.keyboard.press('KeyV'); await bekle(1200);
  const once = (await durum()).hedef;
  await sayfa.fill('#kayitAdi', 'wasd küpü taşı');
  await sayfa.locator('#kayitAdi').press('w'); await bekle(300);
  dogrula((await durum()).hedef.z === once.z, 'ad yazarken kol oynadı');
  await sayfa.fill('#kayitAdi', 'küpü taşı');
  await sayfa.click('#kaydetBtn');
  const c = (await durum()).cisimler.filter(c => c.x > 100).sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y))[0];
  const Z = await sayfa.evaluate(() => window.sim.ZONE);
  await klavyeyleGit({ x: c.x, y: c.y, z: 70 });
  await klavyeyleGit({ z: c.h / 2 }, 2);
  await sayfa.keyboard.press('Space');
  await sayfa.waitForFunction(ad => window.sim.durum().tutulan === ad, c.ad, { timeout: 3000 });
  await klavyeyleGit({ z: 80 }); await alanaGit(); await klavyeyleGit({ z: 45 });
  await sayfa.keyboard.press('Space');
  const indi = () => sayfa.waitForFunction(ad => { const d = window.sim.durum(); return d.tutulan === null && d.alanda === 1 && !d.cisimler.find(c => c.ad === ad).dusuyor; }, c.ad, { timeout: 5000 });
  await indi();
  await sayfa.click('#kaydetBtn');
  const ilk = (await durum()).cisimler.find(o => o.ad === c.ad);
  dogrula(/küpü taşı/.test(await sayfa.textContent('#kayitSec')), 'kayıt listede yok');

  // cisimler karıştırılsa da tekrar, kaydın başındaki dizilişle başlar
  await sayfa.keyboard.press('KeyN');
  await sayfa.click('#oynatBtn');
  dogrula((await durum()).oynuyor, 'tekrar başlamadı');
  await sayfa.waitForFunction(() => !window.sim.durum().oynuyor, null, { timeout: 90000 });
  await indi();
  const son = (await durum()).cisimler.find(o => o.ad === c.ad);
  const sapma = Math.hypot(son.x - ilk.x, son.y - ilk.y);
  dogrula(sapma < 5, `tekrarda cisim ${sapma.toFixed(1)} mm uzağa kondu`);

  // yön tuşu tekrarı hemen durdurur
  await sayfa.click('#oynatBtn');
  await sayfa.keyboard.press('KeyW', { delay: 100 });
  dogrula(!(await durum()).oynuyor, 'yön tuşu tekrarı durdurmadı');

  // kayıt sayfa yenilenince duruyor, silinince gidiyor
  await sayfa.reload();
  await sayfa.waitForFunction(() => window.sim && window.sim.durum().model !== 'yükleniyor', null, { timeout: 30000 });
  dogrula(/küpü taşı/.test(await sayfa.textContent('#kayitSec')), 'kayıt yenilemeden sonra kayboldu');
  sayfa.once('dialog', d => d.accept());
  await sayfa.click('#silBtn');
  dogrula(await sayfa.evaluate(() => localStorage.getItem('robotHareketleri') === '[]'), 'kayıt silinmedi');
  return `${c.ad}: tekrardaki sapma ${sapma.toFixed(2)} mm`;
});

await adim('Sesli komut: söylenen cisim taşınıyor, "dur" anında durduruyor, hepsi yeşil alana sığıyor', async () => {
  // Mikrofon yerine sahte tanıyıcı: cümleler gerçek tanıyıcının olaylarıyla gelir
  const duy = cumle => sayfa.evaluate(c => { window.__tanima.onresult({ results: [Object.assign([{ transcript: c }], { isFinal: true })] }); return document.getElementById('sesNot').textContent; }, cumle);
  const soyle = async cumle => {                                     // T basılı, cümle, bırak
    await sayfa.keyboard.down('KeyT');
    if (cumle) await duy(cumle);
    await sayfa.keyboard.up('KeyT');
    await sayfa.waitForFunction(() => !document.getElementById('sesBtn').classList.contains('dinliyor'), null, { timeout: 5000 });
    return sayfa.textContent('#sesNot');
  };
  const bitti = ms => sayfa.waitForFunction(() => { const d = window.sim.durum(); return !d.oynuyor && d.cisimler.every(c => !c.dusuyor); }, null, { timeout: ms });
  await sayfa.keyboard.press('KeyN'); await sayfa.keyboard.press('KeyV');
  dogrula(/Duyamadım/.test(await soyle('')), 'boş basış uyarı vermedi');
  dogrula(/Anlamadım/.test(await soyle('bugün hava çok güzel')), 'anlamsız cümle kabul edildi');
  dogrula(/Hangisi/.test(await soyle('küpü al')), 'birden çok küp varken sormadı');

  await soyle('mavi silindiri yeşil alana koy');
  await bitti(40000);
  let d = await durum();
  dogrula(d.alanda === 1, `alanda ${d.alanda} cisim var`);
  const Z = await sayfa.evaluate(() => window.sim.ZONE), mavi = d.cisimler.find(c => c.ad === 'silindir-1');
  dogrula(Math.abs(mavi.x - Z.x) < Z.s / 2 && Math.abs(mavi.y - Z.y) < Z.s / 2, 'taşınan cisim mavi silindir değil');

  await soyle('kırmızı küpü al');
  await sayfa.waitForFunction(() => window.sim.durum().tutulan === 'küp-0', null, { timeout: 20000 });
  await sayfa.keyboard.down('KeyT'); await duy('dur');               // tuş bırakılmadan
  d = await durum();
  dogrula(!d.oynuyor && d.tutulan === 'küp-0', '"dur" durdurmadı ya da cisim düştü');
  await sayfa.keyboard.up('KeyT'); await bekle(600);

  await soyle('hepsini yeşil alana koy');                            // eldeki küpten devam eder
  await bitti(150000);
  d = await durum();
  dogrula(d.alanda === 7 && d.tutulan === null, `alanda ${d.alanda}/7`);
  return '7/7 cisim sesli komutla taşındı';
});

await adim('Vision ile Yönet düğmesi kamerayı açıyor ve el algılama modeli yükleniyor', async () => {
  await sayfa.click('#visionBtn');
  await sayfa.waitForFunction(() => /Vision açık/.test(document.getElementById('visionBtn').textContent)
    || /başlatılamadı|izni/.test(document.getElementById('visionNot').textContent), null, { timeout: 180000 });   // ilk açılışta ~17 MB iner
  dogrula(/Vision açık/.test(await sayfa.textContent('#visionBtn')), await sayfa.textContent('#visionNot'));
  dogrula(await sayfa.isVisible('#kamera'), 'kamera paneli görünmüyor');
  await sayfa.waitForFunction(() => /El görünmüyor/.test(document.getElementById('jest').textContent), null, { timeout: 10000 });
  await sayfa.screenshot({ path: join(KOK, 'testler', 'vision_ekran_goruntusu.png') });
  await sayfa.click('#kameraKapat');
  dogrula(!(await sayfa.isVisible('#kamera')), 'kamera kapanmadı');
  return 'sahte kamerada el yok, kol duruyor';
});

await adim('Test sonunda da konsolda hata yok', async () => { dogrula(hatalar.length === 0, hatalar.join(' | ')); });

await tarayici.close();
console.log(sonuclar.join('\n'));
console.log(hataVar ? '\nBAŞARISIZ test var.' : `\nTüm ${sonuclar.length} tarayıcı testi geçti.`);
process.exit(hataVar ? 1 : 0);
