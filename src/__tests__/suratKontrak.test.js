import { describe, expect, it } from 'vitest';
import { KODE, deptSurat, isiXml, isianSurat, jabatanSurat, kodeDiXml, namaBerkas, penerimaanBawaan, rosterBawaan, terbilang, yangKurang } from '../suratKontrak.js';

const x = { jenis: 'PKWT', nomor: 364, tglSurat: '2026-11-24', nama: 'Budi  Santoso', tempatLahir: 'Bontang', tglLahir: '1997-11-27', alamat: 'Jl. A & B <RT 1>', awal: '2026-11-24', akhir: '2027-05-23', lama: 6, jabatan: 'MECHANIC', atasan: 'ANDI', dept: 'PLANT', penerimaan: 'BONTANG/LOKAL', gaji: 4269700, roster: '13' };

describe('surat kontrak', () => {
  it('terbilang', () => {
    expect(terbilang(4269700)).toBe('Empat Juta Dua Ratus Enam Puluh Sembilan Ribu Tujuh Ratus');
    expect(terbilang(1111111)).toBe('Satu Juta Seratus Sebelas Ribu Seratus Sebelas');
    expect(terbilang(5001019)).toBe('Lima Juta Seribu Sembilan Belas');
    expect(terbilang(0)).toBe('');
  });
  it('isian lengkap sesuai contoh surat', () => {
    const i = isianSurat(x);
    expect(i).toMatchObject({ NOMOR: '364', HARI: 'SELASA', TANGGAL: '24', BULAN: 'November', BULAN_ROMAWI: 'XI', TAHUN: '2026', NAMA: 'BUDI SANTOSO', LAMA: '6 (Enam) bulan', AWAL: '24 November 2026', AKHIR: '23 Mei 2027', GAJI: '4,269,700', ROSTER: '13 (Tigabelas)', ISTIRAHAT: '1 (Satu)' });
    expect(Object.keys(i)).toEqual(KODE.PKWT);
    expect(yangKurang(i)).toEqual([]);
  });
  it('yang kosong disebutkan, PKWTT tidak butuh akhir dan lama', () => {
    expect(yangKurang(isianSurat({ ...x, alamat: '', roster: '' }))).toEqual(['alamat', 'pola kerja']);
    expect(yangKurang(isianSurat({ ...x, jenis: 'PKWTT', akhir: '', lama: '' }))).toEqual([]);
  });
  it('mengganti kode yang dipecah Word, beberapa kode berdampingan, dan mengamankan tanda khusus', () => {
    const xml = '<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Nama: {{NA</w:t></w:r><w:r><w:t>MA</w:t></w:r><w:r><w:t xml:space="preserve">}}, {{ALAMAT}} / {{AW</w:t></w:r><w:r><w:t>AL}}. {{LAIN}} A &amp; B</w:t></w:r></w:p>';
    expect(kodeDiXml(xml)).toEqual(['NAMA', 'ALAMAT', 'AWAL', 'LAIN']);
    const h = isiXml(xml, isianSurat(x));
    expect(h.replace(/<[^>]+>/g, '')).toBe('Nama: BUDI SANTOSO, Jl. A &amp; B &lt;RT 1&gt; / 24 November 2026. {{LAIN}} A &amp; B');
    expect(h).toContain('<w:rPr><w:b/></w:rPr><w:t xml:space="preserve">Nama: BUDI SANTOSO</w:t>');
    expect(isiXml('<w:t>{{NAMA}}</w:t>', { NAMA: '$& {{AWAL}}' })).toContain('$&amp; {{AWAL}}');
  });
  it('isian bawaan', () => {
    expect([jabatanSurat('Operator DT'), jabatanSurat('Mechanic'), deptSurat('Production', 'PKWT'), deptSurat('Production', 'PKWTT'), deptSurat('Plant', 'PKWT')]).toEqual(['OPERATOR DUMP TRUCK (DT)', 'MECHANIC', 'OPERATION', 'PRODUKSI', 'PLANT']);
    expect([rosterBawaan('Helper Mechanic'), rosterBawaan('Operator Excavator'), rosterBawaan('Checker'), penerimaanBawaan('Lokal'), penerimaanBawaan('Kiriman')]).toEqual(['13', '20', '', 'BONTANG/LOKAL', '']);
    expect(namaBerkas({ ...x, nama: 'A/B' })).toBe('PKWT PT REP 24 NOVEMBER 2026 - A B.docx');
  });
});
