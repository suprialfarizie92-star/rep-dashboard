// Salinan data terakhir di perangkat (IndexedDB) supaya dashboard langsung tampil saat dibuka,
// lalu diperbarui dari server di latar belakang. Salinan dihapus saat pengguna keluar.
const DB = 'rep-cache';
const STORE = 'overview';

function buka() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('IndexedDB tidak tersedia')); return; }
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function jalankan(mode, kerja) {
  const db = await buka();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const hasil = kerja(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(hasil?.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

/** Data tersimpan milik akun ini, atau null. Tidak pernah melempar error. */
export async function bacaCache(userId) {
  try {
    const v = await jalankan('readonly', s => s.get(userId));
    return v && Array.isArray(v.rows) ? v : null;
  } catch { return null; }
}

export async function simpanCache(userId, rows) {
  try { await jalankan('readwrite', s => s.put({ rows, waktu: Date.now() }, userId)); } catch { /* cache hanya pelengkap */ }
}

/** Profil & izin terakhir: dipakai saat aplikasi dibuka tanpa sinyal, supaya menu (mis. Absensi) tetap muncul. */
export async function bacaProfilCache(userId) {
  try { return (await jalankan('readonly', s => s.get(`profil:${userId}`))) || null; } catch { return null; }
}
export async function simpanProfilCache(userId, profile, permissions) {
  try { await jalankan('readwrite', s => s.put({ profile, permissions }, `profil:${userId}`)); } catch { /* abaikan */ }
}

export async function hapusCache() {
  try { await jalankan('readwrite', s => s.clear()); } catch { /* abaikan */ }
}

/**
 * Terapkan satu perubahan realtime (INSERT/UPDATE/DELETE pada app_data) ke daftar baris di memori.
 * Baris dikenali lewat id; baris lama tanpa id dicocokkan lewat module + row_index.
 */
export function terapkanPerubahan(rows, ev) {
  const baru = ev.new && Object.keys(ev.new).length ? ev.new : null;
  const lama = ev.old && Object.keys(ev.old).length ? ev.old : null;
  const kunci = r => r && (r.id ?? `${r.module}#${r.row_index}`);
  const sama = (a, b) => (a.id && b.id ? a.id === b.id : a.module === b.module && a.row_index === b.row_index);
  if (ev.eventType === 'DELETE') {
    if (!lama) return rows;
    return rows.filter(r => !sama(r, lama));
  }
  if (!baru) return rows;
  const item = { id: baru.id, module: baru.module, row_index: baru.row_index, data: baru.data, updated_at: baru.updated_at };
  const i = rows.findIndex(r => sama(r, item) || (lama && kunci(r) === kunci(lama)));
  if (i === -1) return [...rows, item];
  const salin = rows.slice();
  salin[i] = item;
  return salin;
}
