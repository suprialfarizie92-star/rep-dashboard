import { describe, expect, it } from 'vitest';
import { basisTna, daftarTahunTna, saringTna, salinTna, tahunAktifTna, tahunDariTeks } from '../tnaTahun.js';

const baris = (module, row_index, data) => ({ module, row_index, data });
const data = [
  baris('TNA_Plan', 4, { NRP: 'A1', NAMA: 'Budi', DDT: '1', LOTO: '' }),
  baris('TNA_Plan', 5, { NRP: 'A2', NAMA: 'Sari', DDT: '1', LOTO: '1' }),
  baris('TNA_Realisasi', 4, { NO: 1, NRP: 'A1', NAMA: 'Budi', POSITION: 'Mekanik', DEPARTMENT: 'Plant', DDT: '2026-03-01', AKTUAL: 3, Kolom_26: '2026-05-02' }),
  baris('TNA_Plan', basisTna(2027) + 1, { NRP: 'A1', NAMA: 'Budi', DDT: '1', Tahun: 2027 }),
  baris('Data_Karyawan', 1, { NRP: 'A1' })
];

describe('TNA per tahun', () => {
  it('baris tanpa kolom Tahun dianggap 2026', () => {
    expect(daftarTahunTna(data)).toEqual([2027, 2026]);
  });

  it('saringTna hanya membuang TNA tahun lain', () => {
    const s = saringTna(data, 2026);
    expect(s.filter(x => x.module === 'TNA_Plan')).toHaveLength(2);
    expect(s.some(x => x.module === 'Data_Karyawan')).toBe(true);
    expect(saringTna(data, 2027).filter(x => x.module === 'TNA_Plan')).toHaveLength(1);
  });

  it('tahun aktif: pilihan, lalu tahun berjalan, lalu terbaru', () => {
    const now = new Date(2026, 11, 15);
    expect(tahunAktifTna([2027, 2026], 2027, now)).toBe(2027);
    expect(tahunAktifTna([2027, 2026], null, now)).toBe(2026);
    expect(tahunAktifTna([2025, 2024], 2030, now)).toBe(2025);
    expect(tahunAktifTna([], null, now)).toBe(2026);
  });

  it('salinTna: plan utuh, realisasi selain identitas dikosongkan, resign tidak ikut', () => {
    const gone = r => r.NRP === 'A2';
    const hasil = salinTna(data, 2026, 2028, gone);
    const plan = hasil.filter(r => r.module === 'TNA_Plan');
    const real = hasil.filter(r => r.module === 'TNA_Realisasi');
    expect(plan).toHaveLength(1);
    expect(plan[0]).toEqual({ module: 'TNA_Plan', row_index: basisTna(2028) + 1, data: { NRP: 'A1', NAMA: 'Budi', DDT: '1', LOTO: '', Tahun: 2028 } });
    expect(real[0].data).toEqual({ NO: 1, NRP: 'A1', NAMA: 'Budi', POSITION: 'Mekanik', DEPARTMENT: 'Plant', DDT: '', AKTUAL: '', Kolom_26: '', Tahun: 2028 });
  });

  it('tahun dibaca dari judul atau nama file', () => {
    expect(tahunDariTeks('', 'TNA REP - INDO Tahun 2026 UPDATE.xlsx')).toBe(2026);
    expect(tahunDariTeks('tanpa tahun')).toBeNull();
  });
});
