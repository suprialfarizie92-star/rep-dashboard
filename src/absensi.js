// Absensi harian: mengikuti format file "ATR REP" (matriks hari x orang, kode W/M/Off/P1/P2/S/A/C/L/SC).
// Satu baris app_data per orang per bulan di modul 'Data_Absensi'. row_index = periode*1000 + nomor urut (mis. 202610001).
export const MOD_ABSENSI = 'Data_Absensi';
export const KODE = ['W', 'M', 'Off', 'P1', 'P2', 'P3', 'S', 'A', 'C', 'L', 'SC'];
export const KETERANGAN = { W: 'Kerja', M: 'Kerja (M)', Off: 'Libur/Off', P1: 'Izin P1', P2: 'Izin P2', P3: 'Izin P3', S: 'Sakit', A: 'Alpa', C: 'Cuti', L: 'Libur nasional', SC: 'Sakit surat/SC' };
export const WARNA = { W: '#ffffff', M: '#dbeafe', Off: '#fde68a', P1: '#fed7aa', P2: '#fdba74', P3: '#fb923c', S: '#fca5a5', A: '#ef4444', C: '#bbf7d0', L: '#e9d5ff', SC: '#fecdd3' };
export const TARGET_ATR = 0.98;

// Kode yang dihitung hadir pada rumus ATR di file: (W+M) + Off + P1 + C + L. Penyebut: semua kode di file (W,M,Off,P1,P2,S,A,C,L,SC).
const HADIR = ['W', 'M', 'Off', 'P1', 'C', 'L'];
const SEMUA = ['W', 'M', 'Off', 'P1', 'P2', 'S', 'A', 'C', 'L', 'SC'];

export const nk = s => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const norm = c => { const t = String(c ?? '').trim(); if (!t) return ''; const u = t.toUpperCase(); return KODE.find(k => k.toUpperCase() === u) || ''; };
export const kodeNorm = norm;

export const periodeKey = (y, m) => `${y}-${String(m).padStart(2, '0')}`; // m 1..12
export const hariDalam = key => { const [y, m] = key.split('-').map(Number); return new Date(y, m, 0).getDate(); };
export const barisIndex = (key, urut) => Number(key.replace('-', '')) * 1000 + urut; // 2026-10, 1 -> 202610001

/** Hitung rekap satu orang dari daftar kode per hari (array panjang = jumlah hari). */
export function rekap(kodeList) {
  const c = Object.fromEntries(KODE.map(k => [k, 0]));
  kodeList.forEach(k => { const n = norm(k); if (n) c[n] += 1; });
  const kerja = c.W + c.M;
  const hadir = HADIR.reduce((s, k) => s + c[k], 0);
  const total = SEMUA.reduce((s, k) => s + c[k], 0);
  return { ...c, kerja, hadir, total, atr: total ? hadir / total : null };
}

export const hariList = (data, n) => Array.from({ length: n }, (_, i) => norm(data[String(i + 1)]));

// Grup KPI seperti blok di sisi kanan file. Pencocokan menurut Jabatan. plan = Plan Manpower di file Oktober 2026.
export const GRUP = [
  { id: 'pjo', bagian: 'MANAGEMENT', nama: 'Site Manager', test: /^pjo\b|site manager/, plan: 1, shift: 'NON SHIFT' },
  { id: 'so', bagian: 'SHE', nama: 'SHE Officer', test: /(hse|she|safety) officer/, plan: 2, shift: 'NON SHIFT' },
  { id: 'adm', bagian: 'ADMINT', nama: 'Adm Produksi', test: /^admint$|adm produksi|admint production/, plan: 1, shift: 'NON SHIFT' },
  { id: 'plan', bagian: 'PLANNER', nama: 'Planner', test: /^planner/, plan: 1, shift: 'NON SHIFT' },
  { id: 'log', bagian: 'LOGISTIC', nama: 'Logistic', test: /^logistic/, plan: 1, shift: 'NON SHIFT' },
  { id: 'chief', bagian: 'PLANT', nama: 'Chief Mechanic', test: /chief|(supervisor|spv) maint/, plan: 1, shift: 'NON SHIFT' }, // di Database Manpower jabatan ini bernama Supervisor Maintenance
  { id: 'glm', bagian: 'PLANT', nama: 'GL Maintenance', test: /gl\.? ?(maint|plant)|group leader plant/, plan: 2, shift: '2 SHIFT' },
  { id: 'plant', bagian: 'PLANT', nama: 'Mechanic, Tyreman, Helper Mechanic, Welder', test: /welder|mechanic|mekanik|helper|tyre/, plan: 21, shift: '2 SHIFT' },
  { id: 'spv', bagian: 'PRODUKSI', nama: 'SPV Produksi', test: /supervisor|spv/, plan: 1, shift: 'NON SHIFT', opsional: true }, // tampil otomatis begitu ada orangnya
  { id: 'glp', bagian: 'PRODUKSI', nama: 'GL Produksi', test: /^gl\.? ?prod|group leader prod/, plan: 4, shift: '2 SHIFT' },
  { id: 'dt', bagian: 'PRODUKSI', nama: 'Operator DT', test: /driver dt|operator dt/, plan: 48, shift: '3 SHIFT' },
  { id: 'a2b', bagian: 'PRODUKSI', nama: 'Operator Excavator + Bulldozer', test: /operator he|a2b|excavator|dozer|bulldozer/, plan: 31, shift: '3 SHIFT' },
  { id: 'chk', bagian: 'PRODUKSI', nama: 'Checker', test: /checker/, plan: 3, shift: '3 SHIFT' },
  { id: 'lv', bagian: 'LAIN-LAIN', nama: 'Driver Sarana', test: /sarana|driver (lv|bus)/, plan: 3, shift: '2 SHIFT' }
];
export const adalahMagang = j => /magang/i.test(String(j ?? ''));
const jab = j => String(j ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
export const grupDari = jabatan => { const j = jab(jabatan); return GRUP.find(g => g.test.test(j)) || null; };

// Pengaturan target ATR dan plan manpower per grup disimpan di satu baris Data_Absensi (row_index 1, Tipe 'konfig'), berlaku untuk semua bulan.
export const BARIS_KONFIG = 1;
const planDari = (plan, g) => { const v = Number(plan && plan[g.id]); return Number.isFinite(v) && v >= 0 && plan[g.id] !== '' && plan[g.id] !== null && plan[g.id] !== undefined ? v : g.plan; };
export const POLA_SHIFT = ['NON SHIFT', '2 SHIFT', '3 SHIFT'];
const shiftDari = (shift, g) => (shift && POLA_SHIFT.includes(shift[g.id]) ? shift[g.id] : g.shift);
export const shiftEfektif = (shift, g) => shiftDari(shift, g);
export function bacaKonfig(data) {
  const x = (data || []).find(r => r.module === MOD_ABSENSI && Number(r.row_index) === BARIS_KONFIG && r.data?.Tipe === 'konfig');
  const t = Number(x?.data?.target);
  return { target: Number.isFinite(t) && t > 0 && t <= 1 ? t : TARGET_ATR, plan: (x?.data?.plan && typeof x.data.plan === 'object') ? x.data.plan : {}, shift: (x?.data?.shift && typeof x.data.shift === 'object') ? x.data.shift : {} };
}
export const planEfektif = (plan, g) => planDari(plan, g);

// Departemen grup = departemen anggotanya menurut Data Karyawan (yang terbanyak dulu; bila campur, semuanya ditulis).
export function deptDari(anggota) {
  const c = new Map();
  anggota.forEach(o => { const d = String(o.dept ?? '').trim(); if (d) c.set(d, (c.get(d) || 0) + 1); });
  return [...c.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([d]) => d).join(' / ');
}

export const PEKAN = n => [[1, 7], [8, 14], [15, 21], [22, n]]; // sama dengan file: 1-7, 8-14, 15-21, 22-akhir bulan

const rasio = (list, a, b) => { const c = rekap(list.slice(a - 1, b)); return c.atr; };

/** KPI per grup: ATR per pekan, MTD, target, achievement, plan vs aktual. orang = [{jabatan, hari:[kode...]}] */
export function hitungKpi(orang, n, target = TARGET_ATR, plan = {}, shift = {}) {
  const pekan = PEKAN(n);
  const kelompok = GRUP.map(g => ({ g, anggota: orang.filter(o => grupDari(o.jabatan)?.id === g.id) }));
  const sel = (anggota, a, b) => {
    const agg = Object.fromEntries(KODE.map(k => [k, 0]));
    anggota.forEach(o => o.hari.slice(a - 1, b).forEach(k => { const x = norm(k); if (x) agg[x] += 1; }));
    const total = SEMUA.reduce((s, k) => s + agg[k], 0);
    return total ? HADIR.reduce((s, k) => s + agg[k], 0) / total : null;
  };
  const baris = kelompok.filter(({ g, anggota }) => !g.opsional || anggota.length > 0).map(({ g, anggota }) => {
    const mtd = sel(anggota, 1, n);
    return { id: g.id, bagian: g.bagian, dept: deptDari(anggota), nama: g.nama, shift: shiftDari(shift, g), plan: planDari(plan, g), aktual: anggota.length,
      pekan: pekan.map(([a, b]) => sel(anggota, a, b)), mtd, target, capaian: mtd === null ? null : Math.min(1, mtd / target) };
  });
  const semua = orang.filter(o => o.hari.some(k => norm(k)));
  const mtdAll = sel(semua, 1, n);
  const tanpaGrup = orang.filter(o => !grupDari(o.jabatan));
  return {
    baris, tanpaGrup,
    total: { mtd: mtdAll, target, capaian: mtdAll === null ? null : Math.min(1, mtdAll / target), plan: baris.reduce((s, b) => s + b.plan, 0), aktual: orang.length, pekan: pekan.map(([a, b]) => sel(semua, a, b)) },
    resume: Object.fromEntries([...KODE.map(k => [k, semua.reduce((s, o) => s + o.hari.filter(x => norm(x) === k).length, 0)])])
  };
}

const toDate = v => {
  if (v instanceof Date && !Number.isNaN(v.getTime())) return v;
  if (typeof v === 'number' && v > 30000 && v < 80000) return new Date(Math.round((v - 25569) * 86400000) + 12 * 3600000); // serial Excel
  return null;
};


/**
 * Baca satu lembar (array of arrays, sel tanggal = Date atau serial) menjadi {periode, orang:[{No, Nama, Jabatan, hari:{1:'W',...}}]}.
 * Mencari baris judul "No | Nama | Jabatan", baris tanggal di kolom ke-4 dst, lalu baris orang sampai kolom No tidak lagi angka.
 */
export function bacaLembarAbsensi(grid) {
  const hRow = grid.findIndex(r => r && /^no\.?$/i.test(String(r[0] ?? '').trim()) && /n\s*a\s*m\s*a/i.test(String(r[1] ?? '')));
  if (hRow < 0) throw new Error('Judul kolom "No" dan "Nama" tidak ditemukan. Pastikan ini file absensi harian (format ATR REP).');
  // baris tanggal: baris di bawah judul yang kolom ke-4 (D) berisi tanggal
  let dRow = -1;
  for (let i = hRow + 1; i < Math.min(hRow + 6, grid.length); i += 1) if (toDate(grid[i]?.[3])) { dRow = i; break; }
  if (dRow < 0) throw new Error('Baris tanggal tidak ditemukan di bawah judul kolom.');
  const kolomHari = []; // {col, tgl}
  for (let c = 3; c < (grid[dRow] || []).length; c += 1) { const d = toDate(grid[dRow][c]); if (!d) break; kolomHari.push({ c, d }); }
  if (!kolomHari.length) throw new Error('Kolom tanggal kosong.');
  const first = kolomHari[0].d;
  const periode = periodeKey(first.getFullYear(), first.getMonth() + 1);
  const n = hariDalam(periode);
  const orang = []; let magang = 0;
  let mulai = dRow + 1;
  while (mulai < grid.length && !(typeof grid[mulai]?.[0] === "number" && Number.isInteger(grid[mulai][0]))) mulai += 1; // lewati baris nama hari
  for (let i = mulai; i < grid.length; i += 1) {
    const r = grid[i] || [];
    if (!(typeof r[0] === 'number' && Number.isInteger(r[0]))) break;
    let nama = String(r[1] ?? '').trim();
    if (!nama) continue;
    if (adalahMagang(r[2])) { magang += 1; continue; } // peserta magang tidak dimasukkan
    if (/^(\S ){2,}\S$/.test(nama)) nama = nama.replace(/ /g, ''); // "M i r d a n" -> "Mirdan"
    const hari = {}; let diisi = 0;
    kolomHari.forEach(({ c, d }) => { if (d.getMonth() + 1 !== Number(periode.slice(5))) return; const k = norm(r[c]); if (k) { hari[String(d.getDate())] = k; diisi += 1; } });
    orang.push({ No: r[0], Nama: nama, Jabatan: String(r[2] ?? '').replace(/\s+/g, ' ').trim(), hari, diisi });
  }
  return { periode, hariDalamBulan: n, orang, magang };
}

export const dataBaris = (periode, o) => ({ Periode: periode, No: o.No, Nama: o.Nama, Jabatan: o.Jabatan, ...(o.AMODI ? { AMODI: o.AMODI } : {}), ...o.hari });

// ---- Pencocokan nama absensi -> AMODI di Data Karyawan ----
const token = s => String(s ?? '').toUpperCase().replace(/\([^)]*\)/g, ' ').split(/[^A-Z0-9]+/).filter(Boolean);
const lev1 = (a, b) => {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i += 1;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1);
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : b.slice(i + 1) === a.slice(i);
};
const tokSama = (x, y) => x === y || lev1(x, y) || (x.length === 1 && y.startsWith(x)) || (y.length === 1 && x.startsWith(y)) || (Math.min(x.length, y.length) >= 3 && (x.startsWith(y) || y.startsWith(x)));

/**
 * karyawan = [{nama, jabatan, amodi}]. Mengembalikan fungsi (nama, jabatan) -> {amodi, pasti} atau null.
 * Urutan: nama persis, nama tanpa keterangan dalam kurung, lalu perkiraan (singkatan/typo ringan/awalan nama). Bila lebih dari satu kandidat,
 * dipilih yang grupnya sama dengan jabatan; bila masih ragu, tidak diisi (lebih baik kosong daripada salah).
 */
export function pencocokAmodi(karyawan) {
  const list = karyawan.filter(k => k.amodi).map(k => ({ ...k, t: token(k.nama), key: token(k.nama).join('') }));
  const pilih = (cands, jabatan) => {
    if (cands.length === 1) return cands[0];
    if (!cands.length) return null;
    const g = grupDari(jabatan)?.id; const j = jab(jabatan);
    const sama = cands.filter(c => (g && grupDari(c.jabatan)?.id === g) || jab(c.jabatan) === j);
    return sama.length === 1 ? sama[0] : null;
  };
  return (nama, jabatan) => {
    const t = token(nama); if (!t.length) return null;
    const key = t.join('');
    let c = pilih(list.filter(k => k.key === key), jabatan);
    if (c) return { amodi: c.amodi, nama: c.nama, jabatan: c.jabatan, dept: c.dept, pasti: true };
    const perkiraan = list.filter(k => { const n = Math.min(k.t.length, t.length); if ([...k.t.slice(n), ...t.slice(n)].some(x => x.length > 1)) return false; for (let i = 0; i < n; i += 1) if (!tokSama(k.t[i], t[i])) return false; return true; });
    c = pilih(perkiraan, jabatan);
    return c ? { amodi: c.amodi, nama: c.nama, jabatan: c.jabatan, dept: c.dept, pasti: false } : null;
  };
}

/**
 * Samakan nama hasil baca Excel dengan Data Karyawan dan isi AMODI-nya. Yang tidak cocok dibiarkan apa adanya.
 * Bila dua baris jatuh ke AMODI yang sama, hanya kecocokan nama persis yang dipakai; selain itu keduanya tidak disentuh.
 */
export function samakanNama(orang, cocok) {
  const hasil = orang.map(o => cocok(o.Nama, o.Jabatan));
  const per = new Map();
  hasil.forEach((m, i) => { if (m) per.set(m.amodi, [...(per.get(m.amodi) || []), i]); });
  const ganda = [];
  per.forEach(idx => {
    if (idx.length < 2) return;
    const pasti = idx.filter(i => hasil[i].pasti);
    idx.forEach(i => { if (pasti.length === 1 && pasti[0] === i) return; hasil[i] = null; ganda.push(orang[i].Nama); });
  });
  const diubah = [];
  const baru = orang.map((o, i) => {
    const m = hasil[i]; if (!m) return o;
    const nama = String(m.nama).trim();
    if (nama !== o.Nama) diubah.push({ lama: o.Nama, baru: nama, amodi: m.amodi });
    return { ...o, Nama: nama, AMODI: m.amodi };
  });
  return { orang: baru, diubah, ganda };
}

// ---- Year to date ----
const agregat = (orang, a, b) => {
  const agg = Object.fromEntries(KODE.map(k => [k, 0]));
  orang.forEach(o => o.hari.slice(a - 1, b).forEach(k => { const x = norm(k); if (x) agg[x] += 1; }));
  return agg;
};
const gabung = (x, y) => Object.fromEntries(KODE.map(k => [k, (x[k] || 0) + (y[k] || 0)]));
const ratioAgg = agg => { const total = SEMUA.reduce((s, k) => s + agg[k], 0); return total ? HADIR.reduce((s, k) => s + agg[k], 0) / total : null; };
export const rekapAgg = agg => { const total = SEMUA.reduce((s, k) => s + agg[k], 0); const hadir = HADIR.reduce((s, k) => s + agg[k], 0); return { ...agg, kerja: agg.W + agg.M, hadir, total, atr: total ? hadir / total : null }; };
export const kosongAgg = () => Object.fromEntries(KODE.map(k => [k, 0]));
export const tambahAgg = gabung;

/** bulan = [{periode, n, orang:[{jabatan,hari}]}] urut waktu. KPI per grup: ATR tiap bulan dan YTD (gabungan semua hari semua bulan). */
export function hitungKpiYtd(bulan, target = TARGET_ATR, plan = {}, shift = {}) {
  const baris = GRUP.map(g => {
    let ytd = kosongAgg();
    const perBulan = bulan.map(b => {
      const anggota = b.orang.filter(o => grupDari(o.jabatan)?.id === g.id);
      const agg = agregat(anggota, 1, b.n); ytd = gabung(ytd, agg);
      return { periode: b.periode, atr: ratioAgg(agg), aktual: anggota.length };
    });
    const y = ratioAgg(ytd); const akhir = perBulan.length ? perBulan[perBulan.length - 1].aktual : 0;
    return { id: g.id, bagian: g.bagian, dept: deptDari(bulan.flatMap(b => b.orang.filter(o => grupDari(o.jabatan)?.id === g.id))), nama: g.nama, shift: shiftDari(shift, g), plan: planDari(plan, g), aktual: akhir, bulan: perBulan, ytd: y, target, capaian: y === null ? null : Math.min(1, y / target) };
  });
  const barisAda = baris.filter(b => !GRUP.find(g => g.id === b.id).opsional || b.bulan.some(x => x.aktual > 0));
  let all = kosongAgg();
  const perBulan = bulan.map(b => { const agg = agregat(b.orang, 1, b.n); all = gabung(all, agg); return { periode: b.periode, atr: ratioAgg(agg) }; });
  const y = ratioAgg(all);
  return { baris: barisAda, total: { bulan: perBulan, ytd: y, target, capaian: y === null ? null : Math.min(1, y / target), plan: barisAda.reduce((s, b) => s + b.plan, 0), aktual: bulan.length ? bulan[bulan.length - 1].orang.length : 0 }, resume: all };
}

/**
 * Pemeriksaan sebelum impor: orang yang tidak cocok dengan Data Karyawan (tidak ada AMODI), baris tanpa satu pun kode,
 * nama kembar, dan selisih jumlah orang dibanding bulan sebelumnya. cocok = hasil pencocokAmodi(...).
 */
export function periksaImpor(hasil, cocok, jumlahSebelumnya = 0) {
  const tanpaAmodi = []; const kosong = []; const kembar = []; const lihat = new Set();
  hasil.orang.forEach(o => {
    if (!cocok(o.Nama, o.Jabatan)) tanpaAmodi.push(o.Nama);
    if (!o.diisi) kosong.push(o.Nama);
    const k = `${nk(o.Nama)}|${nk(o.Jabatan)}`;
    if (lihat.has(k)) kembar.push(o.Nama); else lihat.add(k);
  });
  const selisih = jumlahSebelumnya ? hasil.orang.length - jumlahSebelumnya : 0;
  const turunBanyak = jumlahSebelumnya > 0 && hasil.orang.length < jumlahSebelumnya * 0.7;
  return { tanpaAmodi, kosong, kembar, selisih, turunBanyak };
}
