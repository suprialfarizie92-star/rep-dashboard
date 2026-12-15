import { MODULES } from './modules.js';
import { NAV } from './nav.js';

// Hak akses per MENU (sama dengan menu di sidebar). Mencentang satu menu otomatis membuka semua data di dalamnya.
// Di database, centang menu disimpan sebagai baris 'menu:<id>' (untuk tampilan) dan diterjemahkan ke izin data per modul
// (yang dipakai aturan keamanan database).
export const TES_KEY = 'Tes_Teori';
export const MENU_PREFIX = 'menu:';

const SHE = MODULES.map(m => m[0]).filter(k => k.startsWith('SHE_'));

// data  : modul data yang ikut terbuka (mengikuti centang LIHAT/UBAH menu)
// lihat : modul yang hanya perlu dibaca (mis. daftar karyawan untuk menyaring yang sudah resign)
const PETA = {
  karyawan: { data: ['Data_Karyawan'] },
  lisensi: { data: ['Data_Karyawan'] },
  unit: { data: ['Data_Unit', 'Data_LV & Bus'] },
  kompetensi: { data: ['Data_Kompetensi', 'Matriks_Kompetensi'], lihat: ['Data_Karyawan'] },
  atr: { data: ['Data_ATR'], lihat: ['Data_Karyawan'] },
  turnover: { data: ['Data_Resign'] },
  kontrak: { data: ['Data_Kontrak'], lihat: ['Data_Karyawan'] },
  manpower: { data: ['Data_Kebutuhan', 'Data_PICA'] },
  rekrutmen: { data: ['Data_Rekrutmen'] },
  training: { data: ['TNA_Plan', 'TNA_Realisasi'], lihat: ['Data_Karyawan'] },
  pembinaan: { data: ['REKAP_SP'], lihat: ['Data_Karyawan'] },
  rooster: { data: ['Rooster'], lihat: ['Data_Karyawan'] },
  absensi: { data: ['Data_Absensi'] },
  dokumen: { data: ['Data_Dokumen'], lihat: ['Data_Karyawan'] },
  analisis: { data: [], lihat: ['Data_Karyawan', 'Data_Resign', 'Data_Kontrak', 'Data_Kompetensi', 'Data_Unit', 'Data_LV & Bus', 'Data_PICA', 'TNA_Plan', 'TNA_Realisasi', 'SMKP_Temuan', 'SHE_MOM'] },
  laporan: { data: [...SHE, 'Data_KondisiFisik', 'Data_SL', 'Data_SS'], lihat: ['Data_Karyawan'] },
  spip: { data: ['Data_SPIP'] },
  smkp: { data: ['SMKP_Elemen', 'SMKP_Item', 'SMKP_Temuan', 'Data_SMKPDok', 'SMKP_TSP', 'SMKP_RKAB'] },
  input: { data: ['Data_Karyawan'], hanyaUbah: true } // tambah karyawan baru: perlu izin ubah Data Karyawan
};

// Menu yang muncul di daftar centang: semua menu sidebar kecuali Ringkasan (selalu tampil) dan Tes Teori (khusus HR, baris tersendiri).
export const MENU_AKSES = NAV.filter(n => PETA[n.id]).map(n => ({ id: n.id, label: n.label, hanyaUbah: !!PETA[n.id].hanyaUbah }));

export const kosongMenu = () => Object.fromEntries(MENU_AKSES.map(m => [m.id, { read: false, write: false }]));

/** Dari centang menu -> baris module_permissions: baris menu, baris data per modul, dan (khusus HR) Tes Teori. */
export function bangunBaris(userId, perms, role) {
  const modul = new Map(MODULES.map(m => [m[0], { read: false, write: false }]));
  const baris = [];
  MENU_AKSES.forEach(({ id, hanyaUbah }) => {
    const write = role !== 'viewer' && !!perms[id]?.write; // Viewer tidak pernah boleh mengubah data
    const read = write || (!hanyaUbah && !!perms[id]?.read);
    baris.push({ user_id: userId, module_key: MENU_PREFIX + id, can_read: read, can_write: write });
    if (!read) return;
    const p = PETA[id];
    (p.data || []).forEach(k => { const c = modul.get(k) || { read: false, write: false }; c.read = true; c.write = c.write || write; modul.set(k, c); });
    (p.lihat || []).forEach(k => { const c = modul.get(k) || { read: false, write: false }; c.read = true; modul.set(k, c); });
  });
  modul.forEach((v, k) => baris.push({ user_id: userId, module_key: k, can_read: v.read || v.write, can_write: v.write }));
  // Tes Teori hanya untuk peran HR; peran lain selalu dimatikan.
  const tes = role === 'hr' && !!perms[TES_KEY]?.write;
  baris.push({ user_id: userId, module_key: TES_KEY, can_read: tes, can_write: tes });
  return baris;
}

/** Dari baris module_permissions satu akun -> centang menu untuk ditampilkan di form. */
export function bacaMenu(baris) {
  const perms = kosongMenu();
  (baris || []).forEach(b => {
    if (b.module_key.startsWith(MENU_PREFIX)) {
      const id = b.module_key.slice(MENU_PREFIX.length);
      if (perms[id]) perms[id] = { read: b.can_read, write: b.can_write };
    } else if (b.module_key === TES_KEY) perms[TES_KEY] = { read: b.can_read, write: b.can_write };
  });
  return perms;
}

/**
 * Pratinjau akses efektif dari centang menu dan peran: apa yang terlihat, apa yang bisa diubah, dan bagian halaman yang
 * akan kosong atau terbatas. Memakai bangunBaris, jadi sama persis dengan yang disimpan ke database.
 */
export function pratinjauAkses(perms, role) {
  const baris = bangunBaris('x', perms || {}, role);
  const modul = new Map(baris.filter(b => !b.module_key.startsWith(MENU_PREFIX)).map(b => [b.module_key, b]));
  const bisaBaca = k => !!modul.get(k)?.can_read;
  const bisaUbah = k => !!modul.get(k)?.can_write;
  const terlihat = []; const tidak = [];
  MENU_AKSES.forEach(m => {
    const b = baris.find(x => x.module_key === MENU_PREFIX + m.id);
    if (b?.can_write) terlihat.push({ id: m.id, label: m.label, mode: 'ubah' });
    else if (b?.can_read) terlihat.push({ id: m.id, label: m.label, mode: 'lihat' });
    else tidak.push(m.label);
  });
  const catatan = [];
  const lihat = id => terlihat.some(x => x.id === id);
  if (!terlihat.length) catatan.push('Belum ada menu yang dicentang. Akun ini hanya akan melihat halaman Ringkasan yang hampir kosong.');
  if (role === 'viewer' && Object.values(perms || {}).some(p => p?.write)) catatan.push('Peran Viewer tidak bisa mengubah data. Centang Ubah diabaikan.');
  if (lihat('analisis')) {
    if (!bisaBaca('Data_Absensi')) catatan.push('Analisis: tab Tren ATR per grup, Perlu perhatian, dan bagian ATR di Ringkasan REP INDO akan kosong (butuh menu Absensi Harian).');
    if (!bisaBaca('REKAP_SP')) catatan.push('Analisis: masa berlaku SP tidak muncul di kalender (butuh menu Pembinaan Karyawan).');
    const tutup = [['Data_PICA', 'PICA'], ['SHE_MOM', 'MOM KKP'], ['SMKP_Temuan', 'temuan SMKP']].filter(([k]) => bisaUbah(k)).map(x => x[1]);
    catatan.push(tutup.length ? `Analisis, Tindak lanjut per PIC: tombol Selesai aktif untuk ${tutup.join(', ')}.` : 'Analisis, Tindak lanjut per PIC: hanya bisa melihat, tidak ada tombol Selesai.');
  }
  if (lihat('absensi') && !bisaUbah('Data_Absensi')) catatan.push('Absensi Harian: bisa melihat KPI, tetapi tidak bisa impor atau kirim ke ATR.');
  if (role !== 'hr' && role !== 'admin') catatan.push('Data pribadi karyawan (NIK, alamat, telepon, dan sejenisnya) disembunyikan; hanya HR dan Admin yang bisa melihatnya.');
  return { terlihat, tidak, bacaModul: [...modul.values()].filter(b => b.can_read).length, ubahModul: [...modul.values()].filter(b => b.can_write).length, catatan };
}
