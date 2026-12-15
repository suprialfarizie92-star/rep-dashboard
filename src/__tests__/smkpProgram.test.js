import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { angka, bulanBerjalan, gabungImpor, KOLOM_AKTUAL_TSP, kunciTsp, parseRkab, parseTsp, ringkasRkab, ringkasTsp } from '../smkpProgram.js';

const buku = sheets => {
  const wb = XLSX.utils.book_new();
  Object.entries(sheets).forEach(([n, aoa]) => XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), n));
  return wb;
};
const kosong12 = () => Array(12).fill('');
const BLN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agus', 'Sep', 'Okt', 'Nov', 'Des'];

describe('angka', () => {
  it('membaca angka, pemisah ribuan, dan menolak galat rumus', () => {
    expect(angka(5)).toBe(5);
    expect(angka('1.234.567')).toBe(1234567);
    expect(angka('2,5')).toBe(2.5);
    expect(angka('#REF!')).toBe('');
    expect(angka('')).toBe('');
    expect(angka('abc')).toBe('');
  });
});

describe('parseTsp', () => {
  const rencana = [
    ['TUJUAN SASARAN PROGRAM'], ['PT RYAN EKA PRATAMA - TAHUN 2026'],
    ['No', 'Program', 'Aktivitas Kerja', '', 'Frekuensi', 'PIC', 'Target Aktivitas', 'Plan'],
    ['', '', '', '', '', '', '', ...BLN],
    ['A. Keselamatan Kerja Pertambangan'],
    [1, 'Inspeksi', '1.1', 'Observasi', 'Per hari', 'All Section', 365, 31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31],
    ['', '', '1.2', 'Inspeksi High Risk', 'Per minggu', 'Plant', 48, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4],
    ['B. Kesehatan Kerja Pertambangan'],
    [1, 'MCU', '1.1', 'MCU berkala', 'Per tahun', 'SHE', 1, '', '', '', '', '', 1],
    ['TOTAL', '', '', '', '', '', 414]
  ];
  const evaluasi = [
    ['', 'TUJUAN SASARAN PROGRAM'], ['', 'TAHUN 2026'],
    ['', '', 'Program', 'Aktivitas Kerja', '', 'Frekuensi', 'Target Aktivitas', ...BLN.flatMap(b => [b, ''])],
    ['', '', '', '', '', '', '', ...BLN.flatMap(() => ['Plan', 'Aktual'])],
    ['', 'A. Keselamatan Kerja Pertambangan'],
    ['', 1, 'Inspeksi', '1.1', 'Observasi', 'Per hari', 360, 31, 30, ...Array(22).fill('')],
    ['', '', '', '1.3', 'Inspeksi High Risk', 'Per minggu', 48, 4, 2, ...Array(22).fill('')], // kode dinomori ulang
    ['', 'B. Kesehatan Kerja Pertambangan'],
    ['', 1, 'MCU', '1.1', 'MCU berkala', 'Per tahun', 1, ...Array(10).fill(''), 1, 1],
    ['', 'TOTAL']
  ];

  it('memakai sheet evaluasi (rencana revisi + aktual), sheet rencana hanya melengkapi PIC', () => {
    const t = parseTsp(XLSX, buku({ 'TSP 2026': rencana, 'EVALUASI TSP 2026': evaluasi }));
    expect(t.tahun).toBe(2026);
    expect(t.adaAktual).toBe(true);
    expect(t.baris).toHaveLength(3);
    const [a, b, c] = t.baris;
    // Rencana tidak dicampur antar-sheet: bulan yang kosong di evaluasi tetap kosong.
    expect(a).toMatchObject({ Bagian: 'A. Keselamatan Kerja Pertambangan', No: '1', Program: 'Inspeksi', Kode: '1.1', Aktivitas: 'Observasi', Target: 360, 'Plan 1': 31, 'Plan 2': '', 'Aktual 1': 30, PIC: 'All Section' });
    // Kode beda (1.2 vs 1.3) tetap cocok lewat nama aktivitas, jadi PIC terisi.
    expect(b).toMatchObject({ No: '1', Program: 'Inspeksi', Kode: '1.3', 'Aktual 1': 2, PIC: 'Plant' });
    expect(c).toMatchObject({ Bagian: 'B. Kesehatan Kerja Pertambangan', Program: 'MCU', 'Plan 6': 1, 'Aktual 6': 1, 'Plan 1': '', PIC: 'SHE' });
  });

  it('aktivitas yang hanya ada di sheet rencana tetap masuk, setelah program yang sama', () => {
    const r2 = [...rencana];
    r2.splice(7, 0, ['', '', '1.4', 'Safety Simulator', 'Per bulan', 'SHE', 12, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]);
    const t = parseTsp(XLSX, buku({ 'TSP 2026': r2, 'EVALUASI TSP 2026': evaluasi }));
    expect(t.baris.map(x => x.Aktivitas)).toEqual(['Observasi', 'Inspeksi High Risk', 'Safety Simulator', 'MCU berkala']);
    expect(t.baris[2]).toMatchObject({ Bagian: 'A. Keselamatan Kerja Pertambangan', Program: 'Inspeksi', PIC: 'SHE', 'Plan 1': 1, 'Aktual 1': '' });
  });

  it('bisa membaca file yang hanya berisi sheet rencana', () => {
    const t = parseTsp(XLSX, buku({ 'TSP 2026': rencana }));
    expect(t.adaAktual).toBe(false);
    expect(t.baris[0]['Aktual 1']).toBe('');
  });

  it('menolak file yang bukan TSP', () => {
    expect(() => parseTsp(XLSX, buku({ Lain: [['a', 'b']] }))).toThrow(/Aktivitas Kerja/);
  });

  it('ringkasan menghitung capaian dari jumlah kegiatan sampai bulan tertentu', () => {
    const t = parseTsp(XLSX, buku({ 'TSP 2026': rencana, 'EVALUASI TSP 2026': evaluasi }));
    const s = ringkasTsp(t.baris, 1);
    expect(s.plan).toBe(35);
    expect(s.aktual).toBe(32);
    expect(s.tertinggal.map(x => x.r.Kode)).toEqual(['1.3', '1.1']);
    expect(s.bagian.map(b => b.nama)).toEqual(['A. Keselamatan Kerja Pertambangan', 'B. Kesehatan Kerja Pertambangan']);
  });
});

describe('parseRkab', () => {
  const bulan = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const nilai = (keg, idr) => bulan.flatMap(() => [keg, idr, '']);
  const plan = [
    ['Rencana RKAB 2026 PT Ryan Eka Pratama'],
    ['Program dan Biaya Keselamatan Pertambangan', '', '', 'Satuan', 'Rencana RKAB 2026'],
    ['', '', '', '', ...bulan.flatMap(b => [b, '', ''])],
    ['', '', '', '', ...bulan.flatMap(() => ['Kegiatan', 'IDR', 'USD'])],
    [1, '', '', 2],
    ['A.', 'Keselamatan dan Kesehatan Kerja Pertambangan'],
    ['1.', ' Keselamatan Kerja Pertambangan'],
    ['', 'a.', 'Inspeksi', 'Kali', ...nilai(1, 200000)],
    ['', 'b.', 'Pertemuan', 'Kali', ...nilai(4, 400000)],
    ['B.', 'Keselamatan Operasi Pertambangan'],
    ['1.', 'Pengelolaan sarana', '', 'Kali', ...nilai(36, 1000000)],
    ['C.', 'Pelaksanaan Bulan K3 Nasional', '', 'Kegiatan', 1, 3000000, ''],
    ['TOTAL', '', '', '', 41, 4600000]
  ];
  const evaluasi = [['Program dan Biaya Keselamatan Pertambangan', '', '', 'Satuan', 'Approval'], ['', '', '', '', '', '', 'Triwulan I']];

  it('membaca mata anggaran dengan kode bertingkat dan melewati sheet evaluasi', () => {
    const k = parseRkab(XLSX, buku({ 'EVALUASI RKAB': evaluasi, 'PLAN RKAB': plan }));
    expect(k.tahun).toBe(2026);
    expect(k.baris.map(r => r.Kode)).toEqual(['A.1.a', 'A.1.b', 'B.1', 'C']);
    expect(k.baris[0]).toMatchObject({ Bagian: 'A. Keselamatan dan Kesehatan Kerja Pertambangan', Sub: '1. Keselamatan Kerja Pertambangan', Uraian: 'Inspeksi', Satuan: 'Kali', 'Plan Keg 12': 1, 'Plan IDR 12': 200000, 'Real IDR 1': '' });
    expect(k.baris[3]).toMatchObject({ Uraian: 'Pelaksanaan Bulan K3 Nasional', 'Plan IDR 1': 3000000, 'Plan IDR 2': '' });
    const s = ringkasRkab(k.baris, 12);
    expect(s.planTahun).toBe(12 * (200000 + 400000 + 1000000) + 3000000);
    expect(s.tw[0].planIdr).toBe(3 * 1600000 + 3000000);
    expect(s.serapan).toBe(0);
  });
});

describe('gabungImpor', () => {
  it('mempertahankan aktual lama bila sel di file kosong, dan melaporkan baris yang hilang', () => {
    const a = { Bagian: 'A', Program: 'P', Kode: '1.1', Aktivitas: 'X', 'Plan 1': 5, 'Aktual 1': '', 'Aktual 2': 7 };
    const lama = [{ ...a, 'Aktual 1': 3, 'Aktual 2': 1 }, { Bagian: 'A', Program: 'P', Kode: '9.9', Aktivitas: 'Lama', 'Aktual 1': 2 }];
    const g = gabungImpor([a], lama, kunciTsp, KOLOM_AKTUAL_TSP);
    expect(g.hasil[0]['Aktual 1']).toBe(3); // kosong di file -> isian lama dipakai
    expect(g.hasil[0]['Aktual 2']).toBe(7); // terisi di file -> isi file dipakai
    expect(g.dipertahankan).toBe(1);
    expect(g.hilang.map(r => r.Aktivitas)).toEqual(['Lama']);
  });
});

describe('gabungImpor: kunci kembar', () => {
  it('aktivitas bernama sama dalam satu program dipasangkan menurut urutan, bukan ditumpuk', () => {
    const r = (akt) => ({ Bagian: 'G', Program: 'P', Kode: '1.1', Aktivitas: 'Sama', 'Aktual 1': akt });
    const g = gabungImpor([r(''), r('')], [r(5), r(9)], kunciTsp, KOLOM_AKTUAL_TSP);
    expect(g.hasil.map(x => x['Aktual 1'])).toEqual([5, 9]);
    expect(g.hilang).toEqual([]);
  });
});

describe('bulanBerjalan', () => {
  it('bulan berjalan untuk tahun ini, 12 untuk tahun lalu, 0 untuk tahun depan', () => {
    const now = new Date(2026, 2, 10);
    expect(bulanBerjalan(2026, now)).toBe(3);
    expect(bulanBerjalan(2025, now)).toBe(12);
    expect(bulanBerjalan(2027, now)).toBe(0);
  });
});
