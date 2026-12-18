import { describe, it, expect } from 'vitest';
import { dataBaris, pencocokAmodi, samakanNama } from '../absensi.js';

const k = (amodi, nama, jabatan = 'Operator DT') => ({ amodi, nama, jabatan });
const karyawan = [
  k('INRY25008', 'Ahmad Zubaidi'), k('RYEP0022', 'Hasanuddin', 'Driver Sarana'), k('RYEP0037', 'Hendra Putra P.S', 'GL Produksi'),
  k('IN260051', 'Mochamad Rafli F.P'), k('IN260053', 'Muh. Fitriyadil'), k('INRY25045', 'Muhammad Arifuddin', 'Mechanic'), k('RYEP0111', 'Sufyan Nur'),
  k('IN260441', 'Agus Salim', 'Mechanic'), k('INRY25021', 'Agus Salim'), k('INRY25018', 'Abner Kala Lembang'),
  k('INRY25036', 'Deni Anton W', 'Mechanic'), k('RYEP0145', 'Muhammad Akbar S.'), k('RYEP0159', 'Yohanis Baso')
];
const cocok = pencocokAmodi(karyawan);
const baris = (Nama, Jabatan = 'Driver DT') => ({ No: 1, Nama, Jabatan, hari: { 1: 'W' }, diisi: 1 });

describe('impor absensi mengikuti Data Karyawan', () => {
  it('menyamakan semua ejaan lama di file absensi', () => {
    const file = [
      ['Ahmad Zubaedi'], ['Hasanuddin. B', 'Sarana'], ['Hendra Putra Prajaya Setiawan', 'GL. Prod'], ['Mochamad Rafli Fratama Putra'], ['Muhamad Fitriyadil'],
      ['Muh. Arifuddin', 'Mechanic'], ['Sufyan Nur. N'], ['Agus Salim (Mech.)', 'Mechanic'], ['Agus Salim'], ["Abner Kala' Lembang"],
      ['Deni Anton. W', 'Mechanic'], ['Muhammad Akbar. S'], ["Yohanis Baso'"]
    ].map(x => baris(...x));
    const h = samakanNama(file, cocok);
    expect(h.orang.map(o => [o.AMODI, o.Nama])).toEqual(karyawan.map(x => [x.amodi, x.nama]));
    expect(h.diubah).toHaveLength(12);
    expect(h.ganda).toEqual([]);
    expect(dataBaris('2027-01', h.orang[0])).toEqual({ Periode: '2027-01', No: 1, Nama: 'Ahmad Zubaidi', Jabatan: 'Driver DT', AMODI: 'INRY25008', 1: 'W' });
  });
  it('membiarkan nama yang tidak dikenal', () => {
    const h = samakanNama([baris('Orang Baru')], cocok);
    expect(h.orang[0]).toEqual(baris('Orang Baru'));
    expect(dataBaris('2027-01', h.orang[0])).not.toHaveProperty('AMODI');
  });
  it('tidak memberi AMODI yang sama ke dua baris', () => {
    const h = samakanNama([baris('Sufyan Nur'), baris('Sufyan Nur. N')], cocok);
    expect(h.orang.map(o => o.AMODI)).toEqual(['RYEP0111', undefined]);
    expect(h.ganda).toEqual(['Sufyan Nur. N']);
    expect(samakanNama([baris('Ahmad Zubaedi'), baris('Ahmad Zubaidu')], cocok).orang.every(o => !o.AMODI)).toBe(true);
  });
});
