import React, { useEffect, useMemo, useState } from 'react';
import { supabase } from './supabase.js';
import { ambilSemua, hariKerja, kepatuhanDept, kepatuhanHarian, persenDari, riwayatUnit } from './myRep.js';
import { LABEL_LAYANAN, Layanan } from './MyRepPanel.jsx';

// Tab My REP: Breakdown Unit, Kebijakan K3LH, P2H, Kepatuhan, dan Riwayat Unit. `k` = alat bersama dari MyRepHub.
export const KOLOM_P2H = 'id, employee_id, unit_type, unit_code, hm_km, location_name, shift_no, condition_status, notes, submitted_at, created_at, ada_foto, status, reply, handled_by_name, handled_at, ada_foto_perbaikan, bahaya, keputusan, keputusan_alasan, keputusan_oleh, keputusan_at';
export const KOLOM_BREAKDOWN = 'id, employee_id, hull_no, plate_no, unit_type, supplier, odometer, location, breakdown_date, breakdown_time, damage_desc, status, reply, handled_by_name, handled_at, created_at, ada_foto, ada_foto_perbaikan';
const Kosong = ({ children }) => <div className="no-results">{children}</div>;
const Muat = () => <div className="loading-state"><div className="spinner" />Memuat data...</div>;
const Pilihan = ({ nama, isi, nilai, ubah }) => <div className="seg-tabs" role="group" aria-label={nama} style={{ flexWrap: 'wrap' }}>{isi.map(([v, l]) => <button key={v} type="button" aria-pressed={nilai === v} onClick={() => ubah(v)}>{l}</button>)}</div>;
const Bar = ({ children }) => <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 10 }}>{children}</div>;

/** Foto berukuran besar, jadi baru diambil dari database saat tombolnya ditekan. */
export function Foto({ tabel, r, perbaikan = false }) {
  const [f, setF] = useState(null);
  const kolom = perbaikan ? 'repair_photo' : 'photo', nama = perbaikan ? 'foto sesudah perbaikan' : 'foto';
  if (!(perbaikan ? r.ada_foto_perbaikan : r.ada_foto)) return null;
  const buka = async () => {
    if (f) { setF(null); return; }
    setF({ memuat: true });
    const { data, error } = await supabase.from(tabel).select(kolom).eq('id', r.id).maybeSingle();
    setF(/^data:image\//i.test(data?.[kolom] || '') ? { src: data[kolom] } : { galat: error?.message || 'foto tidak ditemukan' });
  };
  return <div style={{ marginTop: 4 }}>
    <button type="button" className="btn light" aria-expanded={Boolean(f)} onClick={buka}>{f ? 'Tutup' : 'Lihat'} {nama}</button>
    {f?.memuat && <div className="subtle">Memuat foto...</div>}
    {f?.galat && <div style={{ color: 'var(--alert)' }}>Foto gagal dimuat: {f.galat}</div>}
    {f?.src && <img src={f.src} alt={perbaikan ? 'Foto sesudah perbaikan' : 'Foto kerusakan'} style={{ display: 'block', marginTop: 6, maxWidth: 320, maxHeight: 280, borderRadius: 10 }} />}
  </div>;
}

/* ---------- Breakdown Unit ---------- */
const KELOMPOK_UNIT = [['', 'Semua'], ['lv', 'LV / Bus', /^(lv|bus)/i], ['dt', 'Dump Truck', /dump/i], ['ex', 'Excavator', /exca/i], ['bd', 'Bulldozer', /dozer/i]];
export function Breakdown({ k, breakdown, muat }) {
  const [jenis, setJenis] = useState('');
  const { getEmp, fmtWaktu, unduhCsv } = k;
  const pola = KELOMPOK_UNIT.find(x => x[0] === jenis)[2], tampil = breakdown.filter(r => !pola || pola.test(r.unit_type || ''));
  const buka = p => breakdown.filter(r => ['OPEN', 'PROGRESS'].includes(r.status) && (!p || p.test(r.unit_type || ''))).length;
  return <>
    <Bar>
      <Pilihan nama="Jenis unit" nilai={jenis} ubah={setJenis} isi={KELOMPOK_UNIT.map(([v, l, p]) => [v, `${l} (${buka(p)})`])} />
      <button type="button" className="btn light" disabled={!tampil.length} onClick={() => unduhCsv('breakdown-myrep.csv', ['Waktu', 'NIK', 'Pelapor', 'Departemen', 'Nomor unit', 'Jenis unit', 'HM/KM', 'Lokasi', 'Tanggal', 'Jam', 'Kerusakan', 'Status', 'Perbaikan', 'Ditangani', 'Waktu ditangani'],
        tampil.map(r => { const e = getEmp(r.employee_id); return [fmtWaktu(r.created_at), e.nik, e.nama, e.dept, r.hull_no, r.unit_type, r.odometer, r.location, r.breakdown_date, r.breakdown_time, r.damage_desc, LABEL_LAYANAN[r.status] || r.status, r.reply, r.handled_by_name, r.handled_at ? fmtWaktu(r.handled_at) : '']; }))}>Unduh CSV</button>
    </Bar>
    <p className="subtle" style={{ margin: '0 0 10px' }}>Angka di atas adalah laporan yang belum selesai. Tim Plant juga menerimanya di HP (Breakdown Unit, kartu Perbaikan Unit), dan pelapor langsung diberi tahu saat statusnya berubah.</p>
    <Layanan k={k} muat={muat} sumber={[['breakdown_reports', tampil]]} />
  </>;
}

/* ---------- Kebijakan K3LH dan Komitmen Karyawan ---------- */
const KEBIJAKAN = [['K3LH', 'Kebijakan K3LH'], ['PAKTA', 'Komitmen Karyawan']];
function EditorKebijakan({ k, jenis, v, sudah, tutup, muat }) {
  const [f, setF] = useState({ judul: v?.judul || '', isi: v?.isi || '', pernyataan: v?.pernyataan || '' });
  const [ulang, setUlang] = useState(!v);
  const set = n => e => setF({ ...f, [n]: e.target.value });
  const simpan = e => {
    e.preventDefault();
    if (ulang && v && !window.confirm(`Terbitkan versi baru? Semua karyawan diminta tanda tangan ulang. ${sudah} tanda tangan versi sekarang tetap tersimpan sebagai riwayat.`)) return;
    k.jalankan('kebijakan', async () => {
      const { error } = await supabase.rpc('simpan_kebijakan', { p_jenis: jenis, p_judul: f.judul, p_isi: f.isi, p_pernyataan: f.pernyataan, p_ulang: ulang });
      if (error) throw error;
      await muat(); tutup();
    }, ulang ? 'Versi baru terbit. Karyawan diberi tahu untuk menandatangani ulang.' : 'Tulisan diperbaiki dan langsung tampil di HP. Tanda tangan yang ada tetap berlaku.');
  };
  return <form className="panel" style={{ padding: 16, marginBottom: 14, display: 'grid', gap: 12 }} onSubmit={simpan}>
    <label className="ud-field">Judul<input style={{ width: '100%' }} required minLength={3} maxLength={150} value={f.judul} onChange={set('judul')} /></label>
    <label className="ud-field">Isi<textarea style={{ width: '100%' }} rows={12} required minLength={10} maxLength={20000} value={f.isi} onChange={set('isi')} /></label>
    <span className="subtle">Satu baris satu paragraf. Tanda di awal baris: <code>- </code> kotak ceklist yang wajib dicentang, <code># </code> judul bagian, <code>* </code> poin bacaan, <code>&gt; </code> rata tengah, <code>&gt;# </code> rata tengah tebal. Kalau tidak ada baris bertanda minus, setiap baris biasa menjadi kotak ceklist.</span>
    <label className="ud-field">Kalimat pernyataan di atas tombol tanda tangan (boleh kosong)<textarea style={{ width: '100%' }} rows={2} maxLength={1000} value={f.pernyataan} onChange={set('pernyataan')} /></label>
    {v && <fieldset style={{ border: 0, padding: 0, margin: 0, display: 'grid', gap: 6 }}><legend className="subtle">Jenis perubahan</legend>
      <label><input type="radio" name="ulang" checked={!ulang} onChange={() => setUlang(false)} /> Hanya memperbaiki tulisan. Tanda tangan yang ada tetap berlaku.</label>
      <label><input type="radio" name="ulang" checked={ulang} onChange={() => setUlang(true)} /> Isinya berubah. Semua karyawan harus tanda tangan ulang.</label></fieldset>}
    <div style={{ display: 'flex', gap: 8 }}><button type="submit" className="btn primary" disabled={k.busyId === 'kebijakan'}>{k.busyId === 'kebijakan' ? 'Menyimpan...' : ulang ? 'Terbitkan' : 'Simpan'}</button><button type="button" className="btn light" onClick={tutup}>Batal</button></div>
  </form>;
}
export function Kebijakan({ k, acks, employees, isi, muat }) {
  const [jenis, setJenis] = useState(KEBIJAKAN[0][0]);
  const [pilih, setPilih] = useState(''); // versi lama yang sedang dilihat; kosong = yang berlaku
  const [ubah, setUbah] = useState(false);
  const versi = isi.filter(x => x.jenis === jenis), v = versi.find(x => x.kode === pilih) || versi.find(x => x.aktif), kode = v?.kode || '';
  const [saring, setSaring] = useState('');
  const { getEmp, match, canWrite, fmtWaktu, Badge, unduhCsv } = k;
  const semua = useMemo(() => {
    const ttd = new Map(acks.filter(a => a.policy_code === kode).map(a => [a.employee_id, a.signed_at]));
    return employees.filter(e => e.active !== false).map(e => ({ id: e.id, waktu: ttd.get(e.id) || '' })).sort((a, b) => Boolean(a.waktu) - Boolean(b.waktu));
  }, [acks, employees, kode]);
  const sudah = semua.filter(r => r.waktu).length, judul = KEBIJAKAN.find(x => x[0] === jenis)[1];
  const tampil = semua.filter(r => { const e = getEmp(r.id); return (!saring || (saring === 'sudah') === Boolean(r.waktu)) && match([e.nama, e.nik, e.dept, e.jabatan]); });
  return <>
    <Bar>
      <Pilihan nama="Dokumen" nilai={jenis} ubah={x => { setJenis(x); setPilih(''); setUbah(false); }} isi={KEBIJAKAN} />
      {versi.length > 1 && <select className="dash-select" aria-label="Versi" value={kode} onChange={e => { setPilih(e.target.value); setUbah(false); }}>{versi.map(x => <option key={x.kode} value={x.kode}>{x.aktif ? 'Berlaku sekarang' : 'Versi lama'}: {x.kode}</option>)}</select>}
      {canWrite && (!v || v.aktif) && !ubah && <button type="button" className="btn primary" onClick={() => setUbah(true)}>{v ? 'Ubah isi' : 'Tulis isi'}</button>}
      <Pilihan nama="Status tanda tangan" nilai={saring} ubah={setSaring} isi={[['', `Semua (${semua.length})`], ['belum', `Belum (${semua.length - sudah})`], ['sudah', `Sudah (${sudah})`]]} />
      <button type="button" className="btn light" onClick={() => unduhCsv(`rekap-${(kode || judul).toLowerCase().replace(/[\s_]+/g, '-')}.csv`, ['NIK', 'Nama', 'Jabatan', 'Departemen', 'Status', 'Waktu tanda tangan'], tampil.map(r => { const e = getEmp(r.id); return [e.nik, e.nama, e.jabatan, e.dept, r.waktu ? 'SUDAH' : 'BELUM', r.waktu ? fmtWaktu(r.waktu) : '']; }))}>Unduh CSV</button>
    </Bar>
    {ubah ? <EditorKebijakan key={kode} k={k} jenis={jenis} v={v} sudah={sudah} tutup={() => setUbah(false)} muat={muat} /> : v && <details style={{ marginBottom: 12 }}><summary>Lihat isi yang tampil di HP</summary><h3 style={{ margin: '10px 0 6px' }}>{v.judul}</h3><div style={{ whiteSpace: 'pre-line' }}>{v.isi}</div>{v.pernyataan && <p><em>{v.pernyataan}</em></p>}<p className="subtle">Kode {v.kode}, terakhir diubah {fmtWaktu(v.diubah_at)}{v.diubah_oleh ? ` oleh ${v.diubah_oleh}` : ''}.</p></details>}
    <p className="subtle" style={{ margin: '0 0 10px' }}>{judul} sudah ditandatangani {sudah} dari {semua.length} karyawan aktif ({persenDari(sudah, semua.length)}).</p>
    <div className="tr-scroll"><table className="ttable">
      <thead><tr><th>NIK</th><th>Nama</th><th>Jabatan</th><th>Departemen</th><th>Status</th><th>Waktu tanda tangan</th></tr></thead>
      <tbody>{tampil.map(r => { const e = getEmp(r.id); return <tr key={r.id}><td>{e.nik}</td><td><strong>{e.nama}</strong></td><td>{e.jabatan || '—'}</td><td>{e.dept}</td><td><Badge text={r.waktu ? 'SUDAH' : 'BELUM'} tone={r.waktu ? 'accepted' : 'pending'} /></td><td>{r.waktu ? fmtWaktu(r.waktu) : '—'}</td></tr>; })}</tbody>
    </table>{!tampil.length && <Kosong>Tidak ada karyawan yang cocok.</Kosong>}</div>
  </>;
}

/* ---------- P2H ---------- */
const rapi = s => String(s || '—').replace(/_/g, ' ');
const PUTUSAN = { STOP: ['STOP OPERASI', 'flagged'], MENUNGGU: ['Menunggu arahan', 'pending'], OPERASI: ['Tetap operasi', 'accepted'] };
export function P2h({ k, p2h, muat }) {
  const [mode, setMode] = useState('');
  const { getEmp, match, fmtWaktu, Badge, setTab, unduhCsv } = k;
  const temuan = p2h.filter(r => r.status), buka = temuan.filter(r => r.status !== 'CLOSED').length;
  const tampil = p2h.filter(r => match([getEmp(r.employee_id).nama, r.unit_code, r.unit_type, r.condition_status])).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  const bar = <Bar>
    <Pilihan nama="Tampilan P2H" nilai={mode} ubah={setMode} isi={[['', 'Semua laporan'], ['temuan', `Perlu perbaikan (${buka})`]]} />
    <button type="button" className="btn light" disabled={!temuan.length} onClick={() => unduhCsv('temuan-p2h.csv', ['Waktu', 'Unit', 'Jenis', 'HM/KM', 'Pelapor', 'Kode bahaya', 'Arahan', 'Temuan', 'Status', 'Perbaikan', 'Ditangani', 'Waktu ditangani'], temuan.map(r => [fmtWaktu(r.created_at), r.unit_code, r.unit_type, r.hm_km, getEmp(r.employee_id).nama, r.bahaya, r.bahaya ? PUTUSAN[r.keputusan][0] : '', r.notes, LABEL_LAYANAN[r.status], r.reply, r.handled_by_name, r.handled_at ? fmtWaktu(r.handled_at) : '']))}>Unduh CSV temuan</button>
  </Bar>;
  if (mode) return <>{bar}<p className="subtle" style={{ margin: '0 0 10px' }}>Tim Plant juga melihat daftar ini di HP (Breakdown Unit, kartu Perbaikan Unit) dan bisa memperbarui statusnya. Untuk menyelesaikan, isi dulu perbaikan yang dilakukan.</p><Layanan k={k} muat={muat} sumber={[['p2h_reports', temuan]]} /></>;
  return <>{bar}<div className="tr-scroll"><table className="ttable">
    <thead><tr><th>Waktu</th><th>Nama</th><th>Unit</th><th>HM / KM</th><th>Status</th><th>Catatan</th><th>Tindak lanjut</th></tr></thead>
    <tbody>{tampil.map(r => <tr key={r.id}>
      <td>{fmtWaktu(r.created_at)}</td><td><strong>{getEmp(r.employee_id).nama}</strong></td>
      <td>{[r.unit_code, r.unit_type].filter(Boolean).join(' • ') || '—'}{r.unit_code && <><br /><button type="button" className="btn light" onClick={() => setTab('unit', r.unit_code)}>Riwayat</button></>}</td>
      <td>{r.hm_km || '—'}</td>
      <td><Badge text={rapi(r.condition_status)} tone={String(r.condition_status).toUpperCase() === 'LAYAK' ? 'accepted' : 'flagged'} />{r.bahaya && <div style={{ marginTop: 4 }}>Kode <strong>{r.bahaya}</strong>{r.status !== 'CLOSED' && <> <Badge text={PUTUSAN[r.keputusan][0]} tone={PUTUSAN[r.keputusan][1]} /></>}{r.keputusan_oleh && <div className="subtle">{r.keputusan_alasan}, oleh {r.keputusan_oleh}</div>}</div>}</td>
      <td style={{ whiteSpace: 'pre-line', minWidth: 200 }}>{r.notes || '—'}<Foto tabel="p2h_reports" r={r} /></td>
      <td style={{ whiteSpace: 'normal', minWidth: 160 }}>{r.status ? <><Badge text={LABEL_LAYANAN[r.status]} tone={r.status === 'CLOSED' ? 'accepted' : r.status === 'OPEN' ? 'flagged' : 'pending'} />{r.reply && <div>{r.reply}</div>}{r.handled_by_name && <div className="subtle">oleh {r.handled_by_name}, {fmtWaktu(r.handled_at)}</div>}<Foto tabel="p2h_reports" r={r} perbaikan /></> : '—'}</td>
    </tr>)}</tbody>
  </table>{!tampil.length && <Kosong>Belum ada laporan P2H.</Kosong>}</div></>;
}

/* ---------- Kepatuhan harian ---------- */
export function Kepatuhan({ k, employees, data }) {
  const [tanggal, setTanggal] = useState(() => hariKerja(new Date().toISOString()));
  const [isi, setIsi] = useState(null);
  const [galat, setGalat] = useState('');
  const [semua, setSemua] = useState(false);
  const { getEmp, match, Badge, unduhCsv } = k;
  useEffect(() => {
    let batal = false;
    setIsi(null); setGalat('');
    if (!tanggal) return undefined;
    const dari = new Date(`${tanggal}T04:00:00+08:00`).getTime(), iso = h => new Date(dari + h * 36e5).toISOString();
    // Hari kerja 04.00 sampai 04.00 WITA. Absen yang tersimpan saat tanpa sinyal bisa baru terkirim beberapa hari kemudian.
    const q = (t, kolom, waktu, sampai) => ambilSemua(() => supabase.from(t).select(kolom).gte(waktu, iso(0)).lt(waktu, iso(sampai)).order(waktu).order('id'));
    Promise.all([q('attendance_events', 'id, employee_id, kind, event_type, client_time, created_at, status, is_mocked, review_status', 'created_at', 192), q('ftw_submissions', 'id, employee_id, fit_result, submitted_at', 'submitted_at', 24), q('p2h_reports', 'id, employee_id, submitted_at', 'submitted_at', 24)])
      .then(h => { if (batal) return; const e = h.find(x => x.error); if (e) setGalat(e.error.message); else setIsi({ absensi: h[0].data, ftw: h[1].data, p2h: h[2].data }); });
    return () => { batal = true; };
  }, [tanggal]);
  const matriks = useMemo(() => data.filter(x => x.module === 'Data_Absensi'), [data]);
  const baris = isi ? kepatuhanHarian({ ...isi, employees, matriks, tanggal, cariKaryawan: getEmp }) : [];
  const dept = kepatuhanDept(baris), kurang = baris.filter(r => !r.lengkap).length;
  const tampil = baris.filter(r => (semua || !r.lengkap) && match([r.nama, r.nik, r.dept, r.jabatan]));
  const ket = r => [!r.ftw && 'FTW', r.p2h === false && 'P2H'].filter(Boolean).join(' dan ');
  return <>
    <Bar>
      <input type="date" aria-label="Tanggal kerja" value={tanggal} max={hariKerja(new Date().toISOString())} onChange={e => setTanggal(e.target.value)} />
      <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center', fontSize: 13 }}><input type="checkbox" checked={semua} onChange={e => setSemua(e.target.checked)} /> Tampilkan yang sudah lengkap</label>
      <button type="button" className="btn light" disabled={!tampil.length} onClick={() => unduhCsv(`kepatuhan-${tanggal}.csv`, ['Tanggal', 'NIK', 'Nama', 'Jabatan', 'Departemen', 'Sumber hadir', 'FTW', 'P2H', 'Belum diisi'], tampil.map(r => [tanggal, r.nik, r.nama, r.jabatan, r.dept, r.sumber, r.ftw || 'BELUM', r.p2h === null ? 'TIDAK WAJIB' : r.p2h ? 'SUDAH' : 'BELUM', ket(r)]))}>Unduh CSV</button>
    </Bar>
    <p className="subtle" style={{ margin: '0 0 10px' }}>Dihitung bekerja bila absen masuk di HP, atau berkode W/M di menu Absensi &amp; ATR. P2H diwajibkan untuk operator dan driver. Hari kerja mulai 04.00 WITA.</p>
    {galat ? <Kosong>Data gagal dimuat: {galat}</Kosong> : !isi ? (tanggal ? <Muat /> : <Kosong>Pilih tanggal.</Kosong>) : !baris.length ? <Kosong>Belum ada karyawan yang tercatat bekerja pada tanggal ini.</Kosong> : <>
      <div className="tr-scroll"><table className="ttable">
        <thead><tr><th>Departemen</th><th>Bekerja</th><th>FTW terisi</th><th>P2H terisi</th><th>Lengkap</th></tr></thead>
        <tbody>{dept.map(d => <tr key={d.dept} style={d.dept === 'TOTAL' ? { fontWeight: 700 } : undefined}><td>{d.dept}</td><td>{d.bekerja}</td><td>{d.ftw} / {d.bekerja} ({persenDari(d.ftw, d.bekerja)})</td><td>{d.wajib ? `${d.p2h} / ${d.wajib} (${persenDari(d.p2h, d.wajib)})` : '—'}</td><td>{persenDari(d.lengkap, d.bekerja)}</td></tr>)}</tbody>
      </table></div>
      <h3 style={{ margin: '16px 0 8px' }}>{kurang ? `${kurang} orang belum lengkap` : 'Semua sudah lengkap'}</h3>
      <div className="tr-scroll"><table className="ttable">
        <thead><tr><th>NIK</th><th>Nama</th><th>Jabatan</th><th>Departemen</th><th>Hadir dari</th><th>FTW</th><th>P2H</th></tr></thead>
        <tbody>{tampil.map(r => <tr key={r.id}><td>{r.nik}</td><td><strong>{r.nama}</strong></td><td>{r.jabatan || '—'}</td><td>{r.dept}</td><td>{r.sumber}</td>
          <td><Badge text={r.ftw || 'BELUM'} tone={!r.ftw || r.ftw === 'TIDAK FIT' ? 'flagged' : r.ftw === 'PANTAU' ? 'pending' : 'accepted'} /></td>
          <td>{r.p2h === null ? <span className="subtle">Tidak wajib</span> : <Badge text={r.p2h ? 'SUDAH' : 'BELUM'} tone={r.p2h ? 'accepted' : 'flagged'} />}</td></tr>)}</tbody>
      </table>{!tampil.length && <Kosong>Tidak ada yang perlu ditampilkan.</Kosong>}</div>
    </>}
  </>;
}

/* ---------- Riwayat unit ---------- */
export function RiwayatUnit({ k }) {
  const [hari, setHari] = useState(90);
  const [isi, setIsi] = useState(null);
  const [galat, setGalat] = useState('');
  const [buka, setBuka] = useState('');
  const { getEmp, match, fmtWaktu, Badge, unduhCsv } = k;
  useEffect(() => {
    let batal = false;
    setIsi(null); setGalat('');
    const sejak = new Date(Date.now() - hari * 864e5).toISOString();
    const q = (t, kolom) => ambilSemua(() => supabase.from(t).select(kolom).gte('created_at', sejak).order('created_at', { ascending: false }).order('id'));
    Promise.all([q('p2h_reports', KOLOM_P2H), q('breakdown_reports', KOLOM_BREAKDOWN)])
      .then(([p, b]) => { if (batal) return; const e = p.error || b.error; if (e) setGalat(e.message); else setIsi(riwayatUnit({ p2h: p.data, breakdown: b.data })); });
    return () => { batal = true; };
  }, [hari]);
  const tampil = (isi || []).filter(u => match([u.unit, u.key, u.jenis]));
  const uraian = x => (x.tabel === 'p2h_reports' ? x.r.notes || '—' : `${x.r.location}: ${x.r.damage_desc}`);
  return <>
    <Bar>
      <Pilihan nama="Rentang waktu" nilai={hari} ubah={setHari} isi={[[30, '30 hari'], [90, '90 hari'], [365, '1 tahun']]} />
      <button type="button" className="btn light" disabled={!tampil.length} onClick={() => unduhCsv(`riwayat-unit-${hari}-hari.csv`, ['Unit', 'Jenis', 'Breakdown', 'Belum selesai', 'P2H', 'P2H ada temuan', 'HM/KM terakhir', 'Kejadian terakhir'], tampil.map(u => [u.unit, u.jenis, u.rusak, u.terbuka, u.p2h, u.temuan, u.hm?.nilai, fmtWaktu(u.terakhir)]))}>Unduh CSV</button>
    </Bar>
    <p className="subtle" style={{ margin: '0 0 10px' }}>Dari laporan P2H dan Breakdown di aplikasi HP. Unit yang paling sering rusak ada di atas.</p>
    {galat ? <Kosong>Riwayat gagal dimuat: {galat}</Kosong> : !isi ? <Muat /> : <div className="tr-scroll"><table className="ttable">
      <thead><tr><th>Unit</th><th>Jenis</th><th>Breakdown</th><th>P2H</th><th>HM / KM terakhir</th><th>Kejadian terakhir</th><th>Rincian</th></tr></thead>
      <tbody>{tampil.map(u => <React.Fragment key={u.key}><tr>
        <td><strong>{u.unit}</strong></td><td>{u.jenis || '—'}</td>
        <td>{u.rusak}{u.terbuka > 0 && <> <Badge text={`${u.terbuka} belum selesai`} tone="flagged" /></>}</td>
        <td>{u.p2h}{u.temuan > 0 && <> <Badge text={`${u.temuan} ada temuan`} tone="pending" /></>}</td>
        <td>{u.hm ? <>{u.hm.nilai}<br /><span className="subtle">{fmtWaktu(u.hm.waktu)}</span></> : '—'}</td><td>{fmtWaktu(u.terakhir)}</td>
        <td><button type="button" className="btn light" aria-expanded={buka === u.key} onClick={() => setBuka(buka === u.key ? '' : u.key)}>{buka === u.key ? 'Tutup' : `Lihat (${u.kejadian.length})`}</button></td>
      </tr>{buka === u.key && <tr><td colSpan={7} style={{ whiteSpace: 'normal' }}><table className="ttable">
        <thead><tr><th>Waktu</th><th>Jenis</th><th>Pelapor</th><th>HM / KM</th><th>Status</th><th>Uraian</th></tr></thead>
        <tbody>{u.kejadian.slice(0, 100).map(x => <tr key={`${x.tabel}-${x.r.id}`}>
          <td>{fmtWaktu(x.waktu)}</td><td>{x.jenis}</td><td>{getEmp(x.r.employee_id).nama}</td><td>{x.r.hm_km || x.r.odometer || '—'}</td>
          <td><Badge text={x.tabel === 'p2h_reports' ? rapi(x.r.condition_status) : LABEL_LAYANAN[x.r.status] || x.r.status} tone={x.terbuka || (x.tabel === 'p2h_reports' && x.buruk) ? 'flagged' : 'accepted'} /></td>
          <td style={{ whiteSpace: 'normal', minWidth: 220 }}>{uraian(x)}{x.r.reply && <div className="subtle">Perbaikan: {x.r.reply}</div>}<Foto tabel={x.tabel} r={x.r} /><Foto tabel={x.tabel} r={x.r} perbaikan /></td></tr>)}</tbody>
      </table>{u.kejadian.length > 100 && <p className="subtle">Menampilkan 100 kejadian terbaru.</p>}</td></tr>}</React.Fragment>)}</tbody>
    </table>{!tampil.length && <Kosong>Belum ada laporan unit pada rentang ini.</Kosong>}</div>}
  </>;
}
