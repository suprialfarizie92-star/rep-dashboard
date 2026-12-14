import { supabase } from './supabase';
import { MODULES } from './modules.js';
import { arrangeEmployee, virtualValue } from './employeeColumns.js';

// Backup data ke Excel: semua menu (MODULES) ditambah data yang tidak punya menu sendiri.
export const EXTRA = [
  ['TNA_Katalog', 'Training Baru (katalog)', 'app'],
  ['@private', 'Data Pribadi (rahasia)', 'private'],
  ['tes_paket', 'Tes Teori - Paket', 'table'],
  ['tes_sesi', 'Tes Teori - Sesi', 'table'],
  ['tes_soal', 'Tes Teori - Soal', 'table'],
  ['tes_peserta', 'Tes Teori - Peserta', 'table'],
  ['tes_hasil', 'Tes Teori - Hasil', 'table']
];
export const ALL_EXPORT = [...MODULES.map(([k, l]) => [k, l, 'app']), ...EXTRA];

const LAST = 'rep.backup.last';
const EVERY = 'rep.backup.every';
const rd = k => { try { return localStorage.getItem(k); } catch { return null; } };
const wt = (k, v) => { try { localStorage.setItem(k, v); } catch { /* abaikan */ } };
export const lastBackup = () => { const v = rd(LAST); const d = v ? new Date(v) : null; return d && !Number.isNaN(d.getTime()) ? d : null; };
export const getEvery = () => { const v = rd(EVERY); return v === null ? 7 : Number(v) || 0; }; // hari; 0 = tidak mengingatkan
export const setEvery = n => wt(EVERY, String(n));
export const daysSince = d => Math.floor((Date.now() - d.getTime()) / 86400000);
export const fmtTgl = d => d.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
export function backupReminder() {
  const n = getEvery(); if (!n) return '';
  const d = lastBackup();
  if (!d) return 'Data belum pernah di-backup. Buka Pengaturan, lalu Unduh Data Excel, dan klik Backup Lengkap.';
  const s = daysSince(d);
  return s >= n ? `Sudah ${s} hari sejak backup terakhir (${fmtTgl(d)}). Buka Pengaturan, lalu Unduh Data Excel, untuk backup lagi.` : '';
}

const localDate = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const cell = v => (v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v).slice(0, 32000) : typeof v === 'string' ? v.slice(0, 32000) : v);

async function pages(make) {
  const out = []; let from = 0;
  for (;;) {
    const { data, error } = await make().range(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...(data || [])); from += (data || []).length;
    if (!data || data.length < 1000) break;
  }
  return out;
}

async function sheetOf(key, type) {
  if (type === 'app') {
    const rows = await pages(() => supabase.from('app_data').select('row_index,data').eq('module', key).order('row_index', { ascending: true }));
    const head = [...new Set(rows.flatMap(r => Object.keys(r.data || {})))];
    if (key === 'Data_Karyawan' && head.length) {
      // Data Karyawan: urutan dan judul kolom sama dengan tampilan website; kolom tanggal diberi format dd/mm/yyyy.
      const cols = arrangeEmployee(head);
      const dateCol = cols.map(c => !c.startsWith('#') && /tanggal|tgl|kontrak|simpol|simper|authority|escorting|highrisk|powertools|berlaku|resign/i.test(c));
      const aoa = [cols.map(c => cols.labels[c] ?? c), ...rows.map((r, i) => cols.map(c => (c.startsWith('#') ? virtualValue(c, r.data, i + 1) : cell(r.data?.[c]))))];
      return { n: rows.length, aoa, dateCol };
    }
    return { n: rows.length, aoa: head.length ? [head, ...rows.map(r => head.map(h => cell(r.data?.[h])))] : [['Tidak ada data']] };
  }
  if (type === 'private') {
    const rows = await pages(() => supabase.from('app_private_data').select('module,row_index,data').order('module', { ascending: true }).order('row_index', { ascending: true }));
    const head = [...new Set(rows.flatMap(r => Object.keys(r.data || {})))];
    return { n: rows.length, aoa: rows.length ? [['Modul', 'row_index', ...head], ...rows.map(r => [r.module, r.row_index, ...head.map(h => cell(r.data?.[h]))])] : [['Tidak ada data']] };
  }
  let rows;
  try { rows = await pages(() => supabase.from(key).select('*').order('created_at', { ascending: true })); } catch { rows = await pages(() => supabase.from(key).select('*')); }
  const head = [...new Set(rows.flatMap(r => Object.keys(r)))];
  return { n: rows.length, aoa: head.length ? [head, ...rows.map(r => head.map(h => cell(r[h])))] : [['Tidak ada data']] };
}

/** Membuat satu file Excel dari sheet terpilih. Sheet yang gagal dibaca dicatat, tidak menghentikan backup. */
export async function exportBackup(selected, { full = false, onProgress } = {}) {
  if (!supabase) throw new Error('Supabase belum dikonfigurasi.');
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new(); const used = new Set(['Info Backup']); const info = []; const failed = [];
  const list = ALL_EXPORT.filter(([k]) => selected.includes(k));
  for (let i = 0; i < list.length; i += 1) {
    const [key, label, type] = list[i];
    onProgress && onProgress(`${i + 1}/${list.length}: ${label}`);
    let name = String(label).replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 31) || 'Data'; const base = name; let s = 2;
    while (used.has(name)) { const t = `_${s++}`; name = `${base.slice(0, 31 - t.length)}${t}`; }
    used.add(name);
    try {
      const r = await sheetOf(key, type);
      const ws = XLSX.utils.aoa_to_sheet(r.aoa);
      if (r.dateCol) {
        // Tanggal disimpan sebagai angka tanggal Excel dengan format dd/mm/yyyy.
        r.aoa.slice(1).forEach((row, ri) => row.forEach((v, ci) => {
          if (!r.dateCol[ci]) return;
          const sn = typeof v === 'number' && v > 20000 && v < 80000 ? v : (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? Math.round(Date.UTC(+v.slice(0, 4), +v.slice(5, 7) - 1, +v.slice(8, 10)) / 86400000) + 25569 : null);
          const c = ws[XLSX.utils.encode_cell({ r: ri + 1, c: ci })];
          if (sn !== null && c) { c.t = 'n'; c.v = sn; c.z = 'dd/mm/yyyy'; delete c.w; }
        }));
        ws['!cols'] = r.aoa[0].map(h => ({ wch: Math.min(Math.max(String(h).length + 4, 12), 36) }));
      }
      XLSX.utils.book_append_sheet(wb, ws, name);
      info.push([name, label, r.n, 'OK']);
    } catch (e) {
      failed.push(`${label}: ${e.message}`);
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Gagal dibaca'], [e.message]]), name);
      info.push([name, label, 0, `Gagal: ${e.message}`]);
    }
  }
  const stamp = new Date();
  const infoSheet = XLSX.utils.aoa_to_sheet([
    ['Backup data REP'], ['Dibuat', stamp.toLocaleString('id-ID')], ['Jenis', full ? 'Backup lengkap' : 'Sheet terpilih'], ['Jumlah sheet', list.length], [],
    ['Sheet', 'Menu / data', 'Jumlah baris', 'Status'], ...info
  ]);
  infoSheet['!cols'] = [{ wch: 30 }, { wch: 44 }, { wch: 14 }, { wch: 40 }];
  XLSX.utils.book_append_sheet(wb, infoSheet, 'Info Backup');
  wb.SheetNames = ['Info Backup', ...wb.SheetNames.filter(n => n !== 'Info Backup')];
  XLSX.writeFile(wb, `REP_${full ? 'Backup_Lengkap' : 'Data_Terpilih'}_${localDate()}.xlsx`);
  if (full && !failed.length) wt(LAST, stamp.toISOString());
  return { total: list.length, failed };
}
