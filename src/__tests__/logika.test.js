import { describe, expect, it } from 'vitest';
import { daysLeft, isResigned, toDate } from '../utils.js';
import { rekap } from '../absensi.js';
import { hitungPengingat } from '../pengingat.js';
import { cekKepatuhan, bacaMatriks, MOD_MATRIKS, persenPatuh } from '../matriks.js';
import { terapkanPerubahan } from '../dataCache.js';
import { barisMasihSama, terapkanAntrean } from '../offlineAbsensi.js';
import { cekPasswordBaru } from '../password.js';

const T = new Date(2026, 11, 14); // 14 Des 2026, tengah malam waktu lokal

describe('toDate / daysLeft', () => {
  it('membaca format tanggal dari Excel dan isian manual', () => {
    expect(toDate('2026-12-24')).toEqual(new Date(2026, 11, 24));
    expect(toDate('24/12/2026')).toEqual(new Date(2026, 11, 24));
    expect(toDate('24-Des-26')).toEqual(new Date(2026, 11, 24));
    expect(toDate(46380)).toEqual(new Date(2026, 11, 24)); // nomor seri Excel untuk 24 Des 2026
    expect(toDate('')).toBeNull();
    expect(toDate('bukan tanggal')).toBeNull();
  });
  it('menghitung sisa hari, negatif bila sudah lewat', () => {
    expect(daysLeft('2026-12-24', T)).toBe(10);
    expect(daysLeft('2026-12-14', T)).toBe(0);
    expect(daysLeft('2026-12-01', T)).toBe(-13);
    expect(daysLeft('', T)).toBeNull();
  });
  it('tanda "-" di Tanggal Resign tidak dianggap resign', () => {
    expect(isResigned({ 'Tanggal Resign': '-' })).toBe(false);
    expect(isResigned({ 'Tanggal Resign': '2026-01-05' })).toBe(true);
    expect(isResigned({})).toBe(false);
  });
});

describe('rekap absensi', () => {
  it('ATR = hadir / semua kode terisi; kosong tidak dihitung', () => {
    // 20 W + 2 Off + 1 S + 1 A + 1 kosong → hadir 22, total 24
    const kode = [...Array(20).fill('W'), 'Off', 'off', 'S', 'A', ''];
    const r = rekap(kode);
    expect(r.W).toBe(20);
    expect(r.Off).toBe(2);
    expect(r.hadir).toBe(22);
    expect(r.total).toBe(24);
    expect(r.atr).toBeCloseTo(22 / 24, 10);
  });
  it('tanpa isian sama sekali, ATR kosong (bukan 0%)', () => {
    expect(rekap(['', '', '']).atr).toBeNull();
  });
});

describe('pengingat masa berlaku', () => {
  // hitungPengingat memakai tanggal hari ini, jadi tanggal uji dibuat relatif terhadap hari ini.
  const iso = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const data = [
    { module: 'Data_Karyawan', row_index: 1, data: { Nama: 'Andi', AMODI: 'A1', 'Akhir Kontrak': iso(6) } },
    { module: 'Data_Karyawan', row_index: 2, data: { Nama: 'Budi', AMODI: 'B2', 'Akhir Kontrak': iso(200) } },
    { module: 'Data_Karyawan', row_index: 3, data: { Nama: 'Cici', AMODI: 'C3', 'Akhir Kontrak': iso(1), 'Tanggal Resign': iso(-40) } },
    { module: 'Data_Karyawan', row_index: 4, data: { Nama: 'Dodi', AMODI: 'D4', 'Akhir Kontrak': iso(-3) } }
  ];
  it('kontrak habis ≤ 30 hari dan yang sudah lewat masuk; yang resign tidak', () => {
    const g = hitungPengingat(data, 30).grup.find(x => x.key === 'Kontrak');
    expect(g.items.map(i => i.nama)).toEqual(['Andi', 'Dodi']); // yang masih berlaku dulu, lalu yang sudah lewat
    expect(g.items.map(i => i.left)).toEqual([6, -3]);
    expect(g.segera).toBe(1);
    expect(g.lewat).toBe(1);
  });
});

describe('matriks kompetensi', () => {
  const data = [
    { module: MOD_MATRIKS, row_index: 1, data: { Jabatan: 'Operator HD', Wajib: 'Simper; HighRisk; P3K Dasar' } },
    { module: 'Data_Karyawan', row_index: 1, data: { Nama: 'Andi', AMODI: 'A1', Jabatan: 'Operator HD', Simper: '2027-01-01', HighRisk: '2027-02-01' } },
    { module: 'Data_Karyawan', row_index: 2, data: { Nama: 'Budi', AMODI: 'B2', Jabatan: 'operator  hd', Simper: '2026-11-01' } },
    { module: 'Data_Karyawan', row_index: 3, data: { Nama: 'Cici', AMODI: 'C3', Jabatan: 'Admin' } },
    { module: 'Data_Karyawan', row_index: 4, data: { Nama: 'Dodi', AMODI: 'D4', Jabatan: 'Operator HD', 'Tanggal Resign': '2026-10-01' } },
    { module: 'Data_Kompetensi', row_index: 1, data: { NAMA: 'Andi', AMODI: 'A1', Kompetensi: 'P3K Dasar', Expired: '' } },
    { module: 'Data_Kompetensi', row_index: 2, data: { NAMA: 'Budi', AMODI: 'B2', Kompetensi: 'P3K Dasar', Expired: '2026-12-01' } }
  ];
  const m = bacaMatriks(data);
  const h = cekKepatuhan(data, m, T);
  const dari = nama => h.find(x => x.nama === nama);

  it('hanya karyawan aktif dengan jabatan yang diatur yang dicek (jabatan dicocokkan tanpa beda spasi/huruf)', () => {
    expect(h.map(x => x.nama).sort()).toEqual(['Andi', 'Budi']);
  });
  it('lisensi dari kolom tanggal, kompetensi tanpa Expired dianggap berlaku', () => {
    expect(dari('Andi').patuh).toBe(true);
  });
  it('membedakan kedaluwarsa dan belum ada', () => {
    const s = Object.fromEntries(dari('Budi').item.map(i => [i.nama, i.status]));
    expect(s).toEqual({ Simper: 'expired', HighRisk: 'belum', 'P3K Dasar': 'expired' });
  });
  it('persentase patuh', () => {
    expect(persenPatuh(h)).toBe(0.5);
    expect(persenPatuh([])).toBeNull();
  });
});

describe('perubahan realtime ke data di memori', () => {
  const awal = [{ id: 'a', module: 'M', row_index: 1, data: { x: 1 } }, { id: 'b', module: 'M', row_index: 2, data: { x: 2 } }];
  it('INSERT menambah, UPDATE mengganti, DELETE menghapus', () => {
    const tambah = terapkanPerubahan(awal, { eventType: 'INSERT', new: { id: 'c', module: 'M', row_index: 3, data: { x: 3 } }, old: {} });
    expect(tambah).toHaveLength(3);
    const ubah = terapkanPerubahan(tambah, { eventType: 'UPDATE', new: { id: 'a', module: 'M', row_index: 1, data: { x: 9 } }, old: { id: 'a' } });
    expect(ubah.find(r => r.id === 'a').data.x).toBe(9);
    expect(ubah).toHaveLength(3);
    const hapus = terapkanPerubahan(ubah, { eventType: 'DELETE', new: {}, old: { id: 'b', module: 'M', row_index: 2 } });
    expect(hapus.map(r => r.id)).toEqual(['a', 'c']);
  });
  it('tidak mengubah array asal', () => {
    terapkanPerubahan(awal, { eventType: 'DELETE', new: {}, old: { id: 'a' } });
    expect(awal).toHaveLength(2);
  });
});

describe('antrean absensi offline', () => {
  it('hanya sel yang diubah yang ditimpa; isian lain di server dipertahankan', () => {
    const server = { Periode: '2026-12', Nama: 'Andi', 1: 'W', 2: 'W', 3: 'S' };
    const hasil = terapkanAntrean(server, [{ hari: '2', kode: 'C' }, { hari: '3', kode: '' }, { hari: '4', kode: 'W' }]);
    expect(hasil).toEqual({ Periode: '2026-12', Nama: 'Andi', 1: 'W', 2: 'C', 4: 'W' });
    expect(server[3]).toBe('S');
  });
  it('tidak mengirim ke baris yang sudah berganti orang/periode (mis. setelah impor ulang)', () => {
    const p = { periode: '2026-12', nama: 'Andi', amodi: 'A1' };
    expect(barisMasihSama({ Periode: '2026-12', Nama: 'andi ', AMODI: 'a1' }, p)).toBe(true);
    expect(barisMasihSama({ Periode: '2026-12', Nama: 'Budi' }, p)).toBe(false);
    expect(barisMasihSama({ Periode: '2026-11', Nama: 'Andi' }, p)).toBe(false);
    expect(barisMasihSama({ Periode: '2026-12', Nama: 'Andi', AMODI: 'Z9' }, p)).toBe(false);
    expect(barisMasihSama(undefined, p)).toBe(false);
  });
});

describe('syarat password baru', () => {
  it('menolak yang lemah, tidak sama, atau sama dengan lama', () => {
    expect(cekPasswordBaru('pendek', 'pendek')).toMatch(/minimal 8/);
    expect(cekPasswordBaru('semuakecil1!', 'semuakecil1!')).toMatch(/huruf besar/);
    expect(cekPasswordBaru('Benar123!', 'Beda123!')).toMatch(/belum sama/);
    expect(cekPasswordBaru('Benar123!', 'Benar123!', 'Benar123!')).toMatch(/tidak boleh sama/);
    expect(cekPasswordBaru('Benar123!', 'Benar123!', 'Lama123!')).toBe('');
  });
});
