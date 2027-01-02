// Controlling the robot arm with hand gestures (computer vision): gesture classification.
// Derives robot commands from the 21 hand points given by MediaPipe Hand Landmarker.
// Not tied to a camera; used by both the simulation and the tests.
//
// Gestures in the reference photos:
//   Open hand, fingers up          -> up
//   Open hand, fingers down        -> down
//   Open hand, fingers left/right  -> left / right   (from the user's point of view, mirrored image)
//   2 fingers up (index + middle)  -> forward
//   1 finger up (index)            -> back   (neither one releases a held object)
//   Fist (fingers closed)          -> gripper closes (grab); opening the hand opens it (release)
//   Moving the hand while in a fist -> move the held object (relative to where the fist was made)
//   Hand diagonal or out of frame  -> stop
(function (root) {
  // Hand point indices (MediaPipe)
  const WRIST = 0, MCP = [5, 9, 13, 17], PIP = [6, 10, 14, 18], TIP = [8, 12, 16, 20];

  const E = {
    VERTICAL_ANGLE: 30,        // up/down: fingers may lean at most this many degrees from vertical
    FINGER_ANGLE: 60,     // forward/back: the index finger may lean at most this much from vertical
    HORIZONTAL_ANGLE: 42,      // left/right: wider, because the wrist cannot bend fully sideways
    FIST_SHIFT: 0.6,  // dead zone when moving with a fist (in palm sizes)
    STABLE_FRAMES: 3,    // consecutive frames needed before a gesture counts
    LOST_FRAMES: 6,      // stop if the hand is missing for this many frames
  };

  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const mean = ps => ({ x: ps.reduce((s, p) => s + p.x, 0) / ps.length, y: ps.reduce((s, p) => s + p.y, 0) / ps.length });

  // Measurements of a single frame: is the hand open, which way it points, how big it is
  E.measure = function (lm, width = 640, height = 480) {
    const p = lm.map(q => ({ x: (1 - q.x) * width, y: q.y * height }));   // pixels in the mirrored image (x right, y down)
    const wrist = p[WRIST];
    const palm = mean(MCP.map(i => p[i]));
    // Palm size: the largest distance from wrist to knuckles and between knuckles (changes little when the hand turns)
    const scale = Math.max(distance(wrist, p[9]), distance(wrist, p[5]), distance(wrist, p[17]), distance(p[5], p[17]));
    // A finger is open if its tip is clearly farther from the wrist than its middle joint
    const fingers = TIP.map((u, k) => distance(p[u], wrist) > distance(p[PIP[k]], wrist) * 1.1);   // index, middle, ring, little
    const open = fingers.filter(Boolean).length;
    // Direction comes from the fingers; if the wrist is bent, half of the bend is added in that direction.
    // So a hand bent sideways counts as left/right, while a diagonal hand with a straight wrist stays "stop".
    const tip = mean(TIP.map(i => p[i]));
    const angleOf = (a, b) => Math.atan2(a.y - b.y, b.x - a.x) * 180 / Math.PI;   // 0 right, 90 up, ±180 left, -90 down
    const wrap = d => ((d + 540) % 360) - 180;
    const finger = angleOf(palm, tip), bend = wrap(finger - angleOf(wrist, palm));
    const angle = wrap(finger + bend / 2);
    const index = fingers[0], indexAngle = angleOf(p[5], p[8]);
    return { openFingers: open, one: open === 1 && index, two: open === 2 && index && fingers[1],
             fist: open === 0 || (open === 1 && !index), openHand: open >= 3, angle, indexAngle, scale, center: palm };
  };

  // Finger direction of an open hand -> 'up' | 'down' | 'left' | 'right' | null (diagonal = stop)
  E.dir = function (angle) {
    const y = E.VERTICAL_ANGLE, x = E.HORIZONTAL_ANGLE;
    if (Math.abs(angle - 90) <= y) return 'up';
    if (Math.abs(angle + 90) <= y) return 'down';
    if (Math.abs(angle) <= x) return 'right';
    if (180 - Math.abs(angle) <= x) return 'left';
    return null;
  };

  // State machine: stability across frames, gripper, and moving with a fist
  E.create = function () {
    const d = {
      candidate: null, candidateCount: 0, gesture: 'none', lost: 0,
      fistAnchor: null, holding: false, commands: new Set(), gripper: null,
    };

    function classify(o) {
      if (o.fist) return 'fist';
      if (o.two || o.one) {
        // On a hand hanging down some fingers look short to the camera; that is down, not forward/back
        if (o.indexAngle < -45 && o.indexAngle > -135) return 'down';
        if (Math.abs(o.indexAngle - 90) > E.FINGER_ANGLE) return 'stop';
        return o.two ? 'forward' : 'back';
      }
      // The arm must not drift sideways if a third finger looks half open during forward/back; a direction needs a fully open hand
      if (!o.openHand || (o.openFingers === 3 && (d.gesture === 'forward' || d.gesture === 'back'))) return 'unclear';
      return E.dir(o.angle) || 'stop';
    }

    // lm: the 21 points of one hand (or null). Returns: { gesture, commands: Set, gripper: 'open'|'close'|null }
    d.frame = function (lm, width, height) {
      d.gripper = null;
      if (!lm) {
        if (++d.lost >= E.LOST_FRAMES) { d.gesture = 'none'; d.candidate = null; d.commands = new Set(); d.fistAnchor = null; }
        return d.result();
      }
      d.lost = 0;
      const o = E.measure(lm, width, height);

      const j = classify(o);
      if (j === d.candidate) d.candidateCount++; else { d.candidate = j; d.candidateCount = 1; }
      if (d.candidateCount >= E.STABLE_FRAMES && j !== d.gesture && j !== 'unclear') {
        d.gesture = j;
        if (j === 'fist') { d.gripper = 'close'; d.holding = true; d.fistAnchor = { center: o.center, scale: o.scale }; }
        // holding: the gripper opens when the hand opens, even if the fist was lost for a moment; 1-2 fingers (forward/back) do not release
        else if (d.holding && o.openHand) { d.gripper = 'open'; d.holding = false; d.fistAnchor = null; }
      }

      const k = new Set();
      if (d.gesture === 'fist' && d.fistAnchor) {
        // Moving with a fist: shift relative to where the fist was made
        const c = d.fistAnchor, size = c.scale;
        const dx = (o.center.x - c.center.x) / size, dy = (o.center.y - c.center.y) / size;
        if (dx > E.FIST_SHIFT) k.add('right'); else if (dx < -E.FIST_SHIFT) k.add('left');
        if (dy < -E.FIST_SHIFT) k.add('up'); else if (dy > E.FIST_SHIFT) k.add('down');
      } else if (['up', 'down', 'left', 'right', 'forward', 'back'].includes(d.gesture)) {
        k.add(d.gesture);
      }
      d.commands = k;
      return d.result();
    };

    d.result = () => ({ gesture: d.gesture, commands: d.commands, gripper: d.gripper });
    return d;
  };

  root.HandControl = E;
  if (typeof module !== 'undefined') module.exports = E;
})(typeof window !== 'undefined' ? window : globalThis);
