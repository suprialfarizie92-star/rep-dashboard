import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from './supabase';
import { val } from './utils.js';

// Persetujuan berjenjang: Editor/HR/Admin mengajukan → HR memeriksa (tahap 1) → Admin menyetujui (tahap 2).
// Aturan alur dijaga di database (fungsi persetujuan_putuskan); halaman ini hanya menampilkan tombol yang sesuai.
export const JENIS = { sp: 'Surat Peringatan (SP)', kontrak: 'Perpanjangan kontrak', cuti: 'Cuti', lainnya: 'Lainnya' };
export const STATUS = {
  menunggu: { l: 'Menunggu HR', t: 'amber' },
  disetujui_hr: { l: 'Menunggu Admin', t: 'blue' },
  disetujui: { l: 'Disetujui', t: 'green' },
  ditolak: { l: 'Ditolak', t: 'red' },
  dibatalkan: { l: 'Dibatalkan', t: 'gray' }
};

/** Apakah peran ini yang harus memutuskan pengajuan pada status sekarang. */
export const giliranSaya = (status, peran) => (status === 'menunggu' && ['hr', 'admin'].includes(peran)) || (status === 'disetujui_hr' && peran === 'admin');

const BELUM_SIAP = /persetujuan|does not exist|schema cache|PGRST20[25]/i;
const waktu = s => (s ? new Date(s).toLocaleString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');

function FormAjukan({ karyawan, onBatal, onTerkirim }) {
  const [f, setF] = useState({ jenis: 'sp', karyawan: '', judul: '', mulai: '', selesai: '', alasan: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const ubah = (k, v) => setF(x => ({ ...x, [k]: v }));
  const kirim = async e => {
    e.preventDefault(); setError('');
    const k = karyawan.find(x => x.label === f.karyawan);
    const judul = f.judul.trim() || `${JENIS[f.jenis]}${k ? ` - ${k.nama}` : f.karyawan ? ` - ${f.karyawan}` : ''}`;
    if (judul.length < 3) { setError('Isi judul pengajuan.'); return; }
    if (!f.alasan.trim()) { setError('Isi alasan/keterangan pengajuan.'); return; }
    if ((f.jenis === 'cuti' || f.jenis === 'kontrak') && f.mulai && f.selesai && f.selesai < f.mulai) { setError('Tanggal selesai tidak boleh sebelum tanggal mulai.'); return; }
    setBusy(true);
    const { data: u } = await supabase.auth.getUser();
    const { error: err } = await supabase.from('persetujuan').insert({
      jenis: f.jenis, judul: judul.slice(0, 200), karyawan: k?.nama || f.karyawan.trim() || null, amodi: k?.id || null,
      detail: { mulai: f.mulai || null, selesai: f.selesai || null, alasan: f.alasan.trim() }, diajukan_oleh: u?.user?.id
    });
    setBusy(false);
    if (err) { setError(BELUM_SIAP.test(err.message) ? 'Fitur persetujuan belum diaktifkan di database. Admin perlu menjalankan supabase/migrations/20261214_fitur_baru.sql.' : err.message); return; }
    onTerkirim();
  };
  const tanggal = f.jenis === 'cuti' || f.jenis === 'kontrak';
  return (
    <form className="panel tr-panel" onSubmit={kirim} style={{ padding: '14px 16px', display: 'grid', gap: 12 }}>
      <strong>Pengajuan baru</strong>
      <div className="field-grid">
        <label className="field"><span>Jenis</span><select value={f.jenis} onChange={e => ubah('jenis', e.target.value)}>{Object.entries(JENIS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="field"><span>Karyawan</span><input list="ps-karyawan" value={f.karyawan} onChange={e => ubah('karyawan', e.target.value)} placeholder="Ketik nama atau AMODI" />
          <datalist id="ps-karyawan">{karyawan.map(k => <option key={k.label} value={k.label} />)}</datalist></label>
        <label className="field"><span>Judul (opsional)</span><input value={f.judul} onChange={e => ubah('judul', e.target.value)} placeholder="Otomatis dari jenis + nama" maxLength={200} /></label>
        {tanggal && <label className="field"><span>{f.jenis === 'cuti' ? 'Mulai cuti' : 'Awal kontrak baru'}</span><input type="date" value={f.mulai} onChange={e => ubah('mulai', e.target.value)} /></label>}
        {tanggal && <label className="field"><span>{f.jenis === 'cuti' ? 'Selesai cuti' : 'Akhir kontrak baru'}</span><input type="date" value={f.selesai} onChange={e => ubah('selesai', e.target.value)} /></label>}
      </div>
      <label className="field"><span>Alasan / keterangan</span><textarea rows={3} value={f.alasan} onChange={e => ubah('alasan', e.target.value)} required /></label>
      {error && <div className="form-error" role="alert">{error}</div>}
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="submit" className="btn primary" disabled={busy}>{busy ? 'Mengirim...' : 'Kirim pengajuan'}</button>
        <button type="button" className="btn light" onClick={onBatal} disabled={busy}>Batal</button>
      </div>
    </form>
  );
}

export default function Persetujuan({ data, profile, onNotice, onJumlah }) {
  const peran = profile?.role || 'viewer';
  const [list, setList] = useState([]);
  const [nama, setNama] = useState({});
  const [loading, setLoading] = useState(true);
  const [belumSiap, setBelumSiap] = useState(false);
  const [error, setError] = useState('');
  const [tab, setTab] = useState(['hr', 'admin'].includes(peran) ? 'giliran' : 'saya');
  const [form, setForm] = useState(false);
  const [busyId, setBusyId] = useState('');

  const karyawan = useMemo(() => data.filter(x => x.module === 'Data_Karyawan').map(x => {
    const r = x.data || {}; const n = String(val(r, 'Nama', 'NAMA') ?? '').trim(); const id = String(val(r, 'AMODI', 'NRP') ?? '').trim();
    return { nama: n, id, label: id ? `${n} (${id})` : n };
  }).filter(k => k.nama).sort((a, b) => a.nama.localeCompare(b.nama, 'id')), [data]);

  const muat = useCallback(async () => {
    setError('');
    const { data: rows, error: err } = await supabase.from('persetujuan').select('*').order('diajukan_at', { ascending: false }).limit(500);
    if (err) { if (BELUM_SIAP.test(err.message)) setBelumSiap(true); else setError(err.message); setLoading(false); return; }
    setBelumSiap(false);
    setList(rows || []);
    const ids = [...new Set((rows || []).map(r => r.diajukan_oleh).filter(Boolean))];
    if (ids.length) {
      const { data: n } = await supabase.rpc('persetujuan_nama_pengaju', { p_ids: ids });
      setNama(Object.fromEntries((n || []).map(x => [x.user_id, x.nama])));
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    muat();
    const ch = supabase.channel('rep-persetujuan').on('postgres_changes', { event: '*', schema: 'public', table: 'persetujuan' }, () => muat()).subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [muat]);

  const giliran = list.filter(r => giliranSaya(r.status, peran));
  useEffect(() => { onJumlah && onJumlah(giliran.length); }, [giliran.length, onJumlah]);

  const putuskan = async (r, aksi) => {
    let catatan = null;
    if (aksi === 'tolak') { catatan = window.prompt(`Alasan menolak "${r.judul}":`); if (catatan === null) return; if (!catatan.trim()) { onNotice && onNotice('Alasan penolakan wajib diisi.'); return; } }
    else if (aksi === 'setuju') { catatan = window.prompt(`Setujui "${r.judul}"? Catatan (opsional):`, ''); if (catatan === null) return; }
    else if (aksi === 'batal' && !window.confirm(`Batalkan pengajuan "${r.judul}"?`)) return;
    setBusyId(r.id);
    const { error: err } = await supabase.rpc('persetujuan_putuskan', { p_id: r.id, p_aksi: aksi, p_catatan: catatan || null });
    setBusyId('');
    if (err) { onNotice && onNotice(`Gagal: ${err.message}`); return; }
    onNotice && onNotice(aksi === 'setuju' ? 'Pengajuan disetujui.' : aksi === 'tolak' ? 'Pengajuan ditolak.' : 'Pengajuan dibatalkan.');
    muat();
  };

  const tampil = tab === 'giliran' ? giliran : tab === 'saya' ? list.filter(r => r.diajukan_oleh === profile?.user_id) : list;
  const bisaAjukan = ['admin', 'hr', 'editor'].includes(peran);

  return (
    <div className="page-content dash">
      <div className="dash-top"><div><h1>Persetujuan</h1><p className="subtle">Pengajuan SP, perpanjangan kontrak, dan cuti. Tahap 1 diperiksa HR, tahap 2 disetujui Admin. Setiap keputusan tercatat beserta waktunya.</p></div>
        <div className="dash-filters">{bisaAjukan && !belumSiap && <button type="button" className="btn primary" onClick={() => setForm(v => !v)}>{form ? 'Tutup form' : 'Ajukan baru'}</button>}</div></div>

      {belumSiap ? <section className="panel tr-panel" style={{ padding: '16px 18px' }}>
        <strong>Fitur persetujuan belum diaktifkan</strong>
        <p className="subtle">Tabel persetujuan belum ada di database. Admin perlu menjalankan file <code>supabase/migrations/20261214_fitur_baru.sql</code> sekali di Supabase → SQL Editor (lihat <code>supabase/PANDUAN-FITUR-BARU.md</code>).</p>
      </section> : <>
        {form && <FormAjukan karyawan={karyawan} onBatal={() => setForm(false)} onTerkirim={() => { setForm(false); setTab('saya'); onNotice && onNotice('Pengajuan terkirim ke HR.'); muat(); }} />}
        <div className="settings-tabs" role="tablist" style={{ margin: '12px 0' }}>
          {['hr', 'admin'].includes(peran) && <button type="button" role="tab" aria-selected={tab === 'giliran'} className={`settings-tab ${tab === 'giliran' ? 'active' : ''}`} onClick={() => setTab('giliran')}>Perlu keputusan saya ({giliran.length})</button>}
          <button type="button" role="tab" aria-selected={tab === 'saya'} className={`settings-tab ${tab === 'saya' ? 'active' : ''}`} onClick={() => setTab('saya')}>Pengajuan saya</button>
          {['hr', 'admin'].includes(peran) && <button type="button" role="tab" aria-selected={tab === 'semua'} className={`settings-tab ${tab === 'semua' ? 'active' : ''}`} onClick={() => setTab('semua')}>Semua</button>}
        </div>
        {error && <div className="form-error" role="alert">{error}</div>}
        {loading ? <div className="loading-state"><div className="spinner" />Memuat...</div> : !tampil.length ? <p className="subtle">{tab === 'giliran' ? 'Tidak ada pengajuan yang menunggu keputusan Anda.' : 'Belum ada pengajuan.'}</p> :
          <div style={{ display: 'grid', gap: 10 }}>{tampil.map(r => {
            const st = STATUS[r.status] || { l: r.status, t: 'gray' };
            const d = r.detail || {};
            return <section key={r.id} className="panel tr-panel" style={{ padding: '12px 16px' }}>
              <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', flexWrap: 'wrap' }}>
                <div style={{ flex: '1 1 280px', minWidth: 0 }}>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}><strong>{r.judul}</strong><span className="badge" data-tone={st.t}>{st.l}</span><span className="badge" data-tone="gray">{JENIS[r.jenis] || r.jenis}</span></div>
                  <small className="subtle">Diajukan {nama[r.diajukan_oleh] || 'pengguna'} • {waktu(r.diajukan_at)}{r.karyawan ? ` • Karyawan: ${r.karyawan}${r.amodi ? ` (${r.amodi})` : ''}` : ''}</small>
                  {(d.mulai || d.selesai) && <div className="subtle" style={{ fontSize: '.8125rem' }}>Periode: {d.mulai || '?'} s.d. {d.selesai || '?'}</div>}
                  {d.alasan && <p style={{ margin: '6px 0 0', whiteSpace: 'pre-wrap' }}>{d.alasan}</p>}
                  {Array.isArray(r.riwayat) && r.riwayat.length > 0 && <ul className="subtle" style={{ margin: '8px 0 0', paddingLeft: 18, fontSize: '.8125rem' }}>
                    {r.riwayat.map((h, i) => <li key={i}>{waktu(h.waktu)}: {h.nama || 'pengguna'} ({String(h.peran || '').toUpperCase()}) {h.aksi === 'setuju' ? 'menyetujui' : h.aksi === 'tolak' ? 'menolak' : 'membatalkan'}{h.catatan ? ` — "${h.catatan}"` : ''}</li>)}
                  </ul>}
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {giliranSaya(r.status, peran) && !(r.diajukan_oleh === profile?.user_id && peran !== 'admin') && <>
                    <button type="button" className="btn primary mini" disabled={busyId === r.id} onClick={() => putuskan(r, 'setuju')}>{r.status === 'menunggu' && peran === 'hr' ? 'Setujui (teruskan ke Admin)' : 'Setujui'}</button>
                    <button type="button" className="btn light mini" disabled={busyId === r.id} onClick={() => putuskan(r, 'tolak')}>Tolak</button>
                  </>}
                  {r.status === 'menunggu' && r.diajukan_oleh === profile?.user_id && <button type="button" className="btn light mini" disabled={busyId === r.id} onClick={() => putuskan(r, 'batal')}>Batalkan</button>}
                </div>
              </div>
            </section>;
          })}</div>}
      </>}
    </div>
  );
}
