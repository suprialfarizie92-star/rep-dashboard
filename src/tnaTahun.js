// TNA disimpan per tahun: tiap baris TNA_Plan / TNA_Realisasi punya kolom Tahun.
// Baris lama (sebelum ada pembagian tahun) tidak punya kolom itu dan dianggap tahun TAHUN_AWAL_TNA.
// Nomor baris tahun baru: tahun * 100000 + urutan, supaya tidak bertabrakan antar-tahun.
export const MOD_TNA = ['TNA_Plan', 'TNA_Realisasi'];
export const TAHUN_AWAL_TNA = 2026;
export const adalahTna = m => MOD_TNA.includes(m);
export const tahunBaris = r => Number(r?.data?.Tahun) || TAHUN_AWAL_TNA;
export const basisTna = th => th * 100000;

export function daftarTahunTna(data) {
  const s = new Set((data || []).filter(x => adalahTna(x.module)).map(tahunBaris));
  return [...s].sort((a, b) => b - a);
}

/** Tahun yang dipakai: pilihan pengguna bila ada datanya, lalu tahun berjalan, lalu tahun terbaru. */
export function tahunAktifTna(list, pilih, now = new Date()) {
  if (pilih && list.includes(pilih)) return pilih;
  const ini = now.getFullYear();
  if (list.includes(ini)) return ini;
  return list[0] || ini;
}

/** Baris TNA hanya untuk tahun terpilih; modul lain tidak disentuh. */
export const saringTna = (data, th) => (data || []).filter(x => !adalahTna(x.module) || tahunBaris(x) === th);

/** Tahun dari teks judul sheet / nama file, mis. "TNA REP - INDO Tahun 2026". */
export function tahunDariTeks(...teks) {
  for (const t of teks) { const m = String(t ?? '').match(/\b(20\d{2})\b/); if (m) return Number(m[1]); }
  return null;
}

// Kolom identitas karyawan di TNA_Realisasi; kolom lain (tanggal training, AKTUAL, kolom tanpa judul) milik tahun itu.
const IDENTITAS = /^(no|nrp|amodi|nrp amodi|nama|name|jabatan|position|posisi|department|departemen|dept|divisi|section|seksi|tahun)$/i;

/**
 * Salin TNA satu tahun ke tahun berikutnya.
 * Plan disalin apa adanya (jadwal training per karyawan). Realisasi disalin hanya identitasnya:
 * semua kolom lain dikosongkan karena tahun baru belum ada realisasi.
 * Karyawan yang sudah resign (gone) tidak ikut.
 */
export function salinTna(data, dari, ke, gone = () => false) {
  const out = [];
  MOD_TNA.forEach(module => {
    const asal = (data || []).filter(x => x.module === module && tahunBaris(x) === dari && !gone(x.data || {}))
      .sort((a, b) => a.row_index - b.row_index);
    asal.forEach((x, i) => {
      const d = { ...(x.data || {}) };
      if (module === 'TNA_Realisasi') Object.keys(d).forEach(k => { if (!IDENTITAS.test(String(k).trim())) d[k] = ''; });
      d.Tahun = ke;
      out.push({ module, row_index: basisTna(ke) + i + 1, data: d });
    });
  });
  return out;
}
