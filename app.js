(() => {
  'use strict';

  // ================= Konstanta & alat bantu =================
  const KEY = 'bukukas-v2', KEY_LAMA = 'bukukas-v1';
  // Akun tempat uang masuk / dibayar.
  const AKUN = ['Cash', 'BCA', 'Danamon'];
  // Kelompok biaya operasional (untuk laporan laba rugi).
  const KELOMPOK = { tetap: 'Biaya tetap', campuran: 'Biaya campuran', variabel: 'Biaya variabel' };
  // Kategori bawaan, per kelompok. Pemasukan "Modal" dan "Pinjaman" tidak dihitung sebagai pendapatan.
  const KATEGORI_AWAL = {
    masuk: [
      ['Pendapatan', ['Penjualan', 'Service', 'Tax', 'Tipping service EDC', 'Lain-lain']],
      ['Bukan pendapatan', ['Modal', 'Pinjaman']]
    ],
    keluar: [
      ['tetap', ['Sampah', 'Lingkungan', 'Wifi']],
      ['campuran', ['Listrik', 'Air', 'Gaji', 'Service', 'Pajak', 'BPJS Kesehatan', 'Lembur', 'THR', 'Bunga bank', 'Perbaikan mesin kopi']],
      ['variabel', ['Iklan & promosi', 'Tipping service EDC', 'Lain-lain']]
    ]
  };
  // Kategori dari versi lama, supaya transaksi lama tetap masuk kelompok yang benar.
  const KELOMPOK_LAMA = { Sewa: 'tetap', 'Listrik & air': 'campuran', 'Biaya listrik': 'campuran', 'Biaya air': 'campuran', Gas: 'variabel', Transportasi: 'variabel', Peralatan: 'variabel', Kemasan: 'variabel' };
  function kelompokKategori(kategori) {
    for (const [k, list] of KATEGORI_AWAL.keluar) if (list.includes(kategori)) return k;
    return KELOMPOK_LAMA[kategori] || null;
  }
  // Kelompok biaya sebuah transaksi pengeluaran: pilihan saat dicatat, lalu dari kategorinya, lalu "variabel".
  const kelompokTx = t => (KELOMPOK[t.kelompok] && t.kelompok) || kelompokKategori(t.kategori) || 'variabel';
  const TIPE = { umum: 'Kas lain', beli: 'Belanja', jual: 'Penjualan', hitung: 'Stok harian', produksi: 'Produksi', rusak: 'Rusak / basi', penyesuaian: 'Penyesuaian' };
  const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

  const $ = id => document.getElementById(id);
  const rupiah = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });
  const angka = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });
  const fmt = n => rupiah.format(Math.round(n || 0));
  const fmtQty = n => (+n || 0).toLocaleString('id-ID', { maximumFractionDigits: 3 });
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const today = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
  const labelBulan = ym => ym ? BULAN[+ym.slice(5, 7) - 1] + ' ' + ym.slice(0, 4) : 'Semua waktu';
  const fmtTgl = s => new Date(s + 'T00:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const parseUang = s => +String(s ?? '').replace(/\D/g, '') || 0;
  function parseQty(s) {
    let t = String(s ?? '').replace(/\s/g, '');
    if (!t) return 0;
    if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
    else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
    const v = parseFloat(t);
    return Number.isFinite(v) ? v : 0;
  }
  const r3 = n => Math.round(n * 1000) / 1000;
  const tambahHari = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const selisihHari = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5);
  const tglPendek = s => new Date(s + 'T00:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
  const tglAngka = s => `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;
  function b64enc(s) {
    let bin = '';
    new TextEncoder().encode(s).forEach(b => { bin += String.fromCharCode(b); });
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function b64dec(s) {
    s = s.replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    return new TextDecoder().decode(Uint8Array.from(atob(s), c => c.charCodeAt(0)));
  }
  const qtyInput = n => n ? String(+(+n).toFixed(3)).replace('.', ',') : '';
  const uangInput = n => n ? angka.format(n) : '';
  const norm = s => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const total = (list, j) => list.reduce((s, t) => s + (t.jenis === j ? t.jumlah : 0), 0);

  let toastT;
  function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(toastT);
    toastT = setTimeout(() => t.classList.remove('on'), 2200);
  }

  function unduh(nama, isi, tipe) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(isi instanceof Blob ? isi : new Blob([isi], { type: tipe }));
    a.download = nama;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // ================= Penyimpanan foto nota (IndexedDB) =================
  const Foto = (() => {
    let dbP;
    const db = () => dbP || (dbP = new Promise((res, rej) => {
      const r = indexedDB.open('bukukas-foto', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('foto');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    }));
    const jalankan = (mode, fn) => db().then(d => new Promise((res, rej) => {
      const tx = d.transaction('foto', mode);
      const req = fn(tx.objectStore('foto'));
      tx.oncomplete = () => res(req && req.result);
      tx.onerror = () => rej(tx.error);
      tx.onabort = () => rej(tx.error);
    }));
    return {
      simpan: (id, blob) => jalankan('readwrite', s => s.put(blob, id)),
      ambil: id => jalankan('readonly', s => s.get(id)),
      hapus: id => jalankan('readwrite', s => s.delete(id)),
      kosongkan: () => jalankan('readwrite', s => s.clear())
    };
  })();
  // Semua foto sebuah transaksi: foto nota (fotoId) + foto inventory (fotoLain).
  const fotoTx = t => [t.fotoId, ...(t.fotoLain || [])].filter(Boolean);

  // Perkecil foto kamera (bisa 5–10 MB) jadi JPEG ±200–400 KB supaya hemat memori dan cepat dikirim.
  async function kecilkanFoto(file, maks = 1600) {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
      const k = Math.min(1, maks / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * k);
      c.height = Math.round(img.naturalHeight * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      return await new Promise(res => c.toBlob(b => res(b || file), 'image/jpeg', 0.75));
    } catch (e) {
      return file;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  // Penampil foto: satu atau beberapa foto (Blob atau id di IndexedDB), bisa digeser.
  const lihat = { daftar: [], i: 0 };
  async function bukaGaleri(daftar, i = 0) {
    lihat.daftar = daftar;
    lihat.i = Math.max(0, Math.min(i, daftar.length - 1));
    const item = daftar[lihat.i];
    const blob = item instanceof Blob ? item : await Foto.ambil(item).catch(() => null);
    if (!blob) return alert('Foto tidak ditemukan di perangkat ini.');
    const img = $('f-img');
    if (img.src.startsWith('blob:')) URL.revokeObjectURL(img.src);
    img.src = URL.createObjectURL(blob);
    const banyak = daftar.length > 1;
    $('f-prev').hidden = $('f-next').hidden = !banyak;
    $('f-prev').disabled = lihat.i === 0;
    $('f-next').disabled = lihat.i === daftar.length - 1;
    $('f-info').textContent = banyak ? `${lihat.i + 1} / ${daftar.length}` : '';
    if (!$('dlg-foto').open) $('dlg-foto').showModal();
  }

  // ================= Data =================
  // Nama bagian lama "Dapur" sekarang "Kitchen" (data, cadangan, dan link lama ikut berganti).
  const namaBagian = g => { g = String(g || '').trim(); return !g || /^dapur$/i.test(g) ? 'Kitchen' : g; };
  function bersihBarang(b) {
    if (!b || !String(b.nama || '').trim()) return null;
    return {
      id: String(b.id || uid()),
      jenis: b.jenis === 'produk' ? 'produk' : 'bahan',
      nama: String(b.nama).trim(),
      satuan: String(b.satuan || 'pcs').trim(),
      bagian: namaBagian(b.bagian),
      stokMin: Math.max(0, +b.stokMin || 0),
      hargaJual: Math.max(0, Math.round(+b.hargaJual || 0)),
      buatSaatJual: !!b.buatSaatJual,
      resep: Array.isArray(b.resep) ? b.resep.filter(r => r && r.id && +r.qty > 0).map(r => ({ id: String(r.id), qty: +r.qty })) : [],
      alias: Array.isArray(b.alias) ? b.alias.map(String).slice(0, 20) : []
    };
  }
  function bersihTx(t) {
    if (!t || !/^\d{4}-\d{2}-\d{2}$/.test(t.tanggal)) return null;
    const tipe = TIPE[t.tipe] ? t.tipe : 'umum';
    const jenis = t.jenis === 'masuk' || t.jenis === 'keluar' ? t.jenis : null;
    if (tipe === 'umum' && !jenis) return null;
    return {
      id: String(t.id || uid()),
      dibuat: +t.dibuat || Date.now(),
      tanggal: t.tanggal,
      tipe, jenis,
      kategori: String(t.kategori || (tipe === 'umum' ? 'Lain-lain' : TIPE[tipe])),
      ket: String(t.ket || ''),
      jumlah: jenis ? Math.max(0, Math.round(+t.jumlah || 0)) : 0,
      // Transaksi uang dari versi lama belum punya akun: dianggap Cash.
      akun: jenis ? (String(t.akun || '').trim() || 'Cash') : null,
      kelompok: KELOMPOK[t.kelompok] ? t.kelompok : null,
      baris: Array.isArray(t.baris) ? t.baris.filter(Boolean).map(b => ({ barangId: b.barangId ? String(b.barangId) : null, nama: String(b.nama || ''), qty: +b.qty || 0, total: Math.round(+b.total || 0) })) : [],
      mutasi: Array.isArray(t.mutasi) ? t.mutasi.filter(m => m && m.id && Number.isFinite(+m.qty)).map(m => ({ id: String(m.id), qty: +m.qty })) : [],
      fotoId: t.fotoId ? String(t.fotoId) : null,
      fotoLain: Array.isArray(t.fotoLain) ? t.fotoLain.filter(Boolean).map(String) : []
    };
  }
  function dariMentah(d) {
    if (!d || !Array.isArray(d.tx)) return null;
    return {
      versi: 2,
      pengaturan: { metode: d.pengaturan && d.pengaturan.metode === 'resep' ? 'resep' : 'harian' },
      barang: (Array.isArray(d.barang) ? d.barang : []).map(bersihBarang).filter(Boolean),
      tx: d.tx.map(bersihTx).filter(Boolean)
    };
  }
  const dataKosong = () => ({ versi: 2, pengaturan: { metode: data ? data.pengaturan.metode : 'harian' }, barang: [], tx: [] });
  function load() {
    for (const k of [KEY, KEY_LAMA]) {
      try { const d = dariMentah(JSON.parse(localStorage.getItem(k))); if (d) return d; } catch (e) { /* abaikan */ }
    }
    return { versi: 2, pengaturan: { metode: 'harian' }, barang: [], tx: [] };
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(data)); }
    catch (e) { alert('Data gagal disimpan: memori browser penuh. Unduh cadangan sekarang.'); }
  }

  let data = null;
  data = load();
  const barang = id => data.barang.find(b => b.id === id);
  const daftar = jenis => data.barang.filter(b => b.jenis === jenis).sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
  const harian = () => data.pengaturan.metode === 'harian';
  // Bagian = siapa yang menghitung sisa bahan itu setiap malam (Kitchen, Bar, Service, ...).
  const bagianDari = b => (b && b.bagian) || 'Kitchen';
  const BAGIAN_AWAL = ['Kitchen', 'Bar', 'Service'];
  function daftarBagian() {
    const ada = [...new Set(daftar('bahan').map(bagianDari))];
    return ada.sort((a, b) => (BAGIAN_AWAL.indexOf(a) + 1 || 99) - (BAGIAN_AWAL.indexOf(b) + 1 || 99) || a.localeCompare(b, 'id'));
  }
  // "bar" dan "Bar " dianggap bagian yang sama dengan yang sudah ada.
  function rapiBagian(s) {
    s = namaBagian(String(s || '').replace(/\s+/g, ' '));
    const sama = [...BAGIAN_AWAL, ...daftarBagian()].find(g => g.toLowerCase() === s.toLowerCase());
    return sama || s.charAt(0).toUpperCase() + s.slice(1);
  }
  const bahanBagian = g => daftar('bahan').filter(b => !g || bagianDari(b) === g);

  // ----- Mesin stok -----
  // Transaksi diproses urut tanggal. Belanja/produksi/penjualan menambah atau mengurangi stok,
  // sedangkan hitungan stok harian menetapkan stok ke angka hasil hitung (di akhir hari itu).
  const urut = list => list.slice().sort((a, b) =>
    a.tanggal.localeCompare(b.tanggal) || ((a.tipe === 'hitung') - (b.tipe === 'hitung')) || a.dibuat - b.dibuat);
  function jalankan(list, cb) {
    const stok = new Map(), terakhir = new Map();
    for (const t of urut(list)) {
      if (t.tipe === 'hitung') {
        for (const b of t.baris) {
          if (!b.barangId) continue;
          const prev = stok.get(b.barangId) || 0;
          if (cb) cb(t, b, prev, terakhir.get(b.barangId) || null);
          stok.set(b.barangId, b.qty);
          terakhir.set(b.barangId, t.tanggal);
        }
      } else {
        for (const m of t.mutasi) stok.set(m.id, (stok.get(m.id) || 0) + m.qty);
      }
    }
    return { stok, terakhir };
  }
  const stokPada = (batas, kecuali) => jalankan(data.tx.filter(t => t.id !== kecuali && t.tanggal <= batas)).stok;

  let H;
  function hitung() {
    const q = new Map(), v = new Map(), pakai = new Map();
    for (const t of data.tx) {
      if (t.tipe === 'beli' || t.tipe === 'penyesuaian') {
        for (const b of t.baris) if (b.barangId && b.qty > 0 && b.total > 0) {
          q.set(b.barangId, (q.get(b.barangId) || 0) + b.qty);
          v.set(b.barangId, (v.get(b.barangId) || 0) + b.total);
        }
      }
    }
    // Pemakaian antar-hitungan. Hitungan pertama sebuah bahan dianggap stok awal.
    const { stok, terakhir } = jalankan(data.tx, (t, b, prev, lalu) => {
      if (!lalu) return;
      const hari = selisihHari(lalu, t.tanggal);
      if (hari <= 0) return;
      if (!pakai.has(b.barangId)) pakai.set(b.barangId, []);
      pakai.get(b.barangId).push({ tanggal: t.tanggal, qty: r3(prev - b.qty), hari });
    });
    const avg = id => q.get(id) ? v.get(id) / q.get(id) : 0;
    const hpp = p => p.resep.reduce((s, r) => s + r.qty * avg(r.id), 0);
    const modal = b => b.jenis === 'produk' && b.resep.length ? hpp(b) : avg(b.id);
    // Rata-rata pemakaian per hari dalam 14 hari terakhir (sebelum tanggal tertentu, bila diisi).
    function rata(id, sebelum, minData) {
      let r = pakai.get(id) || [];
      if (sebelum) r = r.filter(x => x.tanggal < sebelum);
      if (r.length < (minData || 1)) return 0;
      const batas = tambahHari(r[r.length - 1].tanggal, -14);
      const s = r.filter(x => x.tanggal > batas);
      const hari = s.reduce((a, x) => a + x.hari, 0);
      return hari ? s.reduce((a, x) => a + Math.max(0, x.qty), 0) / hari : 0;
    }
    return { stok: id => r3(stok.get(id) || 0), terakhir: id => terakhir.get(id) || null, avg, hpp, modal, rata };
  }
  const mutasiResep = (p, n) => p.resep.map(r => ({ id: r.id, qty: -r.qty * n }));

  // Daftar bahan/produk yang stoknya tidak cukup untuk mutasi ini.
  function cekKurang(mutasi, editId) {
    const lama = new Map();
    const t = editId && data.tx.find(x => x.id === editId);
    if (t) for (const m of t.mutasi) lama.set(m.id, (lama.get(m.id) || 0) + m.qty);
    const per = new Map();
    for (const m of mutasi) per.set(m.id, (per.get(m.id) || 0) + m.qty);
    const kurang = [];
    for (const [id, q] of per) {
      if (q >= 0) continue;
      const sisa = H.stok(id) - (lama.get(id) || 0) + q;
      if (sisa < -1e-9) { const b = barang(id); kurang.push(`${b ? b.nama : '?'}: kurang ${fmtQty(-sisa)} ${b ? b.satuan : ''}`); }
    }
    return kurang;
  }

  function simpanTx(editId, rec) {
    if (editId) Object.assign(data.tx.find(x => x.id === editId), rec);
    else data.tx.push({ id: uid(), dibuat: Date.now(), fotoId: null, fotoLain: [], ...rec });
    if (periode && !rec.tanggal.startsWith(periode)) periode = rec.tanggal.slice(0, 7);
    save();
  }

  // ================= Periode & tab =================
  let periode = today().slice(0, 7);
  const diPeriode = t => !periode || t.tanggal.startsWith(periode);
  function isiPeriode() {
    const bulan = new Set(data.tx.map(t => t.tanggal.slice(0, 7)));
    bulan.add(today().slice(0, 7));
    if (periode) bulan.add(periode);
    const html = '<option value="">Semua waktu</option>' + [...bulan].sort().reverse().map(m => `<option value="${m}">${labelBulan(m)}</option>`).join('');
    document.querySelectorAll('.pilih-periode').forEach(s => { s.innerHTML = html; s.value = periode; });
    document.querySelectorAll('.periode').forEach(e => { e.textContent = labelBulan(periode); });
  }
  document.addEventListener('change', e => {
    if (e.target.classList.contains('pilih-periode')) { periode = e.target.value; renderSemua(); }
  });

  function bukaTab(nama) {
    document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === nama));
    document.querySelectorAll('.view').forEach(v => { v.hidden = v.id !== 'v-' + nama; });
    window.scrollTo(0, 0);
  }
  $('tabs').addEventListener('click', e => {
    const b = e.target.closest('button[data-tab]');
    if (b) bukaTab(b.dataset.tab);
  });
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-buka]');
    if (b) bukaTab(b.dataset.buka);
  });

  // Format uang otomatis: 1500000 -> 1.500.000
  document.addEventListener('input', e => {
    const el = e.target;
    if (el.classList && el.classList.contains('uang')) {
      const d = el.value.replace(/\D/g, '').replace(/^0+/, '');
      el.value = d ? angka.format(+d) : '';
    }
  }, true);

  // ================= Render =================
  function renderSemua() {
    H = hitung();
    isiPilihanAkun();
    isiPeriode();
    renderRingkasan();
    renderKas();
    renderStok();
    renderBeliBaris();
    renderProduksi();
    renderRusak();
    renderJualBaris();
    renderHarian();
    renderLaporan();
  }

  function setNilai(id, n, cls) {
    $(id).textContent = fmt(n);
    $(id).className = 'value ' + (cls || '');
  }

  function renderRingkasan() {
    const saldo = total(data.tx, 'masuk') - total(data.tx, 'keluar');
    const list = data.tx.filter(diPeriode);
    const masuk = total(list, 'masuk'), keluar = total(list, 'keluar'), laba = masuk - keluar;
    setNilai('c-saldo', saldo, saldo < 0 ? 'neg' : '');
    $('c-akun').innerHTML = [...saldoAkun()].map(([a, n]) => `<div><span>${esc(a)}</span><span class="${n < 0 ? 'neg' : ''}">${fmt(n)}</span></div>`).join('');
    setNilai('c-masuk', masuk, 'pos');
    setNilai('c-keluar', keluar, 'neg');
    setNilai('c-laba', laba, laba < 0 ? 'neg' : 'pos');
    setNilai('c-stok', data.barang.reduce((s, b) => s + Math.max(0, H.stok(b.id)) * H.modal(b), 0), '');

    // Stok menipis: di bawah minimum, minus, atau (mode harian) diperkirakan habis dalam 2 hari.
    const tipis = data.barang.filter(b => {
      if (b.jenis === 'produk' && (b.buatSaatJual || harian())) return false;
      const s = H.stok(b.id), r = harian() ? H.rata(b.id) : 0;
      return s < 0 || (b.stokMin > 0 && s <= b.stokMin) || (r > 0 && s / r < 2);
    });
    $('r-menipis').innerHTML = tipis.length
      ? `<ul class="list">${tipis.map(b => {
          const s = H.stok(b.id), r = harian() ? H.rata(b.id) : 0;
          const ket = [b.stokMin ? `min. ${fmtQty(b.stokMin)}` : '', r > 0 ? `cukup ±${fmtQty(Math.max(0, Math.round(s / r * 10) / 10))} hari` : ''].filter(Boolean).join(' · ');
          return `<li><span>${esc(b.nama)}</span><span class="neg">${fmtQty(s)} ${esc(b.satuan)}${ket ? ` <small class="sub">(${ket})</small>` : ''}</span></li>`;
        }).join('')}</ul>`
      : `<p class="note">${data.barang.length ? 'Semua stok aman.' : 'Belum ada barang. Mulai dari tab <b>Belanja</b> atau <b>Bahan</b>.'}</p>`;

    // Rusak / basi per barang di periode ini
    const per = new Map();
    for (const t of list) {
      if (t.tipe !== 'rusak') continue;
      for (const b of t.baris) {
        const x = per.get(b.barangId) || { nama: b.nama, qty: 0, nilai: 0, kali: 0 };
        x.qty += b.qty; x.nilai += b.total; x.kali++;
        per.set(b.barangId, x);
      }
    }
    const rugi = [...per].sort((a, b) => b[1].nilai - a[1].nilai);
    const totalRugi = rugi.reduce((s, [, x]) => s + x.nilai, 0);
    setNilai('c-rusak', totalRugi, totalRugi ? 'neg' : '');
    $('r-rusak').innerHTML = rugi.length
      ? `<ul class="list">${rugi.map(([id, x]) => { const b = barang(id); return `<li><span>${esc(b ? b.nama : x.nama)} <small class="sub">${x.kali}× dicatat</small></span><span>${fmtQty(x.qty)} ${esc(b ? b.satuan : '')} · <b class="neg">${fmt(x.nilai)}</b></span></li>`; }).join('')}</ul>
         <p class="note" style="margin-top:8px">Nilai kerugian dihitung dari harga modal. Ini sekadar informasi; uangnya sudah tercatat keluar saat belanja bahan.</p>`
      : '<p class="note">Tidak ada barang rusak atau basi yang dicatat.</p>';

    renderKategori('masuk', list);
    renderKategori('keluar', list);
  }

  function renderKategori(j, list) {
    const m = new Map();
    list.filter(t => t.jenis === j).forEach(t => m.set(t.kategori, (m.get(t.kategori) || 0) + t.jumlah));
    const arr = [...m].sort((a, b) => b[1] - a[1]);
    const sum = arr.reduce((s, x) => s + x[1], 0);
    $('cat-' + j).innerHTML = arr.length ? arr.map(([k, v]) => `
      <div class="cat-row">
        <div class="top"><span>${esc(k)}</span><span>${fmt(v)} · ${Math.round(v / sum * 100)}%</span></div>
        <div class="bar"><span style="width:${(v / sum * 100).toFixed(1)}%;background:var(--${j === 'masuk' ? 'pos' : 'neg'})"></span></div>
      </div>`).join('') : '<p class="note">Belum ada data.</p>';
  }

  // ---------- Buku kas (semua transaksi) ----------
  function judulTx(t) {
    const b = t.baris[0], p = b && barang(b.barangId);
    if (t.tipe === 'hitung') return `Hitung stok · ${t.baris.length} bahan`;
    if (t.tipe === 'produksi') return `Produksi ${p ? p.nama : b ? b.nama : ''} · ${fmtQty(b ? b.qty : 0)} ${p ? p.satuan : ''}`;
    if (t.tipe === 'rusak') return `${t.kategori}: ${p ? p.nama : b ? b.nama : ''} ${fmtQty(b ? b.qty : 0)} ${p ? p.satuan : ''}` + (b && b.total ? ` (rugi ${fmt(b.total)})` : '');
    if (t.tipe === 'penyesuaian') return `${t.kategori}: ${p ? p.nama : b ? b.nama : ''} ${b && b.qty > 0 ? '+' : ''}${fmtQty(b ? b.qty : 0)} ${p ? p.satuan : ''}`;
    return t.kategori;
  }
  function ringkasBaris(t) {
    if (t.tipe !== 'beli' && t.tipe !== 'jual') return '';
    const isi = t.baris.map(b => {
      const p = barang(b.barangId);
      return p ? `${p.nama} ${fmtQty(b.qty)} ${p.satuan}` : b.nama;
    });
    return esc(isi.slice(0, 3).join(', ') + (isi.length > 3 ? ` +${isi.length - 3} lainnya` : ''));
  }
  function kasTersaring() {
    const tipe = $('k-tipe').value, akun = $('k-akun').value, q = norm($('k-cari').value);
    return data.tx
      .filter(t => diPeriode(t) && (!tipe || t.tipe === tipe) && (!akun || t.akun === akun) &&
        (!q || norm(judulTx(t) + ' ' + t.ket + ' ' + t.baris.map(b => b.nama + ' ' + ((barang(b.barangId) || {}).nama || '')).join(' ')).includes(q)))
      .sort((a, b) => b.tanggal.localeCompare(a.tanggal) || b.dibuat - a.dibuat);
  }
  function renderKas() {
    const rows = kasTersaring();
    $('k-tbody').innerHTML = rows.length ? rows.map(t => `
      <tr>
        <td>${fmtTgl(t.tanggal)}</td>
        <td><span class="badge b-${t.tipe}">${TIPE[t.tipe]}</span>${t.akun ? `<div class="sub">${esc(t.akun)}</div>` : ''}</td>
        <td class="ket"><strong>${esc(judulTx(t))}</strong>${t.ket ? `<div class="sub">${esc(t.ket)}</div>` : ''}${ringkasBaris(t) ? `<div class="sub">${ringkasBaris(t)}</div>` : ''}</td>
        <td class="num pos">${t.jenis === 'masuk' ? fmt(t.jumlah) : ''}</td>
        <td class="num neg">${t.jenis === 'keluar' ? fmt(t.jumlah) : ''}</td>
        <td class="row-actions">${fotoTx(t).length ? `<button type="button" data-foto="${t.id}">${t.tipe === 'beli' ? 'Nota' : `Foto (${fotoTx(t).length})`}</button>` : ''}${t.tipe !== 'penyesuaian' ? `<button type="button" data-edit="${t.id}">Ubah</button>` : ''}<button type="button" class="del" data-del="${t.id}">Hapus</button></td>
      </tr>`).join('')
      : `<tr><td colspan="6" class="empty">${data.tx.length ? 'Tidak ada transaksi yang cocok dengan filter.' : 'Belum ada transaksi.'}</td></tr>`;
    $('k-tfoot').innerHTML = rows.length ? `
      <tr><td colspan="3">Total (${rows.length} transaksi)</td>
      <td class="num pos">${fmt(total(rows, 'masuk'))}</td>
      <td class="num neg">${fmt(total(rows, 'keluar'))}</td><td></td></tr>` : '';
  }
  $('k-tipe').addEventListener('change', renderKas);
  $('k-akun').addEventListener('change', renderKas);
  $('k-cari').addEventListener('input', renderKas);

  $('k-tbody').addEventListener('click', async e => {
    const b = e.target.closest('button');
    if (!b) return;
    const id = b.dataset.foto || b.dataset.edit || b.dataset.del;
    const t = data.tx.find(x => x.id === id);
    if (!t) return;
    if (b.dataset.foto) return bukaGaleri(fotoTx(t));
    if (b.dataset.edit) {
      if (t.tipe === 'umum') { muatUmum(t); $('u-form').scrollIntoView({ behavior: 'smooth', block: 'center' }); }
      else if (t.tipe === 'beli') { await muatBeli(t); bukaTab('belanja'); }
      else if (t.tipe === 'jual') { muatJual(t); bukaTab('jual'); }
      else if (t.tipe === 'produksi') { muatProduksi(t); bukaTab('produksi'); }
      else if (t.tipe === 'rusak') { bukaTab('produksi'); muatRusak(t); $('x-panel').scrollIntoView({ behavior: 'smooth' }); }
      else if (t.tipe === 'hitung') { muatHitung(t); bukaTab('harian'); }
      return;
    }
    if (b.dataset.del && confirm(`Hapus transaksi "${judulTx(t)}"?${t.mutasi.length ? '\nStok yang terkait akan ikut dikembalikan.' : ''}`)) {
      data.tx = data.tx.filter(x => x.id !== id);
      fotoTx(t).forEach(f => Foto.hapus(f).catch(() => {}));
      if (umum.editId === id) resetUmum();
      if (beli.editId === id) resetBeli();
      if (jual.editId === id) resetJual();
      if (prod.editId === id) resetProduksi();
      if (rusak.editId === id) resetRusak();
      if (har.editId === id) resetHarian();
      save();
      renderSemua();
      toast('Transaksi dihapus');
    }
  });

  $('f-tutup').addEventListener('click', () => $('dlg-foto').close());
  $('f-prev').addEventListener('click', () => bukaGaleri(lihat.daftar, lihat.i - 1));
  $('f-next').addEventListener('click', () => bukaGaleri(lihat.daftar, lihat.i + 1));

  $('k-csv').addEventListener('click', () => {
    const rows = kasTersaring().filter(t => t.jenis).reverse();
    if (!rows.length) return alert('Tidak ada transaksi uang untuk diekspor.');
    const q = v => '"' + String(v).replace(/"/g, '""') + '"';
    const lines = [['Tanggal', 'Jenis', 'Akun', 'Kategori', 'Kelompok biaya', 'Keterangan', 'Rincian', 'Pemasukan', 'Pengeluaran'].join(';'),
      ...rows.map(t => [t.tanggal, TIPE[t.tipe], q(t.akun || ''), q(t.kategori), q(t.tipe === 'umum' && t.jenis === 'keluar' ? KELOMPOK[kelompokTx(t)] : ''), q(t.ket),
        q(t.baris.map(b => { const p = barang(b.barangId); return `${p ? p.nama : b.nama} ${fmtQty(b.qty)} ${p ? p.satuan : ''} = ${b.total}`; }).join(' | ')),
        t.jenis === 'masuk' ? t.jumlah : '', t.jenis === 'keluar' ? t.jumlah : ''].join(';'))];
    unduh(`bukukas-${periode || 'semua'}.csv`, '﻿' + lines.join('\r\n'), 'text/csv;charset=utf-8');
  });

  // ---------- Akun (Cash, BCA, Danamon) ----------
  function daftarAkun(tambahan) {
    const set = new Set(AKUN);
    data.tx.forEach(t => { if (t.akun) set.add(t.akun); });
    if (tambahan) set.add(tambahan);
    return [...set];
  }
  function isiPilihanAkun(tambahan) {
    const list = daftarAkun(tambahan);
    document.querySelectorAll('select.pilih-akun').forEach(sel => {
      const cur = sel.value || 'Cash';
      sel.innerHTML = list.map(a => `<option value="${esc(a)}">${esc(a)}</option>`).join('');
      sel.value = list.includes(cur) ? cur : 'Cash';
    });
    const f = $('k-akun'), fc = f.value;
    f.innerHTML = '<option value="">Semua</option>' + list.map(a => `<option value="${esc(a)}">${esc(a)}</option>`).join('');
    f.value = list.includes(fc) ? fc : '';
  }
  // Saldo per akun, semua waktu.
  function saldoAkun() {
    const s = new Map(daftarAkun().map(a => [a, 0]));
    data.tx.forEach(t => { if (t.jenis && t.akun) s.set(t.akun, (s.get(t.akun) || 0) + (t.jenis === 'masuk' ? t.jumlah : -t.jumlah)); });
    return s;
  }

  // ---------- Kas lain (pemasukan/pengeluaran umum) ----------
  const umum = { editId: null, kategoriBaru: null };
  const jenisUmum = () => document.querySelector('input[name=u-jenis]:checked').value;
  // Daftar kategori per kelompok, ditambah kategori buatan sendiri yang sudah pernah dipakai.
  function grupKategori(j) {
    const grup = KATEGORI_AWAL[j].map(([nama, list]) => [nama, [...list]]);
    const ada = new Set(grup.flatMap(g => g[1]));
    const tambah = (nama, k) => { if (ada.has(k)) return; ada.add(k); grup.find(g => g[0] === nama)[1].push(k); };
    data.tx.forEach(t => {
      if (t.tipe !== 'umum' || t.jenis !== j || !t.kategori) return;
      if (j === 'keluar') tambah(kelompokTx(t), t.kategori);
      else tambah(/^(modal|pinjaman)/i.test(t.kategori) ? 'Bukan pendapatan' : 'Pendapatan', t.kategori);
    });
    if (umum.kategoriBaru && umum.kategoriBaru.jenis === j) tambah(umum.kategoriBaru.grup, umum.kategoriBaru.nama);
    return grup;
  }
  function isiKategoriUmum(pilih) {
    const j = jenisUmum(), sel = $('u-kategori');
    const cur = pilih !== undefined ? pilih : sel.value;
    sel.innerHTML = '<option value="">Pilih kategori…</option>' +
      grupKategori(j).map(([nama, list]) => `<optgroup label="${esc(j === 'keluar' ? KELOMPOK[nama] : nama)}">${list.map(k => `<option value="${esc(k)}">${esc(k)}</option>`).join('')}</optgroup>`).join('') +
      '<option value="__lain">+ Kategori lain…</option>';
    sel.value = [...sel.options].some(o => o.value === cur) ? cur : '';
    $('u-akun-label').textContent = j === 'keluar' ? 'Dibayar dari' : 'Masuk ke';
    infoKelompok();
  }
  // Kelompok biaya dari kategori yang dipilih (dilihat dari optgroup-nya).
  function kelompokTerpilih() {
    const opt = $('u-kategori').selectedOptions[0];
    if (jenisUmum() !== 'keluar' || !opt || !opt.parentElement || opt.parentElement.tagName !== 'OPTGROUP') return null;
    return Object.keys(KELOMPOK).find(k => KELOMPOK[k] === opt.parentElement.label) || null;
  }
  function infoKelompok() {
    const k = kelompokTerpilih();
    $('u-kelompok').textContent = k ? `Masuk ke: ${KELOMPOK[k]}` : '';
  }
  $('u-kategori').addEventListener('change', () => {
    const sel = $('u-kategori');
    if (sel.value !== '__lain') return infoKelompok();
    const j = jenisUmum();
    const nama = (prompt('Nama kategori baru:') || '').trim();
    if (!nama) return isiKategoriUmum('');
    let grup;
    if (j === 'keluar') {
      const p = (prompt(`"${nama}" termasuk biaya apa?\n\n1 = Biaya tetap (jumlahnya sama tiap bulan)\n2 = Biaya campuran (sebagian tetap, sebagian berubah)\n3 = Biaya variabel (naik-turun ikut ramainya usaha)\n\nKetik 1, 2, atau 3:`, '3') || '').trim();
      grup = { 1: 'tetap', 2: 'campuran', 3: 'variabel' }[p];
      if (!grup) return isiKategoriUmum('');
    } else {
      grup = confirm(`Apakah "${nama}" termasuk pendapatan usaha?\n\nOK = ya (masuk laba rugi)\nBatal = bukan (mis. modal, pinjaman, setoran pemilik)`) ? 'Pendapatan' : 'Bukan pendapatan';
    }
    umum.kategoriBaru = { jenis: j, grup, nama };
    isiKategoriUmum(nama);
  });
  function resetUmum() {
    const tgl = $('u-tanggal').value, j = jenisUmum();
    $('u-form').reset();
    $('u-tanggal').value = tgl || today();
    $('uj-' + j).checked = true;
    umum.editId = null;
    umum.kategoriBaru = null;
    $('u-judul').textContent = 'Pemasukan / pengeluaran lain';
    $('u-batal').hidden = true;
    $('u-akun').value = 'Cash';
    isiKategoriUmum('');
  }
  function muatUmum(t) {
    umum.editId = t.id;
    umum.kategoriBaru = null;
    $('u-tanggal').value = t.tanggal;
    $('uj-' + t.jenis).checked = true;
    isiPilihanAkun(t.akun);
    $('u-akun').value = t.akun || 'Cash';
    $('u-jumlah').value = uangInput(t.jumlah);
    $('u-ket').value = t.ket;
    $('u-judul').textContent = 'Ubah transaksi kas';
    $('u-batal').hidden = false;
    isiKategoriUmum(t.kategori);
  }
  document.querySelectorAll('input[name=u-jenis]').forEach(r => r.addEventListener('change', () => isiKategoriUmum('')));
  $('u-batal').addEventListener('click', resetUmum);
  $('u-form').addEventListener('submit', e => {
    e.preventDefault();
    const kategori = $('u-kategori').value;
    if (!kategori || kategori === '__lain') { alert('Pilih kategori dulu.'); return $('u-kategori').focus(); }
    const jumlah = parseUang($('u-jumlah').value);
    if (!jumlah) { alert('Jumlah harus lebih dari 0.'); return $('u-jumlah').focus(); }
    const jenis = jenisUmum();
    simpanTx(umum.editId, {
      tanggal: $('u-tanggal').value, tipe: 'umum', jenis, akun: $('u-akun').value || 'Cash',
      kelompok: jenis === 'keluar' ? kelompokTerpilih() : null,
      kategori, ket: $('u-ket').value.trim(), jumlah, baris: [], mutasi: []
    });
    resetUmum();
    renderSemua();
    toast('Transaksi tersimpan');
  });

  // ================= Stok & resep =================
  function renderStok() {
    if (harian()) return renderStokHarian();
    $('s-bahan-head').innerHTML = '<tr><th>Nama</th><th class="num">Stok</th><th class="num">Min.</th><th class="num">Harga rata-rata</th><th class="num">Nilai stok</th><th></th></tr>';
    $('s-produk-head').innerHTML = '<tr><th>Nama</th><th class="num">Stok</th><th class="num">Modal / unit</th><th class="num">Harga jual</th><th class="num">Untung / unit</th><th></th></tr>';
    const bahan = daftar('bahan'), produk = daftar('produk');
    $('s-bahan').innerHTML = bahan.length ? bahan.map(b => {
      const s = H.stok(b.id), low = s < 0 || (b.stokMin > 0 && s <= b.stokMin), av = H.avg(b.id);
      return `<tr>
        <td>${esc(b.nama)}</td>
        <td class="num ${low ? 'neg' : ''}">${fmtQty(s)} ${esc(b.satuan)}</td>
        <td class="num">${b.stokMin ? fmtQty(b.stokMin) : '–'}</td>
        <td class="num">${av ? fmt(av) + ' / ' + esc(b.satuan) : '–'}</td>
        <td class="num">${av ? fmt(Math.max(0, s) * av) : '–'}</td>
        <td class="row-actions"><button type="button" class="del" data-rusak="${b.id}">Rusak</button><button type="button" data-sesuai="${b.id}">Sesuaikan</button><button type="button" data-ubah="${b.id}">Ubah</button></td>
      </tr>`;
    }).join('') : '<tr><td colspan="6" class="empty">Belum ada bahan. Tambahkan di sini, atau otomatis saat mencatat belanja dari nota.</td></tr>';

    $('s-produk').innerHTML = produk.length ? produk.map(p => {
      const s = H.stok(p.id), low = !p.buatSaatJual && (s < 0 || (p.stokMin > 0 && s <= p.stokMin));
      const modal = H.modal(p), untung = p.hargaJual - modal;
      const pct = p.hargaJual ? Math.round(untung / p.hargaJual * 100) : 0;
      return `<tr>
        <td>${esc(p.nama)}${p.resep.length ? `<div class="sub">${p.resep.length} bahan di resep</div>` : ''}</td>
        <td class="num ${low ? 'neg' : ''}">${p.buatSaatJual ? '<span class="sub">dibuat saat dijual</span>' : `${fmtQty(s)} ${esc(p.satuan)}`}</td>
        <td class="num">${modal ? fmt(modal) : '–'}</td>
        <td class="num">${p.hargaJual ? fmt(p.hargaJual) : '–'}</td>
        <td class="num ${untung < 0 ? 'neg' : 'pos'}">${p.hargaJual && modal ? `${fmt(untung)} <span class="sub">(${pct}%)</span>` : '–'}</td>
        <td class="row-actions"><button type="button" class="del" data-rusak="${p.id}">Rusak</button>${p.buatSaatJual ? '' : `<button type="button" data-sesuai="${p.id}">Sesuaikan</button>`}<button type="button" data-ubah="${p.id}">Ubah</button></td>
      </tr>`;
    }).join('') : '<tr><td colspan="6" class="empty">Belum ada produk. Tambahkan produk beserta resepnya supaya modal per porsi terhitung otomatis.</td></tr>';
  }

  // Tabel bahan untuk mode hitung harian: stok terakhir, pemakaian per hari, cukup untuk berapa hari.
  function renderStokHarian() {
    $('s-bahan-head').innerHTML = '<tr><th>Nama</th><th class="num">Stok</th><th class="num">Pakai / hari</th><th class="num">Cukup untuk</th><th class="num">Harga rata-rata</th><th></th></tr>';
    $('s-produk-head').innerHTML = '<tr><th>Nama menu</th><th class="num">Harga jual</th><th></th></tr>';
    const bahan = daftarBagian().flatMap(bahanBagian), produk = daftar('produk');
    const banyak = true; // selalu tampilkan bagian supaya terlihat bahan ini dihitung siapa
    $('s-bahan').innerHTML = bahan.length ? bahan.map(b => {
      const s = H.stok(b.id), r = H.rata(b.id), av = H.avg(b.id), lalu = H.terakhir(b.id);
      const hari = r > 0 ? s / r : null;
      return `<tr>
        <td>${esc(b.nama)}${banyak ? ` <span class="badge">${esc(bagianDari(b))}</span>` : ''}</td>
        <td class="num ${s < 0 ? 'neg' : ''}">${fmtQty(s)} ${esc(b.satuan)}<div class="sub">${lalu ? `dihitung ${tglPendek(lalu)}` : 'belum pernah dihitung'}</div></td>
        <td class="num">${r ? `${fmtQty(r3(r))} ${esc(b.satuan)}` : '–'}</td>
        <td class="num ${hari !== null && hari < 2 ? 'neg' : ''}">${hari !== null ? `±${fmtQty(Math.max(0, Math.round(hari * 10) / 10))} hari` : '–'}</td>
        <td class="num">${av ? fmt(av) + ' / ' + esc(b.satuan) : '–'}</td>
        <td class="row-actions"><button type="button" data-ubah="${b.id}">Ubah</button></td>
      </tr>`;
    }).join('') : '<tr><td colspan="6" class="empty">Belum ada bahan. Tambahkan di sini, atau otomatis saat mencatat belanja dari nota.</td></tr>';
    $('s-produk').innerHTML = produk.length ? produk.map(p => `<tr>
        <td>${esc(p.nama)}</td>
        <td class="num">${p.hargaJual ? fmt(p.hargaJual) + ' / ' + esc(p.satuan) : '–'}</td>
        <td class="row-actions"><button type="button" data-ubah="${p.id}">Ubah</button></td>
      </tr>`).join('') : '<tr><td colspan="3" class="empty">Belum ada menu. Opsional: tambahkan menu dan harganya kalau ingin mencatat penjualan per menu.</td></tr>';
  }
  $('v-stok').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.ubah) bukaBarang(barang(b.dataset.ubah).jenis, b.dataset.ubah);
    if (b.dataset.sesuai) bukaSesuai(b.dataset.sesuai);
    if (b.dataset.rusak) bukaRusak(b.dataset.rusak);
  });
  $('s-tambah-bahan').addEventListener('click', () => bukaBarang('bahan'));
  $('s-tambah-produk').addEventListener('click', () => bukaBarang('produk'));
  $('s-csv').addEventListener('click', () => {
    if (!data.barang.length) return alert('Belum ada barang.');
    const q = v => '"' + String(v).replace(/"/g, '""') + '"';
    const r = n => String(Math.round(n));
    const lines = [['Nama', 'Jenis', 'Stok', 'Satuan', 'Stok minimum', 'Modal per satuan', 'Nilai stok', 'Harga jual'].join(';'),
      ...[...daftar('bahan'), ...daftar('produk')].map(b => [q(b.nama), b.jenis === 'bahan' ? 'Bahan baku' : 'Produk',
        String(H.stok(b.id)).replace('.', ','), q(b.satuan), String(b.stokMin).replace('.', ','), r(H.modal(b)),
        r(Math.max(0, H.stok(b.id)) * H.modal(b)), b.jenis === 'produk' ? b.hargaJual : ''].join(';'))];
    unduh(`bukukas-stok-${today()}.csv`, '﻿' + lines.join('\r\n'), 'text/csv;charset=utf-8');
  });

  // ---------- Dialog tambah/ubah barang ----------
  const dlg = { id: null, jenis: 'bahan', resep: [] };
  function bukaBarang(jenis, id) {
    const b = id ? barang(id) : null;
    dlg.id = id || null;
    dlg.jenis = jenis;
    dlg.resep = b ? b.resep.map(r => ({ ...r })) : [];
    $('d-judul').textContent = (b ? 'Ubah ' : 'Tambah ') + (jenis === 'bahan' ? 'bahan baku' : harian() ? 'menu' : 'produk');
    $('d-min-wrap').hidden = harian() && jenis === 'produk';
    $('d-nama').value = b ? b.nama : '';
    $('d-satuan').value = b ? b.satuan : (jenis === 'bahan' ? '' : 'porsi');
    $('d-min').value = b && b.stokMin ? qtyInput(b.stokMin) : '';
    $('d-bagian-wrap').hidden = $('d-bagian-note').hidden = jenis !== 'bahan' || !harian();
    isiPilihanBagian(b ? bagianDari(b) : 'Kitchen');
    $('d-stok-awal').value = '';
    $('d-harga-awal').value = '';
    $('d-awal').hidden = !!b || harian();
    $('d-produk').hidden = jenis !== 'produk';
    $('d-harga').value = b ? uangInput(b.hargaJual) : '';
    $('d-buat').checked = b ? b.buatSaatJual : false;
    $('d-hapus').hidden = !b;
    renderResep();
    $('dlg-barang').showModal();
    if (!b) $('d-nama').focus();
  }
  // Pilihan bagian: Kitchen, Bar, Service, bagian lain yang sudah dipakai, lalu "+ Bagian lain…".
  function isiPilihanBagian(pilih, tambahan) {
    const gs = [...new Set([...BAGIAN_AWAL, ...daftarBagian(), ...(tambahan ? [tambahan] : [])])];
    $('d-bagian').innerHTML = gs.map(g => `<option value="${esc(g)}"${g === pilih ? ' selected' : ''}>${esc(g)}${g === 'Service' ? ' (waiter)' : ''}</option>`).join('')
      + '<option value="__lain">+ Bagian lain…</option>';
    $('d-bagian').dataset.lalu = pilih;
  }
  $('d-bagian').addEventListener('change', () => {
    const sel = $('d-bagian');
    if (sel.value !== '__lain') { sel.dataset.lalu = sel.value; return; }
    const nama = prompt('Nama bagian baru (mis. Pastry, Gudang):');
    if (nama && nama.trim()) { const g = rapiBagian(nama); isiPilihanBagian(g, g); }
    else sel.value = sel.dataset.lalu || 'Kitchen';
  });

  function renderResep() {
    const bahan = daftar('bahan');
    $('d-sat-label').textContent = $('d-satuan').value.trim() || 'satuan';
    if (!bahan.length) {
      $('d-resep').innerHTML = '<p class="note">Belum ada bahan baku. Tambahkan bahan dulu (atau catat belanja), lalu isi resepnya.</p>';
      $('d-resep-tambah').hidden = true;
      $('d-hpp').textContent = '';
      return;
    }
    $('d-resep-tambah').hidden = false;
    $('d-resep').innerHTML = dlg.resep.map((r, i) => {
      const b = barang(r.id);
      return `<div class="line resep" data-i="${i}">
        <label class="field">Bahan<select data-f="id"><option value="">— pilih bahan —</option>${bahan.map(x => `<option value="${x.id}"${x.id === r.id ? ' selected' : ''}>${esc(x.nama)}</option>`).join('')}</select></label>
        <label class="field">Takaran${b ? ` (${esc(b.satuan)})` : ''}<input data-f="qty" inputmode="decimal" value="${qtyInput(r.qty)}" placeholder="mis. 0,25"></label>
        <button type="button" class="hapus-baris" data-hapus="${i}" aria-label="Hapus bahan">×</button>
      </div>`;
    }).join('') || '<p class="note">Belum ada bahan di resep.</p>';
    hitungHppDialog();
  }
  function hitungHppDialog() {
    const hpp = dlg.resep.reduce((s, r) => s + (r.id ? r.qty * H.avg(r.id) : 0), 0);
    const harga = parseUang($('d-harga').value);
    const tanpaHarga = dlg.resep.filter(r => r.id && !H.avg(r.id)).map(r => barang(r.id).nama);
    $('d-hpp').innerHTML = dlg.resep.length
      ? `Modal bahan: <b>${fmt(hpp)}</b> per ${esc($('d-satuan').value.trim() || 'satuan')}` +
        (harga ? ` · Untung: <b class="${harga - hpp < 0 ? 'neg' : 'pos'}">${fmt(harga - hpp)}</b>` : '') +
        (tanpaHarga.length ? `<br>Belum ada harga beli untuk: ${esc(tanpaHarga.join(', '))}. Catat belanjanya supaya modal akurat.` : '')
      : '';
  }
  $('d-resep').addEventListener('input', e => {
    const line = e.target.closest('[data-i]');
    if (!line || e.target.dataset.f !== 'qty') return;
    dlg.resep[+line.dataset.i].qty = parseQty(e.target.value);
    hitungHppDialog();
  });
  $('d-resep').addEventListener('change', e => {
    const line = e.target.closest('[data-i]');
    if (!line || e.target.dataset.f !== 'id') return;
    dlg.resep[+line.dataset.i].id = e.target.value;
    renderResep();
  });
  $('d-resep').addEventListener('click', e => {
    const b = e.target.closest('[data-hapus]');
    if (!b) return;
    dlg.resep.splice(+b.dataset.hapus, 1);
    renderResep();
  });
  $('d-resep-tambah').addEventListener('click', () => { dlg.resep.push({ id: '', qty: 0 }); renderResep(); });
  $('d-satuan').addEventListener('input', () => { $('d-sat-label').textContent = $('d-satuan').value.trim() || 'satuan'; hitungHppDialog(); });
  $('d-harga').addEventListener('input', hitungHppDialog);
  $('d-tutup').addEventListener('click', () => $('dlg-barang').close());

  $('d-form').addEventListener('submit', e => {
    e.preventDefault();
    const nama = $('d-nama').value.trim(), satuan = $('d-satuan').value.trim();
    if (!nama || !satuan) return alert('Nama dan satuan wajib diisi.');
    if (data.barang.some(b => b.id !== dlg.id && b.jenis === dlg.jenis && norm(b.nama) === norm(nama))) return alert(`"${nama}" sudah ada.`);
    const resep = dlg.resep.filter(r => r.id && r.qty > 0);
    if (dlg.jenis === 'produk' && $('d-buat').checked && !resep.length) return alert('Produk yang dibuat saat dijual harus punya resep.');
    const isi = {
      nama, satuan, stokMin: parseQty($('d-min').value),
      bagian: dlg.jenis === 'bahan' ? rapiBagian($('d-bagian').value) : 'Kitchen',
      hargaJual: dlg.jenis === 'produk' ? parseUang($('d-harga').value) : 0,
      buatSaatJual: dlg.jenis === 'produk' && $('d-buat').checked,
      resep: dlg.jenis === 'produk' ? resep : []
    };
    if (dlg.id) {
      Object.assign(barang(dlg.id), isi);
    } else {
      const b = { id: uid(), jenis: dlg.jenis, alias: [], ...isi };
      data.barang.push(b);
      const awal = parseQty($('d-stok-awal').value);
      if (awal > 0) {
        data.tx.push({ id: uid(), dibuat: Date.now(), tanggal: today(), tipe: 'penyesuaian', jenis: null, kategori: 'Stok awal', ket: '', jumlah: 0,
          baris: [{ barangId: b.id, nama: b.nama, qty: awal, total: Math.round(awal * parseUang($('d-harga-awal').value)) }],
          mutasi: [{ id: b.id, qty: awal }], fotoId: null });
      }
    }
    save();
    $('dlg-barang').close();
    renderSemua();
    toast('Tersimpan');
  });

  $('d-hapus').addEventListener('click', () => {
    const b = barang(dlg.id);
    const dipakai = data.tx.some(t => t.mutasi.some(m => m.id === b.id) || t.baris.some(x => x.barangId === b.id));
    const diResep = data.barang.filter(p => p.resep.some(r => r.id === b.id)).map(p => p.nama);
    if (dipakai) return alert(`"${b.nama}" sudah dipakai di transaksi, jadi tidak bisa dihapus.`);
    if (diResep.length) return alert(`"${b.nama}" masih dipakai di resep: ${diResep.join(', ')}.`);
    if (!confirm(`Hapus "${b.nama}"?`)) return;
    data.barang = data.barang.filter(x => x.id !== b.id);
    save();
    $('dlg-barang').close();
    renderSemua();
  });

  // ---------- Dialog sesuaikan stok (stok opname) ----------
  let sesuaiId = null;
  function bukaSesuai(id) {
    const b = barang(id);
    sesuaiId = id;
    $('a-nama').textContent = b.nama;
    $('a-tercatat').textContent = `${fmtQty(H.stok(id))} ${b.satuan}`;
    $('a-sat').textContent = `(${b.satuan})`;
    $('a-tanggal').value = today();
    $('a-stok').value = qtyInput(H.stok(id)) || '0';
    $('a-selisih').textContent = '';
    $('dlg-sesuai').showModal();
    $('a-stok').select();
  }
  $('a-stok').addEventListener('input', () => {
    const b = barang(sesuaiId), d = parseQty($('a-stok').value) - H.stok(sesuaiId);
    $('a-selisih').textContent = Math.abs(d) < 1e-9 ? 'Tidak ada selisih.' : `Selisih: ${d > 0 ? '+' : ''}${fmtQty(d)} ${b.satuan}`;
  });
  $('a-tutup').addEventListener('click', () => $('dlg-sesuai').close());
  $('a-form').addEventListener('submit', e => {
    e.preventDefault();
    const b = barang(sesuaiId);
    const selisih = Math.round((parseQty($('a-stok').value) - H.stok(sesuaiId)) * 1000) / 1000;
    if (!selisih) { $('dlg-sesuai').close(); return; }
    data.tx.push({ id: uid(), dibuat: Date.now(), tanggal: $('a-tanggal').value || today(), tipe: 'penyesuaian', jenis: null,
      kategori: $('a-alasan').value, ket: '', jumlah: 0,
      baris: [{ barangId: b.id, nama: b.nama, qty: selisih, total: 0 }], mutasi: [{ id: b.id, qty: selisih }], fotoId: null });
    save();
    $('dlg-sesuai').close();
    renderSemua();
    toast('Stok disesuaikan');
  });

  // ================= Belanja (dari nota) =================
  const beli = { editId: null, fotoId: null, fotoBaru: null, fotoDihapus: false, fotoUrl: null, ocr: null, baris: [], totalNota: null };
  const barisBeliKosong = () => ({ nama: '', barangId: '', qty: 1, total: 0 });

  function cocokkan(nama) {
    const n = norm(nama);
    if (!n) return '';
    for (const b of data.barang) if (norm(b.nama) === n || b.alias.includes(n)) return b.id;
    const kata = n.split(' ').filter(w => w.length >= 3 && !/^\d/.test(w));
    let terbaik = '', skor = 0;
    for (const b of data.barang) {
      const kb = norm(b.nama).split(' ').filter(w => w.length >= 3);
      if (!kb.length || !kata.length) continue;
      const s = kb.filter(w => kata.some(x => x.startsWith(w) || w.startsWith(x))).length / kb.length;
      if (s > skor) { skor = s; terbaik = b.id; }
    }
    return skor >= 0.6 ? terbaik : '';
  }

  function opsiBeli(sel) {
    const o = b => `<option value="${b.id}"${b.id === sel ? ' selected' : ''}>${esc(b.nama)} (${esc(b.satuan)})</option>`;
    const bahan = daftar('bahan'), produk = harian() ? [] : daftar('produk').filter(p => !p.buatSaatJual);
    return `<option value="">— pilih —</option>
      ${bahan.length ? `<optgroup label="Bahan baku">${bahan.map(o).join('')}</optgroup>` : ''}
      ${produk.length ? `<optgroup label="Produk jadi (beli untuk dijual lagi)">${produk.map(o).join('')}</optgroup>` : ''}
      <option value="__baru">+ Bahan baru…</option>
      <option value="__biaya"${sel === '__biaya' ? ' selected' : ''}>Bukan stok (biaya lain)</option>`;
  }

  function renderBeliBaris() {
    $('b-baris').innerHTML = beli.baris.map((r, i) => {
      const b = barang(r.barangId);
      return `<div class="line" data-i="${i}">
        <label class="field lebar">Nama di nota<input data-f="nama" value="${esc(r.nama)}" placeholder="mis. Tepung terigu 1kg"></label>
        <label class="field lebar">Masuk ke stok<select data-f="barangId" class="${r.barangId ? '' : 'perlu'}">${opsiBeli(r.barangId)}</select></label>
        <label class="field">Jumlah${b ? ` (${esc(b.satuan)})` : ''}<input data-f="qty" inputmode="decimal" value="${qtyInput(r.qty)}"></label>
        <label class="field">Subtotal (Rp)<input data-f="total" class="uang" inputmode="numeric" value="${uangInput(r.total)}"></label>
        <button type="button" class="hapus-baris" data-hapus="${i}" aria-label="Hapus baris">×</button>
      </div>`;
    }).join('');
    hitungTotalBeli();
  }
  function hitungTotalBeli() {
    const sum = beli.baris.reduce((s, r) => s + r.total, 0);
    $('b-total').textContent = fmt(sum);
    const n = beli.totalNota;
    $('b-cek').innerHTML = n
      ? (Math.abs(n - sum) < 1 ? `<span class="pos">Cocok dengan total di nota (${fmt(n)}).</span>`
        : `Total di nota: <b>${fmt(n)}</b>, selisih <b class="neg">${fmt(Math.abs(n - sum))}</b>. Cek lagi barang atau harganya.`)
      : '';
  }

  $('b-baris').addEventListener('input', e => {
    const line = e.target.closest('[data-i]'), f = e.target.dataset.f;
    if (!line || !f || f === 'barangId') return;
    const r = beli.baris[+line.dataset.i];
    if (f === 'nama') r.nama = e.target.value;
    if (f === 'qty') r.qty = parseQty(e.target.value);
    if (f === 'total') { r.total = parseUang(e.target.value); hitungTotalBeli(); }
  });
  $('b-baris').addEventListener('change', e => {
    const line = e.target.closest('[data-i]');
    if (!line || e.target.dataset.f !== 'barangId') return;
    const r = beli.baris[+line.dataset.i];
    if (e.target.value === '__baru') buatBahanCepat(r);
    else r.barangId = e.target.value;
    renderBeliBaris();
  });
  $('b-baris').addEventListener('click', e => {
    const b = e.target.closest('[data-hapus]');
    if (!b) return;
    beli.baris.splice(+b.dataset.hapus, 1);
    if (!beli.baris.length) beli.baris.push(barisBeliKosong());
    renderBeliBaris();
  });
  $('b-tambah').addEventListener('click', () => {
    beli.baris.push(barisBeliKosong());
    renderBeliBaris();
    const inputs = $('b-baris').querySelectorAll('input[data-f=nama]');
    inputs[inputs.length - 1].focus();
  });

  function tebakSatuan(s) {
    const t = norm(s);
    if (/\d\s*kg\b|\bkg\b|kilo/.test(t)) return 'kg';
    if (/\d\s*(gr|g)\b|\bgram\b/.test(t)) return 'gram';
    if (/\d\s*ml\b/.test(t)) return 'ml';
    if (/\d\s*(l|lt|ltr)\b|liter/.test(t)) return 'liter';
    return 'pcs';
  }
  function buatBahanCepat(r) {
    const usul = r.nama.toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
    const nama = (prompt('Nama bahan baru (nama yang mudah kamu kenali):', usul) || '').trim();
    if (!nama) return;
    const ada = data.barang.find(b => b.jenis === 'bahan' && norm(b.nama) === norm(nama));
    if (ada) { r.barangId = ada.id; return; }
    const satuan = (prompt(`Satuan stok untuk "${nama}" (mis. kg, gram, liter, pcs, bungkus):`, tebakSatuan(r.nama)) || '').trim() || 'pcs';
    const b = { id: uid(), jenis: 'bahan', nama, satuan, stokMin: 0, hargaJual: 0, buatSaatJual: false, resep: [], alias: [] };
    data.barang.push(b);
    save();
    r.barangId = b.id;
    H = hitung();
    renderStok();
    toast(`Bahan "${nama}" ditambahkan`);
  }

  function status(pesan, galat) {
    $('b-status').textContent = pesan;
    $('b-status').classList.toggle('err', !!galat);
  }
  function tampilFoto(url) {
    if (beli.fotoUrl) URL.revokeObjectURL(beli.fotoUrl);
    beli.fotoUrl = url;
    $('b-foto-wrap').hidden = !url;
    $('b-foto').src = url || '';
  }

  async function prosesFile(file) {
    if (!file) return;
    status('Menyiapkan foto…');
    try {
      const { blob, ocr } = await Nota.siapkan(file);
      beli.fotoBaru = blob;
      beli.fotoDihapus = false;
      beli.ocr = ocr;
      tampilFoto(URL.createObjectURL(blob));
      await bacaNota();
    } catch (e) {
      status('Gagal memproses foto: ' + e.message, true);
    }
  }
  async function bacaNota() {
    if (!beli.ocr) {
      const blob = beli.fotoBaru || (beli.fotoId && await Foto.ambil(beli.fotoId).catch(() => null));
      if (!blob) return;
      beli.ocr = (await Nota.siapkan(blob)).ocr;
    }
    $('b-baca').disabled = true;
    try {
      const teks = await Nota.baca(beli.ocr, (pesan, p) => status(pesan + (p != null ? ` ${Math.round(p * 100)}%` : '') + '…'));
      $('b-teks').textContent = teks.trim() || '(tidak ada teks terbaca)';
      $('b-teks-wrap').hidden = false;
      const h = Nota.urai(teks);
      if (h.tanggal && !beli.editId) $('b-tanggal').value = h.tanggal;
      beli.totalNota = h.total;
      if (h.baris.length) {
        const baru = h.baris.map(x => ({ nama: x.nama, qty: x.qty, total: x.total, barangId: cocokkan(x.nama) }));
        const kosong = beli.baris.every(r => !r.nama.trim() && !r.total);
        beli.baris = kosong || confirm('Ganti daftar barang yang sudah ada dengan hasil baca nota?\n(Batal = tambahkan di bawahnya)')
          ? baru : beli.baris.concat(baru);
        status(`Terbaca ${h.baris.length} barang. Periksa lagi nama, jumlah, dan harganya, lalu pilih "Masuk ke stok" untuk tiap baris.`);
      } else {
        status('Tidak ada barang yang terbaca otomatis. Coba foto ulang lebih dekat, lurus, dan terang, atau isi manual. Teks hasil baca bisa dilihat di bawah.', true);
      }
      renderBeliBaris();
    } catch (e) {
      status(`Gagal membaca nota (${e.message || e}). Pemakaian pertama butuh internet untuk mengunduh mesin pembaca.`, true);
    } finally {
      $('b-baca').disabled = false;
    }
  }

  $('b-kamera').addEventListener('click', () => $('b-file-kamera').click());
  $('b-galeri').addEventListener('click', () => $('b-file-galeri').click());
  ['b-file-kamera', 'b-file-galeri'].forEach(id => $(id).addEventListener('change', e => {
    const f = e.target.files[0];
    e.target.value = '';
    prosesFile(f);
  }));
  $('b-baca').addEventListener('click', bacaNota);
  $('b-foto').addEventListener('click', async () => {
    const blob = beli.fotoBaru || (beli.fotoId && await Foto.ambil(beli.fotoId).catch(() => null));
    if (blob) bukaGaleri([blob]);
  });
  $('b-foto-hapus').addEventListener('click', () => {
    beli.fotoBaru = null;
    beli.ocr = null;
    if (beli.fotoId) beli.fotoDihapus = true;
    tampilFoto(null);
    status('');
  });

  function resetBeli() {
    Object.assign(beli, { editId: null, fotoId: null, fotoBaru: null, fotoDihapus: false, ocr: null, baris: [barisBeliKosong()], totalNota: null });
    tampilFoto(null);
    status('');
    $('b-tanggal').value = today();
    $('b-ket').value = '';
    $('b-akun').value = 'Cash';
    $('b-teks-wrap').hidden = true;
    $('b-teks').textContent = '';
    $('b-judul').textContent = 'Catat belanja';
    $('b-batal').hidden = true;
    renderBeliBaris();
  }
  async function muatBeli(t) {
    resetBeli();
    beli.editId = t.id;
    beli.fotoId = t.fotoId;
    beli.baris = t.baris.map(b => ({ nama: b.nama, barangId: b.barangId || '__biaya', qty: b.qty, total: b.total }));
    $('b-tanggal').value = t.tanggal;
    $('b-ket').value = t.ket;
    isiPilihanAkun(t.akun);
    $('b-akun').value = t.akun || 'Cash';
    $('b-judul').textContent = 'Ubah belanja';
    $('b-batal').hidden = false;
    if (t.fotoId) {
      const blob = await Foto.ambil(t.fotoId).catch(() => null);
      if (blob) tampilFoto(URL.createObjectURL(blob));
    }
    renderBeliBaris();
  }
  $('b-batal').addEventListener('click', resetBeli);

  $('b-simpan').addEventListener('click', async () => {
    const baris = beli.baris.filter(r => r.nama.trim() || r.total || r.barangId);
    if (!baris.length) return alert('Isi minimal satu barang.');
    for (const r of baris) {
      const label = r.nama.trim() || (barang(r.barangId) || {}).nama || 'tanpa nama';
      if (!r.barangId) return alert(`Pilih "Masuk ke stok" untuk "${label}".\nPilih "Bukan stok (biaya lain)" kalau barang itu tidak perlu dicatat stoknya.`);
      if (r.barangId !== '__biaya' && !(r.qty > 0)) return alert(`Isi jumlah untuk "${label}".`);
      if (!(r.total > 0)) return alert(`Isi subtotal untuk "${label}".`);
    }
    const rows = baris.map(r => {
      const b = barang(r.barangId);
      return { barangId: b ? b.id : null, nama: r.nama.trim() || (b ? b.nama : 'Biaya lain'), qty: r.qty || 1, total: r.total };
    });
    // Ingat nama di nota supaya lain kali otomatis cocok ke bahan yang sama.
    for (const r of rows) {
      const b = barang(r.barangId), n = norm(r.nama);
      if (b && n && n !== norm(b.nama) && !b.alias.includes(n)) b.alias = [n, ...b.alias].slice(0, 20);
    }
    let fotoId = beli.fotoId;
    if (beli.fotoBaru) {
      const idBaru = uid();
      try {
        await Foto.simpan(idBaru, beli.fotoBaru);
        if (fotoId) Foto.hapus(fotoId).catch(() => {});
        fotoId = idBaru;
      } catch (e) {
        alert('Foto nota gagal disimpan (memori penuh?). Belanja tetap disimpan tanpa foto baru.');
      }
    } else if (beli.fotoDihapus && fotoId) {
      Foto.hapus(fotoId).catch(() => {});
      fotoId = null;
    }
    simpanTx(beli.editId, {
      tanggal: $('b-tanggal').value || today(), tipe: 'beli', jenis: 'keluar', kategori: 'Belanja bahan', akun: $('b-akun').value || 'Cash',
      ket: $('b-ket').value.trim(), jumlah: rows.reduce((s, r) => s + r.total, 0),
      baris: rows, mutasi: rows.filter(r => r.barangId).map(r => ({ id: r.barangId, qty: r.qty })), fotoId
    });
    resetBeli();
    renderSemua();
    toast('Belanja tersimpan, stok bahan bertambah');
  });

  // ================= Produksi =================
  const prod = { editId: null };
  function renderProduksi() {
    const list = daftar('produk').filter(p => p.resep.length && !p.buatSaatJual);
    const sel = $('p-produk'), cur = sel.value;
    sel.innerHTML = list.length ? list.map(p => `<option value="${p.id}">${esc(p.nama)}</option>`).join('') : '<option value="">Belum ada produk dengan resep</option>';
    if (list.some(p => p.id === cur)) sel.value = cur;
    previewProduksi();
  }
  function mutasiProduksi(p, n) { return [...mutasiResep(p, n), { id: p.id, qty: n }]; }
  function previewProduksi() {
    const p = barang($('p-produk').value), n = parseQty($('p-jumlah').value);
    $('p-satuan').textContent = p ? `(${p.satuan})` : '';
    if (!p) {
      $('p-preview').innerHTML = '<p class="note">Buat produk beserta resepnya dulu di tab <button type="button" class="link" data-buka="stok">Stok &amp; Resep</button>.</p>';
      return;
    }
    const lama = new Map();
    const t = prod.editId && data.tx.find(x => x.id === prod.editId);
    if (t) for (const m of t.mutasi) lama.set(m.id, (lama.get(m.id) || 0) + m.qty);
    const rows = p.resep.map(r => {
      const b = barang(r.id), butuh = r.qty * n, ada = H.stok(r.id) - (lama.get(r.id) || 0);
      return `<tr><td>${esc(b ? b.nama : '?')}</td><td class="num">${fmtQty(butuh)} ${esc(b ? b.satuan : '')}</td><td class="num">${fmtQty(ada)}</td><td class="num ${ada - butuh < -1e-9 ? 'neg' : ''}">${fmtQty(ada - butuh)}</td></tr>`;
    }).join('');
    $('p-preview').innerHTML = `<div class="table-wrap"><table>
      <thead><tr><th>Bahan terpakai</th><th class="num">Dibutuhkan</th><th class="num">Stok sekarang</th><th class="num">Sisa</th></tr></thead>
      <tbody>${rows}</tbody></table></div>
      <p class="note" style="margin-top:8px">Perkiraan modal bahan: <b>${fmt(H.hpp(p) * n)}</b> (${fmt(H.hpp(p))} per ${esc(p.satuan)})</p>`;
  }
  $('p-produk').addEventListener('change', previewProduksi);
  $('p-jumlah').addEventListener('input', previewProduksi);
  function resetProduksi() {
    prod.editId = null;
    $('p-tanggal').value = today();
    $('p-jumlah').value = '1';
    $('p-ket').value = '';
    $('p-judul').textContent = 'Catat produksi';
    $('p-batal').hidden = true;
    previewProduksi();
  }
  function muatProduksi(t) {
    prod.editId = t.id;
    const b = t.baris[0];
    $('p-tanggal').value = t.tanggal;
    if (b && ![...$('p-produk').options].some(o => o.value === b.barangId)) {
      const p = barang(b.barangId);
      if (p) $('p-produk').insertAdjacentHTML('beforeend', `<option value="${p.id}">${esc(p.nama)}</option>`);
    }
    $('p-produk').value = b ? b.barangId : '';
    $('p-jumlah').value = qtyInput(b ? b.qty : 1);
    $('p-ket').value = t.ket;
    $('p-judul').textContent = 'Ubah produksi';
    $('p-batal').hidden = false;
    previewProduksi();
  }
  $('p-batal').addEventListener('click', resetProduksi);
  $('p-simpan').addEventListener('click', () => {
    const p = barang($('p-produk').value), n = parseQty($('p-jumlah').value);
    if (!p) return alert('Pilih produk dulu.');
    if (!(n > 0)) return alert('Isi jumlah yang dibuat.');
    const mutasi = mutasiProduksi(p, n);
    const kurang = cekKurang(mutasi, prod.editId);
    if (kurang.length && !confirm('Stok bahan tidak cukup:\n' + kurang.join('\n') + '\n\nTetap simpan? (Stok akan minus; mungkin ada belanja yang belum dicatat.)')) return;
    simpanTx(prod.editId, {
      tanggal: $('p-tanggal').value || today(), tipe: 'produksi', jenis: null, kategori: 'Produksi', ket: $('p-ket').value.trim(), jumlah: 0,
      baris: [{ barangId: p.id, nama: p.nama, qty: n, total: 0 }], mutasi
    });
    resetProduksi();
    renderSemua();
    toast(`Produksi ${p.nama} tersimpan`);
  });

  // ================= Rusak / basi =================
  const rusak = { editId: null };
  // Menu "dibuat saat dijual" tidak punya stok sendiri, jadi yang berkurang bahan-bahannya.
  const mutasiRusak = (b, n) => b.jenis === 'produk' && b.buatSaatJual ? mutasiResep(b, n) : [{ id: b.id, qty: -n }];

  function renderRusak() {
    const sel = $('x-barang'), cur = sel.value;
    const produk = daftar('produk'), bahan = daftar('bahan');
    const o = b => `<option value="${b.id}">${esc(b.nama)}</option>`;
    sel.innerHTML = data.barang.length
      ? '<option value="">— pilih barang —</option>' +
        (produk.length ? `<optgroup label="Produk">${produk.map(o).join('')}</optgroup>` : '') +
        (bahan.length ? `<optgroup label="Bahan baku">${bahan.map(o).join('')}</optgroup>` : '')
      : '<option value="">Belum ada barang</option>';
    if (data.barang.some(b => b.id === cur)) sel.value = cur;
    infoRusak();
  }

  function infoRusak() {
    const b = barang($('x-barang').value), n = parseQty($('x-jumlah').value);
    $('x-satuan').textContent = b ? `(${b.satuan})` : '';
    if (!b) { $('x-info').textContent = ''; return; }
    const t = rusak.editId && data.tx.find(x => x.id === rusak.editId);
    const lama = t ? t.mutasi.filter(m => m.id === b.id).reduce((s, m) => s + m.qty, 0) : 0;
    const modal = H.modal(b);
    const bagian = [];
    if (b.jenis === 'produk' && b.buatSaatJual) bagian.push('Menu ini dibuat saat dijual, jadi bahan-bahannya yang dipotong sesuai resep.');
    else {
      const ada = H.stok(b.id) - lama;
      bagian.push(`Stok sekarang: <b>${fmtQty(ada)} ${esc(b.satuan)}</b>` +
        (n > ada + 1e-9 ? ' <span class="neg">(lebih banyak dari stok tercatat)</span>' : ''));
    }
    bagian.push(modal
      ? `Perkiraan kerugian: <b class="neg">${fmt(n * modal)}</b> (${fmt(modal)} per ${esc(b.satuan)})`
      : 'Harga modal belum diketahui. Catat belanja bahannya dulu supaya kerugian bisa dihitung.');
    $('x-info').innerHTML = bagian.join('<br>');
  }
  $('x-barang').addEventListener('change', infoRusak);
  $('x-jumlah').addEventListener('input', infoRusak);

  function resetRusak() {
    rusak.editId = null;
    $('x-tanggal').value = today();
    $('x-barang').value = '';
    $('x-jumlah').value = '';
    $('x-alasan').selectedIndex = 0;
    $('x-ket').value = '';
    $('x-judul').textContent = 'Catat rusak / basi';
    $('x-batal').hidden = true;
    infoRusak();
  }
  function muatRusak(t) {
    const b = t.baris[0];
    rusak.editId = t.id;
    $('x-tanggal').value = t.tanggal;
    $('x-barang').value = b ? b.barangId : '';
    $('x-jumlah').value = qtyInput(b ? b.qty : 0);
    if (![...$('x-alasan').options].some(o => o.value === t.kategori)) $('x-alasan').add(new Option(t.kategori));
    $('x-alasan').value = t.kategori;
    $('x-ket').value = t.ket;
    $('x-judul').textContent = 'Ubah catatan rusak / basi';
    $('x-batal').hidden = false;
    infoRusak();
  }
  function bukaRusak(id) {
    bukaTab('produksi');
    resetRusak();
    $('x-barang').value = id;
    infoRusak();
    $('x-panel').scrollIntoView({ behavior: 'smooth' });
    $('x-jumlah').focus({ preventScroll: true });
  }
  $('x-batal').addEventListener('click', resetRusak);
  $('x-simpan').addEventListener('click', () => {
    const b = barang($('x-barang').value), n = parseQty($('x-jumlah').value);
    if (!b) return alert('Pilih barang yang rusak atau basi.');
    if (!(n > 0)) return alert('Isi jumlah yang dibuang.');
    const mutasi = mutasiRusak(b, n);
    const kurang = cekKurang(mutasi, rusak.editId);
    if (kurang.length && !confirm('Jumlahnya melebihi stok tercatat:\n' + kurang.join('\n') + '\n\nTetap simpan? (Stok akan minus; mungkin ada produksi atau belanja yang belum dicatat.)')) return;
    simpanTx(rusak.editId, {
      tanggal: $('x-tanggal').value || today(), tipe: 'rusak', jenis: null, kategori: $('x-alasan').value,
      ket: $('x-ket').value.trim(), jumlah: 0,
      baris: [{ barangId: b.id, nama: b.nama, qty: n, total: Math.round(n * H.modal(b)) }], mutasi
    });
    resetRusak();
    renderSemua();
    toast(`${b.nama} dicatat sebagai rusak / basi`);
  });

  // ================= Penjualan =================
  const jual = { editId: null, baris: [] };
  const barisJualKosong = () => ({ barangId: '', qty: 1, total: 0, manual: false });
  function renderJualBaris() {
    const produk = daftar('produk');
    if (!produk.length) {
      $('j-baris').innerHTML = '<p class="note" style="margin-top:12px">Belum ada produk. Tambahkan dulu di tab <button type="button" class="link" data-buka="stok">Stok &amp; Resep</button>.</p>';
      hitungTotalJual();
      return;
    }
    $('j-baris').innerHTML = jual.baris.map((r, i) => {
      const p = barang(r.barangId);
      const info = !p || harian() ? '' : p.buatSaatJual ? 'Dibuat saat dijual: bahan langsung dipotong sesuai resep' : `Stok: ${fmtQty(H.stok(p.id))} ${esc(p.satuan)}`;
      return `<div class="line jual" data-i="${i}">
        <label class="field lebar">Produk<select data-f="barangId"><option value="">— pilih produk —</option>${produk.map(b => `<option value="${b.id}"${b.id === r.barangId ? ' selected' : ''}>${esc(b.nama)}</option>`).join('')}</select></label>
        <label class="field">Jumlah${p ? ` (${esc(p.satuan)})` : ''}<input data-f="qty" inputmode="decimal" value="${qtyInput(r.qty)}"></label>
        <label class="field">Subtotal (Rp)<input data-f="total" class="uang" inputmode="numeric" value="${uangInput(r.total)}"></label>
        <button type="button" class="hapus-baris" data-hapus="${i}" aria-label="Hapus baris">×</button>
        ${info ? `<div class="info">${info}</div>` : ''}
      </div>`;
    }).join('');
    hitungTotalJual();
  }
  function hitungTotalJual() { $('j-total').textContent = fmt(jual.baris.reduce((s, r) => s + r.total, 0)); }
  $('j-baris').addEventListener('input', e => {
    const line = e.target.closest('[data-i]'), f = e.target.dataset.f;
    if (!line || !f || f === 'barangId') return;
    const r = jual.baris[+line.dataset.i];
    if (f === 'qty') {
      r.qty = parseQty(e.target.value);
      const p = barang(r.barangId);
      if (p && !r.manual) { r.total = Math.round(r.qty * p.hargaJual); line.querySelector('[data-f=total]').value = uangInput(r.total); }
    }
    if (f === 'total') { r.total = parseUang(e.target.value); r.manual = true; }
    hitungTotalJual();
  });
  $('j-baris').addEventListener('change', e => {
    const line = e.target.closest('[data-i]');
    if (!line || e.target.dataset.f !== 'barangId') return;
    const r = jual.baris[+line.dataset.i], p = barang(e.target.value);
    r.barangId = e.target.value;
    r.manual = false;
    r.total = p ? Math.round(r.qty * p.hargaJual) : 0;
    renderJualBaris();
  });
  $('j-baris').addEventListener('click', e => {
    const b = e.target.closest('[data-hapus]');
    if (!b) return;
    jual.baris.splice(+b.dataset.hapus, 1);
    if (!jual.baris.length) jual.baris.push(barisJualKosong());
    renderJualBaris();
  });
  $('j-tambah').addEventListener('click', () => { jual.baris.push(barisJualKosong()); renderJualBaris(); });
  function resetJual() {
    jual.editId = null;
    jual.baris = [barisJualKosong()];
    $('j-tanggal').value = today();
    $('j-ket').value = '';
    $('j-akun').value = 'Cash';
    $('j-judul').textContent = 'Catat penjualan';
    $('j-batal').hidden = true;
    renderJualBaris();
  }
  function muatJual(t) {
    jual.editId = t.id;
    jual.baris = t.baris.map(b => ({ barangId: b.barangId, qty: b.qty, total: b.total, manual: true }));
    $('j-tanggal').value = t.tanggal;
    $('j-ket').value = t.ket;
    isiPilihanAkun(t.akun);
    $('j-akun').value = t.akun || 'Cash';
    $('j-judul').textContent = 'Ubah penjualan';
    $('j-batal').hidden = false;
    renderJualBaris();
  }
  $('j-batal').addEventListener('click', resetJual);
  $('j-simpan').addEventListener('click', () => {
    const baris = jual.baris.filter(r => r.barangId || r.total);
    if (!baris.length) return alert('Pilih minimal satu produk.');
    for (const r of baris) {
      if (!barang(r.barangId)) return alert('Pilih produk untuk setiap baris.');
      if (!(r.qty > 0)) return alert(`Isi jumlah untuk "${barang(r.barangId).nama}".`);
      if (!(r.total > 0)) return alert(`Isi subtotal untuk "${barang(r.barangId).nama}".`);
    }
    const rows = baris.map(r => ({ barangId: r.barangId, nama: barang(r.barangId).nama, qty: r.qty, total: r.total }));
    // Mode harian: stok tidak dipotong saat penjualan; pemakaian diketahui dari hitungan dapur.
    const mutasi = harian() ? [] : rows.flatMap(r => {
      const p = barang(r.barangId);
      return p.buatSaatJual ? mutasiResep(p, r.qty) : [{ id: p.id, qty: -r.qty }];
    });
    const kurang = cekKurang(mutasi, jual.editId);
    if (kurang.length && !confirm('Stok tidak cukup:\n' + kurang.join('\n') + '\n\nTetap simpan? (Stok akan minus; mungkin ada produksi atau belanja yang belum dicatat.)')) return;
    simpanTx(jual.editId, {
      tanggal: $('j-tanggal').value || today(), tipe: 'jual', jenis: 'masuk', kategori: 'Penjualan', akun: $('j-akun').value || 'Cash',
      ket: $('j-ket').value.trim(), jumlah: rows.reduce((s, r) => s + r.total, 0), baris: rows, mutasi
    });
    resetJual();
    renderSemua();
    toast('Penjualan tersimpan');
  });

  // ================= Stok harian (HP pemilik) =================
  const har = { editId: null, isi: new Map(), ctx: {} };

  function renderHarian() {
    renderLinkDapur();
    const gs = daftarBagian(), bahan = gs.flatMap(bahanBagian);
    if (!bahan.length) {
      $('h-tabel').innerHTML = '<p class="note" style="margin-top:12px">Belum ada bahan. Catat belanja dari nota dulu, atau tambahkan bahan di tab <button type="button" class="link" data-buka="stok">Bahan &amp; Menu</button>.</p>';
      $('h-total').textContent = fmt(0);
      return;
    }
    const T = $('h-tanggal').value || today();
    // Stok tercatat sebelum hitungan hari ini = sisa hitungan terakhir + belanja sesudahnya.
    const run = jalankan(data.tx.filter(t => t.id !== har.editId && (t.tanggal < T || (t.tanggal === T && t.tipe !== 'hitung'))));
    har.ctx = {};
    // Bagian mana yang hitungannya sudah tersimpan untuk tanggal ini.
    const sudah = new Set(data.tx.filter(t => t.tipe === 'hitung' && t.tanggal === T && t.id !== har.editId)
      .flatMap(t => t.baris.map(x => x.barangId)));
    const banyak = gs.length > 1;
    const statusBagian = g => {
      const isi = bahanBagian(g), n = isi.filter(b => sudah.has(b.id)).length;
      return n === isi.length ? `<span class="pos">✓ sudah masuk</span>` : n ? `<span class="warn">${n} dari ${isi.length} bahan</span>` : '<span class="sub">belum masuk</span>';
    };
    const barisBahan = b => {
      const tercatat = r3(run.stok.get(b.id) || 0), lalu = run.terakhir.get(b.id) || null;
      const masuk = r3(data.tx.filter(t => t.tipe === 'beli' && t.tanggal <= T && (!lalu || t.tanggal > lalu))
        .reduce((s, t) => s + t.baris.filter(x => x.barangId === b.id).reduce((a, x) => a + x.qty, 0), 0));
      har.ctx[b.id] = { tercatat, lalu, hari: lalu ? selisihHari(lalu, T) : null, rata: H.rata(b.id, T, 3) };
      const sub = lalu
        ? `sisa ${tglPendek(lalu)}: ${fmtQty(r3(tercatat - masuk))}${masuk ? ` + masuk ${fmtQty(masuk)}` : ''}`
        : `belum pernah dihitung${masuk ? ` · masuk ${fmtQty(masuk)}` : ''}`;
      return `<tr>
        <td>${esc(b.nama)}<div class="sub">${sub}</div></td>
        <td class="num">${lalu ? `${fmtQty(tercatat)} ${esc(b.satuan)}` : '–'}</td>
        <td style="min-width:110px"><input class="h-in" data-id="${b.id}" inputmode="decimal" value="${esc(har.isi.get(b.id) ?? '')}" placeholder="${esc(b.satuan)}"></td>
        <td class="num" data-pakai="${b.id}"></td>
      </tr>`;
    };
    const rows = banyak
      ? gs.map(g => `<tr class="grup"><td colspan="4"><b>${esc(g)}</b> · ${tglPendek(T)}: ${statusBagian(g)}</td></tr>` + bahanBagian(g).map(barisBahan).join('')).join('')
      : bahan.map(barisBahan).join('');
    $('h-tabel').innerHTML = `<div class="table-wrap"><table>
      <thead><tr><th>Bahan</th><th class="num">Tercatat</th><th>Sisa dihitung</th><th class="num">Terpakai</th></tr></thead>
      <tbody>${rows}</tbody></table></div>`;
    bahan.forEach(b => tampilPakai(b.id));
    hitungTotalHarian();
  }

  function tampilPakai(id) {
    const cell = document.querySelector(`[data-pakai="${id}"]`);
    if (!cell) return;
    const v = har.isi.get(id), c = har.ctx[id], b = barang(id);
    if (v == null || v === '') { cell.innerHTML = '<span class="sub">–</span>'; return; }
    if (!c.lalu) { cell.innerHTML = '<span class="sub">jadi stok awal</span>'; return; }
    const p = r3(c.tercatat - parseQty(v));
    let warn = '';
    if (p < -1e-9) warn = '<div class="sub warn">Sisa lebih banyak dari catatan. Ada belanja yang belum dicatat?</div>';
    else if (c.rata > 0 && c.hari > 0 && p / c.hari > c.rata * 1.8) warn = `<div class="sub warn">${fmtQty(Math.round(p / c.hari / c.rata * 10) / 10)}× lebih banyak dari biasanya</div>`;
    cell.innerHTML = `${fmtQty(p)} ${esc(b.satuan)}${warn}`;
  }
  function hitungTotalHarian() {
    let n = 0;
    for (const [id, v] of har.isi) {
      const c = har.ctx[id];
      if (v === '' || !c || !c.lalu) continue;
      n += Math.max(0, c.tercatat - parseQty(v)) * H.avg(id);
    }
    $('h-total').textContent = fmt(n);
  }
  $('h-tabel').addEventListener('input', e => {
    const id = e.target.dataset.id;
    if (!id) return;
    har.isi.set(id, e.target.value.trim());
    tampilPakai(id);
    hitungTotalHarian();
  });
  $('h-tanggal').addEventListener('change', renderHarian);

  // ----- Foto inventory yang dilampirkan pemilik ke hitungan -----
  // har.foto: [{ id (sudah tersimpan) | null (baru), blob, url }]; har.fotoHapus: id yang dihapus saat disimpan.
  har.foto = [];
  har.fotoHapus = [];
  function kosongkanFotoHarian() {
    har.foto.forEach(f => URL.revokeObjectURL(f.url));
    har.foto = [];
    har.fotoHapus = [];
    renderFotoHarian();
  }
  function renderFotoHarian() {
    $('h-foto').innerHTML = har.foto.map((f, i) => `<div class="thumb">
        <img src="${f.url}" data-lihat="${i}" alt="Foto inventory ${i + 1}">
        <button type="button" data-hapus-foto="${i}" aria-label="Hapus foto ${i + 1}">×</button>
      </div>`).join('');
  }
  $('h-foto-tambah').addEventListener('click', () => $('h-file-foto').click());
  // har.proses: foto yang masih diperkecil; Simpan menunggu ini selesai supaya tidak ada foto yang tertinggal.
  har.proses = Promise.resolve();
  $('h-file-foto').addEventListener('change', e => {
    const files = [...e.target.files];
    e.target.value = '';
    if (!files.length) return;
    $('h-foto-tambah').disabled = true;
    har.proses = har.proses.then(async () => {
      for (const file of files) {
        const blob = await kecilkanFoto(file);
        har.foto.push({ id: null, blob, url: URL.createObjectURL(blob) });
        renderFotoHarian();
      }
    }).finally(() => { $('h-foto-tambah').disabled = false; });
  });
  $('h-foto').addEventListener('click', e => {
    const h = e.target.closest('[data-hapus-foto]');
    if (h) {
      const [f] = har.foto.splice(+h.dataset.hapusFoto, 1);
      if (f.id) har.fotoHapus.push(f.id);
      URL.revokeObjectURL(f.url);
      return renderFotoHarian();
    }
    const img = e.target.closest('[data-lihat]');
    if (img) bukaGaleri(har.foto.map(f => f.blob), +img.dataset.lihat);
  });

  function resetHarian() {
    har.editId = null;
    har.isi = new Map();
    kosongkanFotoHarian();
    $('h-tanggal').value = today();
    $('h-oleh').value = '';
    $('h-judul').textContent = 'Hitung stok harian';
    $('h-batal').hidden = true;
    renderHarian();
  }
  async function muatHitung(t) {
    har.editId = t.id;
    har.isi = new Map(t.baris.filter(b => b.barangId).map(b => [b.barangId, qtyInput(b.qty) || '0']));
    kosongkanFotoHarian();
    for (const id of t.fotoLain || []) {
      const blob = await Foto.ambil(id).catch(() => null);
      if (blob) har.foto.push({ id, blob, url: URL.createObjectURL(blob) });
    }
    renderFotoHarian();
    $('h-tanggal').value = t.tanggal;
    $('h-oleh').value = t.ket;
    $('h-judul').textContent = `Ubah hitungan ${fmtTgl(t.tanggal)}`;
    $('h-batal').hidden = false;
    renderHarian();
  }
  $('h-batal').addEventListener('click', resetHarian);

  $('h-simpan').addEventListener('click', async () => {
    await har.proses;
    const T = $('h-tanggal').value || today();
    const baris = [...har.isi].filter(([id, v]) => v !== '' && barang(id))
      .map(([id, v]) => ({ barangId: id, nama: barang(id).nama, qty: Math.max(0, r3(parseQty(v))), total: 0 }));
    if (!baris.length) return alert('Isi sisa stok minimal satu bahan.');
    const dobel = data.tx.filter(t => t.tipe === 'hitung' && t.tanggal === T && t.id !== har.editId);
    if (dobel.length) {
      const lama = new Map(dobel.flatMap(t => t.baris).map(b => [b.barangId, b]));
      // Bagian lain (bahan berbeda) langsung digabung; tanya hanya kalau ada bahan yang sudah dihitung.
      const tumpang = baris.filter(b => lama.has(b.barangId)).map(b => b.nama);
      if (tumpang.length && !confirm(`Sudah ada hitungan tanggal ${fmtTgl(T)} untuk: ${tumpang.join(', ')}.\nGanti dengan angka baru? (Bahan lain tetap.)`)) return;
      baris.forEach(b => lama.set(b.barangId, b));
      baris.splice(0, baris.length, ...lama.values());
      data.tx = data.tx.filter(t => !dobel.includes(t));
    }
    // Nama penghitung dari tiap bagian digabung, mis. "Budi, Rani".
    const oleh = [...new Set([...dobel.flatMap(t => t.ket.split(',')), $('h-oleh').value].map(s => s.trim()).filter(Boolean))].join(', ');
    // Foto: yang sudah ada di hitungan lain tanggal ini tetap ikut, foto baru disimpan ke IndexedDB.
    const fotoLain = dobel.flatMap(t => t.fotoLain || []);
    for (const f of har.foto) {
      if (f.id) { fotoLain.push(f.id); continue; }
      const id = 'inv-' + uid();
      try { await Foto.simpan(id, f.blob); fotoLain.push(id); }
      catch (e) { alert('Ada foto yang tidak bisa disimpan. Memori perangkat mungkin penuh.'); }
    }
    har.fotoHapus.forEach(id => Foto.hapus(id).catch(() => {}));
    simpanTx(har.editId, { tanggal: T, tipe: 'hitung', jenis: null, kategori: 'Stok harian', ket: oleh, jumlah: 0, baris, mutasi: [], fotoLain: [...new Set(fotoLain)] });
    resetHarian();
    renderSemua();
    toast(`Hitungan stok ${fmtTgl(T)} tersimpan${fotoLain.length ? ` (${fotoLain.length} foto)` : ''}`);
  });

  // ----- Tempel hasil hitung dari WhatsApp -----
  function uraiPesan(teks) {
    const hasil = { tanggal: null, oleh: '', isi: new Map(), asing: [] };
    const mo = teks.match(/oleh:\s*(.+)/i);
    if (mo) hasil.oleh = mo[1].replace(/[*_~]/g, '').trim();
    const kode = teks.match(/BK1\|(\d{4}-\d{2}-\d{2})\|([\w\-:.,]*)/);
    if (kode) {
      hasil.tanggal = kode[1];
      for (const p of kode[2].split(',').filter(Boolean)) {
        const [id, q] = p.split(':');
        if (barang(id)) hasil.isi.set(id, String(q).replace('.', ','));
        else hasil.asing.push(id);
      }
      return hasil;
    }
    // Tanpa kode: baca baris "Nama bahan: angka".
    const mt = teks.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (mt) hasil.tanggal = `${mt[3]}-${mt[2].padStart(2, '0')}-${mt[1].padStart(2, '0')}`;
    for (const l of teks.split(/\r?\n/)) {
      const m = l.replace(/[*_~]/g, '').match(/^\s*[-•]?\s*(.+?)\s*[:=]\s*(\d[\d.,]*)/);
      if (!m || /oleh|tanggal|stok harian/i.test(m[1])) continue;
      const b = data.barang.find(x => x.jenis === 'bahan' && norm(x.nama) === norm(m[1]));
      if (b) hasil.isi.set(b.id, m[2]); else hasil.asing.push(m[1]);
    }
    return hasil;
  }
  $('h-tempel').addEventListener('click', () => { $('t-teks').value = ''; $('dlg-tempel').showModal(); $('t-teks').focus(); });
  $('t-tutup').addEventListener('click', () => $('dlg-tempel').close());
  $('t-clip').addEventListener('click', async () => {
    try { $('t-teks').value = await navigator.clipboard.readText(); }
    catch (e) { alert('Tidak bisa membaca clipboard. Tekan lama kotak teks, lalu pilih Tempel.'); }
  });
  $('t-form').addEventListener('submit', e => {
    e.preventDefault();
    const h = uraiPesan($('t-teks').value);
    if (!h.isi.size) return alert('Tidak ada angka stok yang dikenali. Pastikan menempel pesan dari HP dapur secara utuh.');
    $('dlg-tempel').close();
    // Foto yang sudah dilampirkan sebelum menempel tetap dipertahankan.
    const foto = har.foto;
    har.foto = [];
    resetHarian();
    har.foto = foto;
    renderFotoHarian();
    if (h.tanggal) $('h-tanggal').value = h.tanggal;
    $('h-oleh').value = h.oleh;
    har.isi = h.isi;
    bukaTab('harian');
    renderHarian();
    if (h.asing.length) alert(`${h.isi.size} bahan terisi. ${h.asing.length} bahan tidak dikenal dan dilewati (mungkin sudah dihapus atau namanya berubah):\n${h.asing.join(', ')}`);
    else toast(`${h.isi.size} bahan terisi. Periksa lalu simpan.`);
  });

  // ----- Kirim link ke HP dapur -----
  // Satu link per bagian; isinya hanya bahan bagian itu.
  function linkDapur(g) {
    const isi = { v: 1, g, b: bahanBagian(g).map(b => [b.id, b.nama, b.satuan]) };
    return location.origin + location.pathname + '#dapur=' + b64enc(JSON.stringify(isi));
  }
  const bukaWA = teks => window.open('https://wa.me/?text=' + encodeURIComponent(teks), '_blank');
  function renderLinkDapur() {
    const gs = daftarBagian();
    $('h-link-daftar').innerHTML = gs.length ? gs.map(g => `<div class="link-row">
        <div><b>${esc(g)}</b><div class="sub">${bahanBagian(g).length} bahan: ${esc(bahanBagian(g).slice(0, 4).map(b => b.nama).join(', '))}${bahanBagian(g).length > 4 ? ', …' : ''}</div></div>
        <div class="actions" style="margin:0">
          <button class="btn primary" type="button" data-kirim-link="${esc(g)}">Kirim lewat WhatsApp</button>
          <button class="btn" type="button" data-salin-link="${esc(g)}">Salin link</button>
        </div>
      </div>`).join('') : '<p class="note" style="margin-top:10px">Tambahkan bahan dulu sebelum mengirim link.</p>';
  }
  $('h-link-daftar').addEventListener('click', async e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.kirimLink) {
      const g = b.dataset.kirimLink;
      bukaWA(`Link hitung stok harian ${g} (Buku Kas):\n${linkDapur(g)}\n\nBuka link ini di HP ${g}. Isi sisa tiap bahan setiap malam, lalu tekan "Kirim lewat WhatsApp".`);
    }
    if (b.dataset.salinLink) {
      const link = linkDapur(b.dataset.salinLink);
      try { await navigator.clipboard.writeText(link); toast('Link disalin'); }
      catch (err) { prompt('Salin link ini:', link); }
    }
  });

  // ================= Mode HP dapur =================
  const DAPUR = 'bukukas-dapur';
  let dapur = null;
  try { dapur = JSON.parse(localStorage.getItem(DAPUR)); } catch (e) { dapur = null; }
  const simpanDapur = () => localStorage.setItem(DAPUR, JSON.stringify(dapur));

  function pasangDapur(teksLink) {
    const m = String(teksLink).match(/#dapur=([\w-]+)/);
    if (!m) return false;
    let isi;
    try { isi = JSON.parse(b64dec(m[1])); } catch (e) { isi = null; }
    if (!isi || !Array.isArray(isi.b)) { alert('Link dapur rusak. Minta pemilik mengirim ulang.'); return false; }
    if (!dapur && (data.tx.length || data.barang.length) &&
        !confirm('Jadikan HP ini sebagai HP hitung stok?\n\nData pembukuan di HP ini tidak dihapus, hanya disembunyikan. Bisa kembali lewat "Keluar dari mode hitung stok".')) return false;
    dapur = Object.assign({ draft: {}, terakhir: {}, oleh: '' }, dapur || {},
      { bagian: isi.g ? namaBagian(isi.g) : null, bahan: isi.b.map(([id, nama, satuan]) => ({ id: String(id), nama: String(nama), satuan: String(satuan) })) });
    simpanDapur();
    return true;
  }

  function tampilDapur() {
    document.body.classList.add('mode-dapur');
    document.querySelectorAll('.view').forEach(v => { v.hidden = v.id !== 'v-dapur'; });
    if (dapur.bagian && /^dapur$/i.test(dapur.bagian)) dapur.bagian = 'Kitchen';
    $('brand-sub').textContent = `HP ${dapur.bagian || 'Kitchen'} · hitung stok harian`;
    document.querySelector('#v-dapur h2').textContent = `Hitung stok harian${dapur.bagian ? ' · ' + dapur.bagian : ''}`;
    if (dapur.draftTanggal && dapur.draftTanggal !== today()) { dapur.draft = {}; dapur.draftTanggal = null; simpanDapur(); }
    // Foto inventory juga draf harian: foto kemarin dihapus saat hari berganti.
    dapur.foto = Array.isArray(dapur.foto) ? dapur.foto : [];
    if (dapur.fotoTanggal && dapur.fotoTanggal !== today()) {
      dapur.foto.forEach(id => Foto.hapus(id).catch(() => {}));
      dapur.foto = [];
      dapur.fotoTanggal = null;
      simpanDapur();
    }
    muatFotoDapur();
    $('dp-tanggal').value = today();
    $('dp-oleh').value = dapur.oleh || '';
    $('dp-daftar').innerHTML = dapur.bahan.map(b => {
      const lalu = dapur.terakhir[b.id];
      return `<div class="dp-row">
        <div><div class="nama">${esc(b.nama)}</div>${lalu != null && lalu !== '' ? `<div class="sub">kemarin: ${esc(lalu)} ${esc(b.satuan)}</div>` : ''}</div>
        <label class="in"><input data-id="${b.id}" inputmode="decimal" value="${esc(dapur.draft[b.id] ?? '')}" aria-label="Sisa ${esc(b.nama)}"><span>${esc(b.satuan)}</span></label>
      </div>`;
    }).join('');
    infoDapur();
  }
  function infoDapur() {
    const n = dapur.bahan.filter(b => (dapur.draft[b.id] ?? '') !== '').length;
    const f = (dapur.foto || []).length;
    $('dp-info').textContent = `${n} dari ${dapur.bahan.length} bahan sudah diisi.${f ? ` ${f} foto siap dikirim.` : ''}`;
  }
  $('dp-daftar').addEventListener('input', e => {
    const id = e.target.dataset.id;
    if (!id) return;
    dapur.draft[id] = e.target.value.trim();
    dapur.draftTanggal = today();
    simpanDapur();
    infoDapur();
  });
  $('dp-oleh').addEventListener('input', () => { dapur.oleh = $('dp-oleh').value.trim(); simpanDapur(); });

  // ----- Foto inventory di HP penghitung -----
  const MAKS_FOTO = 6;
  const dpFoto = new Map(); // id -> { blob, url }
  async function muatFotoDapur() {
    const ada = [];
    for (const id of dapur.foto) {
      if (!dpFoto.has(id)) {
        const blob = await Foto.ambil(id).catch(() => null);
        if (blob) dpFoto.set(id, { blob, url: URL.createObjectURL(blob) });
      }
      if (dpFoto.has(id)) ada.push(id);
    }
    if (ada.length !== dapur.foto.length) { dapur.foto = ada; simpanDapur(); }
    renderFotoDapur();
  }
  function renderFotoDapur() {
    $('dp-foto').innerHTML = dapur.foto.map((id, i) => `<div class="thumb">
        <img src="${dpFoto.get(id).url}" data-lihat="${i}" alt="Foto inventory ${i + 1}">
        <button type="button" data-hapus-foto="${id}" aria-label="Hapus foto ${i + 1}">×</button>
      </div>`).join('');
    $('dp-kamera').disabled = $('dp-galeri').disabled = dapur.foto.length >= MAKS_FOTO;
    infoDapur();
  }
  async function tambahFotoDapur(files) {
    const sisa = MAKS_FOTO - dapur.foto.length;
    if (files.length > sisa) alert(`Maksimal ${MAKS_FOTO} foto. ${files.length - sisa} foto tidak ditambahkan.`);
    // Tombol kirim dimatikan selama foto diproses, supaya tidak ada foto yang tertinggal.
    $('dp-kirim').disabled = true;
    $('dp-info').textContent = 'Menyiapkan foto…';
    try {
      for (const f of [...files].slice(0, Math.max(0, sisa))) {
        const blob = await kecilkanFoto(f);
        const id = 'inv-' + uid();
        try { await Foto.simpan(id, blob); } catch (e) { alert('Foto tidak bisa disimpan. Memori HP mungkin penuh.'); break; }
        dpFoto.set(id, { blob, url: URL.createObjectURL(blob) });
        dapur.foto.push(id);
        dapur.fotoTanggal = today();
      }
    } finally {
      $('dp-kirim').disabled = false;
      simpanDapur();
      renderFotoDapur();
    }
  }
  $('dp-kamera').addEventListener('click', () => $('dp-file-kamera').click());
  $('dp-galeri').addEventListener('click', () => $('dp-file-galeri').click());
  ['dp-file-kamera', 'dp-file-galeri'].forEach(id => $(id).addEventListener('change', e => {
    const files = [...e.target.files];
    e.target.value = '';
    if (files.length) tambahFotoDapur(files);
  }));
  $('dp-foto').addEventListener('click', e => {
    const h = e.target.closest('[data-hapus-foto]');
    if (h) {
      if (!confirm('Hapus foto ini?')) return;
      const id = h.dataset.hapusFoto;
      Foto.hapus(id).catch(() => {});
      URL.revokeObjectURL(dpFoto.get(id).url);
      dpFoto.delete(id);
      dapur.foto = dapur.foto.filter(x => x !== id);
      simpanDapur();
      return renderFotoDapur();
    }
    const img = e.target.closest('[data-lihat]');
    if (img) bukaGaleri(dapur.foto.map(id => dpFoto.get(id).blob), +img.dataset.lihat);
  });

  function pesanDapur() {
    const T = $('dp-tanggal').value || today(), oleh = $('dp-oleh').value.trim();
    const isi = dapur.bahan.filter(b => (dapur.draft[b.id] ?? '') !== '');
    const baris = isi.map(b => `${b.nama}: ${dapur.draft[b.id]} ${b.satuan}`);
    const kode = `BK1|${T}|` + isi.map(b => `${b.id}:${r3(parseQty(dapur.draft[b.id]))}`).join(',');
    const f = (dapur.foto || []).length;
    return { n: isi.length, kosong: dapur.bahan.length - isi.length, T,
      teks: `*STOK HARIAN ${dapur.bagian ? dapur.bagian.toUpperCase() + ' ' : ''}${tglAngka(T)}*\n${oleh ? `Dihitung oleh: ${oleh}\n` : ''}\n${baris.join('\n')}\n${f ? `\n(+${f} foto inventory)\n` : ''}\n(kode untuk Buku Kas, jangan diubah)\n${kode}` };
  }
  // Konfirmasi "bahan belum diisi" cukup sekali untuk isian yang sama,
  // supaya ketuk ulang tombol kirim (mis. setelah berbagi foto ditolak browser) tidak bertanya lagi.
  let sudahKonfirm = '';
  function siapKirim() {
    const p = pesanDapur();
    if (!p.n) { alert('Isi sisa stok minimal satu bahan.'); return null; }
    const kunci = JSON.stringify(dapur.draft);
    if (p.kosong && kunci !== sudahKonfirm) {
      if (!confirm(`${p.kosong} bahan belum diisi dan tidak akan dikirim. Lanjutkan?`)) return null;
      sudahKonfirm = kunci;
    }
    dapur.terakhir = { ...dapur.terakhir, ...Object.fromEntries(Object.entries(dapur.draft).filter(([, v]) => v !== '')) };
    simpanDapur();
    return p;
  }
  $('dp-kirim').addEventListener('click', async () => {
    const p = siapKirim();
    if (!p) return;
    const blobs = dapur.foto.map(id => dpFoto.get(id)).filter(Boolean).map(x => x.blob);
    if (!blobs.length) return bukaWA(p.teks);
    const nama = (dapur.bagian || 'kitchen').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const files = blobs.map((b, i) => new File([b], `inventory-${nama}-${p.T}-${i + 1}.jpg`, { type: 'image/jpeg' }));
    // Foto + teks dikirim lewat menu Bagikan HP (pilih WhatsApp). Teks juga disalin,
    // karena di sebagian HP WhatsApp hanya menerima fotonya.
    if (navigator.canShare && navigator.share && navigator.canShare({ files })) {
      if (navigator.clipboard) navigator.clipboard.writeText(p.teks).catch(() => {});
      try {
        await navigator.share({ files, text: p.teks });
        toast('Kalau teks hitungan tidak ikut terkirim, tempel di chat. Teks sudah disalin.');
      } catch (e) {
        if (e.name === 'AbortError') return;
        if (e.name === 'NotAllowedError') return alert('Ketuk "Kirim lewat WhatsApp" sekali lagi.');
        bukaWA(p.teks);
        alert('Foto tidak bisa dilampirkan otomatis. Setelah pesan terkirim, kirim fotonya dari galeri ke chat yang sama.');
      }
      return;
    }
    bukaWA(p.teks);
    alert('Browser ini tidak bisa melampirkan foto otomatis.\n\nSetelah teks terkirim: ketuk foto di halaman ini untuk membukanya, tekan lama lalu simpan ke galeri, kemudian kirim ke chat yang sama.');
  });
  $('dp-salin').addEventListener('click', async () => {
    const p = siapKirim();
    if (!p) return;
    try { await navigator.clipboard.writeText(p.teks); toast('Teks disalin. Tempel di WhatsApp.'); }
    catch (e) { prompt('Salin teks ini:', p.teks); }
  });
  $('dp-keluar').addEventListener('click', () => {
    if (!confirm('Keluar dari mode hitung stok? Daftar bahan di HP ini akan dihapus.')) return;
    (dapur.foto || []).forEach(id => Foto.hapus(id).catch(() => {}));
    localStorage.removeItem(DAPUR);
    location.reload();
  });
  $('btn-jadi-dapur').addEventListener('click', () => {
    const link = prompt('Tempel link dapur yang dikirim pemilik lewat WhatsApp:');
    if (link && pasangDapur(link)) tampilDapur();
    else if (link) alert('Link tidak dikenali. Pastikan menyalin link lengkap yang berisi "#dapur=".');
  });

  // ================= Laporan laba rugi =================
  function laporan(ym) {
    const awal = ym ? ym + '-00' : '0000', akhir = ym ? ym + '-99' : '9999';
    const dalam = t => t.tanggal > awal && t.tanggal <= akhir;
    const sAwal = stokPada(awal), sAkhir = stokPada(akhir);
    const masuk = new Map(), buka = new Map();
    const tambah = (m, id, q) => m.set(id, (m.get(id) || 0) + q);
    for (const t of data.tx) {
      if (!dalam(t)) continue;
      if (t.tipe === 'beli') for (const b of t.baris) if (b.barangId) tambah(masuk, b.barangId, b.qty);
      if (t.tipe === 'penyesuaian' && t.kategori === 'Stok awal') for (const m of t.mutasi) tambah(buka, m.id, m.qty);
    }
    // Hitungan pertama sebuah bahan = stok awal, bukan pemakaian.
    let hitungTerakhir = null;
    jalankan(data.tx.filter(t => t.tanggal <= akhir), (t, b, prev, lalu) => {
      if (!dalam(t)) return;
      if (!lalu) tambah(buka, b.barangId, b.qty - prev);
      if (!hitungTerakhir || t.tanggal > hitungTerakhir) hitungTerakhir = t.tanggal;
    });
    const rows = daftar('bahan').map(b => {
      const a = r3(sAwal.get(b.id) || 0), m = r3(masuk.get(b.id) || 0), k = r3(buka.get(b.id) || 0), z = r3(sAkhir.get(b.id) || 0);
      const pakai = r3(a + m + k - z);
      return { b, awal: r3(a + k), masuk: m, akhir: z, pakai, nilai: pakai * H.avg(b.id) };
    }).filter(r => r.awal || r.masuk || r.akhir || r.pakai);
    const list = data.tx.filter(dalam);
    // Pendapatan per kategori (modal & pinjaman bukan pendapatan).
    const pendapatanPer = new Map();
    const tambahMap = (m, k, n) => m.set(k, (m.get(k) || 0) + n);
    list.forEach(t => {
      if (t.tipe === 'jual') tambahMap(pendapatanPer, 'Penjualan', t.jumlah);
      else if (t.tipe === 'umum' && t.jenis === 'masuk' && !/^(modal|pinjaman)/i.test(t.kategori)) tambahMap(pendapatanPer, t.kategori, t.jumlah);
    });
    // Biaya operasional per kelompok, lalu per kategori. Barang "bukan stok" dari nota belanja = biaya variabel.
    const biayaPer = Object.fromEntries(Object.keys(KELOMPOK).map(k => [k, new Map()]));
    list.forEach(t => {
      if (t.tipe === 'umum' && t.jenis === 'keluar') tambahMap(biayaPer[kelompokTx(t)], t.kategori, t.jumlah);
      if (t.tipe === 'beli') t.baris.filter(b => !b.barangId).forEach(b => tambahMap(biayaPer.variabel, 'Belanja bukan stok', b.total));
    });
    const jumlahMap = m => [...m.values()].reduce((s, n) => s + n, 0);
    const pendapatan = jumlahMap(pendapatanPer);
    const biayaKelompok = Object.fromEntries(Object.keys(KELOMPOK).map(k => [k, jumlahMap(biayaPer[k])]));
    const biaya = Object.values(biayaKelompok).reduce((s, n) => s + n, 0);
    const bahan = rows.reduce((s, r) => s + r.nilai, 0);
    return { rows, pendapatan, pendapatanPer, bahan, biaya, biayaPer, biayaKelompok, kotor: pendapatan - bahan, bersih: pendapatan - bahan - biaya, hitungTerakhir };
  }

  function renderLaporan() {
    const L = laporan(periode);
    const pct = L.pendapatan ? Math.round(L.bahan / L.pendapatan * 100) : null;
    const baris = (label, n, cls, sub) => `<tr${cls ? ` class="${cls}"` : ''}><td>${label}${sub ? `<div class="sub">${sub}</div>` : ''}</td><td class="num">${fmt(n)}</td></tr>`;
    let catatan = '';
    if (harian()) {
      catatan = L.hitungTerakhir
        ? `Bahan terpakai = stok awal + belanja − stok akhir. Stok akhir dari hitungan dapur terakhir (${fmtTgl(L.hitungTerakhir)}).` +
          (periode === today().slice(0, 7) && L.hitungTerakhir < today() ? ' Belanja sesudah tanggal itu dianggap belum terpakai, jadi angka ini sementara.' : '')
        : 'Belum ada hitungan stok dapur di periode ini, jadi bahan terpakai belum bisa dihitung dengan tepat.';
    } else {
      catatan = 'Bahan terpakai = stok awal + belanja − stok akhir (stok dihitung dari resep, produksi, dan penyesuaian).';
    }
    const urutNilai = m => [...m].sort((a, b) => b[1] - a[1]);
    const rinci = (label, n, sub) => `<tr class="rinci"><td>${esc(label)}${sub ? `<div class="sub">${sub}</div>` : ''}</td><td class="num">${fmt(n)}</td></tr>`;
    const barisPendapatan = urutNilai(L.pendapatanPer).map(([k, n]) => rinci(k, n)).join('');
    const barisBiaya = Object.keys(KELOMPOK).filter(k => L.biayaKelompok[k]).map(k =>
      rinci(KELOMPOK[k], -L.biayaKelompok[k], esc(urutNilai(L.biayaPer[k]).map(([kat, n]) => `${kat} ${fmt(n)}`).join(' · ')))).join('');
    $('l-isi').innerHTML = `<table class="lap">
      ${baris('Pendapatan', L.pendapatan, '', L.pendapatanPer.size ? '' : 'penjualan, service, tax, dll. (di luar modal/pinjaman)')}
      ${barisPendapatan}
      ${baris('Bahan terpakai', -L.bahan, '', pct !== null ? `food cost ${pct}% dari pendapatan` : '')}
      ${baris('Laba kotor', L.kotor, 'sub-total')}
      ${baris('Biaya operasional', -L.biaya, '', L.biaya ? '' : 'biaya tetap, campuran, dan variabel')}
      ${barisBiaya}
      ${baris('Laba bersih', L.bersih, 'total ' + (L.bersih < 0 ? 'neg' : 'pos'))}
    </table>
    <p class="note" style="margin-top:8px">${catatan}</p>
    ${L.rows.length ? `<details><summary class="note">Rincian bahan terpakai</summary><div class="table-wrap"><table>
      <thead><tr><th>Bahan</th><th class="num">Awal</th><th class="num">Masuk</th><th class="num">Akhir</th><th class="num">Terpakai</th><th class="num">Nilai</th></tr></thead>
      <tbody>${L.rows.map(r => `<tr><td>${esc(r.b.nama)}</td><td class="num">${fmtQty(r.awal)}</td><td class="num">${fmtQty(r.masuk)}</td><td class="num">${fmtQty(r.akhir)}</td><td class="num">${fmtQty(r.pakai)} ${esc(r.b.satuan)}</td><td class="num">${fmt(r.nilai)}</td></tr>`).join('')}</tbody>
    </table></div></details>` : ''}`;
  }
  $('l-csv').addEventListener('click', () => {
    const L = laporan(periode);
    const q = v => '"' + String(v).replace(/"/g, '""') + '"';
    const n = x => String(x).replace('.', ',');
    const lines = [`Laporan laba rugi;${q(labelBulan(periode))}`, '',
      `Pendapatan;${Math.round(L.pendapatan)}`,
      ...[...L.pendapatanPer].map(([k, v]) => `  ${q(k)};${Math.round(v)}`),
      `Bahan terpakai;${Math.round(L.bahan)}`, `Laba kotor;${Math.round(L.kotor)}`,
      `Biaya operasional;${Math.round(L.biaya)}`,
      ...Object.keys(KELOMPOK).flatMap(k => L.biayaKelompok[k] ? [`  ${KELOMPOK[k]};${Math.round(L.biayaKelompok[k])}`,
        ...[...L.biayaPer[k]].map(([kat, v]) => `    ${q(kat)};${Math.round(v)}`)] : []),
      `Laba bersih;${Math.round(L.bersih)}`, '',
      ['Bahan', 'Satuan', 'Stok awal', 'Masuk', 'Stok akhir', 'Terpakai', 'Nilai terpakai'].join(';'),
      ...L.rows.map(r => [q(r.b.nama), q(r.b.satuan), n(r.awal), n(r.masuk), n(r.akhir), n(r.pakai), Math.round(r.nilai)].join(';'))];
    unduh(`bukukas-labarugi-${periode || 'semua'}.csv`, '﻿' + lines.join('\r\n'), 'text/csv;charset=utf-8');
  });

  // ================= Pengaturan mode =================
  function terapkanMode() {
    document.body.classList.toggle('mode-harian', harian());
    $('tab-stok').textContent = harian() ? 'Bahan & Menu' : 'Stok & Resep';
    $('s-produk-judul').textContent = harian() ? 'Menu' : 'Produk';
    document.querySelectorAll('input[name=metode]').forEach(r => { r.checked = r.value === data.pengaturan.metode; });
    const aktif = document.querySelector('#tabs .active');
    if (aktif && getComputedStyle(aktif).display === 'none') bukaTab('ringkasan');
  }
  document.querySelectorAll('input[name=metode]').forEach(r => r.addEventListener('change', () => {
    data.pengaturan.metode = r.value;
    save();
    terapkanMode();
    renderSemua();
    toast(harian() ? 'Mode hitung stok harian aktif' : 'Mode resep & produksi aktif');
  }));

  // ================= Cadangan data =================
  const blobKeDataUrl = b => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(b); });
  $('btn-backup').addEventListener('click', async () => {
    const foto = {};
    for (const t of data.tx) {
      for (const f of fotoTx(t)) {
        const b = await Foto.ambil(f).catch(() => null);
        if (b) foto[f] = await blobKeDataUrl(b);
      }
    }
    unduh(`bukukas-cadangan-${today()}.json`, JSON.stringify({ app: 'bukukas', versi: 2, pengaturan: data.pengaturan, barang: data.barang, tx: data.tx, foto }), 'application/json');
    toast('Cadangan diunduh');
  });
  $('btn-restore').addEventListener('click', () => $('file-restore').click());
  $('file-restore').addEventListener('change', async e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    let d, mentah;
    try { mentah = JSON.parse(await file.text()); d = dariMentah(mentah); } catch (err) { d = null; }
    if (!d) return alert('File tidak bisa dibaca. Pastikan memilih file cadangan dari Buku Kas (.json).');
    if (!confirm(`File berisi ${d.tx.length} transaksi dan ${d.barang.length} barang.\nData yang ada sekarang (${data.tx.length} transaksi, ${data.barang.length} barang) akan DIGANTI. Lanjutkan?`)) return;
    await Foto.kosongkan().catch(() => {});
    const foto = mentah.foto && typeof mentah.foto === 'object' ? mentah.foto : {};
    const pulihkan = async f => { try { await Foto.simpan(f, await (await fetch(foto[f])).blob()); return true; } catch (err) { return false; } };
    for (const t of d.tx) {
      if (t.fotoId && !(await pulihkan(t.fotoId))) t.fotoId = null;
      const ada = [];
      for (const f of t.fotoLain) if (await pulihkan(f)) ada.push(f);
      t.fotoLain = ada;
    }
    if (!mentah.pengaturan) d.pengaturan = { ...data.pengaturan };
    data = d;
    save();
    periode = '';
    terapkanMode();
    resetSemuaForm();
    renderSemua();
    alert('Data berhasil dipulihkan.');
  });
  $('btn-reset').addEventListener('click', async () => {
    if (!data.tx.length && !data.barang.length) return;
    const ok = prompt(`Ini akan menghapus ${data.tx.length} transaksi, ${data.barang.length} barang, dan semua foto nota. Tidak bisa dibatalkan. Sebaiknya unduh cadangan dulu.\n\nKetik HAPUS untuk melanjutkan:`);
    if (ok !== 'HAPUS') return;
    data = dataKosong();
    save();
    await Foto.kosongkan().catch(() => {});
    resetSemuaForm();
    renderSemua();
  });

  // ================= Mulai =================
  function resetSemuaForm() { resetUmum(); resetBeli(); resetJual(); resetProduksi(); resetRusak(); resetHarian(); }

  if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js');

  // Link dapur dari WhatsApp (#dapur=...) menjadikan HP ini HP dapur.
  if (location.hash.startsWith('#dapur=')) {
    const link = location.hash;
    history.replaceState(null, '', location.pathname + location.search);
    pasangDapur(link);
  }
  // Link baru dibuka saat app sudah terbuka (hanya bagian #... yang berubah): muat ulang supaya terbaca.
  window.addEventListener('hashchange', () => { if (location.hash.startsWith('#dapur=')) location.reload(); });

  H = hitung();
  $('u-tanggal').value = today();
  terapkanMode();
  isiPilihanAkun();
  resetSemuaForm();
  renderSemua();
  if (dapur && dapur.bahan) tampilDapur();
})();
