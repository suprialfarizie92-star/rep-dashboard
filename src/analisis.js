import { hitungPengingat } from './pengingat.js';
import { computeTraining, groupsOf } from './training.js';
import { DEPT, isResigned, norm, resignedChecker, today, toDate, val } from './utils.js';

const TERTUTUP = /closed|close|selesai|done|complete|tuntas|sudah/i;
const potong = (s, n = 80) => { const t = String(s ?? '').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
const geser = (t, hari) => new Date(t.getFullYear(), t.getMonth(), t.getDate() + hari);

/**
 * Semua tanggal jatuh tempo dalam satu daftar: lisensi, kontrak, kompetensi, kendaraan dan unit,
 * serta PICA, MOM KKP, dan temuan SMKP yang belum ditutup.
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
