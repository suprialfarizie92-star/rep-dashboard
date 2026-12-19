import { describe, it, expect } from 'vitest';
import { jenisAbsen, absenPalsu, sapTerlambat, susunTraining, rekapInduksi, jumlahLaporan, barisLaporan, hariKerja, susunSinkron, awalBulanWita, periodeSebelum, petaJabatan, ambilSemua, tentukanShiftDanKode, kepatuhanHarian, kepatuhanDept, riwayatUnit } from '../myRep.js';
import { barisRooster, bacaCfg, jadwalTerbit, simulasiGrup, susunOrang } from '../roosterData.js';
import { bolehMasukWeb, pesanGagalMasuk } from '../aksesWeb.js';

const matriks = [
  { row_index: 1, data: { Nama: 'Budi Santoso', AMODI: 'A1', Jabatan: 'Operator HD', Periode: '2026-12', 5: 'C' } },
  { row_index: 2, data: { Nama: 'Siti', AMODI: 'A2', Jabatan: 'Admin HR', Periode: '2026-12' } }
];
const orang = { b: { nama: 'Budi Santoso', nik: 'a1', dept: '' }, s: { nama: 'SITI', nik: '—', dept: '' }, x: { nama: 'Asing', nik: '—', dept: '' } };
const sinkron = absensi => susunSinkron({ absensi, matriks, periode: '2026-12', cariKaryawan: id => orang[id] });
const absen = (employee_id, client_time, lain = {}) => ({ employee_id, client_time, kind: 'in', ...lain });

describe('absen My REP', () => {
  it('membaca arah absen dari Android dan web-HP', () => {
    expect(jenisAbsen({ kind: 'in' })).toBe('in');
    expect(jenisAbsen({ kind: 'out' })).toBe('out');
    expect(jenisAbsen({ kind: 'presence', event_type: 'in' })).toBe('in');
    expect(jenisAbsen({ kind: 'presence', event_type: 'out' })).toBe('out');
  });
  it('mengisi sel kosong, mencocokkan NIK lalu nama, tanpa menimpa isian HR', () => {
    const h = sinkron([absen('b', '2026-12-05T00:00:00Z'), absen('b', '2026-12-07T15:00:00Z'), absen('s', '2026-12-07T00:00:00Z'), absen('x', '2026-12-07T00:00:00Z')]);
    expect(h.sudahTerisi).toBe(1);
    expect(h.diisi).toBe(2);
    expect(h.updates.find(u => u.row_index === 1).data).toMatchObject({ 5: 'C', 7: 'M' });
    expect(h.updates.find(u => u.row_index === 2).data[7]).toBe('W');
    expect(h.belumCocok).toEqual(['Asing']);
    expect(matriks[0].data[7]).toBeUndefined();
  });
  it('melewati absen pulang dan Fake GPS, lalu memakai absen sah berikutnya', () => {
    expect(sinkron([absen('b', '2026-12-08T00:00:00Z', { kind: 'presence', event_type: 'out' })]).diisi).toBe(0);
    const h = sinkron([absen('b', '2026-12-08T00:00:00Z', { is_mocked: true }), absen('b', '2026-12-08T15:30:00Z')]);
    expect([h.palsu, h.diisi, h.updates[0].data[8]]).toEqual([1, 1, 'M']);
    expect(absenPalsu({ status: 'rejected' })).toBe(true);
    expect(absenPalsu({ status: 'valid' })).toBe(false);
  });
  it('melewati jam HP yang tidak wajar tetapi menerima kiriman terlambat', () => {
    expect(sinkron([absen('b', '2026-12-20T00:00:00Z', { created_at: '2026-12-18T00:00:00Z' })]).janggal).toBe(1);
    expect(sinkron([absen('b', '2026-12-01T00:00:00Z', { created_at: '2026-12-18T00:00:00Z' })]).janggal).toBe(1);
    expect(sinkron([absen('b', '2026-12-16T00:00:00Z', { created_at: '2026-12-18T00:00:00Z' })]).diisi).toBe(1);
  });
  it('memasukkan masuk kerja lewat tengah malam ke hari shiftnya', () => {
    expect(hariKerja('2026-12-08T16:30:00Z')).toBe('2026-12-08'); // 9 Des 00.30 WITA
    expect(hariKerja('2026-12-08T21:00:00Z')).toBe('2026-12-09'); // 9 Des 05.00 WITA
    expect(sinkron([absen('b', '2026-12-08T16:30:00Z')]).updates[0].data).toMatchObject({ 8: 'M' });
  });
  it('mengikuti keputusan pengawas', () => {
    expect(absenPalsu({ status: 'flagged', review_status: 'DISETUJUI' })).toBe(false);
    expect(absenPalsu({ status: 'accepted', review_status: 'DITOLAK' })).toBe(true);
    expect(absenPalsu({ status: 'flagged', review_status: 'PERLU' })).toBe(true);
    expect(absenPalsu({ status: 'accepted', review_status: 'PERLU' })).toBe(false);
  });
  it('tidak menebak bila nama kembar di matriks', () => {
    const kembar = [1, 2].map(row_index => ({ row_index, data: { Nama: 'Ahmad', Periode: '2026-12' } }));
    const h = susunSinkron({ absensi: [absen('a', '2026-12-07T00:00:00Z')], matriks: kembar, periode: '2026-12', cariKaryawan: () => ({ nama: 'Ahmad', nik: '—' }) });
    expect([h.diisi, h.belumCocok]).toEqual([0, ['Ahmad']]);
  });
  it('memakai jabatan Data Karyawan untuk shift, bukan tulisan di matriks', () => {
    const jabatan = petaJabatan([{ module: 'Data_Karyawan', data: { Amodi: 'INRY1 ', Jabatan: 'Operator DT' } }, { module: 'Data_ATR', data: { Amodi: 'X', Jabatan: 'Y' } }]);
    expect([...jabatan]).toEqual([['inry1', 'Operator DT']]);
    const jalan = j => susunSinkron({
      absensi: [absen('a', '2026-12-07T09:30:00Z')], // Senin 17.30 WITA
      matriks: [{ row_index: 1, data: { Nama: 'Andi', AMODI: 'INRY1', Jabatan: 'Driver DT', Periode: '2026-12' } }],
      periode: '2026-12', cariKaryawan: () => ({ nama: 'Andi', nik: 'INRY1', dept: 'Production', jabatan: j })
    }).updates[0].data;
    expect(jalan(jabatan.get('inry1'))).toMatchObject({ 7: 'W', Jabatan: 'Driver DT' });
    expect(jalan('')[7]).toBe('M');
  });
  it('menghitung periode sebelumnya', () => {
    expect([periodeSebelum('2027-01'), periodeSebelum('2026-12')]).toEqual(['2026-12', '2026-11']);
  });
  it('memakai batas bulan WITA, hari mulai jam 04.00', () => {
    expect(sinkron([absen('s', '2026-11-30T20:30:00Z')]).updates[0].data[1]).toBe('W');
    expect(sinkron([absen('s', '2026-11-30T19:30:00Z')]).diisi).toBe(0);
    expect(awalBulanWita('2026-12')).toBe('2026-11-29T16:00:00.000Z');
    expect(tentukanShiftDanKode('Operator', '2026-12-18T10:00:00Z').kode).toBe('M');
  });
  it('mengambil lebih dari 1000 baris dan meneruskan error', async () => {
    const isi = Array.from({ length: 2300 }, (_, i) => i);
    const r = await ambilSemua(() => ({ range: async (a, b) => ({ data: isi.slice(a, b + 1), error: null }) }));
    expect(r.data).toEqual(isi);
    expect((await ambilSemua(() => ({ range: async () => ({ data: null, error: 'x' }) }))).error).toBe('x');
  });
});

describe('akses website', () => {
  it('ditentukan peran dan izin', () => {
    expect(bolehMasukWeb({ role: 'admin' }, [])).toBe(true);
    expect(bolehMasukWeb({ role: 'viewer' }, [{ can_read: true }])).toBe(true);
    expect(bolehMasukWeb({ role: 'viewer' }, [{ can_read: false, can_write: false }])).toBe(false);
    expect(bolehMasukWeb(null, [])).toBe(false);
  });
  it('menerjemahkan penolakan login Google', () => {
    expect(pesanGagalMasuk('#error=access_denied&error_code=signup_disabled&error_description=Signups+not+allowed')).toMatch(/belum terdaftar/);
    expect(pesanGagalMasuk('#access_token=abc')).toBe('');
  });
});

describe('pengembangan My REP', () => {
  it('menandai SAP yang lewat tenggat', () => {
    expect(sapTerlambat({ status: 'OPEN', due_date: '2026-12-18' }, '2026-12-19')).toBe(true);
    expect(sapTerlambat({ status: 'OPEN', due_date: '2026-12-19' }, '2026-12-19')).toBe(false);
    expect(sapTerlambat({ status: 'closed', due_date: '2026-12-01' }, '2026-12-19')).toBe(false);
  });
  it('mencatat kelulusan iPeak ke TNA tahun yang benar tanpa menimpa tanggal', () => {
    const cari = id => ({ a: { nik: 'A1', nama: 'A' }, b: { nik: 'A2', nama: 'B' }, c: { nik: 'A3', nama: 'C' } })[id];
    const realisasi = [{ row_index: 1, data: { AMODI: 'a1', 'LOTO ': '' } }, { row_index: 2, data: { AMODI: 'A2', 'LOTO ': '2026-01-01' } }, { row_index: 202700001, data: { AMODI: 'A1', Tahun: 2027, 'LOTO ': '' } }];
    const h = susunTraining({ training: 'LOTO', cariKaryawan: cari, realisasi, hasil: [{ employee_id: 'a', created_at: '2026-12-10T00:00:00Z' }, { employee_id: 'a', created_at: '2026-12-05T00:00:00Z' }, { employee_id: 'b', created_at: '2026-12-05T00:00:00Z' }, { employee_id: 'c', created_at: '2026-12-05T00:00:00Z' }] });
    expect(h.updates).toEqual([{ row_index: 1, data: { AMODI: 'a1', 'LOTO ': '2026-12-05' }, versi: undefined }]);
    expect(h.sudahAda).toBe(1);
    expect(h.belumCocok).toEqual(['C']);
  });
  it('menjumlah laporan bulanan', () => {
    const t = jumlahLaporan([{ dept: 'A', hari_hadir: 3, hari_ftw: 3 }, { dept: 'B', hari_hadir: 1, hari_ftw: 0 }]);
    expect(barisLaporan(t)).toMatchObject({ dept: 'TOTAL', hari_hadir: 4, ftwPct: '75,0%', p2hPct: '—' });
  });

  it('merekap induksi dari materi aktif saja', () => {
    const materi = [{ id: 'a', jenis: 'INDUKSI', active: true }, { id: 'b', jenis: 'INDUKSI', active: true }, { id: 'c', jenis: 'INDUKSI', active: false }, { id: 's', jenis: 'SOAL_INDUKSI', active: true }, { id: 'r', jenis: 'REFRESH', active: true }];
    const employees = [{ id: 1, full_name: 'Ani' }, { id: 2, full_name: 'Budi' }, { id: 3, full_name: 'Cici' }, { id: 4, full_name: 'Doni', active: false }];
    const h = (employee_id, material_id, score, passed) => ({ employee_id, material_id, score, passed });
    const r = rekapInduksi({ materi, employees, hasil: [h(1, 'a', 100, true), h(1, 'b', 100, true), h(1, 's', 60, false), h(1, 's', 80, true), h(2, 'a', 100, true), h(2, 'c', 100, true), h(3, 'r', 100, true)] });
    expect(r.map(x => [x.nama, x.dibaca, x.jumlah, x.nilai, x.status])).toEqual([['Budi', 1, 2, null, 'MEMBACA'], ['Cici', 0, 2, null, 'BELUM MULAI'], ['Ani', 2, 2, 80, 'LULUS']]);
  });
});

describe('kepatuhan harian', () => {
  const emp = [['e1', 'A1', 'Budi', 'PROD', 'Operator DT'], ['e2', 'A2', 'Siti', 'SHE', 'Admin SHE'], ['e3', 'A3', 'Andi', 'PROD', 'Driver Sarana'], ['e4', 'A4', 'Libur', 'PROD', 'Checker']];
  const employees = emp.map(([id]) => ({ id, active: true })), cariKaryawan = id => { const e = emp.find(x => x[0] === id); return { nik: e[1], nama: e[2], dept: e[3], jabatan: e[4] }; };
  const b = kepatuhanHarian({
    employees, cariKaryawan, tanggal: '2026-12-10',
    absensi: [{ employee_id: 'e1', kind: 'in', client_time: '2026-12-10T17:30:00Z' }, { employee_id: 'e2', kind: 'in', client_time: '2026-12-09T23:00:00Z' }, { employee_id: 'e4', kind: 'in', client_time: '2026-12-10T01:00:00Z', is_mocked: true }],
    ftw: [{ employee_id: 'e1', fit_result: 'FIT', submitted_at: '2026-12-10T17:00:00Z' }, { employee_id: 'e2', fit_result: 'PANTAU', submitted_at: '2026-12-09T23:00:00Z' }],
    p2h: [], matriks: [{ data: { Periode: '2026-12', AMODI: 'a3 ', 10: 'M' } }, { data: { Periode: '2026-12', AMODI: 'A4', 10: 'C' } }]
  });
  it('menghitung yang bekerja dari absen HP dan matriks, termasuk shift lewat tengah malam', () => {
    expect(b.map(r => [r.nama, r.sumber, r.ftw, r.p2h, r.lengkap])).toEqual([['Andi', 'Matriks absensi', null, false, false], ['Budi', 'Absen HP', 'FIT', false, false], ['Siti', 'Absen HP', 'PANTAU', null, true]]);
  });
  it('merangkum per departemen dan total', () => {
    expect(kepatuhanDept(b)).toEqual([{ dept: 'PROD', bekerja: 2, ftw: 1, wajib: 2, p2h: 0, lengkap: 0 }, { dept: 'SHE', bekerja: 1, ftw: 1, wajib: 0, p2h: 0, lengkap: 1 }, { dept: 'TOTAL', bekerja: 3, ftw: 2, wajib: 2, p2h: 0, lengkap: 1 }]);
    expect(kepatuhanDept([])).toEqual([]);
  });
});

describe('riwayat unit', () => {
  it('menyatukan penulisan nomor unit dan mengurutkan yang paling sering rusak', () => {
    const u = riwayatUnit({
      p2h: [{ id: 1, unit_code: 'DT 01', unit_type: 'Dump Truck', hm_km: '100', condition_status: 'LAYAK', submitted_at: '2026-12-01' }, { id: 2, unit_code: 'dt-01', hm_km: '120', condition_status: 'PERLU_PERBAIKAN', submitted_at: '2026-12-03' }, { id: 3, unit_code: 'EX 9', condition_status: 'LAYAK', submitted_at: '2026-12-05' }],
      breakdown: [{ id: 4, hull_no: 'DT01', status: 'OPEN', created_at: '2026-12-04' }, { id: 5, hull_no: ' ', status: 'OPEN', created_at: '2026-12-04' }]
    });
    expect(u.map(x => [x.key, x.jenis, x.p2h, x.temuan, x.rusak, x.terbuka, x.hm?.nilai])).toEqual([['DT01', 'Dump Truck', 2, 1, 1, 1, '120'], ['EX9', '', 1, 0, 0, 0, undefined]]);
    expect(u[0].kejadian.map(x => x.r.id)).toEqual([4, 2, 1]);
  });
});

describe('jadwal rooster untuk HP', () => {
  const orang = (n, jabatan) => ({ module: 'Data_Karyawan', row_index: n, data: { AMODI: `A${n}`, Nama: `Orang ${n}`, Jabatan: jabatan } });
  const data = [orang(1, 'Operator DT'), orang(2, 'Operator DT'), orang(3, 'Checker'), orang(4, 'Admin HR')];
  it('sama dengan yang tampil di halaman Rooster, tiga bulan berturut-turut', () => {
    const { dari, sampai, baris } = jadwalTerbit(data, 2026, 11);
    expect([dari, sampai]).toEqual(['2026-12-01', '2027-02-28']);
    expect(baris.map(b => b.nik).sort()).toEqual(['A1', 'A2', 'A3']);
    baris.forEach(b => expect(b.kode).toHaveLength(31 + 31 + 28));
    const rows = barisRooster(data), cfg = bacaCfg(rows), jan = simulasiGrup(susunOrang(data, 2027, 0, rows, cfg), 'DT', cfg, 2027, 0);
    expect(jan.list).toHaveLength(2);
    jan.list.forEach(p => expect(baris.find(b => b.nik === p.nik).kode.slice(31, 62)).toEqual(jan.res.codes[p.key]));
  });
});
