// Definisi formulir pendaftaran online (calon / karyawan baru), validasi sisi aplikasi, dan pemetaan ke data dashboard.
// Validasi yang sama juga dijalankan di database (fungsi pendaftaran_kirim); yang di sini hanya untuk memberi tahu pengisi lebih cepat.

export const SUMBER = ['Job Portal', 'Referensi Karyawan', 'Website Perusahaan', 'Media Sosial', 'Lainnya'];
const JK = ['Laki-laki', 'Perempuan'];
const AGAMA = ['Islam', 'Kristen', 'Katolik', 'Hindu', 'Buddha', 'Konghucu'];
const PENDIDIKAN = ['SD', 'SMP', 'SMA/SMK', 'D3', 'S1', 'S2'];
const GOLDAR = ['A', 'B', 'AB', 'O'];

const T = (key, label, o = {}) => ({ key, label, type: 'text', ...o });

// Bagian formulir per jenis. type: text | tel | date | select | textarea
export const FORM = {
  kandidat: [
    ['Data diri', [
      T('Nama Kandidat', 'Nama lengkap (sesuai KTP)', { req: true, auto: 'name' }),
      T('NIK', 'NIK (16 digit)', { req: true, type: 'tel', max: 19, ph: '16 digit angka', auto: 'off' }),
      T('Tempat Lahir', 'Tempat lahir'),
      T('Tanggal Lahir', 'Tanggal lahir', { req: true, type: 'date' }),
      T('Jenis Kelamin', 'Jenis kelamin', { req: true, type: 'select', opsi: JK }),
      T('Pendidikan', 'Pendidikan terakhir', { req: true, type: 'select', opsi: PENDIDIKAN })
    ]],
    ['Kontak', [
      T('No. HP', 'No. HP / WhatsApp', { req: true, type: 'tel', ph: 'Contoh: 081234567890', auto: 'tel' }),
      T('Email', 'Email (jika ada)', { type: 'email', auto: 'email' }),
      T('Alamat', 'Alamat domisili saat ini', { req: true, type: 'textarea', wide: true })
    ]],
    ['Lamaran', [
      T('Jabatan Dilamar', 'Jabatan yang dilamar', { req: true, jabatan: true }),
      T('Sumber', 'Tahu lowongan ini dari mana?', { type: 'select', opsi: SUMBER }),
      T('Pengalaman', 'Pengalaman kerja singkat (perusahaan, jabatan, lama bekerja)', { type: 'textarea', wide: true, max: 600 })
    ]]
  ],
  karyawan: [
    ['Data diri', [
      T('Nama', 'Nama lengkap (sesuai KTP)', { req: true, auto: 'name' }),
      T('NIK', 'NIK (16 digit)', { req: true, type: 'tel', max: 19, ph: '16 digit angka', auto: 'off' }),
      T('Tempat Lahir', 'Tempat lahir', { req: true }),
      T('Tanggal Lahir', 'Tanggal lahir', { req: true, type: 'date' }),
      T('Jenis Kelamin', 'Jenis kelamin', { req: true, type: 'select', opsi: JK }),
      T('Agama', 'Agama', { req: true, type: 'select', opsi: AGAMA }),
      T('Pendidikan', 'Pendidikan terakhir', { req: true, type: 'select', opsi: PENDIDIKAN }),
      T('Gol. Darah', 'Golongan darah', { type: 'select', opsi: GOLDAR }),
      T('Jabatan', 'Jabatan', { req: true, jabatan: true })
    ]],
    ['Kontak dan alamat', [
      T('No. HP', 'No. HP / WhatsApp', { req: true, type: 'tel', ph: 'Contoh: 081234567890', auto: 'tel' }),
      T('Email', 'Email (jika ada)', { type: 'email', auto: 'email' }),
      T('Alamat', 'Alamat rumah (sesuai KTP)', { req: true, type: 'textarea', wide: true }),
      T('Domisili', 'Alamat domisili saat ini', { req: true, type: 'textarea', wide: true })
    ]],
    ['NPWP dan BPJS', [
      T('NPWP', 'NPWP (jika ada)', { type: 'tel', max: 25 }),
      T('BPJS TK', 'No. BPJS Ketenagakerjaan (jika ada)', { type: 'tel', max: 25 }),
      T('BPJS Kes', 'No. BPJS Kesehatan (jika ada)', { type: 'tel', max: 25 })
    ]],
    ['Keluarga dan kontak darurat', [
      T('Ibu', 'Nama ibu kandung'),
      T('Istri', 'Nama istri / suami'),
      T('HP Istri', 'No. HP istri / suami', { type: 'tel' }),
      T('Kontak Darurat', 'Kontak darurat (nama, hubungan, no. HP)', { req: true, wide: true, ph: 'Contoh: Siti (ibu) 081234567890' })
    ]]
  ]
};

export const semuaField = jenis => FORM[jenis].flatMap(s => s[1]);
export const labelDari = (jenis, key) => semuaField(jenis).find(f => f.key === key)?.label || key;
export const digits = s => String(s ?? '').replace(/\D/g, '');

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Cek isian di sisi aplikasi. Mengembalikan { key: pesan } (kosong = lolos). */
export function cekIsian(jenis, nilai, sekarang = new Date()) {
  const g = {}; const v = nilai || {};
  semuaField(jenis).forEach(f => { if (f.req && !String(v[f.key] ?? '').trim()) g[f.key] = 'Wajib diisi.'; });
  if (!g.NIK && digits(v.NIK).length !== 16) g.NIK = 'NIK harus 16 digit angka.';
  const hp = digits(v['No. HP']);
  if (!g['No. HP'] && (hp.length < 9 || hp.length > 15)) g['No. HP'] = 'Nomor HP tidak valid.';
  const tl = String(v['Tanggal Lahir'] ?? '').trim();
  if (!g['Tanggal Lahir'] && tl) {
    const d = ISO.test(tl) ? new Date(`${tl}T00:00:00`) : null;
    const batas = new Date(sekarang.getFullYear() - 15, sekarang.getMonth(), sekarang.getDate());
    if (!d || Number.isNaN(d.getTime())) g['Tanggal Lahir'] = 'Tanggal lahir tidak valid.';
    else if (d.getFullYear() < 1940 || d > batas) g['Tanggal Lahir'] = 'Tanggal lahir tidak wajar. Periksa tahunnya.';
  }
  const em = String(v.Email ?? '').trim();
  if (em && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) g.Email = 'Format email tidak valid.';
  return g;
}

/** Kode tautan 6 karakter, tanpa huruf/angka yang mudah tertukar (0/O, 1/I). */
export function buatKode(acak = n => { const a = new Uint32Array(n); crypto.getRandomValues(a); return a; }) {
  const AL = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from(acak(6), x => AL[x % AL.length]).join('');
}

export const urlTautan = (kode, asal = (typeof window !== 'undefined' ? window.location.origin : '')) => `${asal}/daftar?kode=${kode}`;

const tglIso = s => { const d = new Date(s); return Number.isNaN(d.getTime()) ? '' : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/** Pendaftar kandidat -> baris Data_Rekrutmen. */
export function keRekrutmen(p) {
  const d = p.data || {};
  const catatan = ['Via formulir online', d.Pendidikan ? `Pendidikan: ${d.Pendidikan}` : '', d.Pengalaman ? `Pengalaman: ${String(d.Pengalaman).slice(0, 300)}` : ''].filter(Boolean).join('. ');
  return {
    'Nama Kandidat': d['Nama Kandidat'] || '', 'Jabatan Dilamar': d['Jabatan Dilamar'] || '', Sumber: d.Sumber || 'Lainnya',
    'Tanggal Lamar': tglIso(p.dibuat_at), 'Tahap Saat Ini': 'Lamaran Masuk', 'Hasil Akhir': 'Proses', 'Alasan Ditolak': '', 'Keterangan Penolakan': '',
    'Tanggal Diterima': '', 'Time to Hire (Hari)': '', Catatan: catatan, NIK: d.NIK || '', 'No. HP': d['No. HP'] || ''
  };
}

/** Pendaftar karyawan baru -> isian awal form Input data (AMODI, departemen, tanggal masuk, kontrak diisi HR). */
export function keKaryawanPrefill(p) {
  const d = p.data || {}; const o = {};
  const salin = (dari, ke = dari) => { if (String(d[dari] ?? '').trim()) o[ke] = String(d[dari]).trim(); };
  ['Nama', 'NIK', 'Email', 'Jabatan', 'Tempat Lahir', 'Tanggal Lahir', 'Jenis Kelamin', 'Agama', 'Pendidikan', 'Gol. Darah', 'NPWP', 'BPJS TK', 'BPJS Kes', 'Alamat', 'Domisili', 'Ibu', 'Istri', 'HP Istri', 'Kontak Darurat'].forEach(k => salin(k));
  salin('No. HP', 'CP');
  return o;
}

// ---------- Checklist karyawan baru ----------
export const ITEM_ONBOARDING = ['MCU', 'Induksi keselamatan', 'APD diserahkan', 'Kontrak ditandatangani', 'BPJS terdaftar', 'Data pribadi lengkap'];

/** Tanggal dari teks ISO (2026-11-24...), objek Date, atau nomor seri Excel. Mengembalikan Date atau null. */
export function bacaTanggal(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number' && v > 20000 && v < 80000) return new Date(Math.round((v - 25569) * 86400000));
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v).trim());
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Karyawan aktif yang masuk dalam `hari` hari terakhir, terbaru dulu. */
export function karyawanBaru(rows, hari = 90, sekarang = new Date()) {
  const batas = new Date(sekarang.getFullYear(), sekarang.getMonth(), sekarang.getDate() - hari);
  return (rows || []).filter(r => r.module === 'Data_Karyawan').map(r => {
    const d = r.data || {};
    return { amodi: String(d.AMODI ?? d.Amodi ?? '').trim(), nama: d.Nama || '', jabatan: d.Jabatan || '', masuk: bacaTanggal(d['Tanggal Masuk']), resign: String(d['Tanggal Resign'] ?? '').trim() !== '' };
  }).filter(x => x.amodi && !x.resign && x.masuk && x.masuk >= batas && x.masuk <= new Date(sekarang.getFullYear(), sekarang.getMonth(), sekarang.getDate() + 30))
    .sort((a, b) => b.masuk - a.masuk);
}
