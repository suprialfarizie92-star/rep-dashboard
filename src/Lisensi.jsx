import { useTabelPintar } from './TabelPintar.jsx';
import React, { useEffect, useMemo, useState } from 'react';
import Icon from './Icon.jsx';
import { fmt, licenseDocs, norm, toDate, val } from './utils.js';
import { petaDokumen, tautanAman } from './dokumen.js';
import { supabase } from './supabase.js';
import { downloadNeedSurvey, isOn, sortSurvey } from './needSurvey.js';
import './dashboard.css';

const TABS = [['perhatian', 'Perlu perhatian'], ['lewat', 'Lewat'], ['segera', 'Segera'], ['aktif', 'Aktif'], ['semua', 'Semua'], ['bulan', 'Need Survey']];
const NAMA_BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const SURVEY_LEAD = 2; // Authority masuk Form Need Survey 2 bulan (hitungan bulan kalender) sebelum habis berlaku
const addMonth = (y, m, k) => { const t = y * 12 + m + k; return { y: Math.floor(t / 12), m: ((t % 12) + 12) % 12 }; };
const TYPE_ORDER = ['Authority', 'HighRisk', 'Escorting', 'PowerTools', 'Simper', 'Simpol']; // urutan saat kolom Lisensi diurutkan
const STATUS_ORDER = ['lewat', 'segera', 'aktif', 'none'];
const TONE = { lewat: 'red', segera: 'amber', aktif: 'green', none: 'gray' };
const LABEL = { lewat: 'Lewat', segera: 'Segera', aktif: 'Aktif', none: 'Tanpa tanggal' };
const fmtDate = d => d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
const sisa = left => (left === null ? '—' : left < 0 ? `${-left} hari lewat` : left === 0 ? 'Hari ini' : `${left} hari lagi`);

const isoOf = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
// Tambah tahun tanpa meloncat bulan (29 Feb menjadi 28 Feb di tahun biasa).
const addYears = (base, n) => { const d = new Date(base.getFullYear() + n, base.getMonth(), base.getDate()); return d.getMonth() !== base.getMonth() ? new Date(base.getFullYear() + n, base.getMonth() + 1, 0) : d; };
const toSerial = iso => { const [y, m, d] = iso.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / 86400000) + 25569; }; // angka tanggal Excel

/** Dialog "Perpanjang lisensi": mengisi tanggal berlaku baru langsung ke kolom lisensi di Data_Karyawan. */
function PerpanjangModal({ it, onClose, onSaved }) {
  const [value, setValue] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { const h = e => { if (e.key === 'Escape' && !busy) onClose(); }; window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [busy, onClose]);
  // Isi cepat dihitung dari tanggal berlaku saat ini; bila sudah lewat, dari hari ini.
  const base = it.exp >= new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate()) ? it.exp : new Date();
  const nrp = val(it.row, 'NRP', 'AMODI') || it.id;
  const save = async e => {
    e.preventDefault();
    if (!value) { setErr('Pilih tanggal berlaku yang baru.'); return; }
    const nd = toDate(value);
    if (!nd || nd <= it.exp) { setErr(`Tanggal baru harus setelah ${fmtDate(it.exp)}.`); return; }
    setBusy(true); setErr('');
    try {
      if (!supabase) throw new Error('Supabase belum dikonfigurasi.');
      if (it.rowIndex === undefined || it.rowIndex === null) throw new Error('Baris karyawan tidak ditemukan.');
      // Ambil baris terbaru dulu supaya perubahan lain pada karyawan yang sama tidak tertimpa.
      const { data: found, error: e1 } = await supabase.from('app_data').select('id,data').eq('module', 'Data_Karyawan').eq('row_index', it.rowIndex).limit(1);
      if (e1) throw e1;
      if (!found?.length) throw new Error('Baris karyawan tidak ditemukan.');
      const cur = found[0].data || {};
      const next = { ...cur, [it.key]: typeof cur[it.key] === 'number' ? toSerial(value) : value };
      const { data: upd, error: e2 } = await supabase.from('app_data').update({ data: next, updated_at: new Date().toISOString() }).eq('id', found[0].id).select('id');
      if (e2) throw e2;
      if (!upd?.length) throw new Error('Perubahan tidak disimpan. Akun ini mungkin tidak punya izin mengubah Data Karyawan.');
      onSaved(`${it.type} ${it.nama || it.id} diperpanjang sampai ${fmtDate(nd)}.`);
    } catch (ex) { setErr(`Gagal menyimpan: ${ex.message || ex}`); setBusy(false); }
  };
  return (
    <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <form className="lic-modal" onSubmit={save} role="dialog" aria-modal="true" aria-labelledby="lic-modal-title">
        <h2 id="lic-modal-title">Perpanjang lisensi</h2>
        <p className="lic-modal-who"><b>{it.nama || '—'}</b>{nrp ? ` (${nrp})` : ''}{it.jabatan ? ` - ${it.jabatan}` : ''}</p>
        <p className="lic-modal-cur">{it.type}, berlaku s.d. {fmtDate(it.exp)}</p>
        <label className="lic-modal-field">Berlaku s.d. yang baru
          <input type="date" value={value} onChange={e => { setValue(e.target.value); setErr(''); }} autoFocus disabled={busy} />
        </label>
        <div className="lic-modal-quick"><span>Isi cepat:</span>
          {[1, 2, 3].map(n => <button type="button" key={n} disabled={busy} onClick={() => { setValue(isoOf(addYears(base, n))); setErr(''); }}>+{n} tahun</button>)}
        </div>
        {err && <div className="lic-modal-err" role="alert">{err}</div>}
        <div className="lic-modal-actions">
          <button type="button" className="lic-modal-cancel" onClick={onClose} disabled={busy}>Batal</button>
          <button type="submit" className="lic-modal-save" disabled={busy}>{busy ? 'Menyimpan...' : 'Simpan'}</button>
        </div>
      </form>
    </div>
  );
}

export default function Lisensi({ data, loading, canWrite, preset, onRefresh }) {
  const [win, setWin] = useState(30);
  const [tab, setTab] = useState(preset?.initial || 'perhatian');
  const [type, setType] = useState('');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState({ k: 'left', dir: 1 }); // k: nama, jabatan, type, exp, left, status; dir 1 naik, -1 turun
  const now = new Date();
  const [bm, setBm] = useState(now.getMonth());
  const [by, setBy] = useState(now.getFullYear());
  const [acuan, setAcuan] = useState('expiry'); // 'expiry' = bulan habis berlaku, 'form' = bulan form survey
  const [dl, setDl] = useState(false);
  useEffect(() => { if (preset?.initial) setTab(preset.initial); }, [preset]);

  const all = useMemo(() => licenseDocs(data), [data]);

  const statusOf = it => (it.left === null ? 'none' : it.left < 0 ? 'lewat' : it.left <= win ? 'segera' : 'aktif');
  const count = s => all.filter(it => statusOf(it) === s).length;
  const types = useMemo(() => [...new Set(all.map(i => i.type))].sort(), [all]);

  // Bulan habis berlaku yang dicari: langsung (acuan expiry) atau 2 bulan setelah bulan form (acuan form).
  const target = acuan === 'form' ? addMonth(by, bm, SURVEY_LEAD) : { y: by, m: bm };
  const formAt = acuan === 'form' ? { y: by, m: bm } : addMonth(by, bm, -SURVEY_LEAD);
  const inTarget = it => it.exp && it.exp.getFullYear() === target.y && it.exp.getMonth() === target.m;
  const survey = useMemo(() => {
    const seen = new Set();
    const list = all.filter(it => it.type === 'Authority' && inTarget(it) && !seen.has(it.id || it.nama) && seen.add(it.id || it.nama))
      .map(it => ({ ...it, certs: Object.fromEntries(['P360', 'FMX420', 'PC210', 'PC350', 'D85'].map(k => [k, isOn(val(it.row, k))])) }));
    return sortSurvey(list); // GL Mekanik, Operator DT, jabatan lain, lalu Operator A2B
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, target.y, target.m]);
  const unduhForm = async () => {
    setDl(true);
    try { await downloadNeedSurvey(survey.map(it => ({ nama: it.nama, exp: it.exp, certs: it.certs })), { month: formAt.m, year: formAt.y }); } catch (e) { window.alert(`Gagal membuat form: ${e.message}`); } finally { setDl(false); }
  };

  const rows = useMemo(() => {
    const needle = norm(q);
    return all
      .filter(it => {
        const s = statusOf(it);
        if (tab === 'bulan') { if (!inTarget(it)) return false; if ((acuan === 'form' ? 'Authority' : type) && it.type !== (acuan === 'form' ? 'Authority' : type)) return false; return !needle || [it.nama, it.id, it.jabatan].some(v => norm(v).includes(needle)); }
        if (tab === 'perhatian' ? !(s === 'lewat' || s === 'segera') : tab !== 'semua' && s !== tab) return false;
        if (type && it.type !== type) return false;
        return !needle || [it.nama, it.id, it.jabatan].some(v => norm(v).includes(needle));
      })
      .sort((a, b) => {
        const key = it => (sort.k === 'type' ? (TYPE_ORDER.indexOf(it.type) < 0 ? 99 : TYPE_ORDER.indexOf(it.type))
          : sort.k === 'status' ? STATUS_ORDER.indexOf(statusOf(it))
          : sort.k === 'exp' ? (it.exp ? it.exp.getTime() : null)
          : sort.k === 'left' ? it.left
          : norm(it[sort.k]));
        const x = key(a); const y = key(b);
        // Yang tidak punya nilai selalu di bawah; sisanya menurut kolom yang dipilih, lalu sisa waktu, lalu nama.
        if (x === null || x === '') { if (!(y === null || y === '')) return 1; } else if (y === null || y === '') return -1;
        const c = (x > y ? 1 : x < y ? -1 : 0) * sort.dir;
        if (c) return c;
        if (a.left !== b.left) return a.left === null ? 1 : b.left === null ? -1 : a.left - b.left;
        return norm(a.nama) < norm(b.nama) ? -1 : norm(a.nama) > norm(b.nama) ? 1 : 0;
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, tab, type, q, sort, win, bm, by, acuan]);

  // Filter dan urutan ala Excel di judul kolom. Urutan awal tetap mengikuti sisa waktu (dari `rows`).
  const HEAD = ['Nama', 'Jabatan', 'Lisensi', 'Berlaku s.d.', 'Sisa waktu', 'Status', 'Berkas'];
  // Tautan berkas dari menu Dokumen Karyawan (kosong bila akun ini tidak punya akses menu itu).
  const dokPeta = useMemo(() => petaDokumen(data), [data]);
  const berkas = it => tautanAman((dokPeta.get(norm(it.id || it.nama))?.data || {})[it.type]);
  const T = useTabelPintar({
    head: HEAD, items: rows,
    teks: (it, j) => [it.nama, it.jabatan, it.type, it.exp ? `${String(it.exp.getDate()).padStart(2, '0')}/${String(it.exp.getMonth() + 1).padStart(2, '0')}/${it.exp.getFullYear()}` : '', it.left === null || it.left === undefined ? '' : sisa(it.left), LABEL[statusOf(it)], berkas(it) ? 'Ada' : ''][j],
    nilai: (it, j) => (j === 2 ? (TYPE_ORDER.indexOf(it.type) < 0 ? 99 : TYPE_ORDER.indexOf(it.type)) : j === 3 ? (it.exp ? it.exp.getTime() : null) : j === 4 ? it.left : j === 5 ? STATUS_ORDER.indexOf(statusOf(it)) : undefined)
  });
  const tampil = T.tampil;

  // "Perpanjang" membuka dialog; tanggal baru langsung disimpan ke kolom lisensi karyawan itu.
  const [ext, setExt] = useState(null);
  const [done, setDone] = useState('');
  useEffect(() => { if (!done) return undefined; const t = setTimeout(() => setDone(''), 5000); return () => clearTimeout(t); }, [done]);

  const stat = (value, label, tone, to) => (
    <button type="button" className={`dcard${tab === to ? ' on' : ''}`} data-tone={tone} onClick={() => setTab(to)} aria-pressed={tab === to}><b>{fmt(value, 0)}</b><span>{label}</span></button>
  );

  return (
    <div className="page-content dash">
      <div className="dash-top">
        <div>
          <h1>Lisensi</h1>
          <p className="subtle">Masa berlaku lisensi tiap karyawan: Authority, Escorting, HighRisk, PowerTools, Simper, dan Simpol.</p>
        </div>
        <div className="dash-filters">
          <label>Batas peringatan<select value={win} onChange={e => setWin(Number(e.target.value))}>{[30, 60, 90].map(d => <option key={d} value={d}>{d} hari</option>)}</select></label>
          <button type="button" className="btn light" onClick={onRefresh}><Icon name="refresh" size={15} /> Perbarui</button>
        </div>
      </div>

      {done && <div className="lic-done" role="status">{done}</div>}
      {ext && <PerpanjangModal it={ext} onClose={() => setExt(null)} onSaved={msg => { setExt(null); setDone(msg); if (onRefresh) onRefresh(); }} />}

      <div className="dgrid">
        {stat(count('lewat'), 'Sudah lewat', 'red', 'lewat')}
        {stat(count('segera'), `Habis dalam ${win} hari`, 'amber', 'segera')}
        {stat(count('aktif'), 'Masih aktif', 'green', 'aktif')}
        {stat(all.length, 'Total dokumen', 'gray', 'semua')}
      </div>

      <section className="panel tr-panel">
        <div className="lic-bar">
          <input className="dash-search" value={q} onChange={e => setQ(e.target.value)} placeholder="Cari nama, AMODI, atau jabatan" aria-label="Cari lisensi" />
          <div className="seg-tabs" role="group" aria-label="Status lisensi">
            {TABS.map(([key, label]) => <button type="button" key={key} aria-pressed={tab === key} onClick={() => setTab(key)}>{label}</button>)}
          </div>
          <select className="dash-select" value={tab === 'bulan' && acuan === 'form' ? 'Authority' : type} disabled={tab === 'bulan' && acuan === 'form'} onChange={e => setType(e.target.value)} aria-label="Jenis lisensi">
            <option value="">Semua</option>{types.map(x => <option key={x}>{x}</option>)}
          </select>
          <span className="count">{rows.length} dokumen{tab === 'bulan' ? ` • ${NAMA_BULAN[target.m]} ${target.y}` : ''}</span>
        </div>

        {tab === 'bulan' && (
          <div className="lic-bar" style={{ alignItems: 'flex-end', flexWrap: 'wrap', gap: 12 }}>
            <label>Acuan<select className="dash-select" value={acuan} onChange={e => setAcuan(e.target.value)}>
              <option value="expiry">Bulan habis berlaku</option><option value="form">Bulan form survey (Authority)</option></select></label>
            <label>Bulan<select className="dash-select" value={bm} onChange={e => setBm(Number(e.target.value))}>{NAMA_BULAN.map((n, i) => <option key={n} value={i}>{n}</option>)}</select></label>
            <label>Tahun<select className="dash-select" value={by} onChange={e => setBy(Number(e.target.value))}>{Array.from({ length: 6 }, (_, i) => now.getFullYear() - 1 + i).map(y => <option key={y} value={y}>{y}</option>)}</select></label>
            <span className="subtle" style={{ flex: '1 1 260px' }}>
              Menampilkan lisensi yang habis berlaku di <b>{NAMA_BULAN[target.m]} {target.y}</b>.
              {' '}Authority yang habis di bulan itu masuk <b>Form Need Survey {NAMA_BULAN[formAt.m]} {formAt.y}</b> ({SURVEY_LEAD} bulan sebelumnya).
            </span>
            <button type="button" className="btn primary" disabled={dl || !survey.length} onClick={unduhForm}><Icon name="download" size={15} /> {dl ? 'Membuat...' : `Unduh Form Need Survey (${survey.length} orang)`}</button>
          </div>
        )}
        {loading && !data.length ? (
          <div className="loading-state"><div className="spinner" />Memuat data...</div>
        ) : (
          <>
          {T.bar}
          <div className="tr-scroll">
            <table className="ttable">
              <thead>
                <tr>
                  {HEAD.map((h, j) => T.th(j))}
                  {canWrite && <th>Aksi</th>}
                </tr>
              </thead>
              <tbody>
                {tampil.map(it => {
                  const s = statusOf(it);
                  return (
                    <tr key={it.k}>
                      <td className="lic-name"><strong>{it.nama || '—'}</strong><small>{it.id || '—'}</small></td>
                      <td>{it.jabatan || '—'}</td>
                      <td><span className="lic-type" data-t={String(it.type).toLowerCase()}>{it.type}</span></td>
                      <td>{it.exp ? fmtDate(it.exp) : '—'}</td>
                      <td>{sisa(it.left)}</td>
                      <td><span className="badge" data-tone={TONE[s]}>{LABEL[s]}</span></td>
                      <td>{berkas(it) ? <a className="foto-badge" href={berkas(it)} target="_blank" rel="noopener noreferrer" title="Buka berkas di Google Drive">Buka</a> : '—'}</td>
                      {canWrite && <td><button type="button" className="btn amber mini" onClick={() => setExt(it)}>Perpanjang</button></td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!tampil.length && <div className="no-results">{all.length ? 'Tidak ada lisensi yang cocok dengan filter ini.' : 'Belum ada tanggal lisensi di Data Karyawan. Pastikan kolom Authority, Escorting, HighRisk, PowerTools, Simper, atau Simpol berisi tanggal berlaku.'}</div>}
          </div>
          </>
        )}
      </section>
    </div>
  );
}
