import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { deleteRec, saveRec } from './LaporanShe.jsx';
import { supabase } from './supabase';
import { kompres } from './LaporanTahap4.jsx';
import { buatExcelSS, muatCetakan } from './ssXlsx.js';
import { KATEGORI, KRITERIA, MOD_SS, PENILAI, PERBAIKAN, daftarSS, kunciSS, listFoto, ssBaru, totalPenilai } from './ss.js';
import './dashboard.css';
import './slss.css';

const STATUS = [['', '-'], ['Dilaksanakan', 'Dilaksanakan'], ['Ditolak', 'Ditolak']];
const ATASAN = [['gl', 'Group Leader'], ['sh', 'Section Head'], ['dh', 'Departemen Head']];

// Suggestion System: daftar ide perbaikan + form lengkap (Form MSD/F-024), foto sebelum/sesudah di Google Drive.
export default function Ss({ data, loading, canWrite, onRefresh, onNotice }) {
  const [bulan, setBulan] = useState('');
  const [edit, setEdit] = useState(null); // { row_index|null, d }
  const [simpan, setSimpan] = useState(false);
  const [status, setStatus] = useState('');

  const semua = useMemo(() => daftarSS(data).sort((a, b) => String(b.TglUsulan).localeCompare(String(a.TglUsulan)) || b.row_index - a.row_index), [data]);
  const bulanAda = useMemo(() => [...new Set(semua.map(r => String(r.TglUsulan || '').slice(0, 7)).filter(Boolean))].sort().reverse(), [semua]);
  const tampil = useMemo(() => semua.filter(r => !bulan || String(r.TglUsulan).slice(0, 7) === bulan), [semua, bulan]);

  const set = (k, v) => setEdit(e => ({ ...e, d: { ...e.d, [k]: v } }));
  const setAtasan = (a, k, v) => setEdit(e => ({ ...e, d: { ...e.d, Atasan: { ...e.d.Atasan, [a]: { ...(e.d.Atasan || {})[a], [k]: v } } } }));
  const setNilai = (k, p, v) => setEdit(e => ({ ...e, d: { ...e.d, Nilai: { ...e.d.Nilai, [k]: { ...(e.d.Nilai || {})[k], [p]: v } } } }));
  const setKomentar = (k, v) => setEdit(e => ({ ...e, d: { ...e.d, Komentar: { ...e.d.Komentar, [k]: v } } }));
  const toggle = (k, nilai) => setEdit(e => { const a = e.d[k] || []; return { ...e, d: { ...e.d, [k]: a.includes(nilai) ? a.filter(x => x !== nilai) : [...a, nilai] } }; });

  const baru = () => setEdit({ row_index: null, d: ssBaru() });
  const buka = r => { const { row_index, ...d } = r; setEdit({ row_index, d: { ...ssBaru(), ...JSON.parse(JSON.stringify(d)) } }); setStatus(''); };

  const urutBaru = tgl => { const bln = String(tgl).slice(0, 7); const pakai = new Set(semua.filter(r => String(r.TglUsulan).slice(0, 7) === bln).map(r => r.row_index)); for (let n = 1; n < 100; n += 1) if (!pakai.has(kunciSS(tgl, n))) return { k: kunciSS(tgl, n), n }; return null; };
  const simpanSS = async () => {
    const d = { ...edit.d };
    if (!String(d.Judul).trim() || !String(d.Pembuat).trim()) { window.alert('Judul ide dan nama pembuat wajib diisi.'); return; }
    if (!d.TglUsulan) { window.alert('Tanggal usulan wajib diisi.'); return; }
    let k = edit.row_index;
    if (!k) { const u = urutBaru(d.TglUsulan); if (!u) { window.alert('Ide bulan ini penuh.'); return; } k = u.k; if (!String(d.NoIde).trim()) d.NoIde = `SS-${String(d.TglUsulan).slice(0, 7)}-${String(u.n).padStart(2, '0')}`; }
    setSimpan(true);
    try { await saveRec(MOD_SS, k, d); setEdit(null); onNotice?.('Ide SS tersimpan.'); if (onRefresh) await onRefresh(); }
    catch (err) { window.alert(`Gagal menyimpan: ${err.message}`); } finally { setSimpan(false); }
  };
  const hapus = async () => {
    if (!edit.row_index || !window.confirm(`Hapus ide "${edit.d.Judul}"? Foto di Google Drive tetap ada.`)) return;
    try { await deleteRec(MOD_SS, edit.row_index); setEdit(null); if (onRefresh) await onRefresh(); } catch (err) { window.alert(`Gagal menghapus: ${err.message}`); }
  };

  // Foto sebelum/sesudah: kamera atau galeri/disk, tersimpan di Google Drive lewat fungsi server.
  const unggah = async (kunci, files) => {
    if (!files.length) return;
    let ok = 0;
    try {
      for (let i = 0; i < files.length; i += 1) {
        setStatus(`Mengunggah foto ${i + 1} dari ${files.length}...`);
        const blob = await kompres(files[i], 1600, 0.8);
        const fd = new FormData();
        fd.append('file', blob, 'foto.jpg');
        fd.append('modul', MOD_SS);
        fd.append('nama', `SS ${edit.d.NoIde || 'baru'} ${kunci === 'FotoSebelum' ? 'sebelum' : 'sesudah'} ${Date.now()}.jpg`);
        const { data: d, error } = await supabase.functions.invoke('upload-foto-drive', { body: fd });
        if (error) { let pesan = error.message; try { const j = await error.context.json(); if (j?.error) pesan = j.error; } catch (e) { /* pakai pesan bawaan */ } throw new Error(pesan); }
        if (!d?.url) throw new Error(d?.error || 'Drive tidak mengembalikan tautan.');
        setEdit(e => ({ ...e, d: { ...e.d, [kunci]: [...listFoto(e.d[kunci]), d.url] } })); ok += 1;
      }
      setStatus(`${ok} foto terunggah ke Google Drive. Klik Simpan untuk menyimpan ide.`);
    } catch (err) { setStatus(`Gagal unggah: ${err.message}`); window.alert(`Gagal mengunggah foto: ${err.message}`); }
  };
  const tempel = kunci => { const u = window.prompt('Tempel tautan foto (https://...)'); if (u && /^https?:\/\/\S+$/i.test(u.trim())) setEdit(e => ({ ...e, d: { ...e.d, [kunci]: [...listFoto(e.d[kunci]), u.trim()] } })); };
  const lepas = (kunci, u) => { if (window.confirm('Lepas foto ini dari ide? Berkasnya tetap ada di Google Drive.')) setEdit(e => ({ ...e, d: { ...e.d, [kunci]: listFoto(e.d[kunci]).filter(x => x !== u) } })); };

  const FotoBlok = ({ kunci, judul }) => (
    <div className="ss-f ss-wide">
      <span>{judul}</span>
      <div className="ss-foto">
        {listFoto(edit.d[kunci]).map((u, i) => <span key={u} className="kf-foto-chip"><a href={u} target="_blank" rel="noreferrer">Foto {i + 1}</a><button type="button" aria-label="Lepas foto" onClick={() => lepas(kunci, u)}>×</button></span>)}
        <label className="btn light mini kf-up">Ambil foto<input type="file" accept="image/*" capture="environment" hidden onChange={e => { unggah(kunci, [...e.target.files]); e.target.value = ''; }} /></label>
        <label className="btn light mini kf-up">Pilih dari galeri / disk<input type="file" accept="image/*" multiple hidden onChange={e => { unggah(kunci, [...e.target.files]); e.target.value = ''; }} /></label>
        <button type="button" className="btn light mini" onClick={() => tempel(kunci)}>Tempel tautan</button>
      </div>
    </div>
  );

  // Excel dengan tata letak sama persis dengan form asli (MSD/F-024): satu sheet per ide, foto ikut tertanam.
  const unduhForm = async daftar => {
    if (!daftar.length) return;
    setStatus('Menyiapkan Excel format F-024...');
    try {
      const JSZip = (await import('jszip')).default;
      const tpl = await muatCetakan(JSZip);
      const ambil = async u => {
        const id = (/\/file\/d\/([\w-]+)/.exec(u) || /[?&]id=([\w-]+)/.exec(u) || [])[1];
        if (!id) return null;
        const { data: b, error } = await supabase.functions.invoke('ambil-foto-drive', { body: { id, modul: MOD_SS } });
        if (error || !(b instanceof Blob)) return null;
        return new Uint8Array(await b.arrayBuffer());
      };
      const bytes = await buatExcelSS(JSZip, daftar, tpl, ambil);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      a.download = daftar.length === 1 ? `SS_${String(daftar[0].NoIde || 'ide').replace(/[^\w-]+/g, '_')}.xlsx` : `Suggestion_System${bulan ? `_${bulan}` : ''}.xlsx`;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      setStatus('Excel F-024 terunduh.');
    } catch (err) { setStatus(`Gagal membuat Excel: ${err.message}`); window.alert(`Gagal membuat Excel: ${err.message}`); }
  };

  const unduh = () => {
    const wb = XLSX.utils.book_new();
    const rows = tampil.map(r => ({ 'No Ide': r.NoIde, 'Tanggal usulan': r.TglUsulan, Judul: r.Judul, Pembuat: r.Pembuat, NRP: r.NRP, Dept: r.Dept, Kategori: (r.Kategori || []).join(', '), Lokasi: r.Lokasi, 'Jenis perbaikan': (r.Perbaikan || []).join(', '), Masalah: r.Masalah, 'Ide yang diajukan': r.Ide, 'Proses / cara penggunaan': r.Proses, Manfaat: r.Manfaat, 'Foto sebelum': listFoto(r.FotoSebelum).join(' '), 'Foto sesudah': listFoto(r.FotoSesudah).join(' '), 'Persetujuan GL': (r.Atasan?.gl?.status || ''), 'Persetujuan Section Head': (r.Atasan?.sh?.status || ''), 'Persetujuan Dept Head': (r.Atasan?.dh?.status || ''), 'Total nilai': r.TotalNilai, Klas: r.Klas, 'Hadiah (Rp)': r.Hadiah }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Daftar SS');
    const nil = [];
    tampil.forEach(r => KRITERIA.forEach(([k, grup, nama]) => nil.push({ 'No Ide': r.NoIde, Judul: r.Judul, Kelompok: grup, Kriteria: nama, 'Dept Head': (r.Nilai?.[k] || {}).dh ?? '', 'Project Mgr': (r.Nilai?.[k] || {}).pm ?? '', 'Komite HO': (r.Nilai?.[k] || {}).ho ?? '', Komentar: r.Komentar?.[k] || '' })));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(nil), 'Penilaian');
    XLSX.writeFile(wb, `Suggestion_System${bulan ? `_${bulan}` : ''}.xlsx`);
  };

  if (edit) {
    const d = edit.d;
    return (
      <div className="page-content dash">
        <div className="dash-top"><div><h1>{edit.row_index ? 'Ubah ide SS' : 'Ide SS baru'}</h1><p className="subtle">Form MSD/F-024 Revisi 2 · {d.NoIde || 'nomor ide dibuat otomatis saat disimpan'}</p></div></div>
        <section className="panel tr-panel ss-form">
          <fieldset disabled={!canWrite} className="ss-fs">
          <h3>Data ide</h3>
          <div className="ss-grid">
            <label className="ss-f">No Ide<input value={d.NoIde} onChange={e => set('NoIde', e.target.value)} placeholder="otomatis" /></label>
            <label className="ss-f">Distrik<input value={d.Distrik} onChange={e => set('Distrik', e.target.value)} /></label>
            <label className="ss-f">Tanggal laporan<input type="date" value={d.TglLaporan} onChange={e => set('TglLaporan', e.target.value)} /></label>
            <label className="ss-f">Tanggal usulan<input type="date" value={d.TglUsulan} onChange={e => set('TglUsulan', e.target.value)} /></label>
            <label className="ss-f ss-wide">Judul ide<input value={d.Judul} onChange={e => set('Judul', e.target.value)} /></label>
            <label className="ss-f">Nama pembuat<input value={d.Pembuat} onChange={e => set('Pembuat', e.target.value)} /></label>
            <label className="ss-f">NRP<input value={d.NRP} onChange={e => set('NRP', e.target.value)} /></label>
            <label className="ss-f">Dept<input value={d.Dept} onChange={e => set('Dept', e.target.value)} /></label>
            <label className="ss-f">Tanggal penemuan<input type="date" value={d.TglTemu} onChange={e => set('TglTemu', e.target.value)} /></label>
            <label className="ss-f">Hubungan penemuan<select value={d.Hubungan} onChange={e => set('Hubungan', e.target.value)}><option>Pekerjaannya</option><option>Bukan Pekerjaannya</option></select></label>
            <label className="ss-f">Lokasi penemuan<input value={d.Lokasi} onChange={e => set('Lokasi', e.target.value)} /></label>
          </div>
          <div className="ss-f"><span>Kategori</span><div className="ss-chk">{KATEGORI.map(k => <label key={k}><input type="checkbox" checked={(d.Kategori || []).includes(k)} onChange={() => toggle('Kategori', k)} />{k}</label>)}</div></div>
          <h3>Masalah dan ide</h3>
          <div className="ss-grid">
            <label className="ss-f ss-wide">Masalah yang dihadapi<input value={d.Masalah} onChange={e => set('Masalah', e.target.value)} /></label>
            <label className="ss-f ss-wide">Uraian masalah<textarea value={d.UraianMasalah} onChange={e => set('UraianMasalah', e.target.value)} /></label>
            <label className="ss-f ss-wide">Ide yang diajukan<textarea value={d.Ide} onChange={e => set('Ide', e.target.value)} /></label>
            <FotoBlok kunci="FotoSebelum" judul="Foto keadaan sekarang (sebelum)" />
            <FotoBlok kunci="FotoSesudah" judul="Foto sesudah perbaikan" />
            <label className="ss-f ss-wide">Uraian proses / cara penggunaan<textarea value={d.Proses} onChange={e => set('Proses', e.target.value)} /></label>
            <label className="ss-f ss-wide">Evaluasi hasil: manfaat dan cost / benefit<textarea value={d.Manfaat} onChange={e => set('Manfaat', e.target.value)} /></label>
          </div>
          <div className="ss-f"><span>Tinjauan: perbaikan bersifat</span><div className="ss-chk">{PERBAIKAN.map(k => <label key={k}><input type="checkbox" checked={(d.Perbaikan || []).includes(k)} onChange={() => toggle('Perbaikan', k)} />{k}</label>)}</div></div>
          <h3>Persetujuan atasan</h3>
          <table className="ss-nilai"><thead><tr><th>Jabatan</th><th>Nama</th><th>Tanggal</th><th>Keputusan</th></tr></thead>
            <tbody>{ATASAN.map(([a, l]) => { const v = (d.Atasan || {})[a] || {}; return (
              <tr key={a}><td>{l}</td><td><input className="k" value={v.nama || ''} onChange={e => setAtasan(a, 'nama', e.target.value)} /></td><td><input type="date" style={{ width: 150 }} value={v.tgl || ''} onChange={e => setAtasan(a, 'tgl', e.target.value)} /></td>
                <td><select value={v.status || ''} onChange={e => setAtasan(a, 'status', e.target.value)}>{STATUS.map(([x, y]) => <option key={x} value={x}>{y}</option>)}</select></td></tr>); })}</tbody></table>
          <h3>Kriteria penilaian</h3>
          <div style={{ overflowX: 'auto' }}>
            <table className="ss-nilai"><thead><tr><th>Kelompok</th><th>Kriteria</th>{PENILAI.map(([p, l]) => <th key={p}>{l}</th>)}<th>Komentar</th></tr></thead>
              <tbody>{KRITERIA.map(([k, grup, nama]) => (
                <tr key={k}><td>{grup}</td><td>{nama}</td>{PENILAI.map(([p]) => <td key={p}><input inputMode="decimal" value={(d.Nilai?.[k] || {})[p] ?? ''} onChange={e => setNilai(k, p, e.target.value)} /></td>)}<td><input className="k" value={d.Komentar?.[k] || ''} onChange={e => setKomentar(k, e.target.value)} /></td></tr>))}
                <tr><td colSpan={2}><b>Total</b></td>{PENILAI.map(([p]) => <td key={p}><b>{totalPenilai(d, p)}</b></td>)}<td /></tr></tbody></table>
          </div>
          <div className="ss-grid">
            <label className="ss-f">Total nilai<input value={d.TotalNilai} onChange={e => set('TotalNilai', e.target.value)} /></label>
            <label className="ss-f">Klas<input value={d.Klas} onChange={e => set('Klas', e.target.value)} /></label>
            <label className="ss-f">Hadiah (Rp)<input inputMode="numeric" value={d.Hadiah} onChange={e => set('Hadiah', e.target.value)} /></label>
          </div>
          </fieldset>
          {status && <p className="subtle">{status}</p>}
          <div className="sl-aksi">
            {canWrite && <button type="button" className="btn amber mini" disabled={simpan} onClick={simpanSS}>{simpan ? 'Menyimpan...' : 'Simpan'}</button>}
            <button type="button" className="btn light mini" onClick={() => setEdit(null)}>{canWrite ? 'Batal' : 'Tutup'}</button>
            {edit.row_index && <button type="button" className="btn light mini" onClick={() => unduhForm([{ ...edit.d }])}>Unduh Excel (format F-024)</button>}
            {canWrite && edit.row_index && <button type="button" className="btn light mini" onClick={hapus}>Hapus</button>}
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="page-content dash">
      <div className="dash-top"><div><h1>SS (Suggestion System)</h1><p className="subtle">Ide perbaikan dari karyawan subkon: form lengkap, foto sebelum/sesudah, dan penilaian.</p></div></div>
      <div className="sl-wrap">
        <div className="sl-bar">
          <label className="sl-f">Bulan usulan<select value={bulan} onChange={e => setBulan(e.target.value)}><option value="">Semua</option>{bulanAda.map(b => <option key={b} value={b}>{b}</option>)}</select></label>
          {canWrite && <button type="button" className="btn amber mini" onClick={baru}>+ Ide baru</button>}
          {!!tampil.length && <button type="button" className="btn light mini" onClick={() => unduhForm([...tampil].reverse())}>Unduh Excel (format F-024)</button>}
          {!!tampil.length && <button type="button" className="btn light mini" onClick={unduh}>Unduh rekap daftar</button>}
          {status && <span className="subtle">{status}</span>}
        </div>
        <div className="ss-list">
          {loading && !semua.length ? <p className="subtle">Memuat...</p> : !tampil.length ? <section className="panel tr-panel ss-item"><span className="subtle">Belum ada ide.</span></section> : tampil.map(r => (
            <section key={r.row_index} className="panel tr-panel ss-item">
              <div><h4>{r.Judul}</h4><p className="subtle">{r.NoIde} · {r.Pembuat} ({r.NRP}) · {r.TglUsulan} · {(r.Kategori || []).join(', ')}</p></div>
              <div className="sl-aksi">
                {r.Atasan?.dh?.status && <span className="badge" data-tone={r.Atasan.dh.status === 'Dilaksanakan' ? 'green' : 'red'}>{r.Atasan.dh.status}</span>}
                {r.Klas && <span className="badge">Klas {r.Klas}</span>}
                <span className="badge">{listFoto(r.FotoSebelum).length + listFoto(r.FotoSesudah).length} foto</span>
                <button type="button" className="btn light mini" onClick={() => buka(r)}>{canWrite ? 'Buka / ubah' : 'Lihat'}</button>
              </div>
            </section>))}
        </div>
      </div>
    </div>
  );
}
