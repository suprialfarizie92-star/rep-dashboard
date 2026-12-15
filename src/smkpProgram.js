// Program kerja K3 di menu SMKP: TSP (Tujuan Sasaran Program) dan RKAB (rencana biaya keselamatan).
// Rencana diimpor dari Excel; aktual/realisasi per bulan diisi di aplikasi.
// Satu baris app_data = satu aktivitas (TSP) atau satu mata anggaran (RKAB); row_index = tahun * 1000 + urutan.

export const MOD_TSP = 'SMKP_TSP';
export const MOD_RKAB = 'SMKP_RKAB';
export const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
export const BULAN_PANJANG = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
export const BLN = Array.from({ length: 12 }, (_, i) => i + 1);

const txt = v => (v === null || v === undefined ? '' : String(v).replace(/\s+/g, ' ').trim());
const low = v => txt(v).toLowerCase();
/** Angka dari sel Excel/isian; kosong, teks, atau galat rumus (#REF!) menjadi ''. */
export function angka(v) {
  if (v === null || v === undefined || v === '') return '';
  if (typeof v === 'number') return Number.isFinite(v) ? v : '';
  const s = String(v).trim().replace(/\s/g, '');
  if (!s || s.startsWith('#')) return '';
  // 1.234.567 atau 1,234,567 (pemisah ribuan) -> 1234567; 2,5 -> 2.5
  const bersih = /^-?\d{1,3}([.,]\d{3})+$/.test(s) ? s.replace(/[.,]/g, '') : s.replace(',', '.');
  const n = Number(bersih);
  return Number.isFinite(n) ? n : '';
}
const n0 = v => (angka(v) === '' ? 0 : angka(v));
const tahunDari = (...teks) => {
  for (const t of teks) { const m = String(t || '').match(/\b(20\d{2})\b/); if (m) return Number(m[1]); }
  return null;
};
const kunci = (...p) => p.map(low).join('|');
const baris = (XLSX, ws) => XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: true, blankrows: true });

const AWAL_BULAN = [['jan'], ['feb', 'peb'], ['mar'], ['apr'], ['mei', 'may'], ['jun'], ['jul'], ['agu', 'agt', 'aug'], ['sep'], ['okt', 'oct'], ['nov', 'nop'], ['des', 'dec']];
const bulanDari = v => {
  const s = low(v);
  if (!s || s.length > 12) return 0;
  const i = AWAL_BULAN.findIndex(a => a.some(p => s.startsWith(p)));
  return i + 1;
};
/** Kolom tiap bulan: kemunculan pertama nama bulan, dicari di baris-baris judul berurutan. */
function kolomBulan(rows, judul) {
  const kol = {};
  for (const r of judul) {
    (rows[r] || []).forEach((v, c) => { const b = bulanDari(v); if (b && kol[b] === undefined) kol[b] = { c, r }; });
  }
  return kol;
}

// ---------------------------------------------------------------- TSP
export const tspPlan = (r, b) => n0(r[`Plan ${b}`]);
export const tspAktual = (r, b) => n0(r[`Aktual ${b}`]);
// Kunci aktivitas tanpa Kode: kode sering dinomori ulang antar-sheet/versi (mis. 11.8 -> 11.7).
export const kunciTsp = r => kunci(r.Bagian, r.Program, r.Aktivitas);

/** Baca satu sheet TSP (rencana atau evaluasi). Hasil: { tahun, baris[], adaAktual }. */
function bacaSheetTsp(XLSX, ws, nama) {
  const rows = baris(XLSX, ws);
  const h = rows.findIndex(r => r.some(v => low(v) === 'aktivitas kerja'));
  if (h < 0) return null;
  const head = rows[h];
  const cari = re => head.findIndex(v => re.test(low(v)));
  const cProg = cari(/^program$/), cKode = cari(/^aktivitas kerja$/), cFrek = cari(/^frekuensi/), cPic = cari(/^pic$/), cTarget = cari(/^target/);
  if (cProg < 0 || cKode < 0) return null;
  const cNo = cProg - 1;
  const kb = kolomBulan(rows, [h + 1, h]);
  const sub = rows[h + 1] || [];
  const kolom = {};
  let adaAktual = false;
  BLN.forEach(b => {
    const k = kb[b];
    if (!k) return;
    const s1 = low(sub[k.c]), s2 = low(sub[k.c + 1]);
    if (k.r === h && s1 === 'plan' && s2.startsWith('aktual')) { kolom[b] = { plan: k.c, aktual: k.c + 1 }; adaAktual = true; }
    else kolom[b] = { plan: k.c };
  });
  const judulAtas = rows.slice(0, h).flat().map(txt).join(' ');
  const out = [];
  let bagian = '', no = '', program = '';
  for (let i = h + 2; i < rows.length; i++) {
    const r = rows[i] || [];
    const isi = r.map(txt);
    const pertama = isi.find(Boolean) || '';
    if (/^total$/i.test(pertama)) break;
    const akt = isi[cKode + 1];
    if (!akt && /^[A-Z]\.\s*\S/.test(pertama)) { bagian = pertama; no = ''; program = ''; continue; }
    if (!akt) continue;
    if (isi[cNo]) no = isi[cNo];
    if (isi[cProg]) program = isi[cProg];
    const d = {
      Bagian: bagian, No: no, Program: program, Kode: isi[cKode], Aktivitas: akt,
      Frekuensi: cFrek >= 0 ? isi[cFrek] : '', PIC: cPic >= 0 ? isi[cPic] : '', Target: cTarget >= 0 ? angka(r[cTarget]) : ''
    };
    BLN.forEach(b => {
      d[`Plan ${b}`] = kolom[b] ? angka(r[kolom[b].plan]) : '';
      d[`Aktual ${b}`] = kolom[b]?.aktual !== undefined ? angka(r[kolom[b].aktual]) : '';
    });
    out.push(d);
  }
  return { tahun: tahunDari(judulAtas, nama), baris: out, adaAktual };
}

/**
 * Baca file TSP. Bila ada sheet evaluasi (kolom Plan/Aktual per bulan), sheet itulah acuannya: rencana di sana
 * adalah rencana yang direvisi dan aktualnya diukur terhadap rencana itu. Sheet rencana awal hanya melengkapi
 * PIC dan frekuensi. Tanpa sheet evaluasi, sheet rencana dipakai apa adanya (aktual kosong).
 */
export function parseTsp(XLSX, wb) {
  const sheets = wb.SheetNames.map(n => ({ n, s: bacaSheetTsp(XLSX, wb.Sheets[n], n) })).filter(x => x.s && x.s.baris.length);
  if (!sheets.length) throw new Error('Sheet TSP tidak ditemukan. Pastikan ada kolom "Aktivitas Kerja" dan "Program".');
  const evaluasi = sheets.find(x => x.s.adaAktual);
  const rencana = sheets.find(x => !x.s.adaAktual);
  const dasar = (evaluasi || rencana).s.baris;
  if (evaluasi && rencana) {
    const peta = new Map(rencana.s.baris.map(r => [kunciTsp(r), r]));
    dasar.forEach(r => {
      const p = peta.get(kunciTsp(r));
      if (!p) return;
      if (!r.PIC) r.PIC = p.PIC;
      if (!r.Frekuensi) r.Frekuensi = p.Frekuensi;
    });
    // Aktivitas yang hanya ada di sheet rencana (belum dimasukkan ke evaluasi) tetap ikut: rencananya dari
    // sheet rencana, aktualnya diisi di aplikasi. Disisipkan setelah aktivitas terakhir di program/bagian yang sama.
    const ada = new Set(dasar.map(kunciTsp));
    rencana.s.baris.filter(r => !ada.has(kunciTsp(r))).forEach(r => {
      const baru = { ...r };
      BLN.forEach(bl => { baru[`Aktual ${bl}`] = ''; });
      const sama = (x, prog) => kunci(x.Bagian) === kunci(r.Bagian) && (!prog || kunci(x.Program) === kunci(r.Program));
      let i = dasar.findLastIndex(x => sama(x, true));
      if (i < 0) i = dasar.findLastIndex(x => sama(x, false));
      if (i < 0) dasar.push(baru); else dasar.splice(i + 1, 0, baru);
    });
  }
  return { tahun: (evaluasi || rencana).s.tahun || rencana?.s.tahun || null, baris: dasar, adaAktual: !!evaluasi };
}

// ---------------------------------------------------------------- RKAB
export const rkPlanKeg = (r, b) => n0(r[`Plan Keg ${b}`]);
export const rkPlanIdr = (r, b) => n0(r[`Plan IDR ${b}`]);
export const rkRealKeg = (r, b) => n0(r[`Real Keg ${b}`]);
export const rkRealIdr = (r, b) => n0(r[`Real IDR ${b}`]);

/** Baca sheet rencana RKAB (bulanan: Kegiatan & IDR per bulan). */
export function parseRkab(XLSX, wb) {
  for (const nama of wb.SheetNames) {
    const rows = baris(XLSX, wb.Sheets[nama]);
    const h = rows.findIndex(r => low(r[0]).startsWith('program dan biaya'));
    if (h < 0) continue;
    const kb = kolomBulan(rows, [h + 1, h + 2]);
    // Sheet evaluasi (per triwulan) tidak punya kolom bulan: lewati.
    if (Object.keys(kb).length < 12) continue;
    const head = rows[h];
    const cSat = head.findIndex(v => low(v).startsWith('satuan'));
    const sub = rows[kb[1].r + 1] || [];
    const kolom = {};
    BLN.forEach(b => {
      const c = kb[b].c;
      // Urutan sub-judul tiap bulan: Kegiatan, IDR, USD.
      const cIdr = [c, c + 1, c + 2].find(x => low(sub[x]) === 'idr') ?? c + 1;
      const cKeg = [c, c + 1, c + 2].find(x => low(sub[x]).startsWith('kegiatan')) ?? c;
      kolom[b] = { keg: cKeg, idr: cIdr };
    });
    const adaNilai = r => BLN.some(b => angka(r[kolom[b].keg]) !== '' || angka(r[kolom[b].idr]) !== '');
    const out = [];
    let bagian = '', kodeBag = '', subNama = '', kodeSub = '';
    const tambah = (kode, uraian, r) => {
      const d = { Kode: kode, Bagian: bagian, Sub: subNama, Uraian: uraian, Satuan: cSat >= 0 ? txt(r[cSat]) : '' };
      BLN.forEach(b => {
        d[`Plan Keg ${b}`] = angka(r[kolom[b].keg]);
        d[`Plan IDR ${b}`] = angka(r[kolom[b].idr]);
        d[`Real Keg ${b}`] = '';
        d[`Real IDR ${b}`] = '';
      });
      out.push(d);
    };
    for (let i = h + 1; i < rows.length; i++) {
      const r = rows[i] || [];
      const a = txt(r[0]), b1 = txt(r[1]), c2 = txt(r[2]);
      if (/^total$/i.test(a)) break;
      const punyaSatuan = cSat >= 0 && txt(r[cSat]) !== '';
      if (/^[A-Z]\.$/.test(a) && b1) {
        bagian = `${a} ${b1}`; kodeBag = a.replace('.', ''); subNama = ''; kodeSub = '';
        if (punyaSatuan && adaNilai(r)) tambah(kodeBag, b1, r);
      } else if (/^\d+\.$/.test(a) && b1) {
        if (punyaSatuan || adaNilai(r)) { subNama = ''; kodeSub = ''; tambah(`${kodeBag}.${a.replace('.', '')}`, b1, r); }
        else { subNama = `${a} ${b1}`; kodeSub = a.replace('.', ''); }
      } else if (/^[a-z]\.$/.test(b1) && c2) {
        tambah(`${kodeBag}.${kodeSub}.${b1.replace('.', '')}`, c2, r);
      }
    }
    if (!out.length) continue;
    const judul = rows.slice(0, h + 1).flat().map(txt).join(' ');
    return { tahun: tahunDari(judul, nama), baris: out };
  }
  throw new Error('Sheet rencana RKAB tidak ditemukan. Pastikan ada kolom "Program dan Biaya" dengan kolom Januari sampai Desember.');
}

// ---------------------------------------------------------------- Gabung saat impor ulang
/**
 * Rencana dari file menggantikan yang lama. Aktual/realisasi yang sudah diisi di aplikasi dipertahankan
 * bila sel yang sama di file kosong (file biasanya hanya berisi rencana).
 */
export function gabungImpor(baru, lama, kunciFn, kolomAktual) {
  // Kunci yang sama di satu tahun dibedakan dengan urutan kemunculannya (#1, #2, ...).
  const beriNomor = list => { const n = new Map(); return list.map(r => { const k = kunciFn(r); n.set(k, (n.get(k) || 0) + 1); return `${k}#${n.get(k)}`; }); };
  const kBaru = beriNomor(baru), kLama = beriNomor(lama);
  const peta = new Map(lama.map((r, i) => [kLama[i], r]));
  let dipertahankan = 0;
  const hasil = baru.map((r, i) => {
    const old = peta.get(kBaru[i]);
    if (!old) return r;
    const d = { ...r };
    kolomAktual.forEach(k => { if (d[k] === '' && old[k] !== '' && old[k] !== undefined && old[k] !== null) { d[k] = old[k]; dipertahankan += 1; } });
    return d;
  });
  const ada = new Set(kBaru);
  const hilang = lama.filter((r, i) => !ada.has(kLama[i]));
  return { hasil, dipertahankan, hilang };
}
export const KOLOM_AKTUAL_TSP = BLN.map(b => `Aktual ${b}`);
export const KOLOM_REAL_RKAB = BLN.flatMap(b => [`Real Keg ${b}`, `Real IDR ${b}`]);
export const kunciRkab = r => kunci(r.Kode, r.Uraian);

// ---------------------------------------------------------------- Ringkasan
const jumlah = (rows, f, sampai = 12) => rows.reduce((s, r) => s + BLN.filter(b => b <= sampai).reduce((t, b) => t + f(r, b), 0), 0);
export const rasio = (a, p) => (p > 0 ? a / p : null);
/** Bulan terakhir yang dihitung "sampai saat ini": bulan berjalan untuk tahun ini, 12 untuk tahun lalu, 0 untuk tahun depan. */
export function bulanBerjalan(tahun, now = new Date()) {
  const y = now.getFullYear();
  if (tahun < y) return 12;
  if (tahun > y) return 0;
  return now.getMonth() + 1;
}

export function ringkasTsp(rows, sampai) {
  const kelompok = new Map();
  rows.forEach(r => { const g = kelompok.get(r.Bagian) || []; g.push(r); kelompok.set(r.Bagian, g); });
  const bagian = [...kelompok.entries()].map(([nama, rs]) => ({
    nama, n: rs.length, plan: jumlah(rs, tspPlan, sampai), aktual: jumlah(rs, tspAktual, sampai), planTahun: jumlah(rs, tspPlan)
  }));
  const plan = jumlah(rows, tspPlan, sampai), aktual = jumlah(rows, tspAktual, sampai);
  const perBulan = BLN.map(b => ({ b, plan: jumlah(rows, (r, x) => (x === b ? tspPlan(r, x) : 0)), aktual: jumlah(rows, (r, x) => (x === b ? tspAktual(r, x) : 0)) }));
  // Aktivitas tertinggal: aktual di bawah rencana sampai bulan berjalan.
  const tertinggal = rows.map(r => {
    const p = jumlah([r], tspPlan, sampai), a = jumlah([r], tspAktual, sampai);
    return { r, p, a, kurang: p - a };
  }).filter(x => x.p > 0 && x.a < x.p).sort((x, y) => (rasio(x.a, x.p) - rasio(y.a, y.p)) || y.kurang - x.kurang);
  return { plan, aktual, capaian: rasio(aktual, plan), planTahun: jumlah(rows, tspPlan), bagian, perBulan, tertinggal };
}

export function ringkasRkab(rows, sampai) {
  const kelompok = new Map();
  rows.forEach(r => { const g = kelompok.get(r.Bagian) || []; g.push(r); kelompok.set(r.Bagian, g); });
  const bagian = [...kelompok.entries()].map(([nama, rs]) => ({
    nama, n: rs.length, planTahun: jumlah(rs, rkPlanIdr), plan: jumlah(rs, rkPlanIdr, sampai), real: jumlah(rs, rkRealIdr, sampai)
  }));
  const tw = [1, 2, 3, 4].map(q => {
    const di = (f) => (r, b) => (Math.ceil(b / 3) === q ? f(r, b) : 0);
    return { q, planIdr: jumlah(rows, di(rkPlanIdr)), realIdr: jumlah(rows, di(rkRealIdr)), planKeg: jumlah(rows, di(rkPlanKeg)), realKeg: jumlah(rows, di(rkRealKeg)) };
  });
  const plan = jumlah(rows, rkPlanIdr, sampai), real = jumlah(rows, rkRealIdr, sampai);
  return {
    planTahun: jumlah(rows, rkPlanIdr), plan, real, serapan: rasio(real, plan),
    planKeg: jumlah(rows, rkPlanKeg, sampai), realKeg: jumlah(rows, rkRealKeg, sampai), bagian, tw
  };
}
