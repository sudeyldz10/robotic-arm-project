// Kinematics of the 4 DOF robot arm. Used by both the simulation and the tests.
// Dimensions must be THE SAME as in the Arduino code (robot_arm/robot_arm.ino).
(function (root) {
  const K = {
    H: 70,    // table to shoulder axis (mm)
    L1: 120,  // shoulder -> elbow
    L2: 120,  // elbow -> wrist
    G: 60,    // wrist -> gripper center
    Z_MIN: 8, Z_MAX: 260,
    HOME: { x: 150, y: 0, z: 110 },
  };
  const deg = r => r * 180 / Math.PI;

  // Gripper center (x forward, y left, z up) -> joint angles (degrees) or null.
  // The gripper always stays horizontal.
  K.ik = function (x, y, z) {
    const { H, L1, L2, G, Z_MIN, Z_MAX } = K;
    if (z < Z_MIN || z > Z_MAX) return null;
    const horizontal = Math.hypot(x, y);
    if (horizontal < G + 30) return null;
    const r = horizontal - G, zz = z - H;
    const d = Math.hypot(r, zz);
    if (d > L1 + L2 - 1 || d < Math.abs(L1 - L2) + 20) return null;
    const cb = (d * d - L1 * L1 - L2 * L2) / (2 * L1 * L2);
    const b = Math.acos(Math.max(-1, Math.min(1, cb)));
    const a = Math.atan2(zz, r) + Math.atan2(L2 * Math.sin(b), L1 + L2 * Math.cos(b));
    const J = { yaw: deg(Math.atan2(y, x)), a: deg(a), b: deg(b) };
    if (J.yaw < -90 || J.yaw > 90 || J.a < 0 || J.a > 180 || J.b < 0 || J.b > 160) return null;
    return J;
  };

  // Compute the gripper center from the joint angles (used for verification in the tests)
  K.fk = function (J) {
    const { H, L1, L2, G } = K;
    const r = Math.PI / 180, a = J.a * r, b = J.b * r, yaw = J.yaw * r;
    const horizontal = L1 * Math.cos(a) + L2 * Math.cos(a - b) + G;
    return { x: horizontal * Math.cos(yaw), y: horizontal * Math.sin(yaw), z: H + L1 * Math.sin(a) + L2 * Math.sin(a - b) };
  };

  // ---------------- Matrix-based kinematics (DH + Jacobian) ----------------
  // DH table (θ variable, d, a, α):
  //   1 Base    : θ1 = yaw          d = H  a = 0   α = 90°
  //   2 Shoulder: θ2 = a            d = 0  a = L1  α = 0
  //   3 Elbow   : θ3 = −b           d = 0  a = L2  α = 0
  //   4 Wrist   : θ4 = −(θ2+θ3)     d = 0  a = G   α = 0   (keeps the gripper horizontal)
  const multiply = (A, B) => A.map(r => B[0].map((_, j) => r.reduce((s, x, k) => s + x * B[k][j], 0)));
  function dh(t, d, a, al) {
    const c = Math.cos(t), s = Math.sin(t), ca = Math.cos(al), sa = Math.sin(al);
    return [[c, -s * ca,  s * sa, a * c],
            [s,  c * ca, -c * sa, a * s],
            [0,  sa,      ca,     d    ],
            [0,  0,       0,      1    ]];
  }
  K.dhTable = th => [
    [th[0], K.H, 0, Math.PI / 2],
    [th[1], 0, K.L1, 0],
    [th[2], 0, K.L2, 0],
    [-(th[1] + th[2]), 0, K.G, 0],
  ];
  // T04 = A1·A2·A3·A4 (4x4 homogeneous matrix)
  K.fkMatrixT = th => K.dhTable(th).map(s => dh(...s)).reduce(multiply);
  // θ (radians, [θ1, θ2, θ3]) -> gripper center [x, y, z]
  K.fkMatrix = th => { const T = K.fkMatrixT(th); return [T[0][3], T[1][3], T[2][3]]; };

  // Solve a 3x3 linear system (Cramer)
  const det3 = m => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1])
                  - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0])
                  + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
  function solve3(M, v) {
    const D = det3(M);
    return [0, 1, 2].map(i => det3(M.map((r, k) => r.map((x, j) => (j === i ? v[k] : x)))) / D);
  }

  const R = Math.PI / 180;
  const wrap = t => Math.atan2(Math.sin(t), Math.cos(t));   // wrap the angle into (-π, π]
  const HOME_TH = [0, Math.PI / 2, -2.3];   // default start: elbow up

  // Inverse kinematics, damped least squares: Δθ = Jᵀ (J Jᵀ + λ² I)⁻¹ e
  // start: converges in a few steps when given the previous solution {yaw, a, b} (degrees).
  // Returns: same form as ik(), {yaw, a, b} (+ iter: iterations used), or null.
  K.ikMatrix = function (x, y, z, start) {
    const { H, L1, L2, G, Z_MIN, Z_MAX } = K;
    // workspace limits are the same as in the analytical solution
    if (z < Z_MIN || z > Z_MAX) return null;
    const horizontal = Math.hypot(x, y);
    if (horizontal < G + 30) return null;
    const d = Math.hypot(horizontal - G, z - H);
    if (d > L1 + L2 - 1 || d < Math.abs(L1 - L2) + 20) return null;

    const yawTarget = Math.atan2(y, x);
    // start: previous solution, otherwise the elbow-up home pose (base angle already facing the target)
    let th = start ? [start.yaw * R, start.a * R, -start.b * R] : [yawTarget, HOME_TH[1], HOME_TH[2]];
    const target = [x, y, z], lambda = 0.5, h = 1e-6, MAX_STEP = 0.25;
    for (let it = 0; it < 100; it++) {
      const p = K.fkMatrix(th);
      const e = target.map((v, i) => v - p[i]);
      if (Math.hypot(...e) < 0.01) {
        const J = { yaw: wrap(th[0]) / R, a: wrap(th[1]) / R, b: -wrap(th[2]) / R, iter: it };
        // numerical rounding at a limit (e.g. yaw = -90.0000001) must not reject the solution
        const EPS = 1e-4, limit = (v, lo, hi) => (v < lo - EPS || v > hi + EPS ? NaN : Math.min(hi, Math.max(lo, v)));
        J.yaw = limit(J.yaw, -90, 90); J.a = limit(J.a, 0, 180); J.b = limit(J.b, 0, 160);
        if ([J.yaw, J.a, J.b].some(Number.isNaN)) return null;
        // the gripper must face the target (reaching backwards over the shoulder is invalid)
        if (Math.abs(wrap(th[0] - yawTarget)) > R) return null;
        return J;
      }
      // numerical Jacobian (3x3): column j = ∂p/∂θj
      const Jm = [[], [], []];
      for (let j = 0; j < 3; j++) {
        const t2 = [...th]; t2[j] += h;
        const p2 = K.fkMatrix(t2);
        for (let i = 0; i < 3; i++) Jm[i][j] = (p2[i] - p[i]) / h;
      }
      const JJt = [0, 1, 2].map(i => [0, 1, 2].map(k =>
        Jm[i].reduce((s, _, j) => s + Jm[i][j] * Jm[k][j], 0) + (i === k ? lambda * lambda : 0)));
      const u = solve3(JJt, e);
      const dth = [0, 1, 2].map(j => Jm.reduce((s, r, i) => s + r[j] * u[i], 0));
      // limit the step size: big jumps throw the solution to another branch or to multiples of 360°
      const scale = Math.min(1, MAX_STEP / Math.max(...dth.map(Math.abs)));
      for (let j = 0; j < 3; j++) th[j] = wrap(th[j] + dth[j] * scale);
    }
    return null; // did not converge
  };

  // Same mapping as the servo angles on the Arduino (default calibration)
  K.servos = (J, gripper) => [
    Math.min(180, Math.max(0, 90 + J.yaw)),
    Math.min(180, Math.max(0, J.a)),
    Math.min(180, Math.max(0, J.b)),
    Math.round(30 + (90 - 30) * gripper / 100),
  ];

  root.Kinematics = K;
  if (typeof module !== 'undefined') module.exports = K;
})(typeof window !== 'undefined' ? window : globalThis);
