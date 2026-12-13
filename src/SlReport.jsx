import React, { useMemo, useState } from 'react';
import { deleteRec, saveRec } from './LaporanShe.jsx';
import { HARI_MINGGU, MOD_SL, daftarSL, glBaru, hariDalamBulan, hitungSL, kunciSL, labelBulan, periodeSL, persenSL } from './sl.js';
import { daftarSS } from './ss.js';
import { buatExcelSL, muatCetakanSL } from './slXlsx.js';
import './dashboard.css';
import './slss.css';

const ROMAWI = ['I', 'II', 'III', 'IV'];

// SL Report: rekap Safety Leadership Group Leader subkon per bulan, total per minggu.
export default function SlReport({ data, loading, canWrite, onRefresh, onNotice }) {
  const [periode, setPeriode] = useState(periodeSL());
  const [edit, setEdit] = useState(null); // { row_index|null, d }
  const [simpan, setSimpan] = useState(false);

  const semua = useMemo(() => daftarSL(data), [data]);
  const periodeAda = useMemo(() => [...new Set([...semua.map(r => r.Periode), periodeSL()])].sort().reverse(), [semua]);
  const baris = useMemo(() => semua.filter(r => r.Periode === periode).sort((a, b) => a.row_index - b.row_index), [semua, periode]);
  const ssBulan = useMemo(() => daftarSS(data).filter(s => String(s.TglUsulan || '').slice(0, 7) === periode), [data, periode]);

  const buka = r => setEdit({ row_index: r.row_index, d: JSON.parse(JSON.stringify(r)) });
  const tambah = () => setEdit({ row_index: null, d: { ...glBaru(), Periode: periode } });
  const ubah = (k, v) => setEdit(e => ({ ...e, d: { ...e.d, [k]: v } }));
  const ubahHari = (tgl, k, v) => setEdit(e => { const H = { ...(e.d.Harian || {}) }; const o = { ...(H[tgl] || {}), [k]: v }; if (k !== 'h') { const n = Number(String(v).replace(',', '.')); o[k] = Number.isFinite(n) && v !== '' ? n : undefined; } H[tgl] = o; return { ...e, d: { ...e.d, Harian: H } }; });
  const semuaHadir = () => setEdit(e => { const H = { ...(e.d.Harian || {}) }; for (let t = 1; t <= hariDalamBulan(periode); t += 1) H[t] = { ...(H[t] || {}), h: 1 }; return { ...e, d: { ...e.d, Harian: H } }; });

  const urutBaru = () => { const pakai = new Set(baris.map(r => r.row_index)); for (let n = 1; n < 100; n += 1) if (!pakai.has(kunciSL(periode, n))) return kunciSL(periode, n); return null; };
  const simpanGL = async () => {
    const { row_index, ...d } = edit.d;
    if (!String(d.Nama).trim()) { window.alert('Nama GL wajib diisi.'); return; }
    const k = edit.row_index || urutBaru();
    if (!k) { window.alert('Daftar GL bulan ini penuh.'); return; }
    setSimpan(true);
    try { await saveRec(MOD_SL, k, { ...d, Periode: periode }); setEdit(null); onNotice?.('Data GL tersimpan.'); if (onRefresh) await onRefresh(); }
    catch (err) { window.alert(`Gagal menyimpan: ${err.message}`); } finally { setSimpan(false); }
  };
  const hapusGL = async () => {
    if (!edit.row_index || !window.confirm(`Hapus ${edit.d.Nama} dari laporan ${labelBulan(periode)}?`)) return;
    try { await deleteRec(MOD_SL, edit.row_index); setEdit(null); if (onRefresh) await onRefresh(); } catch (err) { window.alert(`Gagal menghapus: ${err.message}`); }
  };
  // Bulan baru: salin daftar GL (identitas saja) dari bulan terakhir yang ada, angka mingguan dikosongkan.
  const salinBulanLalu = async () => {
    const lalu = periodeAda.filter(p => p < periode && semua.some(r => r.Periode === p))[0];
    if (!lalu) { window.alert('Belum ada bulan sebelumnya untuk disalin.'); return; }
    if (!window.confirm(`Salin daftar GL dari ${labelBulan(lalu)} ke ${labelBulan(periode)}? Angka mingguan dikosongkan.`)) return;
    try {
      let n = 0;
      for (const r of semua.filter(x => x.Periode === lalu).sort((a, b) => a.row_index - b.row_index)) {
        n += 1;
        await saveRec(MOD_SL, kunciSL(periode, n), { ...glBaru(), Nama: r.Nama, NRP: r.NRP, Departemen: r.Departemen, Jabatan: r.Jabatan, SKKP: r.SKKP, Bridging: r.Bridging, Periode: periode });
      }
      onNotice?.(`${n} GL disalin.`); if (onRefresh) await onRefresh();
    } catch (err) { window.alert(`Gagal menyalin: ${err.message}`); }
  };

  // Excel dengan format dan rumus sama persis dengan file asli: sheet Report + satu sheet per GL.
  const [unduhBusy, setUnduhBusy] = useState(false);
  const unduh = async () => {
    setUnduhBusy(true);
    try {
      const JSZip = (await import('jszip')).default;
      const tpl = await muatCetakanSL(JSZip);
      const bytes = await buatExcelSL(JSZip, baris, tpl, `REPORT SAFETY LEADERSHIP GL SUBCONT PT. REP PERIODE ${labelBulan(periode).toUpperCase()}`);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      a.download = `REKAPAN_SL_REP_${labelBulan(periode).toUpperCase().replace(/\s+/g, '_')}.xlsx`;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    } catch (err) { window.alert(`Gagal membuat Excel: ${err.message}`); } finally { setUnduhBusy(false); }
  };

  const hE = edit ? hitungSL(edit.d) : null;
  const ssGL = edit ? ssBulan.filter(s => String(s.Pembuat || '').trim().toLowerCase() === String(edit.d.Nama || '').trim().toLowerCase()) : [];

  return (
    <div className="page-content dash">
      <div className="dash-top"><div><h1>SL Report</h1><p className="subtle">Safety Leadership Group Leader subkon: total per minggu, nilai dihitung otomatis.</p></div></div>
      <div className="sl-wrap">
        <div className="sl-bar">
          <label className="sl-f">Bulan<input type="month" value={periode} onChange={e => { setPeriode(e.target.value); setEdit(null); }} /></label>
          {canWrite && <button type="button" className="btn amber mini" onClick={tambah}>+ Tambah GL</button>}
          {canWrite && !baris.length && <button type="button" className="btn light mini" onClick={salinBulanLalu}>Salin daftar GL bulan lalu</button>}
          {!!baris.length && <button type="button" className="btn light mini" disabled={unduhBusy} onClick={unduh}>{unduhBusy ? 'Menyiapkan...' : 'Unduh Excel (format asli)'}</button>}
        </div>

        {edit && (
          <section className="panel tr-panel sl-edit">
            <h3>{edit.row_index ? `Ubah ${edit.d.Nama}` : 'GL baru'} · {labelBulan(periode)}</h3>
            <div className="sl-grid">
              <label className="sl-f">Nama GL<input value={edit.d.Nama} onChange={e => ubah('Nama', e.target.value)} /></label>
              <label className="sl-f">NRP<input value={edit.d.NRP} onChange={e => ubah('NRP', e.target.value)} /></label>
              <label className="sl-f">Departemen<input value={edit.d.Departemen} onChange={e => ubah('Departemen', e.target.value)} /></label>
              <label className="sl-f">Jabatan GL<input value={edit.d.Jabatan} onChange={e => ubah('Jabatan', e.target.value)} /></label>
              <label className="sl-f">SKKP / POP<select value={edit.d.SKKP} onChange={e => ubah('SKKP', e.target.value)}><option>POP</option><option>SKKP</option><option value="">Belum ada</option></select></label>
              <label className="sl-f">Bridging Test<select value={edit.d.Bridging} onChange={e => ubah('Bridging', e.target.value)}><option>LULUS</option><option>TIDAK LULUS</option><option value="">Belum</option></select></label>
            </div>
            <div className="sl-aksi"><button type="button" className="btn light mini" onClick={semuaHadir}>Tandai semua hari hadir</button><span className="subtle">Isi per tanggal; total mingguan dan nilai dihitung otomatis.</span></div>
            <div style={{ overflowX: 'auto' }}>
            <table className="sl-mg">
              <thead><tr><th>Minggu</th><th>Tgl</th><th>Hari</th><th>Hadir</th><th>Inspeksi/Observasi</th><th>SAP</th><th>C&amp;C</th></tr></thead>
              <tbody>{HARI_MINGGU.map(([a, b], i) => { const x = hE.minggu[i]; const hari = []; for (let t = a; t <= Math.min(b, hariDalamBulan(periode)); t += 1) hari.push(t); return (
                <React.Fragment key={i}>
                  {hari.map((t, k) => { const e = (edit.d.Harian || {})[t] || {}; const nm = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'][new Date(`${periode}-${String(t).padStart(2, '0')}T00:00:00`).getDay()]; return (
                    <tr key={t}>{k === 0 ? <td rowSpan={hari.length + 1}><b>{ROMAWI[i]}</b></td> : null}<td>{t}</td><td>{nm}</td>
                      <td><input type="checkbox" checked={e.h === 1} onChange={ev => ubahHari(t, 'h', ev.target.checked ? 1 : 0)} style={{ width: 18 }} /></td>
                      {['i', 's', 'c'].map(f => <td key={f}><input inputMode="numeric" value={e[f] ?? ''} onChange={ev => ubahHari(t, f, ev.target.value)} /></td>)}</tr>); })}
                  <tr style={{ background: 'var(--surface-2, transparent)' }}><td colSpan={2}><b>Total minggu {ROMAWI[i]}</b></td><td><b>{x.hadir}</b></td><td><b>{x.insp}</b></td><td><b>{x.sap}</b></td><td><b>{x.cc}</b> · target {x.target || 'N/A'} · capaian insp. {persenSL(x.pI)}, C&amp;C {persenSL(x.pC)}</td></tr>
                </React.Fragment>); })}</tbody>
            </table>
            </div>
            <p className="subtle">SAP dihitung per bulan: total hari hadir {hE.hadirTot}, target SAP {hE.tSap || 'N/A'}, SAP selesai {hE.sapTot} → {persenSL(hE.pS)}.</p>
            <div className="sl-grid">
              <label className="sl-f">Demerit<select value={String(edit.d.Demerit)} onChange={e => ubah('Demerit', Number(e.target.value))}><option value="0">0 (tidak ada)</option><option value="0.1">10% (insiden di area/timnya)</option><option value="0.25">25% (insiden akibat GL)</option></select></label>
              <label className="sl-f">No LPI<input value={edit.d.LPI} onChange={e => ubah('LPI', e.target.value)} /></label>
              <label className="sl-f" style={{ gridColumn: '1/-1' }}>Deskripsi insiden<textarea value={edit.d.DeskInsiden} onChange={e => ubah('DeskInsiden', e.target.value)} /></label>
              <label className="sl-f">Merit<select value={String(edit.d.Merit)} onChange={e => ubah('Merit', Number(e.target.value))}><option value="0">0 (tidak ada)</option><option value="0.25">25% (atas persetujuan Dept Head)</option></select></label>
              <label className="sl-f">No SS<select value={edit.d.NoSS} onChange={e => { const s = ssGL.find(x => x.NoIde === e.target.value); setEdit(c => ({ ...c, d: { ...c.d, NoSS: e.target.value, DeskSS: s ? s.Judul : c.d.DeskSS } })); }}><option value="">Pilih ide SS GL ini...</option>{ssGL.map(s => <option key={s.row_index} value={s.NoIde}>{s.NoIde}</option>)}{edit.d.NoSS && !ssGL.some(s => s.NoIde === edit.d.NoSS) && <option value={edit.d.NoSS}>{edit.d.NoSS}</option>}</select></label>
              <label className="sl-f" style={{ gridColumn: '1/-1' }}>Deskripsi SS<input value={edit.d.DeskSS} onChange={e => ubah('DeskSS', e.target.value)} /></label>
              <label className="sl-f" style={{ gridColumn: '1/-1' }}>Keterangan<input value={edit.d.Ket} onChange={e => ubah('Ket', e.target.value)} placeholder="Misal: cuti week I dan II" /></label>
            </div>
            {!ssGL.length && <p className="subtle">Belum ada ide SS atas nama {edit.d.Nama || 'GL ini'} di bulan {labelBulan(periode)}.</p>}
            <p><b>Hasil:</b> Inspeksi {persenSL(hE.pI)} · SAP {persenSL(hE.pS)} · C&amp;C {persenSL(hE.pC)} → Final {persenSL(hE.final)} · Final PJO {persenSL(hE.pjo)} · <span className="sl-lv" data-l={hE.level}>{hE.level || '-'}</span></p>
            <div className="sl-aksi">
              <button type="button" className="btn amber mini" disabled={simpan} onClick={simpanGL}>{simpan ? 'Menyimpan...' : 'Simpan'}</button>
              <button type="button" className="btn light mini" onClick={() => setEdit(null)}>Batal</button>
              {edit.row_index && <button type="button" className="btn light mini" onClick={hapusGL}>Hapus</button>}
            </div>
          </section>
        )}

        <section className="panel tr-panel sl-tw">
          <table className="ttable">
            <thead><tr><th>No</th><th>Nama GL</th><th>Jabatan</th><th>SKKP/POP</th><th>Bridging</th><th>Demerit</th><th>Inspeksi</th><th>SAP</th><th>C&amp;C</th><th>Final</th><th>Merit</th><th>Final PJO</th><th>Level</th><th>Keterangan</th>{canWrite && <th />}</tr></thead>
            <tbody>
              {loading && !baris.length ? <tr><td colSpan={15}>Memuat...</td></tr> : !baris.length ? <tr><td colSpan={15}>Belum ada data untuk {labelBulan(periode)}.</td></tr> : baris.map((r, i) => { const h = hitungSL(r); return (
                <tr key={r.row_index}><td>{i + 1}</td><td><b>{r.Nama}</b><br /><small>{r.NRP}</small></td><td>{r.Jabatan}</td><td>{r.SKKP}</td><td>{r.Bridging}</td><td>{h.dem ? persenSL(h.dem) : '-'}</td>
                  <td>{persenSL(h.pI)}</td><td>{persenSL(h.pS)}</td><td>{persenSL(h.pC)}</td><td>{persenSL(h.final)}</td><td>{h.mer ? persenSL(h.mer) : '-'}</td><td>{persenSL(h.pjo)}</td>
                  <td><span className="sl-lv" data-l={h.level}>{h.level}</span></td><td>{r.Ket}</td>{canWrite && <td><button type="button" className="btn light mini" onClick={() => buka(r)}>Ubah</button></td>}</tr>); })}
            </tbody>
          </table>
        </section>
        <p className="subtle">Target inspeksi dan C&C per minggu: 1 bila hadir lebih dari 2 hari; bila 2 hari atau kurang, target sama dengan jumlah hari hadir (0 hari = tanpa target). Target SAP per bulan: 4 (hadir 4–20 hari) atau 8 (21 hari ke atas). Capaian maksimum 125%. Level: sampai 80% LEVEL 1, di bawah 100% LEVEL 2, 100% ke atas LEVEL 3.</p>
      </div>
    </div>
  );
}
