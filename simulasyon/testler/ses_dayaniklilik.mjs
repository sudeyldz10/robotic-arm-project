// "Tüm cisimleri yeşil alana koy" komutunu zorlar: rastgele dizilişler, farklı söyleyişler, zor durumlar.
// Simülasyon saati hızlandırılır. Çalıştırma: node ses_dayaniklilik.mjs [diziliş sayısı] [html yolu]
import { chromium } from 'playwright'; import { pathToFileURL, fileURLToPath } from 'node:url';
const [ADET = '40', yol = fileURLToPath(new URL('../simulasyon.html', import.meta.url))] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chromium', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
let basarisiz = 0;
const CUMLE = 'tüm cisimleri yeşil alana koy';
async function sayfaAc(tohum) {
  const s = await b.newPage({ viewport: { width: 320, height: 200 } });
  await s.addInitScript(tohum => {
    let r = tohum; Math.random = () => { r = (r * 16807) % 2147483647; return r / 2147483647; };
    let t = 0, q = []; const ch = new MessageChannel();          // hizlandirilmis saat: her kare 1/60 sn sayilir
    performance.now = () => t; window.requestAnimationFrame = f => { q.push(f); ch.port2.postMessage(0); return q.length; };
    ch.port1.onmessage = () => { t += 1000 / 60; const a = q; q = []; a.forEach(f => f(t)); };
    window.SpeechRecognition = class { constructor() { window.__tanima = this; } start() {} stop() {} };
  }, tohum);
  await s.goto(pathToFileURL(yol).href);
  await s.waitForFunction(() => window.sim && window.sim.durum().model !== 'yükleniyor', null, { polling: 50, timeout: 60000 });
  await s.evaluate(() => document.getElementById('sesBtn').click());
  const soyle = c => s.evaluate(c => { window.__tanima.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: c }], { isFinal: true })] }); return document.getElementById('sesNot').textContent.split('→').at(-1).trim(); }, c);
  const bitti = () => s.waitForFunction(() => { const d = window.sim.durum(); return !d.oynuyor && d.cisimler.every(c => !c.dusuyor); }, null, { polling: 30, timeout: 120000 });
  const durum = () => s.evaluate(() => window.sim.durum());
  const bekle = async ms => { const z = (await durum()).zaman + ms; await s.waitForFunction(z => window.sim.durum().zaman >= z, z, { polling: 10 }); };
  return { s, soyle, bitti, durum, bekle };
}
const sorunlar = d => { const h = []; if (d.alanda !== 7) h.push(`alanda ${d.alanda}/7`); if (d.tutulan) h.push('elde ' + d.tutulan);
  for (const [i, a] of d.cisimler.entries()) { if (Math.abs(a.z - a.h / 2) > 1) h.push(`${a.ad} yerde degil z=${a.z.toFixed(0)}`); for (const c of d.cisimler.slice(i + 1)) if (Math.hypot(a.x - c.x, a.y - c.y) < 20) h.push(`${a.ad}-${c.ad} ic ice`); } return h; };
// 1) rastgele dizilisler
let iyi = 0, n = 0; const N = +ADET, kotu = [];
await Promise.all([1, 2, 3, 4].map(async w => { const p = await sayfaAc(w * 7919);
  while (n < N) { const i = ++n; await p.s.keyboard.press('KeyN'); await p.s.keyboard.press('KeyV'); await p.bekle(300);
    const y = await p.soyle(CUMLE); await p.bitti(); const h = sorunlar(await p.durum()); if (h.length) kotu.push(`#${i}: ${y} | ${h}`); else iyi++; } await p.s.close(); }));
console.log(`RASTGELE DIZILIS: ${iyi}/${N} basarili`); basarisiz += kotu.length; kotu.slice(0, 10).forEach(k => console.log('  ', k));
// 2) farkli soyleyisler
const p = await sayfaAc(7);
for (const [c, bekl] of [[CUMLE, 7], ['bütün cisimleri yeşil alana taşı', 7], ['cisimlerin hepsini yeşil alana götür', 7], ['hepsini topla', 7], ['her şeyi yeşil alana koy', 7], ['cisimleri yeşil alana koy', 7], ['tümünü yeşil bölgeye yerleştir', 7], ['tüm küpleri yeşil alana koy', 3], ['bütün topları yeşil alana koy', 2], ['silindirlerin hepsini yeşil alana koy', 2]]) {
  await p.s.keyboard.press('KeyN'); await p.s.keyboard.press('KeyV'); await p.bekle(300);
  const y = await p.soyle(c); await p.bitti(); const d = await p.durum(); if (d.alanda !== bekl) basarisiz++; console.log(d.alanda === bekl ? 'OK  ' : 'FAIL', `"${c}" -> ${d.alanda}/${bekl} | ${y}`);
}
// 3) zor durumlar: tuslarla elle birakilmis cisimler
const TUS = { x: ['KeyR', 'KeyF'], y: ['KeyA', 'KeyD'], z: ['KeyW', 'KeyS'] };
async function git(h, tol = 2) { for (let k = 0; k < 40; k++) { let ok = true; for (const ax of Object.keys(h)) { const d = await p.durum(), f = h[ax] - d.hedef[ax]; if (Math.abs(f) <= tol) continue; ok = false;
  await p.s.evaluate(([ax, hed, i, code]) => new Promise(r => { dispatchEvent0('keydown'); function dispatchEvent0(t) { document.body.dispatchEvent(new KeyboardEvent(t, { code, bubbles: true })); } const z0 = window.sim.durum().zaman; const f = () => { const d = window.sim.durum(); if ((hed - d.hedef[ax]) * i <= Math.abs(d.hiz[ax]) / 8 + .5 || d.zaman - z0 > 4000) { dispatchEvent0('keyup'); r(); } else requestAnimationFrame(f); }; f(); }), [ax, h[ax], Math.sign(f), TUS[ax][f > 0 ? 0 : 1]]); await p.bekle(900); } if (ok) return; } }
const birak = async (cumle, x, y, z = 60) => { await p.soyle(cumle); await p.bitti(); await git({ z: 90 }, 4); await git({ y, x }); await git({ z }, 4); await p.soyle('bırak'); await p.bekle(900); await p.bitti(); };
const senaryo = async (ad, hazirla, bekl = 7) => { await p.s.keyboard.press('KeyN'); await p.s.keyboard.press('KeyV'); await p.bekle(300); await hazirla(); const once = (await p.durum()).cisimler.slice(0, 2).map(c => `${c.ad}(${c.x.toFixed(0)},${c.y.toFixed(0)},${c.z.toFixed(0)})`).join(' ');
  const y = await p.soyle(CUMLE); await p.bitti(); const d = await p.durum(), h = sorunlar(d).filter(x => bekl === 7 || !x.startsWith('alanda')), ok = d.alanda === bekl && !h.length; if (!ok) basarisiz++; console.log(ok ? 'OK  ' : 'FAIL', `${ad} [${once}] -> ${y} | ${h.join(', ') || 'sorun yok'}`); };
await senaryo('alana egri konmus iki cisim', async () => { await birak('kırmızı küpü al', 46, -174); await birak('mavi silindiri al', 20, -200); });
await senaryo('uzanilamayan uzak cisim', async () => { await birak('kırmızı küpü al', 290, 0, 75); });
await senaryo('en uctaki cisim: digerleri tasinir, o soylenir', async () => { await birak('kırmızı küpü al', 297, 0, 72); }, 6);
await senaryo('cisim baska cismin ustunde', async () => { const m = (await p.durum()).cisimler[1]; await birak('kırmızı küpü al', m.x, m.y, 60);
  const z = (await p.durum()).cisimler[0].z; if (z < 30) { basarisiz++; console.log('FAIL ust uste konan cisim icine gecti, z=' + z.toFixed(0)); } });
await senaryo('elde cisim varken', async () => { await p.soyle('sarı küpü al'); await p.bitti(); });
await b.close();
console.log(basarisiz ? `\nBAŞARISIZ: ${basarisiz}` : '\nHepsi başarılı.');
process.exit(basarisiz ? 1 : 0);
