import React, { useMemo, useState } from 'react';
import { supabase } from './supabase';
import { fmt, norm, today } from './utils.js';
import { MOD_MATRIKS, bacaMatriks, cekKepatuhan, daftarJabatan, persenPatuh, pilihanKompetensi } from './matriks.js';

const LABEL = { ok: 'Terpenuhi', expired: 'Kedaluwarsa', belum: 'Belum ada' };
const TONE = { ok: 'green', expired: 'red', belum: 'amber' };
const tgl = d => (d ? d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }) : '');

/** Form satu aturan jabatan: centang lisensi/kompetensi wajib. */
function AturanForm({ awal, jabatanList, pilihan, dipakai, onSimpan, onHapus, onBatal }) {
  const [jabatan, setJabatan] = useState(awal?.jabatan || '');
  const [wajib, setWajib] = useState(() => new Set((awal?.wajib || []).map(norm)));
  const [lain, setLain] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const semua = useMemo(() => {
    const m = new Map(pilihan.map(p => [norm(p), p]));
    (awal?.wajib || []).forEach(w => { if (!m.has(norm(w))) m.set(norm(w), w); });
    return [...m.values()];
  }, [pilihan, awal]);
  const [tambahan, setTambahan] = useState([]);
  const daftar = [...semua, ...tambahan];
  const ubah = (n, on) => setWajib(s => { const x = new Set(s); on ? x.add(norm(n)) : x.delete(norm(n)); return x; });
  const simpan = async e => {
    e.preventDefault(); setError('');
    const j = jabatan.trim();
    if (!j) { setError('Pilih jabatan.'); return; }
    if (!awal && dipakai.has(norm(j))) { setError('Jabatan ini sudah punya aturan. Ubah aturan yang ada.'); return; }
    const isi = daftar.filter(d => wajib.has(norm(d)));
    if (!isi.length) { setError('Centang minimal satu lisensi/kompetensi wajib.'); return; }
    setBusy(true);
    try { await onSimpan(j, isi); } catch (err) { setError(err.message || 'Gagal menyimpan.'); setBusy(false); }
  };
  return (
    <form className="panel tr-panel" onSubmit={simpan} style={{ padding: '14px 16px', display: 'grid', gap: 12 }}>
      <strong>{awal ? `Ubah aturan: ${awal.jabatan}` : 'Aturan jabatan baru'}</strong>
      <label className="field" style={{ maxWidth: 360 }}><span>Jabatan</span>
        <input list="mk-jabatan" value={jabatan} onChange={e => setJabatan(e.target.value)} disabled={!!awal} placeholder="Ketik atau pilih jabatan" required />
        <datalist id="mk-jabatan">{jabatanList.map(j => <option key={j} value={j} />)}</datalist>
      </label>
      <div>
        <span className="subtle">Wajib dimiliki:</span>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 6, marginTop: 6 }}>
          {daftar.map(d => <label key={d} style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={wajib.has(norm(d))} onChange={e => ubah(d, e.target.checked)} />{d}</label>)}
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 8, maxWidth: 420 }}>
          <input value={lain} onChange={e => setLain(e.target.value)} placeholder="Kompetensi lain (belum pernah dicatat)" style={{ flex: 1 }} />
          <button type="button" className="btn light mini" onClick={() => { const v = lain.trim(); if (!v) return; if (!daftar.some(d => norm(d) === norm(v))) setTambahan(t => [...t, v]); ubah(v, true); setLain(''); }}>Tambah</button>
        </div>
      </div>
      {error && <div className="form-error" role="alert">{error}</div>}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="submit" className="btn primary" disabled={busy}>{busy ? 'Menyimpan...' : 'Simpan aturan'}</button>
        <button type="button" className="btn light" onClick={onBatal} disabled={busy}>Batal</button>
        {awal && <button type="button" className="btn light" style={{ marginLeft: 'auto', color: 'var(--danger, #b91c1c)' }} disabled={busy} onClick={async () => { if (!window.confirm(`Hapus aturan untuk ${awal.jabatan}?`)) return; setBusy(true); try { await onHapus(); } catch (err) { setError(err.message); setBusy(false); } }}>Hapus aturan</button>}
      </div>
    </form>
  );
}

export default function MatriksKompetensi({ data, onRefresh, onProfil }) {
  const matriks = useMemo(() => bacaMatriks(data), [data]);
  const hasil = useMemo(() => cekKepatuhan(data, matriks, today()), [data, matriks]);
  const pilihan = useMemo(() => pilihanKompetensi(data), [data]);
  const jabatanList = useMemo(() => daftarJabatan(data), [data]);
  const [form, setForm] = useState(null); // null | 'baru' | aturan
  const [filter, setFilter] = useState('kurang');
  const [q, setQ] = useState('');
  const [pesan, setPesan] = useState('');
  const p = persenPatuh(hasil);
  const tanpaAturan = jabatanList.filter(j => !matriks.some(a => norm(a.jabatan) === norm(j)));

  const simpan = async (jabatan, wajib) => {
    const ada = matriks.find(a => norm(a.jabatan) === norm(jabatan));
    const ri = ada ? ada.rowIndex : Math.max(0, ...data.filter(x => x.module === MOD_MATRIKS).map(x => Number(x.row_index) || 0)) + 1;
    const { error } = await supabase.from('app_data').upsert({ module: MOD_MATRIKS, row_index: ri, data: { Jabatan: jabatan, Wajib: wajib.join('; ') }, updated_at: new Date().toISOString() }, { onConflict: 'module,row_index' });
    if (error) throw new Error(/row-level security|permission/i.test(error.message) ? 'Akun ini belum punya izin ubah menu Kompetensi.' : error.message);
    setForm(null); setPesan(`Aturan ${jabatan} tersimpan.`); onRefresh && onRefresh();
  };
  const hapus = async aturan => {
    const { error } = await supabase.from('app_data').delete().eq('module', MOD_MATRIKS).eq('row_index', aturan.rowIndex);
    if (error) throw new Error(error.message);
    setForm(null); setPesan(`Aturan ${aturan.jabatan} dihapus.`); onRefresh && onRefresh();
  };
  const unduh = async () => {
    const XLSX = await import('xlsx');
    const aoa = [['Nama', 'AMODI/NRP', 'Jabatan', 'Status', 'Belum terpenuhi'], ...hasil.map(h => [h.nama, h.id ?? '', h.jabatan, h.patuh ? 'Lengkap' : 'Kurang', h.kurang.map(k => `${k.nama} (${LABEL[k.status]}${k.exp ? ` ${tgl(k.exp)}` : ''})`).join('; ')])];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Matriks Kompetensi');
    XLSX.writeFile(wb, `Matriks_Kompetensi_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const needle = norm(q);
  const tampil = hasil.filter(h => (filter === 'semua' || !h.patuh) && (!needle || norm(`${h.nama} ${h.id ?? ''} ${h.jabatan}`).includes(needle)));

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <div className="dgrid">
        <div className="dcard static" data-tone="blue"><b>{fmt(matriks.length, 0)}</b><span>Jabatan punya aturan</span></div>
        <div className="dcard static" data-tone="green"><b>{p === null ? '—' : `${fmt(p * 100, 0)}%`}</b><span>Karyawan memenuhi semua</span></div>
        <div className="dcard static" data-tone="amber"><b>{fmt(hasil.filter(h => !h.patuh).length, 0)}</b><span>Karyawan masih kurang</span></div>
        <div className="dcard static" data-tone="gray"><b>{fmt(tanpaAturan.length, 0)}</b><span>Jabatan belum diatur</span></div>
      </div>
      {pesan && <div className="subtle" role="status">{pesan}</div>}

      <section className="panel tr-panel">
        <div className="pn-head"><div><h3 className="pn-title">Aturan per jabatan</h3><p className="pn-sub">Lisensi dicek dari kolom tanggal di Data Karyawan; kompetensi lain dari Data Kompetensi. Hasilnya bisa dipakai untuk TNA Plan dan bukti audit SMKP.</p></div>
          <button type="button" className="btn primary mini" onClick={() => setForm('baru')}>Tambah aturan</button></div>
        {form && <AturanForm key={form === 'baru' ? 'baru' : form.jabatan} awal={form === 'baru' ? null : form} jabatanList={jabatanList} pilihan={pilihan} dipakai={new Set(matriks.map(a => norm(a.jabatan)))} onSimpan={simpan} onHapus={() => hapus(form)} onBatal={() => setForm(null)} />}
        {matriks.length ? <table className="ttable"><thead><tr><th>Jabatan</th><th>Wajib</th><th>Karyawan</th><th /></tr></thead><tbody>
          {matriks.map(a => { const h = hasil.filter(x => norm(x.jabatan) === norm(a.jabatan)); return <tr key={a.rowIndex}><td><strong>{a.jabatan}</strong></td><td style={{ whiteSpace: 'normal' }}>{a.wajib.join(', ')}</td><td>{h.filter(x => x.patuh).length}/{h.length} lengkap</td><td><button type="button" className="btn light mini" onClick={() => setForm(a)}>Ubah</button></td></tr>; })}
        </tbody></table> : <p className="subtle">Belum ada aturan. Klik "Tambah aturan", pilih jabatan, lalu centang lisensi/kompetensi yang wajib.</p>}
        {tanpaAturan.length > 0 && matriks.length > 0 && <p className="subtle" style={{ marginTop: 8 }}>Jabatan tanpa aturan: {tanpaAturan.slice(0, 12).join(', ')}{tanpaAturan.length > 12 ? `, dan ${tanpaAturan.length - 12} lainnya` : ''}.</p>}
      </section>

      {matriks.length > 0 && <section className="panel tr-panel">
        <div className="pn-head"><div><h3 className="pn-title">Pemenuhan per karyawan</h3><p className="pn-sub">{tampil.length} karyawan ditampilkan</p></div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <select value={filter} onChange={e => setFilter(e.target.value)} aria-label="Saring"><option value="kurang">Hanya yang kurang</option><option value="semua">Semua</option></select>
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="Cari nama/AMODI/jabatan" aria-label="Cari" />
            <button type="button" className="btn light mini" onClick={unduh} disabled={!hasil.length}>Unduh Excel</button>
          </div></div>
        {tampil.length ? <table className="ttable"><thead><tr><th>Karyawan</th><th>Jabatan</th><th>Status</th></tr></thead><tbody>
          {tampil.slice(0, 300).map(h => <tr key={h.row.id || `${h.row.row_index}`}>
            <td>{onProfil ? <button type="button" className="ud-name" onClick={() => onProfil(h.row)}><strong>{h.nama || '—'}</strong></button> : <strong>{h.nama || '—'}</strong>}<br /><small className="subtle">{h.id ?? '—'}</small></td>
            <td>{h.jabatan}</td>
            <td style={{ whiteSpace: 'normal' }}>{h.item.map(i => <span key={i.nama} className="badge" data-tone={TONE[i.status]} title={i.exp ? `Berlaku s.d. ${tgl(i.exp)}` : LABEL[i.status]} style={{ marginRight: 4, marginBottom: 4, display: 'inline-block' }}>{i.nama}: {LABEL[i.status]}</span>)}</td>
          </tr>)}
        </tbody></table> : <p className="subtle">{filter === 'kurang' ? 'Semua karyawan sudah memenuhi aturan jabatannya.' : 'Tidak ada karyawan dengan jabatan yang punya aturan.'}</p>}
        {tampil.length > 300 && <p className="subtle">Menampilkan 300 pertama. Gunakan pencarian atau unduh Excel untuk semuanya.</p>}
      </section>}
    </div>
  );
}
