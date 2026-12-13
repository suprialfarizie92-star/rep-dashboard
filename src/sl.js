// SL Report: laporan Safety Leadership Group Leader (GL) subkon, per bulan. Satu baris 'Data_SL' = satu GL pada satu bulan.
// row_index = Number('YYYYMM')*100 + nomor urut (1..99).
// Isi: { Periode:'2026-11', Nama, NRP, Departemen, Jabatan, SKKP:'POP'|'SKKP', Bridging:'LULUS'|'TIDAK', Demerit:0|0.25|0.1, LPI, DeskInsiden,
//        Merit:0|0.25, NoSS, DeskSS, Ket, Minggu:[{hadir,insp,sap,cc} x4] }
// Aturan (disalin dari file Excel REKAPAN SL):
//  target inspeksi dan C&C per minggu = hari hadir > 2 ? 1 : hari hadir (hadir 0 = tidak ada target / N/A)
//  target SAP sebulan (dari total hari hadir) = < 4 hari: 0 (N/A), 4-20 hari: 4, >= 21 hari: 8
//  pencapaian = realisasi / target, maksimum 1,25; Inspeksi = rata-rata minggu, SAP = total sebulan, C&C = nilai minggu tertinggi
//  Final verifikasi = MIN(inspeksi, SAP, C&C) - demerit; Final PJO = final + merit; <= 80% LEVEL 1, < 100% LEVEL 2, >= 100% LEVEL 3
export const MOD_SL = 'Data_SL';
export const MINGGU_SL = [1, 2, 3, 4];
// Data harian: Harian = { '<tanggal>': { h: 1|0 (hadir), i: inspeksi, s: SAP, c: C&C } }. Total mingguan dijumlah otomatis:
// minggu I tanggal 1-7, II 8-14, III 15-21, IV 22-31 (sama dengan sheet per GL di Excel asli).
export const HARI_MINGGU = [[1, 7], [8, 14], [15, 21], [22, 31]];
export const hariDalamBulan = periode => { const [y, m] = String(periode).split('-').map(Number); return new Date(y, m, 0).getDate(); };
export const mingguDari = rec => {
  if (!rec.Harian) return rec.Minggu || [];
  return HARI_MINGGU.map(([a, b]) => { const o = { hadir: 0, insp: 0, sap: 0, cc: 0 }; for (let d = a; d <= b; d += 1) { const e = rec.Harian[d] || {}; o.hadir += num(e.h); o.insp += num(e.i); o.sap += num(e.s); o.cc += num(e.c); } return o; });
};
export const kunciSL = (periode, no) => Number(String(periode).replace('-', '')) * 100 + no;
export const daftarSL = data => (data || []).filter(r => r.module === MOD_SL).map(r => ({ ...(r.data || {}), row_index: r.row_index })).filter(r => r.Periode);
export const num = v => { const n = Number(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };
const cap = x => Math.min(x, 1.25);
const rata = a => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);

export function hitungSL(rec) {
  const mw = mingguDari(rec); const mg = MINGGU_SL.map(i => { const m = mw[i - 1] || {}; return { hadir: num(m.hadir), insp: num(m.insp), sap: num(m.sap), cc: num(m.cc) }; });
  const hadirTot = mg.reduce((s, m) => s + m.hadir, 0);
  const sapTot = mg.reduce((s, m) => s + m.sap, 0);
  const tSap = hadirTot < 4 ? 0 : hadirTot >= 21 ? 8 : 4;
  const minggu = mg.map(m => { const t = m.hadir > 2 ? 1 : m.hadir; return { ...m, target: t, pI: t > 0 ? cap(m.insp / t) : null, pC: t > 0 ? cap(m.cc / t) : null }; });
  const pI = rata(minggu.filter(m => m.pI != null).map(m => m.pI));
  const pS = tSap > 0 ? cap(sapTot / tSap) : null;
  const cs = minggu.filter(m => m.pC != null).map(m => m.pC);
  const pC = cs.length ? Math.max(...cs) : null;
  const ada = [pI, pS, pC].filter(x => x != null);
  const dem = num(rec.Demerit), mer = num(rec.Merit);
  const dasar = ada.length ? Math.min(...ada) : null;
  const final = dasar == null ? null : dasar - dem;
  const pjo = final == null ? null : final + mer;
  const level = pjo == null ? '' : pjo <= 0.8 + 1e-9 ? 'LEVEL 1' : pjo < 1 - 1e-9 ? 'LEVEL 2' : 'LEVEL 3';
  return { minggu, hadirTot, sapTot, tSap, pI, pS, pC, dem, mer, final, pjo, level };
}
export const persenSL = v => (v == null ? 'N/A' : `${(v * 100).toFixed(1).replace('.', ',')}%`);
export const periodeSL = () => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 7);
export const labelBulan = p => { const [y, m] = String(p).split('-'); return ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'][Number(m) - 1] + ' ' + y; };
export const glBaru = () => ({ Nama: '', NRP: '', Departemen: 'REP', Jabatan: '', SKKP: 'POP', Bridging: 'LULUS', Demerit: 0, LPI: '', DeskInsiden: '', Merit: 0, NoSS: '', DeskSS: '', Ket: '', Harian: {} });
