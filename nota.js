// Membaca foto nota: menyiapkan gambar, membaca teks (OCR) langsung di perangkat
// memakai Tesseract.js, lalu mengurai teks menjadi daftar barang.
window.Nota = (() => {
  'use strict';
  const TESSERACT = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';

  // ---------- Gambar ----------
  function muatGambar(file) {
    return new Promise((res, rej) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => { res(img); setTimeout(() => URL.revokeObjectURL(url), 0); };
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('Gambar tidak bisa dibuka')); };
      img.src = url;
    });
  }

  function kanvas(img, sisiMaks, bolehBesar) {
    const w = img.naturalWidth, h = img.naturalHeight;
    let s = sisiMaks / Math.max(w, h);
    s = bolehBesar ? Math.min(2, s) : Math.min(1, s);
    const c = document.createElement('canvas');
    c.width = Math.round(w * s);
    c.height = Math.round(h * s);
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return c;
  }

  // Abu-abu + perjelas kontras, supaya tulisan nota thermal yang pudar lebih terbaca.
  function perjelas(c) {
    const ctx = c.getContext('2d', { willReadFrequently: true });
    const im = ctx.getImageData(0, 0, c.width, c.height), d = im.data, hist = new Uint32Array(256);
    for (let i = 0; i < d.length; i += 4) {
      const y = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000 | 0;
      d[i] = y; hist[y]++;
    }
    const n = d.length / 4;
    let lo = 0, hi = 255, acc = 0;
    for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc > n * 0.01) { lo = i; break; } }
    acc = 0;
    for (let i = 255; i >= 0; i--) { acc += hist[i]; if (acc > n * 0.05) { hi = i; break; } }
    const k = 255 / Math.max(1, hi - lo);
    for (let i = 0; i < d.length; i += 4) {
      const v = Math.max(0, Math.min(255, (d[i] - lo) * k));
      d[i] = d[i + 1] = d[i + 2] = v;
    }
    ctx.putImageData(im, 0, 0);
  }

  // Menghasilkan foto kecil untuk disimpan + gambar besar yang diperjelas untuk dibaca.
  async function siapkan(file) {
    const img = await muatGambar(file);
    const kecil = kanvas(img, 1400, false);
    const blob = await new Promise((res, rej) =>
      kecil.toBlob(b => b ? res(b) : rej(new Error('Foto gagal diproses')), 'image/jpeg', 0.72));
    const ocr = kanvas(img, 2000, true);
    perjelas(ocr);
    return { blob, ocr };
  }

  // ---------- OCR ----------
  let workerP = null, lapor = null;
  const PESAN = {
    'loading tesseract core': 'Mengunduh mesin pembaca (hanya pertama kali)',
    'loading language traineddata': 'Mengunduh data bahasa (hanya pertama kali)',
    'loading language traineddata (from cache)': 'Memuat data bahasa',
    'initializing tesseract': 'Menyiapkan pembaca',
    'initializing api': 'Menyiapkan pembaca',
    'recognizing text': 'Membaca nota'
  };
  function logger(m) {
    if (lapor) lapor(PESAN[m.status] || 'Memproses', typeof m.progress === 'number' ? m.progress : null);
  }
  function muatScript(src) {
    return new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = res;
      s.onerror = () => { s.remove(); rej(new Error('mesin pembaca tidak bisa diunduh')); };
      document.head.appendChild(s);
    });
  }
  function worker() {
    if (!workerP) {
      workerP = (async () => {
        if (!window.Tesseract) await muatScript(TESSERACT);
        let w;
        try { w = await Tesseract.createWorker(['ind', 'eng'], 1, { logger }); }
        catch (e) { w = await Tesseract.createWorker('eng', 1, { logger }); }
        await w.setParameters({ tessedit_pageseg_mode: '6', preserve_interword_spaces: '1' });
        return w;
      })();
      workerP.catch(() => { workerP = null; });
    }
    return workerP;
  }
  async function baca(gambar, onProgress) {
    lapor = onProgress;
    try {
      const w = await worker();
      const { data } = await w.recognize(gambar);
      return data.text || '';
    } finally {
      lapor = null;
    }
  }

  // ---------- Mengurai teks nota ----------
  const ABAIKAN_DULU = /sub\s*-?\s*total|total\s*(item|qty|barang)|jumlah\s*(item|barang)/i;
  const TOTAL = /\b(grand\s*total|total|jumlah)\b/i;
  const LEWATI = /(tunai|cash|kembali|change|bayar|payment|ppn|pajak|tax|service|servis|diskon|discount|\bdisc|hemat|potongan|voucher|npwp|telp|tlp|phone|kasir|cashier|terima\s*kasih|thank|member|poin|point|debit|kredit|credit|card|qris|ovo|gopay|shopeepay|\bdana\b|no\.?\s*(trans|struk|nota)|\bjl\.?\s|jalan|www\.|\.com|\.id\b)/i;

  const uang = s => parseInt(String(s).replace(/[.,]00$/, '').replace(/[.,]/g, ''), 10) || 0;
  const qtyAngka = s => parseFloat(/^\d+[.,]\d{1,2}$/.test(s) ? s.replace(',', '.') : s.replace(/[.,]/g, '')) || 0;
  const dekat = (a, b) => Math.abs(a - b) <= Math.max(2, b * 0.01);
  const jumlahHuruf = s => (s.match(/[a-z]/gi) || []).length;

  function cariTanggal(l) {
    let m = l.match(/\b(20\d{2})[\/\-.](\d{1,2})[\/\-.](\d{1,2})\b/);
    let y, mo, d;
    if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; }
    else if ((m = l.match(/\b(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4}|\d{2})\b/))) {
      d = +m[1]; mo = +m[2]; y = +m[3]; if (y < 100) y += 2000;
    } else return null;
    if (y < 2000 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }

  function angkaTerakhir(l) {
    const m = l.match(/\d+(?:[.,]\d+)*/g);
    return m ? uang(m[m.length - 1]) : 0;
  }

  function rapikan(s) {
    return s.replace(/^[^a-z0-9]+/i, '').replace(/\s+/g, ' ').trim().slice(0, 60);
  }

  function urai(teks) {
    const baris = [];
    let total = null, tanggal = null, tunda = '';
    for (const mentah of String(teks).split(/\r?\n/)) {
      const l = mentah.replace(/[|_~`"“”'*]/g, ' ').replace(/\s+/g, ' ').trim();
      if (l.length < 2) continue;
      if (!tanggal) tanggal = cariTanggal(l);
      if (ABAIKAN_DULU.test(l)) { tunda = ''; continue; }
      if (TOTAL.test(l)) {
        const n = angkaTerakhir(l);
        if (n >= 100 && (total === null || /grand/i.test(l))) total = n;
        tunda = '';
        continue;
      }
      if (LEWATI.test(l)) { tunda = ''; continue; }

      // Ambil angka-angka di ujung kanan baris (jumlah, harga satuan, subtotal).
      const tok = l.split(' ');
      const angka = [];
      let tandaQty = false;
      while (tok.length) {
        const t = tok[tok.length - 1];
        let m;
        if (/^(rp\.?|x|@|=|:|-)$/i.test(t)) { if (/^[x@]$/i.test(t)) tandaQty = true; tok.pop(); continue; }
        if ((m = t.match(/^(?:rp\.?)?(\d+(?:[.,]\d+)*)(?:,-|-)?$/i))) { angka.unshift({ s: m[1], qty: tandaQty }); tandaQty = false; tok.pop(); continue; }
        if ((m = t.match(/^(\d+(?:[.,]\d+)?)[x@]$/i))) { angka.unshift({ s: m[1], qty: true }); tok.pop(); continue; }
        if ((m = t.match(/^([x@])(\d+(?:[.,]\d+)*)$/i))) { angka.unshift({ s: m[2], qty: m[1].toLowerCase() === 'x' }); tok.pop(); continue; }
        break;
      }
      let nama = tok.join(' ');

      if (!angka.length) {
        if (jumlahHuruf(l) >= 3) tunda = l;
        continue;
      }

      const v = angka.map(a => ({ ...a, n: uang(a.s) }));
      const sub = v[v.length - 1].n;
      let qty = 1, pakai = 1;
      const iQty = v.findIndex((a, i) => a.qty && i < v.length - 1);
      if (iQty >= 0) {
        qty = qtyAngka(v[iQty].s);
        pakai = v.length - iQty;
      } else {
        if (v.length >= 3) {
          const x = v[v.length - 3].n, y = v[v.length - 2].n;
          if (x > 0 && y > 0 && dekat(x * y, sub)) { qty = Math.min(x, y); pakai = 3; }
        }
        if (pakai === 1 && v.length >= 2) {
          const a = v[v.length - 2];
          if (a.n > 0 && a.n <= 50 && !/[.,]/.test(a.s)) { qty = a.n; pakai = 2; }
          else if (a.n >= 100 && sub % a.n === 0 && sub / a.n <= 100) { qty = sub / a.n; pakai = 2; }
        }
      }
      // Angka yang bukan jumlah/harga dikembalikan ke nama (mis. "AQUA 600").
      const sisa = v.slice(0, v.length - pakai).map(a => a.s).join(' ');
      if (sisa) nama = (nama + ' ' + sisa).trim();

      if (pakai === 1 && iQty < 0) {
        const m = nama.match(/^(\d{1,2})\s+(?=[a-z])/i);
        if (m) { qty = +m[1]; nama = nama.slice(m[0].length); }
      }

      if (jumlahHuruf(nama) < 2) {
        if (!tunda) continue;
        nama = tunda;
      }
      if (sub < 100) {
        if (jumlahHuruf(l) >= 3) tunda = l;
        continue;
      }
      baris.push({ nama: rapikan(nama), qty: qty > 0 ? qty : 1, total: sub });
      tunda = '';
    }
    return { baris, total, tanggal };
  }

  return { siapkan, baca, urai };
})();
