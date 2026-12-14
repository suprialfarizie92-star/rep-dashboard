import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { deleteRec, saveMany, saveRec } from './LaporanShe.jsx';
import { supabase } from './supabase';
import { kompres } from './LaporanTahap4.jsx';
import { KOLOM, MOD_SPIP, bacaSpip, daftarSpip, kunciButir, labelSisa, sisaHari, statusSpip, terapkanUnit } from './spip.js';
import { useTabelPintar } from './TabelPintar.jsx';
import { buatExcelSPIP, muatCetakanSPIP } from './spipXlsx.js';
import './dashboard.css';
import './slss.css';

const LANGKAH = 60; // jumlah baris yang dibuka tiap kali digulir sampai bawah
const NADA = { expired: 'red', segera: 'amber', aman: 'green', tanpa: '' };
const NAMA_STATUS = { expired: 'Expired', segera: 'Segera expired', aman: 'Aman', tanpa: 'Tanpa tanggal' };
const links = v => (Array.isArray(v) ? v : [v]).map(x => String(x ?? '').trim()).filter(x => /^https?:\/\/\S+$/i.test(x));

// Daftar Sarana, Prasarana, Instalasi dan Peralatan Pertambangan (SPIP): filter, pengingat expired, foto/dokumen di Google Drive.
export default function Spip({ data, loading, canWrite, isAdmin, onRefresh, onNotice }) {
  const [kel, setKel] = useState('');
  const [daf, setDaf] = useState('');
  const [stat, setStat] = useState('');
  const [q, setQ] = useState('');
  const [tampilN, setTampilN] = useState(LANGKAH);
  const ujung = useRef(null);
  const [edit, setEdit] = useState(null); // { row_index|null, d }
  const [busy, setBusy] = useState('');
  const [status, setStatus] = useState('');
  const berkas = useRef(null);

  const semuaPenuh = useMemo(() => terapkanUnit(daftarSpip(data), data), [data]);
  const semua = useMemo(() => semuaPenuh.filter(r => !r.offHire), [semuaPenuh]); // unit OFF HIRE tidak ditampilkan
  const t = useMemo(() => new Date(), []);
  const dengan = useMemo(() => semua.map(r => ({ ...r, st: statusSpip(r), sisa: sisaHari(r.Expired) })), [semua]);
  const kelompok = useMemo(() => { const m = new Map(); dengan.forEach(r => m.set(r.Kelompok, (m.get(r.Kelompok) || 0) + 1)); return [...m.entries()]; }, [dengan]);
  const hit = s => dengan.filter(r => r.st === s && (!kel || r.Kelompok === kel)).length;
  const daftarOps = useMemo(() => [...new Set(dengan.filter(r => !kel || r.Kelompok === kel).map(r => r.Daftar).filter(Boolean))], [dengan, kel]);
  const tampil = useMemo(() => {
    const k = q.trim().toLowerCase();
    return dengan.filter(r => (!kel || r.Kelompok === kel) && (!daf || r.Daftar === daf) && (!stat || r.st === stat)
      && (!k || [r.Nama, r.Spesifikasi, r.Merek, r.Kode, r.Lokasi, r.Daftar, r.TTPYB].some(x => String(x || '').toLowerCase().includes(k))))
      .sort((a, b) => (stat ? (a.sisa ?? 1e9) - (b.sisa ?? 1e9) : a.row_index - b.row_index));
  }, [dengan, kel, daf, stat, q]);
  const HEAD = ['No', 'Kelompok', 'Daftar', 'Nama', 'Spesifikasi', 'Merek', 'Kode', 'Lokasi', 'Terakhir', 'Expired', 'Status', 'Criticality', 'Berkas', ''];
  const TP = useTabelPintar({
    head: HEAD, items: tampil, tanpaFilter: [0, 12],
    teks: (r, j) => [r.row_index, r.Kelompok, r.Daftar, r.Nama, r.Spesifikasi, r.Merek, r.Kode, r.Lokasi, r.Terakhir, r.Expired, r.st === 'tanpa' ? '' : NAMA_STATUS[r.st], r.Criticality, links(r.Foto).length + links(r.Dokumen).length || '', ''][j],
    nilai: (r, j) => (j === 0 ? r.row_index : j === 8 ? r.Terakhir || null : j === 9 ? r.Expired || null : j === 10 ? r.sisa : undefined),
  });
  const baris = TP.tampil.slice(0, tampilN);
  useEffect(() => { setTampilN(LANGKAH); }, [kel, daf, stat, q, TP.filter, TP.urut]);
  // Buka baris berikutnya otomatis saat penanda di dasar tabel terlihat (tanpa pindah halaman).
  useEffect(() => {
    const el = ujung.current; if (!el || tampilN >= TP.tampil.length) return undefined;
    const io = new IntersectionObserver(es => { if (es.some(x => x.isIntersecting)) setTampilN(n => n + LANGKAH); }, { rootMargin: '600px' });
    io.observe(el); return () => io.disconnect();
  }, [tampilN, TP.tampil.length, edit]);

  const set = (k, v) => setEdit(e => ({ ...e, d: { ...e.d, [k]: v } }));
  const baru = () => setEdit({ row_index: null, d: { Kelompok: kel || (kelompok[0] || [''])[0] || '', Daftar: daf, ...Object.fromEntries(KOLOM.map(([k]) => [k, ''])), Foto: [], Dokumen: [] } });
  const buka = r => { const { row_index, st, sisa, dariUnit, ketUnit, offHire, ...d } = r; setEdit({ row_index, dariUnit, d: { ...d, Foto: links(d.Foto), Dokumen: links(d.Dokumen) } }); setStatus(''); };

  const simpan = async () => {
    const d = { ...edit.d };
    if (!String(d.Nama).trim()) { window.alert('Nama SPIP wajib diisi.'); return; }
    if (!String(d.Kelompok).trim()) { window.alert('Kelompok wajib diisi.'); return; }
    const k = edit.row_index || (Math.max(0, ...semuaPenuh.map(r => r.row_index)) + 1);
    setBusy('simpan');
    try { await saveRec(MOD_SPIP, k, d); setEdit(null); onNotice?.('Butir SPIP tersimpan.'); if (onRefresh) await onRefresh(); }
    catch (err) { window.alert(`Gagal menyimpan: ${err.message}`); } finally { setBusy(''); }
  };
  const hapus = async () => {
    if (!edit.row_index || !window.confirm(`Hapus "${edit.d.Nama} ${edit.d.Kode || ''}" dari daftar SPIP? Berkas di Google Drive tetap ada.`)) return;
    try { await deleteRec(MOD_SPIP, edit.row_index); setEdit(null); if (onRefresh) await onRefresh(); } catch (err) { window.alert(`Gagal menghapus: ${err.message}`); }
  };

  // Foto atau dokumen (PDF) ke Google Drive lewat fungsi server.
  const unggah = async (jenis, files) => {
    if (!files.length) return;
    let ok = 0;
    try {
      for (let i = 0; i < files.length; i += 1) {
        setStatus(`Mengunggah ${i + 1} dari ${files.length}...`);
        const f = files[i]; const pdf = f.type === 'application/pdf';
        const blob = pdf ? f : await kompres(f, 1800, 0.82);
        const fd = new FormData();
        fd.append('file', blob, pdf ? 'dokumen.pdf' : 'foto.jpg');
        fd.append('modul', MOD_SPIP);
        fd.append('nama', `SPIP ${edit.d.Kode || edit.d.Nama || 'baru'} ${jenis} ${Date.now()}${pdf ? '.pdf' : '.jpg'}`);
        const { data: d, error } = await supabase.functions.invoke('upload-foto-drive', { body: fd });
        if (error) { let pesan = error.message; try { const j = await error.context.json(); if (j?.error) pesan = j.error; } catch (e) { /* pesan bawaan */ } throw new Error(pesan); }
        if (!d?.url) throw new Error(d?.error || 'Drive tidak mengembalikan tautan.');
        setEdit(e => ({ ...e, d: { ...e.d, [jenis]: [...links(e.d[jenis]), d.url] } })); ok += 1;
      }
      setStatus(`${ok} berkas terunggah ke Google Drive. Klik Simpan untuk menyimpan.`);
    } catch (err) { setStatus(`Gagal unggah: ${err.message}`); window.alert(`Gagal mengunggah: ${err.message}`); }
  };
  const tempel = jenis => { const u = window.prompt('Tempel tautan (https://...)'); if (u && /^https?:\/\/\S+$/i.test(u.trim())) setEdit(e => ({ ...e, d: { ...e.d, [jenis]: [...links(e.d[jenis]), u.trim()] } })); };
  const lepas = (jenis, u) => { if (window.confirm('Lepas berkas ini dari butir? Berkasnya tetap ada di Google Drive.')) setEdit(e => ({ ...e, d: { ...e.d, [jenis]: links(e.d[jenis]).filter(x => x !== u) } })); };

  // Impor dari Excel (khusus admin): mengganti isi daftar, foto/dokumen butir yang sama dipertahankan.
  const impor = async file => {
    if (!file) return;
    setBusy('impor');
    try {
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' });
      const baru2 = bacaSpip(aoa);
      if (!baru2.length) throw new Error('Tidak ada butir SPIP yang terbaca. Pastikan memakai format Daftar SPIP (judul di baris 4).');
      if (!window.confirm(`Terbaca ${baru2.length} butir SPIP dari "${file.name}".\nIsi daftar SPIP sekarang (${semua.length} butir) akan diganti. Foto dan dokumen butir yang sama dipertahankan. Lanjutkan?`)) return;
      const lama = new Map(semua.map(r => [kunciButir(r), r]));
      const rec = baru2.map((r, i) => { const o = lama.get(kunciButir(r)); return { row_index: i + 1, data: o ? { ...r, Foto: links(o.Foto), Dokumen: links(o.Dokumen) } : r }; });
      await saveMany(MOD_SPIP, rec);
      for (const r of semuaPenuh.filter(x => x.row_index > rec.length)) await deleteRec(MOD_SPIP, r.row_index);
      onNotice?.(`${rec.length} butir SPIP diimpor.`); if (onRefresh) await onRefresh();
    } catch (err) { window.alert(`Gagal impor: ${err.message}`); } finally { setBusy(''); if (berkas.current) berkas.current.value = ''; }
  };

  const unduh = async () => {
    setBusy('unduh');
    try {
      const JSZip = (await import('jszip')).default;
      const tpl = await muatCetakanSPIP(JSZip);
      const bytes = await buatExcelSPIP(JSZip, semua, tpl);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      a.download = `Daftar_SPIP_REP-INDO_${new Date().getFullYear()}.xlsx`;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    } catch (err) { window.alert(`Gagal membuat Excel: ${err.message}`); } finally { setBusy(''); }
  };

  if (edit) {
    const d = edit.d;
    const Berkas = ({ jenis, judul, accept }) => (
      <div className="ss-f ss-wide"><span>{judul}</span>
        <div className="ss-foto">
          {links(d[jenis]).map((u, i) => <span key={u} className="kf-foto-chip"><a href={u} target="_blank" rel="noreferrer">{jenis === 'Foto' ? 'Foto' : 'Dokumen'} {i + 1}</a>{canWrite && <button type="button" aria-label="Lepas" onClick={() => lepas(jenis, u)}>×</button>}</span>)}
          {canWrite && <>
            {jenis === 'Foto' && <label className="btn light mini kf-up">Ambil foto<input type="file" accept="image/*" capture="environment" hidden onChange={e => { unggah(jenis, [...e.target.files]); e.target.value = ''; }} /></label>}
            <label className="btn light mini kf-up">Pilih berkas<input type="file" accept={accept} multiple hidden onChange={e => { unggah(jenis, [...e.target.files]); e.target.value = ''; }} /></label>
            <button type="button" className="btn light mini" onClick={() => tempel(jenis)}>Tempel tautan</button></>}
        </div>
      </div>
    );
    return (
      <div className="page-content dash">
        <div className="dash-top"><div><h1>{edit.row_index ? 'Ubah butir SPIP' : 'Butir SPIP baru'}</h1><p className="subtle">{d.Kelompok}{d.Kode ? ` · ${d.Kode}` : ''}</p></div></div>
        <section className="panel tr-panel ss-form">
          <fieldset disabled={!canWrite} className="ss-fs">
            <div className="ss-grid">
              <label className="ss-f">Kelompok<input list="sp-kel" value={d.Kelompok} onChange={e => set('Kelompok', e.target.value)} /></label>
              <datalist id="sp-kel">{kelompok.map(([k]) => <option key={k} value={k} />)}</datalist>
              {KOLOM.map(([k, l, jenis]) => <label key={k} className="ss-f">{l}<input type={jenis === 'date' ? 'date' : 'text'} value={d[k] || ''} disabled={!!edit.dariUnit && (k === 'Terakhir' || k === 'Expired')} onChange={e => set(k, e.target.value)} /></label>)}
            </div>
            {edit.dariUnit && <p className="subtle">Tanggal terakhir dan expired butir ini otomatis dari data komisioning di menu Unit ({edit.dariUnit}); ubah di sana.</p>}
            <p className="subtle">Tanggal Expired menentukan penanda di daftar dan lonceng pengingat. Kosongkan bila butir tidak punya masa berlaku.</p>
            <div className="ss-grid"><Berkas jenis="Foto" judul="Foto" accept="image/*" /><Berkas jenis="Dokumen" judul="Dokumen / sertifikat (PDF atau foto)" accept="application/pdf,image/*" /></div>
          </fieldset>
          {status && <p className="subtle">{status}</p>}
          <div className="sl-aksi">
            {canWrite && <button type="button" className="btn amber mini" disabled={!!busy} onClick={simpan}>{busy === 'simpan' ? 'Menyimpan...' : 'Simpan'}</button>}
            <button type="button" className="btn light mini" onClick={() => setEdit(null)}>{canWrite ? 'Batal' : 'Tutup'}</button>
            {canWrite && edit.row_index && <button type="button" className="btn light mini" onClick={hapus}>Hapus</button>}
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="page-content dash">
      <div className="dash-top"><div><h1>SPIP</h1><p className="subtle">Sarana, prasarana, instalasi, dan peralatan pertambangan: masa berlaku sertifikasi/kalibrasi, foto, dan dokumen.</p></div></div>
      <div className="sl-wrap">
        <div className="sp-cards">
          <button type="button" className="sp-card" aria-pressed={!stat} onClick={() => { setStat('');  }}><b>{dengan.filter(r => !kel || r.Kelompok === kel).length}</b><small>Semua butir</small></button>
          <button type="button" className="sp-card" data-n="red" aria-pressed={stat === 'expired'} onClick={() => { setStat('expired');  }}><b>{hit('expired')}</b><small>Sudah expired</small></button>
          <button type="button" className="sp-card" data-n="amber" aria-pressed={stat === 'segera'} onClick={() => { setStat('segera');  }}><b>{hit('segera')}</b><small>Expired ≤ 90 hari</small></button>
          <button type="button" className="sp-card" data-n="green" aria-pressed={stat === 'aman'} onClick={() => { setStat('aman');  }}><b>{hit('aman')}</b><small>Masih lama</small></button>
          <button type="button" className="sp-card" aria-pressed={stat === 'tanpa'} onClick={() => { setStat('tanpa');  }}><b>{hit('tanpa')}</b><small>Tanpa tanggal expired</small></button>
        </div>
        <div className="sp-chips">
          <button type="button" aria-pressed={!kel} onClick={() => { setKel(''); setDaf('');  }}>Semua kelompok</button>
          {kelompok.map(([k, n]) => <button type="button" key={k} aria-pressed={kel === k} onClick={() => { setKel(k); setDaf('');  }}>{k} ({n})</button>)}
        </div>
        <div className="sl-bar">
          <label className="sl-f">Cari<input value={q} onChange={e => { setQ(e.target.value);  }} placeholder="nama, kode, merek, lokasi..." /></label>
          <label className="sl-f">Daftar SPIP<select value={daf} onChange={e => { setDaf(e.target.value);  }}><option value="">Semua</option>{daftarOps.map(x => <option key={x} value={x}>{x}</option>)}</select></label>
          {canWrite && <button type="button" className="btn amber mini" onClick={baru}>+ Butir baru</button>}
          {!!semua.length && <button type="button" className="btn light mini" disabled={!!busy} onClick={unduh}>{busy === 'unduh' ? 'Menyiapkan...' : 'Unduh Excel (format asli)'}</button>}
          {isAdmin && <label className="btn light mini kf-up">{busy === 'impor' ? 'Mengimpor...' : 'Impor dari Excel'}<input ref={berkas} type="file" accept=".xlsx,.xlsm" hidden onChange={e => impor(e.target.files[0])} /></label>}
        </div>
        {TP.bar}
        <section className="panel tr-panel sp-tw">
          <table className="ttable">
            <thead><tr>{HEAD.map((h, j) => TP.th(j))}</tr></thead>
            <tbody>
              {loading && !dengan.length ? <tr><td colSpan={14}>Memuat...</td></tr> : !TP.tampil.length ? <tr><td colSpan={14}>{semua.length ? 'Tidak ada butir yang cocok dengan filter.' : (isAdmin ? 'Belum ada data. Klik "Impor dari Excel" dan pilih file Daftar SPIP.' : 'Belum ada data SPIP.')}</td></tr> : baris.map(r => (
                <tr key={r.row_index}><td>{r.row_index}</td><td>{r.Kelompok}</td><td>{r.Daftar}</td><td><b>{r.Nama}</b></td><td>{r.Spesifikasi}</td><td>{r.Merek}</td><td>{r.Kode}</td><td>{r.Lokasi}</td><td title={r.dariUnit ? `Dari data komisioning menu Unit (${r.dariUnit})` : undefined}>{r.Terakhir || (r.dariUnit ? '-' : '')}{r.dariUnit ? ' ⛟' : ''}</td><td title={r.dariUnit ? `Dari data komisioning menu Unit (${r.dariUnit})` : undefined}>{r.Expired}{r.dariUnit && r.ketUnit ? <small className="subtle"> · {r.ketUnit}</small> : null}</td>
                  <td>{r.st === 'tanpa' ? '-' : <span className="badge" data-tone={NADA[r.st]} title={NAMA_STATUS[r.st]}>{labelSisa(r.sisa)}</span>}</td><td>{r.Criticality}</td>
                  <td>{links(r.Foto).length + links(r.Dokumen).length || '-'}</td><td><button type="button" className="btn light mini sp-ik" title={canWrite ? 'Ubah' : 'Lihat'} aria-label={canWrite ? 'Ubah butir' : 'Lihat butir'} onClick={() => buka(r)}>
                    {canWrite
                      ? <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 20h9" /><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>
                      : <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8Z" /><circle cx="12" cy="12" r="3" /></svg>}
                  </button></td></tr>))}
            </tbody>
          </table>
          {tampilN < TP.tampil.length && <div ref={ujung} className="sp-hal" style={{ justifyContent: 'center' }}><span className="subtle">Memuat lebih banyak...</span></div>}
          <div className="sp-hal"><span className="subtle">Menampilkan {baris.length} dari {TP.tampil.length} butir</span></div>
        </section>
      </div>
    </div>
  );
}
