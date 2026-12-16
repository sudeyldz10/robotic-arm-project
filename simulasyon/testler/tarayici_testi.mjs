// Uçtan uca tarayıcı testi: simulasyon.html'i gerçek Chromium'da açar, robotu KLAVYE ve
// eklem tuşlarıyla sürer, bir küpü alıp hedefine bırakır, otomatik görevi çalıştırır ve ekran görüntüsü alır.
// Çalıştırma (testler klasöründen): npm install && npx playwright install chromium && node tarayici_testi.mjs
import { chromium } from 'playwright';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const KOK = join(dirname(fileURLToPath(import.meta.url)), '..');
const URL = pathToFileURL(join(KOK, 'simulasyon.html')).href;
const sonuclar = [];
let hataVar = false;
async function adim(ad, fn) {
  const t = Date.now();
  try { const not = await fn(); sonuclar.push(`✔ ${ad}${not ? ' — ' + not : ''} (${Date.now() - t} ms)`); }
  catch (e) { hataVar = true; sonuclar.push(`✖ ${ad}\n    ${e.message}`); }
}
const bekle = ms => new Promise(r => setTimeout(r, ms));
function dogrula(kosul, mesaj) { if (!kosul) throw new Error(mesaj); }

const tarayici = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const sayfa = await tarayici.newPage({ viewport: { width: 1280, height: 800 } });
const hatalar = [];
sayfa.on('pageerror', e => hatalar.push(e.message));
sayfa.on('console', m => { if (m.type() === 'error') hatalar.push(m.text()); });
const durum = () => sayfa.evaluate(() => window.sim.durum());
const HOME = { x: 115, y: 0, z: 142.5 };
const yakin = (a, b, t = 0.01) => ['x', 'y', 'z'].every(k => Math.abs(a[k] - b[k]) < t);

// Klavyeyle hedefe sür: her eksende tuşa bas, yavaşlama mesafesine girince bırak
const TUS = { x: ['ArrowUp', 'ArrowDown'], y: ['ArrowLeft', 'ArrowRight'], z: ['KeyW', 'KeyS'] };
async function klavyeyleGit(hedef, tolerans = 2, zamanAsimi = 20000) {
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
// eklemler hedefe oturana kadar bekle
const oturt = () => sayfa.waitForFunction(() => {
  const d = window.sim.durum();
  return ['yaw', 'omuz', 'dirsek'].every(n => Math.abs(d.eklem[n] - d.cozum[n]) < 0.01) && Math.abs(d.kiskac - d.kiskacHedef) < 0.01;
}, null, { timeout: 10000 });

await adim('Sayfa açılıyor, Blender modeli yükleniyor', async () => {
  await sayfa.goto(URL);
  await sayfa.waitForFunction(() => window.sim && window.sim.durum().model !== 'yükleniyor', null, { timeout: 30000 });
  const d = await durum();
  dogrula(d.model === 'blender', `model durumu: ${d.model}`);
  dogrula(yakin(d.hedef, HOME) && d.kiskac === 0, `açılış pozu değil: ${JSON.stringify(d.hedef)}`);
  return `${d.toplam} küp masada: ${d.cisimler.map(c => `${c.ad} -> ${c.hedef}`).join(', ')}`;
});

await adim('Konsolda hata yok', async () => { dogrula(hatalar.length === 0, hatalar.join(' | ')); });

await adim('3D modeldeki tutma noktası, kinematiğin hesapladığı noktada (eksenler doğru)', async () => {
  const noktalar = [[115, 0, 142.5], [120, 0, 45], [92, -77, 20], [100, 60, 90], [60, 110, 120]];
  let maks = 0;
  for (const [x, y, z] of noktalar) {
    await klavyeyleGit({ x, y, z });
    await oturt();
    const s = await durum();
    const hata = Math.hypot(s.kiskacMerkezi.x - s.hedef.x, s.kiskacMerkezi.y - s.hedef.y, s.kiskacMerkezi.z - s.hedef.z);
    maks = Math.max(maks, hata);
    dogrula(hata < 0.5, `(${x},${y},${z}) noktasında sapma ${hata.toFixed(2)} mm`);
  }
  return `en büyük sapma ${maks.toFixed(3)} mm`;
});

await adim('Yön tuşları doğru eksende hareket ettiriyor, bırakınca yumuşakça duruyor', async () => {
  const kontroller = [['KeyW', 'z', +1], ['KeyS', 'z', -1], ['KeyA', 'y', +1], ['KeyD', 'y', -1],
                      ['KeyR', 'x', +1], ['KeyF', 'x', -1], ['ArrowUp', 'x', +1], ['ArrowDown', 'x', -1],
                      ['ArrowLeft', 'y', +1], ['ArrowRight', 'y', -1]];
  for (const [tus, ax, isaret] of kontroller) {
    await klavyeyleGit({ x: 115, y: 0, z: 110 });
    const once = (await durum()).hedef;
    await sayfa.keyboard.down(tus); await bekle(400); await sayfa.keyboard.up(tus);
    const birakinca = await durum();
    dogrula(birakinca.hiz[ax] * isaret > 15, `${tus}: hız ${birakinca.hiz[ax]}`);
    await bekle(700);
    const sonra = await durum();
    const fark = (sonra.hedef[ax] - once[ax]) * isaret;
    dogrula(fark > 10 && fark < 60, `${tus}: ${ax} ekseninde ${fark.toFixed(1)} mm`);
    for (const diger of ['x', 'y', 'z'].filter(a => a !== ax))
      dogrula(Math.abs(sonra.hedef[diger] - once[diger]) < 0.01, `${tus} ${diger} eksenini de oynattı`);
    dogrula(Math.abs(sonra.hiz[ax]) < 1, `${tus}: bırakınca durmadı`);
  }
});

await adim('Hareket yumuşak (kare başına sıçrama yok)', async () => {
  await klavyeyleGit({ x: 90, y: 0, z: 110 });
  await sayfa.evaluate(() => {
    window.__ornek = [];
    const al = () => { const d = window.sim.durum(); window.__ornek.push({ t: performance.now(), x: d.hedef.x }); if (window.__ornek.length < 120) requestAnimationFrame(al); };
    requestAnimationFrame(al);
  });
  await sayfa.keyboard.down('ArrowUp'); await bekle(700); await sayfa.keyboard.up('ArrowUp');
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
  dogrula(maksHiz <= 81, `hız sınırı aşıldı: ${maksHiz.toFixed(1)} mm/s`);
  dogrula(maksIvme < 1500, `ani hız değişimi: ${maksIvme.toFixed(0)} mm/s²`);
  return `en yüksek hız ${maksHiz.toFixed(0)} mm/s, en yüksek ivme ${maksIvme.toFixed(0)} mm/s²`;
});

await adim('Eklem tuşları (1–8) ve eklem butonları breadboard butonları gibi çalışıyor', async () => {
  await sayfa.keyboard.press('KeyV'); await oturt();
  const kontroller = [['Digit1', 'yaw', +1], ['Digit2', 'yaw', -1], ['Digit3', 'omuz', +1], ['Digit4', 'omuz', -1],
                      ['Digit5', 'dirsek', +1], ['Digit6', 'dirsek', -1], ['Digit7', 'kiskac', +1], ['Digit8', 'kiskac', -1]];
  for (const [tus, n, isaret] of kontroller) {
    const once = await durum();
    await sayfa.keyboard.down(tus); await bekle(400); await sayfa.keyboard.up(tus);
    const sonra = await durum();
    const deger = d => n === 'kiskac' ? d.kiskacHedef : d.cozum[n];
    const fark = (deger(sonra) - deger(once)) * isaret;
    dogrula(fark > 8 && fark < 40, `${tus}: ${n} ${fark.toFixed(1)}°`);
  }
  // ekran butonu: "Omuz İleri (pin 7)"
  const once = (await durum()).cozum.omuz;
  await sayfa.locator('button[data-eklem="omuz+"]').hover(); await sayfa.mouse.down(); await bekle(400); await sayfa.mouse.up();
  dogrula((await durum()).cozum.omuz - once > 8, 'omuz butonu çalışmadı');
  await oturt();
  const d = await durum();
  dogrula(Math.hypot(d.kiskacMerkezi.x - d.hedef.x, d.kiskacMerkezi.y - d.hedef.y, d.kiskacMerkezi.z - d.hedef.z) < 0.5, 'eklem modunda konum güncellenmedi');
});

await adim('Sıfırlama (V) açılış pozuna döndürüyor ve kıskacı kapatıyor', async () => {
  await klavyeyleGit({ x: 120, y: 40, z: 60 });
  await sayfa.keyboard.press('Space'); await oturt();
  dogrula((await durum()).kiskac === 30, 'Boşluk kıskacı 30° açmadı');
  await sayfa.keyboard.press('KeyV'); await oturt();
  const d = await durum();
  dogrula(yakin(d.hedef, HOME) && d.kiskac === 0, JSON.stringify(d.hedef));
  dogrula(Object.values(d.eklem).every(a => Math.abs(a) < 1e-9), JSON.stringify(d.eklem));
});

await adim('Klavyeyle kırmızı küpü alıp A hedefine bırakma (paneldeki tarifi izleyerek)', async () => {
  const kup = (await durum()).cisimler.find(c => c.ad === 'kırmızı-küp');
  await klavyeyleGit({ x: kup.x, y: kup.y, z: 45 });
  await sayfa.keyboard.press('Space');            // aç
  await klavyeyleGit({ x: kup.x, y: kup.y, z: kup.h / 2 }, 1.5);
  await oturt();
  await sayfa.keyboard.press('Space');            // kapat
  await oturt();
  let d = await durum();
  dogrula(d.tutulan === 'kırmızı-küp', `tutulan: ${d.tutulan}`);
  await klavyeyleGit({ z: 45 });
  await oturt();
  d = await durum();
  dogrula(d.cisimler.find(c => c.ad === 'kırmızı-küp').z > 35, 'küp kaldırılmadı');
  // sadece paneldeki ipucunu okuyarak, söylenen tuşa basarak hedefe git
  const TUS_IPUCU = { 'tabanı sola': 'Digit1', 'tabanı sağa': 'Digit2', 'R ile ileri': 'KeyR', 'F ile geri': 'KeyF', 'A ile sola': 'KeyA', 'D ile sağa': 'KeyD' };
  let ipucu = await sayfa.textContent('#ipucu');
  dogrula(/Hedef A: 1 ile tabanı sola/.test(ipucu), `ipucu: ${ipucu}`);
  for (let i = 0; i < 400 && !/üstündesin/.test(ipucu); i++) {
    const tus = Object.entries(TUS_IPUCU).find(([m]) => ipucu.includes(m))[1];
    await sayfa.keyboard.down(tus); await bekle(80); await sayfa.keyboard.up(tus); await bekle(40);
    ipucu = await sayfa.textContent('#ipucu');
  }
  dogrula(/A hedefinin üstündesin/.test(ipucu), `ipucu takip edilerek hedefe varılamadı: ${ipucu}`);
  await klavyeyleGit({ z: 6 }, 1.5);
  await oturt();
  await sayfa.keyboard.press('Space');            // aç, bırak
  await bekle(800);
  d = await durum();
  dogrula(d.tutulan === null, 'küp bırakılmadı');
  const son = d.cisimler.find(c => c.ad === 'kırmızı-küp');
  dogrula(!son.dusuyor && Math.abs(son.z - son.h / 2) < 0.5, `küp masaya inmedi (z=${son.z.toFixed(1)})`);
  dogrula(son.yerinde && d.yerinde === 1, `küp hedefte değil: ${JSON.stringify(son)}`);
});

await adim('Otomatik görev (T): main.cpp gibi üç küpü de hedeflerine taşıyor', async () => {
  await sayfa.keyboard.press('KeyV');
  await sayfa.keyboard.press('KeyN');             // küpleri başlangıç yerlerine diz
  await oturt();
  await sayfa.keyboard.press('KeyT');
  await bekle(300);
  dogrula((await durum()).otomatik, 'görev başlamadı');
  await sayfa.waitForFunction(() => !window.sim.durum().otomatik, null, { timeout: 120000, polling: 100 });
  const d = await durum();
  dogrula(d.yerinde === 3, `hedefteki küp: ${d.yerinde}/3 ${JSON.stringify(d.cisimler)}`);
  dogrula(yakin(d.hedef, HOME), 'görev sonunda açılış pozuna dönmedi');
  await sayfa.screenshot({ path: join(KOK, 'testler', 'ekran_goruntusu.png') });
  return '3/3 küp hedefinde';
});

await adim('Otomatik görev elle müdahalede duruyor', async () => {
  await sayfa.keyboard.press('KeyT'); await bekle(500);
  dogrula((await durum()).otomatik, 'görev başlamadı');
  await sayfa.keyboard.press('KeyW');
  await bekle(100);
  dogrula(!(await durum()).otomatik, 'görev durmadı');
  await sayfa.keyboard.press('KeyV'); await oturt();
});

await adim('Arduino\'ya gidecek komut doğru biçimde (J taban,omuz,dirsek,kıskaç)', async () => {
  await klavyeyleGit({ x: 120, y: -40, z: 45 });
  const d = await durum();
  dogrula(/^J-?\d+,-?\d+,-?\d+,\d+\n$/.test(d.arduinoMesaji), JSON.stringify(d.arduinoMesaji));
  const [yaw, omuz, dirsek] = d.arduinoMesaji.slice(1).split(',').map(Number);
  dogrula(yaw === Math.round(d.cozum.yaw) && omuz === Math.round(d.cozum.omuz) && dirsek === Math.round(d.cozum.dirsek), 'açılar uyuşmuyor');
  return d.arduinoMesaji.trim();
});

await adim('Ekran tuşları (fare) çalışıyor', async () => {
  await sayfa.keyboard.press('KeyV'); await oturt();
  await klavyeyleGit({ z: 100 });
  const once = (await durum()).hedef.z;
  await sayfa.locator('button[data-act="yukari"]').hover(); await sayfa.mouse.down(); await bekle(500); await sayfa.mouse.up();
  await bekle(600);
  const fark = (await durum()).hedef.z - once;
  dogrula(fark > 15, `Yukarı düğmesi z'yi ${fark.toFixed(1)} mm değiştirdi`);
  await sayfa.click('#sifirla'); await oturt();
  dogrula(yakin((await durum()).hedef, HOME), 'Sıfırla düğmesi çalışmadı');
});

await adim('Test sonunda da konsolda hata yok', async () => { dogrula(hatalar.length === 0, hatalar.join(' | ')); });

await tarayici.close();
console.log(sonuclar.join('\n'));
console.log(hataVar ? '\nBAŞARISIZ test var.' : `\nTüm ${sonuclar.length} tarayıcı testi geçti.`);
process.exit(hataVar ? 1 : 0);
