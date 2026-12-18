import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from './supabase.js';
import { tentukanShiftDanKode, jenisAbsen, absenPalsu, susunSinkron, petaJabatan, periodeSebelum, tanggalWita, awalBulanWita, ambilSemua } from './myRep.js';
import { MOD_ABSENSI } from './absensi.js';

const WITA_TZ = 'Asia/Makassar';

const fmtWaktu = iso => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString('id-ID', {
    timeZone: WITA_TZ,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
};

const unduhCsv = (filename, headers, rows) => {
  const lines = [headers.join(';')];
  rows.forEach(cols => {
    lines.push(cols.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(';'));
  });
  const blob = new Blob([`\uFEFF${lines.join('\n')}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
};

const BADGE_STYLE = {
  approved: { background: '#dcfce7', color: '#166534' },
  accepted: { background: '#dcfce7', color: '#166534' },
  aktif: { background: '#dcfce7', color: '#166534' },
  closed: { background: '#dcfce7', color: '#166534' },
  pending: { background: '#fef3c7', color: '#92400e' },
  progress: { background: '#fef3c7', color: '#92400e' },
  flagged: { background: '#fee2e2', color: '#991b1b' },
  revoked: { background: '#fee2e2', color: '#991b1b' },
  open: { background: '#fee2e2', color: '#991b1b' },
  nonaktif: { background: '#e5e7eb', color: '#374151' },
  in: { background: '#dbeafe', color: '#1e40af' },
  out: { background: '#f3e8ff', color: '#6b21a8' },
  w: { background: '#e0f2fe', color: '#0369a1' },
  m: { background: '#ede9fe', color: '#5b21b6' }
};

function Badge({ text, tone }) {
  const s = BADGE_STYLE[String(tone || text || '').toLowerCase()] || { background: '#e5e7eb', color: '#374151' };
  return (
    <span style={{ ...s, padding: '2px 8px', borderRadius: 999, fontSize: 12, fontWeight: 600, display: 'inline-block' }}>
      {text || '—'}
    </span>
  );
}

// Urutan sama dengan daftar permintaan di muat().
const NAMA_DATA = ['Karyawan', 'Lokasi absen', 'Perangkat HP', 'Absensi', 'Dokumen', 'Tanda tangan', 'FTW', 'P2H', 'SAP', 'Meeting', 'Kehadiran meeting', 'Kesehatan', 'Car pooling', 'Breakdown', 'Service Desk', 'Masukan', 'Hak akses'];

// RLS menolak ubah/hapus tanpa error (0 baris), jadi hasilnya harus diperiksa agar tidak terlihat berhasil.
const pastikanTersimpan = ({ data, error }) => {
  if (error) throw error;
  if (!data?.length) throw new Error('Tidak tersimpan: akun Anda tidak punya akses admin My REP.');
};

const TABS = [
  ['absensi', 'Absensi'],
  ['devices', 'Perangkat HP'],
  ['signing', 'Dokumen & TTD'],
  ['ftw', 'FTW'],
  ['p2h', 'P2H'],
  ['sap', 'SAP / Hazard'],
  ['meeting', 'Meeting'],
  ['kesehatan', 'Kesehatan & Transman'],
  ['desk', 'Service Desk & Masukan'],
  ['areas', 'Lokasi Absen'],
  ['employees', 'Karyawan App']
];

export default function MyRepHub({ canWrite: bolehTulis, data = [], onRefresh }) {
  const [tab, setTab] = useState('absensi');
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [pesan, setPesan] = useState('');
  const [cari, setCari] = useState('');
  const [filterTgl, setFilterTgl] = useState('semua'); // semua | hari | bulan
  const [syncing, setSyncing] = useState(false);
  const [bulanLalu, setBulanLalu] = useState(false);
  const [busyId, setBusyId] = useState(null);

  const [employees, setEmployees] = useState([]);
  const [areas, setAreas] = useState([]);
  const [devices, setDevices] = useState([]);
  const [absensi, setAbsensi] = useState([]);
  const [docs, setDocs] = useState([]);
  const [acks, setAcks] = useState([]);
  const [ftw, setFtw] = useState([]);
  const [p2h, setP2h] = useState([]);
  const [sap, setSap] = useState([]);
  const [meetings, setMeetings] = useState([]);
  const [meetAtt, setMeetAtt] = useState([]);
  const [health, setHealth] = useState([]);
  const [carpool, setCarpool] = useState([]);
  const [breakdown, setBreakdown] = useState([]);
  const [tickets, setTickets] = useState([]);
  const [feedbacks, setFeedbacks] = useState([]);

  // Form tambah dokumen tanda tangan baru
  const [docCode, setDocCode] = useState('');
  const [docTitle, setDocTitle] = useState('');
  const [docDesc, setDocDesc] = useState('');
  const [docUrl, setDocUrl] = useState('');
  const [selectedDocCode, setSelectedDocCode] = useState('');
  const [aksesMyRep, setAksesMyRep] = useState(true);

  const muat = useCallback(async () => {
    setLoading(true);
    setErr('');
    try {
      const queries = await Promise.all([
        supabase.from('employees').select('*').order('full_name'),
        supabase.from('work_areas').select('id, code, name, active, created_at').order('name'),
        supabase.from('devices').select('*').order('created_at', { ascending: false }),
        supabase.from('attendance_events').select('*').order('created_at', { ascending: false }).limit(500),
        supabase.from('signing_documents').select('*').order('created_at', { ascending: false }),
        ambilSemua(() => supabase.from('policy_acknowledgements').select('*').order('signed_at', { ascending: false }).order('id')),
        supabase.from('ftw_submissions').select('*').order('submitted_at', { ascending: false }).limit(300),
        supabase.from('p2h_reports').select('*').order('created_at', { ascending: false }).limit(200),
        supabase.from('sap_reports').select('*').order('submitted_at', { ascending: false }).limit(200),
        supabase.from('meetings').select('*').order('created_at', { ascending: false }).limit(100),
        ambilSemua(() => supabase.from('meeting_attendances').select('*').order('attended_at', { ascending: false }).order('id')),
        supabase.from('health_records').select('*').order('created_at', { ascending: false }).limit(150),
        supabase.from('car_pooling_orders').select('*').order('created_at', { ascending: false }).limit(150),
        supabase.from('breakdown_reports').select('*').order('created_at', { ascending: false }).limit(150),
        supabase.from('service_desk_tickets').select('*').order('created_at', { ascending: false }).limit(150),
        supabase.from('feedbacks').select('*').order('created_at', { ascending: false }).limit(150),
        supabase.rpc('is_myrep_admin')
      ]);

      setEmployees(queries[0].data || []);
      setAreas(queries[1].data || []);
      setDevices(queries[2].data || []);
      setAbsensi(queries[3].data || []);
      setDocs(queries[4].data || []);
      setAcks(queries[5].data || []);
      setFtw(queries[6].data || []);
      setP2h(queries[7].data || []);
      setSap(queries[8].data || []);
      setMeetings(queries[9].data || []);
      setMeetAtt(queries[10].data || []);
      setHealth(queries[11].data || []);
      setCarpool(queries[12].data || []);
      setBreakdown(queries[13].data || []);
      setTickets(queries[14].data || []);
      setFeedbacks(queries[15].data || []);

      const gagal = NAMA_DATA.map((nama, i) => (queries[i].error ? `${nama} (${queries[i].error.message})` : '')).filter(Boolean);
      if (gagal.length) setErr(`Sebagian data gagal dimuat, jadi angka di bawah belum lengkap: ${gagal.join('; ')}`);
      setAksesMyRep(queries[16].error ? true : queries[16].data === true);
      if (queries[4].data?.length) setSelectedDocCode(c => c || queries[4].data[0].code);
    } catch (e) {
      setErr(`Gagal memuat data My REP: ${e.message || e}`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    muat();
  }, [muat]);

  const empMap = useMemo(() => {
    const m = new Map();
    employees.forEach(e => m.set(e.id, e));
    return m;
  }, [employees]);

  const areaMap = useMemo(() => {
    const m = new Map();
    areas.forEach(a => m.set(a.id, a.name));
    return m;
  }, [areas]);

  // Jabatan mengikuti Data Karyawan (acuan NIK/AMODI); isian di My REP hanya cadangan.
  const jabatanResmi = useMemo(() => petaJabatan(data), [data]);
  const jabatanEmp = e => jabatanResmi.get(String(e.employee_no || '').trim().toLowerCase()) || e.position || '';

  const getEmp = id => {
    const e = empMap.get(id);
    if (!e) return { nama: id ? String(id).slice(0, 8) : '—', nik: '—', dept: '—', jabatan: '' };
    return { nama: e.full_name || '—', nik: e.employee_no || '—', dept: e.department || '—', jabatan: jabatanEmp(e) };
  };

  const q = cari.trim().toLowerCase();
  const match = arr => !q || arr.filter(Boolean).some(v => String(v).toLowerCase().includes(q));

  const tambahDokumen = async e => {
    e.preventDefault();
    const code = docCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '_');
    const title = docTitle.trim();
    if (!code || !title) {
      setErr('Kode dan Judul dokumen wajib diisi.');
      return;
    }
    setBusyId('add-doc');
    setErr('');
    setPesan('');
    try {
      const { error } = await supabase.from('signing_documents').insert({
        code,
        title,
        description: docDesc.trim() || null,
        doc_url: docUrl.trim() || null,
        active: true
      });
      if (error) throw error;
      setDocCode('');
      setDocTitle('');
      setDocDesc('');
      setDocUrl('');
      setSelectedDocCode(code);
      setPesan(`Dokumen "${title}" berhasil ditambahkan dan otomatis tampil di aplikasi My REP.`);
      await muat();
    } catch (errObj) {
      setErr(`Gagal menambah dokumen: ${errObj.message || errObj}`);
    } finally {
      setBusyId(null);
    }
  };

  const toggleDokumen = async d => {
    setBusyId(d.id);
    setErr('');
    try {
      pastikanTersimpan(await supabase.from('signing_documents').update({ active: !d.active }).eq('id', d.id).select('id'));
      setDocs(prev => prev.map(x => (x.id === d.id ? { ...x, active: !d.active } : x)));
    } catch (errObj) {
      setErr(errObj.message);
    } finally {
      setBusyId(null);
    }
  };

  const ubahDevice = async (d, status) => {
    setBusyId(d.id);
    setErr('');
    try {
      pastikanTersimpan(await supabase.from('devices').update({ status }).eq('id', d.id).select('id'));
      setDevices(prev => prev.map(x => (x.id === d.id ? { ...x, status } : x)));
      setPesan(`Perangkat "${d.label || 'HP'}" diubah ke ${status}.`);
    } catch (errObj) {
      setErr(errObj.message);
    } finally {
      setBusyId(null);
    }
  };

  const ubahStatusSap = async (row, status) => {
    setBusyId(row.id);
    setErr('');
    try {
      pastikanTersimpan(await supabase.from('sap_reports').update({ status }).eq('id', row.id).select('id'));
      setSap(prev => prev.map(x => (x.id === row.id ? { ...x, status } : x)));
      setPesan(`Status SAP diperbarui menjadi ${status}.`);
    } catch (errObj) {
      setErr(errObj.message);
    } finally {
      setBusyId(null);
    }
  };

  const toggleArea = async a => {
    setBusyId(a.id);
    setErr('');
    try {
      pastikanTersimpan(await supabase.from('work_areas').update({ active: !a.active }).eq('id', a.id).select('id'));
      setAreas(prev => prev.map(x => (x.id === a.id ? { ...x, active: !a.active } : x)));
    } catch (errObj) {
      setErr(errObj.message);
    } finally {
      setBusyId(null);
    }
  };

  const hapusArea = async a => {
    if (!window.confirm(`Hapus lokasi absen "${a.name}" (${a.code})?`)) return;
    setBusyId(a.id);
    setErr('');
    try {
      pastikanTersimpan(await supabase.from('work_areas').delete().eq('id', a.id).select('id'));
      setAreas(prev => prev.filter(x => x.id !== a.id));
      setPesan(`Lokasi "${a.name}" berhasil dihapus.`);
    } catch (errObj) {
      setErr(errObj.message);
    } finally {
      setBusyId(null);
    }
  };

  const witaDateStr = tanggalWita;
  const hariIniWita = witaDateStr(new Date().toISOString());
  const bulanIniWita = hariIniWita.slice(0, 7);
  const periodeSinkron = bulanLalu ? periodeSebelum(bulanIniWita) : bulanIniWita;

  const lolosFilterTgl = iso => {
    if (filterTgl === 'semua') return true;
    const t = witaDateStr(iso);
    if (filterTgl === 'hari') return t === hariIniWita;
    if (filterTgl === 'bulan') return t.startsWith(bulanIniWita);
    return true;
  };

  const sudahInHariIni = useMemo(() => {
    const s = new Set();
    absensi.forEach(r => {
      if (jenisAbsen(r) === 'in' && !absenPalsu(r) && witaDateStr(r.client_time || r.created_at) === hariIniWita) {
        s.add(r.employee_id);
      }
    });
    return s;
  }, [absensi, hariIniWita]);

  const sudahFtwHariIni = useMemo(() => {
    const s = new Set();
    ftw.forEach(r => {
      if (witaDateStr(r.submitted_at || r.created_at) === hariIniWita) s.add(r.employee_id);
    });
    return s;
  }, [ftw, hariIniWita]);

  const belumInHariIni = useMemo(() => employees.filter(e => e.active !== false && !sudahInHariIni.has(e.id)), [employees, sudahInHariIni]);
  const belumFtwHariIni = useMemo(() => employees.filter(e => e.active !== false && !sudahFtwHariIni.has(e.id)), [employees, sudahFtwHariIni]);

  // Sinkron otomatis ke Matriks Absensi Harian (app_data module Data_Absensi)
  const sinkronKeMatriks = async () => {
    const targetPeriode = periodeSinkron;
    setSyncing(true);
    setErr('');
    setPesan('');
    let tersimpan = 0;
    try {
      const aRes = await ambilSemua(() => supabase.from('attendance_events').select('*').gte('created_at', awalBulanWita(targetPeriode)).order('created_at').order('id'));
      if (aRes.error) throw aRes.error;
      let hasil, bentrok = 0;
      // Baris hanya disimpan bila belum berubah sejak dibaca. Bila HR menyimpan di saat bersamaan, baca ulang lalu coba lagi.
      for (let coba = 0; coba < 3; coba += 1) {
        const mRes = await ambilSemua(() => supabase.from('app_data').select('row_index,data,updated_at').eq('module', MOD_ABSENSI).eq('data->>Periode', targetPeriode).order('row_index'));
        if (mRes.error) throw mRes.error;
        if (!mRes.data.length) {
          setErr(`Periode ${targetPeriode} belum ada di menu Absensi & ATR. Buat periode dulu di sana.`);
          return;
        }
        const h = susunSinkron({ absensi: aRes.data, matriks: mRes.data, periode: targetPeriode, cariKaryawan: getEmp });
        hasil = hasil || h;
        bentrok = 0;
        for (let i = 0; i < h.updates.length; i += 10) {
          const res = await Promise.all(h.updates.slice(i, i + 10).map(u => supabase.from('app_data')
            .update({ data: u.data, updated_at: new Date().toISOString() })
            .eq('module', MOD_ABSENSI).eq('row_index', u.row_index).eq('updated_at', u.versi).select('row_index')));
          res.forEach(r => { if (r.data?.length) tersimpan += 1; else if (!r.error) bentrok += 1; });
          const gagal = res.find(r => r.error);
          if (gagal) throw gagal.error;
        }
        if (!bentrok) break;
      }
      const { diisi, sudahTerisi, palsu, janggal, belumCocok } = hasil;
      const note = (palsu ? ` • ${palsu} absen Fake GPS/ditolak dilewati` : '')
        + (janggal ? ` • ${janggal} absen dilewati karena jam HP tidak wajar` : '')
        + (belumCocok.length ? ` • ${belumCocok.length} nama belum cocok: ${belumCocok.slice(0, 5).join(', ')}${belumCocok.length > 5 ? ', …' : ''}` : '');
      if (tersimpan && onRefresh) await onRefresh();
      if (bentrok) setErr(`${bentrok} karyawan belum tersimpan karena barisnya sedang diubah orang lain atau akun ini tidak punya izin ubah absensi. Coba sinkron lagi.`);
      else if (!diisi) setPesan(`Tidak ada absen baru untuk disinkronkan ke ${targetPeriode}. (${sudahTerisi} absen di sel yang sudah terisi)${note}`);
      else setPesan(`Sinkron selesai ke ${targetPeriode}: ${tersimpan} karyawan diperbarui, sel yang sudah terisi tidak ditimpa${note}`);
    } catch (e) {
      setErr(`Gagal sinkron: ${e.message || e}${tersimpan ? ` (${tersimpan} karyawan sudah tersimpan)` : ''}`);
    } finally {
      setSyncing(false);
    }
  };

  // Tombol ubah hanya untuk akun yang juga diakui database sebagai admin My REP.
  const canWrite = bolehTulis && aksesMyRep;

  const pendingDevices = devices.filter(d => String(d.status).toLowerCase() === 'pending').length;
  const fakeGpsCount = absensi.filter(r => r.is_mocked === true).length;

  const signingStats = useMemo(() => {
    const code = selectedDocCode || docs[0]?.code || '';
    const signedByEmp = new Map();
    acks.filter(a => a.policy_code === code).forEach(a => signedByEmp.set(a.employee_id, a.signed_at));
    const list = employees.map(e => ({
      ...e,
      signedAt: signedByEmp.get(e.id) || null
    }));
    const sudah = list.filter(x => x.signedAt);
    const belum = list.filter(x => !x.signedAt);
    return { code, list, sudah, belum };
  }, [selectedDocCode, docs, acks, employees]);

  return (
    <div className="page-content dash">
      <div className="dash-top">
        <div>
          <h1>My REP (Kontrol Aplikasi HP)</h1>
          <p className="subtle">Seluruh data dan pengaturan aplikasi mobile karyawan PT. Ryan Eka Pratama — Site PAMA - IMM.</p>
        </div>
        <button type="button" className="btn light" onClick={muat} disabled={loading}>
          {loading ? 'Memuat...' : 'Muat ulang semua'}
        </button>
      </div>

      <div className="dgrid ab-cards" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
        <button type="button" className="dcard" data-tone="gray" style={{ cursor: 'pointer', textAlign: 'left', width: '100%' }} onClick={() => { setTab('absensi'); setCari(''); }}>
          <b>{absensi.length}</b><span>Log Absensi HP</span>
        </button>
        <button type="button" className="dcard" data-tone={pendingDevices ? 'amber' : 'gray'} style={{ cursor: 'pointer', textAlign: 'left', width: '100%' }} onClick={() => { setTab('devices'); setCari(''); }}>
          <b>{pendingDevices}</b><span>HP Menunggu Approve</span>
        </button>
        <button type="button" className="dcard" data-tone={fakeGpsCount ? 'red' : 'gray'} style={{ cursor: 'pointer', textAlign: 'left', width: '100%' }} onClick={() => { setTab('absensi'); setFilterTgl('semua'); setCari('fake gps'); }}>
          <b>{fakeGpsCount}</b><span>Deteksi Fake GPS</span>
        </button>
        <button type="button" className="dcard" data-tone="green" style={{ cursor: 'pointer', textAlign: 'left', width: '100%' }} onClick={() => { setTab('signing'); setCari(''); }}>
          <b>{docs.filter(d => d.active).length}</b><span>Dokumen TTD Aktif</span>
        </button>
        <button type="button" className="dcard" data-tone="gray" style={{ cursor: 'pointer', textAlign: 'left', width: '100%' }} onClick={() => { setTab('ftw'); setCari(''); }}>
          <b>{ftw.length}</b><span>Laporan FTW</span>
        </button>
        <button type="button" className="dcard" data-tone="amber" style={{ cursor: 'pointer', textAlign: 'left', width: '100%' }} onClick={() => { setTab('sap'); setCari(''); }}>
          <b>{sap.length}</b><span>Laporan SAP</span>
        </button>
      </div>

      <section className="panel tr-panel" style={{ padding: '12px 14px 16px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 12 }}>
          <div className="seg-tabs" role="group" style={{ flexWrap: 'wrap' }}>
            {TABS.map(([id, label]) => (
              <button key={id} type="button" aria-pressed={tab === id} onClick={() => { setTab(id); setCari(''); }}>
                {label}
              </button>
            ))}
          </div>
          <input
            className="dash-search"
            value={cari}
            onChange={e => setCari(e.target.value)}
            placeholder="Cari nama, NIK, kode..."
            aria-label="Cari"
          />
        </div>

        {err && <div className="no-results" style={{ color: 'var(--alert)', textAlign: 'left', marginBottom: 10 }}>{err}</div>}
        {!aksesMyRep && <div className="no-results" style={{ color: 'var(--alert)', textAlign: 'left', marginBottom: 10 }}>Akun ini hanya bisa melihat datanya sendiri di My REP. Untuk melihat data semua karyawan, peran akun harus Admin di website, atau admin/she/hr/supervisor di data karyawan My REP.</div>}
        {pesan && <div className="subtle" style={{ color: '#166534', fontWeight: 600, marginBottom: 10 }}>{pesan}</div>}

        {loading && !employees.length && !absensi.length ? (
          <div className="loading-state"><div className="spinner" />Memuat data aplikasi My REP...</div>
        ) : tab === 'absensi' ? (
          <>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 10 }}>
              <div className="seg-tabs" role="group" aria-label="Filter tanggal">
                <button type="button" aria-pressed={filterTgl === 'semua'} onClick={() => setFilterTgl('semua')}>Semua</button>
                <button type="button" aria-pressed={filterTgl === 'hari'} onClick={() => setFilterTgl('hari')}>Hari Ini</button>
                <button type="button" aria-pressed={filterTgl === 'bulan'} onClick={() => setFilterTgl('bulan')}>Bulan Ini</button>
              </div>
              {canWrite && (
                <>
                  <select value={bulanLalu ? 'lalu' : 'ini'} disabled={syncing} onChange={e => setBulanLalu(e.target.value === 'lalu')} aria-label="Bulan yang disinkronkan">
                    <option value="ini">{bulanIniWita} (bulan ini)</option>
                    <option value="lalu">{periodeSebelum(bulanIniWita)} (bulan lalu)</option>
                  </select>
                  <button type="button" className="btn primary" disabled={syncing || loading || !employees.length} onClick={sinkronKeMatriks}>
                    {syncing ? 'Menyinkronkan...' : `Sinkron ke Matriks ${periodeSinkron}`}
                  </button>
                </>
              )}
              <button
                type="button"
                className="btn light"
                onClick={() => unduhCsv(
                  `absensi-myrep-${new Date().toISOString().slice(0, 10)}.csv`,
                  ['Waktu_WITA', 'NIK', 'Nama', 'Jabatan', 'Departemen', 'Jenis', 'Lokasi', 'Shift', 'Kode', 'Fake_GPS', 'Status'],
                  absensi.map(r => {
                    const e = getEmp(r.employee_id);
                    const iso = r.client_time || r.created_at;
                    const sh = tentukanShiftDanKode(e.jabatan || e.dept, iso);
                    return [fmtWaktu(iso), e.nik, e.nama, e.jabatan, e.dept, jenisAbsen(r).toUpperCase(), areaMap.get(r.area_id) || '', sh.shift, sh.kode, r.is_mocked ? 'YA' : 'TIDAK', r.status];
                  })
                )}
              >
                Unduh CSV Absensi
              </button>
            </div>
            <div className="tr-scroll">
              <table className="ttable">
                <thead><tr><th>Waktu (WITA)</th><th>NIK</th><th>Nama</th><th>Jenis</th><th>Lokasi</th><th>Shift</th><th>Status</th><th>GPS</th></tr></thead>
                <tbody>
                  {absensi.filter(r => {
                    const e = getEmp(r.employee_id);
                    return lolosFilterTgl(r.client_time || r.created_at) && match([e.nama, e.nik, jenisAbsen(r), areaMap.get(r.area_id), r.status, r.is_mocked ? 'fake gps' : '']);
                  }).map(r => {
                    const e = getEmp(r.employee_id);
                    const iso = r.client_time || r.created_at;
                    const sh = tentukanShiftDanKode(e.jabatan || e.dept, iso);
                    return (
                      <tr key={r.id}>
                        <td>{fmtWaktu(iso)}</td>
                        <td>{e.nik}</td>
                        <td><strong>{e.nama}</strong></td>
                        <td><Badge text={jenisAbsen(r).toUpperCase()} tone={jenisAbsen(r)} /></td>
                        <td>{areaMap.get(r.area_id) || '—'}</td>
                        <td>{sh.shift} ({sh.kode})</td>
                        <td>{r.is_mocked ? <Badge text="Fake GPS" tone="flagged" /> : <Badge text={r.status || 'accepted'} tone={absenPalsu(r) ? 'flagged' : 'accepted'} />}</td>
                        <td>{r.latitude != null ? `${Number(r.latitude).toFixed(5)}, ${Number(r.longitude).toFixed(5)}` : '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {!absensi.length && <div className="no-results">Belum ada log absensi dari aplikasi My REP.</div>}
            {belumInHariIni.length > 0 && (
              <div style={{ marginTop: 10, padding: '8px 12px', borderRadius: 10, background: '#fff7ed', border: '1px solid #fed7aa', fontSize: 12.5, color: '#9a3412' }}>
                <strong>Belum Presence In hari ini ({belumInHariIni.length}):</strong>{' '}
                {belumInHariIni.slice(0, 12).map(e => e.full_name).join(', ')}{belumInHariIni.length > 12 ? ` (+${belumInHariIni.length - 12} lainnya)` : ''}
              </div>
            )}
            </div>
          </>
        ) : tab === 'devices' ? (
          <div className="tr-scroll">
            <table className="ttable">
              <thead><tr><th>Didaftarkan</th><th>NIK</th><th>Nama</th><th>Label HP</th><th>Platform</th><th>Status</th>{canWrite && <th>Aksi</th>}</tr></thead>
              <tbody>
                {devices.filter(d => {
                  const e = getEmp(d.employee_id);
                  return match([e.nama, e.nik, d.label, d.status]);
                }).map(d => {
                  const e = getEmp(d.employee_id);
                  const st = String(d.status || '').toLowerCase();
                  return (
                    <tr key={d.id}>
                      <td>{fmtWaktu(d.created_at)}</td>
                      <td>{e.nik}</td>
                      <td><strong>{e.nama}</strong></td>
                      <td>{d.label || '—'}</td>
                      <td>{d.platform || 'android'}</td>
                      <td><Badge text={d.status} tone={st} /></td>
                      {canWrite && (
                        <td style={{ display: 'flex', gap: 6, whiteSpace: 'nowrap' }}>
                          {st !== 'approved' && <button type="button" className="btn primary" disabled={busyId === d.id} onClick={() => ubahDevice(d, 'approved')}>Setujui</button>}
                          {st !== 'revoked' && <button type="button" className="btn light" disabled={busyId === d.id} onClick={() => ubahDevice(d, 'revoked')}>Cabut</button>}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!devices.length && <div className="no-results">Belum ada perangkat HP terdaftar.</div>}
          </div>
        ) : tab === 'signing' ? (
          <div style={{ display: 'grid', gap: 16 }}>
            {canWrite && (
              <form onSubmit={tambahDokumen} style={{ display: 'grid', gap: 8, padding: 14, borderRadius: 12, border: '1px solid var(--border, #e5e7eb)' }}>
                <strong>Tambah Dokumen / Materi Tanda Tangan Baru</strong>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 8 }}>
                  <input className="dash-search" style={{ width: '100%' }} placeholder="Kode unik (mis: PAKTA_INTEGRITAS_2026)" value={docCode} onChange={e => setDocCode(e.target.value)} />
                  <input className="dash-search" style={{ width: '100%' }} placeholder="Judul Dokumen" value={docTitle} onChange={e => setDocTitle(e.target.value)} />
                  <input className="dash-search" style={{ width: '100%' }} placeholder="Link PDF / Google Drive (opsional)" value={docUrl} onChange={e => setDocUrl(e.target.value)} />
                </div>
                <input className="dash-search" style={{ width: '100%' }} placeholder="Ringkasan / isi singkat dokumen (opsional)" value={docDesc} onChange={e => setDocDesc(e.target.value)} />
                <div>
                  <button type="submit" className="btn primary" disabled={busyId === 'add-doc'}>
                    {busyId === 'add-doc' ? 'Menyimpan...' : 'Tambah ke Aplikasi My REP'}
                  </button>
                </div>
              </form>
            )}

            <div className="tr-scroll">
              <table className="ttable">
                <thead><tr><th>Kode</th><th>Judul Dokumen</th><th>Status</th><th>Tanda Tangan</th>{canWrite && <th>Aksi</th>}</tr></thead>
                <tbody>
                  {docs.map(d => {
                    const cnt = acks.filter(a => a.policy_code === d.code).length;
                    return (
                      <tr key={d.id} style={selectedDocCode === d.code ? { background: 'rgba(6,68,125,0.06)' } : undefined}>
                        <td><code>{d.code}</code></td>
                        <td><strong>{d.title}</strong></td>
                        <td><Badge text={d.active ? 'Aktif' : 'Nonaktif'} tone={d.active ? 'aktif' : 'nonaktif'} /></td>
                        <td>{cnt} / {employees.length} orang</td>
                        {canWrite && (
                          <td style={{ display: 'flex', gap: 6, whiteSpace: 'nowrap' }}>
                            <button type="button" className="btn light" onClick={() => setSelectedDocCode(d.code)}>Lihat Rekap</button>
                            <button type="button" className="btn light" disabled={busyId === d.id} onClick={() => toggleDokumen(d)}>{d.active ? 'Nonaktifkan' : 'Aktifkan'}</button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {!docs.length && <div className="no-results">Belum ada dokumen tanda tangan.</div>}
            </div>

            {signingStats.code && (
              <div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 8 }}>
                  <strong>Rekap TTD: {signingStats.code}</strong>
                  <Badge text={`Sudah: ${signingStats.sudah.length}`} tone="accepted" />
                  <Badge text={`Belum: ${signingStats.belum.length}`} tone="pending" />
                  <button
                    type="button"
                    className="btn light"
                    onClick={() => unduhCsv(
                      `rekap-ttd-${signingStats.code}.csv`,
                      ['Kode_Dokumen', 'NIK', 'Nama', 'Departemen', 'Status', 'Waktu_TTD'],
                      signingStats.list.map(e => [
                        signingStats.code,
                        e.employee_no,
                        e.full_name,
                        e.department,
                        e.signedAt ? 'SUDAH' : 'BELUM',
                        e.signedAt ? fmtWaktu(e.signedAt) : ''
                      ])
                    )}
                  >
                    Unduh CSV Rekap TTD
                  </button>
                </div>
                <div className="tr-scroll">
                  <table className="ttable">
                    <thead><tr><th>NIK</th><th>Nama</th><th>Departemen</th><th>Status</th><th>Waktu TTD</th></tr></thead>
                    <tbody>
                      {signingStats.list.filter(e => match([e.full_name, e.employee_no, e.department])).map(e => (
                        <tr key={e.id}>
                          <td>{e.employee_no}</td>
                          <td><strong>{e.full_name}</strong></td>
                          <td>{e.department}</td>
                          <td><Badge text={e.signedAt ? 'SUDAH' : 'BELUM'} tone={e.signedAt ? 'accepted' : 'pending'} /></td>
                          <td>{e.signedAt ? fmtWaktu(e.signedAt) : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        ) : tab === 'ftw' ? (
          <>
            <div style={{ marginBottom: 8 }}>
              <button
                type="button"
                className="btn light"
                onClick={() => unduhCsv(
                  `ftw-myrep-${new Date().toISOString().slice(0, 10)}.csv`,
                  ['Waktu', 'NIK', 'Nama', 'Unit', 'Shift', 'Tidur_12j', 'Tidur_36j', 'Jam_Bangun', 'Obat_Kantuk', 'Ada_Masalah'],
                  ftw.map(r => {
                    const e = getEmp(r.employee_id);
                    return [fmtWaktu(r.submitted_at), e.nik, e.nama, r.unit, `${r.shift_pattern}/${r.shift_no}`, r.sleep_12h, r.sleep_36h, r.wake_time, r.drowsy_meds ? 'YA' : 'TIDAK', r.has_problem ? 'YA' : 'TIDAK'];
                  })
                )}
              >
                Unduh CSV FTW
              </button>
            </div>
            <div className="tr-scroll">
              <table className="ttable">
                <thead><tr><th>Waktu</th><th>NIK</th><th>Nama</th><th>Unit</th><th>12j / 36j</th><th>Bangun</th><th>Obat</th><th>Masalah</th></tr></thead>
                <tbody>
                  {ftw.filter(r => match([getEmp(r.employee_id).nama, getEmp(r.employee_id).nik, r.unit])).map(r => {
                    const e = getEmp(r.employee_id);
                    return (
                      <tr key={r.id}>
                        <td>{fmtWaktu(r.submitted_at)}</td>
                        <td>{e.nik}</td>
                        <td><strong>{e.nama}</strong></td>
                        <td>{r.unit || '—'}</td>
                        <td>{r.sleep_12h} / {r.sleep_36h}</td>
                        <td>{r.wake_time || '—'}</td>
                        <td><Badge text={r.drowsy_meds ? 'IYA' : 'TIDAK'} tone={r.drowsy_meds ? 'flagged' : 'accepted'} /></td>
                        <td><Badge text={r.has_problem ? 'IYA' : 'TIDAK'} tone={r.has_problem ? 'flagged' : 'accepted'} /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {!ftw.length && <div className="no-results">Belum ada data FTW.</div>}
            {belumFtwHariIni.length > 0 && (
              <div style={{ marginTop: 10, padding: '8px 12px', borderRadius: 10, background: '#fff7ed', border: '1px solid #fed7aa', fontSize: 12.5, color: '#9a3412' }}>
                <strong>Belum isi FTW hari ini ({belumFtwHariIni.length}):</strong>{' '}
                {belumFtwHariIni.slice(0, 12).map(e => e.full_name).join(', ')}{belumFtwHariIni.length > 12 ? ` (+${belumFtwHariIni.length - 12} lainnya)` : ''}
              </div>
            )}
            </div>
          </>
        ) : tab === 'p2h' ? (
          <div className="tr-scroll">
            <table className="ttable">
              <thead><tr><th>Waktu</th><th>Nama</th><th>Unit</th><th>Status</th><th>Catatan</th></tr></thead>
              <tbody>
                {p2h.filter(r => match([getEmp(r.employee_id).nama, r.unit_code, r.unit_type, r.condition_status])).map(r => (
                  <tr key={r.id}>
                    <td>{fmtWaktu(r.created_at)}</td>
                    <td><strong>{getEmp(r.employee_id).nama}</strong></td>
                    <td>{[r.unit_code, r.unit_type].filter(Boolean).join(' • ') || '—'}</td>
                    <td><Badge text={String(r.condition_status || '—').replace(/_/g, ' ')} tone={String(r.condition_status).toUpperCase() === 'LAYAK' ? 'accepted' : 'flagged'} /></td>
                    <td>{r.notes || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!p2h.length && <div className="no-results">Belum ada laporan P2H.</div>}
          </div>
        ) : tab === 'sap' ? (
          <div className="tr-scroll">
            <table className="ttable">
              <thead><tr><th>Waktu</th><th>Pelapor</th><th>Kategori / Lokasi</th><th>Status</th>{canWrite && <th>Ubah Status</th>}</tr></thead>
              <tbody>
                {sap.filter(r => match([getEmp(r.employee_id).nama, r.category, r.location, r.status])).map(r => (
                  <tr key={r.id}>
                    <td>{fmtWaktu(r.submitted_at || r.created_at)}</td>
                    <td><strong>{getEmp(r.employee_id).nama}</strong></td>
                    <td>{[r.category, r.location].filter(Boolean).join(' • ') || '—'}</td>
                    <td><Badge text={String(r.status || 'OPEN').toUpperCase()} tone={r.status || 'open'} /></td>
                    {canWrite && (
                      <td>
                        <select value={String(r.status || 'OPEN').toUpperCase()} disabled={busyId === r.id} onChange={e => ubahStatusSap(r, e.target.value)}>
                          <option value="OPEN">OPEN</option>
                          <option value="PROGRESS">PROGRESS</option>
                          <option value="CLOSED">CLOSED</option>
                        </select>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
            {!sap.length && <div className="no-results">Belum ada laporan SAP / Hazard.</div>}
          </div>
        ) : tab === 'meeting' ? (
          <div style={{ display: 'grid', gap: 14 }}>
            <div className="tr-scroll">
              <table className="ttable">
                <thead><tr><th>Judul Meeting</th><th>Tanggal</th><th>Lokasi</th><th>Hadir</th></tr></thead>
                <tbody>
                  {meetings.map(m => (
                    <tr key={m.id}>
                      <td><strong>{m.title || m.name || '—'}</strong></td>
                      <td>{fmtWaktu(m.start_time || m.created_at)}</td>
                      <td>{m.site_name || '—'}</td>
                      <td>{meetAtt.filter(a => a.meeting_id === m.id).length} orang</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!meetings.length && <div className="no-results">Belum ada data meeting.</div>}
            </div>
          </div>
        ) : tab === 'kesehatan' ? (
          <div style={{ display: 'grid', gap: 14 }}>
            <strong>Riwayat Kesehatan ({health.length}) • Car Pooling ({carpool.length}) • Breakdown ({breakdown.length})</strong>
            <div className="tr-scroll">
              <table className="ttable">
                <thead><tr><th>Jenis</th><th>Waktu</th><th>Karyawan</th><th>Detail</th></tr></thead>
                <tbody>
                  {health.slice(0, 30).map(r => (
                    <tr key={`h-${r.id}`}><td>Kesehatan</td><td>{fmtWaktu(r.created_at)}</td><td>{getEmp(r.employee_id).nama}</td><td>{r.notes || (r.has_symptoms || r.chest_pain || r.shortness_of_breath || r.heartburn || r.cold_sweat ? 'Ada keluhan' : 'Tidak ada keluhan')}</td></tr>
                  ))}
                  {carpool.slice(0, 30).map(r => (
                    <tr key={`c-${r.id}`}><td>Transman</td><td>{fmtWaktu(r.created_at)}</td><td>{getEmp(r.employee_id).nama}</td><td>{[r.pickup_location, r.destination].filter(Boolean).join(' → ') || '—'}</td></tr>
                  ))}
                  {breakdown.slice(0, 30).map(r => (
                    <tr key={`b-${r.id}`}><td>Breakdown</td><td>{fmtWaktu(r.created_at)}</td><td>{getEmp(r.employee_id).nama}</td><td>{[r.hull_no, r.damage_desc].filter(Boolean).join(' • ') || '—'}</td></tr>
                  ))}
                </tbody>
              </table>
              {!health.length && !carpool.length && !breakdown.length && <div className="no-results">Belum ada data kesehatan, car pooling, atau breakdown.</div>}
            </div>
          </div>
        ) : tab === 'desk' ? (
          <div className="tr-scroll">
            <table className="ttable">
              <thead><tr><th>Jenis</th><th>Waktu</th><th>Karyawan</th><th>Pesan / Judul</th></tr></thead>
              <tbody>
                {tickets.map(r => (
                  <tr key={`t-${r.id}`}><td>Service Desk</td><td>{fmtWaktu(r.created_at)}</td><td>{getEmp(r.employee_id).nama}</td><td>{r.title || r.subject || r.description || '—'}</td></tr>
                ))}
                {feedbacks.map(r => (
                  <tr key={`f-${r.id}`}><td>Masukan</td><td>{fmtWaktu(r.created_at)}</td><td>{getEmp(r.employee_id).nama}</td><td>{r.message || r.content || '—'}</td></tr>
                ))}
              </tbody>
            </table>
            {!tickets.length && !feedbacks.length && <div className="no-results">Belum ada tiket Service Desk atau masukan.</div>}
          </div>
        ) : tab === 'areas' ? (
          <div className="tr-scroll">
            <table className="ttable">
              <thead><tr><th>Kode</th><th>Nama Lokasi</th><th>Status</th>{canWrite && <th>Aksi</th>}</tr></thead>
              <tbody>
                {areas.filter(a => match([a.code, a.name])).map(a => (
                  <tr key={a.id}>
                    <td><code>{a.code}</code></td>
                    <td><strong>{a.name}</strong></td>
                    <td><Badge text={a.active ? 'Aktif' : 'Nonaktif'} tone={a.active ? 'aktif' : 'nonaktif'} /></td>
                    {canWrite && (
                      <td style={{ display: 'flex', gap: 6 }}>
                        <button type="button" className="btn light" disabled={busyId === a.id} onClick={() => toggleArea(a)}>{a.active ? 'Nonaktifkan' : 'Aktifkan'}</button>
                        <button type="button" className="btn light" disabled={busyId === a.id} onClick={() => hapusArea(a)}>Hapus</button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
            {!areas.length && <div className="no-results">Belum ada lokasi absen.</div>}
          </div>
        ) : (
          <div className="tr-scroll">
            <table className="ttable">
              <thead><tr><th>NRP / NIK</th><th>Nama</th><th>Jabatan</th><th>Departemen</th><th>Role</th><th>Status</th></tr></thead>
              <tbody>
                {employees.filter(e => match([e.employee_no, e.full_name, jabatanEmp(e), e.department, e.role])).map(e => (
                  <tr key={e.id}>
                    <td>{e.employee_no}</td>
                    <td><strong>{e.full_name}</strong></td>
                    <td>{jabatanEmp(e) || '—'}</td>
                    <td>{e.department}</td>
                    <td>{e.role}</td>
                    <td><Badge text={e.active ? 'Aktif' : 'Nonaktif'} tone={e.active ? 'aktif' : 'nonaktif'} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!employees.length && <div className="no-results">Belum ada karyawan terdaftar di aplikasi My REP.</div>}
          </div>
        )}
      </section>
    </div>
  );
}
