// Membangun folder vendor/ agar pustaka subtitle (Transformers.js + onnxruntime) terbundel di dalam aplikasi.
// Jalankan SEKALI di komputer yang punya Node.js 18+ dan internet:   node build-vendor.mjs
// Hasil: vendor/transformers.web.min.js, vendor/ort-wasm-simd-threaded.mjs, vendor/ort-wasm-simd-threaded.wasm
import { execSync } from 'node:child_process';
import { mkdirSync, copyFileSync, existsSync, writeFileSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const VERSI = '4.3.2';
const root = dirname(fileURLToPath(import.meta.url));
const work = join(root, '.build-tmp');
const vendor = join(root, 'vendor');
const langkah = t => console.log('\n=== ' + t + ' ===');
const gagal = t => { console.error('\nGAGAL: ' + t + '\nSalin seluruh tulisan di jendela ini dan kirim ke Claude agar bisa diperbaiki.'); process.exit(1); };
const run = (c, cwd) => { try { execSync(c, { cwd, stdio: 'inherit' }); } catch { gagal('perintah gagal dijalankan:\n  ' + c); } };
const mb = f => (statSync(f).size / 1048576).toFixed(1) + ' MB';

const major = Number(process.versions.node.split('.')[0]);
if (major < 18) gagal('Node.js Anda versi ' + process.versions.node + '. Butuh versi 18 atau lebih baru (unduh versi LTS di nodejs.org).');
console.log('Node.js ' + process.versions.node + ' OK');

langkah('1/4 Mengunduh pustaka (butuh internet, 1-3 menit)');
mkdirSync(work, { recursive: true });
mkdirSync(vendor, { recursive: true });
writeFileSync(join(work, 'package.json'), '{"private":true,"type":"module"}');
run(`npm install --no-audit --no-fund @huggingface/transformers@${VERSI} esbuild`, work);

langkah('2/4 Menggabungkan pustaka menjadi satu berkas');
const pkg = join(work, 'node_modules', '@huggingface', 'transformers', 'dist');
if (!existsSync(pkg)) gagal('folder dist tidak ditemukan di ' + pkg);
const entry = ['transformers.web.js', 'transformers.js'].map(f => join(pkg, f)).find(existsSync);
if (!entry) gagal('berkas utama pustaka tidak ditemukan. Isi folder dist: ' + readdirSync(pkg).join(', '));
console.log('Berkas utama: ' + entry.split(/[\\/]/).pop());
const ext = ['module', 'fs', 'path', 'url', 'os', 'worker_threads', 'node:*', 'sharp', 'onnxruntime-node'].map(e => `--external:${e}`).join(' ');
const out = join(vendor, 'transformers.web.min.js');
run(`npx esbuild "${entry}" --bundle --format=esm --platform=browser --minify --legal-comments=none ${ext} --outfile="${out}"`, work);

langkah('3/4 Menyalin berkas WASM (harus satu versi dengan pustaka)');
const dist = join(work, 'node_modules', 'onnxruntime-web', 'dist');
if (!existsSync(dist)) gagal('folder onnxruntime-web/dist tidak ditemukan');
const ada = readdirSync(dist).filter(f => /^ort-wasm-simd-threaded.*\.(mjs|wasm)$/.test(f));
console.log('Tersedia: ' + ada.join(', '));
for (const e of ['mjs', 'wasm']) {
  const calon = ['', '.asyncify', '.jsep'].map(s => `ort-wasm-simd-threaded${s}.${e}`).find(f => ada.includes(f));
  if (!calon) gagal('berkas ort-wasm-simd-threaded*.' + e + ' tidak ditemukan di ' + dist);
  copyFileSync(join(dist, calon), join(vendor, `ort-wasm-simd-threaded.${e}`));
  console.log(calon + '  ->  vendor/ort-wasm-simd-threaded.' + e);
}

langkah('4/4 Memeriksa hasil');
const js = readFileSync(out, 'utf8');
if (/(from|import)\s*"onnxruntime-(web|common)/.test(js)) gagal('masih ada import onnxruntime yang belum terbundel di transformers.web.min.js');
const nodeImp = js.match(/(?:from|import)\s*"(?:node:[a-z_/]+|fs|path|url|os|module|worker_threads|sharp|onnxruntime-node)"/g);
if (nodeImp) console.log('PERINGATAN: ada import khusus Node di berkas hasil (' + [...new Set(nodeImp)].join(', ') + '). Bila subtitle gagal dimuat, kirim tulisan ini ke Claude.');
for (const f of ['transformers.web.min.js', 'ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm']) console.log('  vendor/' + f + '  (' + mb(join(vendor, f)) + ')');
console.log('\nSELESAI. Unggah folder "vendor" ke hosting Anda (lihat bagian PUSTAKA SUBTITLE di BACA-SAYA.txt). Folder ".build-tmp" boleh dihapus.');
