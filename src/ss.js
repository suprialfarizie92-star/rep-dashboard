// Suggestion System (SS): form ide perbaikan (Form MSD/F-024 Revisi 2). Satu baris 'Data_SS' = satu ide.
// row_index = Number('YYYYMM tanggal usulan')*100 + urut (1..99).
export const MOD_SS = 'Data_SS';
export const KATEGORI = ['Quality', 'Cost', 'Delivery', 'Safety', 'Morale'];
export const PERBAIKAN = ['Menciptakan', 'Meningkatkan Standar', 'Mencontoh'];
export const KRITERIA = [
  ['ide', 'Ide', 'Keaslian'],
  ['rencana', 'Usaha', 'Perencanaan konsep pelaksanaan'],
  ['libat', 'Usaha', 'Keterlibatan'],
  ['proses', 'Usaha', 'Proses pelaksanaan'],
  ['sumber', 'Hasil', 'Sumber daya'],
  ['quality', 'Hasil', 'Quality'],
  ['cost', 'Hasil', 'Cost'],
  ['delivery', 'Hasil', 'Delivery'],
  ['she', 'Hasil', 'Safety, Health & Environment'],
  ['morale', 'Hasil', 'Morale']
];
export const PENILAI = [['dh', 'Dept Head'], ['pm', 'Project Mgr'], ['ho', 'Komite HO']];
export const kunciSS = (tgl, urut) => Number(String(tgl).slice(0, 7).replace('-', '')) * 100 + urut;
export const daftarSS = data => (data || []).filter(r => r.module === MOD_SS).map(r => ({ ...(r.data || {}), row_index: r.row_index })).filter(r => r.Judul || r.Pembuat);
export const hariIniSS = () => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
export const urlFoto = v => { const s = String(v ?? '').trim(); return /^https?:\/\/\S+$/i.test(s) ? s : ''; };
export const listFoto = v => (Array.isArray(v) ? v : [v]).map(urlFoto).filter(Boolean);
const n = v => { const x = Number(String(v ?? '').replace(',', '.')); return Number.isFinite(x) ? x : 0; };
export const totalPenilai = (rec, p) => KRITERIA.reduce((s, [k]) => s + n(((rec.Nilai || {})[k] || {})[p]), 0);
export const ssBaru = () => ({ Judul: '', Pembuat: '', NRP: '', Dept: 'SM - REP', Distrik: 'INDOMINCO', TglLaporan: hariIniSS(), TglUsulan: hariIniSS(), TglTemu: hariIniSS(), Hubungan: 'Pekerjaannya', Lokasi: '', Kategori: [], Masalah: '', UraianMasalah: '', Ide: '', Proses: '', Manfaat: '', Perbaikan: [], FotoSebelum: [], FotoSesudah: [], Atasan: { gl: { nama: '', tgl: '', status: '' }, sh: { nama: '', tgl: '', status: '' }, dh: { nama: '', tgl: '', status: '' } }, Nilai: {}, Komentar: {}, TotalNilai: '', Klas: '', Hadiah: '', NoIde: '' });
