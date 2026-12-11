import { isResigned, licenseDocs, norm, val } from './utils.js';

// Dokumen karyawan: berkasnya disimpan di Google Drive, dashboard hanya menyimpan tautannya.
// Tautan disimpan di modul terpisah 'Data_Dokumen' (satu baris per karyawan, dikenali lewat AMODI),
// jadi impor Excel Data Karyawan tidak pernah menyentuhnya. Kolom tanggal lisensi di Data Karyawan tidak diubah.
export const MOD_DOKUMEN = 'Data_Dokumen';
export const JENIS = ['MCU', 'Foto Badge', 'KTP', 'Authority', 'HighRisk', 'Simper', 'Simpol', 'Escorting', 'PowerTools', 'Lainnya'];

export const kunciDokumen = (jenis, tahun) => (jenis === 'MCU' ? `MCU ${tahun}` : jenis);

/** Hanya tautan http/https yang diterima (menolak javascript:, data:, dst.). */
export const tautanAman = v => { const s = String(v ?? '').trim(); return /^https?:\/\/\S+$/i.test(s) ? s : ''; };

const idOf = r => String(val(r, 'AMODI') ?? val(r, 'NRP') ?? '').trim();

/** Karyawan aktif (belum resign) dari Data_Karyawan, tanpa duplikat. */
export function karyawanAktif(data) {
  const seen = new Set(); const out = [];
  (data || []).forEach(x => {
    if (x.module !== 'Data_Karyawan') return;
    const r = x.data || {};
    if (isResigned(r)) return;
    const id = idOf(r);
    const nama = String(val(r, 'Nama', 'NAMA') ?? '').trim();
    if (!id && !nama) return;
    const k = norm(id || nama);
    if (seen.has(k)) return;
    seen.add(k);
    out.push({ k, id, nama, jabatan: String(val(r, 'Jabatan', 'Position') ?? '').trim(), dept: String(val(r, 'Departemen', 'Department', 'Departement') ?? '').trim() });
  });
  return out;
}

/** Baris Data_Dokumen -> Map(kunci karyawan -> {row_index, data}). */
export function petaDokumen(data) {
  const m = new Map();
  (data || []).forEach(x => {
    if (x.module !== MOD_DOKUMEN) return;
    const d = x.data || {};
    const k = norm(d.AMODI || d.Nama || '');
    if (k) m.set(k, { row_index: x.row_index, data: d });
  });
  return m;
}

export const barisBerikut = data => (data || []).reduce((mx, x) => (x.module === MOD_DOKUMEN && Number.isFinite(Number(x.row_index)) ? Math.max(mx, Number(x.row_index)) : mx), 0) + 1;

/** Tahun MCU yang tersedia: yang sudah ada di data, tahun ini, dan tahun lalu. */
export function tahunMcu(peta, sekarang = new Date().getFullYear()) {
  const s = new Set([sekarang, sekarang - 1]);
  peta.forEach(({ data }) => Object.keys(data).forEach(k => { const m = /^MCU (\d{4})$/.exec(k); if (m) s.add(Number(m[1])); }));
  return [...s].sort((a, b) => a - b);
}

/** Ubah satu kunci dokumen karyawan. url kosong = hapus tautan. Mengembalikan {row_index, data} baru. */
export function terapkanTautan(peta, emp, kunci, url, barisBaru) {
  const ada = peta.get(emp.k);
  const data = { ...(ada ? ada.data : {}), AMODI: emp.id, Nama: emp.nama };
  if (url) data[kunci] = url; else delete data[kunci];
  return { row_index: ada ? ada.row_index : barisBaru, data };
}

const kunciValid = h => { const t = String(h ?? '').trim(); if (/^MCU \d{4}$/.test(t)) return t; return JENIS.find(j => j !== 'MCU' && norm(j) === norm(t)) || null; };

/**
 * Baca isian Excel (array of objects dari sheet_to_json): kolom AMODI + kolom jenis dokumen.
 * Hanya tautan http/https yang diambil; sel kosong tidak menghapus apa pun.
 */
export function bacaImpor(rowsXlsx, aktif, peta, baris0) {
  const byId = new Map(aktif.map(e => [norm(e.id), e]));
  const hasil = new Map(); let dilewati = 0; let tautan = 0; let berikut = baris0;
  rowsXlsx.forEach(raw => {
    const hdr = Object.keys(raw);
    const kA = hdr.find(h => norm(h) === 'amodi' || norm(h) === 'nrp');
    const emp = kA ? byId.get(norm(raw[kA])) : null;
    if (!emp) { dilewati += 1; return; }
    hdr.forEach(h => {
      const kunci = kunciValid(h); if (!kunci) return;
      const url = tautanAman(raw[h]); if (!url) return;
      const cur = hasil.get(emp.k);
      const basis = cur ? { get: () => ({ row_index: cur.row_index, data: cur.data }) } : null;
      const p = basis ? new Map([[emp.k, basis.get()]]) : peta;
      const r = terapkanTautan(p, emp, kunci, url, cur ? cur.row_index : (peta.get(emp.k) ? peta.get(emp.k).row_index : berikut));
      if (!cur && !peta.get(emp.k)) berikut += 1;
      hasil.set(emp.k, r); tautan += 1;
    });
  });
  return { baris: [...hasil.values()], dilewati, tautan };
}

/**
 * Kelengkapan dokumen karyawan aktif. Wajib: MCU tahun berjalan, Foto Badge, KTP, dan tiap lisensi yang tanggalnya terisi di Data Karyawan
 * (Authority, Escorting, HighRisk, PowerTools, Simper, Simpol). Dokumen dianggap ada bila tautan http/https-nya terisi.
 */
export function kekuranganDokumen(data, tahun = new Date().getFullYear()) {
  const aktif = karyawanAktif(data); const peta = petaDokumen(data);
  const lis = new Map();
  licenseDocs(data || []).forEach(d => { const k = norm(d.id || d.nama); if (!lis.has(k)) lis.set(k, new Set()); lis.get(k).add(d.type); });
  const urut = ['Authority', 'HighRisk', 'Simper', 'Simpol', 'Escorting', 'PowerTools'];
  const perJenis = {}; const orang = [];
  aktif.forEach(e => {
    const l = lis.get(e.k) || new Set();
    const wajib = [`MCU ${tahun}`, 'Foto Badge', 'KTP', ...urut.filter(x => l.has(x))];
    const d = peta.get(e.k)?.data || {}; const kurang = [];
    wajib.forEach(k => { if (!perJenis[k]) perJenis[k] = { perlu: 0, ada: 0 }; perJenis[k].perlu += 1; if (tautanAman(d[k])) perJenis[k].ada += 1; else kurang.push(k); });
    orang.push({ emp: e, kurang, jumlah: wajib.length });
  });
  const kunci = [`MCU ${tahun}`, 'Foto Badge', 'KTP', ...urut].filter(k => perJenis[k]);
  return { tahun, aktif: aktif.length, lengkap: orang.filter(o => !o.kurang.length).length, orang, perJenis, kunci };
}
