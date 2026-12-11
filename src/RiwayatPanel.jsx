import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from './supabase';
import { MODULES } from './modules.js';

// Pengaturan > Riwayat: snapshot otomatis sebelum impor Excel (bisa dipulihkan) dan catatan perubahan data (audit log).
const fmt = t => new Date(t).toLocaleString('id-ID', { timeZone: 'Asia/Makassar', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const AKSI = { INSERT: 'Tambah', UPDATE: 'Ubah', DELETE: 'Hapus' };
const ringkas = (o, max = 90) => { const s = Object.entries(o || {}).map(([k, v]) => `${k}: ${v === null || v === '' ? '(kosong)' : v}`).join('; '); return s.length > max ? `${s.slice(0, max)}…` : s; };
const namaOf = d => {
  if (!d) return '';
  const k = Object.keys(d).find(x => /^(nama|nama karyawan|nama kandidat|cn unit|equipment|jabatan)$/i.test(String(x).trim()) && String(d[x] ?? '').trim());
  return k === undefined ? '' : String(d[k]).trim();
};

export default function RiwayatPanel({ onNotice }) {
  const [snaps, setSnaps] = useState([]);
  const [logs, setLogs] = useState([]);
  const [users, setUsers] = useState({});
  const [nama, setNama] = useState({}); // 'modul|baris' -> nama dari data sekarang
  const [modul, setModul] = useState('');
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(true);
  const [pilihModul, setPilihModul] = useState([]);
  const [alasanManual, setAlasanManual] = useState('');

  const muat = useCallback(async () => {
    setLoading(true); setErr('');
    const [s, l, p] = await Promise.all([
      supabase.from('snapshot_data').select('id,dibuat_at,dibuat_oleh,alasan,modul,jumlah_baris').order('dibuat_at', { ascending: false }).limit(30),
      supabase.from('audit_log').select('id,waktu,user_id,tabel,module,row_index,aksi,data_lama,data_baru').order('id', { ascending: false }).limit(200),
      supabase.from('profiles').select('user_id,display_name,username')
    ]);
    if (s.error || l.error) setErr((s.error || l.error).message);
    setSnaps(s.data || []); setLogs(l.data || []);
    setUsers(Object.fromEntries((p.data || []).map(x => [x.user_id, x.display_name || x.username || 'Pengguna'])));
    // Perubahan hanya menyimpan kolom yang berubah, jadi nama diambil dari data sekarang (atau catatan lama bila baris sudah dihapus).
    const mods = [...new Set((l.data || []).filter(x => x.tabel === 'app_data' && x.module).map(x => x.module))];
    if (mods.length) {
      const d = await supabase.from('app_data').select('module,row_index,data').in('module', mods).range(0, 4999);
      setNama(Object.fromEntries((d.data || []).map(r => [`${r.module}|${r.row_index}`, namaOf(r.data)])));
    } else setNama({});
    setLoading(false);
  }, []);
  useEffect(() => { muat(); }, [muat]);

  const daftarModul = useMemo(() => [...new Set(logs.map(x => x.module).filter(Boolean))].sort(), [logs]);
  const tampil = useMemo(() => (modul ? logs.filter(x => x.module === modul) : logs), [logs, modul]);

  const pulihkan = async s => {
    if (busy) return;
    if (!window.confirm(`Pulihkan data ke kondisi ${fmt(s.dibuat_at)}?\n\nMenu: ${s.modul.join(', ')}\nIsi menu tersebut diganti dengan isi snapshot (${s.jumlah_baris} baris). Kondisi sekarang disimpan otomatis dulu sebagai snapshot baru, jadi pemulihan ini bisa dibatalkan.`)) return;
    setBusy(s.id);
    const { error } = await supabase.rpc('pulihkan_snapshot', { p_id: s.id });
    setBusy('');
    if (error) { onNotice && onNotice(`Gagal memulihkan: ${error.message}`); return; }
    onNotice && onNotice('Data berhasil dipulihkan. Muat ulang halaman menu untuk melihat hasilnya.');
    muat();
  };

  const buatManual = async () => {
    if (busy || !pilihModul.length) return;
    setBusy('manual');
    const { error } = await supabase.rpc('buat_snapshot', { p_modul: pilihModul, p_alasan: alasanManual.trim() || 'Snapshot manual' });
    setBusy('');
    if (error) { onNotice && onNotice(`Gagal membuat snapshot: ${error.message}`); return; }
    onNotice && onNotice(`Snapshot dibuat untuk ${pilihModul.length} menu.`);
    setPilihModul([]); setAlasanManual(''); muat();
  };
  const ubahPilihan = e => setPilihModul([...e.target.selectedOptions].map(o => o.value));

  return <div className="rw">
    <section className="panel setting-block">
      <h3>Daftar snapshot</h3>
      <p className="subtle">Data lama disalin otomatis ke sini setiap kali impor Excel, impor absensi, atau kirim ATR, dan Anda juga bisa membuatnya manual di bawah. 30 snapshot terakhir disimpan. Hanya admin yang bisa melihat dan memulihkan.</p>
      {loading ? <p className="subtle">Memuat...</p> : err ? <p className="subtle" role="alert">Gagal memuat: {err}</p> : !snaps.length ? <p className="subtle">Belum ada snapshot. Snapshot pertama dibuat saat impor Excel berikutnya.</p> :
        <div className="tr-scroll" style={{ maxHeight: 320 }}><table className="ttable"><thead><tr><th>Waktu</th><th>Oleh</th><th>Keterangan</th><th>Menu</th><th className="num">Baris</th><th /></tr></thead>
          <tbody>{snaps.map(s => <tr key={s.id}><td>{fmt(s.dibuat_at)}</td><td>{users[s.dibuat_oleh] || '—'}</td><td>{s.alasan || '—'}</td><td style={{ whiteSpace: 'normal', maxWidth: 220 }}>{s.modul.join(', ')}</td><td className="num">{s.jumlah_baris}</td>
            <td><button type="button" className="btn light mini" disabled={!!busy} onClick={() => pulihkan(s)}>{busy === s.id ? 'Memulihkan...' : 'Pulihkan'}</button></td></tr>)}</tbody></table></div>}
    </section>

    <section className="panel setting-block" style={{ marginTop: 16 }}>
      <h3>Buat snapshot sekarang</h3>
      <p className="subtle">Simpan salinan menu yang dipilih sebelum Anda melakukan perubahan besar (tahan Ctrl untuk memilih lebih dari satu). Salinan ini muncul di daftar di atas dan bisa dipulihkan.</p>
      <select multiple className="rw-select" size={8} value={pilihModul} onChange={ubahPilihan} aria-label="Menu yang disalin" style={{ minWidth: 280 }}>
        {MODULES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select>
      <div style={{ margin: '8px 0', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <input className="rw-select" value={alasanManual} onChange={e => setAlasanManual(e.target.value)} placeholder="Keterangan (opsional)" aria-label="Keterangan snapshot" style={{ minWidth: 240 }} />
        <button type="button" className="btn light mini" disabled={!pilihModul.length || !!busy} onClick={buatManual}>{busy === 'manual' ? 'Menyimpan...' : `Buat snapshot (${pilihModul.length} menu)`}</button>
      </div>
    </section>

    <section className="panel setting-block" style={{ marginTop: 16 }}>
      <h3>Riwayat perubahan data</h3>
      <p className="subtle">200 perubahan terakhir: siapa mengubah apa dan kapan. Untuk perubahan, hanya kolom yang berubah yang dicatat. Impor Excel tanpa perubahan isi tidak dicatat.</p>
      <div style={{ margin: '8px 0 12px' }}>
        <select className="rw-select" value={modul} onChange={e => setModul(e.target.value)} aria-label="Filter menu">
          <option value="">Semua menu</option>{daftarModul.map(m => <option key={m} value={m}>{m}</option>)}
        </select>{' '}<button type="button" className="btn light mini" onClick={muat}>Muat ulang</button>
      </div>
      {loading ? null : !tampil.length ? <p className="subtle">Belum ada perubahan tercatat.</p> :
        <div className="tr-scroll" style={{ maxHeight: 460 }}><table className="ttable"><thead><tr><th>Waktu</th><th>Oleh</th><th>Menu</th><th>Aksi</th><th>Data</th><th>Sebelum</th><th>Sesudah</th></tr></thead>
          <tbody>{tampil.map(x => { const d = x.data_baru || x.data_lama; return <tr key={x.id}>
            <td>{fmt(x.waktu)}</td><td>{users[x.user_id] || '—'}</td><td>{x.module}{x.tabel === 'app_private_data' ? ' (privat)' : ''}</td><td>{AKSI[x.aksi] || x.aksi}</td>
            <td>{(nama[`${x.module}|${x.row_index}`] || namaOf(x.data_lama) || namaOf(x.data_baru)) || '—'} <small style={{ color: 'var(--muted)' }}>baris {x.row_index}</small></td>
            <td style={{ whiteSpace: 'normal', maxWidth: 260 }}>{x.aksi === 'UPDATE' ? ringkas(x.data_lama) : x.aksi === 'DELETE' ? 'Data dihapus' : '—'}</td>
            <td style={{ whiteSpace: 'normal', maxWidth: 260 }}>{x.aksi === 'UPDATE' ? ringkas(x.data_baru) : x.aksi === 'INSERT' ? 'Data baru' : '—'}</td></tr>; })}</tbody></table></div>}
    </section>
  </div>;
}
