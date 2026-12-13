import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import Icon from './Icon.jsx';
import { deleteRec, saveRec } from './LaporanShe.jsx';
import { supabase } from './supabase';
import { kompres } from './LaporanTahap4.jsx';
import { AREA, MINGGU, MOD_KF, areaNA, daftarFoto, daftarLaporan, hitung, kosong, kunciBaris, labelPeriode, periodeSekarang, tautanFoto, temuan } from './kondisiFisik.js';
import './dashboard.css';
import './kondisiFisik.css';

const TABS = [['checklist', 'Checklist'], ['temuan', 'Temuan'], ['rekap', 'Rekap bulan']];
const persen = v => `${(v * 100).toFixed(1).replace('.', ',')}%`;
const nada = v => (v >= 0.9 ? 'green' : v >= 0.75 ? 'amber' : 'red');
const hariIni = () => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);

export default function KondisiFisik({ data, loading, canWrite, onRefresh, onNotice }) {
  const [periode, setPeriode] = useState(periodeSekarang());
  const [minggu, setMinggu] = useState(1);
  const [tab, setTab] = useState('checklist');
  const [draft, setDraft] = useState(null);
  const [status, setStatus] = useState('');
  const [buka, setBuka] = useState({});
  const [unggahArea, setUnggahArea] = useState(null); // area yang fotonya sedang diunggah
  const [lokal, setLokal] = useState({}); // laporan yang baru disimpan, ditampilkan sebelum data dimuat ulang

  const dirty = useRef(false);
  const timer = useRef(null);
  const draftRef = useRef(null);
  const kunciRef = useRef(0);
  const refreshRef = useRef(onRefresh);
  refreshRef.current = onRefresh;

  const semua = useMemo(() => {
    const m = new Map(daftarLaporan(data).map(r => [r.row_index, r]));
    Object.entries(lokal).forEach(([k, v]) => m.set(Number(k), v));
    return [...m.values()].sort((a, b) => String(a.Periode).localeCompare(String(b.Periode)) || a.Minggu - b.Minggu);
  }, [data, lokal]);
  const kunci = kunciBaris(periode, minggu);
  kunciRef.current = kunci;
  const tersimpan = useMemo(() => semua.find(r => r.row_index === kunci) || null, [semua, kunci]);
  const periodeAda = useMemo(() => [...new Set([...semua.map(r => r.Periode), periodeSekarang()])].sort().reverse(), [semua]);

  const simpanSekarang = useCallback(async () => {
    clearTimeout(timer.current);
    const d = draftRef.current; const k = kunciRef.current;
    if (!dirty.current || !d) return;
    dirty.current = false; setStatus('Menyimpan...');
    try {
      const { row_index, ...isi } = d;
      await saveRec(MOD_KF, k, isi);
      setLokal(c => ({ ...c, [k]: { row_index: k, ...isi } }));
      setStatus('Tersimpan');
      if (refreshRef.current) refreshRef.current();
    } catch (err) { dirty.current = true; setStatus(`Gagal menyimpan: ${err.message}`); }
  }, []);

  // Pindah periode atau minggu: simpan dulu yang belum tersimpan, lalu muat laporan tujuan.
  const pindah = async (p, w) => { await simpanSekarang(); setPeriode(p); setMinggu(w); setStatus(''); };
  useEffect(() => { if (!dirty.current) { setDraft(tersimpan); draftRef.current = tersimpan; } }, [tersimpan, kunci]);
  useEffect(() => () => { simpanSekarang(); }, [simpanSekarang]);

  const ubah = fn => {
    if (!canWrite) return;
    setDraft(c => { const n = fn(c); draftRef.current = n; return n; });
    dirty.current = true; setStatus('Belum tersimpan');
    clearTimeout(timer.current); timer.current = setTimeout(simpanSekarang, 1200);
  };

  const buat = async dariSebelumnya => {
    let r = kosong(periode, minggu);
    if (dariSebelumnya) {
      const lalu = semua.filter(x => x.row_index < kunci).pop();
      if (!lalu) { onNotice?.('Belum ada laporan sebelumnya untuk disalin.'); return; }
      r = { ...kosong(periode, minggu), Subkon: lalu.Subkon, Hasil: { ...lalu.Hasil }, NA: { ...lalu.NA } };
    }
    r.Tanggal = hariIni();
    setDraft(r); draftRef.current = r; dirty.current = true;
    await simpanSekarang();
  };

  const hapusLaporan = async () => {
    if (!window.confirm(`Hapus laporan ${labelPeriode(periode)} minggu ${minggu}? Data checklist minggu ini ikut hilang.`)) return;
    dirty.current = false; clearTimeout(timer.current);
    try { await deleteRec(MOD_KF, kunci); } catch (err) { onNotice?.(`Gagal menghapus: ${err.message}`); return; }
    setLokal(c => { const n = { ...c }; delete n[kunci]; return n; });
    setDraft(null); draftRef.current = null; setStatus('Laporan dihapus');
    if (onRefresh) await onRefresh();
  };

  const hasil = useMemo(() => (draft ? hitung(draft) : null), [draft]);
  const daftarTemuan = useMemo(() => (draft ? temuan(draft) : []), [draft]);
  const setNilai = (key, v) => ubah(c => ({ ...c, Hasil: { ...c.Hasil, [key]: v } }));
  const setArea = (a, v) => ubah(c => ({ ...c, Hasil: { ...c.Hasil, ...Object.fromEntries(a.item.map(it => [it.key, v])) } }));
  const setNA = (a, v) => ubah(c => ({ ...c, NA: { ...c.NA, [a.no]: v } }));
  const setCatatan = (key, v) => ubah(c => ({ ...c, Catatan: { ...c.Catatan, [key]: v } }));
  const setFoto = (no, v) => ubah(c => ({ ...c, Foto: { ...c.Foto, [no]: v } }));
  const tambahFoto = (no, url) => ubah(c => ({ ...c, Foto: { ...c.Foto, [no]: [...daftarFoto((c.Foto || {})[no]), url] } }));
  const hapusFoto = (no, url) => { if (window.confirm('Lepas foto ini dari laporan? Berkasnya tetap ada di Google Drive.')) ubah(c => ({ ...c, Foto: { ...c.Foto, [no]: daftarFoto((c.Foto || {})[no]).filter(x => x !== url) } })); };
  // Unggah foto (kamera atau galeri/disk) ke Google Drive lewat fungsi server.
  const unggahFoto = async (a, files) => {
    if (!files.length) return;
    setUnggahArea(a.no);
    let ok = 0;
    try {
      for (let i = 0; i < files.length; i += 1) {
        setStatus(`Mengunggah foto ${i + 1} dari ${files.length}...`);
        const blob = await kompres(files[i], 1600, 0.8);
        const fd = new FormData();
        fd.append('file', blob, 'foto.jpg');
        fd.append('nama', `KF ${periode} M${minggu} Area${a.no} ${Date.now()}.jpg`);
        const { data: d, error } = await supabase.functions.invoke('upload-foto-drive', { body: fd });
        if (error) {
          let pesan = error.message;
          try { const j = await error.context.json(); if (j?.error) pesan = j.error; } catch (e) { /* pakai pesan bawaan */ }
          throw new Error(pesan);
        }
        if (!d?.url) throw new Error(d?.error || 'Drive tidak mengembalikan tautan.');
        tambahFoto(a.no, d.url); ok += 1;
      }
      setStatus(`${ok} foto terunggah ke Google Drive`);
    } catch (err) { setStatus(`Gagal unggah: ${err.message}`); if (ok) onNotice?.(`${ok} foto terunggah sebelum gagal.`); window.alert(`Gagal mengunggah foto: ${err.message}`); }
    finally { setUnggahArea(null); }
  };
  const semuaV = () => { if (window.confirm('Tandai semua butir di area yang aktif sebagai V (comply)?')) ubah(c => ({ ...c, Hasil: { ...c.Hasil, ...Object.fromEntries(AREA.filter(a => !areaNA(c, a)).flatMap(a => a.item.map(it => [it.key, 'V']))) } })); };

  // Rekap bulan: skor tiap minggu pada periode terpilih.
  const mingguPeriode = useMemo(() => MINGGU.map(w => { const r = semua.find(x => x.row_index === kunciBaris(periode, w)); return { w, r, h: r ? hitung(r) : null }; }), [semua, periode]);

  const namaDasar = `Kondisi_Fisik_${labelPeriode(periode).replace(/\s+/g, '_')}`;
  const idDrive = u => (/\/file\/d\/([\w-]+)/.exec(u) || /[?&]id=([\w-]+)/.exec(u) || [])[1] || '';
  const bersih = t => String(t).replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 50);
  // Semua foto laporan periode ini: satu entri per foto, lengkap dengan jalur di dalam ZIP.
  const daftarBerkas = () => {
    const out = [];
    mingguPeriode.filter(x => x.r).forEach(({ w, r }) => AREA.forEach(a => {
      if (areaNA(r, a)) return;
      daftarFoto((r.Foto || {})[a.no]).forEach((url, i) => out.push({ w, a, i, url, path: `Foto/Minggu ${w}/Area ${String(a.no).padStart(2, '0')} ${bersih(a.nama)}/Foto ${i + 1}.jpg` }));
    }));
    return out;
  };
  const bangunBuku = berkas => {
    const wb = XLSX.utils.book_new();
    const rek = AREA.map(a => {
      const o = { No: a.no, Area: a.nama };
      mingguPeriode.forEach(({ w, h }) => { const x = h?.areas.find(y => y.no === a.no); o[`Minggu ${w}`] = !h ? '' : x.na ? 'N/A' : `${x.skor}/${x.maks}`; });
      return o;
    });
    rek.push({ No: '', Area: 'SKOR TOTAL', ...Object.fromEntries(mingguPeriode.map(({ w, h }) => [`Minggu ${w}`, h ? persen(h.pct) : ''])) });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rek), 'Rekap');
    mingguPeriode.filter(x => x.r).forEach(({ w, r }) => {
      const rows = [];
      AREA.forEach(a => a.item.forEach(it => rows.push({ No: a.no, Area: a.nama, Butir: it.i + 1, Parameter: it.teks, Status: areaNA(r, a) ? 'N/A' : (r.Hasil || {})[it.key] || '', Catatan: (r.Catatan || {})[it.key] || '', 'Tautan foto': daftarFoto((r.Foto || {})[a.no]).join(' ') })));
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), `Minggu ${w}`);
    });
    if (berkas) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(berkas.map(b => ({ Minggu: b.w, Area: `${b.a.no}. ${b.a.nama}`, Foto: b.i + 1, 'Berkas di ZIP': b.ok ? b.path : '', Status: b.ok ? 'Ada' : `Tidak terunduh: ${b.err}`, 'Tautan Drive': b.url }))), 'Daftar foto');
    return wb;
  };
  const unduh = () => XLSX.writeFile(bangunBuku(null), `${namaDasar}.xlsx`);

  // Paket ZIP: Excel + semua foto temuan periode ini (diambil dari Google Drive lewat fungsi server).
  const [paket, setPaket] = useState('');
  const unduhPaket = async () => {
    const berkas = daftarBerkas();
    if (!berkas.length) { window.alert('Belum ada foto di laporan periode ini. Yang diunduh hanya Excel.'); unduh(); return; }
    try {
      const { default: JSZip } = await import('jszip');
      const zip = new JSZip();
      for (let n = 0; n < berkas.length; n += 1) {
        const b = berkas[n];
        setPaket(`Mengambil foto ${n + 1} dari ${berkas.length}...`);
        const id = idDrive(b.url);
        if (!id) { b.ok = false; b.err = 'tautan bukan berkas Drive'; continue; }
        const { data: blob, error } = await supabase.functions.invoke('ambil-foto-drive', { body: { id } });
        if (error || !(blob instanceof Blob)) {
          let pesan = error ? error.message : 'respons tidak valid';
          try { const j = await error.context.json(); if (j?.error) pesan = j.error; } catch (e) { /* pakai pesan bawaan */ }
          b.ok = false; b.err = pesan; continue;
        }
        zip.file(b.path, blob); b.ok = true;
      }
      setPaket('Menyusun ZIP...');
      zip.file(`${namaDasar}.xlsx`, XLSX.write(bangunBuku(berkas), { type: 'array', bookType: 'xlsx' }));
      const hasilZip = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(hasilZip); a.download = `${namaDasar}_dengan_foto.zip`; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      const gagal = berkas.filter(b => !b.ok).length;
      setPaket('');
      setStatus(gagal ? `ZIP selesai, ${gagal} foto tidak terunduh (lihat sheet Daftar foto)` : `ZIP selesai: ${berkas.length} foto`);
    } catch (err) { setPaket(''); window.alert(`Gagal menyusun ZIP: ${err.message}`); }
  };

  const ringkas = hasil && (
    <div className="dgrid">
      <div className="dcard static" data-tone={nada(hasil.pct)}><b>{persen(hasil.pct)}</b><span>Skor total ({hasil.total} dari {hasil.maks} poin)</span></div>
      <div className="dcard static" data-tone="green"><b>{hasil.comply}</b><span>Poin comply (maks. {hasil.mComply})</span></div>
      <div className="dcard static" data-tone="blue"><b>{hasil.imp}</b><span>Poin improvement (maks. {hasil.mImp})</span></div>
      <div className="dcard static" data-tone={hasil.x ? 'red' : 'green'}><b>{hasil.x}</b><span>Butir temuan (X)</span></div>
      <div className="dcard static" data-tone={hasil.terisi >= hasil.jumlah ? 'green' : 'amber'}><b>{hasil.terisi}/{hasil.jumlah}</b><span>Butir sudah diisi</span></div>
    </div>
  );

  return (
    <div className="page-content dash kf">
      <div className="dash-top">
        <div>
          <h1>Kondisi Fisik Subkon</h1>
          <p className="subtle">Weekly report kondisi fisik subcontractor PT. REP: checklist V/X per area, skor otomatis, temuan, dan rekap bulanan.</p>
        </div>
        <div className="dash-filters">
          <button type="button" className="btn light" onClick={unduh}><Icon name="download" size={15} /> Unduh Excel</button>
          <button type="button" className="btn light" disabled={!!paket} onClick={unduhPaket}><Icon name="download" size={15} /> {paket || 'Unduh Excel + foto (ZIP)'}</button>
          <button type="button" className="btn light" onClick={onRefresh}><Icon name="refresh" size={15} /> Perbarui</button>
        </div>
      </div>

      <section className="panel tr-panel">
        <div className="lic-bar">
          <label className="kf-periode"><span>Periode</span>
            <select value={periode} onChange={e => pindah(e.target.value, minggu)}>{periodeAda.map(p => <option key={p} value={p}>{labelPeriode(p)}</option>)}</select>
          </label>
          <label className="kf-periode"><span>Bulan lain</span>
            <input type="month" value={periode} onChange={e => e.target.value && pindah(e.target.value, minggu)} />
          </label>
          <div className="seg-tabs" role="group" aria-label="Minggu">
            {MINGGU.map(w => <button type="button" key={w} aria-pressed={minggu === w} onClick={() => pindah(periode, w)}>Minggu {w}{semua.some(r => r.row_index === kunciBaris(periode, w)) ? ' •' : ''}</button>)}
          </div>
          {status && <span className="count" role="status">{status}</span>}
        </div>
        <div className="lic-bar">
          <div className="seg-tabs" role="group" aria-label="Tampilan">
            {TABS.map(([k, l]) => <button type="button" key={k} aria-pressed={tab === k} onClick={() => setTab(k)}>{l}</button>)}
          </div>
          {canWrite && draft && tab === 'checklist' && <button type="button" className="btn light" onClick={semuaV}>Tandai semua V</button>}
          {canWrite && draft && <button type="button" className="btn light" onClick={hapusLaporan}>Hapus laporan ini</button>}
        </div>
      </section>

      {tab === 'rekap' ? (
        <>
          <div className="dgrid">
            {mingguPeriode.map(({ w, h }) => <button type="button" key={w} className="dcard" data-tone={h ? nada(h.pct) : 'gray'} onClick={() => { pindah(periode, w); setTab('checklist'); }}><b>{h ? persen(h.pct) : '—'}</b><span>Minggu {w}{h ? ` • ${h.x} temuan` : ' • belum ada laporan'}</span></button>)}
          </div>
          <section className="panel tr-panel">
            <div className="tr-scroll">
              <table className="ttable">
                <thead><tr><th>No</th><th>Area</th>{MINGGU.map(w => <th key={w}>Minggu {w}</th>)}</tr></thead>
                <tbody>
                  {AREA.map(a => (
                    <tr key={a.no}>
                      <td>{a.no}</td><td>{a.nama}</td>
                      {mingguPeriode.map(({ w, h }) => { const x = h?.areas.find(y => y.no === a.no); return <td key={w}>{!h ? '—' : x.na ? <span className="badge" data-tone="gray">N/A</span> : <span className="badge" data-tone={x.maks && x.skor >= x.maks ? 'green' : x.skor ? 'amber' : 'red'}>{x.skor}/{x.maks}</span>}</td>; })}
                    </tr>
                  ))}
                  <tr><td /><td><strong>Skor total</strong></td>{mingguPeriode.map(({ w, h }) => <td key={w}><strong>{h ? persen(h.pct) : '—'}</strong></td>)}</tr>
                </tbody>
              </table>
            </div>
            <p className="subtle" style={{ padding: '8px 2px' }}>Skor = poin comply + improvement dibagi poin maksimum area yang tidak N/A. Satu kelompok comply (50 poin) hanya dapat poin bila semua butirnya V.</p>
          </section>
        </>
      ) : loading && !data.length ? (
        <div className="loading-state"><div className="spinner" />Memuat data...</div>
      ) : !draft ? (
        <section className="panel tr-panel kf-kosong">
          <h3>Belum ada laporan {labelPeriode(periode)} minggu {minggu}</h3>
          {canWrite ? (
            <div className="kf-aksi">
              <button type="button" className="btn amber" onClick={() => buat(false)}>Buat laporan kosong</button>
              <button type="button" className="btn light" onClick={() => buat(true)}>Salin dari laporan sebelumnya</button>
            </div>
          ) : <p className="subtle">Akun ini hanya bisa melihat.</p>}
        </section>
      ) : tab === 'temuan' ? (
        <>
          {ringkas}
          <section className="panel tr-panel">
            {!daftarTemuan.length ? <div className="no-results">Tidak ada temuan (butir X) di laporan ini.</div> : (
              <div className="tr-scroll">
                <table className="ttable">
                  <thead><tr><th>Area</th><th>Butir yang belum sesuai</th><th>Catatan / deviasi</th><th>Foto</th></tr></thead>
                  <tbody>{daftarTemuan.map(t => (
                    <tr key={t.it.key}>
                      <td><strong>{t.area.no}. {t.area.nama}</strong></td>
                      <td>{t.it.teks}</td>
                      <td>{canWrite ? <textarea className="kf-cat" rows="2" value={t.catatan} onChange={e => setCatatan(t.it.key, e.target.value)} placeholder="Deviasi, PIC, target perbaikan" /> : (t.catatan || '—')}</td>
                      <td>{t.foto.length ? t.foto.map((u, i) => <a key={u} className="foto-badge" style={{ marginRight: 6 }} href={u} target="_blank" rel="noopener noreferrer">Foto {i + 1}</a>) : '—'}</td>
                    </tr>))}</tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : (
        <>
          {ringkas}
          <section className="panel tr-panel kf-meta">
            <label><span>Subkon</span><input disabled={!canWrite} value={draft.Subkon || ''} onChange={e => ubah(c => ({ ...c, Subkon: e.target.value }))} /></label>
            <label><span>Tanggal inspeksi</span><input type="date" disabled={!canWrite} value={draft.Tanggal || ''} onChange={e => ubah(c => ({ ...c, Tanggal: e.target.value }))} /></label>
          </section>
          {AREA.map(a => {
            const na = areaNA(draft, a); const x = hasil.areas.find(y => y.no === a.no);
            const terbuka = !!buka[a.no];
            return (
              <section key={a.no} className={`panel kf-area${na ? ' na' : ''}`}>
                <div className="kf-head">
                  <button type="button" className="kf-judul" aria-expanded={terbuka} onClick={() => setBuka(c => ({ ...c, [a.no]: !c[a.no] }))}>
                    <span className="kf-no">{a.no}</span><strong>{a.nama}</strong>
                    {na ? <span className="badge" data-tone="gray">N/A</span> : <>
                      <span className="badge" data-tone={x.maks && x.skor >= x.maks ? 'green' : x.skor ? 'amber' : 'red'}>{x.skor}/{x.maks}</span>
                      {x.x > 0 && <span className="badge" data-tone="red">{x.x} temuan</span>}
                      {x.terisi < x.jumlah && <span className="badge" data-tone="gray">{x.terisi}/{x.jumlah} diisi</span>}
                    </>}
                  </button>
                  {canWrite && <label className="kf-na"><input type="checkbox" checked={na} onChange={e => setNA(a, e.target.checked)} /> N/A</label>}
                </div>
                {terbuka && !na && (
                  <div className="kf-isi">
                    {canWrite && <button type="button" className="btn light mini" onClick={() => setArea(a, 'V')}>Semua V di area ini</button>}
                    {a.item.map(it => {
                      const v = (draft.Hasil || {})[it.key] || '';
                      return (
                        <div key={it.key} className="kf-butir">
                          <div className="kf-teks"><span className="kf-urut">{it.i + 1}</span>{it.teks}{it.pt ? <small> • {it.pt} poin</small> : null}</div>
                          <div className="seg-tabs kf-vx" role="group" aria-label={`Status butir ${it.i + 1}`}>
                            <button type="button" className="kf-v" disabled={!canWrite} aria-pressed={v === 'V'} onClick={() => setNilai(it.key, v === 'V' ? '' : 'V')}>V</button>
                            <button type="button" className="kf-x" disabled={!canWrite} aria-pressed={v === 'X'} onClick={() => setNilai(it.key, v === 'X' ? '' : 'X')}>X</button>
                          </div>
                          {v === 'X' && <input className="kf-cat-in" disabled={!canWrite} value={(draft.Catatan || {})[it.key] || ''} onChange={e => setCatatan(it.key, e.target.value)} placeholder="Catatan deviasi" />}
                        </div>
                      );
                    })}
                    <div className="kf-foto">
                      <span>Foto temuan area ini (tersimpan di Google Drive)</span>
                      <div className="kf-foto-baris">
                        {daftarFoto((draft.Foto || {})[a.no]).map((u, i) => (
                          <span key={u} className="kf-foto-chip"><a className="foto-badge" href={u} target="_blank" rel="noopener noreferrer">Foto {i + 1}</a>{canWrite && <button type="button" aria-label={`Lepas foto ${i + 1}`} onClick={() => hapusFoto(a.no, u)}>×</button>}</span>
                        ))}
                        {canWrite && <>
                          <label className="btn light mini kf-up"><Icon name="upload" size={14} /> {unggahArea === a.no ? 'Mengunggah...' : 'Ambil foto'}
                            <input type="file" accept="image/*" capture="environment" hidden disabled={unggahArea !== null} onChange={e => { const f = [...e.target.files]; e.target.value = ''; unggahFoto(a, f); }} />
                          </label>
                          <label className="btn light mini kf-up"><Icon name="upload" size={14} /> Pilih dari galeri / disk
                            <input type="file" accept="image/*" multiple hidden disabled={unggahArea !== null} onChange={e => { const f = [...e.target.files]; e.target.value = ''; unggahFoto(a, f); }} />
                          </label>
                          <button type="button" className="btn light mini" onClick={() => { const v = window.prompt('Tempel tautan foto (https://...)'); if (v && tautanFoto(v)) tambahFoto(a.no, tautanFoto(v)); else if (v) window.alert('Tautan harus diawali https://'); }}>Tempel tautan</button>
                        </>}
                      </div>
                    </div>
                  </div>
                )}
              </section>
            );
          })}
        </>
      )}
    </div>
  );
}
