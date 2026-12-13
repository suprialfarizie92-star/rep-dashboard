// SPIP (Sarana, Prasarana, Instalasi dan Peralatan Pertambangan). Satu baris 'Data_SPIP' = satu butir.
// Isi: { Kelompok, Daftar, Nama, Spesifikasi, Merek, Kode, Lokasi, SOP, Tahun, Form, Frekuensi, Terakhir, Expired,
//        Inspeksi, Perawatan, TTPYB, Kajian, Criticality, Foto:[tautan], Dokumen:[tautan] }. Tanggal disimpan 'YYYY-MM-DD'.
export const MOD_SPIP = 'Data_SPIP';
export const BATAS_SEGERA = 90;
// [kunci, label, jenis, kolom di Excel (huruf)]
export const KOLOM = [
  ['Daftar', 'Daftar SPIP', 'text', 'B'], ['Nama', 'Nama SPIP', 'text', 'C'], ['Spesifikasi', 'Spesifikasi', 'text', 'D'], ['Merek', 'Merek', 'text', 'E'],
  ['Kode', 'Kode alat', 'text', 'F'], ['Lokasi', 'Lokasi', 'text', 'H'], ['SOP', 'Nomor SOP/Dok', 'text', 'I'], ['Tahun', 'Tahun pengadaan', 'text', 'J'],
  ['Form', 'Form kelayakan (commissioning)', 'text', 'K'], ['Frekuensi', 'Frekuensi sertifikasi/kalibrasi', 'text', 'L'],
  ['Terakhir', 'Sertifikasi/kalibrasi terakhir', 'date', 'M'], ['Expired', 'Expired', 'date', 'N'], ['Inspeksi', 'Inspeksi/pengecekan (frekuensi)', 'text', 'O'],
  ['Perawatan', 'Perawatan/maintenance', 'text', 'P'], ['TTPYB', 'TTPYB', 'text', 'Q'], ['Kajian', 'Kajian teknis keselamatan', 'text', 'R'], ['Criticality', 'Criticality', 'text', 'S']
];
export const daftarSpip = data => (data || []).filter(r => r.module === MOD_SPIP).map(r => ({ ...(r.data || {}), row_index: r.row_index })).sort((a, b) => a.row_index - b.row_index);

const DAY = 86400000;
const hariIni = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
export const isoValid = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
export function sisaHari(iso, t = hariIni()) {
  if (!isoValid(iso)) return null;
  const [y, m, d] = iso.split('-').map(Number);
  return Math.round((new Date(y, m - 1, d) - t) / DAY);
}
/** 'expired' (sudah lewat), 'segera' (<= 90 hari), 'aman', 'tanpa' (tidak ada tanggal expired). */
export function statusSpip(r, t) {
  const s = sisaHari(r.Expired, t);
  if (s == null) return 'tanpa';
  return s < 0 ? 'expired' : s <= BATAS_SEGERA ? 'segera' : 'aman';
}
export const labelSisa = s => (s == null ? '' : s < 0 ? `Lewat ${-s} hari` : s === 0 ? 'Hari ini' : `${s} hari lagi`);

const serialKeIso = n => { const d = new Date(Date.UTC(1899, 11, 30) + Math.round(n) * DAY); return d.toISOString().slice(0, 10); };
const teks = v => (v == null ? '' : String(v).trim());
/**
 * Ubah isi sheet (array of array, baris Excel 1 = indeks 0, tanggal sebagai nomor seri) menjadi daftar butir.
 * Baris judul kelompok = kolom A berisi teks dan kolom lain kosong. Kolom G (kosong di file asli) diabaikan.
 */
export function bacaSpip(aoa) {
  const hasil = []; let kel = '';
  aoa.forEach((row, i) => {
    if (i < 4) return; // baris 1-4: judul dan kepala tabel
    const a = row[0];
    const lain = row.slice(1, 19).some(x => teks(x) !== '');
    if (typeof a === 'string' && a.trim() && !a.trim().startsWith('=') && !lain) { kel = a.trim(); return; }
    if (!lain) return;
    const o = { Kelompok: kel || 'Lainnya' };
    KOLOM.forEach(([k, , jenis, huruf]) => {
      const idx = huruf.charCodeAt(0) - 65; const v = row[idx];
      if (jenis === 'date') o[k] = typeof v === 'number' && v > 20000 ? serialKeIso(v) : teks(v);
      else if (typeof v === 'number') o[k] = Number.isInteger(v) ? String(v) : String(v);
      else o[k] = teks(v);
    });
    o.Foto = []; o.Dokumen = [];
    hasil.push(o);
  });
  return hasil;
}
export const kunciButir = r => `${teks(r.Kelompok)}|${teks(r.Kode)}|${teks(r.Nama)}|${teks(r.Spesifikasi)}`.toLowerCase();

// ---- Sarana Pertambangan: tanggal terakhir & expired diambil dari data komisioning di menu Unit ----
// Masa berlaku LV & Bus 6 bulan: tanggal komisioning = expired dikurangi 6 bulan (akhir bulan tetap akhir bulan).
const kurang6Bulan = iso => {
  if (!isoValid(iso)) return '';
  const [y, m, d] = iso.split('-').map(Number);
  const akhir = d === new Date(y, m, 0).getDate();
  const t = new Date(y, m - 1 - 6, 1); const ty = t.getFullYear(); const tm = t.getMonth();
  const hMax = new Date(ty, tm + 1, 0).getDate();
  const hd = akhir ? hMax : Math.min(d, hMax);
  return `${ty}-${String(tm + 1).padStart(2, '0')}-${String(hd).padStart(2, '0')}`;
};
export const KEL_UNIT = 'sarana pertambangan';
const noCN = s => { const m = String(s || '').match(/REP\s*0*(\d+)/i); return m ? Number(m[1]) : null; };
/**
 * Untuk butir kelompok Sarana Pertambangan yang kodenya cocok dengan CN unit (mis. LD-REP 105 = REP 105):
 *  - Data_Unit  : Terakhir = Komisioning, Expired = Masa Berlaku
 *  - Data_LV & Bus : Expired = 'Komisioning (Masa Berlaku)'; Terakhir = Expired dikurangi 6 bulan.
 * Butir tanpa pasangan (mis. kompresor, welding) tetap memakai isi SPIP sendiri. Hasil diberi tanda dariUnit.
 */
export function terapkanUnit(daftar, data) {
  const peta = new Map();
  (data || []).forEach(x => {
    const r = x.data || {};
    if (x.module === 'Data_Unit') { const n = noCN(r['CN Unit']); if (n != null) peta.set(n, { sumber: 'Unit', Terakhir: isoValid(r.Komisioning) ? r.Komisioning : '', Expired: isoValid(r['Masa Berlaku']) ? r['Masa Berlaku'] : '', Ket: r.Keterangan || '', off: /off\s*hire/i.test(String(r.Keterangan || '')) }); }
  });
  (data || []).forEach(x => {
    const r = x.data || {};
    if (x.module === 'Data_LV & Bus') { const n = noCN(r.CN); if (n != null && !peta.has(n)) { const e = r['Komisioning (Masa Berlaku)']; peta.set(n, { sumber: 'LV & Bus', Terakhir: kurang6Bulan(e), Expired: isoValid(e) ? e : '', Ket: r.Keterangan || '', off: false }); } }
  });
  return daftar.map(r => {
    if (String(r.Kelompok || '').trim().toLowerCase() !== KEL_UNIT) return r;
    const n = noCN(r.Kode); const u = n == null ? null : peta.get(n);
    if (!u) return r;
    return { ...r, Terakhir: u.Terakhir, Expired: u.Expired, dariUnit: u.sumber, ketUnit: u.Ket, offHire: u.off };
  });
}
