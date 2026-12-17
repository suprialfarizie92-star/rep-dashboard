import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from './supabase.js';
import { saveMany } from './LaporanShe.jsx';
import { MOD_ABSENSI } from './absensi.js';

const WITA_TZ = 'Asia/Makassar';

const getWitaParts = iso => {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: WITA_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    weekday: 'short'
  });
  const parts = {};
  fmt.formatToParts(d).forEach(p => {
    parts[p.type] = p.value;
  });
  const hour = Number(parts.hour === '24' ? '0' : parts.hour);
  const minute = Number(parts.minute || 0);
  const tanggal = `${parts.year}-${parts.month}-${parts.day}`;
  const periode = `${parts.year}-${parts.month}`;
  const hari = Number(parts.day);
  return { tanggal, periode, hari, hour, minute, weekday: parts.weekday, date: d };
};

/**
 * Klasifikasi jam shift PT. REP (WITA) -> kode matriks ATR ('W' atau 'M'):
 * - Operator (3 shift): 07-15 (W), 15-23 (W), 23-07 (M); khusus Jumat: 07-19 (W), 19-07 (M)
 * - Staff office & admin: 07-18 (W)
 * - GL & non-shift: 06-18 (W), 18-06 (M)
 * - Selain operator: 07-18 (W), 19-07 (M)
 */
export function tentukanShiftDanKode(jabatan, iso) {
  const p = getWitaParts(iso);
  if (!p) return { kode: 'W', shift: '—', periode: '', hari: 0, tanggal: '' };
  const j = String(jabatan || '').toLowerCase();
  const h = p.hour + p.minute / 60;
  const isJumat = p.weekday === 'Fri';

  const isOperator = j.includes('operator');
  const isGlOrNonShift = /\bgl\b/.test(j) || j.includes('group leader') || j.includes('nonshift') || j.includes('non-shift') || j.includes('non shift');
  const isStaffOffice = ['staff', 'office', 'admin', 'adm ', 'planner', 'hr ', 'she ', 'logistic', 'logistik'].some(k => j.includes(k)) || j === 'hr' || j === 'she' || j === 'adm';

  let kode = 'W';
  let shift = 'Siang';

  if (isOperator) {
    if (isJumat) {
      if (h >= 5 && h < 17) {
        kode = 'W';
        shift = 'Op Jumat S1 (07–19)';
      } else {
        kode = 'M';
        shift = 'Op Jumat S2 (19–07)';
      }
    } else {
      if (h >= 5 && h < 13) {
        kode = 'W';
        shift = 'Op S1 (07–15)';
      } else if (h >= 13 && h < 21) {
        kode = 'W';
        shift = 'Op S2 (15–23)';
      } else {
        kode = 'M';
        shift = 'Op S3 (23–07)';
      }
    }
  } else if (isStaffOffice) {
    kode = 'W';
    shift = 'Staff/Admin (07–18)';
  } else if (isGlOrNonShift) {
    if (h >= 4 && h < 16) {
      kode = 'W';
      shift = 'GL/Non-Shift (06–18)';
    } else {
      kode = 'M';
      shift = 'GL/Non-Shift (18–06)';
    }
  } else {
    if (h >= 5 && h < 17) {
      kode = 'W';
      shift = 'Non-Op Siang (07–18)';
    } else {
      kode = 'M';
      shift = 'Non-Op Malam (19–07)';
    }
  }

  return { kode, shift, periode: p.periode, hari: p.hari, tanggal: p.tanggal };
}

const normNama = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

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

const BADGE_STYLE = {
  approved: { background: '#dcfce7', color: '#166534' },
  pending: { background: '#fef3c7', color: '#92400e' },
  revoked: { background: '#fee2e2', color: '#991b1b' },
  clock_in: { background: '#dbeafe', color: '#1e40af' },
  clock_out: { background: '#f3e8ff', color: '#6b21a8' },
  w: { background: '#e0f2fe', color: '#0369a1' },
  m: { background: '#ede9fe', color: '#5b21b6' },
  closed: { background: '#dcfce7', color: '#166534' },
  open: { background: '#fee2e2', color: '#991b1b' },
  progress: { background: '#fef3c7', color: '#92400e' }
};

function Badge({ text, tone }) {
  const s = BADGE_STYLE[String(tone || text || '').toLowerCase()] || { background: '#e5e7eb', color: '#374151' };
  return (
    <span style={{ ...s, padding: '2px 8px', borderRadius: 999, fontSize: 12, fontWeight: 600, display: 'inline-block' }}>
      {text || '—'}
    </span>
  );
}

export default function MyRepMobile({ canWrite, orang = [], periode = '', onRefresh }) {
  const [sub, setSub] = useState('absensi'); // absensi | devices | ftw | p2h_sap
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [err, setErr] = useState('');
  const [pesan, setPesan] = useState('');
  const [cari, setCari] = useState('');
  const [busyId, setBusyId] = useState(null);

  const [empMap, setEmpMap] = useState(() => new Map());
  const [absensi, setAbsensi] = useState([]);
  const [devices, setDevices] = useState([]);
  const [ftw, setFtw] = useState([]);
  const [p2h, setP2h] = useState([]);
  const [sap, setSap] = useState([]);

  const muat = useCallback(async () => {
    setLoading(true);
    setErr('');
    try {
      const [eRes, aRes, dRes, fRes, pRes, sRes] = await Promise.all([
        supabase.from('employees').select('id, employee_no, full_name, department, role'),
        supabase.from('attendance_events').select('*').order('created_at', { ascending: false }).limit(500),
        supabase.from('devices').select('*').order('created_at', { ascending: false }),
        supabase.from('ftw_submissions').select('*').order('submitted_at', { ascending: false }).limit(100),
        supabase.from('p2h_reports').select('*').order('created_at', { ascending: false }).limit(100),
        supabase.from('sap_reports').select('*').order('submitted_at', { ascending: false }).limit(100)
      ]);

      const firstErr = [eRes, aRes, dRes, fRes, pRes, sRes].find(r => r.error)?.error;
      if (firstErr) {
        setErr(`Gagal memuat data My REP: ${firstErr.message}`);
      }

      const map = new Map();
      (eRes.data || []).forEach(emp => map.set(emp.id, emp));
      setEmpMap(map);
      setAbsensi(aRes.data || []);
      setDevices(dRes.data || []);
      setFtw(fRes.data || []);
      setP2h(pRes.data || []);
      setSap(sRes.data || []);
    } catch (e) {
      setErr(`Koneksi gagal: ${e.message || e}`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    muat();
  }, [muat]);

  const namaEmp = useCallback(id => {
    const e = empMap.get(id);
    if (!e) return { nama: id ? String(id).slice(0, 8) : '—', nik: '—', dept: '—', role: '' };
    return {
      nama: e.full_name || '—',
      nik: e.employee_no || '—',
      dept: e.department || '—',
      role: e.role || ''
    };
  }, [empMap]);

  // Peta karyawan matriks Absensi Harian untuk lookup cepat jabatan & baris
  const matriksLookup = useMemo(() => {
    const byNik = new Map();
    const byNama = new Map();
    (orang || []).forEach(o => {
      if (o.amodi) byNik.set(String(o.amodi).trim().toLowerCase(), o);
      if (o.nama) byNama.set(normNama(o.nama), o);
    });
    return { byNik, byNama };
  }, [orang]);

  const cariDiMatriks = useCallback(emp => {
    if (emp.nik && emp.nik !== '—') {
      const m = matriksLookup.byNik.get(String(emp.nik).trim().toLowerCase());
      if (m) return m;
    }
    if (emp.nama && emp.nama !== '—') {
      const m = matriksLookup.byNama.get(normNama(emp.nama));
      if (m) return m;
    }
    return null;
  }, [matriksLookup]);

  const q = cari.trim().toLowerCase();

  const absFiltered = useMemo(() => {
    if (!q) return absensi;
    return absensi.filter(r => {
      const emp = namaEmp(r.employee_id);
      return [emp.nama, emp.nik, emp.dept, r.event_type, r.status, r.area_name]
        .filter(Boolean)
        .some(v => String(v).toLowerCase().includes(q));
    });
  }, [absensi, q, namaEmp]);

  const devFiltered = useMemo(() => {
    if (!q) return devices;
    return devices.filter(r => {
      const emp = namaEmp(r.employee_id);
      return [emp.nama, emp.nik, r.label, r.platform, r.status]
        .filter(Boolean)
        .some(v => String(v).toLowerCase().includes(q));
    });
  }, [devices, q, namaEmp]);

  const ftwFiltered = useMemo(() => {
    if (!q) return ftw;
    return ftw.filter(r => {
      const emp = namaEmp(r.employee_id);
      return [emp.nama, emp.nik, r.status, r.result, r.fit_status]
        .filter(Boolean)
        .some(v => String(v).toLowerCase().includes(q));
    });
  }, [ftw, q, namaEmp]);

  const sinkronKeMatriks = async () => {
    if (!periode || !orang.length) {
      setErr('Pilih atau buat periode bulan di menu Absensi Harian terlebih dahulu.');
      return;
    }
    setSyncing(true);
    setErr('');
    setPesan('');
    try {
      const perBaris = new Map(); // row_index -> { row_index, data }
      let diisi = 0;
      let sudahTerisi = 0;
      const belumCocok = new Set();

      // Proses dari yang paling lama ke terbaru agar jam masuk pertama jadi patokan shift
      const urut = [...absensi].sort(
        (a, b) => new Date(a.recorded_at || a.created_at) - new Date(b.recorded_at || b.created_at)
      );

      urut.forEach(r => {
        const jenis = String(r.event_type || r.type || r.kind || '').toLowerCase();
        // Lewati absen pulang jika ada penanda clock_out / out / pulang
        if (jenis.includes('out') || jenis.includes('pulang')) return;

        const iso = r.recorded_at || r.created_at;
        const p = getWitaParts(iso);
        if (!p || p.periode !== periode) return;

        const emp = namaEmp(r.employee_id);
        const o = cariDiMatriks(emp);
        if (!o) {
          belumCocok.add(emp.nama);
          return;
        }

        const keyHari = String(p.hari);
        const draft = perBaris.get(o.id)?.data || { ...o.d };
        if (draft[keyHari] && String(draft[keyHari]).trim() !== '') {
          sudahTerisi += 1;
          return;
        }

        const { kode } = tentukanShiftDanKode(o.jabatan || emp.dept, iso);
        draft[keyHari] = kode;
        perBaris.set(o.id, { row_index: o.id, data: draft });
        diisi += 1;
      });

      const updates = [...perBaris.values()];
      if (!updates.length) {
        const noteCocok = belumCocok.size ? ` (${belumCocok.size} nama belum cocok di matriks).` : '';
        setPesan(`Tidak ada absen baru untuk disinkronkan ke ${periode}. ${sudahTerisi} sel sudah terisi sebelumnya${noteCocok}`);
        return;
      }

      await saveMany(MOD_ABSENSI, updates);
      if (onRefresh) await onRefresh();
      const noteCocok = belumCocok.size
        ? ` • ${belumCocok.size} nama belum cocok: ${[...belumCocok].slice(0, 5).join(', ')}${belumCocok.size > 5 ? '...' : ''}`
        : '';
      setPesan(`Sinkron selesai ke ${periode}: ${diisi} sel kosong diisi otomatis (W/M), ${sudahTerisi} sel manual tidak ditimpa${noteCocok}.`);
    } catch (e) {
      setErr(`Gagal sinkron ke matriks: ${e.message || e}`);
    } finally {
      setSyncing(false);
    }
  };

  const ubahStatusDevice = async (row, statusBaru) => {
    setBusyId(row.id);
    setPesan('');
    setErr('');
    try {
      const { error } = await supabase.from('devices').update({ status: statusBaru }).eq('id', row.id);
      if (error) throw error;
      setDevices(prev => prev.map(d => (d.id === row.id ? { ...d, status: statusBaru } : d)));
      setPesan(`Status perangkat "${row.label || 'HP'}" diubah menjadi ${statusBaru}.`);
    } catch (e) {
      setErr(`Gagal mengubah status perangkat: ${e.message || e}`);
    } finally {
      setBusyId(null);
    }
  };

  const unduhCsvAbsensi = () => {
    const header = ['Tanggal', 'Waktu_WITA', 'NIK', 'Nama', 'Jabatan', 'Departemen', 'Jenis', 'Shift_Otomatis', 'Kode_ATR', 'Latitude', 'Longitude', 'Akurasi_m'];
    const lines = [header.join(';')];
    absFiltered.forEach(r => {
      const emp = namaEmp(r.employee_id);
      const o = cariDiMatriks(emp);
      const jabatan = o?.jabatan || emp.dept || '';
      const iso = r.recorded_at || r.created_at;
      const sh = tentukanShiftDanKode(jabatan, iso);
      const jenis = r.event_type || r.type || r.kind || '';
      const cols = [sh.tanggal, fmtWaktu(iso), emp.nik, emp.nama, jabatan, emp.dept, jenis, sh.shift, sh.kode, r.lat ?? r.latitude ?? '', r.lng ?? r.longitude ?? '', r.accuracy_m ?? r.accuracy ?? ''];
      lines.push(cols.map(v => `"${String(v).replace(/"/g, '""')}"`).join(';'));
    });
    const blob = new Blob([`\uFEFF${lines.join('\n')}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rekap-absensi-myrep-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const pendingDevices = devices.filter(d => String(d.status).toLowerCase() === 'pending').length;

  return (
    <div style={{ padding: '12px 14px 16px' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 12 }}>
        <div className="seg-tabs" role="group" aria-label="Menu My REP">
          <button type="button" aria-pressed={sub === 'absensi'} onClick={() => setSub('absensi')}>
            Absensi HP ({absensi.length})
          </button>
          <button type="button" aria-pressed={sub === 'devices'} onClick={() => setSub('devices')}>
            Perangkat HP{pendingDevices ? ` • ${pendingDevices} pending` : ` (${devices.length})`}
          </button>
          <button type="button" aria-pressed={sub === 'ftw'} onClick={() => setSub('ftw')}>
            FTW ({ftw.length})
          </button>
          <button type="button" aria-pressed={sub === 'p2h_sap'} onClick={() => setSub('p2h_sap')}>
            P2H ({p2h.length}) &amp; SAP ({sap.length})
          </button>
        </div>

        <input
          className="dash-search"
          value={cari}
          onChange={e => setCari(e.target.value)}
          placeholder="Cari nama, NIK, atau perangkat..."
          aria-label="Cari data My REP"
        />
        <button type="button" className="btn light" onClick={muat} disabled={loading}>
          {loading ? 'Memuat...' : 'Muat ulang'}
        </button>
        {sub === 'absensi' && absFiltered.length > 0 && (
          <button type="button" className="btn light" onClick={unduhCsvAbsensi}>
            Unduh CSV
          </button>
        )}
        {sub === 'absensi' && canWrite && periode && (
          <button type="button" className="btn primary" onClick={sinkronKeMatriks} disabled={syncing || !absensi.length}>
            {syncing ? 'Menyinkronkan...' : `Sinkron ke Matriks ${periode}`}
          </button>
        )}
      </div>

      {err && (
        <div className="no-results" style={{ color: 'var(--alert)', marginBottom: 10, textAlign: 'left' }}>
          {err}
        </div>
      )}
      {pesan && (
        <div className="subtle" style={{ color: '#166534', marginBottom: 10, fontWeight: 600 }}>
          {pesan}
        </div>
      )}

      {loading && !absensi.length && !devices.length ? (
        <div className="loading-state"><div className="spinner" />Memuat data aplikasi My REP...</div>
      ) : sub === 'absensi' ? (
        <div className="tr-scroll">
          <table className="ttable">
            <thead>
              <tr>
                <th>Waktu (WITA)</th>
                <th>NIK</th>
                <th>Nama</th>
                <th>Jabatan</th>
                <th>Jenis</th>
                <th>Shift Otomatis</th>
                <th>Kode</th>
                <th>Koordinat GPS</th>
              </tr>
            </thead>
            <tbody>
              {absFiltered.map(r => {
                const emp = namaEmp(r.employee_id);
                const o = cariDiMatriks(emp);
                const jabatan = o?.jabatan || emp.dept || '—';
                const iso = r.recorded_at || r.created_at;
                const sh = tentukanShiftDanKode(jabatan, iso);
                const jenis = r.event_type || r.type || r.kind || 'absen';
                const lat = r.lat ?? r.latitude;
                const lng = r.lng ?? r.longitude;
                return (
                  <tr key={r.id}>
                    <td>{fmtWaktu(iso)}</td>
                    <td>{emp.nik}</td>
                    <td><strong>{emp.nama}</strong></td>
                    <td>{jabatan}</td>
                    <td><Badge text={String(jenis).replace(/_/g, ' ')} tone={String(jenis).toLowerCase()} /></td>
                    <td>{sh.shift}</td>
                    <td><Badge text={sh.kode} tone={sh.kode} /></td>
                    <td>
                      {lat !== undefined && lng !== undefined && lat !== null && lng !== null
                        ? `${Number(lat).toFixed(5)}, ${Number(lng).toFixed(5)}`
                        : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!absFiltered.length && (
            <div className="no-results">Belum ada log absensi dari aplikasi My REP.</div>
          )}
        </div>
      ) : sub === 'devices' ? (
        <div className="tr-scroll">
          <table className="ttable">
            <thead>
              <tr>
                <th>Didaftarkan</th>
                <th>NIK</th>
                <th>Nama</th>
                <th>Label Perangkat</th>
                <th>Platform</th>
                <th>Status</th>
                {canWrite && <th>Aksi</th>}
              </tr>
            </thead>
            <tbody>
              {devFiltered.map(d => {
                const emp = namaEmp(d.employee_id);
                const st = String(d.status || '').toLowerCase();
                return (
                  <tr key={d.id}>
                    <td>{fmtWaktu(d.created_at)}</td>
                    <td>{emp.nik}</td>
                    <td><strong>{emp.nama}</strong></td>
                    <td>{d.label || '—'}</td>
                    <td>{d.platform || 'android'}</td>
                    <td><Badge text={d.status} tone={st} /></td>
                    {canWrite && (
                      <td style={{ whiteSpace: 'nowrap', display: 'flex', gap: 6 }}>
                        {st !== 'approved' && (
                          <button
                            type="button"
                            className="btn primary"
                            disabled={busyId === d.id}
                            onClick={() => ubahStatusDevice(d, 'approved')}
                          >
                            Setujui
                          </button>
                        )}
                        {st !== 'revoked' && (
                          <button
                            type="button"
                            className="btn light"
                            disabled={busyId === d.id}
                            onClick={() => ubahStatusDevice(d, 'revoked')}
                          >
                            Cabut
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!devFiltered.length && (
            <div className="no-results">Belum ada perangkat HP yang terdaftar.</div>
          )}
        </div>
      ) : sub === 'ftw' ? (
        <div className="tr-scroll">
          <table className="ttable">
            <thead>
              <tr>
                <th>Waktu (WITA)</th>
                <th>NIK</th>
                <th>Nama</th>
                <th>Status Fit</th>
                <th>Catatan</th>
              </tr>
            </thead>
            <tbody>
              {ftwFiltered.map(r => {
                const emp = namaEmp(r.employee_id);
                const st = r.status || r.fit_status || r.result || 'terkirim';
                return (
                  <tr key={r.id}>
                    <td>{fmtWaktu(r.submitted_at || r.created_at)}</td>
                    <td>{emp.nik}</td>
                    <td><strong>{emp.nama}</strong></td>
                    <td><Badge text={st} tone={String(st).toLowerCase()} /></td>
                    <td>{r.notes || r.remarks || r.summary || '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!ftwFiltered.length && (
            <div className="no-results">Belum ada data Fit To Work (FTW) dari My REP.</div>
          )}
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 16 }}>
          <div>
            <h3 style={{ margin: '0 0 8px' }}>P2H Unit Terbaru ({p2h.length})</h3>
            <div className="tr-scroll">
              <table className="ttable">
                <thead>
                  <tr>
                    <th>Waktu (WITA)</th>
                    <th>Nama</th>
                    <th>Unit</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {p2h.slice(0, 50).map(r => {
                    const emp = namaEmp(r.employee_id);
                    return (
                      <tr key={r.id}>
                        <td>{fmtWaktu(r.created_at)}</td>
                        <td><strong>{emp.nama}</strong></td>
                        <td>{r.unit_code || r.unit_no || r.unit || '—'}</td>
                        <td><Badge text={r.status || r.result || 'ok'} tone={String(r.status || '').toLowerCase()} /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {!p2h.length && <div className="no-results">Belum ada laporan P2H dari My REP.</div>}
            </div>
          </div>

          <div>
            <h3 style={{ margin: '0 0 8px' }}>Laporan Hazard / SAP Terbaru ({sap.length})</h3>
            <div className="tr-scroll">
              <table className="ttable">
                <thead>
                  <tr>
                    <th>Waktu (WITA)</th>
                    <th>Pelapor</th>
                    <th>Kategori / Lokasi</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {sap.slice(0, 50).map(r => {
                    const emp = namaEmp(r.employee_id);
                    const st = r.status || r.closeout_status || 'open';
                    return (
                      <tr key={r.id}>
                        <td>{fmtWaktu(r.submitted_at || r.created_at)}</td>
                        <td><strong>{emp.nama}</strong></td>
                        <td>{[r.category || r.type, r.location].filter(Boolean).join(' • ') || '—'}</td>
                        <td><Badge text={st} tone={String(st).toLowerCase()} /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {!sap.length && <div className="no-results">Belum ada laporan SAP dari My REP.</div>}
            </div>
          </div>
        </div>
      )}

      <p className="subtle" style={{ marginTop: 10, marginBottom: 0 }}>
        Aturan shift otomatis (WITA): <strong>Operator</strong> 3 shift 07–15 / 15–23 (W) &amp; 23–07 (M), khusus Jumat 07–19 (W) &amp; 19–07 (M) • <strong>GL &amp; Non-shift</strong> 06–18 (W) / 18–06 (M) • <strong>Staff/Admin</strong> 07–18 (W) • <strong>Selain Operator</strong> 07–18 (W) / 19–07 (M). Sinkron hanya mengisi sel kosong dan tidak menimpa isian manual HR.
      </p>
    </div>
  );
}
