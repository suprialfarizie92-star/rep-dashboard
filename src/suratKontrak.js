import { toDate } from './utils.js';

// Surat kontrak (PKWT/PKWTT) dari template Word. Di template, bagian yang diisi otomatis ditulis {{KODE}}.

export const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const HARI = ['MINGGU', 'SENIN', 'SELASA', 'RABU', 'KAMIS', 'JUMAT', 'SABTU'];
const ROMAWI = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
const SATUAN = ['', 'Satu', 'Dua', 'Tiga', 'Empat', 'Lima', 'Enam', 'Tujuh', 'Delapan', 'Sembilan', 'Sepuluh', 'Sebelas'];

/** 4269700 -> "Empat Juta Dua Ratus Enam Puluh Sembilan Ribu Tujuh Ratus" */
export function terbilang(n) {
  const f = x => {
    if (x < 12) return SATUAN[x];
    if (x < 20) return `${f(x - 10)} Belas`;
    if (x < 100) return `${f(Math.floor(x / 10))} Puluh ${f(x % 10)}`;
    if (x < 200) return `Seratus ${f(x - 100)}`;
    if (x < 1000) return `${f(Math.floor(x / 100))} Ratus ${f(x % 100)}`;
    if (x < 2000) return `Seribu ${f(x - 1000)}`;
    if (x < 1e6) return `${f(Math.floor(x / 1000))} Ribu ${f(x % 1000)}`;
    if (x < 1e9) return `${f(Math.floor(x / 1e6))} Juta ${f(x % 1e6)}`;
    return `${f(Math.floor(x / 1e9))} Miliar ${f(x % 1e9)}`;
  };
  return Number.isSafeInteger(n) && n > 0 && n < 1e12 ? f(n).replace(/\s+/g, ' ').trim() : '';
}

export const tglPanjang = v => { const d = toDate(v); return d ? `${d.getDate()} ${BULAN[d.getMonth()]} ${d.getFullYear()}` : ''; };
export const rupiah = n => String(n).replace(/\B(?=(\d{3})+$)/g, ','); // mengikuti penulisan di surat: 4,269,700

/** Pola kerja di Pasal 4, persis seperti tertulis di surat. */
export const ROSTER = {
  13: { label: '13 hari, istirahat 1 jam', roster: '13 (Tigabelas)', istirahat: '1 (Satu)' },
  20: { label: '20 hari, istirahat 1/2 jam', roster: '20 (Duapuluh)', istirahat: '1/2 (Setengah)' }
};

/** Penulisan jabatan dan departemen di surat, mengikuti contoh dari HRGA. */
export const jabatanSurat = j => { const s = String(j ?? '').trim(); return /^operator dt$/i.test(s) ? 'OPERATOR DUMP TRUCK (DT)' : s.toUpperCase(); };
export const deptSurat = (d, jenis) => { const s = String(d ?? '').trim(); return /^production$/i.test(s) ? (jenis === 'PKWT' ? 'OPERATION' : 'PRODUKSI') : s.toUpperCase(); };
/** Hanya mekanik (13 hari) serta operator dan driver (20 hari) yang polanya diketahui; jabatan lain dipilih sendiri. */
export const rosterBawaan = j => (/mechanic|mekanik/i.test(String(j ?? '')) ? '13' : /^(operator|driver)/i.test(String(j ?? '').trim()) ? '20' : '');
export const penerimaanBawaan = status => (/^lokal$/i.test(String(status ?? '').trim()) ? 'BONTANG/LOKAL' : '');

export const KODE = {
  PKWT: ['NOMOR', 'BULAN_ROMAWI', 'TAHUN', 'HARI', 'TANGGAL', 'BULAN', 'NAMA', 'TEMPAT_LAHIR', 'TANGGAL_LAHIR', 'ALAMAT', 'LAMA', 'AWAL', 'AKHIR', 'JABATAN', 'ATASAN', 'DEPARTEMEN', 'PENERIMAAN', 'GAJI', 'TERBILANG', 'ROSTER', 'ISTIRAHAT', 'TANGGAL_SURAT']
};
KODE.PKWTT = KODE.PKWT.filter(k => k !== 'LAMA' && k !== 'AKHIR');

const NAMA_ISIAN = { NOMOR: 'nomor surat', TANGGAL_SURAT: 'tanggal surat', NAMA: 'nama', TEMPAT_LAHIR: 'tempat lahir', TANGGAL_LAHIR: 'tanggal lahir', ALAMAT: 'alamat', LAMA: 'lama kontrak', AWAL: 'awal kontrak', AKHIR: 'akhir kontrak', JABATAN: 'jabatan', ATASAN: 'atasan langsung', DEPARTEMEN: 'departemen', PENERIMAAN: 'penerimaan (POH)', GAJI: 'gaji pokok', ROSTER: 'pola kerja' };

/** x: { jenis, nomor, tglSurat, nama, tempatLahir, tglLahir, alamat, awal, akhir, lama, jabatan, atasan, dept, penerimaan, gaji, roster } -> isi tiap kode */
export function isianSurat(x) {
  const s = toDate(x.tglSurat), r = ROSTER[x.roster], gaji = Number(x.gaji), t = v => String(v ?? '').replace(/\s+/g, ' ').trim();
  const semua = {
    NOMOR: t(x.nomor), BULAN_ROMAWI: s ? ROMAWI[s.getMonth()] : '', TAHUN: s ? String(s.getFullYear()) : '', HARI: s ? HARI[s.getDay()] : '', TANGGAL: s ? String(s.getDate()) : '', BULAN: s ? BULAN[s.getMonth()] : '', TANGGAL_SURAT: tglPanjang(x.tglSurat),
    NAMA: t(x.nama).toUpperCase(), TEMPAT_LAHIR: t(x.tempatLahir), TANGGAL_LAHIR: tglPanjang(x.tglLahir), ALAMAT: t(x.alamat),
    LAMA: x.lama ? `${x.lama} (${terbilang(Number(x.lama))}) bulan` : '', AWAL: tglPanjang(x.awal), AKHIR: tglPanjang(x.akhir),
    JABATAN: t(x.jabatan), ATASAN: t(x.atasan), DEPARTEMEN: t(x.dept), PENERIMAAN: t(x.penerimaan),
    GAJI: terbilang(gaji) ? rupiah(gaji) : '', TERBILANG: terbilang(gaji) && `${terbilang(gaji)} Rupiah`, ROSTER: r?.roster || '', ISTIRAHAT: r?.istirahat || ''
  };
  return Object.fromEntries(KODE[x.jenis].map(k => [k, semua[k]]));
}
/** Nama isian yang masih kosong, untuk ditampilkan sebelum surat dibuat. */
export const yangKurang = isian => Object.keys(isian).filter(k => !isian[k] && NAMA_ISIAN[k]).map(k => NAMA_ISIAN[k]);

const buka = s => s.replace(/&(lt|gt|quot|apos|amp);/g, (_, k) => ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' })[k]);
// eslint-disable-next-line no-control-regex
const tutup = s => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const potongan = xml => [...xml.matchAll(/(<w:t(?: [^>]*)?>)([^<]*)<\/w:t>/g)].map(m => ({ i: m.index, n: m[0].length, t: buka(m[2]) }));
const POLA = /\{\{\s*([A-Z_]+)\s*\}\}/g;

/** Kode yang ada di xml template. Word sering memecah satu kode ke beberapa potongan, jadi teksnya digabung dulu. */
export const kodeDiXml = xml => [...new Set([...potongan(xml).map(p => p.t).join('').matchAll(POLA)].map(m => m[1]))];

/** Ganti {{KODE}} dengan isinya. Format huruf mengikuti potongan tempat kode dimulai. */
export function isiXml(xml, isian) {
  const P = potongan(xml); let pos = 0;
  P.forEach(p => { p.a = pos; pos += p.t.length; p.b = pos; p.baru = p.t; });
  const gabung = P.map(p => p.t).join('');
  [...gabung.matchAll(POLA)].reverse().forEach(m => { // dari belakang, supaya posisi di depannya tidak bergeser
    if (!(m[1] in isian)) return;
    const a = m.index, b = a + m[0].length;
    P.forEach(p => {
      if (p.b <= a || p.a >= b) return;
      const x = Math.max(a - p.a, 0), y = Math.min(b, p.b) - p.a; // bagian kode di potongan ini; sisanya di kanan mungkin sudah berubah
      p.baru = p.baru.slice(0, x) + (p.a <= a ? isian[m[1]] : '') + p.baru.slice(y);
    });
  });
  let out = '', z = 0;
  P.forEach(p => { if (p.baru === p.t) return; out += `${xml.slice(z, p.i)}<w:t xml:space="preserve">${tutup(p.baru)}</w:t>`; z = p.i + p.n; });
  return out + xml.slice(z);
}

const BAGIAN = /^word\/(document|header\d*|footer\d*)\.xml$/;
async function bukaDocx(berkas) {
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(berkas, { base64: typeof berkas === 'string' });
  const nama = Object.keys(zip.files).filter(n => BAGIAN.test(n));
  if (!nama.includes('word/document.xml')) throw new Error('Berkas ini bukan dokumen Word (.docx).');
  return { zip, nama };
}

/** Periksa template sebelum disimpan: kode yang hilang dan kode yang tidak dikenal. */
export async function periksaTemplate(berkas, jenis) {
  const { zip, nama } = await bukaDocx(berkas); const ada = new Set();
  for (const n of nama) kodeDiXml(await zip.file(n).async('string')).forEach(k => ada.add(k));
  return { hilang: KODE[jenis].filter(k => !ada.has(k)), asing: [...ada].filter(k => !KODE[jenis].includes(k)) };
}

export async function buatSurat(berkas, isian, type = 'uint8array') {
  const { zip, nama } = await bukaDocx(berkas);
  for (const n of nama) zip.file(n, isiXml(await zip.file(n).async('string'), isian));
  return zip.generateAsync({ type, compression: 'DEFLATE', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
}

/** Nama berkas mengikuti kebiasaan arsip: "PKWT PT REP 24 NOVEMBER 2026 - NAMA.docx" */
export const namaBerkas = x => `${x.jenis} PT REP ${tglPanjang(x.tglSurat).toUpperCase()} - ${String(x.nama ?? '').toUpperCase().replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim()}.docx`;
