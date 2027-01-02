// End-to-end browser test: opens simulation.html in real Chromium, drives the robot
// with the KEYBOARD, picks up an object, drops it in the green zone and takes a screenshot.
// Run (from the tests folder): npm install && npx playwright install chromium && node browser_test.mjs
import { chromium } from 'playwright';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { fakeHand } from './fake_hand.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const URL = pathToFileURL(join(ROOT, 'simulation.html')).href;
const results = [];
let failed = false;
async function step(name, fn) {
  const t = Date.now();
  try { const note = await fn(); results.push(`✔ ${name}${note ? ' — ' + note : ''} (${Date.now() - t} ms)`); }
  catch (e) { failed = true; results.push(`✖ ${name}\n    ${e.message}`); }
}
// Waits on the simulation's own clock: on a slow computer (below 20 FPS) the simulation lags behind real time
const wait = async ms => {
  const end = (await state()).time + ms;
  await page.waitForFunction(b => window.sim.state().time >= b, end, { timeout: ms * 10 + 5000 });
};
function check(condition, message) { if (!condition) throw new Error(message); }

// Fake camera: the Vision button is tested without asking for real camera permission
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader',
  '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
await page.addInitScript(() => { window.SpeechRecognition = class { constructor() { window.__recognizer = this; } start() { this.onaudiostart(); } stop() { this.onend(); } }; });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
const state = () => page.evaluate(() => window.sim.state());

// Drive to a target with the keyboard: press a key on each axis, release it within stopping distance
const KEY = { x: ['ArrowUp', 'ArrowDown'], y: ['ArrowLeft', 'ArrowRight'], z: ['KeyW', 'KeyS'] };
async function driveTo(target, tolerance = 3, timeoutMs = 20000) {
  const pressed = new Set();
  const pressKey = async k => { if (!pressed.has(k)) { pressed.add(k); await page.keyboard.down(k); } };
  const release = async k => { if (pressed.has(k)) { pressed.delete(k); await page.keyboard.up(k); } };
  const startedAt = Date.now();
  try {
    while (Date.now() - startedAt < timeoutMs) {
      const d = await state();
      let complete = true;
      for (const ax of ['x', 'y', 'z']) {
        if (target[ax] === undefined) continue;
        const diff = target[ax] - d.target[ax];
        const stopDistance = Math.abs(d.velocity[ax]) / 8 + 1;
        const [plus, minus] = KEY[ax];
        if (Math.abs(diff) > tolerance) complete = false;
        if (diff > stopDistance) { await release(minus); await pressKey(plus); }
        else if (diff < -stopDistance) { await release(plus); await pressKey(minus); }
        else { await release(plus); await release(minus); }
      }
      if (complete) {
        // release all keys, wait for the arm to stop, done if still within tolerance
        for (const k of [...pressed]) await release(k);
        await wait(500);
        const s = await state();
        if (['x', 'y', 'z'].every(ax => target[ax] === undefined || Math.abs(target[ax] - s.target[ax]) <= tolerance + 1.5)) return s;
      }
      await wait(25);
    }
    throw new Error(`could not reach target: ${JSON.stringify(target)} -> ${JSON.stringify((await state()).target)}`);
  } finally { for (const k of [...pressed]) await release(k); }
}

// Go above the green zone; move forward first so the route avoids the unreachable area next to the body
async function goToZone() {
  const Z = await page.evaluate(() => window.sim.ZONE);
  await driveTo({ x: 150, z: 80 }, 8); await driveTo({ y: Z.y }, 8); await driveTo({ x: Z.x, y: Z.y }, 8);
}

await step('Page opens and the Blender model loads', async () => {
  await page.goto(URL);
  await page.waitForFunction(() => window.sim && window.sim.state().model !== 'loading', null, { timeout: 30000 });
  const d = await state();
  check(d.model === 'blender', `model status: ${d.model}`);
  const overflowing = await page.evaluate(() => [...document.querySelectorAll('#panel > div')].filter(b => b.scrollWidth > b.clientWidth).map(b => b.querySelector('h1, h2').textContent));
  check(!overflowing.length, `overflowing panel section: ${overflowing}`);
  return `${d.total} small objects on the table`;
});

await step('No console errors', async () => { check(errors.length === 0, errors.join(' | ')); });

await step('Gripper center in the 3D model is where the kinematics says it is (axes are right)', async () => {
  const points = [[150, 0, 110], [200, 80, 40], [120, -150, 160], [240, 0, 15]];
  let max = 0;
  for (const [x, y, z] of points) {
    const d = await driveTo({ x, y, z }, 3);
    await wait(800);  // let the joint smoothing settle
    const s = await state();
    const error = Math.hypot(s.gripperCenter.x - s.target.x, s.gripperCenter.y - s.target.y, s.gripperCenter.z - s.target.z);
    max = Math.max(max, error);
    check(error < 1, `deviation of ${error.toFixed(2)} mm at (${x},${y},${z})`);
  }
  return `largest deviation ${max.toFixed(3)} mm`;
});

await step('Simulation uses matrix IK, ≤3 iterations while moving', async () => {
  await page.keyboard.press('KeyV'); await wait(800);
  let max = 0;
  await page.keyboard.down('ArrowLeft'); await page.keyboard.down('KeyW');
  for (let i = 0; i < 30; i++) { max = Math.max(max, (await state()).ikIter); await wait(30); }
  await page.keyboard.up('ArrowLeft'); await page.keyboard.up('KeyW');
  const d = await state();
  check(typeof d.ikIter === 'number', 'ikIter missing');
  check(max <= 3, `at most ${max} iterations`);
  const p = await page.evaluate(c => window.Kinematics.fkMatrix([c.yaw, c.a, -c.b].map(v => v * Math.PI / 180)), d.solution);
  check(Math.hypot(p[0] - d.target.x, p[1] - d.target.y, p[2] - d.target.z) < 0.01, 'solution does not give the target');
  return `at most ${max} iterations`;
});

await step('Direction keys move the right axis and stop smoothly on release', async () => {
  await page.keyboard.press('KeyV'); await wait(1500);
  // w up, s down, a left, d right, r forward, f back (+ arrow keys)
  const checks = [['KeyW', 'z', +1], ['KeyS', 'z', -1], ['KeyA', 'y', +1], ['KeyD', 'y', -1],
                      ['KeyR', 'x', +1], ['KeyF', 'x', -1], ['ArrowUp', 'x', +1], ['ArrowDown', 'x', -1],
                      ['ArrowLeft', 'y', +1], ['ArrowRight', 'y', -1]];
  for (const [key, ax, sign] of checks) {
    const before = (await state()).target;
    await page.keyboard.down(key); await wait(400); await page.keyboard.up(key);
    const atRelease = await state();
    check(atRelease.velocity[ax] * sign > 20, `${key}: speed ${atRelease.velocity[ax]}`);   // has accelerated
    await wait(700);
    const after = await state();
    const diff = (after.target[ax] - before[ax]) * sign;
    check(diff > 15 && diff < 80, `${key}: ${diff.toFixed(1)} mm on axis ${ax}`);
    for (const other of ['x', 'y', 'z'].filter(a => a !== ax))
      check(Math.abs(after.target[other] - before[other]) < 0.01, `${key} also moved axis ${other}`);
    check(Math.abs(after.velocity[ax]) < 1, `${key}: did not stop on release`);
  }
});

await step('Motion is smooth (no jumps between frames)', async () => {
  await page.keyboard.press('KeyV'); await wait(1500);
  await page.evaluate(() => {
    window.__samples = [];
    const sample = () => { const d = window.sim.state(); window.__samples.push({ t: performance.now(), x: d.target.x, a: d.joints.a }); if (window.__samples.length < 120) requestAnimationFrame(sample); };
    requestAnimationFrame(sample);
  });
  await page.keyboard.down('ArrowUp'); await wait(900); await page.keyboard.up('ArrowUp');
  await wait(1200);
  const o = await page.evaluate(() => window.__samples);
  let maxSpeed = 0, maxAccel = 0;
  for (let i = 2; i < o.length; i++) {
    const dt1 = (o[i].t - o[i - 1].t) / 1000, dt0 = (o[i - 1].t - o[i - 2].t) / 1000;
    if (dt1 <= 0 || dt0 <= 0) continue;
    const v1 = (o[i].x - o[i - 1].x) / dt1, v0 = (o[i - 1].x - o[i - 2].x) / dt0;
    maxSpeed = Math.max(maxSpeed, Math.abs(v1));
    maxAccel = Math.max(maxAccel, Math.abs(v1 - v0) / Math.max(dt1, 1 / 60));
  }
  const fps = (o.length - 1) / ((o.at(-1).t - o[0].t) / 1000);
  check(maxSpeed <= 121, `speed limit exceeded: ${maxSpeed.toFixed(1)} mm/s`);
  check(maxAccel < 2000, `sudden speed change: ${maxAccel.toFixed(0)} mm/s²`);
  return `top speed ${maxSpeed.toFixed(0)} mm/s, top acceleration ${maxAccel.toFixed(0)} mm/s², ~${fps.toFixed(0)} FPS (software GPU)`;
});

await step('Reset (V) returns to the home position and opens the gripper', async () => {
  await driveTo({ x: 200, y: 60, z: 50 });
  await page.keyboard.press('Space'); await wait(800);
  check((await state()).gripper < 5, 'gripper did not close');
  await page.keyboard.press('KeyH'); await wait(500);   // the old reset key must no longer work
  check((await state()).target.x > 190, 'the H key still resets');
  await page.keyboard.press('KeyV'); await wait(1200);
  const d = await state();
  check(d.target.x === 150 && d.target.y === 0 && d.target.z === 110, JSON.stringify(d.target));
  check(d.gripper > 99, `gripper ${d.gripper}`);
});

await step('Picking up an object with the keyboard and dropping it in the green zone', async () => {
  const d0 = await state();
  const targetObject = d0.objects.filter(c => c.x > 100).sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y))[0];
  check(targetObject, 'no suitable object');
  await driveTo({ x: targetObject.x, y: targetObject.y, z: 70 });
  await driveTo({ x: targetObject.x, y: targetObject.y, z: targetObject.h / 2 }, 2);
  await wait(700);
  await page.keyboard.press('Space');            // close
  await wait(900);
  let d = await state();
  check(d.held === targetObject.name, `held: ${d.held}, expected ${targetObject.name}`);
  check(d.gripper > 0, 'gripper passed through the object');
  await driveTo({ z: 80 });
  d = await state();
  const carried = d.objects.find(c => c.name === targetObject.name);
  check(carried.z > 60, `object was not lifted (z=${carried.z.toFixed(1)})`);
  const Z = await page.evaluate(() => window.sim.ZONE);
  // a case where users got stuck: go past the zone, fully stretched out
  await driveTo({ x: Math.max(d.target.x, 150), y: -255, z: 65 });
  let hint = await page.textContent('#hint');
  check(/F: back/.test(hint) && /A: left/.test(hint), `hint: ${hint}`);
  // reach the zone only by reading the panel hint and pressing the key it names
  const HINT_KEYS = { 'R: forward': 'KeyR', 'F: back': 'KeyF', 'A: left': 'KeyA', 'D: right': 'KeyD' };
  for (let i = 0; i < 400 && !/You are above the zone/.test(hint); i++) {
    const key = Object.entries(HINT_KEYS).find(([m]) => hint.includes(m))[1];
    await page.keyboard.down(key); await wait(60); await page.keyboard.up(key); await wait(40);
    hint = await page.textContent('#hint');
  }
  check(/You are above the zone/.test(hint), `following the hint did not lead to the zone: ${hint}`);
  await driveTo({ z: 50 });
  await wait(600);
  await page.keyboard.press('Space');            // open, release
  await wait(1500);
  d = await state();
  check(d.held === null, 'object was not released');
  const last = d.objects.find(c => c.name === targetObject.name);
  check(!last.falling && Math.abs(last.z - last.h / 2) < 0.5, `object did not land on the table (z=${last.z.toFixed(1)})`);
  check(d.inZone >= 1, `objects in the zone: ${d.inZone}`);
  await page.screenshot({ path: join(ROOT, 'tests', 'screenshot.png') });
  return `${targetObject.name} moved to the green zone`;
});

await step('Command sent to the Arduino has the right format', async () => {
  const d = await state();
  check(/^P-?\d+,-?\d+,-?\d+,\d+\n$/.test(d.arduinoMessage), JSON.stringify(d.arduinoMessage));
  return d.arduinoMessage.trim();
});

await step('On-screen buttons (mouse) work', async () => {
  await page.keyboard.press('KeyV'); await wait(1200);
  const before = (await state()).target.z;
  const btn = page.locator('button[data-act="up"]');
  await btn.hover(); await page.mouse.down(); await wait(500); await page.mouse.up();
  await wait(600);
  const diff = (await state()).target.z - before;
  check(diff > 15, `the Up button changed z by ${diff.toFixed(1)} mm`);
  await page.click('#reset'); await wait(1200);
  check((await state()).target.z === 110, 'the Reset button did not work');
});

// Vision: synthetic hand points are fed at ~30 frames per second, like a real camera
const showHand = hand => page.evaluate(lm => {
  clearInterval(window.__vi);
  window.__vi = setInterval(() => window.sim.processHand(lm, 640, 480), 33);
}, hand);
// hand left the frame: the arm stops after a few empty frames
const clearHand = () => page.evaluate(() => { clearInterval(window.__vi); for (let i = 0; i < 10; i++) window.sim.processHand(null, 640, 480); });

await step('Vision: hand gestures move the arm on the right axis', async () => {
  await page.keyboard.press('KeyV'); await wait(1200);
  await page.evaluate(() => window.sim.resetVision());
  await showHand(fakeHand({ angle: 135 })); await wait(800);           // diagonal hand, the arm stops
  const checks = [[{ angle: 90 }, 'z', +1, 'Up'], [{ angle: -90 }, 'z', -1, 'Down'], [{ angle: 180 }, 'y', +1, 'Left'],
                      [{ angle: 0 }, 'y', -1, 'Right'], [{ fingers: 2 }, 'x', +1, 'Forward'], [{ fingers: 1 }, 'x', -1, 'Back']];
  for (const [hand, ax, sign, name] of checks) {
    const before = (await state()).target;
    await showHand(fakeHand(hand)); await wait(500);
    await showHand(fakeHand({ angle: 135 }));                          // stop: wait until the speed fades out (if it does not, the check below fails)
    await page.waitForFunction(ax => document.getElementById('gesture').textContent === 'Stop' && Math.abs(window.sim.state().velocity[ax]) < 0.05, ax, { timeout: 3000 }).catch(() => {});
    const after = await state();
    const diff = (after.target[ax] - before[ax]) * sign;
    check(diff > 15, `${name}: ${diff.toFixed(1)} mm on axis ${ax}`);
    for (const other of ['x', 'y', 'z'].filter(a => a !== ax))
      check(Math.abs(after.target[other] - before[other]) < 0.01, `${name} also moved axis ${other}`);
    check(Math.abs(after.velocity[ax]) < 1, `${name}: did not stop when the hand turned`);
    check((await page.textContent('#gesture')) === 'Stop', 'the gesture is not shown in the panel');
  }
  await clearHand();
});

await step('Vision: directions stay relative to the screen when the view is rotated with the mouse', async () => {
  const rotateView = async dx => { await page.mouse.move(640, 700); await page.mouse.down(); await page.mouse.move(640 + dx, 700, { steps: 5 }); await page.mouse.up(); await wait(1500); };
  await page.keyboard.press('KeyV'); await wait(1200);
  await rotateView(200);                                                 // at 800 px height, 200 px = 90°
  const before = (await state()).target;
  await showHand(fakeHand({ fingers: 2 })); await wait(500); await clearHand(); await wait(700);
  const after = (await state()).target, dx = after.x - before.x, dy = after.y - before.y;
  await rotateView(-200);
  check(Math.abs(dy) > 15 && Math.abs(dx) < Math.abs(dy) * .2, `forward in a view rotated by 90°: x ${dx.toFixed(1)}, y ${dy.toFixed(1)}`);
  return `x ${dx.toFixed(1)}, y ${dy.toFixed(1)} mm`;
});

await step('Vision: slow near the table; a fist with no object nearby does not move the arm', async () => {
  const route = async z => {
    await page.keyboard.press('KeyV'); await wait(1200);
    await driveTo({ z });
    const before = (await state()).target.x;
    await showHand(fakeHand({ fingers: 2 })); await wait(600); await clearHand(); await wait(700);
    return (await state()).target.x - before;
  };
  const high = await route(110), low = await route(30);
  check(low > 10 && low < high * .65, `${high.toFixed(0)} mm up high, ${low.toFixed(0)} mm near the table`);
  await page.keyboard.press('KeyV'); await wait(1200);
  const before = (await state()).target;
  await showHand(fakeHand({ fist: true })); await wait(900);
  const d = await state();
  check(d.gripper < 5 && ['x', 'y', 'z'].every(a => d.target[a] === before[a]), 'an empty fist moved the arm or the gripper did not close');
  await showHand(fakeHand({ angle: 135 })); await wait(900); await clearHand();
  return `${high.toFixed(0)} mm up high, ${low.toFixed(0)} mm near the table`;
});

await step('Keyboard also works while Vision is on', async () => {
  await showHand(fakeHand({ angle: 90 }));                             // vision: up
  const before = (await state()).target;
  await page.keyboard.down('KeyR'); await wait(500); await page.keyboard.up('KeyR');   // keyboard: forward
  await clearHand(); await wait(700);
  const after = (await state()).target;
  check(after.z - before.z > 15 && after.x - before.x > 15, `x +${(after.x - before.x).toFixed(1)}, z +${(after.z - before.z).toFixed(1)}`);
});

await step('Vision: grab an object with a fist, move it by moving the fist, release by opening the hand', async () => {
  await page.keyboard.press('KeyN'); await page.keyboard.press('KeyV'); await wait(1200);
  const d0 = await state();
  // the object with the most space around it; the gripper goes ~25 mm beside and above it, grab assist does the rest
  const clearance = c => Math.min(...d0.objects.filter(o => o !== c).map(o => Math.hypot(o.x - c.x, o.y - c.y)));
  const c = d0.objects.filter(c => c.x > 100).sort((a, b) => clearance(b) - clearance(a))[0];
  const side = { x: c.x - 20, y: c.y - Math.sign(c.y) * 15 };
  await driveTo({ ...side, z: 70 });
  await driveTo({ ...side, z: c.h / 2 + 15 }, 2);
  await wait(700);
  await showHand(fakeHand({ fist: true })); await wait(2000);
  let d = await state();
  check(d.held === c.name, `held: ${d.held}`);
  await showHand(fakeHand({ fist: true, center: [320, 280] })); await wait(600);   // the fist moved up
  await showHand(fakeHand({ fist: true })); await wait(700);
  d = await state();
  check(d.held === c.name && d.target.z > c.h / 2 + 30, `object was not lifted (z=${d.target.z.toFixed(1)})`);
  const beforeY = d.target.y;
  await showHand(fakeHand({ angle: 0 })); await wait(700);                            // open hand on the way, to the right: the object does not drop
  await showHand(fakeHand({ angle: 135 })); await wait(700);
  d = await state();
  check(d.held === c.name && d.target.y < beforeY - 15, `the object dropped or the arm did not move while steering with an open hand (${d.held})`);
  await goToZone();
  await showHand(fakeHand({ fist: true })); await wait(500);
  await showHand(fakeHand({ angle: 135 })); await wait(1500);                         // hand opened above the green zone: release
  d = await state();
  check(d.held === null && d.gripper > 90, `not released (gripper ${d.gripper.toFixed(0)}%)`);
  await clearHand();
  return `${c.name} grabbed and released with hand gestures`;
});

await step('Teach by showing: the taught move is repeated exactly and survives a reload', async () => {
  await page.keyboard.press('KeyN'); await page.keyboard.press('KeyV'); await wait(1200);
  const before = (await state()).target;
  await page.fill('#recordingName', 'wasd move cube');
  await page.locator('#recordingName').press('w'); await wait(300);
  check((await state()).target.z === before.z, 'the arm moved while a name was being typed');
  await page.fill('#recordingName', 'move cube');
  await page.click('#recordBtn');
  const c = (await state()).objects.filter(c => c.x > 100).sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y))[0];
  const Z = await page.evaluate(() => window.sim.ZONE);
  await driveTo({ x: c.x, y: c.y, z: 70 });
  await driveTo({ z: c.h / 2 }, 2);
  await page.keyboard.press('Space');
  await page.waitForFunction(name => window.sim.state().held === name, c.name, { timeout: 3000 });
  await driveTo({ z: 80 }); await goToZone(); await driveTo({ z: 45 });
  await page.keyboard.press('Space');
  const landed = () => page.waitForFunction(name => { const d = window.sim.state(); return d.held === null && d.inZone === 1 && !d.objects.find(c => c.name === name).falling; }, c.name, { timeout: 5000 });
  await landed();
  await page.click('#recordBtn');
  const first = (await state()).objects.find(o => o.name === c.name);
  check(/move cube/.test(await page.textContent('#recordingSelect')), 'the recording is not in the list');

  // even if the objects are shuffled, playback starts with the layout of the recording
  await page.keyboard.press('KeyN');
  await page.click('#playBtn');
  check((await state()).playing, 'playback did not start');
  await page.waitForFunction(() => !window.sim.state().playing, null, { timeout: 90000 });
  await landed();
  const last = (await state()).objects.find(o => o.name === c.name);
  const deviation = Math.hypot(last.x - first.x, last.y - first.y);
  check(deviation < 5, `playback put the object ${deviation.toFixed(1)} mm away`);

  // a direction key stops playback at once
  await page.click('#playBtn');
  await page.keyboard.press('KeyW', { delay: 100 });
  check(!(await state()).playing, 'a direction key did not stop playback');

  // the recording survives a reload and is gone after deletion; one saved with the old Turkish field names still loads
  await page.evaluate(() => localStorage.setItem('robotHareketleri', JSON.stringify(
    JSON.parse(localStorage.getItem('robotHareketleri')).map(r => ({ ad: r.name, kareler: r.frames, cisimler: r.objects })))));
  await page.reload();
  await page.waitForFunction(() => window.sim && window.sim.state().model !== 'loading', null, { timeout: 30000 });
  check(/move cube/.test(await page.textContent('#recordingSelect')), 'the recording was lost after the reload');
  page.once('dialog', d => d.accept());
  await page.click('#deleteBtn');
  check(await page.evaluate(() => localStorage.getItem('robotHareketleri') === '[]'), 'the recording was not deleted');
  return `${c.name}: playback deviation ${deviation.toFixed(2)} mm`;
});

await step('Voice command: the named object is moved, "stop" stops at once, everything fits in the green zone', async () => {
  // A fake recognizer replaces the microphone: phrases arrive through the real recognizer's events
  const hear = phrase => page.evaluate(c => { window.__recognizer.onresult({ results: [Object.assign([{ transcript: c }], { isFinal: true })] }); return document.getElementById('voiceNote').textContent; }, phrase);
  const say = async phrase => {                                     // hold T, phrase, release
    await page.keyboard.down('KeyT');
    if (phrase) await hear(phrase);
    await page.keyboard.up('KeyT');
    await page.waitForFunction(() => !document.getElementById('voiceBtn').classList.contains('listening'), null, { timeout: 5000 });
    return page.textContent('#voiceNote');
  };
  const done = ms => page.waitForFunction(() => { const d = window.sim.state(); return !d.playing && d.objects.every(c => !c.falling); }, null, { timeout: ms });
  await page.keyboard.press('KeyN'); await page.keyboard.press('KeyV');
  check(/didn't hear/.test(await say('')), 'an empty press gave no warning');
  check(/didn't understand/.test(await say('the weather is lovely today')), 'a meaningless phrase was accepted');
  check(/Which one/.test(await say('pick up the cube')), 'did not ask although there are several cubes');

  await say('put the blue cylinder in the green zone');
  await done(40000);
  let d = await state();
  check(d.inZone === 1, `${d.inZone} objects in the zone`);
  const Z = await page.evaluate(() => window.sim.ZONE), blue = d.objects.find(c => c.name === 'cylinder-1');
  check(Math.abs(blue.x - Z.x) < Z.s / 2 && Math.abs(blue.y - Z.y) < Z.s / 2, 'the moved object is not the blue cylinder');

  await say('pick up the red cube');
  await page.waitForFunction(() => window.sim.state().held === 'cube-0', null, { timeout: 20000 });
  await page.keyboard.down('KeyT'); await hear('stop');               // before the key is released
  d = await state();
  check(!d.playing && d.held === 'cube-0', '"stop" did not stop the arm or the object dropped');
  await page.keyboard.up('KeyT'); await wait(600);

  await say('put everything in the green zone');                            // continues with the cube already held
  await done(150000);
  d = await state();
  check(d.inZone === 7 && d.held === null, `${d.inZone}/7 in the zone`);
  return '7/7 objects moved by voice';
});

await step('The Control with Vision button opens the camera and the hand detection model loads', async () => {
  await page.click('#visionBtn');
  await page.waitForFunction(() => /Vision on/.test(document.getElementById('visionBtn').textContent)
    || /Could not start|permission/.test(document.getElementById('visionNote').textContent), null, { timeout: 180000 });   // ~17 MB is downloaded on first use
  check(/Vision on/.test(await page.textContent('#visionBtn')), await page.textContent('#visionNote'));
  check(await page.isVisible('#camera'), 'the camera panel is not visible');
  await page.waitForFunction(() => /No hand in view/.test(document.getElementById('gesture').textContent), null, { timeout: 10000 });
  await page.screenshot({ path: join(ROOT, 'tests', 'vision_screenshot.png') });
  await page.click('#closeCamera');
  check(!(await page.isVisible('#camera')), 'the camera did not close');
  return 'no hand in the fake camera, the arm stays still';
});

await step('Still no console errors at the end', async () => { check(errors.length === 0, errors.join(' | ')); });

await browser.close();
console.log(results.join('\n'));
console.log(failed ? '\nSome tests FAILED.' : `\nAll ${results.length} browser tests passed.`);
process.exit(failed ? 1 : 0);
