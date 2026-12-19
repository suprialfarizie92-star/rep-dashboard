// Menyusun orang dan jadwal rooster dari data aplikasi. Dipakai halaman Rooster dan tombol "Terbitkan ke HP",
// jadi jadwal di HP selalu sama dengan yang tampil di halaman.
import { buildLaporan } from './laporan.js';
import { DEFAULT_CFG, groupFrom, isoToUtc, simulate, utcToIso } from './rooster.js';

export const GRUP_JABATAN = [['DT', 'Operator DT', /\bdt\b|dump ?truck/i], ['A2B', 'Operator A2B (Excavator, Dozer)', /a2b|excavator|dozer|doser/i], ['CHK', 'Checker', /checker/i], ['LAIN', 'Operator lain', /operator/i]];
export const grupOf = j => (GRUP_JABATAN.find(([, , re]) => re.test(String(j || ''))) || [null])[0];
export const nk = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
export const natural = (a, b) => String(a).localeCompare(String(b), 'id', { numeric: true });
const utc = d => (d instanceof Date && !Number.isNaN(d.getTime()) ? Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) : null);

export const barisRooster = data => data.filter(x => x.module === 'Rooster').map(x => ({ row_index: x.row_index, ...(x.data || {}) }));
export function bacaCfg(rows) {
  const r = rows.find(x => x.Jenis === 'config') || {};
  const n = (v, d) => (Number.isFinite(Number(v)) && v !== '' && v !== undefined ? Number(v) : d);
  return { min: n(r.Min, DEFAULT_CFG.min), kerja: n(r.Kerja, DEFAULT_CFG.kerja), cuti: n(r.Cuti, DEFAULT_CFG.cuti), ind: n(r.Ind, DEFAULT_CFG.ind), s1: n(r.S1, DEFAULT_CFG.s1), start: r.Start || DEFAULT_CFG.start, ref: r.Ref || '2026-12-01' };
}

/** Operator dan checker aktif pada bulan itu beserta setting roosternya. */
export function susunOrang(data, year, month, rows, cfg) {
  const recs = new Map(rows.filter(x => x.Jenis === 'orang').map(x => [x.Key, x]));
  return buildLaporan(data, year, month).aktif.filter(e => grupOf(e.jabatan)).map(e => {
    const key = nk(e.nama); const r = recs.get(key) || {};
    return { key, nik: e.amodi, nama: e.nama, jabatan: e.jabatan, grp: grupOf(e.jabatan), unit: r.Unit || '', shift: r.Shift || '', ref: r.Ref || cfg.ref, skip: r.Skip === 'Tidak', plans: Array.isArray(r.Plans) ? r.Plans : [], rec: r, from: utc(e.masuk) };
  });
}

/** Jadwal satu kelompok jabatan untuk satu bulan. */
export function simulasiGrup(persons, grp, cfg, year, month) {
  const fromT = Date.UTC(year, month, 1); const toT = Date.UTC(year, month + 1, 0);
  const list = persons.filter(p => p.grp === grp && !p.skip).sort((a, b) => (a.unit === 'SPARE') - (b.unit === 'SPARE') || natural(a.unit || '~', b.unit || '~') || a.nama.localeCompare(b.nama));
  const ppl = list.map((p, i) => ({
    key: p.key, g: p.shift ? groupFrom(['S1', 'S2', 'S3'].indexOf(p.shift), isoToUtc(p.ref) ?? fromT) : i % 3, from: p.from && p.from > fromT ? p.from : null, to: null,
    plans: p.plans.map(x => ({ a: isoToUtc(x.a), b: isoToUtc(x.b), i: isoToUtc(x.i) })).filter(x => Number.isFinite(x.a) && Number.isFinite(x.b))
  }));
  return { list, res: simulate(ppl, cfg, fromT, toT, 120) };
}

/** Jadwal semua kelompok untuk `n` bulan mulai (year, month), dalam bentuk yang diminta fungsi database terbitkan_rooster. */
export function jadwalTerbit(data, year, month, n = 3) {
  const rows = barisRooster(data), cfg = bacaCfg(rows), orang = new Map();
  let hari = 0;
  for (let m = 0; m < n; m += 1) {
    const awal = new Date(Date.UTC(year, month + m, 1)), y = awal.getUTCFullYear(), b = awal.getUTCMonth();
    const persons = susunOrang(data, y, b, rows, cfg), jumlah = new Date(Date.UTC(y, b + 1, 0)).getUTCDate();
    GRUP_JABATAN.forEach(([g]) => {
      const { list, res } = simulasiGrup(persons, g, cfg, y, b);
      list.forEach(p => {
        const o = orang.get(p.nik || p.key) || { nik: p.nik || '', nama: p.nama, unit: p.unit, kode: [] };
        while (o.kode.length < hari) o.kode.push('');
        o.kode.push(...res.codes[p.key]);
        orang.set(p.nik || p.key, o);
      });
    });
    hari += jumlah;
  }
  return { dari: utcToIso(Date.UTC(year, month, 1)), sampai: utcToIso(Date.UTC(year, month + n, 0)), baris: [...orang.values()] };
}
