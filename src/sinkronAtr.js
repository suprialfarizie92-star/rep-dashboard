// Menyalin ATR bulanan dari menu Absensi Harian ke menu ATR (Data_ATR).
// Fungsi murni: hanya menyusun rencana. Penulisan ke database dilakukan oleh pemanggil.
import { nk, rekap } from './absensi.js';

const BULAN3 = ['JAN', 'FEB', 'MAR', 'APR', 'MEI', 'JUN', 'JUL', 'AGU', 'SEP', 'OKT', 'NOV', 'DES'];
const angka = v => {
  if (v === null || v === undefined || v === '') return null;
  const s = String(v).trim(); const n = Number(s.replace('%', '').replace(',', '.'));
  if (!Number.isFinite(n)) return null;
  return s.endsWith('%') ? n / 100 : n; // "96,77%" -> 0,9677
};
const kunci = (rec, nama) => Object.keys(rec).find(k => nk(k) === nk(nama));
const ambil = (rec, ...namas) => { for (const n of namas) { const k = kunci(rec, n); if (k !== undefined && String(rec[k] ?? '').trim() !== '') return rec[k]; } return ''; };

// Nilai ATR lama bisa pecahan (0,936) atau persen (93,6). Gaya yang dominan dipertahankan.
const pakaiPecahan = baris => {
  let kecil = 0; let besar = 0;
  baris.forEach(r => [...BULAN3, 'YTD'].forEach(m => { const v = angka(r.data[kunci(r.data, m)]); if (v !== null && v > 0) { if (v <= 1.01) kecil++; else besar++; } }));
  return kecil >= besar;
};
const pecahan = v => (v === null ? null : v <= 1.5 ? v : v / 100);

/**
 * orang: [{amodi, nama, hari:[kode...]}] untuk satu periode 'YYYY-MM'
 * barisAtr: [{row_index, data}] dari modul Data_ATR
 * hasil: {bulan, updates:[{ri, nama, lama, baru, rec}], tidakCocok:[nama], tanpaData:n}
 */
export function rencanaSinkronAtr(orang, periode, barisAtr) {
  const m = Number(periode.slice(5)) - 1;
  const bulan = BULAN3[m];
  const frak = pakaiPecahan(barisAtr);
  const perId = new Map(); const perNama = new Map();
  barisAtr.forEach(r => {
    [ambil(r.data, 'NRP AMODI'), ambil(r.data, 'AMODI'), ambil(r.data, 'NRP')].map(x => nk(x)).filter(Boolean).forEach(id => { if (!perId.has(id)) perId.set(id, r); });
    const n = nk(ambil(r.data, 'Nama')); if (n) perNama.set(n, perNama.has(n) ? null : r); // null = nama ganda, tidak dipakai
  });
  const updates = []; const tidakCocok = []; let tanpaData = 0; const dipakai = new Set();
  orang.forEach(o => {
    const atr = rekap(o.hari).atr;
    if (atr === null || atr === undefined) { tanpaData++; return; }
    const hit = (o.amodi && perId.get(nk(o.amodi))) || perNama.get(nk(o.nama)) || null;
    if (!hit) { tidakCocok.push(o.nama); return; }
    if (dipakai.has(hit.row_index)) { tidakCocok.push(`${o.nama} (baris ATR sudah dipakai orang lain)`); return; }
    dipakai.add(hit.row_index);
    const rec = { ...hit.data };
    const kb = kunci(rec, bulan) || bulan;
    const lama = angka(rec[kb]);
    const baru = Number((frak ? atr : atr * 100).toFixed(frak ? 4 : 2));
    rec[kb] = baru;
    const nilai = BULAN3.map(b => pecahan(angka(rec[kunci(rec, b)]))).filter(v => v !== null);
    const ky = kunci(rec, 'YTD') || 'YTD';
    rec[ky] = nilai.length ? Number((nilai.reduce((a, b) => a + b, 0) / nilai.length * (frak ? 1 : 100)).toFixed(frak ? 5 : 3)) : '';
    updates.push({ ri: hit.row_index, nama: String(ambil(rec, 'Nama') || o.nama), lama: lama === null ? null : pecahan(lama), baru: atr, rec });
  });
  const beda = updates.filter(u => u.lama === null || Math.abs(u.lama - Number(u.baru.toFixed(4))) > 0.00005).length;
  return { bulan, updates, tidakCocok, tanpaData, beda };
}
