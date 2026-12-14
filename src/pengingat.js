import React from 'react';
import { MOD_SPIP, daftarSpip, terapkanUnit, sisaHari as sisaSpip } from './spip.js';
import { DAY, daysLeft, isLicense, isResigned, licenseDocs, resignedChecker, today, val } from './utils.js';

// Pengingat masa berlaku: lisensi, kontrak (Akhir Kontrak), dan kompetensi di luar lisensi.
// Karyawan yang sudah resign tidak dihitung. Dihitung dari data yang sudah dimuat dashboard.
export function hitungPengingat(data, hari = 30) {
  const t = today();
  const urut = (a, b) => {
    // yang masih berlaku dan paling dekat habis dulu, lalu yang sudah lewat (terbaru lewat lebih dulu)
    const sa = a.left >= 0; const sb = b.left >= 0;
    if (sa !== sb) return sa ? -1 : 1;
    return sa ? a.left - b.left : b.left - a.left;
  };

  const lisensi = licenseDocs(data).filter(d => d.left <= hari)
    .map(d => ({ id: `l-${d.rowIndex}-${d.key}`, nama: d.nama || d.id || '—', detail: d.type, left: d.left })).sort(urut);

  const kontrak = data.filter(x => x.module === 'Data_Karyawan' && !isResigned(x.data || {}))
    .map(x => { const r = x.data || {}; return { id: `k-${x.row_index}`, nama: val(r, 'Nama', 'NAMA') || val(r, 'AMODI', 'NRP') || '—', detail: 'Akhir kontrak', left: daysLeft(val(r, 'Akhir Kontrak'), t) }; })
    .filter(i => i.left !== null && i.left <= hari).sort(urut);

  const gone = resignedChecker(data);
  const kompetensi = data.filter(x => x.module === 'Data_Kompetensi').map(x => x.data || {})
    .filter(r => !isLicense(r) && !gone(r))
    .map((r, i) => ({ id: `c-${i}`, nama: val(r, 'NAMA', 'Nama') || val(r, 'AMODI', 'NRP') || '—', detail: val(r, 'Kompetensi') || 'Kompetensi', left: daysLeft(val(r, 'Expired'), t) }))
    .filter(i => i.left !== null && i.left <= hari).sort(urut);

  // Kendaraan (LV & Bus): Pajak, KIR, STNK, Komisioning. Unit berat: Masa Berlaku. Unit OFFHIRE tidak ikut diingatkan.
  const kendaraan = [];
  data.forEach(x => {
    const r = x.data || {};
    if (x.module === 'Data_LV & Bus') {
      const nama = [val(r, 'CN'), val(r, 'No. Polisi')].filter(Boolean).join(' • ') || '—';
      [['Pajak', 'Pajak'], ['KIR', 'KIR'], ['STNK', 'STNK'], ['Komisioning (Masa Berlaku)', 'Komisioning']].forEach(([k, lbl]) => {
        const left = daysLeft(val(r, k), t); if (left !== null && left <= hari) kendaraan.push({ id: `v-${x.row_index}-${k}`, nama, detail: lbl, left });
      });
    } else if (x.module === 'Data_Unit') {
      if (/off ?hire/i.test(String(val(r, 'Keterangan') ?? ''))) return;
      const left = daysLeft(val(r, 'Masa Berlaku'), t);
      if (left !== null && left <= hari) kendaraan.push({ id: `u-${x.row_index}`, nama: [val(r, 'CN Unit'), val(r, 'Equipment')].filter(Boolean).join(' • ') || '—', detail: 'Masa berlaku komisioning', left });
    }
  });
  kendaraan.sort(urut);

  // SPIP: sertifikasi/kalibrasi yang akan atau sudah expired.
  const spip = terapkanUnit(daftarSpip(data), data).filter(r => !r.offHire).map(r => { return { id: `s-${r.row_index}`, nama: [r.Nama, r.Kode].filter(Boolean).join(' • ') || '—', detail: r.Kelompok || 'SPIP', left: sisaSpip(r.Expired) }; })
    .filter(i => i.left !== null && i.left <= hari).sort(urut);

  const grup = [
    { key: 'Lisensi', judul: 'Lisensi', menu: 'Lisensi', items: lisensi },
    { key: 'Kontrak', judul: 'Kontrak karyawan', menu: 'Data_Kontrak', items: kontrak },
    { key: 'Kompetensi', judul: 'Kompetensi', menu: 'Data_Kompetensi', items: kompetensi },
    { key: 'Kendaraan', judul: 'Kendaraan dan unit', menu: 'Data_LV & Bus', items: kendaraan },
    { key: 'SPIP', judul: 'SPIP', menu: 'SPIP', items: spip }
  ].map(g => ({ ...g, lewat: g.items.filter(i => i.left < 0).length, segera: g.items.filter(i => i.left >= 0).length }));
  return { grup, segera: grup.reduce((s, g) => s + g.segera, 0), lewat: grup.reduce((s, g) => s + g.lewat, 0), DAY };
}

export const sisaHari = left => (left < 0 ? `Lewat ${-left} hari` : left === 0 ? 'Hari ini' : `${left} hari lagi`);

// ---- Tandai "sudah ditangani": disimpan per perangkat. Muncul lagi bila tanggal habisnya berubah (mis. sudah diperpanjang) ----
const ACK_KEY = 'rep.pg.ack';
export const bacaAck = () => { try { return JSON.parse(localStorage.getItem(ACK_KEY)) || {}; } catch { return {}; } };
export const simpanAck = a => { try { localStorage.setItem(ACK_KEY, JSON.stringify(a)); } catch { /* abaikan */ } window.dispatchEvent(new Event('rep-ack')); };
export const tglBerakhir = left => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + left); return d.toISOString().slice(0, 10); };
export const sudahDitangani = (ack, i) => ack[i.id] === tglBerakhir(i.left);
/** Buang butir yang sudah ditangani (kecuali semua=true) dan hitung ulang jumlahnya. */
export function terapkanAck(hasil, ack, semua = false) {
  let ditangani = 0;
  const grup = hasil.grup.map(g => {
    const items = g.items.filter(i => { const h = sudahDitangani(ack, i); if (h) ditangani += 1; return semua || !h; });
    return { ...g, items, lewat: items.filter(i => i.left < 0 && !sudahDitangani(ack, i)).length, segera: items.filter(i => i.left >= 0 && !sudahDitangani(ack, i)).length };
  });
  return { ...hasil, grup, ditangani, segera: grup.reduce((s, g) => s + g.segera, 0), lewat: grup.reduce((s, g) => s + g.lewat, 0) };
}
export function useAck() {
  const [ack, setAck] = React.useState(bacaAck);
  React.useEffect(() => { const f = () => setAck(bacaAck()); window.addEventListener('rep-ack', f); return () => window.removeEventListener('rep-ack', f); }, []);
  const tandai = (i, ya) => { const a = { ...bacaAck() }; if (ya) a[i.id] = tglBerakhir(i.left); else delete a[i.id]; simpanAck(a); };
  const tandaiSemua = items => { const a = { ...bacaAck() }; items.forEach(i => { a[i.id] = tglBerakhir(i.left); }); simpanAck(a); };
  return { ack, tandai, tandaiSemua };
}
