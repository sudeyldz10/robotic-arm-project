// English voice commands: turns a transcribed phrase into a robot command.
// Not tied to a microphone; used by both the simulation and the tests.
(function (root) {
  // Same order as the COLORS array in simulation.html
  const COLORS = ['red', 'blue', 'green', 'yellow', 'purple', 'turquoise', 'pink'];
  const DIR = { up: 'up', upward: 'up', upwards: 'up', down: 'down', downward: 'down', downwards: 'down', left: 'left', right: 'right',
                forward: 'forward', forwards: 'forward', ahead: 'forward', back: 'back', backward: 'back', backwards: 'back' };
  const NUMBER = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
  const plain = s => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
    .replace(/(\d)(?=\p{L})/gu, '$1 ').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();

  // names: names of taught motions. Returns null if the phrase is not understood.
  function parse(phrase, names = []) {
    const full = plain(phrase);
    const zone = /\bgreen (zone|area|region)\b/.test(full);
    const words = full.replace(/\bgreen (zone|area|region)\b/g, '').split(' ').filter(Boolean);
    const has = (...s) => words.some(w => s.includes(w));
    const starts = (...s) => words.some(w => s.some(b => w.startsWith(b)));

    if (has('stop', 'halt', 'freeze')) return { type: 'stop' };
    // If the name of a taught motion is mentioned, that motion runs (longer names first)
    const name = names.map((a, i) => [plain(a), i]).filter(([a]) => a && ` ${full} `.includes(` ${a} `)).sort((a, b) => b[0].length - a[0].length)[0];
    if (name) return { type: 'play', i: name[1] };

    const color = COLORS.findIndex(r => has(r));
    const shape = starts('cube', 'box', 'block') ? 'cube' : starts('cylinder') ? 'cylinder' : has('ball', 'balls') || starts('sphere') ? 'ball' : null;
    const place = zone || has('put', 'place', 'move', 'carry');
    const all = has('all', 'every', 'everything', 'objects', 'things', 'items', 'cubes', 'boxes', 'blocks', 'balls', 'spheres', 'cylinders');
    // "all the cubes": only that kind; if color/shape is null, every object
    if (all && (place || has('collect', 'gather'))) return { type: 'all', color: color < 0 ? null : color, shape };
    if (color >= 0 || shape) {
      const object = { color: color < 0 ? null : color, shape };
      if (place) return { type: 'move', ...object };
      return has('pick', 'take', 'grab', 'get', 'lift', 'hold', 'catch', 'bring') ? { type: 'pick', ...object } : null;
    }
    if (zone) return { type: 'move', color: null, shape: null };   // put the held object in the green zone
    if (has('reset', 'home')) return { type: 'reset' };
    if (has('pick')) return null;   // "pick it up" names no object; the "up" in it is not a direction
    const d = words.find(w => Object.hasOwn(DIR, w));
    if (d) {
      const n = words.map(w => NUMBER[w] ?? (/^\d+$/.test(w) ? +w : null)).find(w => w !== null);
      const mm = n === undefined ? 40 : starts('mm', 'millimet') ? n : n * 10;   // centimeters unless a unit is said
      return { type: 'dir', dir: DIR[d], mm };
    }
    if (has('open', 'release', 'drop') || /\blet go\b/.test(full)) return { type: 'open' };
    if (has('close', 'grab', 'hold', 'catch')) return { type: 'close' };
    return null;
  }

  // The first of the recognizer's guesses that is understood, otherwise undefined
  const pick = (guesses, names = []) => guesses.find(s => parse(s, names));

  root.VoiceCommand = { parse, pick, COLORS };
  if (typeof module !== 'undefined') module.exports = root.VoiceCommand;
})(typeof window !== 'undefined' ? window : globalThis);
