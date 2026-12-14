import { useEffect, useState } from 'react';
import { supabase } from './supabase';
import { MOD_ABSENSI } from './absensi.js';

// Absensi yang diisi saat tidak ada sinyal disimpan di perangkat sebagai antrean perubahan per sel
// (baris + tanggal + kode), lalu dikirim otomatis saat online. Yang dikirim hanya sel yang diubah,
// digabung ke data terbaru di server, supaya isian orang lain di baris yang sama tidak tertimpa.
// Tiap sel juga mencatat Periode + Nama (+ AMODI) barisnya: bila baris itu sudah berganti orang
// (mis. absensi periode itu diimpor ulang), isian TIDAK dikirim, supaya tidak masuk ke orang yang salah.
const KUNCI = 'rep.absensi.antrean';
const PERISTIWA = 'rep-absensi-antrean';

export function bacaAntrean() {
  try { const v = JSON.parse(localStorage.getItem(KUNCI)); return Array.isArray(v) ? v : []; } catch { return []; }
}
function tulisAntrean(list) {
  try { localStorage.setItem(KUNCI, JSON.stringify(list)); } catch { /* penyimpanan penuh/tidak tersedia */ }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(PERISTIWA));
}

/**
 * Tambahkan perubahan ke antrean. Sel yang sama (baris + tanggal) memakai nilai terakhir.
 * p: { row_index, hari, kode, periode, nama, amodi, user_id }
 */
export function tambahAntrean(perubahan) {
  const peta = new Map(bacaAntrean().map(p => [`${p.row_index}:${p.hari}`, p]));
  perubahan.forEach(p => peta.set(`${p.row_index}:${p.hari}`, {
    row_index: p.row_index, hari: String(p.hari), kode: p.kode || '', waktu: Date.now(),
    periode: p.periode || '', nama: p.nama || '', amodi: p.amodi || '', user_id: p.user_id || ''
  }));
  tulisAntrean([...peta.values()]);
}

/** Buang sel dari antrean (dipakai setelah sel yang sama berhasil disimpan langsung secara online). */
export function hapusDariAntrean(sel) {
  const buang = new Set(sel.map(s => `${s.row_index}:${s.hari}`));
  const sisa = bacaAntrean();
  const baru = sisa.filter(p => !buang.has(`${p.row_index}:${p.hari}`));
  if (baru.length !== sisa.length) tulisAntrean(baru);
}

/** Terapkan antrean ke isi satu baris (dipakai saat mengirim dan saat menampilkan). */
export function terapkanAntrean(data, patch) {
  const hasil = { ...(data || {}) };
  patch.forEach(p => { if (p.kode) hasil[p.hari] = p.kode; else delete hasil[p.hari]; });
  return hasil;
}

const teks = v => String(v ?? '').trim().toUpperCase();
/** Apakah baris server masih orang & periode yang sama dengan saat sel diisi. */
export function barisMasihSama(dataServer, p) {
  if (!dataServer) return false;
  if (p.periode && teks(dataServer.Periode) !== teks(p.periode)) return false;
  if (p.nama && teks(dataServer.Nama) !== teks(p.nama)) return false;
  if (p.amodi && dataServer.AMODI && teks(dataServer.AMODI) !== teks(p.amodi)) return false;
  return true;
}

/** Galat karena jaringan (bukan karena ditolak server). */
export const galatJaringan = e => (typeof navigator !== 'undefined' && navigator.onLine === false) || /failed to fetch|networkerror|load failed|network request failed|fetch failed/i.test(String(e?.message || e));

let sedangKirim = null;
/**
 * Kirim antrean milik akun ini. Hasil: { terkirim, gagal: [{ nama, alasan }] }.
 * Galat jaringan → dilempar, antrean tetap. Baris yang berubah orang, sudah dihapus, atau ditolak server
 * → dibuang dari antrean dan dilaporkan, supaya tidak menahan isian lain selamanya.
 * Isian akun lain di perangkat yang sama tidak dikirim oleh akun ini.
 */
export function kirimAntrean(userId) {
  if (sedangKirim) return sedangKirim;
  sedangKirim = (async () => {
    const antrean = bacaAntrean().filter(p => !p.user_id || !userId || p.user_id === userId);
    if (!antrean.length || !supabase) return { terkirim: 0, gagal: [] };
    const perBaris = new Map();
    antrean.forEach(p => { if (!perBaris.has(p.row_index)) perBaris.set(p.row_index, []); perBaris.get(p.row_index).push(p); });
    const { data: rows, error } = await supabase.from('app_data').select('row_index,data').eq('module', MOD_ABSENSI).in('row_index', [...perBaris.keys()]);
    if (error) throw error;
    const ada = new Map((rows || []).map(r => [r.row_index, r.data]));
    const kirim = []; const gagal = []; let terkirim = 0;
    perBaris.forEach((patch, ri) => {
      const label = patch[0].nama || `baris ${ri}`;
      if (!ada.has(ri)) { gagal.push({ nama: label, alasan: 'baris sudah dihapus' }); return; }
      const cocok = patch.filter(p => barisMasihSama(ada.get(ri), p));
      if (cocok.length < patch.length) gagal.push({ nama: label, alasan: 'data absensi periode ini sudah diimpor ulang' });
      if (cocok.length) kirim.push({ row: { module: MOD_ABSENSI, row_index: ri, data: terapkanAntrean(ada.get(ri), cocok), updated_at: new Date().toISOString() }, n: cocok.length, label });
    });
    for (let i = 0; i < kirim.length; i += 100) {
      const bagian = kirim.slice(i, i + 100);
      const { error: e } = await supabase.from('app_data').upsert(bagian.map(k => k.row), { onConflict: 'module,row_index' });
      if (!e) { terkirim += bagian.reduce((s, k) => s + k.n, 0); continue; }
      if (galatJaringan(e)) throw e;
      // Ditolak server (mis. izin dicabut): coba satu per satu supaya baris lain tetap terkirim.
      for (const k of bagian) {
        const { error: e1 } = await supabase.from('app_data').upsert(k.row, { onConflict: 'module,row_index' });
        if (!e1) terkirim += k.n;
        else if (galatJaringan(e1)) throw e1;
        else gagal.push({ nama: k.label, alasan: `ditolak server: ${e1.message}` });
      }
    }
    // Hapus semua yang sudah diproses (terkirim/dibuang); isian yang masuk selama proses kirim tetap di antrean.
    const selesai = new Set(antrean.map(p => `${p.row_index}:${p.hari}:${p.waktu}`));
    tulisAntrean(bacaAntrean().filter(p => !selesai.has(`${p.row_index}:${p.hari}:${p.waktu}`)));
    return { terkirim, gagal };
  })().finally(() => { sedangKirim = null; });
  return sedangKirim;
}

export const ringkasGagal = gagal => (gagal.length ? ` ${gagal.length} isian tidak dikirim (${gagal.slice(0, 3).map(g => `${g.nama}: ${g.alasan}`).join('; ')}${gagal.length > 3 ? '; ...' : ''}).` : '');

/** Isi antrean terkini; komponen ikut diperbarui saat antrean berubah. */
export function useAntrean() {
  const [list, setList] = useState(bacaAntrean);
  useEffect(() => {
    const f = () => setList(bacaAntrean());
    window.addEventListener(PERISTIWA, f); window.addEventListener('storage', f);
    return () => { window.removeEventListener(PERISTIWA, f); window.removeEventListener('storage', f); };
  }, []);
  return list;
}

/** Kirim antrean saat aplikasi dibuka, saat kembali online, dan tiap 2 menit selama masih ada antrean. */
export function useSinkronAbsensi(userId, onHasil) {
  useEffect(() => {
    if (!userId) return undefined;
    let mati = false;
    const coba = async () => {
      if (!bacaAntrean().length || (typeof navigator !== 'undefined' && navigator.onLine === false)) return;
      try { const h = await kirimAntrean(userId); if (!mati && (h.terkirim || h.gagal.length)) onHasil?.(h); } catch { /* jaringan: coba lagi nanti */ }
    };
    coba();
    window.addEventListener('online', coba);
    const t = setInterval(coba, 120000);
    return () => { mati = true; window.removeEventListener('online', coba); clearInterval(t); };
  }, [userId]); // eslint-disable-line react-hooks/exhaustive-deps
}
