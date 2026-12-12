import { toDate, today } from './utils.js';

// Susunan kolom Data Karyawan (tampilan website dan unduhan Excel).
// label = judul yang ditampilkan; keys = nama kolom asli di data (dicari tanpa membedakan huruf besar/kecil).
// Isi data tidak diubah; hanya urutan dan judul tampilan. Kolom lain yang tidak ada di daftar tetap ikut, di sebelah kanan.
const SPEC = [
  { label: 'No', keys: ['No'], virtual: '#no' },
  { label: 'Amodi', keys: ['AMODI', 'NRP AMODI'] },
  { label: 'NRP', keys: ['NRP'] },
  { label: 'NRPP', keys: ['NRPP'] },
  { label: 'Nama', keys: ['Nama', 'NAMA', 'Nama Karyawan'] },
  { label: 'District', keys: ['District'] },
  { label: 'Company', keys: ['Perusahaan', 'Company'] },
  { label: 'Jabatan', keys: ['Jabatan'] },
  { label: 'Departemen', keys: ['Departemen', 'Department'] },
  { label: 'Tanggal Masuk', keys: ['Tanggal Masuk'] },
  { label: 'Masa Kerja', keys: ['Masa Kerja'], virtual: '#masa' },
  { label: 'Tempat Lahir', keys: ['Tempat Lahir'] },
  { label: 'Tanggal Lahir', keys: ['Tanggal Lahir'] },
  { label: 'Umur', keys: ['Umur', 'Usia'], virtual: '#umur' },
  { label: 'Jenis Kelamin', keys: ['Jenis Kelamin'] },
  { label: 'Status Karyawan', keys: ['Status Karyawan'] },
  { label: 'Status', keys: ['Status'] },
  { label: 'Agama', keys: ['Agama'] },
  { label: 'Pendidikan Terakhir', keys: ['Pendidikan Terakhir', 'Pendidikan'] },
  { label: 'E-Mail', keys: ['E-Mail', 'Email'] },
  { label: 'Golongan Darah', keys: ['Golongan Darah', 'Gol. Darah', 'Gol Darah'] },
  { label: 'Alamat Rumah', keys: ['Alamat Rumah', 'Alamat'] },
  { label: 'Ibu Kandung', keys: ['Ibu Kandung', 'Ibu'] },
  { label: 'Istri/Keluarga', keys: ['Istri/Keluarga', 'Istri'] },
  { label: 'Alamat Domisili', keys: ['Alamat Domisili', 'Domisili'] },
  { label: 'Ring', keys: ['Ring'] },
  { label: 'HP Istri', keys: ['HP Istri'] },
  { label: 'Kontak Darurat', keys: ['Kontak Darurat'] },
  { label: 'NIK', keys: ['NIK'] },
  { label: 'Contact Person', keys: ['Contact Person', 'CP'] },
  { label: 'NPWP', keys: ['NPWP'] },
  { label: 'BPJS Ketenagakerjaan', keys: ['BPJS Ketenagakerjaan', 'BPJS TK'] },
  { label: 'BPJS Kesehatan', keys: ['BPJS Kesehatan', 'BPJS Kes'] },
  // Simper (LV, Bus)
  { label: 'LV', keys: ['LV'] },
  { label: 'Bus', keys: ['Bus'] },
  // Versatility
  { label: 'P360/CWE', keys: ['P360/CWE', 'P360'] },
  { label: 'FMX420', keys: ['FMX420'] },
  { label: 'FMX400', keys: ['FMX400'] },
  { label: 'PC210/300', keys: ['PC210/300', 'PC210'] },
  { label: 'PC350LC', keys: ['PC350LC', 'PC350'] },
  { label: 'D85SS', keys: ['D85SS', 'D85'] },
  // Masa berlaku
  { label: 'Simpol', keys: ['Simpol'] },
  { label: 'Simper', keys: ['Simper'] },
  { label: 'Authority', keys: ['Authority'] },
  { label: 'Escorting', keys: ['Escorting'] },
  { label: 'HighRisk', keys: ['HighRisk', 'High Risk'] },
  { label: 'PowerTools', keys: ['PowerTools', 'Power Tools'] },
  // Kolom lanjutan
  { label: 'Awal Kontrak', keys: ['Awal Kontrak'] },
  { label: 'Akhir Kontrak', keys: ['Akhir Kontrak'] },
  { label: 'Foto', keys: ['Foto'] },
  { label: 'MCU', keys: ['Link MCU', 'MCU'] } // tautan Google Drive ke berkas MCU (berkasnya tidak disimpan di dashboard)
];
// Selalu paling kanan.
const TAIL = [
  { label: 'Tanggal Resign', keys: ['Tanggal Resign'] },
  { label: 'Jenis Resign', keys: ['Jenis Resign'] },
  { label: 'Keterangan', keys: ['Keterangan'] }
];

const N = s => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

/** Mengembalikan daftar kolom (nama asli, atau "#no" / "#masa" / "#umur" untuk kolom hitung) dan peta judul tampilan (arr.labels). */
// Kolom yang disembunyikan di tampilan website (datanya tetap ada dan tetap ikut di backup Excel).
const SEMBUNYI = new Set(['District', 'Company']);
// Pasangan nama kolom [versi pendek, versi panjang] yang isinya sama. Tabel memakai versi panjang; versi pendek disembunyikan di tampilan website.
// Form Input data menulis ke kedua versi sekaligus (lihat InputData.jsx) supaya keduanya selalu sama.
export const ALIAS_KOLOM = [['Ibu', 'Ibu Kandung'], ['Email', 'E-Mail'], ['Istri', 'Istri/Keluarga'], ['Alamat', 'Alamat Rumah'], ['BPJS TK', 'BPJS Ketenagakerjaan'], ['BPJS Kes', 'BPJS Kesehatan'], ['Domisili', 'Alamat Domisili'], ['Gol. Darah', 'Golongan Darah'], ['Pendidikan', 'Pendidikan Terakhir'], ['P360', 'P360/CWE'], ['PC210', 'PC210/300'], ['PC350', 'PC350LC'], ['D85', 'D85SS']];
// 'Contact Darurat' (isi lama dari Excel) tidak dipakai: nomor darurat yang benar ada di kolom 'Kontak Darurat'.
const DUP_SERTIFIKAT = [...ALIAS_KOLOM, ['Company', 'Perusahaan']];
const SEMBUNYI_KOLOM = ['Contact Darurat'];

export function arrangeEmployee(dataColumns, tampilan = false) {
  const used = new Set(); const labels = {}; const out = [];
  const find = keys => keys.map(k => dataColumns.find(c => N(c) === N(k))).find(c => c && !used.has(c));
  const place = item => {
    const col = find(item.keys);
    if (col && tampilan && SEMBUNYI.has(item.label)) { used.add(col); return; }
    if (col) { used.add(col); labels[col] = item.label; out.push(col); } else if (item.virtual) { labels[item.virtual] = item.label; out.push(item.virtual); }
  };
  SPEC.forEach(place);
  const tailCols = TAIL.map(t => ({ t, col: find(t.keys) })).filter(x => x.col);
  tailCols.forEach(x => used.add(x.col));
  // Kolom CP disembunyikan bila kolom Contact Person sudah ada (isinya sama).
  const hasCP = dataColumns.some(c => N(c) === 'contact person');
  // Kolom versi pendek yang kembar dengan versi panjang disembunyikan di tampilan website saja (unduhan Excel tetap lengkap).
  const kembar = c => tampilan && DUP_SERTIFIKAT.some(([pendek, panjang]) => N(c) === N(pendek) && dataColumns.some(x => N(x) === N(panjang)));
  dataColumns.filter(c => !used.has(c) && !(hasCP && N(c) === 'cp') && !kembar(c) && !(tampilan && SEMBUNYI_KOLOM.some(x => N(x) === N(c)))).forEach(c => out.push(c));
  tailCols.forEach(x => { labels[x.col] = x.t.label; out.push(x.col); });
  Object.defineProperty(out, 'labels', { value: labels });
  return out;
}

const monthsBetween = (a, b) => { let m = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth(); if (b.getDate() < a.getDate()) m -= 1; return Math.max(m, 0); };
const pickVal = (d, names) => { const k = Object.keys(d || {}).find(x => names.some(n => N(n) === N(x))); return k === undefined ? undefined : d[k]; };

/** Nilai kolom hitung. Masa Kerja dihitung dari Tanggal Masuk (sampai Tanggal Resign bila ada), Umur dari Tanggal Lahir, No dari urutan baris. */
export function virtualValue(token, data, rowNo) {
  if (token === '#no') return rowNo;
  if (token === '#masa') {
    const a = toDate(pickVal(data, ['Tanggal Masuk'])); if (!a) return '';
    const end = toDate(pickVal(data, ['Tanggal Resign'])) || today();
    const m = monthsBetween(a, end);
    return `${Math.floor(m / 12)} Tahun ${m % 12} Bulan`;
  }
  if (token === '#umur') {
    const b = toDate(pickVal(data, ['Tanggal Lahir'])); if (!b) return '';
    return Math.floor(monthsBetween(b, today()) / 12);
  }
  return '';
}
