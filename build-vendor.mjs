// Membangun ulang folder vendor/ agar onnxruntime ikut terbundel (memperbaiki "Unduhan gagal").
// Jalankan SEKALI di komputer yang punya Node.js 18+ dan internet:   node build-vendor.mjs
// Lalu unggah ulang seluruh folder, naikkan VERSION di sw.js, dan tekan "Segarkan" di Pengaturan aplikasi.
import { execSync } from 'node:child_process';
import { mkdirSync, copyFileSync, existsSync, writeFileSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const work = join(root, '.build-tmp');
const run = (c, cwd) => execSync(c, { cwd, stdio: 'inherit' });
mkdirSync(work, { recursive: true });
writeFileSync(join(work, 'package.json'), '{"private":true,"type":"module"}');
run('npm install --no-audit --no-fund @huggingface/transformers@4.3.2 esbuild', work);

const pkg = join(work, 'node_modules', '@huggingface', 'transformers', 'dist');
const entry = ['transformers.web.js', 'transformers.js'].map(f => join(pkg, f)).find(existsSync);
if (!entry) throw new Error('Berkas dist transformers tidak ditemukan di ' + pkg);

const ext = ['module', 'fs', 'path', 'url', 'os', 'worker_threads', 'node:*', 'sharp', 'onnxruntime-node'].map(e => `--external:${e}`).join(' ');
run(`npx esbuild "${entry}" --bundle --format=esm --platform=browser --minify --legal-comments=none ${ext} --outfile="${join(root, 'vendor', 'transformers.web.min.js')}"`, work);

const dist = join(work, 'node_modules', 'onnxruntime-web', 'dist');
for (const f of ['ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm']) copyFileSync(join(dist, f), join(root, 'vendor', f));

const out = readFileSync(join(root, 'vendor', 'transformers.web.min.js'), 'utf8');
if (/from\s*"onnxruntime-(web|common)/.test(out)) throw new Error('Masih ada import onnxruntime yang belum terbundel');
console.log('\nSelesai. vendor/ sudah diperbarui. Hapus folder .build-tmp bila mau.');
