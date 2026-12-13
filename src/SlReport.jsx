import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { deleteRec, saveRec } from './LaporanShe.jsx';
import { MINGGU_SL, MOD_SL, daftarSL, glBaru, hitungSL, kunciSL, labelBulan, periodeSL, persenSL } from './sl.js';
import { daftarSS } from './ss.js';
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
  const ubahMg = (i, k, v) => setEdit(e => ({ ...e, d: { ...e.d, Minggu: e.d.Minggu.map((m, j) => (j === i ? { ...m, [k]: v } : m)) } }));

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

  const unduh = () => {
    const wb = XLSX.utils.book_new();
    const rep = baris.map((r, i) => { const h = hitungSL(r); return { No: i + 1, 'Nama GL': r.Nama, NRP: r.NRP, Departemen: r.Departemen, 'Jabatan GL': r.Jabatan, 'SKKP/POP': r.SKKP, 'Bridging Test': r.Bridging, Demerit: r.Demerit, 'No LPI': r.LPI, 'Deskripsi Insiden': r.DeskInsiden, 'Inspeksi/Observasi': persenSL(h.pI), 'SAP Completed': persenSL(h.pS), 'Coaching & Counseling': persenSL(h.pC), 'Final Verifikasi': persenSL(h.final), Merit: r.Merit, 'No SS': r.NoSS, 'Deskripsi SS': r.DeskSS, 'Final Verifikasi PJO': persenSL(h.pjo), 'Safety Leadership': h.level, Keterangan: r.Ket }; });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rep), 'Report');
    const mg = [];
    baris.forEach(r => hitungSL(r).minggu.forEach((m, i) => mg.push({ 'Nama GL': r.Nama, Minggu: ROMAWI[i], 'Hari hadir': m.hadir, 'Inspeksi/Observasi': m.insp, 'Target Insp & C&C': m.target, SAP: m.sap, 'C&C': m.cc, 'Capaian Inspeksi': persenSL(m.pI), 'Capaian C&C': persenSL(m.pC) })));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(mg), 'Per minggu');
    XLSX.writeFile(wb, `SL_Report_${labelBulan(periode).replace(/\s+/g, '_')}.xlsx`);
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
          {!!baris.length && <button type="button" className="btn light mini" onClick={unduh}>Unduh Excel</button>}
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
            <table className="sl-mg">
              <thead><tr><th>Minggu</th><th>Hari hadir</th><th>Inspeksi/Observasi</th><th>SAP</th><th>C&amp;C</th><th>Target</th><th>Capaian Insp.</th><th>Capaian C&amp;C</th></tr></thead>
              <tbody>{MINGGU_SL.map((w, i) => { const m = edit.d.Minggu[i] || {}; const x = hE.minggu[i]; return (
                <tr key={w}><td><b>{ROMAWI[i]}</b></td>
                  {['hadir', 'insp', 'sap', 'cc'].map(k => <td key={k}><input inputMode="numeric" value={m[k] ?? ''} onChange={e => ubahMg(i, k, e.target.value)} /></td>)}
                  <td>{x.target || 'N/A'}</td><td>{persenSL(x.pI)}</td><td>{persenSL(x.pC)}</td></tr>); })}</tbody>
            </table>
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
