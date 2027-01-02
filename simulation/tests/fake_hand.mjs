// Synthetic MediaPipe hand points for the tests (21 points, normalized 0..1, camera image not mirrored).
// angle: finger direction (in the mirrored image the user sees; 90 up, 0 right, 180 left, -90 down)
// size: palm size (pixels), center: wrist position in the mirrored image (pixels), fist: are the fingers closed,
// fingers: number of open fingers (starting from the index)
export function fakeHand({ angle = 90, size = 100, center = [320, 360], fist = false, fingers = fist ? 0 : 4, width = 640, height = 480 } = {}) {
  const r = angle * Math.PI / 180;
  const u = [Math.cos(r), -Math.sin(r)];          // finger direction (y down)
  const n = [-u[1], u[0]];                          // palm width direction
  const P = (a, b) => [center[0] + u[0] * a * size + n[0] * b * size, center[1] + u[1] * a * size + n[1] * b * size];
  const p = new Array(21);
  p[0] = P(0, 0);
  for (let t = 1; t <= 4; t++) p[t] = P(0.25 * t, -0.35 - 0.12 * t);   // thumb
  const side = [-0.3, -0.1, 0.1, 0.3];
  for (let k = 0; k < 4; k++) {
    const b = 5 + 4 * k;
    p[b] = P(1, side[k]);
    if (k >= fingers) { p[b + 1] = P(1.35, side[k]); p[b + 2] = P(1.15, side[k]); p[b + 3] = P(0.85, side[k]); }
    else { p[b + 1] = P(1.4, side[k]); p[b + 2] = P(1.65, side[k]); p[b + 3] = P(1.85, side[k]); }
  }
  return p.map(([x, y]) => ({ x: 1 - x / width, y: y / height, z: 0 }));
}
