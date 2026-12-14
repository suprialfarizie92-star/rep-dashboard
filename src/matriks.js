import { LICENSE_TYPES, isLicense, isResigned, norm, toDate, val } from './utils.js';

// Matriks kompetensi: daftar lisensi/kompetensi WAJIB per jabatan, lalu dicek ke tiap karyawan aktif.
// Aturan disimpan di app_data modul 'Matriks_Kompetensi', satu baris per jabatan: { Jabatan, Wajib: "Simper; HighRisk; ..." }.
export const MOD_MATRIKS = 'Matriks_Kompetensi';

const kunciTipe = v => String(v ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const pisah = s => String(s ?? '').split(/[;\n]/).map(x => x.trim()).filter(Boolean);

/** Aturan per jabatan, urut nama jabatan. */
export function bacaMatriks(data) {
  return data.filter(x => x.module === MOD_MATRIKS).map(x => ({
    rowIndex: x.row_index,
    jabatan: String(val(x.data || {}, 'Jabatan') ?? '').trim(),
    wajib: pisah(val(x.data || {}, 'Wajib'))
  })).filter(a => a.jabatan).sort((a, b) => a.jabatan.localeCompare(b.jabatan, 'id'));
}

/** Pilihan isian wajib: enam lisensi + semua nama kompetensi yang pernah dicatat. */
export function pilihanKompetensi(data) {
  const set = new Map(Object.values(LICENSE_TYPES).map(l => [norm(l), l]));
  data.forEach(x => {
    if (x.module !== 'Data_Kompetensi') return;
    const r = x.data || {};
    if (isLicense(r)) return;
    const k = String(val(r, 'Kompetensi') ?? '').trim();
    if (k && !set.has(norm(k))) set.set(norm(k), k);
  });
  return [...set.values()].sort((a, b) => a.localeCompare(b, 'id'));
}

export const daftarJabatan = data => [...new Set(data.filter(x => x.module === 'Data_Karyawan' && !isResigned(x.data || {}))
  .map(x => String(val(x.data || {}, 'Jabatan', 'JABATAN') ?? '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'id'));

const idsOf = r => [val(r, 'AMODI'), val(r, 'NRP')].filter(v => v !== undefined && String(v).trim() !== '').map(norm);

/**
 * Status tiap karyawan aktif yang jabatannya punya aturan.
 * Lisensi dicek dari kolom tanggal di Data_Karyawan; kompetensi lain dari Data_Kompetensi (Expired kosong = tidak kedaluwarsa).
 * Hasil per item: 'ok' | 'expired' | 'belum'.
 */
export function cekKepatuhan(data, matriks, t) {
  const aturan = new Map(matriks.map(a => [norm(a.jabatan), a.wajib]));
  const kompPerOrang = new Map();
  data.forEach(x => {
    if (x.module !== 'Data_Kompetensi') return;
    const r = x.data || {};
    if (isLicense(r)) return;
    const kunci = idsOf(r);
    const nama = norm(val(r, 'NAMA', 'Nama'));
    [...kunci, nama && `nama:${nama}`].filter(Boolean).forEach(k => {
      if (!kompPerOrang.has(k)) kompPerOrang.set(k, []);
      kompPerOrang.get(k).push(r);
    });
  });
  const hasil = [];
  data.forEach(x => {
    if (x.module !== 'Data_Karyawan') return;
    const r = x.data || {};
    if (isResigned(r)) return;
    const jabatan = String(val(r, 'Jabatan', 'JABATAN') ?? '').trim();
    const wajib = aturan.get(norm(jabatan));
    if (!wajib || !wajib.length) return;
    const ids = idsOf(r);
    const nama = String(val(r, 'Nama', 'NAMA') ?? '').trim();
    const milik = ids.length ? ids.flatMap(i => kompPerOrang.get(i) || []) : (kompPerOrang.get(`nama:${norm(nama)}`) || []);
    const item = wajib.map(w => {
      const tipe = LICENSE_TYPES[kunciTipe(w)];
      if (tipe) {
        const kolom = Object.keys(r).find(k => kunciTipe(k) === kunciTipe(tipe));
        const exp = kolom ? toDate(r[kolom]) : null;
        if (!exp) return { nama: w, status: 'belum' };
        return { nama: w, status: exp >= t ? 'ok' : 'expired', exp };
      }
      const cocok = milik.filter(k => norm(val(k, 'Kompetensi')) === norm(w));
      if (!cocok.length) return { nama: w, status: 'belum' };
      const tanggal = cocok.map(k => toDate(val(k, 'Expired')));
      if (tanggal.some(d => d === null)) return { nama: w, status: 'ok', exp: null };
      const terbaru = tanggal.reduce((a, b) => (b > a ? b : a));
      return { nama: w, status: terbaru >= t ? 'ok' : 'expired', exp: terbaru };
    });
    const kurang = item.filter(i => i.status !== 'ok');
    hasil.push({ row: x, nama, id: val(r, 'AMODI', 'NRP'), jabatan, item, kurang, patuh: kurang.length === 0 });
  });
  return hasil.sort((a, b) => b.kurang.length - a.kurang.length || a.nama.localeCompare(b.nama, 'id'));
}

/** Persentase karyawan yang sudah memenuhi semua isian wajib. */
export const persenPatuh = hasil => (hasil.length ? hasil.filter(h => h.patuh).length / hasil.length : null);
