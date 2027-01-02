// Stresses the "put all objects in the green zone" command: random layouts, different wordings, hard cases.
// The simulation clock is sped up. Run: node voice_stress.mjs [number of layouts] [html path]
import { chromium } from 'playwright'; import { pathToFileURL, fileURLToPath } from 'node:url';
const [COUNT = '40', route = fileURLToPath(new URL('../simulation.html', import.meta.url))] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chromium', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
let failures = 0;
const PHRASE = 'put all objects in the green zone';
async function openPage(seed) {
  const s = await b.newPage({ viewport: { width: 320, height: 200 } });
  await s.addInitScript(seed => {
    let r = seed; Math.random = () => { r = (r * 16807) % 2147483647; return r / 2147483647; };
    let t = 0, q = []; const ch = new MessageChannel();          // sped-up clock: every frame counts as 1/60 s
    performance.now = () => t; window.requestAnimationFrame = f => { q.push(f); ch.port2.postMessage(0); return q.length; };
    ch.port1.onmessage = () => { t += 1000 / 60; const a = q; q = []; a.forEach(f => f(t)); };
  }, seed);
  await s.goto(pathToFileURL(route).href);
  await s.waitForFunction(() => window.sim && window.sim.state().model !== 'loading', null, { polling: 50, timeout: 60000 });
  const say = c => s.evaluate(c => window.sim.command(c), c);
  const done = () => s.waitForFunction(() => { const d = window.sim.state(); return !d.playing && d.objects.every(c => !c.falling); }, null, { polling: 30, timeout: 120000 });
  const state = () => s.evaluate(() => window.sim.state());
  const wait = async ms => { const z = (await state()).time + ms; await s.waitForFunction(z => window.sim.state().time >= z, z, { polling: 10 }); };
  return { s, say, done, state, wait };
}
const problems = d => { const h = []; if (d.inZone !== 7) h.push(`${d.inZone}/7 in zone`); if (d.held) h.push('holding ' + d.held);
  for (const [i, a] of d.objects.entries()) { if (Math.abs(a.z - a.h / 2) > 1) h.push(`${a.name} not on the table z=${a.z.toFixed(0)}`); for (const c of d.objects.slice(i + 1)) if (Math.hypot(a.x - c.x, a.y - c.y) < 20) h.push(`${a.name}-${c.name} overlap`); } return h; };
// 1) random layouts
let good = 0, n = 0; const N = +COUNT, bad = [];
await Promise.all([1, 2, 3, 4].map(async w => { const p = await openPage(w * 7919);
  while (n < N) { const i = ++n; await p.s.keyboard.press('KeyN'); await p.s.keyboard.press('KeyV'); await p.wait(300);
    const y = await p.say(PHRASE); await p.done(); const h = problems(await p.state()); if (h.length) bad.push(`#${i}: ${y} | ${h}`); else good++; } await p.s.close(); }));
console.log(`RANDOM LAYOUTS: ${good}/${N} passed`); failures += bad.length; bad.slice(0, 10).forEach(k => console.log('  ', k));
// 2) different wordings
const p = await openPage(7);
for (const [c, expect] of [[PHRASE, 7], ['move all objects to the green zone', 7], ['take every object to the green zone', 7], ['collect everything', 7], ['put everything in the green zone', 7], ['put the objects in the green zone', 7], ['place them all in the green area', 7], ['put all cubes in the green zone', 3], ['put all the balls in the green zone', 2], ['move all of the cylinders to the green zone', 2]]) {
  await p.s.keyboard.press('KeyN'); await p.s.keyboard.press('KeyV'); await p.wait(300);
  const y = await p.say(c); await p.done(); const d = await p.state(); if (d.inZone !== expect) failures++; console.log(d.inZone === expect ? 'OK  ' : 'FAIL', `"${c}" -> ${d.inZone}/${expect} | ${y}`);
}
// 3) hard cases: objects dropped by hand with the keys
const KEY = { x: ['KeyR', 'KeyF'], y: ['KeyA', 'KeyD'], z: ['KeyW', 'KeyS'] };
async function goTo(h, tol = 2) { for (let k = 0; k < 40; k++) { let ok = true; for (const ax of Object.keys(h)) { const d = await p.state(), f = h[ax] - d.target[ax]; if (Math.abs(f) <= tol) continue; ok = false;
  await p.s.evaluate(([ax, goal, i, code]) => new Promise(r => { dispatchEvent0('keydown'); function dispatchEvent0(t) { document.body.dispatchEvent(new KeyboardEvent(t, { code, bubbles: true })); } const z0 = window.sim.state().time; const f = () => { const d = window.sim.state(); if ((goal - d.target[ax]) * i <= Math.abs(d.velocity[ax]) / 8 + .5 || d.time - z0 > 4000) { dispatchEvent0('keyup'); r(); } else requestAnimationFrame(f); }; f(); }), [ax, h[ax], Math.sign(f), KEY[ax][f > 0 ? 0 : 1]]); await p.wait(900); } if (ok) return; } }
const release = async (phrase, x, y, z = 60) => { await p.say(phrase); await p.done(); await goTo({ z: 90 }, 4); await goTo({ y, x }); await goTo({ z }, 4); await p.say('release'); await p.wait(900); await p.done(); };
const scenario = async (name, prepare, expect = 7) => { await p.s.keyboard.press('KeyN'); await p.s.keyboard.press('KeyV'); await p.wait(300); await prepare(); const before = (await p.state()).objects.slice(0, 2).map(c => `${c.name}(${c.x.toFixed(0)},${c.y.toFixed(0)},${c.z.toFixed(0)})`).join(' ');
  const y = await p.say(PHRASE); await p.done(); const d = await p.state(), h = problems(d).filter(x => expect === 7 || !x.endsWith('in zone')), ok = d.inZone === expect && !h.length; if (!ok) failures++; console.log(ok ? 'OK  ' : 'FAIL', `${name} [${before}] -> ${y} | ${h.join(', ') || 'no problems'}`); };
await scenario('two objects lying crooked in the zone', async () => { await release('pick up the red cube', 46, -174); await release('pick up the blue cylinder', 20, -200); });
await scenario('a distant object that is hard to reach', async () => { await release('pick up the red cube', 290, 0, 75); });
await scenario('object at the very edge: the others are moved, this one is reported', async () => { await release('pick up the red cube', 297, 0, 72); }, 6);
await scenario('object on top of another object', async () => { const m = (await p.state()).objects[1]; await release('pick up the red cube', m.x, m.y, 60);
  const z = (await p.state()).objects[0].z; if (z < 30) { failures++; console.log('FAIL stacked object sank into the one below, z=' + z.toFixed(0)); } });
await scenario('while holding an object', async () => { await p.say('pick up the yellow cube'); await p.done(); });
await b.close();
console.log(failures ? `\nFAILED: ${failures}` : '\nAll passed.');
process.exit(failures ? 1 : 0);
