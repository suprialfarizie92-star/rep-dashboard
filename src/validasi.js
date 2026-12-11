// Validasi sebelum simpan. Hasil: { galat: [teks], peringatan: [teks] }.
// galat = harus diperbaiki dulu; peringatan = boleh lanjut setelah konfirmasi.
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const tgl = s => (ISO.test(String(s ?? '').trim()) ? new Date(`${String(s).trim()}T00:00:00`) : null);
const hariIni = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
const bulanBeda = (a, b) => (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
const tambahTahun = (d, n) => new Date(d.getFullYear() + n, d.getMonth(), d.getDate());
const fmt = d => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;

/** form = isian form (tanggal berbentuk YYYY-MM-DD), kontrak = 'PKWT' | 'PKWTT'. */
export function cekKaryawan(form, kontrak, sekarang = hariIni()) {
  const galat = []; const peringatan = [];
  const f = form || {};
  const masuk = tgl(f['Tanggal Masuk']); const lahir = tgl(f['Tanggal Lahir']); const resign = tgl(f['Tanggal Resign']);
  if (kontrak === 'PKWT') {
    const awal = tgl(f['Awal Kontrak']); const akhir = tgl(f['Akhir Kontrak']);
    if (awal && akhir) {
      if (akhir <= awal) galat.push(`Akhir kontrak (${fmt(akhir)}) harus setelah awal kontrak (${fmt(awal)}). Kemungkinan salah tahun.`);
      else {
        const bln = bulanBeda(awal, akhir);
        if (bln > 36) peringatan.push(`Durasi kontrak ${bln} bulan, lebih dari 3 tahun. Cek tahunnya.`);
      }
    } else if (!awal && !akhir) peringatan.push('Kontrak berjangka (PKWT) tetapi awal dan akhir kontrak kosong.');
    else if (!akhir) peringatan.push('Akhir kontrak kosong.');
    else if (!awal) peringatan.push('Awal kontrak kosong.');
    if (awal && awal > tambahTahun(sekarang, 1)) peringatan.push(`Awal kontrak ${fmt(awal)} lebih dari 1 tahun ke depan. Cek tahunnya.`);
    if (akhir && akhir > tambahTahun(sekarang, 5)) peringatan.push(`Akhir kontrak ${fmt(akhir)} lebih dari 5 tahun ke depan. Cek tahunnya.`);
  }
  if (masuk && resign && resign < masuk) galat.push(`Tanggal resign (${fmt(resign)}) lebih awal dari tanggal masuk (${fmt(masuk)}).`);
  if (masuk && masuk > new Date(sekarang.getTime() + 60 * 86400000)) peringatan.push(`Tanggal masuk ${fmt(masuk)} lebih dari 2 bulan ke depan.`);
  if (masuk && masuk.getFullYear() < 2010) peringatan.push(`Tanggal masuk ${fmt(masuk)} sangat lama. Cek tahunnya.`);
  if (lahir) {
    const umur = (sekarang - lahir) / (365.25 * 86400000);
    if (umur < 17 || umur > 65) peringatan.push(`Tanggal lahir ${fmt(lahir)} berarti umur ${Math.floor(umur)} tahun. Cek tahunnya.`);
    else if (masuk && (masuk - lahir) / (365.25 * 86400000) < 16) peringatan.push('Tanggal masuk kerja kurang dari 16 tahun setelah tanggal lahir.');
  }
  const email = String(f.Email ?? '').trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) peringatan.push(`Format email "${email}" tampaknya salah.`);
  const nik = String(f.NIK ?? '').replace(/\s/g, '');
  if (nik && !/^\d{16}$/.test(nik)) peringatan.push(`NIK harus 16 digit angka (sekarang ${nik.length} karakter).`);
  ['Simpol', 'Simper', 'Authority', 'Escorting', 'HighRisk', 'PowerTools'].forEach(k => {
    const d = tgl(f[k]); if (!d) return;
    if (d.getFullYear() < 2015 || d > tambahTahun(sekarang, 10)) peringatan.push(`Masa berlaku ${k} ${fmt(d)} tidak wajar. Cek tahunnya.`);
  });
  return { galat, peringatan };
}

/** Nilai ATR dalam persen. Mengembalikan daftar baris yang mencurigakan: [{nama, nilai, alasan}]. */
export function curigaiAtr(daftar) {
  const out = [];
  (daftar || []).forEach(x => {
    if (x.nilai === null || x.nilai === undefined) return;
    if (x.nilai < 50) out.push({ nama: x.nama, nilai: x.nilai, alasan: 'di bawah 50%' });
    else if (x.sebelum !== null && x.sebelum !== undefined && x.sebelum - x.nilai >= 30) out.push({ nama: x.nama, nilai: x.nilai, alasan: `turun ${Math.round(x.sebelum - x.nilai)} poin dari bulan lalu (${+x.sebelum.toFixed(1)}%)` });
  });
  return out;
}
