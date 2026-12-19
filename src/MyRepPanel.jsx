import React, { useEffect, useMemo, useState } from 'react';
import { supabase } from './supabase.js';
import { URUT_FTW, ambilSemua, barisLaporan, jumlahLaporan, rekapInduksi, sapTerlambat, susunTraining, tanggalWita } from './myRep.js';
import { groupsOf } from './training.js';
import { Foto } from './MyRepLanjutan.jsx';

// Isi tab My REP yang punya tindakan. `k` = alat bersama dari MyRepHub:
// { getEmp, match, canWrite, busyId, jalankan, fmtWaktu, Badge, unduhCsv, setTab }.
const Kosong = ({ children }) => <div className="no-results">{children}</div>;
const TONE_FTW = { FIT: 'accepted', PANTAU: 'pending', 'TIDAK FIT': 'flagged' };
const gambarAman = v => (/^(data:image\/|https:\/\/)/i.test(String(v || '')) ? v : '');
const hariIni = () => tanggalWita(new Date().toISOString());
// RLS menolak ubah tanpa error (0 baris), jadi jumlah baris harus diperiksa.
const simpan = async q => {
  const { data, error } = await q.select('id');
  if (error) throw error;
  if (!data?.length) throw new Error('Tidak tersimpan: akun Anda tidak punya akses admin My REP.');
};
const panggil = async (nama, isi) => { const { data, error } = await supabase.rpc(nama, isi); if (error) throw error; return data; };

/* ---------- Peringatan ---------- */
const TAB_SUMBER = { KESEHATAN: 'kesehatan', ABSEN: 'absensi', FTW: 'ftw', P2H: 'p2h', 'P2H A': 'p2h', SAP: 'sap' };
export function Peringatan({ k, alerts, muat }) {
  const [semua, setSemua] = useState(false);
  const [draf, setDraf] = useState({});
  const { getEmp, match, canWrite, busyId, jalankan, fmtWaktu, Badge } = k;
  const tampil = alerts.filter(a => (semua || a.status !== 'SELESAI') && match([getEmp(a.employee_id).nama, getEmp(a.employee_id).nik, a.jenis, a.judul, a.rincian]))
    .sort((a, b) => (a.status === 'SELESAI') - (b.status === 'SELESAI') || (a.tingkat !== 'TINGGI') - (b.tingkat !== 'TINGGI') || new Date(b.created_at) - new Date(a.created_at));
  const ubah = (a, status) => {
    const catatan = (draf[a.id] ?? a.tindak_lanjut ?? '').trim();
    if (status === 'SELESAI' && !catatan) { jalankan(a.id, async () => { throw new Error('Isi dulu tindak lanjutnya sebelum ditandai selesai.'); }); return; }
    jalankan(a.id, async () => { await simpan(supabase.from('myrep_alerts').update({ status, tindak_lanjut: catatan || null }).eq('id', a.id)); await muat(); }, 'Tindak lanjut tersimpan.');
  };
  // Temuan P2H kode A: pengawas menentukan unit stop atau tetap operasi, alasannya wajib.
  const arahan = (a, operasi) => jalankan(a.id, async () => {
    const { error } = await supabase.rpc('p2h_putuskan', { p_id: a.source_id, p_operasi: operasi, p_alasan: (draf[a.id] ?? a.tindak_lanjut ?? '').trim() });
    if (error) throw error;
    await muat();
  }, operasi ? 'Arahan TETAP OPERASI terkirim ke pelapor.' : 'Arahan STOP terkirim ke pelapor.');
  return <>
    <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center', marginBottom: 10, fontSize: 13 }}>
      <input type="checkbox" checked={semua} onChange={e => setSemua(e.target.checked)} /> Tampilkan yang sudah selesai
    </label>
    <div className="tr-scroll">
      <table className="ttable">
        <thead><tr><th>Waktu</th><th>Jenis</th><th>Karyawan</th><th>Peringatan</th><th>Status</th><th>Tindak lanjut</th>{canWrite && <th>Aksi</th>}</tr></thead>
        <tbody>{tampil.map(a => {
          const e = getEmp(a.employee_id);
          return <tr key={a.id}>
            <td>{fmtWaktu(a.created_at)}</td>
            <td><Badge text={a.jenis} tone={a.tingkat === 'TINGGI' ? 'flagged' : 'pending'} /></td>
            <td><strong>{e.nama}</strong><br /><span className="subtle">{e.dept}</span></td>
            <td style={{ whiteSpace: 'normal', minWidth: 200 }}><strong>{a.judul}</strong>{a.rincian && <><br /><span className="subtle">{a.rincian}</span></>}</td>
            <td><Badge text={a.status} tone={a.status === 'SELESAI' ? 'closed' : a.status === 'DIPROSES' ? 'progress' : 'open'} /></td>
            <td style={{ whiteSpace: 'normal', minWidth: 200 }}>
              {canWrite && a.status !== 'SELESAI' && a.jenis !== 'ABSEN'
                ? <textarea rows={2} style={{ width: '100%' }} maxLength={600} aria-label={`Tindak lanjut ${e.nama}`} value={draf[a.id] ?? a.tindak_lanjut ?? ''} onChange={x => setDraf({ ...draf, [a.id]: x.target.value })} placeholder="Apa yang dilakukan pengawas?" />
                : a.tindak_lanjut || '—'}
              {a.handled_by_name && <div className="subtle">oleh {a.handled_by_name}, {fmtWaktu(a.handled_at)}</div>}
            </td>
            {canWrite && <td style={{ whiteSpace: 'nowrap' }}>{a.jenis === 'ABSEN' && a.status !== 'SELESAI'
              ? <button type="button" className="btn primary" onClick={() => k.setTab('absensi', 'perlu persetujuan')}>Putuskan</button>
              : a.jenis === 'P2H A' && a.status !== 'SELESAI' ? <>
                <button type="button" className="btn light" disabled={busyId === a.id} onClick={() => arahan(a, false)}>Stop</button>{' '}
                <button type="button" className="btn primary" disabled={busyId === a.id} onClick={() => arahan(a, true)}>Tetap operasi</button></>
              : a.status !== 'SELESAI' && <>
                <button type="button" className="btn light" disabled={busyId === a.id} onClick={() => ubah(a, 'DIPROSES')}>Proses</button>{' '}
                <button type="button" className="btn primary" disabled={busyId === a.id} onClick={() => ubah(a, 'SELESAI')}>Selesai</button></>}
              {' '}<button type="button" className="btn light" onClick={() => k.setTab(TAB_SUMBER[a.jenis] || 'absensi', e.nama === '—' ? '' : e.nama)}>Lihat data</button>
            </td>}
          </tr>;
        })}</tbody>
      </table>
      {!tampil.length && <Kosong>Tidak ada peringatan yang perlu ditindaklanjuti.</Kosong>}
    </div>
  </>;
}

/* ---------- Keputusan absen ---------- */
export function PutusanAbsen({ k, r, muat }) {
  const { canWrite, busyId, jalankan, Badge } = k;
  if (!r.review_status) return '—';
  const putus = setuju => {
    const catatan = window.prompt(setuju ? 'Catatan persetujuan (mis. tugas ringan, diawasi GL):' : 'Alasan absen ditolak:', '');
    if (catatan === null) return;
    jalankan(r.id, async () => { await panggil('tinjau_absen', { p_id: r.id, p_setuju: setuju, p_catatan: catatan }); await muat(); }, setuju ? 'Absen disetujui.' : 'Absen ditolak dan tidak dihitung hadir.');
  };
  return <div style={{ whiteSpace: 'normal', minWidth: 190 }}>
    <Badge text={r.review_status === 'PERLU' ? 'Perlu persetujuan' : r.review_status === 'DISETUJUI' ? 'Disetujui' : 'Ditolak'} tone={{ PERLU: 'pending', DISETUJUI: 'accepted' }[r.review_status] || 'flagged'} />
    <div className="subtle">{r.review_reason}</div>
    {r.reviewed_by_name && <div className="subtle">oleh {r.reviewed_by_name}{r.review_note ? `: ${r.review_note}` : ''}</div>}
    {canWrite && r.review_status === 'PERLU' && <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
      <button type="button" className="btn primary" disabled={busyId === r.id} onClick={() => putus(true)}>Setujui</button>
      <button type="button" className="btn light" disabled={busyId === r.id} onClick={() => putus(false)}>Tolak</button>
    </div>}
  </div>;
}

/* ---------- FTW ---------- */
export function Ftw({ k, ftw, belum }) {
  const [hasil, setHasil] = useState('');
  const { getEmp, match, fmtWaktu, Badge, unduhCsv } = k;
  const tampil = useMemo(() => [...ftw].sort((a, b) => {
    const ha = tanggalWita(a.submitted_at), hb = tanggalWita(b.submitted_at);
    return hb.localeCompare(ha) || (URUT_FTW[a.fit_result] ?? 9) - (URUT_FTW[b.fit_result] ?? 9) || new Date(b.submitted_at) - new Date(a.submitted_at);
  }), [ftw]);
  const saring = tampil.filter(r => (!hasil || r.fit_result === hasil) && match([getEmp(r.employee_id).nama, getEmp(r.employee_id).nik, getEmp(r.employee_id).dept, r.unit, r.fit_result]));
  return <>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
      <div className="seg-tabs" role="group" aria-label="Saring hasil FTW">
        {[['', 'Semua'], ['TIDAK FIT', 'Tidak fit'], ['PANTAU', 'Pantau'], ['FIT', 'Fit']].map(([v, l]) => <button key={v} type="button" aria-pressed={hasil === v} onClick={() => setHasil(v)}>{l} ({v ? ftw.filter(r => r.fit_result === v).length : ftw.length})</button>)}
      </div>
      <button type="button" className="btn light" onClick={() => unduhCsv(`ftw-myrep-${hariIni()}.csv`,
        ['Waktu', 'NIK', 'Nama', 'Departemen', 'Hasil', 'Skor', 'Jam_Prediksi_Fatigue', 'Unit', 'Shift', 'Tidur_12j', 'Tidur_36j', 'Jam_Bangun', 'Obat_Kantuk', 'Ada_Masalah'],
        saring.map(r => { const e = getEmp(r.employee_id); return [fmtWaktu(r.submitted_at), e.nik, e.nama, e.dept, r.fit_result, r.fatigue_score, fmtWaktu(r.fit_until), r.unit, `${r.shift_pattern || ''}/${r.shift_no || ''}`, r.sleep_12h, r.sleep_36h, r.wake_time, r.drowsy_meds ? 'YA' : 'TIDAK', r.has_problem ? 'YA' : 'TIDAK']; }))}>
        Unduh CSV FTW
      </button>
    </div>
    <div className="tr-scroll">
      <table className="ttable">
        <thead><tr><th>Waktu</th><th>NIK</th><th>Nama</th><th>Hasil</th><th>Skor</th><th>Prediksi fatigue</th><th>Unit</th><th>12j / 36j</th><th>Bangun</th><th>Obat</th><th>Masalah</th></tr></thead>
        <tbody>{saring.map(r => {
          const e = getEmp(r.employee_id);
          return <tr key={r.id}>
            <td>{fmtWaktu(r.submitted_at)}</td><td>{e.nik}</td><td><strong>{e.nama}</strong></td>
            <td><Badge text={r.fit_result || '—'} tone={TONE_FTW[r.fit_result]} /></td>
            <td>{r.fatigue_score ?? '—'}</td>
            <td>{r.fit_result === 'TIDAK FIT' ? 'Sudah fatigue' : fmtWaktu(r.fit_until)}</td>
            <td>{r.unit || '—'}</td><td>{r.sleep_12h} / {r.sleep_36h}</td><td>{r.wake_time || '—'}</td>
            <td><Badge text={r.drowsy_meds ? 'IYA' : 'TIDAK'} tone={r.drowsy_meds ? 'flagged' : 'accepted'} /></td>
            <td><Badge text={r.has_problem ? 'IYA' : 'TIDAK'} tone={r.has_problem ? 'flagged' : 'accepted'} /></td>
          </tr>;
        })}</tbody>
      </table>
      {!saring.length && <Kosong>Belum ada data FTW.</Kosong>}
      {belum}
    </div>
  </>;
}

/* ---------- SAP ---------- */
export function Sap({ k, sap, muat }) {
  const [saring, setSaring] = useState('');
  const [buka, setBuka] = useState(null);
  const [foto, setFoto] = useState({});
  const { getEmp, match, canWrite, busyId, jalankan, fmtWaktu, Badge, unduhCsv } = k;
  const kini = hariIni();
  const lolos = r => (!saring || (saring === 'lewat' ? sapTerlambat(r, kini) : saring === 'tinggi' ? String(r.severity).toLowerCase() === 'tinggi' : String(r.status).toUpperCase() !== 'CLOSED'));
  const tampil = sap.filter(r => lolos(r) && match([getEmp(r.employee_id).nama, r.category, r.location, r.description, r.pic_name, r.status]));
  // Foto berukuran besar, jadi baru diambil saat rinciannya dibuka.
  const lihat = async r => {
    setBuka(buka === r.id ? null : r.id);
    if (buka === r.id || foto[r.id]) return;
    const { data, error } = await supabase.from('sap_reports').select('hazard_photo, closeout_photo').eq('id', r.id).maybeSingle();
    setFoto(f => ({ ...f, [r.id]: error ? { galat: error.message } : data || {} }));
  };
  const ubah = (r, status) => {
    const isi = { status };
    if (status === 'CLOSED') {
      const c = window.prompt('Catatan penutupan (apa yang sudah diperbaiki):', r.closeout_note || '');
      if (c === null) return;
      Object.assign(isi, { closeout_note: c.trim() || null, closed_at: new Date().toISOString() });
    } else Object.assign(isi, { closed_at: null });
    jalankan(r.id, async () => { await simpan(supabase.from('sap_reports').update(isi).eq('id', r.id)); await muat(); }, `Status SAP diperbarui menjadi ${status}.`);
  };
  return <>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
      <div className="seg-tabs" role="group" aria-label="Saring SAP">
        {[['', 'Semua', sap.length], ['terbuka', 'Belum selesai', sap.filter(r => String(r.status).toUpperCase() !== 'CLOSED').length], ['lewat', 'Lewat tenggat', sap.filter(r => sapTerlambat(r, kini)).length], ['tinggi', 'Risiko tinggi', sap.filter(r => String(r.severity).toLowerCase() === 'tinggi').length]]
          .map(([v, l, n]) => <button key={v} type="button" aria-pressed={saring === v} onClick={() => setSaring(v)}>{l} ({n})</button>)}
      </div>
      <button type="button" className="btn light" onClick={() => unduhCsv(`sap-myrep-${kini}.csv`,
        ['Waktu', 'Pelapor', 'Kategori', 'Risiko', 'Lokasi', 'Deskripsi', 'Tindakan_Langsung', 'PIC', 'Tenggat', 'Lewat_Tenggat', 'Status', 'Catatan_Penutupan'],
        tampil.map(r => [fmtWaktu(r.submitted_at), getEmp(r.employee_id).nama, r.category, r.severity, r.location, r.description, r.immediate_action, r.pic_name, r.due_date, sapTerlambat(r, kini) ? 'YA' : 'TIDAK', r.status, r.closeout_note]))}>Unduh CSV SAP</button>
    </div>
    <div className="tr-scroll">
      <table className="ttable">
        <thead><tr><th>Waktu</th><th>Pelapor</th><th>Temuan</th><th>Risiko</th><th>PIC</th><th>Tenggat</th><th>Status</th><th>Rincian</th></tr></thead>
        <tbody>{tampil.map(r => {
          const st = String(r.status || 'OPEN').toUpperCase(), telat = sapTerlambat(r, kini), f = foto[r.id];
          return <React.Fragment key={r.id}>
            <tr>
              <td>{fmtWaktu(r.submitted_at)}</td><td><strong>{getEmp(r.employee_id).nama}</strong></td>
              <td style={{ whiteSpace: 'normal', minWidth: 220 }}><strong>{[r.category, r.location].filter(Boolean).join(' • ')}</strong><br />{r.description}</td>
              <td><Badge text={r.severity} tone={{ tinggi: 'flagged', sedang: 'pending' }[String(r.severity).toLowerCase()]} /></td>
              <td>{r.pic_name || '—'}</td>
              <td>{r.due_date || '—'}{telat && <><br /><Badge text="Lewat tenggat" tone="flagged" /></>}</td>
              <td>{canWrite ? <select value={st} disabled={busyId === r.id} aria-label="Status SAP" onChange={e => ubah(r, e.target.value)}>{['OPEN', 'PROGRESS', 'CLOSED'].map(s => <option key={s}>{s}</option>)}</select> : <Badge text={st} tone={st} />}</td>
              <td><button type="button" className="btn light" aria-expanded={buka === r.id} onClick={() => lihat(r)}>{buka === r.id ? 'Tutup' : 'Lihat'}</button></td>
            </tr>
            {buka === r.id && <tr><td colSpan={8} style={{ whiteSpace: 'normal' }}>
              <p><strong>Tindakan langsung:</strong> {r.immediate_action || '—'}</p>
              <p><strong>Penutupan:</strong> {r.closeout_note || '—'}{r.closed_at ? ` (${fmtWaktu(r.closed_at)})` : ''}</p>
              {!f ? <p className="subtle">Memuat foto...</p> : f.galat ? <p style={{ color: 'var(--alert)' }}>Foto gagal dimuat: {f.galat}</p>
                : <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
                  {[['Foto temuan', f.hazard_photo], ['Foto penutupan', f.closeout_photo]].map(([l, v]) => gambarAman(v) && <figure key={l} style={{ margin: 0 }}><img src={v} alt={l} style={{ maxWidth: 320, maxHeight: 260, borderRadius: 10 }} /><figcaption className="subtle">{l}</figcaption></figure>)}
                  {!gambarAman(f.hazard_photo) && !gambarAman(f.closeout_photo) && <p className="subtle">Tidak ada foto.</p>}
                </div>}
            </td></tr>}
          </React.Fragment>;
        })}</tbody>
      </table>
      {!tampil.length && <Kosong>Tidak ada laporan SAP / Hazard.</Kosong>}
    </div>
  </>;
}

/* ---------- Service Desk, Breakdown, temuan P2H ---------- */
const LAYANAN = {
  p2h_reports: { nama: 'P2H', status: ['OPEN', 'PROGRESS', 'CLOSED'], balasan: 'Perbaikan yang dilakukan', isi: r => `${r.unit_code}${r.unit_type ? ` (${r.unit_type})` : ''}${r.hm_km ? `, HM/KM ${r.hm_km}` : ''}: ${r.notes || '—'}` },
  service_desk_tickets: { nama: 'Service Desk', status: ['OPEN', 'PROGRESS', 'CLOSED'], isi: r => `${r.category ? `[${r.category}] ` : ''}${r.subject}: ${r.description}` },
  breakdown_reports: { nama: 'Breakdown', status: ['OPEN', 'PROGRESS', 'CLOSED'], isi: r => `${r.hull_no}${r.unit_type ? ` (${r.unit_type})` : ''} di ${r.location}, ${r.breakdown_date} ${r.breakdown_time}: ${r.damage_desc}` }
};
export const LABEL_LAYANAN = { OPEN: 'Baru', REQUESTED: 'Diminta', PROGRESS: 'Diproses', CLOSED: 'Selesai', APPROVED: 'Disetujui', REJECTED: 'Ditolak', DONE: 'Selesai' };
const TONE_LAYANAN = { OPEN: 'open', REQUESTED: 'open', PROGRESS: 'progress', REJECTED: 'flagged', APPROVED: 'accepted' };
export const layananTerbuka = r => ['OPEN', 'REQUESTED', 'PROGRESS'].includes(r.status);

/** `sumber` = [[nama tabel, baris], ...]. Dipakai tab Permintaan & Masukan dan tab Breakdown Unit. */
export function Layanan({ k, sumber, feedbacks = [], muat }) {
  const [draf, setDraf] = useState({});
  const [semua, setSemua] = useState(false);
  const { getEmp, match, canWrite, busyId, jalankan, fmtWaktu, Badge } = k;
  const baris = sumber
    .flatMap(([t, rows]) => rows.map(r => ({ t, r, L: LAYANAN[t] })))
    .filter(({ r, L }) => (semua || layananTerbuka(r)) && match([L.nama, getEmp(r.employee_id).nama, L.isi(r), LABEL_LAYANAN[r.status]]))
    .sort((a, b) => new Date(b.r.created_at) - new Date(a.r.created_at));
  const kirim = ({ t, r }) => {
    const d = draf[r.id] || {};
    jalankan(r.id, async () => {
      await simpan(supabase.from(t).update({ status: d.status ?? r.status, reply: (d.reply ?? r.reply ?? '').trim() || null }).eq('id', r.id));
      setDraf(x => ({ ...x, [r.id]: undefined })); await muat();
    }, 'Balasan tersimpan dan langsung terlihat di HP karyawan.');
  };
  return <>
    <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center', marginBottom: 10, fontSize: 13 }}>
      <input type="checkbox" checked={semua} onChange={e => setSemua(e.target.checked)} /> Tampilkan yang sudah selesai
    </label>
    <div className="tr-scroll">
      <table className="ttable">
        <thead><tr><th>Waktu</th><th>Jenis</th><th>Karyawan</th><th>Isi</th><th>Status</th><th>Balasan</th>{canWrite && <th>Aksi</th>}</tr></thead>
        <tbody>{baris.map(b => {
          const { t, r, L } = b, d = draf[r.id] || {};
          return <tr key={`${t}-${r.id}`}>
            <td>{fmtWaktu(r.created_at)}</td><td>{L.nama}</td><td><strong>{getEmp(r.employee_id).nama}</strong></td>
            <td style={{ whiteSpace: 'normal', minWidth: 220 }}>{L.isi(r)}<Foto tabel={t} r={r} /></td>
            <td>{canWrite ? <select aria-label="Status" value={d.status ?? r.status} onChange={e => setDraf({ ...draf, [r.id]: { ...d, status: e.target.value } })}>{L.status.map(s => <option key={s} value={s}>{LABEL_LAYANAN[s]}</option>)}</select>
              : <Badge text={LABEL_LAYANAN[r.status] || r.status} tone={TONE_LAYANAN[r.status] || 'closed'} />}</td>
            <td style={{ whiteSpace: 'normal', minWidth: 200 }}>
              {canWrite ? <textarea rows={2} maxLength={600} style={{ width: '100%' }} aria-label="Balasan" value={d.reply ?? r.reply ?? ''} onChange={e => setDraf({ ...draf, [r.id]: { ...d, reply: e.target.value } })} placeholder={L.balasan || 'Balasan untuk karyawan'} /> : r.reply || '—'}
              {r.handled_by_name && <div className="subtle">oleh {r.handled_by_name}, {fmtWaktu(r.handled_at)}</div>}
              <Foto tabel={t} r={r} perbaikan />
            </td>
            {canWrite && <td><button type="button" className="btn primary" disabled={busyId === r.id || !draf[r.id]} onClick={() => kirim(b)}>Simpan</button></td>}
          </tr>;
        })}</tbody>
      </table>
      {!baris.length && <Kosong>{sumber[0]?.[0] === 'p2h_reports' ? 'Tidak ada temuan P2H yang menunggu perbaikan.' : 'Tidak ada permintaan yang menunggu.'}</Kosong>}
    </div>
    {feedbacks.length > 0 && <>
      <h3 style={{ margin: '16px 0 8px' }}>Masukan karyawan</h3>
      <div className="tr-scroll"><table className="ttable">
        <thead><tr><th>Waktu</th><th>Karyawan</th><th>Pesan</th></tr></thead>
        <tbody>{feedbacks.map(r => <tr key={r.id}><td>{fmtWaktu(r.created_at)}</td><td>{getEmp(r.employee_id).nama}</td><td style={{ whiteSpace: 'normal' }}>{r.message || r.content || '—'}</td></tr>)}</tbody>
      </table></div></>}
  </>;
}

/* ---------- Meeting ---------- */
export function Meeting({ k, meetings, hadir, kode, uid, muat }) {
  const [f, setF] = useState({ title: '', attendance_code: '', site_name: 'INDO' });
  const [buka, setBuka] = useState(null);
  const { getEmp, match, canWrite, busyId, jalankan, fmtWaktu } = k;
  const buat = e => {
    e.preventDefault();
    jalankan('meeting', async () => {
      const saya = getEmp(uid);
      const { error } = await supabase.from('meetings').insert({ ...f, title: f.title.trim().toUpperCase(), attendance_code: f.attendance_code.trim() || null, organizer: `${saya.nik === '—' ? 'ADMIN' : saya.nama.toUpperCase()} (${f.site_name})`, created_by: saya.nik === '—' ? null : uid });
      if (error) throw error;
      setF({ ...f, title: '', attendance_code: '' }); await muat();
    }, 'Meeting dibuat. Bacakan kodenya kepada peserta yang hadir.');
  };
  const hapus = m => window.confirm(`Hapus meeting "${m.title}" beserta daftar hadirnya?`) && jalankan(m.id, async () => { await simpan(supabase.from('meetings').delete().eq('id', m.id)); await muat(); }, 'Meeting dihapus.');
  return <>
    {canWrite && <form onSubmit={buat} style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
      <input className="dash-search" required maxLength={120} placeholder="Judul meeting" aria-label="Judul meeting" value={f.title} onChange={e => setF({ ...f, title: e.target.value })} />
      <input className="dash-search" maxLength={12} placeholder="Kode (kosong = acak)" aria-label="Kode presensi" value={f.attendance_code} onChange={e => setF({ ...f, attendance_code: e.target.value })} />
      <select aria-label="Site" value={f.site_name} onChange={e => setF({ ...f, site_name: e.target.value })}><option>INDO</option><option>Site Lain</option></select>
      <button type="submit" className="btn primary" disabled={busyId === 'meeting' || !f.title.trim()}>Buat meeting</button>
    </form>}
    <div className="tr-scroll"><table className="ttable">
      <thead><tr><th>Judul Meeting</th><th>Tanggal</th><th>Site</th><th>Penyelenggara</th>{canWrite && <th>Kode</th>}<th>Hadir</th>{canWrite && <th>Aksi</th>}</tr></thead>
      <tbody>{meetings.filter(m => match([m.title, m.organizer, m.site_name])).map(m => {
        const h = hadir.filter(a => a.meeting_id === m.id);
        return <React.Fragment key={m.id}><tr>
          <td><strong>{m.title}</strong></td><td>{fmtWaktu(m.start_time || m.created_at)}</td><td>{m.site_name || '—'}</td><td>{m.organizer}</td>
          {canWrite && <td><code>{kode.find(c => c.meeting_id === m.id)?.code || '—'}</code></td>}
          <td><button type="button" className="btn light" aria-expanded={buka === m.id} onClick={() => setBuka(buka === m.id ? null : m.id)}>{h.length} orang</button></td>
          {canWrite && <td><button type="button" className="btn light" disabled={busyId === m.id} onClick={() => hapus(m)}>Hapus</button></td>}
        </tr>{buka === m.id && <tr><td colSpan={canWrite ? 7 : 5} style={{ whiteSpace: 'normal' }}>{h.map(a => getEmp(a.employee_id).nama).sort().join(', ') || 'Belum ada yang hadir.'}</td></tr>}</React.Fragment>;
      })}</tbody>
    </table>{!meetings.length && <Kosong>Belum ada meeting.</Kosong>}</div>
  </>;
}

/* ---------- Area kerja per karyawan ---------- */
export function AreaKaryawan({ k, employees, areas, pasangan, muat }) {
  const [pilih, setPilih] = useState(() => new Set());
  const [area, setArea] = useState(() => new Set());
  const [dept, setDept] = useState('');
  const { match, canWrite, busyId, jalankan, getEmp } = k;
  const peta = useMemo(() => { const m = new Map(); pasangan.forEach(p => m.set(p.employee_id, [...(m.get(p.employee_id) || []), p.area_id])); return m; }, [pasangan]);
  const nama = id => areas.find(a => a.id === id)?.name || '?';
  const depts = [...new Set(employees.map(e => e.department).filter(Boolean))].sort();
  const tampil = employees.filter(e => e.active !== false && (!dept || e.department === dept) && match([e.full_name, e.employee_no, e.department, getEmp(e.id).jabatan]));
  const tukar = (set, setter, id) => { const s = new Set(set); if (!s.delete(id)) s.add(id); setter(s); };
  const semuaTerpilih = tampil.length > 0 && tampil.every(e => pilih.has(e.id));
  const terapkan = ids => {
    const n = pilih.size;
    if (!ids.length && !window.confirm(`${n} karyawan akan boleh absen di SEMUA area aktif. Lanjutkan?`)) return;
    jalankan('area-kar', async () => { await panggil('atur_area_karyawan', { p_karyawan: [...pilih], p_area: ids }); setPilih(new Set()); await muat(); }, `Area kerja ${n} karyawan tersimpan.`);
  };
  return <section style={{ marginTop: 20 }}>
    <h3 style={{ margin: '0 0 4px' }}>Area kerja per karyawan</h3>
    <p className="subtle" style={{ margin: '0 0 10px' }}>Karyawan hanya bisa absen di area yang dipilih. Yang belum diatur boleh absen di semua area aktif.</p>
    {canWrite && <div style={{ display: 'grid', gap: 8, padding: 12, marginBottom: 12, border: '1px solid var(--line)', borderRadius: 12 }}>
      <strong>1. Centang karyawan di tabel ({pilih.size} dipilih) &nbsp; 2. Pilih area:</strong>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>{areas.filter(a => a.active).map(a => <label key={a.id} style={{ display: 'inline-flex', gap: 5, fontSize: 13 }}><input type="checkbox" checked={area.has(a.id)} onChange={() => tukar(area, setArea, a.id)} />{a.name}</label>)}</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <button type="button" className="btn primary" disabled={!pilih.size || !area.size || busyId === 'area-kar'} onClick={() => terapkan([...area])}>Terapkan ke {pilih.size} karyawan</button>
        <button type="button" className="btn light" disabled={!pilih.size || busyId === 'area-kar'} onClick={() => terapkan([])}>Bolehkan di semua area</button>
      </div>
    </div>}
    <select value={dept} aria-label="Departemen" onChange={e => setDept(e.target.value)} style={{ marginBottom: 8 }}><option value="">Semua departemen</option>{depts.map(d => <option key={d}>{d}</option>)}</select>
    <div className="tr-scroll"><table className="ttable">
      <thead><tr>{canWrite && <th><input type="checkbox" aria-label="Pilih semua yang tampil" checked={semuaTerpilih} onChange={() => { const s = new Set(pilih); tampil.forEach(e => (semuaTerpilih ? s.delete(e.id) : s.add(e.id))); setPilih(s); }} /></th>}<th>NIK</th><th>Nama</th><th>Jabatan</th><th>Departemen</th><th>Area kerja</th></tr></thead>
      <tbody>{tampil.map(e => <tr key={e.id}>
        {canWrite && <td><input type="checkbox" aria-label={`Pilih ${e.full_name}`} checked={pilih.has(e.id)} onChange={() => tukar(pilih, setPilih, e.id)} /></td>}
        <td>{e.employee_no}</td><td><strong>{e.full_name}</strong></td><td>{getEmp(e.id).jabatan || '—'}</td><td>{e.department}</td>
        <td style={{ whiteSpace: 'normal' }}>{peta.has(e.id) ? peta.get(e.id).map(nama).sort().join(', ') : <span className="subtle">Semua area</span>}</td>
      </tr>)}</tbody>
    </table>{!tampil.length && <Kosong>Tidak ada karyawan yang cocok.</Kosong>}</div>
  </section>;
}

/* ---------- Refresh K3LH dan Induksi (tabel ipeak_*) ---------- */
const SOAL_BARU = () => ({ question: '', options: ['', '', '', ''], answer: 0 });
/** jenis REFRESH: materi + kuis. INDUKSI: materi yang dibaca lalu dinyatakan. SOAL_INDUKSI: satu paket soal. */
export function Ipeak({ k, jenis = 'REFRESH', materi: semuaMateri, hasil, data, employees, muat }) {
  const adaSoal = jenis !== 'INDUKSI', adaTautan = jenis !== 'SOAL_INDUKSI';
  const materi = useMemo(() => semuaMateri.filter(m => (m.jenis || 'REFRESH') === jenis), [semuaMateri, jenis]);
  const [form, setForm] = useState(null); // { id?, title, description, url, training_name, pass_score, soal:[] }
  const [buka, setBuka] = useState(null);
  const { getEmp, canWrite, busyId, jalankan, fmtWaktu, Badge, unduhCsv } = k;
  const training = useMemo(() => groupsOf(data), [data]);
  const sunting = m => jalankan(m.id, async () => {
    const { data: s, error } = await supabase.from('ipeak_questions').select('*').eq('material_id', m.id).order('urut');
    if (error) throw error;
    setForm({ ...m, description: m.description || '', url: m.url || '', training_name: m.training_name || '', soal: s.map(q => ({ question: q.question, options: [...q.options, '', '', ''].slice(0, Math.max(4, q.options.length)), answer: q.answer })) });
  });
  const simpanForm = e => {
    e.preventDefault();
    jalankan('ipeak', async () => {
      if (jenis === 'SOAL_INDUKSI' && !form.soal.length) throw new Error('Isi minimal satu soal.');
      const soal = form.soal.map((q, i) => {
        const isi = q.options.map((t, n) => ({ t: t.trim(), benar: n === q.answer })).filter(o => o.t);
        if (!q.question.trim() || isi.length < 2) throw new Error(`Soal ${i + 1}: isi pertanyaan dan minimal 2 pilihan.`);
        const answer = isi.findIndex(o => o.benar);
        if (answer < 0) throw new Error(`Soal ${i + 1}: pilihan yang ditandai benar masih kosong.`);
        return { urut: i + 1, question: q.question.trim(), options: isi.map(o => o.t), answer };
      });
      if (form.url.trim() && !/^https?:\/\//i.test(form.url.trim())) throw new Error('Tautan harus diawali https://');
      const baris = { title: form.title.trim(), description: form.description.trim() || null, url: form.url.trim() || null, training_name: form.training_name || null, pass_score: Number(form.pass_score) };
      let id = form.id;
      if (id) await simpan(supabase.from('ipeak_materials').update(baris).eq('id', id));
      else { const r = await supabase.from('ipeak_materials').insert({ ...baris, jenis, active: false }).select('id').single(); if (r.error) throw r.error; id = r.data.id; setForm(f => ({ ...f, id })); }
      // Soal baru ditulis dulu, lalu yang lama dihapus, supaya materi tidak pernah kosong bila jaringan putus.
      const lama = await supabase.from('ipeak_questions').select('id').eq('material_id', id); if (lama.error) throw lama.error;
      if (soal.length) { const r = await supabase.from('ipeak_questions').insert(soal.map(q => ({ ...q, material_id: id }))); if (r.error) throw r.error; }
      if (lama.data.length) { const r = await supabase.from('ipeak_questions').delete().in('id', lama.data.map(x => x.id)); if (r.error) throw r.error; }
      if (!form.id) await simpan(supabase.from('ipeak_materials').update({ active: true }).eq('id', id));
      setForm(null); await muat();
    }, jenis === 'SOAL_INDUKSI' ? 'Soal tersimpan.' : 'Materi tersimpan dan tampil di aplikasi HP.');
  };
  const aktif = m => jalankan(m.id, async () => { await simpan(supabase.from('ipeak_materials').update({ active: !m.active }).eq('id', m.id)); await muat(); });
  const catat = m => {
    if (!window.confirm(`Isi tanggal "${m.training_name}" di TNA Realisasi untuk karyawan yang lulus? Tanggal yang sudah ada tidak diubah.`)) return;
    jalankan(m.id, async () => {
      const q = await ambilSemua(() => supabase.from('app_data').select('row_index,data,updated_at').eq('module', 'TNA_Realisasi').order('row_index'));
      if (q.error) throw q.error;
      const { updates, sudahAda, belumCocok } = susunTraining({ hasil: hasil.filter(h => h.material_id === m.id && h.passed), realisasi: q.data, training: m.training_name, cariKaryawan: getEmp });
      let n = 0;
      for (const u of updates) {
        const r = await supabase.from('app_data').update({ data: u.data, updated_at: new Date().toISOString() }).eq('module', 'TNA_Realisasi').eq('row_index', u.row_index).eq('updated_at', u.versi).select('row_index');
        if (r.error) throw r.error;
        n += r.data.length;
      }
      if (n < updates.length) throw new Error(`${n} dari ${updates.length} tersimpan. Sisanya sedang diubah orang lain atau akun ini tidak boleh mengubah TNA Realisasi.`);
      window.alert(`${n} karyawan dicatat di TNA Realisasi. ${sudahAda} sudah punya tanggal.${belumCocok.length ? ` Tidak ada di TNA tahun itu: ${belumCocok.join(', ')}.` : ''}`);
      await k.onRefresh?.();
    });
  };
  if (form) {
    const set = x => setForm({ ...form, ...x });
    const setSoal = (i, x) => set({ soal: form.soal.map((q, n) => (n === i ? { ...q, ...x } : q)) });
    return <form onSubmit={simpanForm} style={{ display: 'grid', gap: 12, maxWidth: 760 }}>
      <h3 style={{ margin: 0 }}>{!adaTautan ? 'Ubah soal induksi' : form.id ? 'Ubah materi' : 'Materi baru'}</h3>
      <div className="ud-grid">
        <label className="ud-field">Judul<input required maxLength={150} value={form.title} onChange={e => set({ title: e.target.value })} /></label>
        {adaSoal && <label className="ud-field">Nilai lulus (%)<input type="number" min="0" max="100" required value={form.pass_score} onChange={e => set({ pass_score: e.target.value })} /></label>}
        {adaTautan && <label className="ud-field">Tautan video / PDF<input type="url" value={form.url} placeholder="https://drive.google.com/..." onChange={e => set({ url: e.target.value })} /><small>Pastikan berkasnya bisa dibuka siapa saja yang punya tautan.</small></label>}
        {adaSoal && <label className="ud-field">Terhubung ke training<select value={form.training_name} onChange={e => set({ training_name: e.target.value })}><option value="">Tidak dihubungkan</option>{training.map(([g, n]) => <optgroup key={g} label={g}>{n.map(x => <option key={x}>{x}</option>)}</optgroup>)}</select></label>}
      </div>
      <label className="ud-field">{jenis === 'INDUKSI' ? 'Isi materi' : jenis === 'SOAL_INDUKSI' ? 'Petunjuk (opsional)' : 'Ringkasan'}<textarea rows={jenis === 'INDUKSI' ? 8 : 3} value={form.description} onChange={e => set({ description: e.target.value })} /></label>
      {form.soal.map((q, i) => <fieldset key={i} style={{ border: '1px solid var(--line)', borderRadius: 12, padding: 12, display: 'grid', gap: 8 }}>
        <legend>Soal {i + 1} <button type="button" className="btn light" onClick={() => set({ soal: form.soal.filter((_, n) => n !== i) })}>Hapus</button></legend>
        <label className="ud-field">Pertanyaan<input required value={q.question} onChange={e => setSoal(i, { question: e.target.value })} /></label>
        {q.options.map((o, n) => <div key={n} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input type="radio" name={`benar-${i}`} checked={q.answer === n} aria-label={`Jawaban ${n + 1} benar`} onChange={() => setSoal(i, { answer: n })} />
          <input className="dash-search" style={{ flex: 1 }} placeholder={`Pilihan ${n + 1}`} aria-label={`Pilihan ${n + 1}`} value={o} onChange={e => setSoal(i, { options: q.options.map((x, m) => (m === n ? e.target.value : x)) })} /></div>)}
        <span className="subtle">Tandai bulatan di jawaban yang benar.</span>
      </fieldset>)}
      <div style={{ display: 'flex', gap: 8 }}>
        {adaSoal && <button type="button" className="btn light" onClick={() => set({ soal: [...form.soal, SOAL_BARU()] })}>Tambah soal</button>}
        <button type="submit" className="btn primary" disabled={busyId === 'ipeak'}>{busyId === 'ipeak' ? 'Menyimpan...' : adaTautan ? 'Simpan materi' : 'Simpan soal'}</button>
        <button type="button" className="btn light" disabled={busyId === 'ipeak'} onClick={() => setForm(null)}>Batal</button>
      </div>
    </form>;
  }
  return <>
    {canWrite && adaTautan && <button type="button" className="btn primary" style={{ marginBottom: 10 }} onClick={() => setForm({ title: '', description: '', url: '', training_name: '', pass_score: 70, soal: adaSoal ? [SOAL_BARU()] : [] })}>Tambah materi</button>}
    <div className="tr-scroll"><table className="ttable">
      <thead><tr><th>{adaTautan ? 'Materi' : 'Soal'}</th>{adaSoal && <><th>Training terkait</th><th>Nilai lulus</th></>}<th>{adaSoal ? 'Lulus' : 'Sudah membaca'}</th><th>Status</th><th>Aksi</th></tr></thead>
      <tbody>{materi.map(m => {
        const h = hasil.filter(x => x.material_id === m.id), lulus = new Set(h.filter(x => x.passed).map(x => x.employee_id));
        return <React.Fragment key={m.id}><tr>
          <td><strong>{m.title}</strong></td>{adaSoal && <><td>{m.training_name || '—'}</td><td>{m.pass_score}%</td></>}<td>{lulus.size} / {employees.filter(e => e.active !== false).length}</td>
          <td><Badge text={m.active ? 'Aktif' : 'Nonaktif'} tone={m.active ? 'aktif' : 'nonaktif'} /></td>
          <td style={{ whiteSpace: 'nowrap' }}>
            <button type="button" className="btn light" aria-expanded={buka === m.id} onClick={() => setBuka(buka === m.id ? null : m.id)}>Hasil ({h.length})</button>{' '}
            {canWrite && <><button type="button" className="btn light" disabled={busyId === m.id} onClick={() => sunting(m)}>Ubah</button>{' '}
              {adaTautan && <button type="button" className="btn light" disabled={busyId === m.id} onClick={() => aktif(m)}>{m.active ? 'Nonaktifkan' : 'Aktifkan'}</button>}{' '}
              {m.training_name && lulus.size > 0 && <button type="button" className="btn primary" disabled={busyId === m.id} onClick={() => catat(m)}>Catat ke Training</button>}</>}
          </td>
        </tr>{buka === m.id && <tr><td colSpan={6} style={{ whiteSpace: 'normal' }}>
          {h.length ? <><button type="button" className="btn light" onClick={() => unduhCsv(`ipeak-${m.title}.csv`, ['Waktu', 'NIK', 'Nama', 'Departemen', 'Nilai', 'Lulus'], h.map(x => { const e = getEmp(x.employee_id); return [fmtWaktu(x.created_at), e.nik, e.nama, e.dept, x.score, x.passed ? 'YA' : 'TIDAK']; }))}>Unduh CSV</button>
            <ul>{h.slice(0, 100).map(x => <li key={x.id}>{fmtWaktu(x.created_at)} • {getEmp(x.employee_id).nama}{adaSoal ? `: ${x.score}% (${x.passed ? 'lulus' : 'belum lulus'})` : ''}</li>)}</ul></> : adaSoal ? 'Belum ada yang mengerjakan.' : 'Belum ada yang membaca.'}
        </td></tr>}</React.Fragment>;
      })}</tbody>
    </table>{!materi.length && <Kosong>{jenis === 'REFRESH' ? 'Belum ada materi Refresh K3LH. Tambahkan video atau PDF beserta soalnya.' : jenis === 'INDUKSI' ? 'Belum ada materi induksi. Selama kosong, Soal Induksi terkunci di aplikasi HP.' : 'Paket soal induksi belum tersedia di database.'}</Kosong>}</div>
  </>;
}

/** Tab Induksi: materi, soal, dan rekap per karyawan. */
export function Induksi(p) {
  const { k, materi, hasil, employees } = p;
  const { match, getEmp, unduhCsv, Badge } = k;
  const rekap = useMemo(() => rekapInduksi({ materi, hasil, employees }), [materi, hasil, employees]);
  const tampil = rekap.filter(r => match([r.nama, r.nik, r.dept, r.status]));
  return <div style={{ display: 'grid', gap: 22 }}>
    <section><h3 style={{ margin: '0 0 8px' }}>Materi Induksi</h3><p className="subtle">Karyawan membuka tiap materi, lalu menekan "Saya telah membaca" di bagian paling bawah.</p><Ipeak {...p} jenis="INDUKSI" /></section>
    <section><h3 style={{ margin: '0 0 8px' }}>Soal Induksi</h3><p className="subtle">Terbuka di HP setelah karyawan membaca semua materi yang aktif.</p><Ipeak {...p} jenis="SOAL_INDUKSI" /></section>
    <section>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 8 }}><h3 style={{ margin: 0 }}>Rekap karyawan</h3>
        <button type="button" className="btn light" onClick={() => unduhCsv('rekap-induksi.csv', ['NIK', 'Nama', 'Departemen', 'Materi dibaca', 'Jumlah materi', 'Nilai tertinggi', 'Status'], tampil.map(r => [r.nik, r.nama, r.dept, r.dibaca, r.jumlah, r.nilai ?? '', r.status]))}>Unduh CSV</button></div>
      <div className="tr-scroll"><table className="ttable">
        <thead><tr><th>NIK</th><th>Nama</th><th>Jabatan</th><th>Departemen</th><th>Materi dibaca</th><th>Nilai tertinggi</th><th>Status</th></tr></thead>
        <tbody>{tampil.map(r => <tr key={r.id}><td>{r.nik}</td><td><strong>{r.nama}</strong></td><td>{getEmp(r.id).jabatan || '—'}</td><td>{r.dept}</td><td>{r.dibaca} / {r.jumlah}</td><td>{r.nilai == null ? '—' : `${r.nilai}%`}</td><td><Badge text={r.status} tone={r.status === 'LULUS' ? 'aktif' : 'nonaktif'} /></td></tr>)}</tbody>
      </table>{!tampil.length && <Kosong>Tidak ada karyawan yang cocok.</Kosong>}</div>
    </section>
  </div>;
}

/* ---------- Laporan bulanan ---------- */
const KOLOM_LAPORAN = [['dept', 'Departemen'], ['karyawan', 'Karyawan'], ['atr', 'ATR'], ['hari_hadir', 'Hari absen HP'], ['ftwPct', 'Patuh FTW'], ['tidak_fit', 'Tidak fit'], ['pantau', 'Pantau'], ['p2hPct', 'Patuh P2H'], ['p2h_tidak_layak', 'Unit bermasalah'], ['sap', 'SAP'], ['pelaporPct', 'Pelapor SAP'], ['sapPct', 'SAP selesai'], ['sap_terlambat', 'SAP lewat tenggat']];
export function Laporan({ k }) {
  const [periode, setPeriode] = useState(() => hariIni().slice(0, 7));
  const [sumber, setSumber] = useState('hitung');
  const [isi, setIsi] = useState(null);
  const [arsip, setArsip] = useState([]);
  const [galat, setGalat] = useState('');
  useEffect(() => { supabase.from('myrep_monthly_reports').select('periode, data, created_at').order('periode', { ascending: false }).then(r => setArsip(r.data || [])); }, []);
  useEffect(() => {
    let batal = false;
    setIsi(null); setGalat('');
    if (!periode) return undefined;
    if (sumber === 'arsip') { setIsi(arsip.find(a => a.periode === periode)?.data || []); return undefined; }
    panggil('laporan_myrep', { p_periode: periode }).then(d => !batal && setIsi(d), e => !batal && setGalat(e.message));
    return () => { batal = true; };
  }, [periode, sumber, arsip]);
  const baris = isi ? [...isi, ...(isi.length ? [jumlahLaporan(isi)] : [])].map(barisLaporan) : [];
  const simpanan = arsip.find(a => a.periode === periode);
  return <>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 8 }}>
      <input type="month" aria-label="Bulan laporan" value={periode} onChange={e => { setPeriode(e.target.value); setSumber('hitung'); }} />
      {simpanan && <select aria-label="Sumber laporan" value={sumber} onChange={e => setSumber(e.target.value)}><option value="hitung">Data terbaru</option><option value="arsip">Arsip otomatis ({k.fmtWaktu(simpanan.created_at)})</option></select>}
      <button type="button" className="btn light" disabled={!baris.length} onClick={() => k.unduhCsv(`laporan-myrep-${periode}.csv`, KOLOM_LAPORAN.map(c => c[1]), baris.map(b => KOLOM_LAPORAN.map(c => b[c[0]])))}>Unduh CSV</button>
    </div>
    <p className="subtle" style={{ margin: '0 0 10px' }}>Patuh FTW = hari absen yang juga ada FTW-nya. Patuh P2H dihitung untuk operator dan driver. ATR dari menu Absensi &amp; ATR. Arsip bulan lalu dibuat otomatis setiap tanggal 5.</p>
    {galat ? <div className="no-results" style={{ color: 'var(--alert)' }}>Laporan gagal dimuat: {galat}</div> : !isi ? <div className="loading-state"><div className="spinner" />Menghitung laporan...</div>
      : <div className="tr-scroll"><table className="ttable">
        <thead><tr>{KOLOM_LAPORAN.map(c => <th key={c[0]}>{c[1]}</th>)}</tr></thead>
        <tbody>{baris.map(b => <tr key={b.dept} style={b.dept === 'TOTAL' ? { fontWeight: 700 } : undefined}>{KOLOM_LAPORAN.map(c => <td key={c[0]}>{b[c[0]]}</td>)}</tr>)}</tbody>
      </table>{!baris.length && <Kosong>Belum ada data.</Kosong>}</div>}
  </>;
}

/* ---------- Peran ---------- */
const PERAN = { employee: 'Karyawan', supervisor: 'Pengawas', she: 'SHE', hr: 'HR' };
export function PeranKaryawan({ k, e, isAdmin, muat }) {
  const kini = String(e.role || 'employee').toLowerCase();
  if (!isAdmin || !PERAN[kini]) return PERAN[kini] || e.role || '—';
  const ubah = p => {
    if (p !== 'employee' && !window.confirm(`Jadikan ${e.full_name} ${PERAN[p]}?\n\nPeran ini bisa melihat data My REP semua karyawan (absensi, FTW, kesehatan), memutuskan absen, dan membuat meeting.`)) return;
    k.jalankan(e.id, async () => { await panggil('atur_peran_myrep', { p_karyawan: e.id, p_peran: p }); await muat(); }, `Peran ${e.full_name} diubah menjadi ${PERAN[p]}.`);
  };
  return <select aria-label={`Peran ${e.full_name}`} value={kini} disabled={k.busyId === e.id} onChange={x => ubah(x.target.value)}>{Object.entries(PERAN).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>;
}
