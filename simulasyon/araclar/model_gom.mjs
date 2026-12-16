// robot_kol.glb dosyasını robot_model.js içine base64 olarak gömer.
// Böylece simulasyon.html çift tıklayıp açıldığında da (file://) model yüklenir.
// Kullanım: node araclar/model_gom.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const kok = join(dirname(fileURLToPath(import.meta.url)), '..');
const glb = readFileSync(join(kok, 'robot_kol.glb'));
writeFileSync(join(kok, 'robot_model.js'),
  '// Otomatik üretildi: node araclar/model_gom.mjs  (kaynak: blender/robot_tasarim.py)\n' +
  `window.ROBOT_GLB = "${glb.toString('base64')}";\n`);
console.log(`robot_model.js yazıldı (${(glb.length / 1024).toFixed(0)} KB model)`);
