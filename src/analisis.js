import { hitungPengingat } from './pengingat.js';
import { computeTraining, groupsOf } from './training.js';
import { DEPT, isResigned, norm, resignedChecker, today, toDate, val } from './utils.js';
import { MOD_ABSENSI, adalahMagang, bacaKonfig, grupDari, hariDalam, hariList, hitungKpi, nk, pencocokAmodi, rekap } from './absensi.js';

const TERTUTUP = /closed|close|selesai|done|complete|tuntas|sudah/i;
const potong = (s, n = 80) => { const t = String(s ?? '').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
const geser = (t, hari) => new Date(t.getFullYear(), t.getMonth(), t.getDate() + hari);

/**
 * Semua tanggal jatuh tempo dalam satu daftar: lisensi, kontrak, kompetensi, kendaraan dan unit,
 * serta PICA, MOM KKP, dan temuan SMKP yang belum ditutup, ditambah masa berlaku SP yang masih aktif (bila akun boleh membaca data pembinaan).
 * Hasil: [{tgl:Date, left, jenis, nama, detail, menu}]
 */
export function kumpulJatuhTempo(data) {
  const t = today(); const out = [];
  const label = { Lisensi: 'Lisensi', Kontrak: 'Kontrak', Kompetensi: 'Kompetensi', Kendaraan: 'Kendaraan & unit' };
  hitungPengingat(data || [], 3650).grup.forEach(g => g.items.forEach(i => out.push({ tgl: geser(t, i.left), left: i.left, jenis: label[g.key] || g.judul, nama: i.nama, detail: i.detail, menu: g.menu })));
  [['Data_PICA', 'PICA', 'Permasalahan', 'PIC', 'Status', 'Data_PICA'], ['SHE_MOM', 'MOM KKP', 'Problem', 'PIC', 'Remark', 'Laporan'], ['SMKP_Temuan', 'Temuan SMKP', 'Catatan Temuan', 'PIC 1', 'Status', 'SMKP_Elemen']].forEach(([m, jenis, judul, pic, status, menu]) => {
    (data || []).filter(x => x.module === m).forEach(x => {
      const r = x.data || {};
      if (TERTUTUP.test(String(val(r, status) ?? ''))) return;
      const d = toDate(val(r, 'Due Date')); if (!d) return;
      const tgl = new Date(d.getFullYear(), d.getMonth(), d.getDate());
      out.push({ tgl, left: Math.round((tgl - t) / 86400000), jenis, nama: potong(val(r, judul) || '—', 70), detail: val(r, pic) ? `PIC ${val(r, pic)}` : 'Belum ditutup', menu });
    });
  });
  // Masa berlaku SP / surat teguran yang masih aktif (yang sudah lewat tidak ditampilkan, karena itu bukan tunggakan).
  (data || []).filter(x => x.module === 'REKAP_SP').forEach(x => {
    const r = x.data || {};
    if (/expired|selesai|batal|dicabut/i.test(String(val(r, 'STATUS') ?? ''))) return;
    const d = toDate(val(r, 'MASA BERLAKU')); if (!d) return;
    const tgl = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const left = Math.round((tgl - t) / 86400000); if (left < 0) return;
    const jenis = String(val(r, 'JENIS PEMBINAAN') ?? '').trim() || 'Pembinaan';
    out.push({ tgl, left, jenis: 'SP berakhir', nama: String(val(r, 'NAMA', 'Nama') ?? '—').trim(), detail: `${jenis} berakhir${val(r, 'JABATAN') ? ` · ${val(r, 'JABATAN')}` : ''}`, menu: 'REKAP_SP' });
  });
  return out.sort((a, b) => a.tgl - b.tgl);
}

/** Turnover satu tahun dari Data_Resign. */
export function analisisTurnover(data, tahun) {
  const rows = (data || []).filter(x => x.module === 'Data_Resign').map(x => x.data || {});
  const tahunList = [...new Set(rows.map(r => toDate(val(r, 'Tanggal Resign'))).filter(Boolean).map(d => d.getFullYear()))].sort((a, b) => b - a);
  const ada = rows.filter(r => { const d = toDate(val(r, 'Tanggal Resign')); return d && d.getFullYear() === tahun; });
  const perBulan = Array(12).fill(0); const perJenis = {}; const perDept = {}; const alasan = {}; let masa = 0; let nMasa = 0;
  ada.forEach(r => {
    const d = toDate(val(r, 'Tanggal Resign')); perBulan[d.getMonth()] += 1;
    const j = String(val(r, 'Jenis') ?? '').trim() || 'Tidak dicatat'; perJenis[j] = (perJenis[j] || 0) + 1;
    const dp = String(val(r, ...DEPT) ?? '').trim() || 'Tidak dicatat'; perDept[dp] = (perDept[dp] || 0) + 1;
    const k = String(val(r, 'Keterangan') ?? '').trim(); if (k) alasan[k] = (alasan[k] || 0) + 1;
    const m = toDate(val(r, 'Tanggal Masuk'));
    if (m) { const bln = (d.getFullYear() - m.getFullYear()) * 12 + d.getMonth() - m.getMonth(); if (bln >= 0) { masa += bln; nMasa += 1; } }
  });
  const aktif = (data || []).filter(x => x.module === 'Data_Karyawan' && !isResigned(x.data || {})).length;
  const rata = aktif ? aktif + ada.length / 2 : 0; // perkiraan rata-rata jumlah karyawan sepanjang tahun
  return {
    tahunList, total: ada.length, perBulan, perJenis: Object.entries(perJenis).sort((a, b) => b[1] - a[1]), perDept: Object.entries(perDept).sort((a, b) => b[1] - a[1]),
    alasan: Object.entries(alasan).sort((a, b) => b[1] - a[1]).slice(0, 8), masaRata: nMasa ? masa / nMasa : null, aktif, tingkat: rata ? ada.length / rata : null
  };
}

/** Kepatuhan training per departemen dan kategori (aktual terhadap plan di TNA). */
export function kepatuhanTraining(data) {
  const gone = resignedChecker(data || []);
  const depts = [...new Set((data || []).filter(x => x.module === 'TNA_Plan').map(x => x.data || {}).filter(r => !gone(r)).map(r => String(val(r, ...DEPT) ?? '').trim()).filter(Boolean))].sort();
  const kategori = groupsOf(data || []).map(g => g[0]);
  const hitung = (inDept) => {
    const c = computeTraining(data || [], inDept); const perKat = {};
    c.items.forEach(i => { const e = perKat[i.cat] || (perKat[i.cat] = { plan: 0, aktual: 0 }); e.plan += i.plan; e.aktual += i.aktual; });
    return { plan: c.totalPlan, aktual: c.totalDone, rate: c.totalPlan ? c.totalDone / c.totalPlan : null, perKat, sisaOrang: c.pendingPeople };
  };
  const baris = depts.map(d => ({ nama: d, ...hitung(r => norm(val(r, ...DEPT)) === norm(d)) }));
  const total = hitung(() => true);
  return { baris, total, kategori: kategori.filter(k => baris.some(b => b.perKat[k]) || total.perKat[k]) };
}

/**
 * Pemeriksaan kualitas data. Hasil: [{kode, judul, saran, items:[{nama, detail, row?}]}], hanya yang ada temuannya.
 * row = baris Data_Karyawan (bisa dibuka ke profil lengkap).
 */
export function cekKualitas(data) {
  const semua = data || [];
  const t = today();
  const karyawan = semua.filter(x => x.module === 'Data_Karyawan').map(x => {
    const d = x.data || {};
    return { x, d, resign: isResigned(d), nama: String(val(d, 'Nama', 'NAMA') ?? '').trim(), amodi: String(val(d, 'AMODI', 'Amodi') ?? '').trim(), jabatan: String(val(d, 'Jabatan') ?? '').trim(), dept: String(val(d, ...DEPT) ?? '').trim() };
  });
  const aktif = karyawan.filter(k => !k.resign);
  const isu = [];
  const tambah = (kode, judul, saran, items) => { if (items.length) isu.push({ kode, judul, saran, items }); };
  const baris = (k, detail) => ({ nama: k.nama || '(tanpa nama)', detail, row: k.x });

  tambah('amodi-kosong', 'AMODI kosong', 'Isi AMODI di Data Karyawan. Tanpa AMODI, pencocokan ke absensi, dokumen, dan ATR bisa meleset.', aktif.filter(k => !k.amodi).map(k => baris(k, k.jabatan || 'Jabatan kosong')));
  const hitungAmodi = new Map(); aktif.filter(k => k.amodi).forEach(k => hitungAmodi.set(k.amodi.toLowerCase(), (hitungAmodi.get(k.amodi.toLowerCase()) || 0) + 1));
  tambah('amodi-ganda', 'AMODI dipakai lebih dari satu orang', 'Satu AMODI seharusnya milik satu orang. Periksa salah ketik atau data ganda.', aktif.filter(k => k.amodi && hitungAmodi.get(k.amodi.toLowerCase()) > 1).map(k => baris(k, `AMODI ${k.amodi}`)));
  tambah('jabatan-kosong', 'Jabatan kosong', 'Isi jabatan supaya masuk ke grup KPI absensi.', aktif.filter(k => !k.jabatan).map(k => baris(k, k.amodi || 'Tanpa AMODI')));
  tambah('jabatan-tanpa-grup', 'Jabatan belum punya grup KPI absensi', 'Orang ini tidak masuk grup mana pun di KPI per grup (tetap dihitung di total). Tambahkan jabatannya ke daftar grup bila perlu.', aktif.filter(k => k.jabatan && !adalahMagang(k.jabatan) && !grupDari(k.jabatan)).map(k => baris(k, k.jabatan)));
  tambah('dept-kosong', 'Departemen kosong', 'Isi departemen supaya muncul benar di KPI dan filter.', aktif.filter(k => !k.dept).map(k => baris(k, k.jabatan || '—')));
  tambah('tanggal', 'Tanggal tidak masuk akal', 'Akhir kontrak sebelum awal kontrak, atau tanggal masuk di masa depan.', aktif.flatMap(k => {
    const out = []; const awal = toDate(val(k.d, 'Awal Kontrak')); const akhir = toDate(val(k.d, 'Akhir Kontrak')); const masuk = toDate(val(k.d, 'Tanggal Masuk', 'Join Date'));
    if (awal && akhir && akhir < awal) out.push(baris(k, 'Akhir kontrak lebih awal dari awal kontrak'));
    if (masuk && masuk > t) out.push(baris(k, 'Tanggal masuk di masa depan'));
    return out;
  }));

  // ATR yang tersimpan sebagai teks, misalnya "96,77%". Masih terbaca, tapi lebih rapi bila berupa angka.
  const bulan = ['JAN', 'FEB', 'MAR', 'APR', 'MEI', 'JUN', 'JUL', 'AGU', 'SEP', 'OKT', 'NOV', 'DES'];
  const atr = [];
  semua.filter(x => x.module === 'Data_ATR').forEach(x => {
    const d = x.data || {}; const kunci = Object.keys(d).filter(k => bulan.includes(k.trim().toUpperCase()) || k.trim().toUpperCase() === 'YTD');
    kunci.forEach(k => { if (typeof d[k] === 'string' && d[k].trim() !== '') atr.push({ nama: String(val(d, 'Nama', 'NAMA') ?? '—'), detail: `${k}: ${d[k]}` }); });
  });
  tambah('atr-teks', 'Nilai ATR tersimpan sebagai teks', 'Ganti menjadi angka (mis. 0,9677) lewat "Update ATR bulanan" atau kirim ulang dari Absensi.', atr);

  // Karyawan aktif yang tidak ada di absensi periode terbaru.
  const absensi = semua.filter(x => x.module === 'Data_Absensi' && x.data?.Periode && x.data?.Tipe !== 'konfig');
  if (absensi.length) {
    const periode = absensi.map(x => x.data.Periode).sort().pop();
    const cocok = pencocokAmodi(karyawan.map(k => ({ nama: k.nama, jabatan: k.jabatan, dept: k.dept, amodi: k.amodi })));
    const ada = new Set();
    absensi.filter(x => x.data.Periode === periode && !adalahMagang(x.data.Jabatan)).forEach(x => {
      const manual = String(x.data.AMODI ?? '').trim(); const m = manual ? { amodi: manual } : cocok(String(x.data.Nama ?? ''), String(x.data.Jabatan ?? ''));
      if (m?.amodi) ada.add(m.amodi.toLowerCase());
    });
    tambah('tanpa-absensi', `Karyawan aktif yang tidak ada di absensi ${periode}`, 'Mungkin karyawan baru setelah file absensi dibuat, atau namanya tidak terbaca cocok. Tambahkan lewat tombol "Orang" di Absensi.', aktif.filter(k => k.amodi && !adalahMagang(k.jabatan) && !ada.has(k.amodi.toLowerCase())).map(k => baris(k, k.jabatan || '—')));
  }
  return isu;
}

/** File kalender (.ics) berisi acara sehari penuh untuk tiap jatuh tempo. Bisa diimpor ke Google Calendar atau kalender HP. */
export function buatIcs(items) {
  const pad = n => String(n).padStart(2, '0');
  const ymd = d => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
  const esc = t => String(t ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  const lipat = baris => { const out = []; let b = baris; while (b.length > 70) { out.push(b.slice(0, 70)); b = ` ${b.slice(70)}`; } out.push(b); return out.join('\r\n'); };
  const now = new Date(); const stamp = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}Z`;
  const baris = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//REP Dashboard//Jatuh Tempo//ID', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Jatuh tempo REP'];
  items.forEach((x, i) => {
    const akhir = new Date(x.tgl.getFullYear(), x.tgl.getMonth(), x.tgl.getDate() + 1);
    baris.push('BEGIN:VEVENT', `UID:${ymd(x.tgl)}-${i}-${esc(x.jenis).replace(/[^A-Za-z0-9]/g, '')}@rep-dashboard`, `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${ymd(x.tgl)}`, `DTEND;VALUE=DATE:${ymd(akhir)}`,
      lipat(`SUMMARY:${esc(`[${x.jenis}] ${x.nama}`)}`), lipat(`DESCRIPTION:${esc(x.detail || '')}`),
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Jatuh tempo besok', 'TRIGGER:-P1D', 'END:VALARM', 'END:VEVENT');
  });
  baris.push('END:VCALENDAR');
  return baris.join('\r\n');
}

/** ATR (MTD) tiap grup KPI per bulan, dari Data_Absensi. Hasil: {periodes, target, grup:[{id,nama,nilai:[..]}], total:[..]} */
export function trenAtrGrup(data) {
  const semua = data || [];
  const baris = semua.filter(x => x.module === MOD_ABSENSI && x.data?.Periode && x.data?.Tipe !== 'konfig');
  const periodes = [...new Set(baris.map(x => x.data.Periode))].sort();
  const konfig = bacaKonfig(semua);
  const kary = semua.filter(x => x.module === 'Data_Karyawan').map(x => { const d = x.data || {}; return { nama: String(val(d, 'Nama', 'NAMA') ?? '').trim(), jabatan: String(val(d, 'Jabatan') ?? '').trim(), dept: String(val(d, ...DEPT) ?? '').trim(), amodi: String(val(d, 'AMODI', 'Amodi') ?? '').trim() }; });
  const cocok = pencocokAmodi(kary); const perAmodi = new Map(kary.filter(k => k.amodi).map(k => [k.amodi.toLowerCase(), k]));
  const grup = new Map(); const total = [];
  periodes.forEach((p, pi) => {
    const n = hariDalam(p);
    const orang = baris.filter(x => x.data.Periode === p && !adalahMagang(x.data.Jabatan)).map(x => {
      const manual = String(x.data.AMODI ?? '').trim(); const m = manual ? perAmodi.get(manual.toLowerCase()) : cocok(String(x.data.Nama ?? ''), String(x.data.Jabatan ?? ''));
      return { jabatan: m?.jabatan || String(x.data.Jabatan ?? ''), hari: hariList(x.data, n) };
    });
    const k = hitungKpi(orang, n, konfig.target, konfig.plan, konfig.shift);
    k.baris.forEach(b => { if (!grup.has(b.id)) grup.set(b.id, { id: b.id, nama: b.nama, nilai: Array(periodes.length).fill(null) }); grup.get(b.id).nilai[pi] = b.mtd; });
    total.push(k.total.mtd);
  });
  return { periodes, target: konfig.target, grup: [...grup.values()], total };
}

const SUMBER_TL = [
  { m: 'Data_PICA', jenis: 'PICA', judul: 'Permasalahan', pic: ['PIC'], status: 'Status', tutup: 'Closed', menu: 'Data_PICA' },
  { m: 'SHE_MOM', jenis: 'MOM KKP', judul: 'Problem', pic: ['PIC'], status: 'Remark', tutup: 'Closed', menu: 'Laporan' },
  { m: 'SMKP_Temuan', jenis: 'Temuan SMKP', judul: 'Catatan Temuan', pic: ['PIC 1', 'PIC 2', 'PIC 3'], status: 'Status', tutup: 'Selesai', menu: 'SMKP_Elemen' }
];
export const pisahPic = s => [...new Set(String(s ?? '').split(/[,/&;+]|\bdan\b/i).map(x => x.trim()).filter(Boolean))];

/**
 * Semua tindak lanjut yang belum ditutup (PICA, MOM KKP, temuan SMKP) dikelompokkan per PIC.
 * Satu item dengan beberapa PIC muncul di tiap PIC. Hasil: [{pic, total, terlewat, items:[...]}], terlewat terbanyak dulu.
 */
export function tindakLanjutPic(data) {
  const t = today(); const grup = new Map(); const unik = new Set();
  SUMBER_TL.forEach(s => (data || []).filter(x => x.module === s.m).forEach(x => {
    const r = x.data || {};
    if (TERTUTUP.test(String(val(r, s.status) ?? ''))) return;
    const d = toDate(val(r, 'Due Date'));
    const tgl = d ? new Date(d.getFullYear(), d.getMonth(), d.getDate()) : null;
    const item = { id: `${s.m}|${x.row_index}`, modul: s.m, row_index: x.row_index, jenis: s.jenis, judul: potong(val(r, s.judul) || '—', 110), tgl, left: tgl ? Math.round((tgl - t) / 86400000) : null, status: String(val(r, s.status) ?? '').trim() || 'Belum', tutup: s.tutup, kolomStatus: s.status, menu: s.menu, rec: r };
    const nama = [...new Set(s.pic.flatMap(k => pisahPic(val(r, k))))];
    unik.add(item.id);
    (nama.length ? nama : ['Tanpa PIC']).forEach(n => {
      const key = norm(n); const g = grup.get(key) || { pic: n, items: [] };
      g.items.push(item); grup.set(key, g);
    });
  }));
  const hasil = [...grup.values()].map(g => {
    g.items.sort((a, b) => (a.left === null) - (b.left === null) || (a.left ?? 0) - (b.left ?? 0));
    return { pic: g.pic, total: g.items.length, terlewat: g.items.filter(i => i.left !== null && i.left < 0).length, items: g.items };
  }).sort((a, b) => b.terlewat - a.terlewat || b.total - a.total || a.pic.localeCompare(b.pic));
  return { grup: hasil, totalItem: unik.size, totalTerlewat: [...grup.values()].reduce((s, g) => { g.items.forEach(i => { if (i.left !== null && i.left < 0) s.add(i.id); }); return s; }, new Set()).size };
}

/** Ringkasan satu halaman untuk Site Manager: ATR bulan terakhir, manpower, jatuh tempo, tindak lanjut, turnover, training. */
export function ringkasanBulanan(data) {
  const semua = data || [];
  const t = today();
  const baris = semua.filter(x => x.module === MOD_ABSENSI && x.data?.Periode && x.data?.Tipe !== 'konfig');
  const periodes = [...new Set(baris.map(x => x.data.Periode))].sort();
  const periode = periodes[periodes.length - 1] || null;
  const konfig = bacaKonfig(semua);
  let atr = null;
  if (periode) {
    const kary = semua.filter(x => x.module === 'Data_Karyawan').map(x => { const d = x.data || {}; return { nama: String(val(d, 'Nama', 'NAMA') ?? '').trim(), jabatan: String(val(d, 'Jabatan') ?? '').trim(), dept: String(val(d, ...DEPT) ?? '').trim(), amodi: String(val(d, 'AMODI', 'Amodi') ?? '').trim() }; });
    const cocok = pencocokAmodi(kary); const perAmodi = new Map(kary.filter(k => k.amodi).map(k => [k.amodi.toLowerCase(), k]));
    const n = hariDalam(periode);
    const orang = baris.filter(x => x.data.Periode === periode && !adalahMagang(x.data.Jabatan)).map(x => {
      const manual = String(x.data.AMODI ?? '').trim(); const m = manual ? perAmodi.get(manual.toLowerCase()) : cocok(String(x.data.Nama ?? ''), String(x.data.Jabatan ?? ''));
      return { jabatan: m?.jabatan || String(x.data.Jabatan ?? ''), hari: hariList(x.data, n) };
    });
    const k = hitungKpi(orang, n, konfig.target, konfig.plan, konfig.shift);
    atr = { periode, target: konfig.target, mtd: k.total.mtd, plan: k.total.plan, aktual: k.total.aktual, grup: k.baris.map(b => ({ nama: b.nama, plan: b.plan, aktual: b.aktual, mtd: b.mtd })), dibawahTarget: k.baris.filter(b => b.mtd !== null && b.mtd < konfig.target).map(b => b.nama) };
  }
  const jt = kumpulJatuhTempo(semua);
  const hitungJenis = (jenis, a, b) => jt.filter(x => x.jenis === jenis && x.left >= a && x.left <= b).length;
  const jatuhTempo = {
    kontrak30: jt.filter(x => x.jenis === 'Kontrak' && x.left >= 0 && x.left <= 30),
    lisensi30: hitungJenis('Lisensi', 0, 30), kompetensi30: hitungJenis('Kompetensi', 0, 30), kendaraan30: hitungJenis('Kendaraan & unit', 0, 30),
    terlewat: jt.filter(x => x.left < 0 && x.left >= -60).length
  };
  const tl = tindakLanjutPic(semua);
  const turn = analisisTurnover(semua, t.getFullYear());
  const tr = kepatuhanTraining(semua);
  const picTerlewat = tl.grup.filter(g => g.terlewat > 0 && g.pic !== 'Tanpa PIC').slice(0, 5).map(g => ({ pic: g.pic, terlewat: g.terlewat }));
  return { periode, atr, aktif: turn.aktif, jatuhTempo, tindak: { terbuka: tl.totalItem, terlewat: tl.totalTerlewat, picTerlewat }, turnover: { tahun: t.getFullYear(), total: turn.total, tingkat: turn.tingkat }, training: tr.total.plan ? { plan: tr.total.plan, aktual: tr.total.aktual, rate: tr.total.rate } : null, tanggal: t };
}

/**
 * Karyawan yang perlu perhatian dari absensi: alpa pada bulan terakhir, ATR pribadi rendah, alpa berulang dalam 3 bulan,
 * atau izin dan sakit yang banyak. Hasil: {periode, items:[{nama, jabatan, alpa, sakit, izin, atr, bulanAlpa, flags, skor, row}]}.
 */
export function perluPerhatian(data, { minAlpa = 2, batasAtr = 0.9, minIzinSakit = 6 } = {}) {
  const semua = data || [];
  const baris = semua.filter(x => x.module === MOD_ABSENSI && x.data?.Periode && x.data?.Tipe !== 'konfig' && !adalahMagang(x.data.Jabatan));
  const periodes = [...new Set(baris.map(x => x.data.Periode))].sort();
  if (!periodes.length) return { periode: null, items: [] };
  const periode = periodes[periodes.length - 1];
  const riwayat = periodes.slice(-3);
  const kary = semua.filter(x => x.module === 'Data_Karyawan').map(x => {
    const d = x.data || {};
    return { x, resign: isResigned(d), nama: String(val(d, 'Nama', 'NAMA') ?? '').trim(), jabatan: String(val(d, 'Jabatan') ?? '').trim(), dept: String(val(d, ...DEPT) ?? '').trim(), amodi: String(val(d, 'AMODI', 'Amodi') ?? '').trim() };
  });
  const cocok = pencocokAmodi(kary); const perAmodi = new Map(kary.filter(k => k.amodi).map(k => [k.amodi.toLowerCase(), k]));
  const kenal = r => {
    const manual = String(r.AMODI ?? '').trim();
    const m = manual ? { amodi: manual } : cocok(String(r.Nama ?? ''), String(r.Jabatan ?? ''));
    const k = m?.amodi ? perAmodi.get(String(m.amodi).toLowerCase()) : null;
    return { k, kunci: m?.amodi ? String(m.amodi).toLowerCase() : `n:${nk(r.Nama)}` };
  };
  const alpaPer = new Map(); // kunci -> jumlah bulan (dari 3 terakhir) yang ada alpa
  riwayat.forEach(p => baris.filter(x => x.data.Periode === p).forEach(x => {
    const { kunci } = kenal(x.data);
    if (rekap(hariList(x.data, hariDalam(p))).A > 0) alpaPer.set(kunci, (alpaPer.get(kunci) || 0) + 1);
  }));
  const items = [];
  baris.filter(x => x.data.Periode === periode).forEach(x => {
    const { k, kunci } = kenal(x.data);
    if (k && k.resign) return;
    const r = rekap(hariList(x.data, hariDalam(periode)));
    const izin = r.P1 + r.P2 + r.P3; const sakit = r.S + r.SC; const bulanAlpa = alpaPer.get(kunci) || 0;
    const flags = [];
    if (r.A >= minAlpa) flags.push(`Alpa ${r.A} hari`);
    if (r.atr !== null && r.atr < batasAtr) flags.push(`ATR ${(r.atr * 100).toFixed(1)}%`);
    if (bulanAlpa >= 2) flags.push(`Alpa di ${bulanAlpa} dari ${riwayat.length} bulan terakhir`);
    if (izin + sakit >= minIzinSakit) flags.push(`Izin/sakit ${izin + sakit} hari`);
    if (!flags.length) return;
    const skor = r.A * 3 + izin + sakit + (r.atr !== null && r.atr < batasAtr ? Math.round((batasAtr - r.atr) * 100) : 0) + (bulanAlpa >= 2 ? 5 : 0);
    items.push({ nama: String(x.data.Nama ?? '—'), jabatan: k?.jabatan || String(x.data.Jabatan ?? ''), alpa: r.A, sakit, izin, atr: r.atr, bulanAlpa, flags, skor, row: k ? k.x : null });
  });
  items.sort((a, b) => b.skor - a.skor || a.nama.localeCompare(b.nama));
  return { periode, items, batasAtr, minAlpa };
}
