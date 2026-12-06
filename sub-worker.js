/* Bioskop — pekerja subtitle (Whisper di perangkat): unduh model & kenali suara */
/* Pustaka: coba berkas lokal vendor/ dulu (mandiri & offline penuh). Bila belum ada/rusak, otomatis pakai jsDelivr (+esm).
   Berkas lokal dibuat dengan "node build-vendor.mjs" (lihat bagian PUSTAKA SUBTITLE di BACA-SAYA.txt). */
const LOCAL = './vendor/transformers.web.min.js';
const CDN = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/+esm';
let pipeline, env, libSrc = '';
const libReady = (async () => {
  let m, why = '';
  try { m = await import(LOCAL); libSrc = 'lokal'; }
  catch (e) {
    why = (e && e.message) || String(e);
    try { m = await import(CDN); libSrc = 'cdn'; }
    catch (x) { throw new Error('lokal: ' + why + ' | jsDelivr: ' + ((x && x.message) || x)); }
  }
  pipeline = m.pipeline; env = m.env; env.allowLocalModels = false;
  if (libSrc === 'lokal') env.backends.onnx.wasm.wasmPaths = {
    mjs: new URL('./vendor/ort-wasm-simd-threaded.mjs', import.meta.url).href,
    wasm: new URL('./vendor/ort-wasm-simd-threaded.wasm', import.meta.url).href
  };
})();
libReady.catch(() => {});
let asr = null, cur = '', tr = null, trCur = '';
async function load(model) {
  if (asr && cur === model) return;
  asr = await pipeline('automatic-speech-recognition', model, {
    device: 'wasm',
    progress_callback: p => { if (p && p.status === 'progress_total') postMessage({ t: 'dl', p: Math.round(p.progress || 0), loaded: p.loaded, total: p.total }); }
  });
  cur = model;
}
async function loadTr(model) {
  if (tr && trCur === model) return;
  tr = await pipeline('translation', model, {
    device: 'wasm',
    progress_callback: p => { if (p && p.status === 'progress_total') postMessage({ t: 'dl', p: Math.round(p.progress || 0), loaded: p.loaded, total: p.total }); }
  });
  trCur = model;
}
const guess = tx => {   /* cadangan bila Whisper tidak menyebut bahasa: tebak dari huruf */
  const n = re => (tx.match(re) || []).length;
  const sc = { japanese: n(/[\u3040-\u30ff]/g), korean: n(/[\uAC00-\uD7AF]/g), chinese: n(/[\u4E00-\u9FFF]/g), russian: n(/[\u0400-\u04FF]/g), arabic: n(/[\u0600-\u06FF]/g), hindi: n(/[\u0900-\u097F]/g), thai: n(/[\u0E00-\u0E7F]/g), greek: n(/[\u0370-\u03FF]/g), hebrew: n(/[\u0590-\u05FF]/g) };
  if (sc.japanese) sc.chinese = 0;
  let best = 'english', bv = n(/[A-Za-z]/g); for (const k in sc) if (sc[k] > bv) { best = k; bv = sc[k]; } return best; };
onmessage = async e => {
  const d = e.data, SR = 16000, SEG = 30 * SR;
  try {
    try { await libReady; } catch (x) { throw new Error('Pustaka subtitle gagal dimuat (' + ((x && x.message) || x) + ')'); }
    if (d.cmd === 'download') { if (d.kind === 'tr') await loadTr(d.model); else await load(d.model); postMessage({ t: 'dldone' }); return; }
    if (d.cmd === 'translate') {
      await loadTr(d.model);
      const out = await tr(d.texts, { src_lang: d.src, tgt_lang: 'ind_Latn', max_new_tokens: 200 });
      postMessage({ t: 'tpart', id: d.id, out: (Array.isArray(out) ? out : [out]).map(o => o.translation_text) });
      return;
    }
    await load(d.model); postMessage({ t: 'ready', lib: libSrc });
    const audio = d.audio; let lang = d.lang;
    for (let i = 0; i < audio.length; i += SEG) {
      const seg = audio.subarray(i, Math.min(audio.length, i + SEG));
      let s = 0; for (let k = 0; k < seg.length; k += 8) s += seg[k] * seg[k];
      const rms = Math.sqrt(s / (seg.length / 8));
      let chunks = [];
      if (rms > 0.004 && seg.length > SR) {
        const o = await asr(seg, { return_timestamps: true, task: 'transcribe', ...(lang !== 'auto' ? { language: lang } : { return_language: true }) });
        chunks = o.chunks || [];
        if (lang === 'auto') {
          const tx = chunks.map(c => c.text).join(' ');
          if (tx.trim().length >= 8) { lang = (chunks.find(c => c.language) || {}).language || guess(tx); postMessage({ t: 'lang', lang }); }
        }
      }
      postMessage({ t: 'part', chunks, off: i / SR, len: seg.length / SR, prog: Math.min(1, (i + SEG) / audio.length) });
    }
    postMessage({ t: 'done' });
  } catch (err) { postMessage({ t: d && d.cmd === 'translate' ? 'terr' : 'err', m: String((err && err.message) || err) }); }
};
