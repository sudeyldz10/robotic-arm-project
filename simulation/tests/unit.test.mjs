// Unit tests: kinematics, Arduino code (compiled on the computer), Blender model.
// Run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const K = createRequire(import.meta.url)(join(ROOT, 'kinematics.js'));
const rad = d => d * Math.PI / 180;
const robot = (r, yawDeg, z) => ({ x: r * Math.cos(rad(yawDeg)), y: r * Math.sin(rad(yawDeg)), z });

// ---------------- Kinematics ----------------
test('home position is reachable', () => {
  assert.ok(K.ik(K.HOME.x, K.HOME.y, K.HOME.z));
});

test('inverse kinematics -> forward kinematics returns to the same point (0.01 mm)', () => {
  let count = 0;
  for (let x = -100; x <= 320; x += 10)
    for (let y = -300; y <= 300; y += 10)
      for (let z = 0; z <= 270; z += 10) {
        const J = K.ik(x, y, z);
        if (!J) continue;
        const p = K.fk(J);
        assert.ok(Math.hypot(p.x - x, p.y - y, p.z - z) < 0.01, `(${x},${y},${z}) -> ${JSON.stringify(p)}`);
        count++;
      }
  assert.ok(count > 5000, `not enough reachable points: ${count}`);
});

test('all object positions on the table and the drop zone are reachable', () => {
  // the simulation places objects within r=130..240 mm, yaw=-45..80°; gripper height 11-13 mm
  for (let r = 130; r <= 240; r += 5)
    for (let yaw = -45; yaw <= 80; yaw += 5)
      for (const z of [11, 13, 40])
        assert.ok(K.ik(...Object.values(robot(r, yaw, z))), `r=${r} yaw=${yaw} z=${z}`);
  // corners of the drop zone (center x=33, y=-187, 80x80)
  for (const dx of [-30, 0, 30]) for (const dy of [-30, 0, 30])
    assert.ok(K.ik(33 + dx, -187 + dy, 30), `zone ${dx},${dy}`);
});

test('unreachable points are rejected', () => {
  assert.equal(K.ik(150, 0, 5), null, 'inside the table');
  assert.equal(K.ik(400, 0, 50), null, 'too far');
  assert.equal(K.ik(40, 0, 80), null, 'too close to the body');
  assert.equal(K.ik(-150, 10, 80), null, 'behind the robot (base limit ±90°)');
  assert.equal(K.ik(150, 0, 300), null, 'above Z_MAX');
});

test('joint angles stay within servo limits', () => {
  for (let x = -100; x <= 320; x += 15)
    for (let y = -300; y <= 300; y += 15)
      for (let z = 0; z <= 270; z += 15) {
        const J = K.ik(x, y, z);
        if (!J) continue;
        for (const s of K.servos(J, 50)) assert.ok(s >= 0 && s <= 180);
      }
});

// ---------------- Matrix-based kinematics (DH + Jacobian) ----------------
const thRad = J => [J.yaw * Math.PI / 180, J.a * Math.PI / 180, -J.b * Math.PI / 180];

test('DH matrix forward kinematics equals analytical forward kinematics (1e-9 mm)', () => {
  for (let i = 0; i < 2000; i++) {
    const J = { yaw: -90 + Math.random() * 180, a: Math.random() * 180, b: Math.random() * 160 };
    const [x, y, z] = K.fkMatrix(thRad(J)), p = K.fk(J);
    assert.ok(Math.hypot(x - p.x, y - p.y, z - p.z) < 1e-9, JSON.stringify(J));
  }
});

test('T04 matrix: the gripper is horizontal at every angle and faces the same way as the base', () => {
  for (let i = 0; i < 500; i++) {
    const J = { yaw: -90 + Math.random() * 180, a: Math.random() * 180, b: Math.random() * 160 };
    const T = K.fkMatrixT(thRad(J));
    const yaw = J.yaw * Math.PI / 180;
    assert.ok(Math.abs(T[2][0]) < 1e-12, 'z component of the gripper axis must be 0');
    assert.ok(Math.abs(T[0][0] - Math.cos(yaw)) < 1e-12 && Math.abs(T[1][0] - Math.sin(yaw)) < 1e-12);
    assert.deepEqual(T[3], [0, 0, 0, 1]);
  }
});

test('ikMatrix gives the analytical solution at the home position', () => {
  const m = K.ikMatrix(150, 0, 110), a = K.ik(150, 0, 110);
  assert.ok(Math.abs(m.yaw) < 1e-6);
  assert.ok(Math.abs(m.a - a.a) < 0.01 && Math.abs(m.b - a.b) < 0.01, JSON.stringify(m));
});

test('ikMatrix equals analytical ik in the whole workspace (reachability + 0.05°)', () => {
  let common = 0, maxIter = 0;
  for (let x = -100; x <= 320; x += 10)
    for (let y = -300; y <= 300; y += 10)
      for (let z = 0; z <= 270; z += 10) {
        const a = K.ik(x, y, z), m = K.ikMatrix(x, y, z);
        assert.equal(!!m, !!a, `(${x},${y},${z}) analytical=${!!a} matrix=${!!m}`);
        if (!a) continue;
        assert.ok(Math.abs(a.yaw - m.yaw) < 0.05 && Math.abs(a.a - m.a) < 0.05 && Math.abs(a.b - m.b) < 0.05,
          `(${x},${y},${z}) analytical ${JSON.stringify(a)} matrix ${JSON.stringify(m)}`);
        const [px, py, pz] = K.fkMatrix(thRad(m));
        assert.ok(Math.hypot(px - x, py - y, pz - z) < 0.01);
        maxIter = Math.max(maxIter, m.iter);
        common++;
      }
  assert.ok(common > 25000, `${common} points`);
  assert.ok(maxIter <= 20, `cold start took up to ${maxIter} iterations`);
});

test('ikMatrix converges in ≤3 iterations from the previous solution and never loses it along the way', () => {
  let J = K.ikMatrix(150, 0, 110), p = { x: 150, y: 0, z: 110 }, step = 0;
  for (let s = 0; s < 20000; s++) {
    const ax = 'xyz'[s % 3], c = { ...p };
    c[ax] += Math.sin(s * 0.37) > 0 ? 2 : -2;   // ~2 mm per frame, as in the simulation
    const a = K.ik(c.x, c.y, c.z), m = K.ikMatrix(c.x, c.y, c.z, J);
    assert.equal(!!m, !!a, `(${c.x},${c.y},${c.z}) with warm start`);
    if (!m) continue;
    assert.ok(m.iter <= 3, `${m.iter} iterations`);
    p = c; J = m; step++;
  }
  assert.ok(step > 10000);
});

test('ikMatrix rejects backward-reaching and unreachable solutions', () => {
  assert.equal(K.ikMatrix(-100, -110, 170), null, 'behind the robot (no solution over the shoulder)');
  assert.equal(K.ikMatrix(150, 0, 5), null);
  assert.equal(K.ikMatrix(400, 0, 50), null);
  assert.equal(K.ikMatrix(40, 0, 80), null);
  assert.ok(K.ikMatrix(0, -200, 60), 'a base angle of exactly -90° is valid');
});

// ---------------- Arduino code ----------------
const buildDir = mkdtempSync(join(tmpdir(), 'robotarm-'));
const runner = join(buildDir, 'runner');
function arduino(lines) {
  const r = spawnSync(runner, { input: lines.join('\n') + '\n', encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
}
const readState = line => {
  const [, x, y, z, g, s0, s1, s2, s3] = line.match(/(-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (\d+) \| (-?\d+) (-?\d+) (-?\d+) (-?\d+)/).map(Number);
  return { x, y, z, g, servo: [s0, s1, s2, s3] };
};

test('Arduino code compiles without warnings', () => {
  const r = spawnSync('clang++', ['-std=c++17', '-Wall', '-Wextra', '-Werror',
    '-I', join(ROOT, 'tests/arduino_mock'), join(ROOT, 'tests/arduino_mock/runner.cpp'), '-o', runner], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
});

test('Arduino inverse kinematics gives the same result as the simulation', () => {
  const points = [];
  for (let x = -60; x <= 310; x += 17)
    for (let y = -290; y <= 290; y += 23)
      for (let z = 0; z <= 270; z += 19) points.push([x, y, z]);
  const output = arduino(points.map(p => `IK ${p.join(' ')}`)).split('\n').filter(s => s.startsWith('IK'));
  assert.equal(output.length, points.length);
  let common = 0;
  points.forEach(([x, y, z], i) => {
    const js = K.ik(x, y, z), c = output[i].split(' ');
    if (c[1] === 'none') { assert.equal(js, null, `JS reaches it, Arduino does not: ${x},${y},${z}`); return; }
    assert.ok(js, `Arduino reaches it, JS does not: ${x},${y},${z}`);
    const [yaw, a, b] = c.slice(2).map(Number);
    assert.ok(Math.abs(yaw - js.yaw) < 0.01 && Math.abs(a - js.a) < 0.01 && Math.abs(b - js.b) < 0.01,
      `${x},${y},${z}: arduino ${yaw},${a},${b} js ${js.yaw},${js.a},${js.b}`);
    common++;
  });
  assert.ok(common > 300);
});

test('Arduino starts at the home position, servos on the right pins and without a jump', () => {
  const first = arduino([]).split('\n')[0];
  const d = readState(first);
  assert.deepEqual([d.x, d.y, d.z, d.g], [150, 0, 110, 100]);
  assert.match(first, /pin 3 5 6 9/);
  assert.match(first, /early 1/, 'the angle must be written before attach()');
});

test('Arduino keyboard commands move the right axis by 5 mm', () => {
  // w up, s down, a left, d right, r forward, f back
  const expected = { w: [150, 0, 115], s: [150, 0, 105], a: [150, 5, 110], d: [150, -5, 110], r: [155, 0, 110], f: [145, 0, 110] };
  for (const [key, [x, y, z]] of Object.entries(expected)) {
    const line = arduino([`SERIAL ${key}\\n`]).split('\n').find(s => s.startsWith('SERIAL'));
    const d = readState(line);
    assert.deepEqual([d.x, d.y, d.z], [x, y, z], `key ${key}`);
  }
  const d = readState(arduino(['SERIAL rrrr\\n']).split('\n').find(s => s.startsWith('SERIAL')));
  assert.equal(d.x, 170, '"rrrr" must move 4 steps forward');
  // old keys must no longer move or reset the arm
  const old = readState(arduino(['SERIAL rr\\n', 'SERIAL h\\n']).split('\n').filter(s => s.startsWith('SERIAL'))[1]);
  assert.equal(old.x, 160, '"h" must no longer reset');
});

test('Arduino gripper and reset commands', () => {
  const out = arduino(['SERIAL kkk\\n', 'SERIAL o\\n', 'SERIAL rrrrwwwaa\\n', 'SERIAL v\\n']).split('\n').filter(s => s.startsWith('SERIAL'));
  assert.equal(readState(out[0]).g, 70);
  assert.equal(readState(out[1]).g, 80);
  const afterReset = readState(out[3]);
  assert.deepEqual([afterReset.x, afterReset.y, afterReset.z, afterReset.g], [150, 0, 110, 100]);
  assert.deepEqual(afterReset.servo, readState(arduino([]).split('\n')[0]).servo);
});

test('Arduino stops at the limit and prints a warning', () => {
  const out = arduino(['SERIAL ' + 's'.repeat(40) + '\\n']);
  const d = readState(out.split('\n').find(s => s.startsWith('SERIAL')));
  assert.ok(d.z >= K.Z_MIN && d.z < K.Z_MIN + 5, `z=${d.z}`);
  assert.match(out, /Unreachable position/);
});

test('Arduino handles the simulation command (P x,y,z,g), servos match the simulation', () => {
  const out = arduino(['SERIAL P200,50,30,40\\n']).split('\n');
  const d = readState(out.find(s => s.startsWith('SERIAL')));
  assert.deepEqual([d.x, d.y, d.z, d.g], [200, 50, 30, 40]);
  const expected = K.servos(K.ik(200, 50, 30), 40);
  d.servo.forEach((s, i) => assert.ok(Math.abs(s - expected[i]) <= 1, `servo ${i}: ${s} / ${expected[i]}`));
  // smoothing: at most ~1.5° change every 15 ms
  assert.ok(Number(out.find(s => s.startsWith('MAXSTEP')).split(' ')[1]) <= 2);
});

test('Arduino ignores malformed or unreachable P commands', () => {
  const out = arduino(['SERIAL P1,2\\n', 'SERIAL P999,0,50,50\\n', 'SERIAL Pabc,def\\n']).split('\n').filter(s => s.startsWith('SERIAL'));
  for (const s of out) {
    const d = readState(s);
    assert.deepEqual([d.x, d.y, d.z], [150, 0, 110]);
  }
});

// ---------------- Blender model ----------------
function readGlb(route) {
  const b = readFileSync(route);
  assert.equal(b.readUInt32LE(0), 0x46546c67, 'glTF signature');
  assert.equal(b.readUInt32LE(4), 2, 'glTF version 2');
  const len = b.readUInt32LE(12);
  return { json: JSON.parse(b.subarray(20, 20 + len).toString()), bytes: b };
}

test('Blender model has the right joint hierarchy and dimensions', () => {
  const { json } = readGlb(join(ROOT, 'robot_arm.glb'));
  const name = n => json.nodes.find(x => x.name === n);
  const indexOfNode = n => json.nodes.findIndex(x => x.name === n);
  const chain = [['Robot', 'Body'], ['Body', 'Shoulder'], ['Shoulder', 'Elbow'], ['Elbow', 'Wrist'], ['Wrist', 'FingerLeft'], ['Wrist', 'FingerRight'], ['Robot', 'Base_Fixed']];
  for (const [parent, child] of chain)
    assert.ok((name(parent).children || []).includes(indexOfNode(child)), `${child} must be under ${parent}`);
  const t = n => (name(n).translation || [0, 0, 0]).map(v => v * 1000);
  const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 0.01);
  assert.ok(near(t('Shoulder'), [0, K.H, 0]), 'shoulder height H');
  assert.ok(near(t('Elbow'), [K.L1, 0, 0]), 'upper arm L1');
  assert.ok(near(t('Wrist'), [K.L2, 0, 0]), 'forearm L2');
  assert.ok(near(t('FingerLeft'), [0, 0, -27]) && near(t('FingerRight'), [0, 0, 27]), 'fingers fully open');
  for (const n of json.nodes) assert.ok(!n.rotation && !n.scale, `${n.name} must be in rest pose`);
  for (const m of json.meshes) for (const p of m.primitives) assert.ok('NORMAL' in p.attributes, `${m.name} normals`);
  assert.ok(json.materials.length >= 4);
});

test('robot_model.js contains the current GLB file', () => {
  const { bytes } = readGlb(join(ROOT, 'robot_arm.glb'));
  const js = readFileSync(join(ROOT, 'robot_model.js'), 'utf8');
  const b64 = js.match(/window\.ROBOT_GLB = "([^"]+)"/)[1];
  assert.ok(Buffer.from(b64, 'base64').equals(bytes), 'run node tools/embed_model.mjs');
});

// ---------------- Vision: hand gesture recognition ----------------
const HAND = createRequire(import.meta.url)(join(ROOT, 'hand_control.js'));
const { fakeHand } = await import('./fake_hand.mjs');
const frames = (d, hand, n = 5) => { let r; for (let i = 0; i < n; i++) r = d.frame(hand); return r; };

test('vision: open hand directions from the reference photos give the right command', () => {
  for (const [angle, expected] of [[90, 'up'], [-90, 'down'], [180, 'left'], [0, 'right'], [100, 'up'], [-170, 'left']]) {
    const r = frames(HAND.create(), fakeHand({ angle }));
    assert.deepEqual([...r.commands], [expected], `angle ${angle}`);
  }
});

test('vision: a diagonal hand or losing the hand stops the arm', () => {
  const d = HAND.create();
  frames(d, fakeHand({ angle: 90 }));
  assert.equal(frames(d, fakeHand({ angle: 45 })).commands.size, 0);
  frames(d, fakeHand({ angle: 90 }));
  assert.equal(frames(d, null, HAND.LOST_FRAMES).commands.size, 0);
});

test('vision: 2 fingers forward, 1 finger back; hand distance does not matter', () => {
  const d = HAND.create();
  assert.equal(frames(d, fakeHand({ fingers: 1, angle: 180 })).commands.size, 0, 'one finger pointing sideways: stop');
  for (const size of [60, 100, 150]) for (const angle of [90, 45]) {
    assert.deepEqual([...frames(d, fakeHand({ fingers: 2, size, angle })).commands], ['forward']);
    assert.deepEqual([...frames(d, fakeHand({ fingers: 1, size, angle })).commands], ['back']);
  }
  assert.deepEqual([...frames(d, fakeHand({ size: 150 })).commands], ['up']);
});

test('vision: a third finger during forward/back does not push the arm sideways; a fully open hand changes direction', () => {
  for (const [fingers, command] of [[2, 'forward'], [1, 'back']]) {
    const d = HAND.create();
    frames(d, fakeHand({ fingers, angle: 90 }));
    assert.deepEqual([...frames(d, fakeHand({ fingers: 3, angle: 0 })).commands], [command]);
    assert.deepEqual([...frames(d, REAL.right).commands], ['right']);
  }
});

test('vision: 1-2 fingers do not open the gripper while holding an object, an open hand does', () => {
  const d = HAND.create(), events = [];
  for (const p of [0, 2, 1, 0, 4]) for (let i = 0; i < 5; i++) events.push(d.frame(fakeHand({ fingers: p })).gripper);
  assert.deepEqual(events.filter(Boolean), ['close', 'close', 'open']);
});

test('vision: a fist closes the gripper, opening the hand opens it (once)', () => {
  const d = HAND.create();
  const events = [];
  for (let i = 0; i < 8; i++) events.push(d.frame(fakeHand({ fist: true })).gripper);
  assert.deepEqual(events.filter(Boolean), ['close']);
  assert.equal(d.gesture, 'fist');
  assert.equal(d.commands.size, 0, 'the arm must stay in place when a fist is made');
  events.length = 0;
  for (let i = 0; i < 8; i++) events.push(d.frame(fakeHand({ angle: 135 })).gripper);
  assert.deepEqual(events.filter(Boolean), ['open']);
});

test('vision: moving the hand while in a fist moves the held object', () => {
  const d = HAND.create();
  frames(d, fakeHand({ fist: true, center: [320, 360] }));
  assert.deepEqual([...frames(d, fakeHand({ fist: true, center: [400, 360] })).commands], ['right']);
  assert.deepEqual([...frames(d, fakeHand({ fist: true, center: [240, 290] })).commands].sort(), ['left', 'up']);
  assert.equal(frames(d, fakeHand({ fist: true, size: 130 })).commands.size, 0, 'moving closer must not mean forward');
  assert.equal(frames(d, fakeHand({ fist: true })).commands.size, 0);
});

test('vision: single-frame flicker does not change the gesture', () => {
  const d = HAND.create();
  frames(d, fakeHand({ angle: 90 }));
  const r = d.frame(fakeHand({ angle: -90 }));
  assert.deepEqual([...r.commands], ['up']);
});

// hand_samples.json: points MediaPipe found in the reference hand photos (real hand)
const REAL = Object.fromEntries(Object.entries(JSON.parse(readFileSync(join(ROOT, 'tests', 'hand_samples.json'), 'utf8')))
  .map(([name, lm]) => [name, lm.map(([x, y]) => ({ x, y, z: 0 }))]));

test('vision: real hand photos give the right command (including right with a bent wrist)', () => {
  for (const [name, expected] of [['up', 'up'], ['down', 'down'], ['left', 'left'], ['right', 'right'], ['near', 'up'], ['far', 'up'],
    ['down_one', 'down'], ['down_two', 'down'], ['two_fingers', 'forward'], ['one_finger', 'back']]) {
    const d = HAND.create();
    assert.deepEqual([...frames(d, REAL[name]).commands], [expected], name);
  }
  const d = HAND.create();
  assert.equal(frames(d, REAL.fist).gesture, 'fist');
  assert.equal(d.commands.size, 0);
});

test('vision: the gripper opens when the hand opens even if the fist was lost for a moment', () => {
  const d = HAND.create();
  frames(d, fakeHand({ fist: true }));
  const events = [];
  for (const hand of [...Array(HAND.LOST_FRAMES + 2).fill(null), ...Array(8).fill(fakeHand({ angle: 135 }))]) events.push(d.frame(hand).gripper);
  assert.deepEqual(events.filter(Boolean), ['open']);
});

// ---------------- Voice command ----------------
const VOICE = createRequire(import.meta.url)(join(ROOT, 'voice_command.js'));

test('voice: English phrases become the right command', () => {
  for (const [phrase, expected] of [
    ['Put the red cube in the green zone.', { type: 'move', color: 0, shape: 'cube' }],
    ['take the green ball to the green zone', { type: 'move', color: 2, shape: 'ball' }],
    ['PICK UP THE BLUE CYLINDER', { type: 'pick', color: 1, shape: 'cylinder' }],
    ['move the yellow one', { type: 'move', color: 3, shape: null }],
    ['put it in the green zone', { type: 'move', color: null, shape: null }],
    ['put everything in the green zone', { type: 'all', color: null, shape: null }], ['collect all objects', { type: 'all', color: null, shape: null }],
    ['put the objects in the green area', { type: 'all', color: null, shape: null }], ['put all cubes in the green zone', { type: 'all', color: null, shape: 'cube' }],
    ['gather all the balls', { type: 'all', color: null, shape: 'ball' }],
    ['move up five centimeters', { type: 'dir', dir: 'up', mm: 50 }], ['go right 30 millimeters', { type: 'dir', dir: 'right', mm: 30 }],
    ['go left', { type: 'dir', dir: 'left', mm: 40 }], ['5cm forward', { type: 'dir', dir: 'forward', mm: 50 }], ['move backwards', { type: 'dir', dir: 'back', mm: 40 }],
    ['release', { type: 'open' }], ['let go', { type: 'open' }], ['close the gripper', { type: 'close' }], ['go back home', { type: 'reset' }],
    ['okay stop now', { type: 'stop' }], ["don't drop the red cube, stop", { type: 'stop' }],
    ['grab the red one', { type: 'pick', color: 0, shape: null }], ['take the blue box', { type: 'pick', color: 1, shape: 'cube' }],
    ['pick up the green one', { type: 'pick', color: 2, shape: null }],
    ['the weather is lovely today', null], ['red cube', null], ['pick it up', null], ['', null],
  ]) assert.deepEqual(VOICE.parse(phrase), expected, phrase);
});

test('voice: the first guess that is understood is used', () => {
  assert.equal(VOICE.pick(['pick up the bread tube', 'pick up the red cube']), 'pick up the red cube');
  assert.equal(VOICE.pick(['of course', 'of course not']), undefined);
});

test('voice: a taught motion is called by its name, longer names first', () => {
  const names = ['Move cube', 'move cube fast', 'wave'];
  assert.deepEqual(VOICE.parse('move cube', names), { type: 'play', i: 0 });
  assert.deepEqual(VOICE.parse('Move cube fast!', names), { type: 'play', i: 1 });
  assert.deepEqual(VOICE.parse('now wave', names), { type: 'play', i: 2 });
  assert.deepEqual(VOICE.parse('wave but stop', names), { type: 'stop' });
});

test('voice: color names match the number of colors in the simulation', () => {
  const html = readFileSync(join(ROOT, 'simulation.html'), 'utf8');
  assert.equal(html.match(/const COLORS = \[([^\]]+)\]/)[1].split(',').length, VOICE.COLORS.length);
});
